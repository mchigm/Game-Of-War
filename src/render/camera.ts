export type CameraMode = 'first' | 'third';

export interface CameraPose {
  eye: [number, number, number];
  target: [number, number, number];
  fovYRad: number;
}

/** Orbital/look camera. Toggling `mode` switches between 1st and 3rd person. */
export class Camera {
  mode: CameraMode = 'third';
  yaw = 0;
  pitch = -0.25;
  dist = 8;
  height = 3;
  /** View lean: -1 = lean left, +1 = lean right (screen-space). */
  lean = 0;
  /** Vertical lean: -1 = lean down (focus ground), +1 = lean up (look over). */
  leanY = 0;

  addYaw(delta: number): void {
    this.yaw += delta;
  }

  addPitch(delta: number): void {
    this.pitch = clamp(this.pitch + delta, -1.5, 1.5);
  }

  setLean(lean: number): void {
    this.lean = clamp(lean, -1, 1);
  }

  setLeanY(leanY: number): void {
    this.leanY = clamp(leanY, -1, 1);
  }

  toggleMode(): void {
    this.mode = this.mode === 'third' ? 'first' : 'third';
  }

  poseFor(player: [number, number, number]): CameraPose {
    const f = this.forward();
    // Screen-right at yaw 0 is +X (Babylon's left-handed view; screen-left is −X).
    const rx = Math.cos(this.yaw);
    const rz = -Math.sin(this.yaw);
    const lean = this.lean;
    const leanY = this.leanY;
    if (this.mode === 'first') {
      const eye: [number, number, number] = [
        player[0] + rx * 0.4 * lean,
        player[1] + 1.6 + 0.45 * leanY,
        player[2] + rz * 0.4 * lean,
      ];
      return {
        eye,
        target: [eye[0] + f[0], eye[1] + f[1], eye[2] + f[2]],
        fovYRad: toRad(75),
      };
    }
    const eye: [number, number, number] = [
      player[0] - f[0] * this.dist + rx * 1.2 * lean,
      player[1] + this.height + 0.8 * leanY,
      player[2] - f[2] * this.dist + rz * 1.2 * lean,
    ];
    return {
      eye,
      target: [
        player[0] + rx * 0.6 * lean,
        player[1] + 1.2 + 0.5 * leanY,
        player[2] + rz * 0.6 * lean,
      ],
      fovYRad: toRad(60),
    };
  }

  /** Unit forward vector (matches sim convention: +Z at yaw 0). */
  private forward(): [number, number, number] {
    const cp = Math.cos(this.pitch);
    return [Math.sin(this.yaw) * cp, Math.sin(this.pitch), Math.cos(this.yaw) * cp];
  }
}

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}
