// The street map under the prices: OpenStreetMap data as vector tiles from OpenFreeMap, drawn in our own style.
// Roads and buildings stay in cool greys so that teal, yellow and vermilion only ever mean a price.
const HOST = 'https://tiles.openfreemap.org';
const C = {
  land: '#f5f5f1', water: '#a8d1e7', stream: '#8fc1dc', wood: '#cfe3c9', grass: '#dcebd3', park: '#cbe5c3', sand: '#f0e7cf', marsh: '#d3e5dd',
  town: '#eeeeea', shops: '#f4ebdf', works: '#e8e8ec', school: '#efece0', hospital: '#f3e6e4', grave: '#dbe3d3', air: '#e3e5ee',
  building: '#e0dfda', wall: '#cfcdc6', road: '#ffffff', edge: '#cbd1d7', main: '#aeb9c6', trunk: '#dfe7f0', motor: '#b9c9dd', motorEdge: '#7f96b2', rail: '#a3a9b0',
  ink: '#26343c', soft: '#56646d', faint: '#7a8790', sea: '#3f7596', leaf: '#4b7a47',
};
const FONT = ['Noto Sans Regular'], BOLD = ['Noto Sans Bold'], ITALIC = ['Noto Sans Italic'];
const NAME = ['coalesce', ['get', 'name:latin'], ['get', 'name']];      // as written on the signs: Jalan, Lebuh, Pulau
const grow = (...stops) => ['interpolate', ['exponential', 1.5], ['zoom'], ...stops];
const ramp = (...stops) => ['interpolate', ['linear'], ['zoom'], ...stops];
const is = (...v) => ['match', ['get', 'class'], v, true, false];
const layer = (id, type, source, rest) => ({ id, type, source: 'osm', 'source-layer': source, ...rest });
const area = (id, source, filter, colour, rest = {}) => layer(id, 'fill', source, { filter, paint: { 'fill-color': colour, ...rest.paint }, ...(rest.minzoom && { minzoom: rest.minzoom }) });
const halo = (colour, width = 1.4) => ({ 'text-color': colour, 'text-halo-color': 'rgba(255,255,255,.92)', 'text-halo-width': width, 'text-halo-blur': .4 });

// Smallest roads first, so the big ones are drawn over them. Widths are in pixels at each zoom.
const ROADS = [
  { id: 'service', of: ['service', 'track'], from: 14.2, w: [14, .6, 16, 3, 18, 9], fill: C.road, edge: C.edge },
  { id: 'minor', of: ['minor'], from: 12.4, w: [12.4, .5, 14, 2.4, 16, 8, 18, 20], fill: C.road, edge: C.edge },
  { id: 'tertiary', of: ['tertiary'], from: 11, w: [11, .7, 14, 4, 16, 10.5, 18, 24], fill: C.road, edge: '#bfc7cf' },
  { id: 'secondary', of: ['secondary'], from: 9.6, w: [9.6, .7, 12, 2, 14, 5, 16, 12.5, 18, 28], fill: C.road, edge: '#b4bec8' },
  { id: 'ramp', of: ['motorway', 'trunk', 'primary'], ramp: 1, from: 12, w: [12, .8, 14, 3, 16, 7.5, 18, 17], fill: C.trunk, edge: '#9fb0c4' },
  { id: 'primary', of: ['primary'], from: 8, w: [8, .7, 11, 2, 14, 5.8, 16, 14, 18, 30], fill: C.trunk, edge: '#9fb0c4' },
  { id: 'trunk', of: ['trunk'], from: 7, w: [7, .8, 11, 2.3, 14, 6.4, 16, 15, 18, 32], fill: '#cfdbe9', edge: '#8fa3bb' },
  { id: 'motorway', of: ['motorway'], from: 5, w: [5, .8, 9, 1.8, 11, 3, 14, 7, 16, 16, 18, 34], fill: C.motor, edge: C.motorEdge },
];
function roads(bridge) {
  const where = r => ['all', is(...r.of), [r.ramp ? '==' : '!=', ['coalesce', ['get', 'ramp'], 0], 1], [bridge ? '==' : '!=', ['get', 'brunnel'], 'bridge'], ['==', ['geometry-type'], 'LineString']];
  const line = (r, kind, paint) => layer(`${bridge ? 'bridge' : 'road'}-${r.id}-${kind}`, 'line', 'transportation', { minzoom: r.from, filter: where(r), layout: { 'line-join': 'round', 'line-cap': bridge && kind === 'edge' ? 'butt' : 'round' }, paint });
  // Until a road is wide enough for an outline it is drawn as one thin grey line
  const edge = r => line(r, 'edge', { 'line-color': r.edge, 'line-width': grow(...r.w.map((v, i) => i % 2 ? +(v + (v < 2 ? .5 : v < 8 ? 1.6 : 2.2)).toFixed(2) : v)), 'line-opacity': ['case', ['==', ['get', 'brunnel'], 'tunnel'], .5, 1] });
  const fill = r => line(r, 'fill', { 'line-color': r.fill, 'line-width': grow(...r.w), 'line-opacity': ['case', ['==', ['get', 'brunnel'], 'tunnel'], .6, 1] });
  return [...ROADS.map(edge), ...ROADS.map(fill)];
}

