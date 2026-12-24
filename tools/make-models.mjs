// Generates placeholder .gltf models (a two-cube "player", a tall "enemy",
// a small "item") into assets-src/models/ (copied to public/assets/models/ by
// the asset scanner). These prove the .gltf -> Babylon load path for M1; M2
// replaces them with authored .glb from PlayCanvas/Blender.
// Run via `pnpm assets` (or `node tools/make-models.mjs`).
import { mkdirSync, writeFileSync } from 'node:fs';

const OUT = new URL('../assets-src/models/', import.meta.url);

/** A flat-shaded unit cube: 24 verts (position + normal), 36 indices. */
function cubeGeometry() {
  const c = [
    [-0.5, -0.5, -0.5], [0.5, -0.5, -0.5], [0.5, 0.5, -0.5], [-0.5, 0.5, -0.5],
    [-0.5, -0.5, 0.5], [0.5, -0.5, 0.5], [0.5, 0.5, 0.5], [-0.5, 0.5, 0.5],
  ];
  const faces = [
    [0, 1, 2, 0, 2, 3], [5, 4, 7, 5, 7, 6], [4, 0, 3, 4, 3, 7],
    [1, 5, 6, 1, 6, 2], [3, 2, 6, 3, 6, 7], [4, 5, 1, 4, 1, 0],
  ];
  const normals = [
    [0, 0, -1], [0, 0, 1], [-1, 0, 0], [1, 0, 0], [0, 1, 0], [0, -1, 0],
  ];
  const positions = [];
  const ns = [];
  const indices = [];
  faces.forEach((face, fi) => {
    const base = positions.length / 3;
    for (let k = 0; k < 6; k++) {
      positions.push(...c[face[k]]);
      ns.push(...normals[fi]);
      indices.push(base + k);
    }
  });
  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(ns),
    indices: new Uint16Array(indices),
  };
}

function buildGltf({ nodes, materials, colorAccessorReuse = false }) {
  const g = cubeGeometry();
  const posBytes = g.positions.byteLength;
  const nrmBytes = g.normals.byteLength;
  const idxBytes = g.indices.byteLength;
  const total = posBytes + nrmBytes + idxBytes;
  const buf = Buffer.alloc(total);
  Buffer.from(g.positions.buffer).copy(buf, 0);
  Buffer.from(g.normals.buffer).copy(buf, posBytes);
  Buffer.from(g.indices.buffer).copy(buf, posBytes + nrmBytes);
  return {
    asset: { version: '2.0', generator: 'netinfantry-make-models' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes,
    meshes: nodes.filter((n) => n.mesh !== undefined).map((n) => ({
      primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, indices: 2, material: n.mesh }],
    })),
    materials,
    buffers: [{ uri: 'data:application/octet-stream;base64,' + buf.toString('base64'), byteLength: total }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: posBytes },
      { buffer: 0, byteOffset: posBytes, byteLength: nrmBytes },
      { buffer: 0, byteOffset: posBytes + nrmBytes, byteLength: idxBytes },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 24, type: 'VEC3', min: [-0.5, -0.5, -0.5], max: [0.5, 0.5, 0.5] },
      { bufferView: 1, componentType: 5126, count: 24, type: 'VEC3' },
      { bufferView: 2, componentType: 5123, count: 36, type: 'SCALAR' },
    ],
  };
}

function mat(rgb, name) {
  return { name, pbrMetallicRoughness: { baseColorFactor: [rgb[0], rgb[1], rgb[2], 1], metallicFactor: 0, roughnessFactor: 1 } };
}

// Player: body + head (two meshes, parent-child) — green.
const player = buildGltf({
  nodes: [
    { name: 'root', children: [1] },
    { name: 'body', mesh: 0, children: [2], translation: [0, 0, 0] },
    { name: 'head', mesh: 1, translation: [0, 0.75, 0], scale: [0.5, 0.5, 0.5] },
  ],
  materials: [mat([0.3, 0.8, 0.4], 'body'), mat([0.2, 0.6, 0.3], 'head')],
});

// Enemy: single red cube (authored at natural size; world scale comes from the engine).
const enemy = buildGltf({
  nodes: [{ name: 'root', mesh: 0 }],
  materials: [mat([0.85, 0.3, 0.3], 'enemy')],
});

// Item: single small yellow cube (engine scales it down).
const item = buildGltf({
  nodes: [{ name: 'root', mesh: 0 }],
  materials: [mat([0.9, 0.8, 0.2], 'item')],
});

mkdirSync(OUT, { recursive: true });
writeFileSync(new URL('player.gltf', OUT), JSON.stringify(player));
writeFileSync(new URL('enemy.gltf', OUT), JSON.stringify(enemy));
writeFileSync(new URL('item.gltf', OUT), JSON.stringify(item));
console.log('wrote player/enemy/item.gltf');
