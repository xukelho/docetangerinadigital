import * as THREE from 'three'
import { GEM_RADIUS } from './sim'

type Face = { normal: THREE.Vector3; corners: THREE.Vector3[] }

/** The 12 pentagons of the dodecahedron, corners counter-clockwise from outside. */
const faces: Face[] = (() => {
  const g = new THREE.DodecahedronGeometry(GEM_RADIUS, 0)
  const pos = g.getAttribute('position')
  const nor = g.getAttribute('normal')
  const list: Face[] = []
  for (let i = 0; i < pos.count; i++) {
    const n = new THREE.Vector3().fromBufferAttribute(nor, i).normalize()
    const p = new THREE.Vector3().fromBufferAttribute(pos, i)
    let f = list.find((x) => x.normal.dot(n) > 0.99)
    if (!f) list.push((f = { normal: n, corners: [] }))
    if (!f.corners.some((c) => c.distanceTo(p) < 1e-3)) f.corners.push(p)
  }
  for (const f of list) {
    const c = f.corners.reduce((s, p) => s.add(p), new THREE.Vector3()).divideScalar(f.corners.length)
    const u = f.corners[0].clone().sub(c).normalize()
    const v = f.normal.clone().cross(u)
    const angle = (p: THREE.Vector3) => Math.atan2(p.clone().sub(c).dot(v), p.clone().sub(c).dot(u))
    f.corners.sort((a, b) => angle(a) - angle(b))
  }
  return list
})()

/** Orientation that puts one face flat on the platform. */
export const REST = new THREE.Quaternion().setFromUnitVectors(
  faces.reduce((m, f) => (f.normal.y < m.normal.y ? f : m)).normal,
  new THREE.Vector3(0, -1, 0),
)

/** The 30 edges. */
export const EDGES: [THREE.Vector3, THREE.Vector3][] = []
for (const { corners } of faces)
  corners.forEach((a, i) => {
    const b = corners[(i + 1) % 5]
    // Neighbouring faces run along their shared edge in opposite directions; keep one.
    if (a.x + a.y * 3.1 + a.z * 7.7 < b.x + b.y * 3.1 + b.z * 7.7) EDGES.push([a, b])
  })

/** Random points along the edges, for the digitize cubes. */
export function framePoints(perEdge: number) {
  const jitter = () => (Math.random() - 0.5) * 0.03
  return EDGES.flatMap(([a, b]) =>
    Array.from({ length: perEdge }, (_, k) =>
      a
        .clone()
        .lerp(b, (k + Math.random()) / perEdge)
        .add(new THREE.Vector3(jitter(), jitter(), jitter())),
    ),
  )
}
