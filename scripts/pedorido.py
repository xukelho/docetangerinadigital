"""Rebuild the small local map bundle. Run from the repository root with Python 3.11+.
pip install mapbox-vector-tile shapely numpy scipy pillow
python scripts/pedorido.py /path/to/tile-cache

Source data and transformations are documented in src/scene/pedorido/README.md.
"""
import gzip
import json
import math
import sys
import urllib.request
from pathlib import Path

import mapbox_vector_tile
import numpy as np
import shapely as sh
from PIL import Image, ImageDraw
from scipy.ndimage import distance_transform_edt, gaussian_filter, map_coordinates
from scipy.interpolate import RegularGridInterpolator
from shapely.affinity import affine_transform
from shapely.geometry import box, shape

CACHE = Path(sys.argv[1])
CACHE.mkdir(exist_ok=True, parents=True)
OUT = Path('src/scene/pedorido')
PLANET = 'https://tiles.openfreemap.org/planet/20261220_080001_pt'
DEM = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/13'
# Local metres east and south of Igreja Matriz de Pedorido. OMT at z14 uses
# 4096 units per tile. At z13 a Terrarium pixel spans 32 of these units.
UNIT = math.cos(math.radians(41.04754)) * 40075016.68 / 2**26
X0, Z0 = 7810 * 4096 + 2546, 6140 * 4096 - 326
LEFT, TOP, WIDTH, HEIGHT = -1536, -768, 2816, 2048
extent = box(LEFT, TOP, LEFT + WIDTH, TOP + HEIGHT)


def tile(url, name):
    path = CACHE / name
    if not path.exists():
        with urllib.request.urlopen(f'{url}/{name.replace("-", "/")}', timeout=30) as response:
            body = response.read()
            path.write_bytes(gzip.decompress(body) if body.startswith(b'\x1f\x8b') else body)
    return path


def features():
    for x in range(7809, 7812):
        for z in range(6139, 6141):
            dx, dz = (x * 4096 - X0) * UNIT, (z * 4096 - Z0) * UNIT
            limit = box(dx, dz, dx + 4096 * UNIT, dz + 4096 * UNIT)
            data = mapbox_vector_tile.decode(tile(PLANET, f'{x}-{z}.pbf').read_bytes(),
                                            default_options={'y_coord_down': True})
            for layer in ['building', 'water', 'transportation']:
                for f in data[layer]['features']:
                    geom = affine_transform(shape(f['geometry']), [UNIT, 0, 0, UNIT, dx, dz])
                    for p in sh.get_parts(geom):
                        if extent.intersects(p) and limit.intersects(p):
                            yield layer, f['properties'], p, limit


def signed_distance(geometries):
    # Positive in the feature. Stored in metres, so fragment derivatives can
    # keep the outline width constant as the camera moves.
    image = Image.new('L', (WIDTH, HEIGHT))
    draw = ImageDraw.Draw(image)
    for polygon in sh.get_parts(sh.union_all(geometries)):
        if polygon.geom_type != 'Polygon':
            continue
        for ring in [polygon.exterior, *polygon.interiors]:
            draw.polygon([(x - LEFT, z - TOP) for x, z in ring.coords],
                         255 if ring == polygon.exterior else 0)
    mask = np.array(image) > 0
    return gaussian_filter(distance_transform_edt(mask) - distance_transform_edt(~mask), 1.05)


def elevation(x, z):
    def read(i, j):
        a = np.asarray(Image.open(tile(DEM, f'{i}-{j}.png')), dtype=float)
        return a[:, :, 0] * 256 + a[:, :, 1] + a[:, :, 2] / 256 - 32768
    tiles = np.block([[read(i, j) for i in range(3903, 3907)] for j in range(3069, 3072)])
    return map_coordinates(tiles, [(Z0 + z / UNIT) / 32 - 3069 * 256 - .5,
                                   (X0 + x / UNIT) / 32 - 3903 * 256 - .5], order=3)


