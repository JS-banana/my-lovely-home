import {
  BoxGeometry,
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  Shape,
  ShapeGeometry,
  Vector2,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

/** Batch only static siblings belonging to one pick target, in that target's local space. */
export function batchStaticParts(group: Group) {
  const batches = new Map<string, Mesh[]>()
  for (const part of group.children) {
    if (
      !(part instanceof Mesh) ||
      'isReflector' in part ||
      part.children.length ||
      Object.keys(part.userData).length ||
      Array.isArray(part.material) ||
      !part.material.depthWrite ||
      part.material.opacity < 1
    )
      continue
    const key = [
      part.material.id,
      part.castShadow,
      part.receiveShadow,
      !!part.geometry.index,
      ...Object.keys(part.geometry.attributes),
    ].join(':')
    const batch = batches.get(key) ?? []
    batch.push(part)
    batches.set(key, batch)
  }
  for (const batch of batches.values()) {
    if (batch.length < 2) continue
    const parts = batch.map((part) => {
      part.updateMatrix()
      return part.geometry.clone().applyMatrix4(part.matrix)
    })
    const geometry = mergeGeometries(parts)
    for (const part of parts) part.dispose()
    if (!geometry) continue
    const mesh = new Mesh(geometry, batch[0].material)
    mesh.castShadow = batch[0].castShadow
    mesh.receiveShadow = batch[0].receiveShadow
    group.remove(...batch)
    for (const part of batch) part.geometry.dispose()
    group.add(mesh)
  }
}

/** A recessed backing for small gaps between independently traced floors and walls.
 * Keep the floor UVs continuous and leave the floor used by picking/walking intact. */
export function floorJointGeometry(polygon: [number, number][]) {
  const inset = 0.075
  const points = polygon.map(([x, z]) => new Vector2(x, -z))
  return new ShapeGeometry(
    points.map((a, i) => {
      const b = points[(i + 1) % points.length]
      const along = b.clone().sub(a).setLength(inset)
      const across = new Vector2(-along.y, along.x)
      return new Shape([
        a.clone().sub(along).add(across),
        b.clone().add(along).add(across),
        b.clone().add(along).sub(across),
        a.clone().sub(along).sub(across),
      ])
    }),
  )
}

/** A closed fabric envelope. The two broad faces share a pinched, wavy perimeter. */
export function pillowGeometry(width: number, height: number, depth: number) {
  const shape = new BoxGeometry(2, 2, 2, 22, 2, 14)
  const p = shape.getAttribute('position')
  const uv = shape.getAttribute('uv')
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i)
    const loft = ((1 - x * x) * (1 - z * z)) ** 0.53
    const gather = 0.045 * Math.sin(22 * x + 3 * z) * z ** 6 + 0.035 * Math.cos(15 * z - x) * x ** 6
    p.setXYZ(
      i,
      x * width * (0.48 + 0.02 * z ** 4),
      height * (y * (0.06 + 0.44 * loft) + gather),
      z * depth * (0.47 + 0.03 * x ** 4),
    )
    uv.setXY(i, (x * width) / 2, (z * depth) / 2)
  }
  shape.computeVertexNormals()
  return shape
}

/** Coordinates are relative to the top of the mattress, with the foot at +Z.
 * Ease the perimeter over the mattress and keep the underside continuous at the hem. */
export function duvetGeometry(width: number, depth: number, loft: number) {
  const shape = new BoxGeometry(2, 2, 2, 52, 1, 44)
  const p = shape.getAttribute('position'),
    uv = shape.getAttribute('uv')
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i),
      v = (p.getZ(i) + 1) / 2,
      top = p.getY(i) > 0
    const side = Math.abs(u) ** 12,
      foot = v ** 12
    const edge = 1 - (1 - side) * (1 - foot)
    const ripple = Math.sin(11 * u + 5 * v) + 0.42 * Math.sin(24 * v - 9 * u)
    const tuck = Math.exp(-(((v - 0.09 - 0.026 * Math.sin(u * 7)) / 0.052) ** 2))
    const fall = loft * (1.65 * edge + 0.19 * ripple * edge)
    const fold = 0.22 * ripple + 0.1 * Math.sin(24 * u + 7 * v) + 0.07 * Math.cos(38 * u - 15 * v)
    const puff = 0.98 + fold + 0.58 * tuck + 0.36 * Math.cos(3 * u - 8 * v)
    const seam = 1 - (1 - edge) * (1 - (1 - v) ** 24)
    const y = (top ? loft * (0.16 + (1 - seam) * puff) : -0.003) - fall
    const x = width * u * (0.54 - side * 0.039) + side * 0.007 * Math.sin(v * 26)
    const z =
      depth * (-0.211 + 0.756 * v - 0.044 * foot) +
      0.023 * Math.cos(6 * u + 3 * v) * (1 - v) ** 3 +
      0.008 * ripple * foot
    p.setXYZ(i, x, y, z)
    uv.setXY(i, u * width * 0.56, v * depth * 0.79)
  }
  shape.computeVertexNormals()
  return shape
}

/** A single outline drives the cutout and the tapered inner surface of the bowl. */
export function basinGeometry(width: number, depth: number, drop: number) {
  const positions: number[] = []
  const indices: number[] = []
  const radius = Math.min(width, depth) * 0.085
  const outline: Vector2[] = []
  for (let quadrant = 0; quadrant < 4; quadrant++) {
    for (let i = 0; i <= 6; i++) {
      const angle = ((quadrant + i / 6) * Math.PI) / 2
      outline.push(
        new Vector2(
          (quadrant === 0 || quadrant === 3 ? 1 : -1) * (width / 2 - radius) +
            radius * Math.cos(angle),
          (quadrant < 2 ? 1 : -1) * (depth / 2 - radius) + radius * Math.sin(angle),
        ),
      )
    }
  }
  const count = outline.length
  for (const [ratio, height] of [
    [1, 0],
    [0.99, 0.07],
    [0.92, 0.82],
    [0.9, 0.93],
    [0.86, 0.99],
    [0.81, 1],
  ]) {
    const start = positions.length / 3
    for (const [i, point] of outline.entries()) {
      positions.push(point.x * ratio, -drop * height, point.y * ratio)
      if (start) {
        const a = start + i,
          b = start + ((i + 1) % count)
        indices.push(a - count, a, b, b, b - count, a - count)
      }
    }
  }
  const center = positions.length / 3
  positions.push(0, -drop, 0)
  for (let i = 0; i < count; i++)
    indices.push(center, center - count + ((i + 1) % count), center - count + i)
  const bowl = new BufferGeometry()
  bowl.setAttribute('position', new Float32BufferAttribute(positions, 3))
  bowl.setIndex(indices)
  bowl.computeVertexNormals()
  return { bowl, aperture: new Shape(outline) }
}
