import { describe, it, expect } from 'vitest';
import { Camera } from '../render/camera.ts';
import { cubeVertices, mat4LookAt, mat4Multiply, mat4PerspectiveZO, mat4RotationY, mat4Scale, mat4Translation } from '../render/math.ts';

function transform(m: Float32Array, p: [number, number, number]): [number, number, number] {
  const x = m[0]! * p[0] + m[4]! * p[1] + m[8]! * p[2] + m[12]!;
  const y = m[1]! * p[0] + m[5]! * p[1] + m[9]! * p[2] + m[13]!;
  const z = m[2]! * p[0] + m[6]! * p[1] + m[10]! * p[2] + m[14]!;
  const w = m[3]! * p[0] + m[7]! * p[1] + m[11]! * p[2] + m[15]!;
  return [x / w, y / w, z / w];
}

describe('render math smoke test', () => {
  it('projects the player cube into clip space', () => {
    const camera = new Camera();
    const pose = camera.poseFor([0, 0, 0]);
    const aspect = 1.1;
    const view = mat4LookAt(pose.eye, pose.target, [0, 1, 0]);
    const proj = mat4PerspectiveZO(pose.fovYRad, aspect, 0.1, 200);
    const vp = mat4Multiply(proj, view);
    const model = mat4Multiply(mat4Multiply(mat4Translation(0, 0, 0), mat4RotationY(0)), mat4Scale(1));
    const mvp = mat4Multiply(vp, model);

    const verts = cubeVertices();
    expect(verts.length).toBe(108);
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i < verts.length; i += 3) {
      const p = transform(mvp, [verts[i]!, verts[i + 1]!, verts[i + 2]!]);
      minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]);
      minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]);
      minZ = Math.min(minZ, p[2]); maxZ = Math.max(maxZ, p[2]);
    }
    expect(Number.isFinite(maxX)).toBe(true);
    expect(maxX).toBeGreaterThan(-1);
    expect(minX).toBeLessThan(1);
    expect(maxY).toBeGreaterThan(-1);
    expect(minY).toBeLessThan(1);
    expect(minZ).toBeGreaterThanOrEqual(0);
    expect(maxZ).toBeLessThanOrEqual(1);
  });
});