water, roads, houses, bridges = [], [], [], []
road_width = {'primary': 12, 'secondary': 10, 'tertiary': 9, 'minor': 7, 'service': 5}
for layer, props, p, clip in features():
    if layer == 'water' and p.area > 1500:
        water.append(p.intersection(clip))
    elif layer == 'building' and not props.get('hide_3d') and clip.contains(p.centroid):
        if p.area >= 24 and extent.contains(p) and p.centroid.y > -270:
            houses.append((p.simplify(1.25), props['render_height']))
    elif layer == 'transportation' and p.geom_type == 'LineString':
        width = road_width.get(props.get('class'))
        if width and not props.get('brunnel'):
            roads.append(p.buffer(width / 2))
        elif width and props.get('brunnel') == 'bridge' and p.length > 100 and p.distance(sh.Point(200, 0)) < 100:
            bridges.append((p, max(width, 9)))
            roads.append(p.buffer(width / 2))

shore = signed_distance(water)
street = signed_distance(roads)
mask = np.stack([shore, street, np.zeros_like(shore)], axis=2)
Image.fromarray(np.clip(np.round(128 + mask * 6), 0, 255).astype('uint8')).save(OUT / 'banks.png', optimize=True)


# Use a fine grid around the confluence and coarser samples on distant ridges.
def axis(start, end):
    return np.r_[np.arange(start, -900, 20), np.arange(-900, 900, 6), np.arange(900, end + 1, 20)]


xs, zs = axis(-7200, 5400), axis(-1500, 5900)
x, z = np.meshgrid(xs, zs)
distance = -map_coordinates(shore, [z - TOP, x - LEFT], order=1, cval=-500)
# Clamp the reservoir to one plane. EU-DEM smooths over both shorelines and
# low terraces, so blend out of the flat area over the first few metres.
base = np.maximum(0, elevation(x, z) - 13)
bank = np.clip((distance - 3) / 24, 0, 1)
height = np.maximum(base * bank, 7 * (1 - np.exp(-np.maximum(distance - 4, 0) / 28)))
# Recover approaches lost in the coarser elevation raster. Set both ends
# of a deck on level ground and blend it into the roads beyond each abutment.
for p, width in bridges:
    for east, south in p.coords:
        approach = np.clip((np.hypot(x - east, z - south) - 5) / 39, 0, 1)
        height = np.maximum(height, (9.5 - 9.5 * approach ** 2) * np.clip((distance - 4) / 9, 0, 1))
height = np.round(height * 10).astype('<u2')
height.tofile(OUT / 'relief.bin')
sample = RegularGridInterpolator((zs, xs), height.astype(float) / 10)
blocks = []
bases = []
decks = []


def block(p, bottom, top):
    coords = np.array(p.exterior.coords[:-1]).round(1)
    blocks.append([round(float(bottom), 1), round(float(top), 1), *coords.flatten().tolist()])


for p, h in houses:
    surface = sample(np.array(p.exterior.coords)[:, ::-1])
    block(p, surface.min() - 3, surface.max() + (h if h != 5 else 7))
    bases.append(round(float(surface.max()), 1))

for p, width in bridges:
    floor = sample(np.array(p.coords)[:, ::-1]).max() + .6
    decks.append({'index': len(blocks), 'width': width,
                  'ends': np.array([p.coords[0], p.coords[-1]]).round(1).tolist()})
    block(p.buffer(width / 2, cap_style='square'), floor - 2.2, floor)
    for t in [.18, .4, .6, .82]:
        pier = sh.LineString([p.interpolate(t * p.length + offset) for offset in [-1.4, 1.4]])
        block(pier.buffer(width * .36, cap_style='flat'), -2, floor - 2.1)

data = {'x': xs.tolist(), 'z': zs.tolist(), 'mask': [LEFT, TOP, WIDTH, HEIGHT],
        'blocks': blocks, 'bases': bases, 'decks': decks}
(OUT / 'map.json').write_text(json.dumps(data, separators=(',', ':')) + '\n')
print(f'{len(houses)} buildings, {len(bridges)} bridges. Grid {len(xs)} × {len(zs)}.')
