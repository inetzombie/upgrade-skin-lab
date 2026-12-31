/* UpGrade Skin Lab — shape mask + per-pixel fill rules, Canvas2D / WebGL / low-res backends. MIT (c) 2026 der_zuhalter */
'use strict';
(() => {
const $ = (id) => document.getElementById(id);
const view = $('view');
const vctx = view.getContext('2d', { alpha: false });

/* ---------------- utils ---------------- */
function hash2(x, y, s) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const cl = (v, a, b) => Math.max(a, Math.min(b, v));

/* pi by Machin's formula with BigInt: pi = 16 atan(1/5) - 4 atan(1/239) */
function computePi(digits) {
  const S = 10n ** BigInt(digits + 10);
  const atanInv = (x) => {
    const X = BigInt(x), X2 = X * X;
    let term = S / X, sum = term, k = 1n, sign = -1n;
    while (term !== 0n) { term /= X2; sum += sign * (term / (2n * k + 1n)); sign = -sign; k++; }
    return sum;
  };
  return (16n * atanInv(5) - 4n * atanInv(239)).toString().slice(0, digits + 1);
}
/* Short excerpt of the Bitcoin white paper abstract, for hex-byte experiments. */
const WP_EXCERPT = 'Bitcoin: A Peer-to-Peer Electronic Cash System. A purely peer-to-peer version of electronic cash would allow online payments to be sent directly from one party to another without going through a financial institution.';

/* ---------------- shapes: signed distance fields in the unit square (y down) ---------------- */
function sdCircle(px, py, cx, cy, r) { return Math.hypot(px - cx, py - cy) - r; }
function sdEllipse(px, py, cx, cy, rx, ry) {
  const x = (px - cx) / rx, y = (py - cy) / ry;
  const k0 = Math.hypot(x, y), k1 = Math.hypot(x / rx, y / ry);
  return k0 * (k0 - 1) / (k1 || 1e-6);
}
function sdSeg(px, py, ax, ay, bx, by) {
  const vx = bx - ax, vy = by - ay, wx = px - ax, wy = py - ay;
  const t = cl((wx * vx + wy * vy) / (vx * vx + vy * vy || 1e-9), 0, 1);
  return Math.hypot(wx - vx * t, wy - vy * t);
}
const sdCapV = (px, py, cx, y0, y1, r) => sdSeg(px, py, cx, y0, cx, y1) - r;
function smin(a, b, k) { const h = cl(0.5 + 0.5 * (b - a) / k, 0, 1); return b + (a - b) * h - k * h * (1 - h); }

const sdfFace = (x, y) => sdCircle(x, y, 0.5, 0.5, 0.43);
function sdfPuddle(x, y) {
  let d = sdEllipse(x, y, 0.5, 0.72, 0.46, 0.15);
  d = smin(d, sdCircle(x, y, 0.2, 0.69, 0.1), 0.08);
  d = smin(d, sdCircle(x, y, 0.8, 0.74, 0.08), 0.08);
  d = smin(d, sdCircle(x, y, 0.66, 0.36, 0.035), 0.05);
  return d;
}
function sdfWire(x, y) {
  let best = 1e9, px = 0, py = 0;
  const N = 28;
  for (let i = 0; i <= N; i++) {
    const s = i / N;
    const cy = 0.94 - s * 0.86;
    const cx = 0.5 + 0.27 * Math.sin(s * 7.5) * (0.35 + 0.65 * s);
    if (i > 0) best = Math.min(best, sdSeg(x, y, px, py, cx, cy) - (0.075 * (1 - s) + 0.018));
    px = cx; py = cy;
  }
  return best;
}
function sdfClip(x, y) {
  const r = 0.034;
  let d = Math.min(sdCapV(x, y, 0.30, 0.30, 0.70, r), sdCapV(x, y, 0.70, 0.22, 0.70, r),
                   sdCapV(x, y, 0.50, 0.16, 0.60, r), sdCapV(x, y, 0.41, 0.40, 0.74, r));
  if (y <= 0.30) d = Math.min(d, Math.abs(sdCircle(x, y, 0.50, 0.30, 0.20)) - r);
  if (y >= 0.70) d = Math.min(d, Math.abs(sdCircle(x, y, 0.50, 0.70, 0.20)) - r);
  if (y <= 0.22) d = Math.min(d, Math.abs(sdCircle(x, y, 0.60, 0.22, 0.10)) - r);
  if (y >= 0.60) d = Math.min(d, Math.abs(sdCircle(x, y, 0.41, 0.60, 0.09)) - r);
  return d;
}
function sdfBlob(x, y) {
  const dx = x - 0.5, dy = y - 0.5, a = Math.atan2(dy, dx);
  const r = 0.34 + 0.05 * Math.sin(3 * a + 0.7) + 0.035 * Math.sin(5 * a + 2.1) + 0.02 * Math.sin(7 * a);
  return Math.hypot(dx, dy) - r;
}
const SHAPES = [
  { id: 'face', name: 'Face (sphere + eyes)', sdf: sdfFace },
  { id: 'puddle', name: 'Puddle', sdf: sdfPuddle },
  { id: 'wire', name: 'Wire / tendril', sdf: sdfWire },
  { id: 'clip', name: 'Paperclip', sdf: sdfClip },
  { id: 'blob', name: 'Blob', sdf: sdfBlob },
  { id: 'drawn', name: 'Drawn (your mask)', sdf: null },
];
const shapeById = (id) => SHAPES.find((s) => s.id === id) || SHAPES[0];

/* drawn mask at 256x256, turned into a distance field so it can morph */
const DRAW_N = 256;
const drawMask = new Uint8Array(DRAW_N * DRAW_N);
let drawSDF = null, drawVersion = 0;
function edt1d(f, n, d, v, z) {
  let k = 0; v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
  for (let q = 1; q < n; q++) {
    let s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) { k--; s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
    k++; v[k] = q; z[k] = s; z[k + 1] = Infinity;
  }
  k = 0;
  for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; d[q] = (q - v[k]) * (q - v[k]) + f[v[k]]; }
}
function distTo(feature) {
  const n = DRAW_N, INF = 1e12;
  const g = new Float64Array(n * n), f = new Float64Array(n), d = new Float64Array(n);
  const v = new Int32Array(n), z = new Float64Array(n + 1);
  for (let x = 0; x < n; x++) {
    for (let y = 0; y < n; y++) f[y] = feature[y * n + x] ? 0 : INF;
    edt1d(f, n, d, v, z);
    for (let y = 0; y < n; y++) g[y * n + x] = d[y];
  }
  const out = new Float32Array(n * n);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) f[x] = g[y * n + x];
    edt1d(f, n, d, v, z);
    for (let x = 0; x < n; x++) out[y * n + x] = Math.sqrt(d[x]);
  }
  return out;
}
function rebuildDrawSDF() {
  const n = DRAW_N, inv = new Uint8Array(n * n);
  let any = 0;
  for (let i = 0; i < n * n; i++) { inv[i] = drawMask[i] ? 0 : 1; any += drawMask[i]; }
  drawSDF = new Float32Array(n * n);
  if (!any) { drawSDF.fill(1); drawVersion++; return; }
  if (any === n * n) { drawSDF.fill(-1); drawVersion++; return; }
  const dOut = distTo(drawMask), dIn = distTo(inv);
  for (let i = 0; i < n * n; i++) drawSDF[i] = (dOut[i] - dIn[i]) / n;
  drawVersion++;
}
function sampleDraw(x, y) {
  const n = DRAW_N;
  const fx = cl(x * n - 0.5, 0, n - 1.001), fy = cl(y * n - 0.5, 0, n - 1.001);
  const x0 = fx | 0, y0 = fy | 0, tx = fx - x0, ty = fy - y0;
  const a = drawSDF[y0 * n + x0], b = drawSDF[y0 * n + x0 + 1], c = drawSDF[(y0 + 1) * n + x0], d = drawSDF[(y0 + 1) * n + x0 + 1];
  return (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty;
}

/* ---------------- state ---------------- */
const S = {
  shapeA: 'face', shapeB: 'puddle', morph: 0, autoMorph: false,
  eyes: true, size: 256, scale: 4, backend: '2d', cap: 30,
  fill: 'copper', seed: 1337, speed: 1, src: 'pi', dataOff: 0,
  drawMode: false, erase: false, brush: 14,
};

/* ---------------- data sources ---------------- */
const sources = {};
const srcNames = { bits: 'Ones and zeros', wp: 'White paper excerpt (hex)', pi: 'Pi digits', self: "Page's own source", file: 'Loaded file', paste: 'Pasted text' };
const bytesOf = (str) => new TextEncoder().encode(str);
function makeBits() {
  const r = mulberry32(S.seed ^ 0x9e3779b9);
  let bits = '';
  for (let i = 0; i < 8192; i++) bits += r() < 0.5 ? '0' : '1';
  sources.bits = { bytes: bytesOf(bits), text: bits, label: 'seed ' + S.seed };
}
function initSources() {
  makeBits();
  const hex = Array.from(bytesOf(WP_EXCERPT)).map((b) => b.toString(16).padStart(2, '0')).join(' ');
  sources.wp = { bytes: bytesOf(hex), text: hex };
  sources.paste = { bytes: bytesOf('paste some text in the Data tab'), text: 'paste some text in the Data tab' };
  sources.file = { bytes: new Uint8Array(0), text: '' };
  sources.self = { bytes: new Uint8Array(0), text: '' };
  const t0 = performance.now();
  const pi = computePi(10000);
  sources.pi = { bytes: bytesOf(pi), text: pi, label: 'computed in ' + (performance.now() - t0).toFixed(0) + ' ms' };
}
async function loadSelfSource() {
  let txt = '';
  try {
    const parts = await Promise.all(['index.html', 'style.css', 'app.js'].map((f) => fetch(f, { cache: 'no-store' }).then((r) => r.ok ? r.text() : '')));
    txt = parts.join('\n');
  } catch (e) { txt = ''; }
  if (!txt.trim()) txt = document.documentElement.outerHTML;
  sources.self = { bytes: bytesOf(txt), text: txt };
  if (S.src === 'self') onSourceChanged();
}
const curSource = () => sources[S.src] || sources.pi;

/* data as an RGBA texture, 4 bytes per texel */
const DATA_W = 256;
let dataTex = { data: new Uint8Array(4), h: 1, len: 1 };
let dataVersion = 0;
function rebuildData() {
  const src = curSource();
  let b = src.bytes;
  if (!b || !b.length) b = new Uint8Array([32]);
  const off = Math.floor(S.dataOff / 1000 * Math.max(0, b.length - 1));
  const len = b.length - off;
  const h = Math.max(1, Math.ceil(len / (DATA_W * 4)));
  const data = new Uint8Array(DATA_W * h * 4);
  const n = Math.min(len, data.length);
  data.set(b.subarray(off, off + n));
  dataTex = { data, h, len: n };
  dataVersion++;
}

/* ---------------- font atlas: ASCII 32..126 in 6x10 cells ---------------- */
const GW = 6, GH = 10, GLYPHS = 95;
let atlas = null;
function buildAtlas() {
  const c = document.createElement('canvas');
  c.width = GW * 16; c.height = GH * 6;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#fff'; g.font = '9px ui-monospace,Menlo,Consolas,"DejaVu Sans Mono",monospace';
  g.textBaseline = 'middle'; g.textAlign = 'center';
  for (let i = 0; i < GLYPHS; i++) g.fillText(String.fromCharCode(32 + i), (i % 16) * GW + GW / 2, Math.floor(i / 16) * GH + GH / 2 + 0.5);
  const img = g.getImageData(0, 0, c.width, c.height).data;
  const a = new Uint8Array(c.width * c.height);
  for (let i = 0; i < a.length; i++) a[i] = img[i * 4];
  atlas = { data: a, w: c.width, h: c.height };
}

/* ---------------- mask ---------------- */
let RW = 256, RH = 256;
let mask = new Uint8Array(RW * RH);   // 0 outside, 1 inside, 2 eye
let insideCount = 0, maskVersion = 0;
let sdfA = null, sdfB = null, sdfKey = '';
const BG = [7, 8, 12];

function evalShape(id, out) {
  const sh = shapeById(id);
  let k = 0;
  for (let y = 0; y < RH; y++) {
    const ny = (y + 0.5) / RH;
    for (let x = 0; x < RW; x++, k++) {
      const nx = (x + 0.5) / RW;
      out[k] = sh.sdf ? sh.sdf(nx, ny) : sampleDraw(nx, ny);
    }
  }
}
function rebuildMask(time) {
  let m = S.morph;
  if (S.autoMorph) m = 0.5 - 0.5 * Math.cos(time * 0.7);
  const key = [RW, RH, S.shapeA, S.shapeB, drawVersion].join('|');
  if (key !== sdfKey || !sdfA) {
    sdfA = new Float32Array(RW * RH); sdfB = new Float32Array(RW * RH);
    evalShape(S.shapeA, sdfA); evalShape(S.shapeB, sdfB);
    sdfKey = key;
    mask = new Uint8Array(RW * RH);
  }
  const faceW = (S.shapeA === 'face' ? 1 - m : 0) + (S.shapeB === 'face' ? m : 0);
  const eyesOn = S.eyes && faceW > 0.02;
  const rx = 0.05, ry = 0.105;
  let cnt = 0, k = 0;
  for (let y = 0; y < RH; y++) {
    const ny = (y + 0.5) / RH;
    for (let x = 0; x < RW; x++, k++) {
      const d = sdfA[k] + (sdfB[k] - sdfA[k]) * m;
      if (d < 0) {
        let v = 1;
        if (eyesOn) {
          const nx = (x + 0.5) / RW;
          if (((nx - 0.37) / rx) ** 2 + ((ny - 0.44) / ry) ** 2 < faceW || ((nx - 0.63) / rx) ** 2 + ((ny - 0.44) / ry) ** 2 < faceW) v = 2;
        }
        mask[k] = v; cnt++;
      } else mask[k] = 0;
    }
  }
  insideCount = cnt;
  maskVersion++;
}

/* ---------------- simulations: sand + Life (CPU) ---------------- */
const sim = { sand: null, sandCol: null, life: null, life2: null, w: 0, h: 0, tick: 0, glLifeDirty: true };
function resetSims() {
  const n = RW * RH;
  sim.w = RW; sim.h = RH;
  sim.sand = new Uint8Array(n); sim.sandCol = new Uint8Array(n);
  sim.life = new Uint8Array(n); sim.life2 = new Uint8Array(n);
  const r = mulberry32(S.seed);
  for (let i = 0; i < n; i++) {
    if (mask[i] === 1) {
      sim.life[i] = r() < 0.32 ? 1 : 0;
      if (r() < 0.42) { sim.sand[i] = 1; sim.sandCol[i] = (r() * 256) | 0; }
    }
  }
  sim.glLifeDirty = true;
}
function sandStep() {
  const w = RW, h = RH, s = sim.sand, c = sim.sandCol, r = Math.random;
  sim.tick++;
  for (let k = 0, K = Math.max(1, w >> 5); k < K; k++) {
    const x = (r() * w) | 0;
    for (let y = 0; y < h; y++) { const i = y * w + x; if (mask[i]) { if (mask[i] === 1 && !s[i] && r() < 0.5) { s[i] = 1; c[i] = (r() * 256) | 0; } break; } }
  }
  const dir = (sim.tick & 1) ? 1 : -1;
  const move = (i, j) => { s[j] = 1; c[j] = c[i]; s[i] = 0; };
  for (let y = h - 1; y >= 0; y--) {
    for (let xx = 0; xx < w; xx++) {
      const x = dir > 0 ? xx : w - 1 - xx;
      const i = y * w + x;
      if (!s[i]) continue;
      if (y + 1 >= h) { if (mask[i] !== 1) s[i] = 0; continue; }
      const dn = i + w;
      if (mask[i] !== 1) { // outside the shape (or in an eye): fall straight down, vanish at the bottom or when buried
        if (!s[dn]) move(i, dn);
        continue;
      }
      if (!s[dn] && mask[dn] === 1) { move(i, dn); continue; }
      const a = x + dir, b = x - dir;
      if (a >= 0 && a < w && !s[dn + dir] && mask[dn + dir] === 1) { move(i, dn + dir); continue; }
      if (b >= 0 && b < w && !s[dn - dir] && mask[dn - dir] === 1) { move(i, dn - dir); continue; }
      if (!s[dn] && mask[dn] !== 1 && mask[dn] === 0) { move(i, dn); } // slips out over an edge into the air
    }
  }
}
function lifeStep() {
  const w = RW, h = RH, a = sim.life, b = sim.life2;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (mask[i] !== 1) { b[i] = 0; continue; }
      let n = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy; if (yy < 0 || yy >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const xx = x + dx; if (xx < 0 || xx >= w) continue;
          n += a[yy * w + xx];
        }
      }
      b[i] = (n === 3 || (n === 2 && a[i])) ? 1 : 0;
    }
  }
  sim.life = b; sim.life2 = a;
}

