import {
  Color3,
  DirectionalLight,
  Engine,
  HemisphericLight,
  MeshBuilder,
  Scene,
  SceneLoader,
  StandardMaterial,
  TransformNode,
  UniversalCamera,
  Vector3,
  type AbstractEngine,
} from '@babylonjs/core';
import { RegisterGLTFFileLoader } from '@babylonjs/loaders/glTF/glTFFileLoader.pure';
import { RegisterGLTF2Loader } from '@babylonjs/loaders/glTF/2.0/glTFLoader.pure';
import { WebGPUEngine } from '@babylonjs/core/Engines/webgpuEngine';
import { MODEL_ASSETS, MODEL_BASE_URL } from '../assets/manifest.ts';
import type { Renderer, RenderEntity, RenderFrame } from './renderer.ts';

interface EntityNode {
  root: TransformNode;
  box: TransformNode; // placeholder, hidden once the model loads
}

/**
 * Babylon.js renderer (WebGPU engine with WebGL2 fallback). Reuses the shared
 * `Renderer` interface so `main.ts` keeps driving its own rAF loop and snapshot
 * interpolation; this layer only positions/rotates/scales one node per entity
 * and renders a frame. Models come from `MODEL_ASSETS` (see manifest).
 */
export async function createBabylonRenderer(canvas: HTMLCanvasElement): Promise<Renderer> {
  // WebGPU's swapchain is flaky on macOS (flashing, crash on resize, "destroyed
  // texture" warnings, black frames); WebGL2 is clean. Default to WebGL2 and opt
  // into WebGPU with ?webgpu=1 (for testing / once the swapchain issues resolve).
  const wantWebGPU = new URLSearchParams(window.location.search).has('webgpu');
  let engine: AbstractEngine;
  let backend: 'webgpu' | 'webgl2' = 'webgl2';
  if (wantWebGPU) {
    try {
      const webgpu = new WebGPUEngine(canvas);
      await Promise.race([
        webgpu.initAsync(),
        new Promise<void>((_, reject) => {
          setTimeout(() => reject(new Error('WebGPU init timed out')), 4000);
        }),
      ]);
      engine = webgpu;
      backend = 'webgpu';
    } catch (err) {
      console.warn('Babylon WebGPU unavailable, falling back to WebGL2:', err);
      engine = new Engine(canvas, true);
      backend = 'webgl2';
    }
  } else {
    engine = new Engine(canvas, true);
    backend = 'webgl2';
  }

  const scene = new Scene(engine);
  scene.clearColor = new Color3(0.1, 0.12, 0.16).toColor4(1);

  new HemisphericLight('hemi', new Vector3(0, 1, 0), scene).intensity = 0.55;
  new DirectionalLight('sun', new Vector3(0.4, -1, -0.3), scene).intensity = 0.7;

  const camera = new UniversalCamera('cam', new Vector3(0, 4, -8), scene);
  camera.minZ = 0.05;
  camera.maxZ = 500;

  const ground = MeshBuilder.CreateGround('ground', { width: 400, height: 400 }, scene);
  const groundMat = new StandardMaterial('groundMat', scene);
  groundMat.diffuseColor = new Color3(0.12, 0.15, 0.2);
  ground.material = groundMat;

  // Register the base glTF 2.0 loader (no extensions) to keep the bundle small.
  // Models must be exported without Draco/KTX2/meshopt compression (see AUTHORING.md).
  RegisterGLTFFileLoader();
  RegisterGLTF2Loader();

  // Load the entity models (non-fatal: boxes remain as placeholders).
  const modelRoots = new Map<string, TransformNode>();
  for (const [kind, asset] of Object.entries(MODEL_ASSETS)) {
    try {
      const result = await SceneLoader.ImportMeshAsync('', MODEL_BASE_URL + '/', asset.file, scene);
      const root = new TransformNode(`${kind}-root`, scene);
      for (const mesh of result.meshes) mesh.setParent(root);
      for (const group of result.animationGroups) {
        group.loopAnimation = true;
        group.play(true);
      }
      modelRoots.set(kind, root);
    } catch (err) {
      console.warn(`model ${asset.file} not loaded, using box placeholder:`, err);
    }
  }

  const entities = new Map<number, EntityNode>();

  function ensureEntity(id: number, e: RenderEntity): EntityNode {
    let node = entities.get(id);
    if (node) return node;
    const root = new TransformNode(`entity-${id}`, scene);
    const boxRoot = MeshBuilder.CreateBox(`box-${id}`, { size: 1 }, scene);
    boxRoot.setParent(root);
    const boxMat = new StandardMaterial(`boxmat-${id}`, scene);
    boxMat.diffuseColor = new Color3(e.color[0], e.color[1], e.color[2]);
    boxRoot.material = boxMat;

    // Swap in the real model once available.
    const model = e.model ? modelRoots.get(e.model) : undefined;
    if (model) {
      boxRoot.setEnabled(false);
      const clone = model.clone(`${e.model}-${id}`, null) as TransformNode;
      clone.setParent(root);
    }

    node = { root, box: boxRoot };
    entities.set(id, node);
    return node;
  }

  let elapsed = 0;

  return {
    backend,
    resize(width: number, height: number) {
      try {
        // Use the backing-store size the caller computed (high-DPI aware).
        // engine.resize() reads the CSS size instead and mis-sizes the WebGPU
        // swapchain, which flashed the screen and crashed on window resize.
        engine.setSize(width, height);
      } catch (err) {
        console.warn('renderer resize failed:', err);
      }
    },
    render(frame: RenderFrame) {
      const pose = frame.camera;
      camera.position.set(pose.eye[0], pose.eye[1], pose.eye[2]);
      camera.setTarget(new Vector3(pose.target[0], pose.target[1], pose.target[2]));
      camera.fov = pose.fovYRad;

      const seen = new Set<number>();
      for (const e of frame.entities) {
        seen.add(e.id);
        const node = ensureEntity(e.id, e);
        node.root.position.set(e.pos[0], e.pos[1], e.pos[2]);
        node.root.rotation.y = e.yaw;
        node.root.scaling.setAll(e.scale);
      }

      // Dispose nodes for entities that left the frame (e.g. picked-up items,
      // which respawn with new ids) so the map doesn't grow unbounded.
      for (const [id, node] of entities) {
        if (!seen.has(id)) {
          node.root.dispose();
          entities.delete(id);
        }
      }

      // Simple idle "bob" for the local player (id 0) — stand-in for real
      // animation, which arrives with authored glTF animations in M2.
      elapsed += engine.getDeltaTime() / 1000;
      const player = entities.get(0);
      if (player) {
        const baseY = frame.entities.find((e) => e.id === 0)?.pos[1] ?? 0;
        player.root.position.y = baseY + Math.abs(Math.sin(elapsed * 4)) * 0.15;
      }

      scene.render();
    },
    dispose() {
      scene.dispose();
      engine.dispose();
    },
  };
}
