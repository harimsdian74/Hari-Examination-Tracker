import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const WIDTH = 1024;
const HEIGHT = 512;
const OUT_DIR = path.resolve(import.meta.dirname, '..', 'public', 'textures');

fs.mkdirSync(OUT_DIR, { recursive: true });

// ---- CRC32 + minimal PNG encoder (zero external dependencies) ----
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function writePng(filename, width, height, channels, pixels) {
  const colorType = channels === 4 ? 6 : 2; // RGBA or RGB
  const stride = width * channels;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter: None
    const srcStart = y * stride;
    raw.set(pixels.subarray(srcStart, srcStart + stride), rowStart + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = colorType;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const compressed = zlib.deflateSync(raw, { level: 9 });
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const png = Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
  const outPath = path.join(OUT_DIR, filename);
  fs.writeFileSync(outPath, png);
  console.log(`Generated ${outPath} (${(png.length / 1024).toFixed(1)} KB)`);
}

// ---- Seamless 3D periodic value noise + fBM on unit sphere ----
function hash3(x, y, z) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(z | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967296;
}

function fade(t) {
  return t * t * (3 - 2 * t);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function noise3(x, y, z) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  const xf = fade(x - xi);
  const yf = fade(y - yi);
  const zf = fade(z - zi);

  const n000 = hash3(xi, yi, zi);
  const n100 = hash3(xi + 1, yi, zi);
  const n010 = hash3(xi, yi + 1, zi);
  const n110 = hash3(xi + 1, yi + 1, zi);
  const n001 = hash3(xi, yi, zi + 1);
  const n101 = hash3(xi + 1, yi, zi + 1);
  const n011 = hash3(xi, yi + 1, zi + 1);
  const n111 = hash3(xi + 1, yi + 1, zi + 1);

  return lerp(
    lerp(lerp(n000, n100, xf), lerp(n010, n110, xf), yf),
    lerp(lerp(n001, n101, xf), lerp(n011, n111, xf), yf),
    zf
  );
}

function fbm3(x, y, z, octaves = 5) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise3(x * freq, y * freq, z * freq);
    norm += amp;
    amp *= 0.5;
    freq *= 2.04;
  }
  return sum / norm;
}