const ICON = ['match', ['get', 'class'], 'hospital', 'hospital_11', ['college', 'school'], 'college_11', 'place_of_worship', 'place_of_worship_11', 'park', 'park_11', 'garden', 'garden_11', 'museum', 'museum_11', 'town_hall', 'town_hall_11',
  ['attraction', 'monument', 'castle'], 'monument_11', 'stadium', 'stadium_11', 'railway', 'railway_11', 'bus', 'bus_11', 'ferry_terminal', 'ferry_11', 'library', 'library_11', 'police', 'police_11', 'fuel', 'fuel_11', 'cinema', 'cinema_11',
  'lodging', 'lodging_11', 'post', 'post_11', 'bank', 'bank_11', 'cafe', 'cafe_11', 'restaurant', 'restaurant_11', 'fast_food', 'fast_food_11', 'pharmacy', 'pharmacy_11', 'golf', 'golf_11', 'zoo', 'zoo_11', 'shop', 'shop_11', 'dot_11'];
const poi = (id, from, filter, size = 11) => layer(id, 'symbol', 'poi', {
  minzoom: from, filter: ['all', ['has', 'name'], filter],
  layout: { 'icon-image': ICON, 'icon-size': .95, 'text-field': NAME, 'text-font': FONT, 'text-size': size, 'text-anchor': 'top', 'text-offset': [0, .7], 'text-max-width': 8, 'text-optional': true, 'text-padding': 4, 'symbol-sort-key': ['get', 'rank'] },
  paint: { ...halo(C.soft, 1.2), 'icon-opacity': .75 },
});
const MALL = ['match', ['get', 'subclass'], ['mall', 'department_store'], true, false];
const place = (id, kinds, from, to, layout, paint) => layer(id, 'symbol', 'place', { minzoom: from, maxzoom: to, filter: is(...kinds), layout: { 'text-field': NAME, 'text-font': FONT, 'text-max-width': 7, 'symbol-sort-key': ['coalesce', ['get', 'rank'], 99], ...layout }, paint });
// Town names step aside when a shop marker stands on them. Butterworth never steps west: over the strait it would read as George Town
const EAST = ['center', [0, 0], 'top', [0, 1.5], 'bottom', [0, -1.5], 'left', [1.6, 0], 'top-left', [1, 2], 'bottom-left', [1, -2]], ROUND = [...EAST, 'right', [-1.6, 0], 'top-right', [-1, 2], 'bottom-right', [-1, -2]];
const ASIDE = { 'text-variable-anchor-offset': ['case', ['==', ['get', 'name'], 'Butterworth'], ['literal', EAST], ['literal', ROUND]], 'text-justify': 'auto' };
const street = (id, kinds, from, size) => layer(id, 'symbol', 'transportation_name', { minzoom: from, filter: is(...kinds), layout: { 'symbol-placement': 'line', 'text-field': NAME, 'text-font': FONT, 'text-size': size, 'text-rotation-alignment': 'map', 'symbol-spacing': 320, 'text-padding': 6, 'text-max-angle': 32 }, paint: halo(C.soft, 1.5) });