/* ---------------- fill presets ---------------- */
const JS_HEADER = [
  '// fill(x, y, t, i, data, rnd) -> [r, g, b] (0..255), or a packed 0xRRGGBB number.',
  '//   x, y  pixel in the render buffer        t  seconds        i  pixel index',
  '//   data  bytes of the chosen data source   rnd(a, b, c)  seeded hash -> 0..1',
  '// Also available: width, height, seed, state(x, y) (sand grain / Life cell), grain(x, y) (0..255).',
  '',
].join('\n');
const PRESETS = {
  copper: {
    name: 'Copper liquid metal', gpu: true,
    js: JS_HEADER + 'function fill(x, y, t, i, data, rnd) {\n  const u = x / width, v = y / height;\n  const f = Math.sin(u * 9.0 + Math.sin(v * 7.0 + t * 0.6) * 1.8 + t * 0.4)\n          + 0.6 * Math.sin(v * 13.0 - u * 5.0 - t * 0.5)\n          + 0.3 * Math.sin((u + v) * 31.0 + t);\n  const s = 0.5 + 0.5 * Math.sin(f * 2.2);\n  const spec = Math.pow(s, 6.0);                 // sharp highlights\n  const g = (rnd(x, y, 1) - 0.5) * 18;           // tiny metal grain\n  return [70 + 170 * s + 60 * spec + g, 30 + 95 * s + 70 * spec + g * 0.6, 18 + 40 * s + 60 * spec];\n}',
    glsl: '// fill(p, t, i) -> vec3 in 0..1.  p = pixel position, i = pixel index.\n// Helpers: rnd(a,b,c) -> 0..1, dataAt(k) -> byte 0..255, stateAt(p), grainAt(p), width, height\nvec3 fill(vec2 p, float t, float i) {\n  vec2 uv = p / vec2(width, height);\n  float f = sin(uv.x * 9.0 + sin(uv.y * 7.0 + t * 0.6) * 1.8 + t * 0.4)\n          + 0.6 * sin(uv.y * 13.0 - uv.x * 5.0 - t * 0.5)\n          + 0.3 * sin((uv.x + uv.y) * 31.0 + t);\n  float s = 0.5 + 0.5 * sin(f * 2.2);\n  float spec = pow(s, 6.0);\n  float g = (rnd(p.x, p.y, 1.0) - 0.5) * 18.0;\n  return vec3(70.0 + 170.0 * s + 60.0 * spec + g, 30.0 + 95.0 * s + 70.0 * spec + g * 0.6, 18.0 + 40.0 * s + 60.0 * spec) / 255.0;\n}',
  },
  obsidian: {
    name: 'Rainbow obsidian sheen', gpu: true,
    js: JS_HEADER + 'function fill(x, y, t, i, data, rnd) {\n  const u = x / width, v = y / height;\n  // swirly flow bands inside black glass\n  const swirl = Math.sin(u * 6.0 + 2.5 * Math.sin(v * 4.0 + t * 0.15)) + Math.sin(v * 5.0 - 2.0 * Math.sin(u * 3.0));\n  const band = 0.5 + 0.5 * Math.sin(swirl * 3.0 + t * 0.25);\n  const sheen = Math.pow(band, 5.0);              // flashes only along the bands\n  const hue = swirl * 0.35 + v * 0.6 + t * 0.02;\n  const r = 0.5 + 0.5 * Math.cos(6.2832 * hue);\n  const g = 0.5 + 0.5 * Math.cos(6.2832 * (hue + 0.33));\n  const b = 0.5 + 0.5 * Math.cos(6.2832 * (hue + 0.67));\n  const glass = 6 + 10 * rnd(x, y, 2);\n  return [glass + 230 * sheen * r, glass + 230 * sheen * g, glass + 8 + 230 * sheen * b];\n}',
    glsl: 'vec3 fill(vec2 p, float t, float i) {\n  vec2 uv = p / vec2(width, height);\n  float swirl = sin(uv.x * 6.0 + 2.5 * sin(uv.y * 4.0 + t * 0.15)) + sin(uv.y * 5.0 - 2.0 * sin(uv.x * 3.0));\n  float band = 0.5 + 0.5 * sin(swirl * 3.0 + t * 0.25);\n  float sheen = pow(band, 5.0);\n  float hue = swirl * 0.35 + uv.y * 0.6 + t * 0.02;\n  vec3 rainbow = 0.5 + 0.5 * cos(6.2832 * (hue + vec3(0.0, 0.33, 0.67)));\n  float glass = 6.0 + 10.0 * rnd(p.x, p.y, 2.0);\n  return (vec3(glass, glass, glass + 8.0) + 230.0 * sheen * rainbow) / 255.0;\n}',
  },
  cherenkov: {
    name: 'Cherenkov glow', gpu: true,
    js: JS_HEADER + 'function fill(x, y, t, i, data, rnd) {\n  const u = x / width, v = y / height;\n  const trace = (((x >> 3) + (y >> 3)) % 4 === 0) ? 1 : 0;   // circuit-like traces\n  const pulse = 0.5 + 0.5 * Math.sin(t * 2.5 - (u + v) * 9.0);\n  const core = Math.pow(0.5 + 0.5 * Math.sin(u * 5.0 + Math.sin(v * 6.0 - t) * 2.0), 3.0);\n  const glow = 0.35 * core + 0.65 * trace * pulse;\n  const metal = 14 + 18 * rnd(x >> 1, y >> 1, 3);\n  return [metal + 40 * glow, metal + 110 * glow, metal + 30 + 215 * glow];\n}',
    glsl: 'vec3 fill(vec2 p, float t, float i) {\n  vec2 uv = p / vec2(width, height);\n  float trace = mod(floor(p.x / 8.0) + floor(p.y / 8.0), 4.0) < 0.5 ? 1.0 : 0.0;\n  float pulse = 0.5 + 0.5 * sin(t * 2.5 - (uv.x + uv.y) * 9.0);\n  float core = pow(0.5 + 0.5 * sin(uv.x * 5.0 + sin(uv.y * 6.0 - t) * 2.0), 3.0);\n  float glow = 0.35 * core + 0.65 * trace * pulse;\n  float metal = 14.0 + 18.0 * rnd(floor(p.x / 2.0), floor(p.y / 2.0), 3.0);\n  return vec3(metal + 40.0 * glow, metal + 110.0 * glow, metal + 30.0 + 215.0 * glow) / 255.0;\n}',
  },
  noise: {
    name: 'Seeded static (hash noise)', gpu: true,
    js: JS_HEADER + 'function fill(x, y, t, i, data, rnd) {\n  const f = Math.floor(t * 12);            // re-roll 12 times a second\n  const n = rnd(x, y, f);\n  const v = 30 + n * 200;\n  return [v * 0.95, v * 0.62, v * 0.35];   // copper-ish static\n}',
    glsl: 'vec3 fill(vec2 p, float t, float i) {\n  float f = floor(t * 12.0);\n  float n = rnd(p.x, p.y, f);\n  float v = (30.0 + n * 200.0) / 255.0;\n  return vec3(v * 0.95, v * 0.62, v * 0.35);\n}',
  },
  bits: {
    name: 'Bit-ops pattern (bytebeat-style)', gpu: true,
    js: JS_HEADER + 'function fill(x, y, t, i, data, rnd) {\n  const tt = Math.floor(t * 8);\n  const v = ((x ^ y) + tt) ^ ((x * y) >> 6) ^ ((x >> 2) & (y >> 3));\n  const b = v & 255;\n  return [b, (b * 0.55 + 20) & 255, (255 - b) * 0.35];\n}',
    glsl: '// Integer bit ops need WebGL2 (GLSL ES 3.00). The fallback uses float math.\nvec3 fill(vec2 p, float t, float i) {\n  float tt = floor(t * 8.0);\n#ifdef HAS_INT\n  int x = int(p.x), y = int(p.y);\n  int v = ((x ^ y) + int(tt)) ^ ((x * y) >> 6) ^ ((x >> 2) & (y >> 3));\n  float b = float(v & 255);\n#else\n  float b = mod(floor(mod(p.x + p.y, 256.0)) + tt * 3.0 + floor(p.x * p.y / 64.0), 256.0);\n#endif\n  return vec3(b / 255.0, mod(b * 0.55 + 20.0, 256.0) / 255.0, (255.0 - b) * 0.35 / 255.0);\n}',
  },
  data: {
    name: 'Data-driven (bytes to palette)', gpu: true,
    js: JS_HEADER + 'function fill(x, y, t, i, data, rnd) {\n  const b = data[(i + Math.floor(t * 20)) % data.length];   // scroll through the data\n  const u = b / 255;\n  return [40 + 215 * u * u, 30 + 170 * u, 90 + 120 * (1 - u) + 45 * u];\n}',
    glsl: 'vec3 fill(vec2 p, float t, float i) {\n  float b = dataAt(i + floor(t * 20.0));\n  float u = b / 255.0;\n  return vec3(40.0 + 215.0 * u * u, 30.0 + 170.0 * u, 90.0 + 120.0 * (1.0 - u) + 45.0 * u) / 255.0;\n}',
  },
  ascii: {
    name: 'ASCII text fill (word-wrapped in silhouette)', gpu: true,
    js: JS_HEADER + '// The engine lays the data source out as text, word-wrapped to each row of the\n// shape, and stamps glyphs from a font atlas. This function picks the ink color.\nfunction fill(x, y, t, i, data, rnd) {\n  const glow = 0.8 + 0.2 * Math.sin(t * 2.0 + y * 0.05);\n  const b = data[i % data.length] / 255;\n  return [120 + 135 * glow, 200 * glow + 40 * b, 90 + 80 * b];\n}',
    glsl: '// Ink color for the ASCII glyphs (the engine draws the glyphs).\nvec3 fill(vec2 p, float t, float i) {\n  float glow = 0.8 + 0.2 * sin(t * 2.0 + p.y * 0.05);\n  float b = dataAt(i) / 255.0;\n  return vec3(120.0 + 135.0 * glow, 200.0 * glow + 40.0 * b, 90.0 + 80.0 * b) / 255.0;\n}',
  },
  sand: {
    name: 'Falling sand (grains, CPU state)', gpu: false,
    js: JS_HEADER + '// state(x, y) = 1 where a grain sits. grain(x, y) = that grain\'s random 0..255.\nfunction fill(x, y, t, i, data, rnd) {\n  if (state(x, y) < 0.5) return [34, 28, 30];          // empty space inside the shape\n  const g = grain(x, y);\n  const k = g % 7;                                    // a few kinds of grain\n  const j = ((g >> 3) % 32) / 32 * 0.35 + 0.8;         // per-grain brightness jitter\n  const pal = [[214,170,92],[232,196,120],[188,138,70],[240,214,150],[166,112,56],[120,190,210],[226,120,80]];\n  const c = pal[k];\n  return [c[0] * j, c[1] * j, c[2] * j];\n}',
    glsl: '// Sand is simulated on the CPU; the GPU colors it. stateAt(p) = grain present.\nvec3 fill(vec2 p, float t, float i) {\n  if (stateAt(p) < 0.5) return vec3(34.0, 28.0, 30.0) / 255.0;\n  float g = grainAt(p);\n  float j = mod(floor(g / 8.0), 32.0) / 32.0 * 0.35 + 0.8;\n  float k = mod(g, 7.0);\n  vec3 c = vec3(214.0, 170.0, 92.0);\n  if (k >= 1.0) c = vec3(232.0, 196.0, 120.0);\n  if (k >= 2.0) c = vec3(188.0, 138.0, 70.0);\n  if (k >= 3.0) c = vec3(240.0, 214.0, 150.0);\n  if (k >= 4.0) c = vec3(166.0, 112.0, 56.0);\n  if (k >= 5.0) c = vec3(120.0, 190.0, 210.0);\n  if (k >= 6.0) c = vec3(226.0, 120.0, 80.0);\n  return c * j / 255.0;\n}',
  },
  life: {
    name: "Conway's Game of Life (CPU or GPU state)", gpu: 'partial',
    js: JS_HEADER + '// state(x, y) = 1 for live cells.\nfunction fill(x, y, t, i, data, rnd) {\n  const shimmer = 0.5 + 0.5 * Math.sin(t * 1.5 + (x + y) * 0.07);\n  if (state(x, y) > 0.5) return [80 + 120 * shimmer, 230, 140 + 80 * shimmer];\n  return [10 + 8 * rnd(x, y, 0), 16, 22 + 10 * shimmer];\n}',
    glsl: '// stateAt(p) = 1 for live cells. On WebGL, Life itself runs on the GPU (ping-pong).\nvec3 fill(vec2 p, float t, float i) {\n  float shimmer = 0.5 + 0.5 * sin(t * 1.5 + (p.x + p.y) * 0.07);\n  if (stateAt(p) > 0.5) return vec3(80.0 + 120.0 * shimmer, 230.0, 140.0 + 80.0 * shimmer) / 255.0;\n  return vec3(10.0 + 8.0 * rnd(p.x, p.y, 0.0), 16.0, 22.0 + 10.0 * shimmer) / 255.0;\n}',
  },
};
const FILL_ORDER = ['copper', 'obsidian', 'cherenkov', 'noise', 'bits', 'data', 'ascii', 'sand', 'life'];
const code = { js: {}, glsl: {}, lang: 'js' };
for (const k of FILL_ORDER) { code.js[k] = PRESETS[k].js; code.glsl[k] = PRESETS[k].glsl; }

