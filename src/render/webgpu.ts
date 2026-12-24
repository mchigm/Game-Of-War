import {
  cubeVertices,
  mat4LookAt,
  mat4Multiply,
  mat4PerspectiveZO,
  mat4RotationY,
  mat4Scale,
  mat4Translation,
} from './math.ts';
import type { Renderer, RenderFrame } from './renderer.ts';

const SHADER = /* wgsl */ `
struct U {
  mvp : mat4x4<f32>,
  color : vec4<f32>,
};

@group(0) @binding(0) var<uniform> u : U;

@vertex
fn vs(@location(0) pos : vec3<f32>) -> @builtin(position) vec4<f32> {
  return u.mvp * vec4<f32>(pos, 1.0);
}

@fragment
fn fs() -> @location(0) vec4<f32> {
  return u.color;
}
`;

interface EntitySlot {
  ubo: GPUBuffer;
  bindGroup: GPUBindGroup;
}

export async function createWebGPURenderer(canvas: HTMLCanvasElement): Promise<Renderer> {
  if (!navigator.gpu) throw new Error('WebGPU is not supported by this browser');
  const adapter = await navigator.gpu.requestAdapter();
  if (!adapter) throw new Error('No WebGPU adapter available');
  const device = await adapter.requestDevice();
  device.addEventListener('uncapturederror', (e) => {
    console.error('WebGPU uncaptured error:', e.error.message);
  });

  const context = canvas.getContext('webgpu');
  if (!context) throw new Error('Could not acquire a WebGPU canvas context');
  const format = navigator.gpu.getPreferredCanvasFormat();
  context.configure({ device, format, alphaMode: 'opaque' });

  const module = device.createShaderModule({ code: SHADER });
  const bindGroupLayout = device.createBindGroupLayout({
    entries: [{ binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } }],
  });
  const pipelineLayout = device.createPipelineLayout({ bindGroupLayouts: [bindGroupLayout] });
  const pipeline = device.createRenderPipeline({
    layout: pipelineLayout,
    vertex: {
      module,
      entryPoint: 'vs',
      buffers: [{ arrayStride: 12, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }] }],
    },
    fragment: { module, entryPoint: 'fs', targets: [{ format }] },
    // Culling is disabled for P0; the cube winding is not finalized yet.
    primitive: { topology: 'triangle-list', cullMode: 'none' },
    depthStencil: { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less' },
  });

  const verts = cubeVertices();
  const vertexBuffer = device.createBuffer({
    size: verts.byteLength,
    usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
    mappedAtCreation: true,
  });
  new Float32Array(vertexBuffer.getMappedRange()).set(verts);
  vertexBuffer.unmap();

  // One uniform buffer + bind group per entity id, so each draw reads its own
  // transform instead of the last write (a shared buffer would make every
  // entity render with the last entity's matrix).
  const slots = new Map<number, EntitySlot>();

  let depthTexture: GPUTexture | null = null;

  function ensureDepth(w: number, h: number): GPUTexture {
    depthTexture?.destroy();
    depthTexture = device.createTexture({
      size: [Math.max(1, w), Math.max(1, h)],
      format: 'depth24plus',
      usage: GPUTextureUsage.RENDER_ATTACHMENT,
    });
    return depthTexture;
  }

  return {
    backend: 'webgpu',
    setMap() {
      // Superseded reference renderer — no map support.
    },
    setDebugBoxes() {
      // Superseded reference renderer — no debug boxes.
    },
    resize(w, h) {
      context.configure({ device, format, alphaMode: 'opaque' });
      ensureDepth(w, h);
    },
    render(frame: RenderFrame) {
      const w = canvas.width;
      const h = canvas.height;
      const view = mat4LookAt(frame.camera.eye, frame.camera.target, [0, 1, 0]);
      const proj = mat4PerspectiveZO(frame.camera.fovYRad, w / h, 0.1, 200);
      const vp = mat4Multiply(proj, view);

      const encoder = device.createCommandEncoder();
      const depthView = (depthTexture ?? ensureDepth(w, h)).createView();
      const pass = encoder.beginRenderPass({
        colorAttachments: [
          {
            view: context.getCurrentTexture().createView(),
            clearValue: { r: 0.1, g: 0.12, b: 0.16, a: 1 },
            loadOp: 'clear',
            storeOp: 'store',
          },
        ],
        depthStencilAttachment: { view: depthView, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' },
      });
      pass.setPipeline(pipeline);
      pass.setVertexBuffer(0, vertexBuffer);

      const uniformData = new Float32Array(20);
      for (const e of frame.entities) {
        let slot = slots.get(e.id);
        if (!slot) {
          const ubo = device.createBuffer({ size: 80, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
          const bindGroup = device.createBindGroup({
            layout: bindGroupLayout,
            entries: [{ binding: 0, resource: { buffer: ubo } }],
          });
          slot = { ubo, bindGroup };
          slots.set(e.id, slot);
        }

        const model = mat4Multiply(
          mat4Multiply(mat4Translation(e.pos[0], e.pos[1], e.pos[2]), mat4RotationY(e.yaw)),
          mat4Scale(e.scale),
        );
        const mvp = mat4Multiply(vp, model);
        uniformData.set(mvp, 0);
        uniformData[16] = e.color[0];
        uniformData[17] = e.color[1];
        uniformData[18] = e.color[2];
        uniformData[19] = 1;

        device.queue.writeBuffer(slot.ubo, 0, uniformData);
        pass.setBindGroup(0, slot.bindGroup);
        pass.draw(36);
      }

      pass.end();
      device.queue.submit([encoder.finish()]);
    },
    dispose() {
      depthTexture?.destroy();
      device.destroy();
    },
  };
}
