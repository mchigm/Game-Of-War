import { MapDocument } from './document.ts';
import { defaultRegistry } from './tools.ts';
import { tileColor } from '../render/palette.ts';
import { loadLdtkMap } from '../sim/ldtk.ts';
import { TILE_COVER, TILE_FLOOR, TILE_WALL, TILE_WATER, worldToCell } from '../sim/map.ts';

const canvas = document.querySelector<HTMLCanvasElement>('#canvas')!;
const ctx = canvas.getContext('2d')!;
const statusEl = document.querySelector<HTMLDivElement>('#status')!;
const fileInput = document.querySelector<HTMLInputElement>('#file')!;
const openBtn = document.querySelector<HTMLButtonElement>('#open')!;
const importLdtkBtn = document.querySelector<HTMLButtonElement>('#import-ldtk')!;
const ldtkInput = document.querySelector<HTMLInputElement>('#ldtk-file')!;
const sampleBtn = document.querySelector<HTMLButtonElement>('#sample')!;
const exportBtn = document.querySelector<HTMLButtonElement>('#export')!;
const paletteEl = document.querySelector<HTMLDivElement>('#palette')!;

const SIZE = 640;
const TILES = [
  { id: TILE_FLOOR, name: 'floor' },
  { id: TILE_WALL, name: 'wall' },
  { id: TILE_COVER, name: 'cover' },
  { id: TILE_WATER, name: 'water' },
];
const TOOL_BUTTONS: Record<string, HTMLButtonElement> = {
  brush: document.querySelector<HTMLButtonElement>('#t-brush')!,
  eraser: document.querySelector<HTMLButtonElement>('#t-eraser')!,
  eyedropper: document.querySelector<HTMLButtonElement>('#t-eyedropper')!,
};

const registry = defaultRegistry();
let doc: MapDocument = MapDocument.create();
let toolId = 'brush';
let selectedTile = TILE_WALL;
let zoom = 16;
let panX = 0;
let panY = 0;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function status(s: string): void {
  statusEl.textContent = s;
}

function fitToView(): void {
  zoom = clamp(Math.floor(SIZE / Math.max(doc.width, doc.height)), 2, 64);
  panX = (doc.width - SIZE / zoom) / 2;
  panY = (doc.height - SIZE / zoom) / 2;
}

function render(): void {
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, SIZE, SIZE);
  const x0 = Math.max(0, Math.floor(panX));
  const y0 = Math.max(0, Math.floor(panY));
  const x1 = Math.min(doc.width, Math.ceil(panX + SIZE / zoom));
  const y1 = Math.min(doc.height, Math.ceil(panY + SIZE / zoom));
  for (let cy = y0; cy < y1; cy++) {
    for (let cx = x0; cx < x1; cx++) {
      const [r, g, b] = tileColor(doc.tileAt(cx, cy));
      ctx.fillStyle = `rgb(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)})`;
      ctx.fillRect((cx - panX) * zoom, (cy - panY) * zoom, zoom, zoom);
    }
  }
  if (zoom >= 6) {
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.beginPath();
    for (let cx = x0; cx <= x1; cx++) {
      const x = (cx - panX) * zoom;
      ctx.moveTo(x, (y0 - panY) * zoom);
      ctx.lineTo(x, (y1 - panY) * zoom);
    }
    for (let cy = y0; cy <= y1; cy++) {
      const y = (cy - panY) * zoom;
      ctx.moveTo((x0 - panX) * zoom, y);
      ctx.lineTo((x1 - panX) * zoom, y);
    }
    ctx.stroke();
  }
  renderSpawnMarkers();
}