/* ---------------- JS fill ---------------- */
let jsFill = null, jsFillError = null, presetFn = null;
function stateAt(x, y) {
  x |= 0; y |= 0; if (x < 0 || y < 0 || x >= RW || y >= RH) return 0;
  const i = y * RW + x;
  if (S.fill === 'sand') return sim.sand ? sim.sand[i] : 0;
  if (S.fill === 'life') return sim.life ? sim.life[i] : 0;
  return 0;
}
function grainAt(x, y) {
  x |= 0; y |= 0; if (x < 0 || y < 0 || x >= RW || y >= RH) return 0;
  return sim.sandCol ? sim.sandCol[y * RW + x] : 0;
}
const rndSeeded = (a, b, c) => hash2(a | 0, b | 0, ((c | 0) + S.seed) | 0);
function applyJS(src) {
  try {
    const factory = new Function('width', 'height', 'seed', 'state', 'grain',
      '"use strict";\n' + src + '\n;if (typeof fill !== "function") throw new Error("Define a function named fill(x, y, t, i, data, rnd)");\nreturn fill;');
    jsFill = factory(RW, RH, S.seed, stateAt, grainAt);
    jsFillError = null;
    return true;
  } catch (e) {
    jsFillError = 'JS error: ' + (e && e.message ? e.message : e) + ' (still showing the last working version)';
    return false;
  }
}

