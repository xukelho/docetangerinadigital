# Pedorido from Rio Mau

The camera looks from the Rio Mau side towards the midpoint of the nearer
Arda bridge. Local coordinates are metres east, up and south from a point
near Igreja Matriz de Pedorido. Water is at zero.

## Tuning the view

After Start, open Scene settings. Copy values exports JSON matching the
defaults in `settings.ts`. Adjustments last until page reload.

- The camera starts 300 m from the deck midpoint and 70 m above water.
- Height-map intensity multiplies elevations. The deck and building
  foundations follow the terrain. At 1× the original elevations are preserved.
- Draw radius is horizontal distance from the bridge midpoint, initially 2500 m.
- Level 1 preserves the original blocks. Level 2 adds roof forms and bridge
  curbs and pier caps. Level 3 adds windows, doors and railings. Level 4
  adds window projections, bridge beams and road markings. These details
  are illustrative.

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

Browsers without WebGL render the same geometry in a worker using a software
depth buffer. All map resources ship with the page.
