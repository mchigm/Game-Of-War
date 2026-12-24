/** Sector partitioning of the global world. Each sector is a CRDT shard synced independently. */

export function sectorIdFor(x: number, z: number, size: number): string {
  return `${Math.floor(x / size)}:${Math.floor(z / size)}`;
}

/** Sector ids within `radius` sectors of the center sector (for nearby-shard sync). */
export function sectorsNear(centerX: number, centerZ: number, size: number, radius: number): string[] {
  const out: string[] = [];
  for (let dx = -radius; dx <= radius; dx++) {
    for (let dz = -radius; dz <= radius; dz++) {
      out.push(sectorIdFor(centerX + dx * size, centerZ + dz * size, size));
    }
  }
  return out;
}
