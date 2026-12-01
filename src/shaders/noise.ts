// CPU implementation matching painterly.ts GLSL exactly, for placing props on terrain.
const fract = (x: number) => x - Math.floor(x);

function hash21(x: number, y: number): number {
  let px = fract(x * 123.34), py = fract(y * 456.21);
  const dot = px * (px + 45.32) + py * (py + 45.32);
  px += dot; py += dot;
  return fract(px * py);
}
function smooth(t: number) { return t * t * (3 - 2 * t); }
function vnoise(x: number, y: number): number {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const ux = smooth(fx), uy = smooth(fy);
  const a = hash21(ix, iy), b = hash21(ix + 1, iy), c = hash21(ix, iy + 1), d = hash21(ix + 1, iy + 1);
  return (a + (b - a) * ux) + ((c + (d - c) * ux) - (a + (b - a) * ux)) * uy;
}
function fbm(x: number, y: number): number {
  let v = 0, a = 0.5;
  for (let i = 0; i < 5; i++) {
    v += a * vnoise(x, y);
    const nx = 0.8 * x - 0.6 * y, ny = 0.6 * x + 0.8 * y;
    x = nx * 2.03; y = ny * 2.03; a *= 0.5;
  }
  return v;
}
export function terrainHeight(x: number, y: number): number {
  let h = fbm(x * 0.012, y * 0.012) * 24 + fbm(x * 0.045, y * 0.045) * 6;
  const d = Math.abs(x + Math.sin(y * 0.006) * 38);
  const t = Math.max(0, Math.min(1, (d - 10) / 90)); const valley = t * t * (3 - 2 * t);
  h *= 0.18 + (1 - 0.18) * valley;
  h += fbm(x * 0.0021, y * 0.0021) * 38;
  return h;
}
