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