function renderSpawnMarkers(): void {
  const spawns = doc.map.spawns;
  if (!spawns) return;
  const layers = [
    { list: spawns.players ?? [], color: '#7ff77f' },
    { list: spawns.enemies ?? [], color: '#ff7f7f' },
    { list: spawns.items ?? [], color: '#ffd77f' },
  ];
  ctx.lineWidth = 1.5;
  for (const layer of layers) {
    for (const [x, z] of layer.list) {
      const [cx, cy] = worldToCell(doc.map, x, z);
      if (cx < 0 || cx >= doc.width || cy < 0 || cy >= doc.height) continue;
      const px = (cx - panX) * zoom;
      const py = (cy - panY) * zoom;
      ctx.strokeStyle = layer.color;
      ctx.beginPath();
      ctx.arc(px + zoom / 2, py + zoom / 2, Math.max(2, zoom * 0.3), 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  ctx.lineWidth = 1;
}

function cellAt(e: MouseEvent): [number, number] {
  const rect = canvas.getBoundingClientRect();
  const mx = e.clientX - rect.left;
  const my = e.clientY - rect.top;
  return [Math.floor(mx / zoom + panX), Math.floor(my / zoom + panY)];
}

function applyTool(cx: number, cy: number): void {
  if (cx < 0 || cx >= doc.width || cy < 0 || cy >= doc.height) return;
  const tool = registry.get(toolId);
  if (!tool) return;
  if (toolId === 'eyedropper') {
    selectedTile = doc.tileAt(cx, cy);
    updatePalette();
    return;
  }
  const tile = tool.paint(selectedTile);
  if (tile !== null && tile !== doc.tileAt(cx, cy)) {
    doc.setTile(cx, cy, tile);
    render();
  }
}

function setTool(id: string): void {
  toolId = id;
  for (const [tid, btn] of Object.entries(TOOL_BUTTONS)) btn.classList.toggle('active', tid === id);
}

function buildPalette(): void {
  paletteEl.innerHTML = '';
  for (const t of TILES) {
    const sw = document.createElement('div');
    sw.className = 'swatch';
    const [r, g, b] = tileColor(t.id);
    sw.style.background = `rgb(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)})`;
    sw.title = t.name;
    sw.addEventListener('click', () => {
      selectedTile = t.id;
      updatePalette();
    });
    paletteEl.appendChild(sw);
  }
}

function updatePalette(): void {
  const swatches = paletteEl.children;
  for (let i = 0; i < swatches.length; i++) {
    swatches[i]!.classList.toggle('active', TILES[i]!.id === selectedTile);
  }
}

async function openBytes(bytes: Uint8Array, label: string): Promise<void> {
  try {
    doc = MapDocument.open(bytes);
    fitToView();
    render();
    status(`Opened ${label}: ${doc.manifest.id} ${doc.width}×${doc.height}`);
  } catch (err) {
    status(`Open failed: ${err instanceof Error ? err.message : String(err)}`);
  }
}

openBtn.addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', () => {
  const f = fileInput.files?.[0];
  if (!f) return;
  void f.arrayBuffer().then((buf) => openBytes(new Uint8Array(buf), f.name));
  fileInput.value = '';
});

importLdtkBtn.addEventListener('click', () => ldtkInput.click());
ldtkInput.addEventListener('change', () => {
  const f = ldtkInput.files?.[0];
  if (!f) return;
  void f.text().then((text) => importLdtk(text, f.name));
  ldtkInput.value = '';
});

function importLdtk(text: string, label: string): void {
  try {
    const json: unknown = JSON.parse(text);
    const { map, manifest, warnings } = loadLdtkMap(json);
    doc = MapDocument.create(map, manifest);
    fitToView();
    render();
    const suffix = warnings.length ? ` · ${warnings.length} warning(s): ${warnings.join('; ')}` : '';
    status(`Imported ${label}: ${manifest.id} ${doc.width}×${doc.height}${suffix}`);
  } catch (err) {
    status(`Import failed: ${err instanceof Error ? err.message : String(err)}`);
  }
}

sampleBtn.addEventListener('click', () => {
  void fetch(`${import.meta.env.BASE_URL}maps/sample.gowmap`)
    .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`HTTP ${r.status}`))))
    .then((buf) => openBytes(new Uint8Array(buf), 'sample.gowmap'))
    .catch((err) => status(`Load failed: ${err instanceof Error ? err.message : String(err)}`));
});

exportBtn.addEventListener('click', () => {
  const bytes = doc.export();
  const blob = new Blob([bytes as BlobPart], { type: 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${doc.manifest.id}.gowmap`;
  a.click();
  URL.revokeObjectURL(url);
  status(`Exported ${doc.manifest.id}.gowmap`);
});

// pointer: left = tool, right = pan
let dragging = false;
let panning = false;
let lastX = 0;
let lastY = 0;
canvas.addEventListener('mousedown', (e) => {
  if (e.button === 2) {
    panning = true;
    lastX = e.clientX;
    lastY = e.clientY;
    return;
  }
  if (e.button === 0) {
    dragging = true;
    const [cx, cy] = cellAt(e);
    applyTool(cx, cy);
  }
});
window.addEventListener('mousemove', (e) => {
  if (panning) {
    panX -= (e.clientX - lastX) / zoom;
    panY -= (e.clientY - lastY) / zoom;
    lastX = e.clientX;
    lastY = e.clientY;
    render();
  } else if (dragging) {
    const [cx, cy] = cellAt(e);
    applyTool(cx, cy);
  }
});
window.addEventListener('mouseup', () => {
  dragging = false;
  panning = false;
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.2 : 1 / 1.2;
    const cx = panX + SIZE / zoom / 2;
    const cy = panY + SIZE / zoom / 2;
    zoom = clamp(zoom * factor, 2, 64);
    panX = cx - SIZE / zoom / 2;
    panY = cy - SIZE / zoom / 2;
    render();
  },
  { passive: false },
);

window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyB') setTool('brush');
  else if (e.code === 'KeyE') setTool('eraser');
  else if (e.code === 'KeyI') setTool('eyedropper');
  else if (e.code === 'Digit0') selectedTile = TILE_FLOOR;
  else if (e.code === 'Digit1') selectedTile = TILE_WALL;
  else if (e.code === 'Digit2') selectedTile = TILE_COVER;
  else if (e.code === 'Digit3') selectedTile = TILE_WATER;
  else return;
  updatePalette();
});

for (const [id, btn] of Object.entries(TOOL_BUTTONS)) btn.addEventListener('click', () => setTool(id));

buildPalette();
updatePalette();
fitToView();
render();
status(`Map editor — ${doc.manifest.id} ${doc.width}×${doc.height} · drag left = tool · drag right = pan · wheel = zoom`);
