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

  addYaw(delta: number): void {
    this.yaw += delta;
  }

  addPitch(delta: number): void {
    this.pitch = clamp(this.pitch + delta, -1.5, 1.5);
  }

  toggleMode(): void {
    this.mode = this.mode === 'third' ? 'first' : 'third';
  }

  poseFor(player: [number, number, number]): CameraPose {
    const f = this.forward();
    if (this.mode === 'first') {
      const eye: [number, number, number] = [player[0], player[1] + 1.6, player[2]];
      return {
        eye,
        target: [eye[0] + f[0], eye[1] + f[1], eye[2] + f[2]],
        fovYRad: toRad(75),
      };
    }
    const eye: [number, number, number] = [
      player[0] - f[0] * this.dist,
      player[1] + this.height,
      player[2] - f[2] * this.dist,
    ];
    return { eye, target: [player[0], player[1] + 1.2, player[2]], fovYRad: toRad(60) };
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
