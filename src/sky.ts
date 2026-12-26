// Low-precision solar coordinates and principal lunar longitude corrections.
// d counts days since J2000 noon. Angles are in degrees.
export function sky(now: number, lat: number, lon: number) {
  const d = now / 86400000 - 10957.5;
  const rad = Math.PI / 180;
  const sin = (x: number) => Math.sin(rad * x);
  const cos = (x: number) => Math.cos(rad * x);
  const g = 357.529 + 0.98560028 * d;
  const sun = 280.459 + 0.98564736 * d + 1.915 * sin(g) + 0.02 * sin(2 * g);
  const ra = Math.atan2(cos(23.44) * sin(sun), cos(sun)) / rad;
  const dec = Math.asin(sin(23.44) * sin(sun)) / rad;
  const hour = 280.460618 + 360.98564737 * d + lon - ra;
  const altitude = Math.asin(sin(lat) * sin(dec) + cos(lat) * cos(dec) * cos(hour)) / rad;
  const m = 134.963 + 13.064993 * d;
  const elong = 297.85 + 12.190749 * d;
  const moon =
    218.316 +
    13.176396 * d +
    6.289 * sin(m) +
    1.274 * sin(2 * elong - m) +
    0.658 * sin(2 * elong) +
    0.214 * sin(2 * m) -
    0.186 * sin(g) -
    0.114 * sin(186.544 + 26.4587 * d);
  const phase = (((moon - sun) % 360) + 360) % 360;
  return { altitude, morning: sin(hour) < 0, phase, lit: (1 - cos(phase)) / 2 };
}
export function condition(code?: number) {
  if (code == null) return '';
  if (code >= 95) return 'storm';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  if (code >= 51) return 'rain';
  if (code >= 45) return 'fog';
  return code >= 2 ? 'cloud' : '';
}

// Rough coordinates for common time zones, used until the user sets a location.
// Without this the sky would assume the equator, where days are always 12 hours.
const ZONES: Record<string, [number, number]> = {
  'America/New_York': [40.7, -74], 'America/Detroit': [42.3, -83], 'America/Toronto': [43.7, -79.4],
  'America/Chicago': [41.9, -87.6], 'America/Denver': [39.7, -105], 'America/Phoenix': [33.4, -112],
  'America/Los_Angeles': [34.1, -118.2], 'America/Vancouver': [49.3, -123.1], 'America/Anchorage': [61.2, -149.9],
  'Pacific/Honolulu': [21.3, -157.9], 'America/Mexico_City': [19.4, -99.1], 'America/Sao_Paulo': [-23.5, -46.6],
  'America/Argentina/Buenos_Aires': [-34.6, -58.4], 'Europe/London': [51.5, -0.1], 'Europe/Dublin': [53.3, -6.3],
  'Europe/Paris': [48.9, 2.4], 'Europe/Berlin': [52.5, 13.4], 'Europe/Madrid': [40.4, -3.7], 'Europe/Rome': [41.9, 12.5],
  'Europe/Istanbul': [41, 29], 'Europe/Moscow': [55.8, 37.6], 'Africa/Cairo': [30, 31.2], 'Africa/Lagos': [6.5, 3.4],
  'Africa/Johannesburg': [-26.2, 28], 'Africa/Nairobi': [-1.3, 36.8], 'Asia/Dubai': [25.2, 55.3], 'Asia/Qatar': [25.3, 51.5],
  'Asia/Riyadh': [24.7, 46.7], 'Asia/Karachi': [24.9, 67], 'Asia/Kolkata': [28.6, 77.2], 'Asia/Calcutta': [28.6, 77.2],
  'Asia/Dhaka': [23.8, 90.4], 'Asia/Bangkok': [13.8, 100.5], 'Asia/Singapore': [1.4, 103.8], 'Asia/Shanghai': [31.2, 121.5],
  'Asia/Hong_Kong': [22.3, 114.2], 'Asia/Seoul': [37.6, 127], 'Asia/Tokyo': [35.7, 139.7], 'Australia/Sydney': [-33.9, 151.2],
  'Australia/Melbourne': [-37.8, 145], 'Australia/Perth': [-31.95, 115.9], 'Pacific/Auckland': [-36.8, 174.8],
};

/** Best guess at the user's coordinates from their time zone. */
export function approxLocation(now: number, zone?: string): [number, number] {
  let tz = zone;
  try {
    tz ??= Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    // ignore
  }
  if (tz && ZONES[tz]) return ZONES[tz];
  // Unknown zone: a typical mid-latitude in the right hemisphere, longitude from the UTC offset.
  const lon = -new Date(now).getTimezoneOffset() / 4;
  const south = tz?.startsWith('Australia/') || tz?.startsWith('Pacific/Auckland') || tz?.startsWith('America/Argentina');
  return [south ? -35 : 40, lon];
}

/** Fahrenheit for the few countries that use it, Celsius everywhere else. */
export function usesFahrenheit(locale: string = typeof navigator !== 'undefined' ? navigator.language : 'en-US') {
  const region = locale.split('-')[1]?.toUpperCase();
  return ['US', 'LR', 'MM', 'BS', 'BZ', 'KY', 'PW'].includes(region ?? '');
}