/* ---------------- ASCII layout ---------------- */
let asciiIdx = null, asciiKey = '';
function printable(c) {
  if (c === 10 || c === 13 || c === 9) return 32;
  if (c < 32 || c > 126) return 33 + (c % 94);
  return c;
}
const isSpace = (c) => c === 32 || c === 10 || c === 13 || c === 9;
function layoutAscii() {
  const key = [maskVersion, dataVersion, RW, RH].join('|');
  if (key === asciiKey && asciiIdx) return;
  asciiKey = key;
  asciiIdx = new Uint8Array(RW * RH).fill(255);
  const src = curSource();
  const text = src.text && src.text.length ? src.text : null;
  const bytes = dataTex.data.subarray(0, Math.max(1, dataTex.len));
  const len = text ? text.length : bytes.length;
  const charAt = (k) => { k %= len; return text ? text.charCodeAt(k) : bytes[k]; };
  const cols = Math.max(1, Math.floor(RW / GW)), rows = Math.max(1, Math.floor(RH / GH));
  let p = 0;
  const stamp = (k, r, gi) => {
    const x0 = k * GW, y0 = r * GH;
    for (let yy = 0; yy < GH && y0 + yy < RH; yy++) for (let xx = 0; xx < GW && x0 + xx < RW; xx++) {
      if (atlas.data[(Math.floor(gi / 16) * GH + yy) * atlas.w + (gi % 16) * GW + xx] > 110) asciiIdx[(y0 + yy) * RW + x0 + xx] = gi;
    }
  };
  for (let r = 0; r < rows; r++) {
    const cy = Math.min(RH - 1, r * GH + (GH >> 1));
    let c = 0;
    while (c < cols) {
      const insideCell = (cc) => mask[cy * RW + Math.min(RW - 1, cc * GW + (GW >> 1))] === 1;
      if (!insideCell(c)) { c++; continue; }
      let end = c; while (end < cols && insideCell(end)) end++;
      let k = c, guardRun = 0;
      while (k < end && guardRun++ < 4096) {
        let guard = 0;
        while (isSpace(charAt(p)) && guard++ < len + 1) p++;
        const word = [];
        guard = 0;
        while (!isSpace(charAt(p)) && guard++ < 64) { word.push(printable(charAt(p))); p++; }
        if (!word.length) { p++; continue; }
        const room = end - k;
        if (word.length > room && k !== c) break;            // wrap to the next row
        if (k !== c) k++;                                     // space between words
        for (let w = 0; w < word.length && k < end; w++, k++) stamp(k, r, word[w] - 32);
      }
      c = end;
    }
  }
}

