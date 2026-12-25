import {
  Color3,
  DirectionalLight,
  DynamicTexture,
  Engine,
  HemisphericLight,
  Matrix,
  Mesh,
  MeshBuilder,
  Quaternion,
  Scene,
  SceneLoader,
  StandardMaterial,
  Texture,
  TransformNode,
  UniversalCamera,
  Vector3,
  type AbstractEngine,
} from '@babylonjs/core';
import { RegisterGLTFFileLoader } from '@babylonjs/loaders/glTF/glTFFileLoader.pure';
import { RegisterGLTF2Loader } from '@babylonjs/loaders/glTF/2.0/glTFLoader.pure';
import { WebGPUEngine } from '@babylonjs/core/Engines/webgpuEngine';
import { MODEL_ASSETS, MODEL_BASE_URL } from '../assets/manifest.ts';
import { TILE_COVER, TILE_WALL, type MapDef } from '../sim/map.ts';
import { tileColor, type RGB } from './palette.ts';
import type { Renderer, RenderEntity, RenderFrame } from './renderer.ts';

interface EntityNode {
  root: TransformNode;
  box: TransformNode; // placeholder, hidden once the model loads
  held?: TransformNode | null;
  heldKey?: string;
}

/** Ground is split into 16×16-cell chunks (streaming/LOD can cull these later). */
const CHUNK = 16;

