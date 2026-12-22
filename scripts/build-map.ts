// Draws client/src/africa.json, the outlines used by the locator map, from Natural Earth data (world-atlas).
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { geoAzimuthalEqualArea, geoPath } from 'd3-geo';
import type { Feature, MultiPolygon, Polygon, Position } from 'geojson';
import { feature, merge } from 'topojson-client';
import type { GeometryCollection, MultiPolygon as TopoMulti, Polygon as TopoPolygon, Topology } from 'topojson-specification';

type Shape = (TopoPolygon | TopoMulti) & { properties: { name: string } };
const file = createRequire(import.meta.url).resolve('world-atlas/countries-50m.json');
const atlas = JSON.parse(readFileSync(file, 'utf8')) as Topology<{ countries: GeometryCollection<{ name: string }> }>;
const shapes = atlas.objects.countries.geometries as Shape[];

// ISO 3166 numeric codes, as the atlas uses them.
const ISO: Record<string, string> = {
  '012': 'DZ', '024': 'AO', '204': 'BJ', '072': 'BW', '854': 'BF', '108': 'BI', '132': 'CV', '120': 'CM', '140': 'CF', '148': 'TD', '174': 'KM',
  '178': 'CG', '180': 'CD', '384': 'CI', '262': 'DJ', '818': 'EG', '226': 'GQ', '232': 'ER', '748': 'SZ', '231': 'ET', '266': 'GA', '270': 'GM',
  '288': 'GH', '324': 'GN', '624': 'GW', '404': 'KE', '426': 'LS', '430': 'LR', '434': 'LY', '450': 'MG', '454': 'MW', '466': 'ML', '478': 'MR',
  '480': 'MU', '504': 'MA', '508': 'MZ', '516': 'NA', '562': 'NE', '566': 'NG', '646': 'RW', '678': 'ST', '686': 'SN', '690': 'SC', '694': 'SL',
  '706': 'SO', '710': 'ZA', '728': 'SS', '729': 'SD', '834': 'TZ', '768': 'TG', '788': 'TN', '800': 'UG', '894': 'ZM', '716': 'ZW', '732': 'EH',
};

const width = 480;
const height = 500;
const projection = geoAzimuthalEqualArea().rotate([-17, -1]).fitExtent([[6, 6], [width - 6, height - 6]], {
  type: 'MultiPoint', coordinates: [[-25.3, 16], [57.8, -20.2], [10, 37.4], [20, -34.9]],
});
const draw = geoPath(projection).digits(1);

// Natural Earth draws the part of Western Sahara that Morocco controls as Morocco. This site shows the whole
// territory as disputed, so Morocco is cut at 27°40' N, the northern border of Western Sahara on UN maps.
const BORDER = 27 + 40 / 60;

function cut(shape: Polygon | MultiPolygon, north: boolean): MultiPolygon {
  const inside = ([, lat]: Position) => (north ? lat! >= BORDER : lat! <= BORDER);
  const rings = (shape.type === 'Polygon' ? [shape.coordinates] : shape.coordinates).map(([outer]) => {
    const points = outer!.slice(1);
    return points.flatMap((point, i) => {
      const previous = points.at(i - 1)!;
      const crossing: Position = [previous[0]! + ((point[0]! - previous[0]!) * (BORDER - previous[1]!)) / (point[1]! - previous[1]!), BORDER];
      if (inside(point)) return inside(previous) ? [point] : [crossing, point];
      return inside(previous) ? [crossing] : [];
    });
  });
  return { type: 'MultiPolygon', coordinates: rings.filter((ring) => ring.length > 2).map((ring) => [[...ring, ring[0]!]]) };
}

const outline = (id: string) => (feature(atlas, shapes.find((s) => s.id === id)!) as Feature<Polygon | MultiPolygon>).geometry;

const countries = Object.entries(ISO).map(([id, iso]) => {
  // The UN and the African Union count Somaliland as part of Somalia, so the two shapes are joined.
  const parts = shapes.filter((s) => s.id === id || (iso === 'SO' && s.properties.name === 'Somaliland'));
  if (!parts.length) throw new Error(`No outline for ${iso}`);
  let shape: Polygon | MultiPolygon = parts.length > 1 ? merge(atlas, parts) : outline(id);
  if (iso === 'MA') shape = cut(shape, true);
  if (iso === 'EH') {
    const south = cut(outline('504'), false).coordinates;
    shape = { type: 'MultiPolygon', coordinates: [...south, ...(shape.type === 'Polygon' ? [shape.coordinates] : shape.coordinates)] };
  }
  const [x, y] = draw.centroid(shape);
  return { iso, d: draw(shape), x: Math.round(x), y: Math.round(y), tiny: draw.area(shape) < 60 };
});

writeFileSync(new URL('../client/src/africa.json', import.meta.url), JSON.stringify({ width, height, countries }) + '\n');
console.log(`Drew ${countries.length} outlines`);
