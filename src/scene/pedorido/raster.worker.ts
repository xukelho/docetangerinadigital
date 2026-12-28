import { relief } from './model'
import { architecture } from './structures'
import { rasterizer, type Lens } from './raster'
import type { Settings } from './settings'

type MapData = { data: ArrayBuffer; banks: Uint8ClampedArray }
export type RasterFrame = { frame: ImageData; ranges: Uint16Array }
export type ViewRequest = { width: number; height: number; scale: number; lens: Lens; values: Settings }

function prepare({ data, banks }: MapData) {
  const ground = relief(data)
  const { geometry, ends } = architecture(ground)
  let draw: ReturnType<typeof rasterizer>
  let w = 0, h = 0
  return ({ width, height, scale, lens, values }: ViewRequest) => {
    if (w !== width || h !== height) {
      w = width
      h = height
      draw = rasterizer(w, h, banks)
    }
    const frame = new ImageData(w, h)
    geometry.setDrawRange(0, ends[values.structureDetail - 1])
    const ranges = draw(lens, ground, geometry, values, frame, scale).slice()
    self.postMessage({ frame, ranges } satisfies RasterFrame, { transfer: [frame.data.buffer, ranges.buffer] })
  }
}

let render: ReturnType<typeof prepare>
self.onmessage = ({ data }: MessageEvent<MapData | ViewRequest>) => {
  if ('banks' in data) render = prepare(data)
  else render(data)
}