/* ---------------- Canvas2D backend ---------------- */
const low = document.createElement('canvas');
const lctx = low.getContext('2d', { alpha: false, willReadFrequently: true });
let imgData = null;
function eyeColor(y, t, o, px) {
  const p = 0.8 + 0.2 * Math.sin(t * 3 + y * 0.1);
  px[o] = 40 * p; px[o + 1] = 150 * p + 30; px[o + 2] = 255 * p;
}
function renderCPU(time, nearest) {
  if (low.width !== RW || low.height !== RH) { low.width = RW; low.height = RH; imgData = null; }
  if (!imgData) imgData = lctx.createImageData(RW, RH);
  const px = imgData.data;
  const data = dataTex.data.subarray(0, Math.max(1, dataTex.len));
  const f = jsFill;
  const isAscii = S.fill === 'ascii';
  if (isAscii) layoutAscii();
  let err = null, i = 0;
  outer:
  for (let y = 0; y < RH; y++) {
    for (let x = 0; x < RW; x++, i++) {
      const o = i * 4, m = mask[i];
      px[o + 3] = 255;
      if (m === 0) { px[o] = BG[0]; px[o + 1] = BG[1]; px[o + 2] = BG[2]; continue; }
      if (m === 2) { eyeColor(y, time, o, px); continue; }
      let r = 255, g = 0, b = 255;
      if (f) {
        try {
          const c = f(x, y, time, i, data, rndSeeded);
          if (typeof c === 'number') { r = (c >> 16) & 255; g = (c >> 8) & 255; b = c & 255; }
          else if (c && c.length >= 3) { r = +c[0]; g = +c[1]; b = +c[2]; }
          else throw new Error('fill() must return [r, g, b] or a packed number');
        } catch (e) { err = e; break outer; }
      }
      if (isAscii && asciiIdx[i] === 255) { r *= 0.16; g *= 0.16; b *= 0.16; }
      px[o] = r; px[o + 1] = g; px[o + 2] = b;
    }
  }
  if (err) {
    jsFillError = 'Runtime error in fill(): ' + (err.message || err) + ' (showing the preset instead; fix the code to resume)';
    try { jsFill = (f === presetFn && presetFn) ? null : compileJS(PRESETS[S.fill].js); presetFn = jsFill; } catch (e2) { jsFill = null; }
    showErr(jsFillError);
  }
  lctx.putImageData(imgData, 0, 0);
  blit(low, nearest);
}
function blit(src, nearest) {
  vctx.imageSmoothingEnabled = !nearest;
  vctx.drawImage(src, 0, 0, src.width, src.height, 0, 0, view.width, view.height);
}

/* ---------------- WebGL backend ---------------- */
const glc = document.createElement('canvas');
let gl = null, gl2 = false, glInfo = '', glTried = false;
const G = {};
function initGL() {
  if (gl) return true;
  if (glTried) return false;
  glTried = true;
  const opts = { alpha: false, antialias: false, preserveDrawingBuffer: true };
  gl = glc.getContext('webgl2', opts);
  gl2 = !!gl;
  if (!gl) gl = glc.getContext('webgl', opts) || glc.getContext('experimental-webgl', opts);
  if (!gl) { glInfo = 'WebGL not available on this browser'; return false; }
  try {
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    glInfo = (gl2 ? 'WebGL2' : 'WebGL1') + (dbg ? ' · ' + gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : '');
    const vs = gl2
      ? '#version 300 es\nin vec2 aPos; out vec2 vUv; void main(){ vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }'
      : 'attribute vec2 aPos; varying vec2 vUv; void main(){ vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }';
    G.vs = compileShader(gl.VERTEX_SHADER, vs);
  } catch (e) { glInfo = 'WebGL failed: ' + e.message; gl = null; return false; }
  G.buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, G.buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  for (const n of ['mask', 'data', 'state', 'ascii', 'lifeA', 'lifeB']) G[n] = makeTex();
  G.fb = gl.createFramebuffer();
  G.maskVer = -1; G.dataVer = -1; G.asciiKey = '';
  return true;
}
function compileShader(type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src); gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { const log = gl.getShaderInfoLog(s); gl.deleteShader(s); throw new Error(log || 'shader compile failed'); }
  return s;
}
function makeTex() {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return t;
}
function uploadR8(tex, data, w, h) {
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  if (gl2) gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, w, h, 0, gl.RED, gl.UNSIGNED_BYTE, data);
  else gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, w, h, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, data);
}
function link(fsSrc) {
  const fs = compileShader(gl.FRAGMENT_SHADER, fsSrc);
  const pr = gl.createProgram();
  gl.attachShader(pr, G.vs); gl.attachShader(pr, fs); gl.linkProgram(pr);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr) || 'link failed');
  return pr;
}
const fsHead = () => (gl2 ? '#version 300 es\n#define HAS_INT 1\n' : '') + 'precision highp float;\nprecision highp int;\n' +
  (gl2 ? '#define V2F in\n#define TEX texture\nout vec4 oCol;\n#define FRAG oCol\n' : '#define V2F varying\n#define TEX texture2D\n#define FRAG gl_FragColor\n') + 'V2F vec2 vUv;\n';
const COMMON = [
  'uniform sampler2D uMask, uData, uState, uAscii;',
  'uniform vec2 uRes, uDataSize;',
  'uniform float uTime, uSeed, uDataLen, uAsciiOn, uFillKind;',
  'float width, height;',
  'float rnd(float a, float b, float c) { float s = sin(a * 127.1 + b * 311.7 + (c + uSeed) * 74.7) * 43758.5453; return fract(s); }',
  'float texel(sampler2D s, vec2 ij, vec2 size) { return TEX(s, (ij + 0.5) / size).r; }',
  'float dataAt(float k) {',
  '  k = mod(floor(k), max(uDataLen, 1.0));',
  '  float tx = mod(k, uDataSize.x * 4.0);',
  '  float x = floor(tx / 4.0), ch = mod(tx, 4.0);',
  '  float y = floor(k / (uDataSize.x * 4.0));',
  '  vec4 v = TEX(uData, (vec2(x, y) + 0.5) / uDataSize) * 255.0;',
  '  float b = v.r; if (ch > 0.5) b = v.g; if (ch > 1.5) b = v.b; if (ch > 2.5) b = v.a;',
  '  return floor(b + 0.5);',
  '}',
  '// pixel coords with y down, matching the Canvas2D buffers',
  'vec2 pix() { return vec2(floor(vUv.x * uRes.x), floor((1.0 - vUv.y) * uRes.y)); }',
  'float stateRaw(vec2 p) { return floor(texel(uState, vec2(p.x, uRes.y - 1.0 - p.y), uRes) * 255.0 + 0.5); }',
  'float stateAt(vec2 p) { float r = stateRaw(p); if (uFillKind > 1.5) return r > 127.5 ? 1.0 : 0.0; if (uFillKind > 0.5) return r > 0.5 ? 1.0 : 0.0; return 0.0; }',
  'float grainAt(vec2 p) { float r = stateRaw(p); return (uFillKind > 0.5 && uFillKind < 1.5 && r > 0.5) ? (r - 128.0) * 2.0 : 0.0; }',
  '',
].join('\n');
function buildFillProgram(userSrc) {
  const src = fsHead() + COMMON + userSrc + [
    '',
    'void main() {',
    '  width = uRes.x; height = uRes.y;',
    '  vec2 p = pix();',
    '  float m = floor(texel(uMask, vec2(p.x, uRes.y - 1.0 - p.y), uRes) * 255.0 + 0.5);',
    '  if (m < 0.5) { FRAG = vec4(0.0275, 0.0314, 0.0471, 1.0); return; }',
    '  if (m > 1.5) { float g = 0.8 + 0.2 * sin(uTime * 3.0 + p.y * 0.1); FRAG = vec4(40.0 * g / 255.0, (150.0 * g + 30.0) / 255.0, g, 1.0); return; }',
    '  float i = p.y * uRes.x + p.x;',
    '  vec3 c = fill(p, uTime, i);',
    '  if (uAsciiOn > 0.5 && texel(uAscii, vec2(p.x, uRes.y - 1.0 - p.y), uRes) > 0.5) c *= 0.16;',
    '  FRAG = vec4(clamp(c, 0.0, 1.0), 1.0);',
    '}',
    '',
  ].join('\n');
  return link(src);
}
let glProg = null, glErr = null, glCompiledFor = null, glProgFill = '';
const cleanLog = (s) => String(s).replace(/\0/g, '').trim();
function ensureGLProgram() {
  const key = code.glsl[S.fill] + '|' + S.fill;
  if (glCompiledFor === key) return;
  glCompiledFor = key;
  try {
    const p = buildFillProgram(code.glsl[S.fill]);
    if (glProg) gl.deleteProgram(glProg);
    glProg = p; glProgFill = S.fill; glErr = null;
    if (code.lang === 'glsl') clearErr('GLSL compiled ✓');
  } catch (e) {
    glErr = 'GLSL error: ' + cleanLog(e.message || e) + (glProg && glProgFill === S.fill ? ' (still showing the last working version)' : '');
    showErr(glErr);
    if (glProgFill !== S.fill) glProg = null;
  }
}

