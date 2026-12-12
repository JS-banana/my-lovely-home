import type { Material, Object3D } from 'three'
import type { HomeSceneData } from './home-model-types'

/** Look into the fronts of the large fixed furnishings when first opening a room. */
export function roomViewCorner(furniture: HomeSceneData['furniture'], room: string) {
  let x = 0,
    z = 0
  for (const item of furniture) {
    if (
      item.room !== room ||
      !['cabinet', 'sideboard', 'screen', 'mirror', 'laundry', 'hood', 'liftingDesk'].includes(
        item.kind,
      )
    )
      continue
    const area = item.size[0] * item.size[2]
    x += area * Math.sin(item.rotation ?? 0)
    z += area * Math.cos(item.rotation ?? 0)
  }
  // A quarter turn rounded in the source may leave a tiny negative cosine.
  return [x < -0.001 ? -1 : 1, z < -0.001 ? -1 : 1] as const
}

export function inside(x: number, z: number, polygon: [number, number][]) {
  let hit = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, zi] = polygon[i],
      [xj, zj] = polygon[j]
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) hit = !hit
  }
  return hit
}

// Prefer a room's main activity over incidental storage or a light fixture.
const walkSubjects = [
  'liftingDesk',
  'bed',
  'dining',
  'coffee',
  'basin',
  'shower',
  'counter',
  'sofa',
  'laundry',
]

/** Frame a walk from geometry alone. Never derive or export a photographic position. */
export function walkEntry(
  room: HomeSceneData['rooms'][number],
  furniture: HomeSceneData['furniture'],
  passable: (x: number, z: number) => boolean,
) {
  const candidates = furniture.filter((item) => item.room === room.id)
  const subject = walkSubjects
    .map((kind) => candidates.find((item) => item.kind === kind))
    .find(Boolean)
  const [tx, tz] = subject?.position ?? room.label
  const ty = subject ? Math.min(1.2, Math.max(0.75, subject.size[2] + 0.1)) : 1.15
  const xs = room.polygon.map(([x]) => x)
  const zs = room.polygon.map(([, z]) => z)
  const left = Math.min(...xs),
    back = Math.min(...zs)
  const dx = (Math.max(...xs) - left) / 10,
    dz = (Math.max(...zs) - back) / 10
  let best = 0
  let position: [number, number, number] | undefined
  // Fixed sample count, only on entry. Look along the room and avoid aiming across a corner.
  for (let i = 1; i < 10; i++) {
    for (let j = 1; j < 10; j++) {
      const x = left + dx * i,
        z = back + dz * j
      const score = Math.hypot(x - tx, z - tz) - 0.25 * Math.min(Math.abs(x - tx), Math.abs(z - tz))
      if (score <= best || !inside(x, z, room.polygon) || !passable(x, z)) continue
      if ([0.25, 0.5, 0.75].some((t) => !inside(x + (tx - x) * t, z + (tz - z) * t, room.polygon)))
        continue
      best = score
      position = [x, 1.55, z]
    }
  }
  return position && { room: room.id, position, target: [tx, ty, tz] }
}

type WallPlane = {
  midpoint: { x: number; y: number }
  normal: { x: number; y: number }
}

/** Match a finish to a parallel wall within reach. At an inside corner the
 * nearer wall wins, independent of the order used to trace the floor plan. */
export function supportingWall<T extends WallPlane & { thickness: number; length: number }>(
  walls: T[],
  x: number,
  z: number,
  rotation: number,
  width: number,
  depth: number,
) {
  let closest: T | undefined
  let gap = 0.15
  for (const wall of walls) {
    const { normal, midpoint } = wall
    if (Math.abs(normal.x * Math.sin(rotation) + normal.y * Math.cos(rotation)) < 0.99) continue
    const dx = x - midpoint.x,
      dz = z - midpoint.y
    if (Math.abs(dx * normal.y - dz * normal.x) >= (wall.length + width) / 2) continue
    const distance = Math.abs(dx * normal.x + dz * normal.y) - (wall.thickness + depth) / 2
    if (distance < gap) {
      gap = distance
      closest = wall
    }
  }
  return closest
}

/** The eye must actually cross the wall, even when looking almost straight down. */
export function isFrontWall(eyeX: number, eyeZ: number, wall: WallPlane, room: [number, number]) {
  const { midpoint, normal } = wall
  const side = (x: number, z: number) => (x - midpoint.x) * normal.x + (z - midpoint.y) * normal.y
  return side(eyeX, eyeZ) * side(...room) < 0
}

/** Runtime material emphasis at the scene's real mesh consumer. */
export function createMaterialContextUpdater() {
  const baselines = new WeakMap<
    Material,
    Pick<Material, 'opacity' | 'transparent' | 'depthWrite'>
  >()
  return (mesh: { material: Material }, context: boolean) => {
    const material = mesh.material
    let base = baselines.get(material)
    if (!base) {
      base = {
        opacity: material.opacity,
        transparent: material.transparent,
        depthWrite: material.depthWrite,
      }
      baselines.set(material, base)
    }
    material.transparent = context || base.transparent
    material.opacity = base.opacity * (context ? 0.2 : 1)
    material.depthWrite = context ? false : base.depthWrite
  }
}

export function updateContinuationVisibility(
  entries: Iterable<{ g: Object3D; members: ReadonlyArray<{ id: string }> }>,
  state: { mode: 'home' | 'pipes'; showRoutes: boolean; visibleIds: ReadonlySet<string> },
) {
  for (const { g, members } of entries)
    g.visible =
      state.mode === 'pipes' &&
      state.showRoutes &&
      members.every((item) => state.visibleIds.has(item.id))
}
