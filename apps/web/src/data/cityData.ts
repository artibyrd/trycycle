/**
 * Curated global cities dataset (lazy-loaded on Settings view).
 * Compact tuple format: [name, countryCode, latitude, longitude]
 */

export type CityTuple = [string, string, number, number];

export interface CityEntry {
  name: string;
  country: string;
  lat: number;
  lng: number;
}

const CITY_TUPLES: CityTuple[] = [
  ['Accra', 'GH', 5.56, -0.2],
  ['Addis Ababa', 'ET', 9.03, 38.74],
  ['Algiers', 'DZ', 36.75, 3.04],
  ['Amsterdam', 'NL', 52.37, 4.9],
  ['Anchorage', 'US', 61.22, -149.9],
  ['Athens', 'GR', 37.98, 23.73],
  ['Atlanta', 'US', 33.75, -84.39],
  ['Auckland', 'NZ', -36.85, 174.76],
  ['Austin', 'US', 30.27, -97.74],
  ['Bangkok', 'TH', 13.76, 100.5],
  ['Barcelona', 'ES', 41.39, 2.17],
  ['Beijing', 'CN', 39.9, 116.41],
  ['Bengaluru', 'IN', 12.97, 77.59],
  ['Berlin', 'DE', 52.52, 13.4],
  ['Bogotá', 'CO', 4.71, -74.07],
  ['Boston', 'US', 42.36, -71.06],
  ['Brussels', 'BE', 50.85, 4.35],
  ['Bucharest', 'RO', 44.43, 26.1],
  ['Budapest', 'HU', 47.5, 19.04],
  ['Buenos Aires', 'AR', -34.6, -58.38],
  ['Cairo', 'EG', 30.04, 31.24],
  ['Cape Town', 'ZA', -33.92, 18.42],
  ['Chicago', 'US', 41.88, -87.63],
  ['Copenhagen', 'DK', 55.68, 12.57],
  ['Dallas', 'US', 32.78, -96.8],
  ['Delhi', 'IN', 28.61, 77.21],
  ['Denver', 'US', 39.74, -104.99],
  ['Dubai', 'AE', 25.2, 55.27],
  ['Dublin', 'IE', 53.35, -6.26],
  ['Edinburgh', 'GB', 55.95, -3.19],
  ['Frankfurt', 'DE', 50.11, 8.68],
  ['Geneva', 'CH', 46.2, 6.14],
  ['Helsinki', 'FI', 60.17, 24.94],
  ['Ho Chi Minh City', 'VN', 10.82, 106.63],
  ['Hong Kong', 'HK', 22.32, 114.17],
  ['Honolulu', 'US', 21.31, -157.86],
  ['Istanbul', 'TR', 41.01, 28.98],
  ['Jakarta', 'ID', -6.21, 106.85],
  ['Johannesburg', 'ZA', -26.2, 28.05],
  ['Kuala Lumpur', 'MY', 3.14, 101.69],
  ['Lagos', 'NG', 6.52, 3.38],
  ['Lima', 'PE', -12.05, -77.04],
  ['Lisbon', 'PT', 38.72, -9.14],
  ['London', 'GB', 51.51, -0.13],
  ['Los Angeles', 'US', 34.05, -118.24],
  ['Madrid', 'ES', 40.42, -3.7],
  ['Manila', 'PH', 14.6, 120.98],
  ['Melbourne', 'AU', -37.81, 144.96],
  ['Mexico City', 'MX', 19.43, -99.13],
  ['Miami', 'US', 25.76, -80.19],
  ['Milan', 'IT', 45.46, 9.19],
  ['Montreal', 'CA', 45.5, -73.57],
  ['Mumbai', 'IN', 19.08, 72.88],
  ['Munich', 'DE', 48.14, 11.58],
  ['Nairobi', 'KE', -1.29, 36.82],
  ['New York', 'US', 40.71, -74.01],
  ['Oslo', 'NO', 59.91, 10.75],
  ['Paris', 'FR', 48.86, 2.35],
  ['Perth', 'AU', -31.95, 115.86],
  ['Phoenix', 'US', 33.45, -112.07],
  ['Prague', 'CZ', 50.08, 14.44],
  ['Reykjavik', 'IS', 64.15, -21.94],
  ['Rio de Janeiro', 'BR', -22.91, -43.17],
  ['Rome', 'IT', 41.9, 12.5],
  ['San Francisco', 'US', 37.77, -122.42],
  ['Santiago', 'CL', -33.45, -70.67],
  ['São Paulo', 'BR', -23.55, -46.63],
  ['Seattle', 'US', 47.61, -122.33],
  ['Seoul', 'KR', 37.57, 126.98],
  ['Shanghai', 'CN', 31.23, 121.47],
  ['Singapore', 'SG', 1.35, 103.82],
  ['Stockholm', 'SE', 59.33, 18.07],
  ['Sydney', 'AU', -33.87, 151.21],
  ['Taipei', 'TW', 25.03, 121.57],
  ['Tel Aviv', 'IL', 32.09, 34.78],
  ['Tokyo', 'JP', 35.68, 139.77],
  ['Toronto', 'CA', 43.65, -79.38],
  ['Tromsø', 'NO', 69.65, 18.96],
  ['Ushuaia', 'AR', -54.8, -68.3],
  ['Vancouver', 'CA', 49.28, -123.12],
  ['Vienna', 'AT', 48.21, 16.37],
  ['Warsaw', 'PL', 52.23, 21.01],
  ['Washington, D.C.', 'US', 38.91, -77.04],
  ['Zurich', 'CH', 47.37, 8.54],
];

export function expandCity(tuple: CityTuple): CityEntry {
  return { name: tuple[0], country: tuple[1], lat: tuple[2], lng: tuple[3] };
}

let expandedCache: CityEntry[] | null = null;

export function getCities(): CityEntry[] {
  if (!expandedCache) {
    expandedCache = CITY_TUPLES.map(expandCity);
  }
  return expandedCache;
}

export function searchCities(query: string, limit = 12): CityEntry[] {
  const normalized = query.trim().toLowerCase();
  const cities = getCities();
  if (!normalized) {
    return cities.slice(0, limit);
  }
  return cities
    .filter(
      (city) =>
        city.name.toLowerCase().includes(normalized) ||
        city.country.toLowerCase().includes(normalized),
    )
    .slice(0, limit);
}