/* GPU Life: ping-pong between two textures */
let lifeProg = null;
function buildLifeProgram() {
  return link(fsHead() + [
    'uniform sampler2D uState, uMask;',
    'uniform vec2 uRes;',
    'float texel(sampler2D s, vec2 ij) { return TEX(s, (ij + 0.5) / uRes).r; }',
    'void main() {',
    '  vec2 p = floor(vUv * uRes);',
    '  if (texel(uMask, p) < 0.002) { FRAG = vec4(0.0); return; }',
    '  float n = 0.0;',
    '  for (int dy = -1; dy <= 1; dy++) for (int dx = -1; dx <= 1; dx++) {',
    '    if (dx == 0 && dy == 0) continue;',
    '    vec2 q = p + vec2(float(dx), float(dy));',
    '    if (q.x < 0.0 || q.y < 0.0 || q.x >= uRes.x || q.y >= uRes.y) continue;',
    '    n += step(0.5, texel(uState, q));',
    '  }',
    '  float c = step(0.5, texel(uState, p));',
    '  float alive = (n > 2.5 && n < 3.5) || (c > 0.5 && n > 1.5 && n < 2.5) ? 1.0 : 0.0;',
    '  FRAG = vec4(alive, 0.0, 0.0, 1.0);',
    '}',
    '',
  ].join('\n'));
}
function drawQuad(prog) {
  gl.useProgram(prog);
  const loc = gl.getAttribLocation(prog, 'aPos');
  gl.bindBuffer(gl.ARRAY_BUFFER, G.buf);
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}
// All state textures are stored with row 0 = top (same as the CPU arrays).
function lifeToTex(tex) {
  const n = RW * RH, out = new Uint8Array(n);
  for (let i = 0; i < n; i++) out[i] = sim.life[i] ? 255 : 0;
  uploadR8(tex, out, RW, RH);
}
function gpuLifeStep() {
  if (!lifeProg) lifeProg = buildLifeProgram();
  if (G.lifeW !== RW) {
    uploadR8(G.lifeA, new Uint8Array(RW * RH), RW, RH);
    uploadR8(G.lifeB, new Uint8Array(RW * RH), RW, RH);
    G.lifeW = RW; sim.glLifeDirty = true;
  }
  if (sim.glLifeDirty) { lifeToTex(G.lifeA); sim.glLifeDirty = false; }
  gl.bindFramebuffer(gl.FRAMEBUFFER, G.fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, G.lifeB, 0);
  gl.viewport(0, 0, RW, RH);
  gl.useProgram(lifeProg);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, G.lifeA);
  gl.uniform1i(gl.getUniformLocation(lifeProg, 'uState'), 0);
  gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, G.mask);
  gl.uniform1i(gl.getUniformLocation(lifeProg, 'uMask'), 1);
  gl.uniform2f(gl.getUniformLocation(lifeProg, 'uRes'), RW, RH);
  drawQuad(lifeProg);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  const t = G.lifeA; G.lifeA = G.lifeB; G.lifeB = t;
}
let stateUpload = new Uint8Array(0);
function uploadStateForGPU() {
  const n = RW * RH;
  if (stateUpload.length !== n) stateUpload = new Uint8Array(n);
  for (let i = 0; i < n; i++) stateUpload[i] = sim.sand[i] ? 128 + (sim.sandCol[i] >> 1) : 0;
  uploadR8(G.state, stateUpload, RW, RH);
}
function uploadMask() {
  if (G.maskVer === maskVersion) return;
  uploadR8(G.mask, mask, RW, RH);
  G.maskVer = maskVersion;
}
function uploadData() {
  if (G.dataVer === dataVersion) return;
  gl.bindTexture(gl.TEXTURE_2D, G.data);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, DATA_W, dataTex.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, dataTex.data);
  G.dataVer = dataVersion;
}
function uploadAscii() {
  layoutAscii();
  const key = asciiKey;
  if (G.asciiKey === key) return;
  const n = RW * RH, out = new Uint8Array(n);
  for (let i = 0; i < n; i++) out[i] = asciiIdx[i] === 255 ? 255 : 0;
  uploadR8(G.ascii, out, RW, RH);
  G.asciiKey = key;
}
function renderGL(time, stepLife, nearest) {
  if (!initGL()) { renderCPU(time, true); return; }
  if (glc.width !== RW || glc.height !== RH) { glc.width = RW; glc.height = RH; }
  uploadMask(); uploadData();
  ensureGLProgram();
  let fillKind = 0, stateTex = G.state;
  if (S.fill === 'life') {
    fillKind = 2;
    if (stepLife || sim.glLifeDirty || G.lifeW !== RW) gpuLifeStep();
    stateTex = G.lifeA;
  } else if (S.fill === 'sand') {
    fillKind = 1;
    uploadStateForGPU();
  }
  const isAscii = S.fill === 'ascii';
  if (isAscii) uploadAscii();
  if (!glProg) { // nothing valid compiled yet for this fill: fall back to CPU
    renderCPU(time, true); return;
  }
  gl.viewport(0, 0, RW, RH);
  const P = glProg;
  gl.useProgram(P);
  const U = (n) => gl.getUniformLocation(P, n);
  const bind = (unit, tex, name) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(U(name), unit); };
  bind(0, G.mask, 'uMask'); bind(1, G.data, 'uData'); bind(2, stateTex, 'uState'); bind(3, isAscii ? G.ascii : G.mask, 'uAscii');
  gl.uniform2f(U('uRes'), RW, RH);
  gl.uniform2f(U('uDataSize'), DATA_W, dataTex.h);
  gl.uniform1f(U('uTime'), time);
  gl.uniform1f(U('uSeed'), S.seed % 1000);
  gl.uniform1f(U('uDataLen'), Math.max(1, dataTex.len));
  gl.uniform1f(U('uAsciiOn'), isAscii ? 1 : 0);
  gl.uniform1f(U('uFillKind'), fillKind);
  drawQuad(P);
  blit(glc, nearest);
}

/* ---------------- sizing ---------------- */
const computeRW = () => S.backend === 'low' ? Math.max(8, Math.round(S.size / S.scale)) : S.size;
let lastMaskSig = '';
function ensureSize(time) {
  const rw = computeRW();
  if (rw !== RW) {
    RW = RH = rw; sdfKey = ''; sim.sand = null;
    if (jsFill) applyJS(code.js[S.fill]); // refresh width/height seen by user code
  }
  const m = S.autoMorph ? 'auto' : S.morph;
  const sig = [RW, S.shapeA, S.shapeB, m, S.eyes, drawVersion, S.autoMorph ? time : 0].join('|');
  if (sig !== lastMaskSig) { rebuildMask(time); lastMaskSig = sig; }
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const want = Math.max(S.size, Math.round((view.clientWidth || S.size) * dpr));
  if (view.width !== want) { view.width = want; view.height = want; }
}

/* ---------------- main loop ---------------- */
let simTime = 0, lastNow = performance.now(), lastRender = 0;
let frames = 0, fpsT = performance.now(), fps = 0, msAvg = 0;
let benchRunning = false;
function frame(now) {
  requestAnimationFrame(frame);
  if (benchRunning) return;
  if (now - lastRender < 1000 / S.cap - 1.5) return;
  const dt = Math.min(0.1, (now - lastNow) / 1000);
  lastNow = now; lastRender = now;
  simTime += dt * S.speed;
  const t0 = performance.now();
  try { renderOnce(simTime, true); } catch (e) { showErr('Render error: ' + (e.message || e)); }
  const t1 = performance.now();
  msAvg = msAvg ? msAvg * 0.9 + (t1 - t0) * 0.1 : t1 - t0;
  frames++;
  if (now - fpsT > 500) { fps = frames * 1000 / (now - fpsT); frames = 0; fpsT = now; updateStats(); }
}
function renderOnce(time, advance) {
  ensureSize(time);
  if (sim.w !== RW || sim.h !== RH || !sim.sand) resetSims();
  if (advance) {
    if (S.fill === 'sand') sandStep();
    else if (S.fill === 'life' && (S.backend !== 'gl' || !gl)) lifeStep();
  }
  if (S.backend === 'gl') renderGL(time, advance, false);
  else renderCPU(time, S.backend === 'low' || RW < S.size);
  if (S.drawMode) {
    vctx.save();
    vctx.strokeStyle = 'rgba(217,138,78,.7)'; vctx.lineWidth = 3; vctx.setLineDash([8, 8]);
    vctx.strokeRect(2, 2, view.width - 4, view.height - 4);
    vctx.restore();
  }
}
function updateStats() {
  $('stFps').textContent = fps.toFixed(0);
  $('stMs').textContent = msAvg.toFixed(2);
  $('stPx').textContent = (RW * RH).toLocaleString();
  $('stIn').textContent = insideCount.toLocaleString();
  $('stBe').textContent = S.backend === '2d' ? 'Canvas2D' : S.backend === 'gl' ? (gl ? (gl2 ? 'WebGL2' : 'WebGL1') : 'WebGL n/a') : 'Low ' + S.scale + '×';
}

/* ---------------- errors ---------------- */
function showErr(msg) { const el = $('codeErr'); el.hidden = false; el.textContent = msg; $('codeOk').textContent = ''; }
function clearErr(msg) { $('codeErr').hidden = true; $('codeOk').textContent = msg || ''; }