export const style = () => ({
  version: 8, sprite: `${HOST}/sprites/ofm_f384/ofm`, glyphs: `${HOST}/fonts/{fontstack}/{range}.pbf`,
  sources: { osm: { type: 'vector', url: `${HOST}/planet` } },
  layers: [
    { id: 'land', type: 'background', paint: { 'background-color': C.land } },
    area('built', 'landuse', is('residential', 'suburb', 'neighbourhood', 'quarter'), C.town),
    area('wood', 'landcover', is('wood'), C.wood),
    area('grass', 'landcover', is('grass', 'farmland'), C.grass, { paint: { 'fill-opacity': ['match', ['get', 'class'], 'farmland', .45, .9] } }),
    area('marsh', 'landcover', is('wetland'), C.marsh), area('sand', 'landcover', is('sand'), C.sand),
    area('shopping', 'landuse', is('commercial', 'retail'), C.shops), area('works', 'landuse', is('industrial', 'railway', 'garages', 'dam', 'quarry'), C.works),
    area('school', 'landuse', is('school', 'university', 'college', 'kindergarten', 'library'), C.school), area('hospital', 'landuse', is('hospital'), C.hospital), area('grave', 'landuse', is('cemetery'), C.grave),
    area('park', 'park', ['==', ['geometry-type'], 'Polygon'], C.park, { paint: { 'fill-opacity': ramp(9, .55, 13, .7) } }),
    area('pitch', 'landuse', is('pitch', 'track', 'playground', 'stadium', 'zoo'), C.park),
    // District tints go here (see map.js): over the land, under the sea and the streets
    area('water', 'water', ['!=', ['get', 'brunnel'], 'tunnel'], C.water),
    layer('river', 'line', 'waterway', { minzoom: 9, filter: ['!=', ['get', 'brunnel'], 'tunnel'], layout: { 'line-cap': 'round' }, paint: { 'line-color': C.stream, 'line-width': ['interpolate', ['exponential', 1.4], ['zoom'], 9, ['match', ['get', 'class'], 'river', 1, .2], 14, ['match', ['get', 'class'], 'river', 3, 1.2], 18, ['match', ['get', 'class'], 'river', 9, 4]] } }),
    area('air', 'aeroway', ['==', ['geometry-type'], 'Polygon'], C.air, { minzoom: 10 }),
    layer('runway', 'line', 'aeroway', { minzoom: 10, filter: ['all', ['==', ['geometry-type'], 'LineString'], is('runway', 'taxiway')], paint: { 'line-color': '#fbfbfd', 'line-width': grow(10, ['match', ['get', 'class'], 'runway', 1.6, .3], 14, ['match', ['get', 'class'], 'runway', 13, 4], 18, ['match', ['get', 'class'], 'runway', 90, 26]) } }),
    layer('building', 'fill', 'building', { minzoom: 13.6, paint: { 'fill-color': C.building, 'fill-opacity': ramp(13.6, 0, 14.4, .9), 'fill-outline-color': C.wall } }),
    layer('ferry', 'line', 'transportation', { minzoom: 10.5, filter: is('ferry'), paint: { 'line-color': '#5f9cbf', 'line-width': 1.2, 'line-dasharray': [4, 4] } }),
    layer('path', 'line', 'transportation', { minzoom: 14.6, filter: ['all', is('path'), ['==', ['geometry-type'], 'LineString']], paint: { 'line-color': '#b9b3a2', 'line-width': ramp(14.6, .7, 18, 2.2), 'line-dasharray': [2, 1.6] } }),
    ...roads(false),
    layer('rail', 'line', 'transportation', { minzoom: 9.5, filter: is('rail', 'transit'), paint: { 'line-color': C.rail, 'line-width': ramp(9.5, .6, 14, 1.3, 18, 2.6) } }),
    layer('rail-ties', 'line', 'transportation', { minzoom: 13.5, filter: is('rail', 'transit'), paint: { 'line-color': C.rail, 'line-width': ramp(13.5, 3, 18, 8), 'line-dasharray': [.25, 3.2] } }),
    ...roads(true),
    layer('kedah', 'line', 'boundary', { filter: ['all', ['==', ['get', 'admin_level'], 4], ['!=', ['get', 'maritime'], 1]], paint: { 'line-color': '#9aa3ab', 'line-width': 1, 'line-dasharray': [5, 3] } }),
    layer('one-way', 'symbol', 'transportation', { minzoom: 16.2, filter: ['match', ['coalesce', ['get', 'oneway'], 0], [1, -1], true, false], layout: { 'symbol-placement': 'line', 'icon-image': 'arrow', 'icon-size': .8, 'symbol-spacing': 130, 'icon-rotate': ['match', ['get', 'oneway'], -1, 180, 0], 'icon-rotation-alignment': 'map' }, paint: { 'icon-opacity': .35 } }),
    // Labels, least important first: the map places the last ones first when there is not room for all
    layer('house-no', 'symbol', 'housenumber', { minzoom: 17, layout: { 'text-field': ['get', 'housenumber'], 'text-font': FONT, 'text-size': 10 }, paint: halo(C.faint, 1) }),
    poi('poi-all', 16.6, ['all', ['!', MALL], is('school', 'hospital', 'bank', 'cafe', 'restaurant', 'fast_food', 'lodging', 'fuel', 'post', 'library', 'police', 'pharmacy', 'bus', 'place_of_worship', 'park', 'cinema')]),
    poi('poi-known', 15, ['all', ['<=', ['get', 'rank'], 14], is('college', 'place_of_worship', 'park', 'garden', 'museum', 'town_hall', 'attraction', 'monument', 'library', 'golf', 'zoo')]),
    layer('river-name', 'symbol', 'waterway', { minzoom: 13, layout: { 'symbol-placement': 'line', 'text-field': NAME, 'text-font': ITALIC, 'text-size': 11.5, 'symbol-spacing': 400 }, paint: halo(C.sea, 1.2) }),
    street('street-minor', ['minor', 'service', 'track', 'path'], 15, ramp(15, 10.5, 18, 13.5)),
    street('street-mid', ['secondary', 'tertiary'], 13, ramp(13, 10.5, 18, 14.5)),
    street('street-main', ['motorway', 'trunk', 'primary'], 12.2, ramp(12, 10.5, 18, 15)),
    layer('road-no', 'symbol', 'transportation_name', { minzoom: 9.5, filter: ['all', ['has', 'ref'], ['<=', ['get', 'ref_length'], 6], is('motorway', 'trunk', 'primary')], layout: { 'symbol-placement': ['step', ['zoom'], 'point', 11, 'line'], 'icon-image': ['concat', 'road_', ['get', 'ref_length']], 'text-field': ['get', 'ref'], 'text-font': FONT, 'text-size': 9.5, 'symbol-spacing': 420, 'icon-rotation-alignment': 'viewport', 'text-rotation-alignment': 'viewport', 'text-padding': 12 }, paint: { 'text-color': C.ink } }),
    poi('landmark', 13, ['any', MALL, ['all', ['<=', ['get', 'rank'], 30], is('hospital', 'stadium', 'railway', 'ferry_terminal'), ['!=', ['get', 'subclass'], 'clinic']], ['all', ['<=', ['get', 'rank'], 3], is('college', 'attraction', 'museum', 'castle', 'monument')]], 11.5),
    layer('hill', 'symbol', 'mountain_peak', { minzoom: 11.5, layout: { 'icon-image': 'mountain_11', 'text-field': NAME, 'text-font': ITALIC, 'text-size': 11, 'text-anchor': 'top', 'text-offset': [0, .6], 'text-max-width': 8, 'text-optional': true }, paint: { ...halo(C.soft), 'icon-opacity': .6 } }),
    layer('park-name', 'symbol', 'park', { minzoom: 11.5, filter: ['all', ['==', ['geometry-type'], 'Point'], ['has', 'name']], layout: { 'text-field': NAME, 'text-font': ITALIC, 'text-size': 11.5, 'text-max-width': 8 }, paint: halo(C.leaf) }),
    layer('sea-name', 'symbol', 'water_name', { filter: ['!', ['in', 'swimming', ['downcase', ['coalesce', NAME, '']]]], layout: { 'text-field': NAME, 'text-font': ITALIC, 'text-size': ramp(8, 11, 13, 14), 'text-letter-spacing': .08, 'text-max-width': 6 }, paint: { 'text-color': C.sea, 'text-halo-color': 'rgba(255,255,255,.5)', 'text-halo-width': 1 } }),
    layer('airport', 'symbol', 'aerodrome_label', { minzoom: 10.5, layout: { 'icon-image': 'airport_11', 'text-field': NAME, 'text-font': FONT, 'text-size': 11.5, 'text-anchor': 'top', 'text-offset': [0, .7], 'text-max-width': 9, 'text-optional': true }, paint: halo(C.soft) }),
    place('hamlet', ['hamlet', 'neighbourhood', 'isolated_dwelling'], 13.4, 17, { 'text-size': ramp(13, 11, 16, 13.5) }, halo(C.faint)),
    place('village', ['village', 'quarter'], 11.6, 16.5, { 'text-size': ramp(11, 11, 15, 15) }, halo(C.soft)),
    place('suburb', ['suburb'], 11, 16.5, { ...ASIDE, 'text-size': ramp(11, 11.5, 15, 16) }, halo(C.soft)),
    place('town', ['town'], 8.5, 16, { ...ASIDE, 'text-font': BOLD, 'text-size': ramp(9, 11, 14, 18) }, halo(C.ink)),
    place('city', ['city'], 7, 15.5, { ...ASIDE, 'text-font': BOLD, 'text-size': ramp(8, 12, 14, 21) }, halo(C.ink, 1.7)),
  ].map(l => l.id === 'city' ? { ...l, filter: ['all', l.filter, ['any', ['>=', ['zoom'], 12.2], ['!=', ['get', 'name'], 'George Town']]] } : l),
});
export const PLAIN = { version: 8, sources: {}, layers: [{ id: 'land', type: 'background', paint: { 'background-color': '#dbe8ee' } }] };   // no street map: districts on a plain sea