function clamp(v, lo = 0, hi = 1) {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(e0, e1, x) {
  const t = clamp((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

// ---- Simplified recognizable world continent polygons (lon deg, lat deg) ----
const CONTINENTS = [
  // North America
  [
    [-168, 65], [-160, 70], [-138, 70], [-115, 70], [-95, 68], [-82, 62],
    [-64, 58], [-55, 50], [-66, 44], [-75, 36], [-81, 25], [-84, 30],
    [-97, 26], [-96, 19], [-87, 21], [-83, 10], [-78, 8], [-85, 11],
    [-95, 16], [-105, 20], [-114, 31], [-122, 37], [-125, 49], [-138, 58],
    [-152, 60], [-165, 58],
  ],
  // Greenland
  [
    [-55, 60], [-42, 60], [-20, 70], [-18, 81], [-38, 83], [-58, 78], [-62, 68],
  ],
  // South America
  [
    [-79, 9], [-72, 12], [-61, 10], [-50, 1], [-35, -6], [-39, -18],
    [-48, -28], [-58, -38], [-66, -54], [-74, -52], [-73, -38], [-71, -18],
    [-81, -5], [-79, 3],
  ],
  // Europe
  [
    [-9, 37], [-9, 43], [-2, 43], [3, 47], [-4, 48], [6, 54], [10, 56],
    [16, 68], [28, 71], [40, 67], [46, 58], [50, 50], [42, 44], [28, 41],
    [22, 38], [15, 38], [12, 44], [5, 43], [-2, 36],
  ],
  // UK
  [
    [-6, 50], [1, 51], [2, 54], [-3, 58], [-6, 56],
  ],
  // Africa
  [
    [-17, 15], [-16, 21], [-6, 35], [10, 37], [18, 32], [32, 31], [40, 16],
    [51, 11], [41, -3], [40, -15], [33, -27], [25, -34], [18, -34],
    [13, -18], [9, 4], [-5, 5], [-15, 10],
  ],
  // Madagascar
  [
    [44, -25], [48, -24], [50, -13], [47, -14], [44, -20],
  ],
  // Asia + India + Middle East
  [
    [27, 40], [36, 37], [46, 42], [52, 50], [58, 66], [85, 73], [115, 74],
    [142, 71], [172, 66], [160, 56], [142, 54], [135, 44], [128, 38],
    [122, 31], [118, 22], [108, 18], [104, 10], [101, 2], [97, 16],
    [90, 22], [85, 19], [80, 10], [77, 8], [73, 19], [68, 24],
    [60, 25], [50, 29], [48, 22], [58, 22], [52, 13], [43, 13],
    [35, 29], [34, 36], [26, 37],
  ],
  // Japan
  [
    [130, 31], [136, 34], [141, 38], [144, 44], [141, 45], [138, 39], [131, 34],
  ],
  // Indonesia / Borneo / Sumatra
  [
    [96, 5], [103, 0], [106, -6], [100, -1],
  ],
  [
    [109, 1], [116, 6], [118, -1], [113, -3],
  ],
  [
    [132, -3], [144, -5], [148, -10], [138, -8],
  ],
  // Australia
  [
    [114, -22], [123, -17], [135, -12], [143, -11], [153, -27], [150, -37],
    [140, -38], [128, -33], [115, -34], [113, -27],
  ],
  // New Zealand
  [
    [167, -46], [174, -41], [178, -37], [173, -35], [170, -42],
  ],
  // Antarctica
  [
    [-180, -72], [-140, -73], [-100, -72], [-60, -64], [-40, -71], [0, -70],
    [40, -69], [80, -67], [120, -68], [160, -71], [180, -72], [180, -90], [-180, -90],
  ],
];

// City light hubs (lon, lat, radius deg, weight)
const CITY_HUBS = [
  [-74, 40.7, 10, 1.0],   // US East
  [-87.6, 41.8, 9, 0.85], // US Midwest
  [-118.2, 34, 8, 0.9],   // California
  [-99, 19.4, 7, 0.75],   // Mexico
  [-46.6, -23.5, 8, 0.8], // Brazil
  [-58.4, -34.6, 7, 0.7], // Argentina
  [2.3, 48.8, 12, 1.0],   // Western Europe
  [12.5, 45.5, 9, 0.9],   // Italy / Central EU
  [37.6, 55.7, 10, 0.8],  // Moscow
  [31.2, 30.0, 6, 0.95],  // Cairo / Nile
  [3.4, 6.5, 6, 0.6],     // Lagos
  [28.0, -26.2, 6, 0.65], // South Africa
  [55.3, 25.2, 6, 0.8],   // Gulf
  [77.2, 28.6, 10, 1.0],  // North India
  [72.8, 19.0, 8, 0.95],  // West India
  [80.2, 13.0, 7, 0.95],  // South India / Tamil Nadu
  [88.3, 22.5, 7, 0.85],  // East India
  [100.5, 13.7, 7, 0.75], // SE Asia
  [106.8, -6.2, 6, 0.75], // Java
  [114.2, 22.3, 10, 1.0], // Pearl River / South China
  [121.5, 31.2, 10, 1.0], // Shanghai / East China
  [116.4, 39.9, 9, 0.95], // Beijing
  [127.0, 37.5, 6, 0.95], // Korea
  [139.7, 35.7, 7, 1.0],  // Tokyo
  [151.2, -33.9, 5, 0.75],// Sydney
];

function pointInPoly(lon, lat, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], yi = poly[i][1];
    const xj = poly[j][0], yj = poly[j][1];
    const intersect = (yi > lat) !== (yj > lat) &&
      lon < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
  t = clamp(t, 0, 1);
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function signedContinentField(lon, lat) {
  let minEdge = 999;
  let inside = false;
  for (let p = 0; p < CONTINENTS.length; p++) {
    const poly = CONTINENTS[p];
    if (pointInPoly(lon, lat, poly)) inside = true;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const d = distToSegment(lon, lat, poly[j][0], poly[j][1], poly[i][0], poly[i][1]);
      if (d < minEdge) minEdge = d;
    }
  }
  return inside ? minEdge : -minEdge;
}

// Allocate pixel buffers
const dayPixels = new Uint8Array(WIDTH * HEIGHT * 3);
const specPixels = new Uint8Array(WIDTH * HEIGHT * 3);
const nightPixels = new Uint8Array(WIDTH * HEIGHT * 3);
const cloudPixels = new Uint8Array(WIDTH * HEIGHT * 4);
const heightField = new Float32Array(WIDTH * HEIGHT);

console.log('Computing procedural Earth heightfield, biomes, night lights, and clouds...');

for (let y = 0; y < HEIGHT; y++) {
  const v = (y + 0.5) / HEIGHT;
  const lat = 90 - v * 180; // +90 (north) to -90 (south)
  const latRad = (lat * Math.PI) / 180;
  const cosLat = Math.cos(latRad);
  const sinLat = Math.sin(latRad);
  const absLat = Math.abs(lat);

  for (let x = 0; x < WIDTH; x++) {
    const u = (x + 0.5) / WIDTH;
    const lon = u * 360 - 180; // -180 to +180
    const lonRad = (lon * Math.PI) / 180;

    // 3D point on unit sphere for seamless sampling
    const sx = cosLat * Math.cos(lonRad);
    const sy = sinLat;
    const sz = cosLat * Math.sin(lonRad);

    const idx = y * WIDTH + x;
    const p3 = idx * 3;
    const p4 = idx * 4;

    const polySigned = signedContinentField(lon, lat);
    const warp = (fbm3(sx * 4.5 + 3.1, sy * 4.5 - 1.7, sz * 4.5 + 2.3, 4) - 0.5) * 14.0;
    const detailWarp = (fbm3(sx * 16.0 - 5.2, sy * 16.0 + 4.1, sz * 16.0 + 1.1, 3) - 0.5) * 5.0;
    const coastField = polySigned + warp + detailWarp;

    const ridge = fbm3(sx * 9.5 + 8.0, sy * 9.5 + 1.2, sz * 9.5 - 4.4, 5);
    const micro = fbm3(sx * 28.0 + 2.1, sy * 28.0 - 1.5, sz * 28.0 + 0.7, 3);
    const bathy = fbm3(sx * 6.0 - 3.0, sy * 6.0 + 2.0, sz * 6.0 + 4.0, 4);

    const isLand = coastField > 0;
    const landHeight = isLand ? clamp(coastField * 0.032 + ridge * 0.65 + micro * 0.16 - 0.08, 0, 1) : 0;
    const seaDepth = !isLand ? clamp(-coastField * 0.055 + (bathy - 0.5) * 0.25, 0, 1) : 0;

    heightField[idx] = isLand ? 0.5 + landHeight * 0.5 : 0.5 - seaDepth * 0.2;

    let r = 0, g = 0, b = 0;
    let spec = 0;

    if (!isLand) {
      // Oceans: deep sapphire trench -> rich cobalt -> bright turquoise continental shelf
      const shelf = 1 - smoothstep(0.0, 0.52, seaDepth);
      r = lerp(8, 22, shelf) + (bathy - 0.5) * 10 + (micro - 0.5) * 4;
      g = lerp(26, 118, shelf) + (bathy - 0.5) * 18 + (micro - 0.5) * 6;
      b = lerp(78, 178, shelf) + (bathy - 0.5) * 20 + (micro - 0.5) * 8;

      // Subtle polar sea ice cap
      const seaIce = smoothstep(74, 83, absLat + (ridge - 0.5) * 10);
      r = lerp(r, 214, seaIce);
      g = lerp(g, 228, seaIce);
      b = lerp(b, 242, seaIce);

      spec = lerp(240, 30, seaIce);
    } else {
      // Biomes driven by latitude, moisture noise, and elevation
      const moisture = fbm3(sx * 5.2 - 9.0, sy * 5.2 + 3.0, sz * 5.2 + 6.0, 4);
      const subtropicalDesert =
        smoothstep(12, 24, absLat) * (1 - smoothstep(32, 46, absLat)) * smoothstep(0.68, 0.34, moisture);
      // Smooth Sahara & Arabian desert influence (no sharp line)
      const saharaLat = smoothstep(11, 20, lat) * (1 - smoothstep(28, 36, lat));
      const saharaLon = smoothstep(-20, -6, lon) * (1 - smoothstep(48, 66, lon));
      const saharaBoost = saharaLat * saharaLon * 0.9;
      const desert = clamp(Math.max(subtropicalDesert, saharaBoost * (0.65 + 0.35 * (1 - moisture))), 0, 1);

      const forest = smoothstep(0.28, 0.72, moisture) * (1 - desert * 0.85);
      const mountain = smoothstep(0.48, 0.82, landHeight);
      const snow = Math.max(
        smoothstep(62, 74, absLat + (ridge - 0.5) * 14),
        smoothstep(0.75, 0.9, landHeight)
      );

      // Base warm savanna / grassland
      r = lerp(108, 40, forest) + (micro - 0.5) * 20;
      g = lerp(128, 102, forest) + (micro - 0.5) * 22;
      b = lerp(62, 46, forest) + (micro - 0.5) * 14;

      // Tropical lush emerald near equator
      const tropic = (1 - smoothstep(0, 22, absLat)) * forest;
      r = lerp(r, 22, tropic * 0.65);
      g = lerp(g, 88, tropic * 0.65);
      b = lerp(b, 42, tropic * 0.65);

      // Desert ochre / sand with subtle dune mottling
      r = lerp(r, 202 + (micro - 0.5) * 28, desert);
      g = lerp(g, 170 + (micro - 0.5) * 22, desert);
      b = lerp(b, 118 + (micro - 0.5) * 18, desert);

      // Mountain granite ridges
      r = lerp(r, 118 + (micro - 0.5) * 24, mountain * 0.82);
      g = lerp(g, 112 + (micro - 0.5) * 22, mountain * 0.82);
      b = lerp(b, 106 + (micro - 0.5) * 22, mountain * 0.82);

      // Polar / alpine snow
      r = lerp(r, 232, snow);
      g = lerp(g, 240, snow);
      b = lerp(b, 248, snow);

      // Coastline subtle sandy rim
      const coastRim = 1 - smoothstep(0, 1.5, coastField);
      r = lerp(r, 170, coastRim * 0.35 * (1 - snow));
      g = lerp(g, 160, coastRim * 0.35 * (1 - snow));
      b = lerp(b, 120, coastRim * 0.35 * (1 - snow));

      spec = 10 + snow * 22;
    }

    dayPixels[p3] = clamp(r, 0, 255);
    dayPixels[p3 + 1] = clamp(g, 0, 255);
    dayPixels[p3 + 2] = clamp(b, 0, 255);

    specPixels[p3] = spec;
    specPixels[p3 + 1] = spec;
    specPixels[p3 + 2] = spec;

    // Night lights (land only, bright golden amber webs near hubs & coasts)
    let city = 0;
    if (isLand && absLat < 66) {
      for (let h = 0; h < CITY_HUBS.length; h++) {
        const [hlon, hlat, hrad, hw] = CITY_HUBS[h];
        let dlon = Math.abs(lon - hlon);
        if (dlon > 180) dlon = 360 - dlon;
        const dlat = lat - hlat;
        const d = Math.hypot(dlon * Math.max(0.25, cosLat), dlat);
        if (d < hrad * 1.9) {
          city += hw * Math.exp(-(d * d) / (hrad * hrad * 0.42));
        }
      }
      // Coastal settlement glow
      const nearCoast = 1 - smoothstep(0.0, 5.5, coastField);
      city += nearCoast * 0.28;

      // High-frequency sparkle so lights read like glowing metros & corridors
      const sparkle = fbm3(sx * 36.0 + 4.0, sy * 36.0 - 2.0, sz * 36.0 + 1.0, 3);
      const pinpoint = Math.pow(hash3(x * 7 + 13, y * 11 + 5, 31), 3.2);
      city = city * (smoothstep(0.32, 0.72, sparkle) * 1.45 + pinpoint * 1.85);
      // Warm core bloom boost
      city = Math.pow(clamp(city, 0, 1.4), 0.85);
      city = clamp(city, 0, 1);
    }

    nightPixels[p3] = clamp(city * 255 * 1.25, 0, 255);
    nightPixels[p3 + 1] = clamp(city * 204 * 1.05, 0, 255);
    nightPixels[p3 + 2] = clamp(city * 108 * 0.9, 0, 255);

    // Swirling clouds (RGBA — airy wisps + mid-latitude cyclone bands)
    const warpX = fbm3(sx * 2.4 + 1.4, sy * 3.0, sz * 2.4 - 2.1, 3) - 0.5;
    const warpZ = fbm3(sx * 2.4 - 3.1, sy * 2.8 + 1.2, sz * 2.4 + 0.9, 3) - 0.5;
    const band = Math.sin(latRad * 5.0 + warpX * 4.5) * 0.08 + Math.cos(latRad * 2.2) * 0.04;
    const cNoise = fbm3(
      sx * 5.2 + warpX * 2.2,
      sy * 6.0 + band * 1.8,
      sz * 5.2 + warpZ * 2.2,
      5
    );
    const cAlpha = smoothstep(0.49, 0.78, cNoise + band * 0.7);
    cloudPixels[p4] = 244;
    cloudPixels[p4 + 1] = 248;
    cloudPixels[p4 + 2] = 255;
    cloudPixels[p4 + 3] = clamp(cAlpha * 180, 0, 255);
  }
}

// Compute seamless tangent-space normal map via Sobel gradients
const normalPixels = new Uint8Array(WIDTH * HEIGHT * 3);
const strength = 9.0;
for (let y = 0; y < HEIGHT; y++) {
  const ym = Math.max(0, y - 1);
  const yp = Math.min(HEIGHT - 1, y + 1);
  for (let x = 0; x < WIDTH; x++) {
    const xm = (x - 1 + WIDTH) % WIDTH;
    const xp = (x + 1) % WIDTH;

    const tl = heightField[ym * WIDTH + xm];
    const t = heightField[ym * WIDTH + x];
    const tr = heightField[ym * WIDTH + xp];
    const l = heightField[y * WIDTH + xm];
    const r = heightField[y * WIDTH + xp];
    const bl = heightField[yp * WIDTH + xm];
    const b = heightField[yp * WIDTH + x];
    const br = heightField[yp * WIDTH + xp];

    const dx = (tr + 2 * r + br) - (tl + 2 * l + bl);
    const dy = (bl + 2 * b + br) - (tl + 2 * t + tr);
    let nx = -dx * strength;
    let ny = dy * strength;
    let nz = 1.0;
    const inv = 1 / Math.hypot(nx, ny, nz);
    nx *= inv;
    ny *= inv;
    nz *= inv;

    const p3 = (y * WIDTH + x) * 3;
    normalPixels[p3] = clamp((nx * 0.5 + 0.5) * 255, 0, 255);
    normalPixels[p3 + 1] = clamp((ny * 0.5 + 0.5) * 255, 0, 255);
    normalPixels[p3 + 2] = clamp((nz * 0.5 + 0.5) * 255, 0, 255);
  }
}

writePng('earth_day.png', WIDTH, HEIGHT, 3, dayPixels);
writePng('earth_normal.png', WIDTH, HEIGHT, 3, normalPixels);
writePng('earth_specular.png', WIDTH, HEIGHT, 3, specPixels);
writePng('earth_night.png', WIDTH, HEIGHT, 3, nightPixels);
writePng('earth_clouds.png', WIDTH, HEIGHT, 4, cloudPixels);
console.log('Done generating all 5 Earth textures.');
