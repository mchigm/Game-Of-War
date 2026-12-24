/**
 * Offline .glb model editor (dev tool). Load a .glb/.gltf from disk, orbit and
 * click to select a mesh, tune its position/rotation/scale and material colour,
 * then export the result back to a .glb — all local, no server, no account.
 */
import {
  ArcRotateCamera,
  Color3,
  DirectionalLight,
  Engine,
  HemisphericLight,
  MeshBuilder,
  PBRMaterial,
  PointerEventTypes,
  Scene,
  SceneLoader,
  StandardMaterial,
  TransformNode,
  Vector3,
  type AbstractMesh,
  type Material,
  type Node,
} from '@babylonjs/core';
import { RegisterGLTFFileLoader } from '@babylonjs/loaders/glTF/glTFFileLoader.pure';
import { RegisterGLTF2Loader } from '@babylonjs/loaders/glTF/2.0/glTFLoader.pure';
import { GLTF2Export } from '@babylonjs/serializers/glTF/2.0';

const canvasEl = document.querySelector<HTMLCanvasElement>('#stage');
const selEl = document.querySelector<HTMLDivElement>('#sel');
const fieldsEl = document.querySelector<HTMLDivElement>('#fields');
const colorInputEl = document.querySelector<HTMLInputElement>('#color');
const statusEl = document.querySelector<HTMLDivElement>('#status');
const openBtn = document.querySelector<HTMLButtonElement>('#open');
const sampleBtn = document.querySelector<HTMLButtonElement>('#sample');
const exportBtn = document.querySelector<HTMLButtonElement>('#export');
const fileInput = document.querySelector<HTMLInputElement>('#file');
if (!canvasEl || !selEl || !fieldsEl || !colorInputEl || !statusEl || !openBtn || !sampleBtn || !exportBtn || !fileInput) {
  throw new Error('editor DOM missing');
}
const canvas: HTMLCanvasElement = canvasEl;
const selBox: HTMLDivElement = selEl;
const fieldsBox: HTMLDivElement = fieldsEl;
const colorBox: HTMLInputElement = colorInputEl;
const statusBox: HTMLDivElement = statusEl;

const engine = new Engine(canvas, true);
const scene = new Scene(engine);
scene.clearColor = new Color3(0.12, 0.14, 0.18).toColor4(1);
RegisterGLTFFileLoader();
RegisterGLTF2Loader();

// Helpers (not part of the model): excluded from export via shouldExportNode.
const helpers = new Set<Node>();

const camera = new ArcRotateCamera('_cam', 1, 1, 6, Vector3.Zero(), scene);
camera.attachControl(canvas, true);
camera.wheelDeltaPercentage = 0.01;
camera.minZ = 0.05;
helpers.add(camera);

const hemi = new HemisphericLight('_hemi', new Vector3(0, 1, 0), scene);
hemi.intensity = 0.7;
helpers.add(hemi);
const sun = new DirectionalLight('_sun', new Vector3(0.4, -1, -0.3), scene);
sun.intensity = 0.8;
helpers.add(sun);

const ground = MeshBuilder.CreateGround('_ground', { width: 50, height: 50 }, scene);
const groundMat = new StandardMaterial('_groundmat', scene);
groundMat.diffuseColor = new Color3(0.16, 0.19, 0.24);
ground.material = groundMat;
helpers.add(ground);

let modelRoot: TransformNode | null = null;
let selected: AbstractMesh | null = null;
let sampleIndex = 0;
const SAMPLES = ['player.gltf', 'enemy.gltf', 'item.gltf'];

function status(msg: string): void {
  statusBox.textContent = msg;
}

// --- transform fields ---------------------------------------------------------
type VecKey = 'position' | 'rotation' | 'scaling';
const GROUPS: Array<{ key: VecKey; label: string; step: number; toDeg: boolean }> = [
  { key: 'position', label: 'pos', step: 0.05, toDeg: false },
  { key: 'rotation', label: 'rot', step: 1, toDeg: true },
  { key: 'scaling', label: 'scl', step: 0.05, toDeg: false },
];
const fieldInputs: Record<VecKey, [HTMLInputElement, HTMLInputElement, HTMLInputElement]> = {
  position: [] as unknown as [HTMLInputElement, HTMLInputElement, HTMLInputElement],
  rotation: [] as unknown as [HTMLInputElement, HTMLInputElement, HTMLInputElement],
  scaling: [] as unknown as [HTMLInputElement, HTMLInputElement, HTMLInputElement],
};

for (const g of GROUPS) {
  const row = document.createElement('div');
  row.className = 'row';
  const label = document.createElement('label');
  label.textContent = g.label;
  row.appendChild(label);
  const inputs: HTMLInputElement[] = [];
  for (let i = 0; i < 3; i++) {
    const input = document.createElement('input');
    input.type = 'number';
    input.step = String(g.step);
    input.addEventListener('input', applyTransform);
    row.appendChild(input);
    inputs.push(input);
  }
  fieldInputs[g.key] = inputs as [HTMLInputElement, HTMLInputElement, HTMLInputElement];
  fieldsBox.appendChild(row);
}

