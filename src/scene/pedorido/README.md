# Pedorido from Rio Mau

The view starts above the Rio Mau bank of the Douro, facing south towards the
mouth of the Arda. Local coordinates are metres east, up and south from a
point near Igreja Matriz de Pedorido (41.04754° N, 8.3799° W), with the
water surface at zero. The initial camera is 460 m from its target and
about 176 m above water so both bridges and the tributary are visible.

## Tuning the view

After Start, open Scene settings. Copy values exports JSON with the keys
used by `defaults` in `settings.ts`. Adjustments last until page reload.
The outline and particle span use CSS pixels. The camera distance is
measured in metres along the viewing direction. River speeds are nominal
metres per second with small variations between particles.

## Sources and interpretation

- Building footprints, roads and water come from [OpenFreeMap](https://openfreemap.org/)
  vector tiles at zoom 14, using the [OpenMapTiles](https://openmaptiles.org/)
  schema. © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).
  The derived OpenStreetMap data is available under the
  [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/).
- Elevation is adapted from [Mapzen Terrarium tiles on AWS](https://registry.opendata.aws/terrain-tiles/)
  at zoom 13, including EU-DEM, produced using Copernicus data and information
  funded by the European Union. The mesh interpolates the raster and blends
  the banks and bridge approaches into the level water.
- The model simplifies footprints of at least 24 m² and uses 7 m for blocks
  with the standard 5 m tile height. Road widths by class, bridge piers,
  deck heights, river paths and flow speeds are illustrative. This is a
  landscape illustration, unsuitable for navigation or measurement.

## Rebuilding the data

Run from the repository root with Python 3.11+ in a virtual environment.

```sh
python -m pip install mapbox-vector-tile shapely numpy scipy pillow
python scripts/pedorido.py /tmp/pedorido-tiles
```

The cache holds downloaded PBF and PNG files. If the pinned OpenFreeMap
snapshot expires, update `PLANET` from the tile template in
[the current TileJSON](https://tiles.openfreemap.org/planet) and use a new cache.

- `map.json` holds the grid axes, bounds and extrusions. Each block contains
  bottom and top elevations followed by alternating east and south coordinates.
- `relief.bin` contains little-endian unsigned 16-bit decimetres in rows
  from north to south, with east increasing within each row.
- `banks.png` encodes signed distances from the water and roads in the red
  and green channels. One metre equals six levels around a boundary value of 128.
- `panorama.png` is a separate fallback render of the same model for browsers
  without WebGL. It uses a fixed 460 m projection and the lens in
  `Panorama.tsx` at 2× resolution. Red stores contour brightness, green stores
  the distance to the nearest inked texel at 16 levels per texel, and blue
  flags water. The fallback approximates camera travel by scaling around the
  target. Refresh this projection separately if the model changes.

All map resources ship with the page. The browser does not request external tiles.
