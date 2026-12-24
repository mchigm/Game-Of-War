import {
  cubeVertices,
  mat4LookAt,
  mat4Multiply,
  mat4Perspective,
  mat4RotationY,
  mat4Scale,
  mat4Translation,
} from './math.ts';
import type { Renderer, RenderFrame } from './renderer.ts';

const VERT = `#version 300 es
layout(location = 0) in vec3 aPos;
uniform mat4 uMVP;
void main() { gl_Position = uMVP * vec4(aPos, 1.0); }
`;

const FRAG = `#version 300 es
precision highp float;
uniform vec4 uColor;
out vec4 outColor;
void main() { outColor = uColor; }
`;

export function createWebGL2Renderer(canvas: HTMLCanvasElement): Renderer {
  const gl = canvas.getContext('webgl2');
  if (!gl) throw new Error('WebGL2 is not supported by this browser');

  const program = compile(gl, VERT, FRAG);
  const uMVP = gl.getUniformLocation(program, 'uMVP');
  const uColor = gl.getUniformLocation(program, 'uColor');

  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, cubeVertices(), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 12, 0);
  gl.bindVertexArray(null);

  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LESS);

  return {
    backend: 'webgl2',
    setMap() {
      // Superseded reference renderer — no map support.
    },
    setDebugBoxes() {
      // Superseded reference renderer — no debug boxes.
    },
    resize() {
      gl.viewport(0, 0, canvas.width, canvas.height);
    },
    render(frame: RenderFrame) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0.1, 0.12, 0.16, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

      const view = mat4LookAt(frame.camera.eye, frame.camera.target, [0, 1, 0]);
      const proj = mat4Perspective(frame.camera.fovYRad, canvas.width / canvas.height, 0.1, 200);
      const vp = mat4Multiply(proj, view);

      gl.useProgram(program);
      gl.bindVertexArray(vao);
      for (const e of frame.entities) {
        const model = mat4Multiply(
          mat4Multiply(mat4Translation(e.pos[0], e.pos[1], e.pos[2]), mat4RotationY(e.yaw)),
          mat4Scale(e.scale),
        );
        gl.uniformMatrix4fv(uMVP, false, mat4Multiply(vp, model));
        gl.uniform4f(uColor, e.color[0], e.color[1], e.color[2], 1);
        gl.drawArrays(gl.TRIANGLES, 0, 36);
      }
      gl.bindVertexArray(null);
    },
    dispose() {
      gl.deleteProgram(program);
      gl.deleteBuffer(buffer);
      gl.deleteVertexArray(vao);
    },
  };
}

function compile(gl: WebGL2RenderingContext, vs: string, fs: string): WebGLProgram {
  const program = gl.createProgram();
  if (!program) throw new Error('Could not create WebGL program');
  const vertex = shader(gl, gl.VERTEX_SHADER, vs);
  const fragment = shader(gl, gl.FRAGMENT_SHADER, fs);
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(`Program link failed: ${gl.getProgramInfoLog(program)}`);
  }
  return program;
}

function shader(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader {
  const s = gl.createShader(type);
  if (!s) throw new Error('Could not create shader');
  gl.shaderSource(s, source);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    throw new Error(`Shader compile failed: ${gl.getShaderInfoLog(s)}`);
  }
  return s;
}