/**
 * Babylon.js renderer (WebGL2 default, WebGPU opt-in via ?webgpu=1). Reuses the
 * shared `Renderer` interface so `main.ts` keeps driving its own rAF loop and
 * snapshot interpolation; this layer only positions/rotates/scales one node per
 * entity and renders a frame. Models come from `MODEL_ASSETS` (see manifest).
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

  /** Attach/detach the drawn item at the entity's hand anchor (placeholder scaling). */
  function setHeld(node: EntityNode, id: number, held: RenderEntity['held']): void {
    const key = held ? `${held.model}|${held.anchor.join(',')}` : '';
    if (node.heldKey === key) return;
    node.held?.dispose();
    node.held = null;
    node.heldKey = key;
    if (!held) return;
    const holder = new TransformNode(`held-${id}`, scene);
    holder.parent = node.root;
    holder.position.set(held.anchor[0], held.anchor[1], held.anchor[2]);
    const model = modelRoots.get(held.model);
    if (model) {
      const clone = model.clone(`${held.model}-held-${id}`, null) as TransformNode;
      clone.parent = holder;
      clone.scaling.scaleInPlace(0.3);
    } else {
      const box = MeshBuilder.CreateBox(`held-box-${id}`, { size: 0.18 }, scene);
      box.parent = holder;
      const mat = new StandardMaterial(`held-mat-${id}`, scene);
      mat.diffuseColor = new Color3(0.9, 0.8, 0.2);
      box.material = mat;
    }
    node.held = holder;
  }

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

  // --- static map geometry -------------------------------------------------
  let mapRoot: TransformNode | null = null;

  function buildInstances(
    name: string,
    cells: Array<[number, number]>,
    cell: number,
    height: number,
    hw: number,
    hh: number,
    parent: TransformNode,
    color: RGB,
  ): void {
    if (cells.length === 0) return;
    const box = MeshBuilder.CreateBox(name, { size: 1 }, scene);
    const matrices = new Float32Array(cells.length * 16);
    for (let i = 0; i < cells.length; i++) {
      const [cx, cy] = cells[i]!;
      const x = (cx + 0.5) * cell - hw;
      const z = (cy + 0.5) * cell - hh;
      Matrix.Compose(
        new Vector3(cell, height, cell),
        Quaternion.Identity(),
        new Vector3(x, height / 2, z),
      ).copyToArray(matrices, i * 16);
    }
    box.thinInstanceSetBuffer('matrix', matrices, 16, false);
    const mat = new StandardMaterial(`${name}-mat`, scene);
    mat.diffuseColor = new Color3(color[0], color[1], color[2]);
    box.material = mat;
    box.parent = parent;
  }

  function setMap(map: MapDef): void {
    if (mapRoot) {
      mapRoot.dispose();
      mapRoot = null;
    }
    const root = new TransformNode('map-root', scene);
    mapRoot = root;
    const cell = map.cellSize;
    const hw = (map.width * cell) / 2;
    const hh = (map.height * cell) / 2;
    const wallCells: Array<[number, number]> = [];
    const coverCells: Array<[number, number]> = [];

    for (let cy0 = 0; cy0 < map.height; cy0 += CHUNK) {
      for (let cx0 = 0; cx0 < map.width; cx0 += CHUNK) {
        const cw = Math.min(CHUNK, map.width - cx0);
        const ch = Math.min(CHUNK, map.height - cy0);
        const tex = new DynamicTexture(
          `map-tex-${cx0}-${cy0}`,
          { width: cw, height: ch },
          scene,
          false,
          Texture.NEAREST_SAMPLINGMODE,
        );
        const ctx = tex.getContext();
        for (let y = 0; y < ch; y++) {
          for (let x = 0; x < cw; x++) {
            const tile = map.tiles[(cy0 + y) * map.width + (cx0 + x)] ?? 0;
            const [r, g, b] = tileColor(tile);
            ctx.fillStyle = `rgb(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)})`;
            ctx.fillRect(x, y, 1, 1);
            if (tile === TILE_WALL) wallCells.push([cx0 + x, cy0 + y]);
            else if (tile === TILE_COVER) coverCells.push([cx0 + x, cy0 + y]);
          }
        }
        tex.update(false);
        const mat = new StandardMaterial(`map-mat-${cx0}-${cy0}`, scene);
        mat.diffuseTexture = tex;
        mat.specularColor = Color3.Black();
        const ground = MeshBuilder.CreateGround(`map-gnd-${cx0}-${cy0}`, { width: cw * cell, height: ch * cell }, scene);
        const gx = (cx0 + cw / 2) * cell - hw;
        const gz = (cy0 + ch / 2) * cell - hh;
        ground.position = new Vector3(gx, 0, gz);
        ground.material = mat;
        ground.parent = root;
      }
    }

    buildInstances('map-walls', wallCells, cell, 1.0, hw, hh, root, [0.38, 0.38, 0.44]);
    buildInstances('map-cover', coverCells, cell, 0.5, hw, hh, root, [0.24, 0.36, 0.26]);
  }

  let elapsed = 0;

  // Debug wireframe boxes (collision box + per-part hitboxes) — one mesh per id.
  const debugBoxes = new Map<number, Mesh>();
  const debugMaterials = new Map<string, StandardMaterial>();
  const ensureDebugMaterial = (color: [number, number, number]): StandardMaterial => {
    const key = `${color[0]},${color[1]},${color[2]}`;
    let mat = debugMaterials.get(key);
    if (!mat) {
      mat = new StandardMaterial(`dbg-${key}`, scene);
      mat.wireframe = true;
      mat.emissiveColor = new Color3(color[0], color[1], color[2]);
      mat.disableLighting = true;
      debugMaterials.set(key, mat);
    }
    return mat;
  };

  return {
    backend,
    setMap,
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
    setDebugBoxes(boxes) {
      const wanted = new Set(boxes.map((b) => b.id));
      for (const [id, node] of debugBoxes) {
        if (!wanted.has(id)) {
          node.dispose();
          debugBoxes.delete(id);
        }
      }
      for (const b of boxes) {
        let node = debugBoxes.get(b.id);
        if (!node) {
          node = MeshBuilder.CreateBox(`dbg-${b.id}`, { size: 1 }, scene);
          node.material = ensureDebugMaterial(b.color ?? [0.75, 0.3, 0.9]);
          node.isPickable = false;
          debugBoxes.set(b.id, node);
        } else {
          node.material = ensureDebugMaterial(b.color ?? [0.75, 0.3, 0.9]);
        }
        node.scaling.set(b.size[0], b.size[1], b.size[2]);
        node.position.set(b.center[0], b.center[1], b.center[2]);
        node.rotation.y = b.yaw ?? 0;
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
        setHeld(node, e.id, e.held ?? null);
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