function read3(key: VecKey): [number, number, number] {
  return fieldInputs[key].map((i) => Number.parseFloat(i.value) || 0) as [number, number, number];
}

function populateFields(): void {
  if (!selected) return;
  for (const g of GROUPS) {
    const v = selected[g.key];
    const inputs = fieldInputs[g.key];
    const f = g.toDeg ? 180 / Math.PI : 1;
    inputs[0].value = (v.x * f).toFixed(2);
    inputs[1].value = (v.y * f).toFixed(2);
    inputs[2].value = (v.z * f).toFixed(2);
  }
}

function applyTransform(): void {
  if (!selected) return;
  const [px, py, pz] = read3('position');
  const [rx, ry, rz] = read3('rotation').map((d) => (d * Math.PI) / 180) as [number, number, number];
  const [sx, sy, sz] = read3('scaling');
  selected.position.set(px, py, pz);
  selected.rotation.set(rx, ry, rz);
  selected.scaling.set(sx, sy, sz);
}

// --- material colour ----------------------------------------------------------
function getColor(mat: Material | null): Color3 | null {
  if (mat instanceof PBRMaterial) return mat.albedoColor;
  if (mat instanceof StandardMaterial) return mat.diffuseColor;
  return null;
}
function setColor(mat: Material | null, color: Color3): void {
  if (mat instanceof PBRMaterial) mat.albedoColor = color.clone();
  else if (mat instanceof StandardMaterial) mat.diffuseColor = color.clone();
}

// --- selection ----------------------------------------------------------------
function isInModel(node: AbstractMesh): boolean {
  let p: Node | null = node.parent;
  while (p && p !== modelRoot) p = p.parent;
  return p === modelRoot;
}

function updateSelection(): void {
  if (!selected) {
    selBox.textContent = 'No selection — open a model or click a mesh.';
    colorBox.style.visibility = 'hidden';
    return;
  }
  colorBox.style.visibility = 'visible';
  selBox.textContent = `Selected: ${selected.name} (${selected.getTotalVertices()} verts)`;
  populateFields();
  const color = getColor(selected.material);
  if (color) colorBox.value = '#' + color.toHexString();
}

scene.onPointerObservable.add((evt) => {
  if (evt.type !== PointerEventTypes.POINTERPICK) return;
  const hit = evt.pickInfo?.pickedMesh;
  if (!hit || !modelRoot || !isInModel(hit)) return;
  if (selected) selected.showBoundingBox = false;
  selected = hit;
  selected.showBoundingBox = true;
  updateSelection();
});

colorBox.addEventListener('input', () => {
  if (selected) setColor(selected.material, Color3.FromHexString(colorBox.value));
});

// --- load / focus / export ----------------------------------------------------
function focus(): void {
  if (!modelRoot) return;
  const meshes = modelRoot.getChildMeshes();
  if (meshes.length === 0) return;
  const min = new Vector3(Infinity, Infinity, Infinity);
  const max = new Vector3(-Infinity, -Infinity, -Infinity);
  for (const m of meshes) {
    min.minimizeInPlace(m.getBoundingInfo().boundingBox.minimumWorld);
    max.maximizeInPlace(m.getBoundingInfo().boundingBox.maximumWorld);
  }
  const center = min.add(max).scale(0.5);
  const radius = Vector3.Distance(min, max) / 2;
  camera.target = center;
  camera.radius = Math.max(radius * 2.5, 1);
}

async function load(urlOrFile: string | File): Promise<void> {
  status('Loading…');
  try {
    if (modelRoot) {
      modelRoot.dispose();
      modelRoot = null;
    }
    if (selected) {
      selected.showBoundingBox = false;
      selected = null;
    }
    const results = await SceneLoader.ImportMeshAsync('', '', urlOrFile, scene);
    modelRoot = new TransformNode('_model', scene);
    for (const m of results.meshes) m.setParent(modelRoot);
    for (const ag of results.animationGroups) {
      ag.loopAnimation = true;
      ag.play(true);
    }
    focus();
    updateSelection();
    status(`Loaded ${results.meshes.length} mesh(es). Click a mesh to tune it.`);
  } catch (err) {
    status(`Load failed: ${err instanceof Error ? err.message : String(err)}`);
  }
}

async function exportGlb(): Promise<void> {
  if (!modelRoot) {
    status('Open a model first.');
    return;
  }
  status('Exporting…');
  try {
    const glb = await GLTF2Export.GLTFAsync(scene, 'model.glb', {
      shouldExportNode: (node) => !helpers.has(node),
    });
    glb.downloadFiles();
    status('Exported model.glb');
  } catch (err) {
    status(`Export failed: ${err instanceof Error ? err.message : String(err)}`);
  }
}

openBtn.addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', () => {
  const file = fileInput.files?.[0];
  if (file) void load(file);
  fileInput.value = '';
});
sampleBtn.addEventListener('click', () => {
  const file = SAMPLES[sampleIndex % SAMPLES.length]!;
  sampleIndex++;
  void load(`${import.meta.env.BASE_URL}assets/models/${file}`);
});
exportBtn.addEventListener('click', () => void exportGlb());

window.addEventListener('resize', () => engine.resize());
engine.runRenderLoop(() => scene.render());