/* ---------------- UI ---------------- */
function fillShapeSelects() {
  for (const id of ['shapeA', 'shapeB']) {
    const sel = $(id);
    for (const s of SHAPES) { const o = document.createElement('option'); o.value = s.id; o.textContent = s.name; sel.appendChild(o); }
  }
  $('shapeA').value = S.shapeA; $('shapeB').value = S.shapeB;
  const fs = $('fillSel');
  for (const k of FILL_ORDER) { const o = document.createElement('option'); o.value = k; o.textContent = PRESETS[k].name; fs.appendChild(o); }
  fs.value = S.fill;
}
function updateFillNote() {
  const p = PRESETS[S.fill];
  $('fillNote').textContent = p.gpu === true ? 'GPU-friendly: every pixel is computed independently, so it maps straight to a fragment shader.'
    : p.gpu === false ? 'Needs CPU state: grains depend on their neighbors, so the simulation runs on the CPU; the GPU only colors the result.'
    : 'Needs state, but neighbor rules like Life run well on the GPU with ping-pong textures (done here on WebGL).';
}
function updateSizeOut() {
  const rw = computeRW();
  $('sizeOut').textContent = S.size + ' px wide → renders ' + rw + '×' + rw + ' = ' + (rw * rw).toLocaleString() + ' px, ' + insideCount.toLocaleString() + ' in mask';
}
function loadEditor() {
  $('editor').value = code.lang === 'js' ? code.js[S.fill] : code.glsl[S.fill];
  $('codeHelp').textContent = code.lang === 'js'
    ? 'JavaScript fill used by Canvas2D and Low-res. Edits apply live. Errors show below and the last working version keeps running.'
    : 'GLSL fill used by WebGL. ' + (gl2 || !glTried ? 'WebGL2 allows integer bit ops.' : 'WebGL1: no integer bit ops.') + ' Compile errors never stop the page.';
}
let applyTimer = 0;
function applyEditor() {
  const src = $('editor').value;
  if (code.lang === 'js') {
    code.js[S.fill] = src;
    if (applyJS(src)) clearErr('JS compiled ✓'); else showErr(jsFillError);
  } else {
    code.glsl[S.fill] = src;
    glCompiledFor = null;
    if (!initGL()) { showErr('WebGL is not available here, so GLSL cannot be compiled.'); return; }
    ensureGLProgram();
  }
}
function setFill(k) {
  S.fill = k; $('fillSel').value = k;
  updateFillNote();
  applyJS(code.js[S.fill]);
  if (jsFillError) showErr(jsFillError); else clearErr('');
  glCompiledFor = null; glErr = null;
  loadEditor();
  sim.glLifeDirty = true;
  if ((S.fill === 'life' || S.fill === 'sand') && sim.sand) resetSims();
  asciiKey = '';
}
function onSourceChanged() {
  rebuildData();
  asciiKey = '';
  const s = curSource();
  const n = s.bytes ? s.bytes.length : 0;
  $('srcInfo').textContent = srcNames[S.src] + ': ' + n.toLocaleString() + ' bytes' + (s.label ? ' (' + s.label + ')' : '') + (S.src === 'file' && !n ? '. Choose a file below.' : '');
  const b = s.bytes || new Uint8Array(0);
  const show = b.subarray(0, 240);
  let hex = '', asc = '';
  for (let i = 0; i < show.length; i++) { hex += show[i].toString(16).padStart(2, '0') + ' '; asc += (show[i] >= 32 && show[i] < 127) ? String.fromCharCode(show[i]) : '.'; }
  $('dump').textContent = n ? ('hex: ' + hex + '\n\ntxt: ' + asc) : '(empty)';
}
function setBackend(be) {
  S.backend = be;
  for (const x of $('backendSeg').children) x.classList.toggle('on', x.dataset.be === be);
  code.lang = be === 'gl' ? 'glsl' : 'js';
  for (const x of $('langSeg').children) x.classList.toggle('on', x.dataset.lang === code.lang);
  if (be === 'gl') initGL();
  loadEditor();
  sim.glLifeDirty = true;
  updateBeNote();
}
function updateBeNote() {
  const n = {
    '2d': 'Canvas2D: the CPU loops over every pixel in JavaScript and writes an ImageData buffer.',
    gl: 'WebGL: a fragment shader colors every pixel on the GPU. ' + (glInfo || ''),
    low: 'Low-res: Canvas2D renders at 1/' + S.scale + ' of the size, then nearest-neighbor upscales, so pixel work drops by about ' + (S.scale * S.scale) + '×.',
  };
  $('beNote').textContent = n[S.backend];
}
function setupDrawing() {
  let painting = false, last = null;
  const pos = (e) => { const r = view.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; };
  const stamp = (x, y) => {
    const cx = x * DRAW_N, cy = y * DRAW_N, rr = Math.max(1, S.brush * DRAW_N / 256);
    for (let yy = Math.max(0, Math.floor(cy - rr)); yy <= Math.min(DRAW_N - 1, cy + rr); yy++)
      for (let xx = Math.max(0, Math.floor(cx - rr)); xx <= Math.min(DRAW_N - 1, cx + rr); xx++)
        if ((xx - cx) ** 2 + (yy - cy) ** 2 <= rr * rr) drawMask[yy * DRAW_N + xx] = S.erase ? 0 : 1;
  };
  const line = (a, b) => {
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]) * DRAW_N, steps = Math.max(1, Math.ceil(d / 2));
    for (let i = 0; i <= steps; i++) stamp(a[0] + (b[0] - a[0]) * i / steps, a[1] + (b[1] - a[1]) * i / steps);
  };
  view.addEventListener('pointerdown', (e) => { if (!S.drawMode) return; painting = true; try { view.setPointerCapture(e.pointerId); } catch (x) {} last = pos(e); stamp(last[0], last[1]); rebuildDrawSDF(); e.preventDefault(); });
  view.addEventListener('pointermove', (e) => { if (!painting) return; const p = pos(e); line(last, p); last = p; rebuildDrawSDF(); });
  const end = () => { painting = false; };
  view.addEventListener('pointerup', end); view.addEventListener('pointercancel', end);
}
function setupUI() {
  fillShapeSelects();
  $('tabs').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    for (const x of $('tabs').children) x.classList.toggle('on', x === b);
    for (const p of document.querySelectorAll('.panel')) p.classList.toggle('on', p.dataset.panel === b.dataset.tab);
  });
  $('shapeA').onchange = (e) => { S.shapeA = e.target.value; };
  $('shapeB').onchange = (e) => { S.shapeB = e.target.value; };
  $('morph').oninput = (e) => { S.morph = e.target.value / 100; $('morphOut').textContent = e.target.value + '%'; };
  $('autoMorph').onchange = (e) => { S.autoMorph = e.target.checked; };
  $('eyes').onchange = (e) => { S.eyes = e.target.checked; };
  $('size').oninput = (e) => { S.size = +e.target.value; };
  $('drawMode').onchange = (e) => { S.drawMode = e.target.checked; if (S.drawMode && S.shapeA !== 'drawn' && S.shapeB !== 'drawn') { S.shapeA = 'drawn'; $('shapeA').value = 'drawn'; } };
  $('erase').onchange = (e) => { S.erase = e.target.checked; };
  $('brush').oninput = (e) => { S.brush = +e.target.value; $('brushOut').textContent = e.target.value; };
  $('clearDraw').onclick = () => { drawMask.fill(0); rebuildDrawSDF(); };
  $('copyShape').onclick = () => {
    const sh = shapeById(S.shapeA === 'drawn' ? S.shapeB : S.shapeA);
    const f = sh.sdf || sdfFace;
    for (let y = 0; y < DRAW_N; y++) for (let x = 0; x < DRAW_N; x++) drawMask[y * DRAW_N + x] = f((x + 0.5) / DRAW_N, (y + 0.5) / DRAW_N) < 0 ? 1 : 0;
    rebuildDrawSDF();
  };
  $('fillSel').onchange = (e) => setFill(e.target.value);
  $('seed').onchange = (e) => { S.seed = (+e.target.value) | 0; makeBits(); if (S.src === 'bits') onSourceChanged(); resetSims(); applyJS(code.js[S.fill]); };
  $('reseed').onclick = () => { S.seed = (Math.random() * 1e6) | 0; $('seed').value = S.seed; makeBits(); if (S.src === 'bits') onSourceChanged(); resetSims(); applyJS(code.js[S.fill]); };
  $('resetSim').onclick = () => { resetSims(); };
  $('speed').oninput = (e) => { S.speed = e.target.value / 100; $('speedOut').textContent = S.speed.toFixed(1) + '×'; };
  $('langSeg').onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    code.lang = b.dataset.lang;
    for (const x of $('langSeg').children) x.classList.toggle('on', x === b);
    loadEditor(); clearErr('');
  };
  $('editor').addEventListener('input', () => { if (!$('autoApply').checked) return; clearTimeout(applyTimer); applyTimer = setTimeout(applyEditor, 350); });
  $('editor').addEventListener('keydown', (e) => {
    if (e.key === 'Tab') { e.preventDefault(); const t = e.target, s = t.selectionStart; t.value = t.value.slice(0, s) + '  ' + t.value.slice(t.selectionEnd); t.selectionStart = t.selectionEnd = s + 2; }
  });
  $('applyCode').onclick = applyEditor;
  $('resetCode').onclick = () => { if (code.lang === 'js') code.js[S.fill] = PRESETS[S.fill].js; else code.glsl[S.fill] = PRESETS[S.fill].glsl; loadEditor(); applyEditor(); };
  $('srcSel').onchange = (e) => { S.src = e.target.value; onSourceChanged(); };
  $('fileIn').onchange = (e) => {
    const f = e.target.files && e.target.files[0]; if (!f) return;
    const rd = new FileReader();
    rd.onload = () => {
      const bytes = new Uint8Array(rd.result).subarray(0, 4 * 1024 * 1024);
      let text = '';
      try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch (err) { text = ''; }
      sources.file = { bytes, text, label: f.name };
      S.src = 'file'; $('srcSel').value = 'file'; onSourceChanged();
    };
    rd.onerror = () => { $('srcInfo').textContent = 'Could not read that file.'; };
    rd.readAsArrayBuffer(f);
  };
  let pasteT = 0;
  $('pasteIn').oninput = (e) => { clearTimeout(pasteT); pasteT = setTimeout(() => { const t = e.target.value; sources.paste = { bytes: bytesOf(t), text: t }; if (t) { S.src = 'paste'; $('srcSel').value = 'paste'; } onSourceChanged(); }, 250); };
  $('dataOff').oninput = (e) => { S.dataOff = +e.target.value; $('offOut').textContent = e.target.value; rebuildData(); asciiKey = ''; };
  $('backendSeg').onclick = (e) => { const b = e.target.closest('button'); if (b) setBackend(b.dataset.be); };
  $('scale').oninput = (e) => { S.scale = +e.target.value; $('scaleOut').textContent = S.scale + '×'; updateBeNote(); };
  $('cap').onchange = (e) => { S.cap = +e.target.value; };
  $('benchBtn').onclick = runBenchmark;
  $('benchStop').onclick = () => { benchAbort = true; };
  $('copyBench').onclick = async () => { try { await navigator.clipboard.writeText(benchText()); $('benchStatus').textContent = 'Copied.'; } catch (e) { $('benchStatus').textContent = benchText(); } };
  setupDrawing();
}

