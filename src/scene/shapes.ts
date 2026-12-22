import * as THREE from 'three'
import type { Segment } from './hairline'

const ARC_STEPS = 16

/** Points around a flat rounded square, each with its outward direction. */
function ring(size: number, radius: number, y: number) {
  const c = size / 2 - radius
  const points: THREE.Vector3[] = []
  const normals: THREE.Vector3[] = []
  for (const [sx, sz, from] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]])
    for (let i = 0; i <= ARC_STEPS; i++) {
      const a = (from + i / ARC_STEPS) * (Math.PI / 2)
      const n = new THREE.Vector3(Math.cos(a), 0, Math.sin(a))
      normals.push(n)
      points.push(new THREE.Vector3(sx * c + n.x * radius, y, sz * c + n.z * radius))
    }
  return { points, normals }
}

const next = <T>(list: T[], i: number) => list[(i + 1) % list.length]

export const outline = (size: number, radius: number): Segment[] => {
  const { points } = ring(size, radius, 0)
  return points.map((p, i) => [p, next(points, i)])
}

/**
 * The lines below the top face, with the directions of the side faces they
 * border. The shader uses those to hide whatever the slab itself would cover.
 */
export function slabEdges(size: number, radius: number, depth: number) {
  const top = ring(size, radius, 0)
  const bottom = ring(size, radius, -depth).points
  const facing = top.normals.map((n, i) => n.clone().add(next(top.normals, i)).normalize())
  const segments: Segment[] = []
  const n1: THREE.Vector3[] = []
  const n2: THREE.Vector3[] = []
  bottom.forEach((p, i) => {
    const before = facing[(i + facing.length - 1) % facing.length]
    segments.push([p, next(bottom, i)], [top.points[i], p])
    n1.push(facing[i], before)
    n2.push(facing[i], facing[i])
  })
  return { segments, n1, n2 }
}

/** The side of the slab as a surface facing outwards. */
export function slabSide(size: number, radius: number, depth: number) {
  const top = ring(size, radius, 0).points
  const bottom = ring(size, radius, -depth).points
  const g = new THREE.BufferGeometry()
  g.setFromPoints(
    top.flatMap((t, i) => [t, next(top, i), bottom[i], next(top, i), next(bottom, i), bottom[i]]),
  )
  return g
}
