// Around the world, one city per study day, eastward from India and home again: 84 stops, and a longer programme goes round more than once. Used by the pages and by the server.
const C = `Mumbai,19.08,72.88|Pune,18.52,73.86|Hyderabad,17.39,78.49|Bengaluru,12.97,77.59|Chennai,13.08,80.27|Varanasi,25.32,82.97|Kolkata,22.57,88.36
Kathmandu,27.72,85.32|Thimphu,27.47,89.64|Dhaka,23.81,90.41|Yangon,16.87,96.20|Bangkok,13.76,100.50|Siem Reap,13.36,103.86|Ho Chi Minh City,10.82,106.63
Hanoi,21.03,105.85|Kuala Lumpur,3.14,101.69|Singapore,1.35,103.82|Jakarta,-6.21,106.85|Bali,-8.65,115.22|Darwin,-12.46,130.84|Cairns,-16.92,145.77
Brisbane,-27.47,153.03|Sydney,-33.87,151.21|Melbourne,-37.81,144.96|Hobart,-42.88,147.33|Queenstown,-45.03,168.66|Wellington,-41.29,174.78|Auckland,-36.85,174.76
Suva,-18.14,178.44|Port Moresby,-9.44,147.18|Manila,14.60,120.98|Hong Kong,22.32,114.17|Taipei,25.03,121.57|Shanghai,31.23,121.47|Beijing,39.90,116.41
Seoul,37.57,126.98|Busan,35.18,129.08|Fukuoka,33.59,130.40|Kyoto,35.01,135.77|Tokyo,35.68,139.69|Sapporo,43.06,141.35|Honolulu,21.31,-157.86
Anchorage,61.22,-149.90|Vancouver,49.28,-123.12|Seattle,47.61,-122.33|Portland,45.52,-122.68|San Francisco,37.77,-122.42|Los Angeles,34.05,-118.24|Denver,39.74,-104.99
Austin,30.27,-97.74|Chicago,41.88,-87.63|Toronto,43.65,-79.38|Montreal,45.50,-73.57|Boston,42.36,-71.06|New York,40.71,-74.01|Miami,25.76,-80.19
Mexico City,19.43,-99.13|Bogot\u00e1,4.71,-74.07|Quito,-0.18,-78.47|Cusco,-13.53,-71.97|Santiago,-33.45,-70.67|Buenos Aires,-34.60,-58.38|Rio de Janeiro,-22.91,-43.17
Cape Town,-33.92,18.42|Victoria Falls,-17.92,25.86|Nairobi,-1.29,36.82|Lagos,6.52,3.38|Dakar,14.72,-17.47|Marrakesh,31.63,-7.99|Lisbon,38.72,-9.14
Dublin,53.35,-6.26|London,51.51,-0.13|Paris,48.86,2.35|Amsterdam,52.37,4.90|Copenhagen,55.68,12.57|Stockholm,59.33,18.07|Berlin,52.52,13.40
Prague,50.08,14.44|Rome,41.90,12.50|Athens,37.98,23.73|Istanbul,41.01,28.98|Cairo,30.04,31.24|Dubai,25.20,55.27|New Delhi,28.61,77.21`;
const ALL = C.split(/[|\n]/).map((x) => { const [name, lat, lon] = x.split(','); return { name, lat: Number(lat), lon: Number(lon) }; });

/** The stops for a programme of any length: the first and last city stay, the rest are spread evenly, and no city comes twice in a row. */
export function route(total = 84) {
  if (total === ALL.length) return ALL;
  const way = Array.from({ length: Math.ceil(total / ALL.length) }, () => ALL).flat();
  return Array.from({ length: total }, (_, i) => way[Math.round((i * (way.length - 1)) / Math.max(1, total - 1))]);
}
export const cityOf = (day, total = 84) => route(total)[Math.min(Math.max(1, day), total) - 1];
const R = Math.PI / 180;
export const kmBetween = (a, b) => Math.round(12742 * Math.asin(Math.sqrt(Math.sin((b.lat - a.lat) * R / 2) ** 2 + Math.cos(a.lat * R) * Math.cos(b.lat * R) * Math.sin((b.lon - a.lon) * R / 2) ** 2)));
/** Kilometres from the first stop to the city of `day`, along the route. */
export const kmTo = (day, total = 84) => { const s = route(total); let km = 0; for (let i = 1; i < Math.min(day, total); i++) km += kmBetween(s[i - 1], s[i]); return km; };
/** A place as a point on the planet: radius 1, y towards the north pole. */
export const spot = (p) => [Math.cos(p.lat * R) * Math.sin(p.lon * R), Math.sin(p.lat * R), Math.cos(p.lat * R) * Math.cos(p.lon * R)];
/** The flight from one stop to the next: along a great circle, lifted a little off the ground. Call it with a share (0 to 1) of the way; `angle` is its length. */
export function flight(from, to) {
  const A = spot(from); const B = spot(to);
  const w = Math.acos(Math.min(1, Math.max(-1, A[0] * B[0] + A[1] * B[1] + A[2] * B[2]))); const lift = Math.min(0.035, w * 0.05);
  const at = (t) => {
    const a = w < 1e-4 ? 1 - t : Math.sin((1 - t) * w) / Math.sin(w); const b = w < 1e-4 ? t : Math.sin(t * w) / Math.sin(w); const h = 1 + lift * Math.sin(Math.PI * t);
    return A.map((x, i) => (x * a + B[i] * b) * h);
  };
  return Object.assign(at, { angle: w });
}