/* ---------------- benchmark ---------------- */
let benchAbort = false;
const benchResults = {};
function benchText() {
  let s = 'UpGrade Skin Lab benchmark: size ' + S.size + ', low-res scale ' + S.scale + ', shape ' + S.shapeA + ' to ' + S.shapeB + ', ' + navigator.userAgent + '\nfill\tCanvas2D ms\tWebGL ms\tLow-res ms\n';
  for (const k of FILL_ORDER) s += PRESETS[k].name + '\t' + ['2d', 'gl', 'low'].map((b) => benchResults[k + '|' + b] != null ? benchResults[k + '|' + b].toFixed(2) : '').join('\t') + '\n';
  return s;
}
function renderBenchTable() {
  const t = $('benchTable');
  t.tHead.innerHTML = '<tr><th>Fill</th><th>Canvas2D</th><th>WebGL</th><th>Low-res ' + S.scale + '×</th><th>GPU?</th></tr>';
  let html = '';
  for (const k of FILL_ORDER) {
    const vals = ['2d', 'gl', 'low'].map((b) => benchResults[k + '|' + b]);
    const nums = vals.filter((v) => v != null);
    const best = nums.length ? Math.min(...nums) : null;
    html += '<tr><td>' + PRESETS[k].name + '</td>' + vals.map((v) => '<td class="' + (v != null && v === best && nums.length > 1 ? 'best' : '') + '">' + (v != null ? v.toFixed(2) + ' ms' : '–') + '</td>').join('') +
      '<td>' + (PRESETS[k].gpu === true ? 'yes' : PRESETS[k].gpu === false ? 'CPU sim' : 'GPU Life') + '</td></tr>';
  }
  t.tBodies[0].innerHTML = html;
  try { localStorage.setItem('usl-bench', JSON.stringify(benchResults)); } catch (e) {}
}
const nextFrame = () => new Promise((r) => requestAnimationFrame(r));
async function benchOne(fill, be, ms) {
  const saveFill = S.fill, saveBe = S.backend;
  S.fill = fill; S.backend = be;
  applyJS(code.js[fill]);
  glCompiledFor = null;
  sim.glLifeDirty = true;
  for (let i = 0; i < 3; i++) { renderOnce(simTime + i * 0.03, true); await nextFrame(); }
  let total = 0, count = 0;
  const start = performance.now();
  while (performance.now() - start < ms && !benchAbort) {
    const t0 = performance.now();
    renderOnce(simTime + (performance.now() - start) / 1000, true);
    if (be === 'gl' && gl) gl.finish(); else vctx.getImageData(0, 0, 1, 1);
    total += performance.now() - t0;
    count++;
    if (count % 4 === 0) await nextFrame();
  }
  S.fill = saveFill; S.backend = saveBe;
  applyJS(code.js[saveFill]); glCompiledFor = null;
  return count ? total / count : null;
}
async function runBenchmark() {
  if (benchRunning) return;
  benchRunning = true; benchAbort = false;
  let done = 0; const all = FILL_ORDER.length * 3;
  try {
    for (const k of FILL_ORDER) for (const b of ['2d', 'gl', 'low']) {
      if (benchAbort) break;
      $('benchStatus').textContent = 'Benchmarking ' + PRESETS[k].name + ' on ' + b + ' (' + (++done) + '/' + all + ')…';
      const r = await benchOne(k, b, 2000);
      if (r != null) benchResults[k + '|' + b] = r;
      renderBenchTable();
    }
    $('benchStatus').textContent = (benchAbort ? 'Stopped. ' : 'Done. ') + 'Average ms per frame at size ' + S.size + ' (low-res ' + S.scale + '×). Includes simulation steps and uploads.';
  } catch (e) {
    $('benchStatus').textContent = 'Benchmark error: ' + (e.message || e);
  }
  benchRunning = false;
  lastNow = performance.now();
}

/* ---------------- boot ---------------- */
function boot() {
  initSources();
  buildAtlas();
  rebuildData();
  setupUI();
  for (let y = 0; y < DRAW_N; y++) for (let x = 0; x < DRAW_N; x++) {
    const d = Math.hypot(x - 128, y - 128); drawMask[y * DRAW_N + x] = d < 100 && d > 55 ? 1 : 0;
  }
  rebuildDrawSDF();
  loadSelfSource();
  setFill(S.fill);
  onSourceChanged();
  updateBeNote();
  try { const saved = JSON.parse(localStorage.getItem('usl-bench') || 'null'); if (saved) Object.assign(benchResults, saved); } catch (e) {}
  renderBenchTable();
  $('gpuNotes').innerHTML = [
    '<b>Seeded static, bit-ops, data-driven, copper, obsidian, Cherenkov:</b> stateless per-pixel math. Ideal for a fragment shader; the CPU version pays for a JS function call per pixel.',
    '<b>ASCII:</b> word-wrapping the text to each row of the shape runs on the CPU, but only when the mask or data changes. Drawing the glyphs is GPU-friendly.',
    "<b>Game of Life:</b> each cell reads its 8 neighbors, so it needs state. On WebGL it runs on the GPU with ping-pong textures; on Canvas2D it runs on the CPU.",
    '<b>Falling sand:</b> grains move one at a time and block each other, so the simulation runs on the CPU in every backend; WebGL only colors the result.',
    '<b>Biggest lever:</b> pixel count. Low-res rendering with nearest-neighbor upscaling cuts work by about scale², and suits a chunky pixel-art skin.',
  ].join('');
  window.addEventListener('error', (e) => { showErr('Page error: ' + e.message); });
  window.USL = {
    S, benchResults, PRESETS, setFill, setBackend, renderOnce, runBenchmark,
    get RW() { return RW; }, get inside() { return insideCount; }, get glInfo() { return glInfo; }, get gl2() { return gl2; },
    errors: () => ({ js: jsFillError, gl: glErr }),
    maskStats: () => { let a = 0, b = 0; for (let i = 0; i < mask.length; i++) { if (mask[i]) a++; if (mask[i] === 2) b++; } return { inside: a, eyes: b }; },
    sample: () => {
      const c = document.createElement('canvas'); c.width = view.width; c.height = view.height;
      const g = c.getContext('2d'); g.drawImage(view, 0, 0);
      const d = g.getImageData(0, 0, c.width, c.height).data;
      let nz = 0; const cols = new Set();
      for (let i = 0; i < d.length; i += 4) { if (d[i] + d[i + 1] + d[i + 2] > 40) nz++; cols.add((d[i] >> 3) * 1024 + (d[i + 1] >> 3) * 32 + (d[i + 2] >> 3)); }
      return { nz, colors: cols.size, total: d.length / 4 };
    },
    benchText,
  };
  requestAnimationFrame(frame);
  setInterval(updateSizeOut, 500);
}
boot();
})();
