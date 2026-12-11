import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WEB_ROOT = path.resolve(__dirname, "..");
const PUBLIC_DIR = path.join(WEB_ROOT, "public");
const ICONS_DIR = path.join(PUBLIC_DIR, "icons");

const COLORS = {
  obsidian: [0x18, 0x15, 0x13], // #181513
  obsidianDeep: [0x21, 0x1c, 0x19], // #211c19 subtle radial center warmth
  gold: [0xd4, 0xaf, 0x64], // #d4af64 champagne gold hairline
  crimson: [0xb8, 0x1d, 0x5b], // #b81d5b editorial crimson
  crimsonHi: [0xd0, 0x26, 0x6b], // subtle top highlight on medallion
  ivory: [0xfb, 0xf9, 0xf5], // #fbf9f5 collector star
};

// CRC32 table for PNG chunks
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n += 1) {
  let c = n;
  for (let k = 0; k < 8; k += 1) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, "ascii");
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePngRgba(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter type None
    rgba.copy(raw, rowStart + 1, y * stride, (y + 1) * stride);
  }

  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    makeChunk("IHDR", ihdr),
    makeChunk("IDAT", compressed),
    makeChunk("IEND", Buffer.alloc(0)),
  ]);
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function sdRoundedBox(px, py, bx, by, r) {
  const qx = Math.abs(px) - bx + r;
  const qy = Math.abs(py) - by + r;
  const outX = Math.max(qx, 0);
  const outY = Math.max(qy, 0);
  return Math.hypot(outX, outY) + Math.min(Math.max(qx, qy), 0) - r;
}

function sdRoundedDiamond(px, py, radius, cornerR) {
  const invSqrt2 = Math.SQRT1_2;
  const rx = (px + py) * invSqrt2;
  const ry = (-px + py) * invSqrt2;
  return sdRoundedBox(rx, ry, radius, radius, cornerR);
}

function sdFourPointStar(px, py, radius, waistRatio = 1.0) {
  const ax = Math.abs(px);
  const ay = Math.abs(py);
  const box = Math.max(ax - radius, ay - radius);
  const holeR = radius * waistRatio;
  const hole = holeR - Math.hypot(ax - radius, ay - radius);
  return Math.max(box, hole);
}

function blendOver(dst, srcRgb, srcAlpha) {
  const a = clamp01(srcAlpha);
  const inv = 1 - a;
  dst[0] = dst[0] * inv + srcRgb[0] * a;
  dst[1] = dst[1] * inv + srcRgb[1] * a;
  dst[2] = dst[2] * inv + srcRgb[2] * a;
  dst[3] = dst[3] + a * (1 - dst[3]);
}

function renderIconRgba(size, { fullBleed, emblemScale }) {
  const rgba = Buffer.alloc(size * size * 4);
  const aa = 2.2 / size;

  // 2x2 subpixel supersampling per pixel for crisp edges at every icon size
  const offsets = [-0.25, 0.25];

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let accR = 0;
      let accG = 0;
      let accB = 0;
      let accA = 0;

      for (const oy of offsets) {
        for (const ox of offsets) {
          const nx = ((x + 0.5 + ox) / size) * 2 - 1;
          const ny = ((y + 0.5 + oy) / size) * 2 - 1;

          const px = [0, 0, 0, 0];

          // Subtle radial warmth across the obsidian surface
          const rad = Math.min(1, Math.hypot(nx, ny * 0.95));
          const warmMix = 1 - smoothstep(0.0, 1.0, rad);
          const bgColor = [
            COLORS.obsidian[0] + (COLORS.obsidianDeep[0] - COLORS.obsidian[0]) * warmMix,
            COLORS.obsidian[1] + (COLORS.obsidianDeep[1] - COLORS.obsidian[1]) * warmMix,
            COLORS.obsidian[2] + (COLORS.obsidianDeep[2] - COLORS.obsidian[2]) * warmMix,
          ];

          if (fullBleed) {
            px[0] = bgColor[0];
            px[1] = bgColor[1];
            px[2] = bgColor[2];
            px[3] = 1;
          } else {
            const dCard = sdRoundedBox(nx, ny, 0.95, 0.95, 0.36);
            const cardCov = 1 - smoothstep(-aa, aa, dCard);
            blendOver(px, bgColor, cardCov);
          }

          // Scaled emblem coordinates (keeps maskable icons inside safe circle)
          const ex = nx / emblemScale;
          const ey = ny / emblemScale;
          const eAa = aa / emblemScale;

          // Inner champagne gold hairline frame
          const dFrame = sdRoundedBox(ex, ey, 0.84, 0.84, 0.24);
          const frameHalfW = 0.017;
          const frameCov = 1 - smoothstep(frameHalfW - eAa, frameHalfW + eAa, Math.abs(dFrame));
          blendOver(px, COLORS.gold, frameCov * 0.72);

          // Editorial crimson diamond medallion
          const dDiamond = sdRoundedDiamond(ex, ey, 0.47, 0.09);
          const diamondCov = 1 - smoothstep(-eAa, eAa, dDiamond);
          const hiMix = clamp01(0.5 - ey * 0.7);
          const medallionColor = [
            COLORS.crimson[0] + (COLORS.crimsonHi[0] - COLORS.crimson[0]) * hiMix,
            COLORS.crimson[1] + (COLORS.crimsonHi[1] - COLORS.crimson[1]) * hiMix,
            COLORS.crimson[2] + (COLORS.crimsonHi[2] - COLORS.crimson[2]) * hiMix,
          ];
          blendOver(px, medallionColor, diamondCov);

          // Crisp gold hairline ring around diamond medallion
          const ringHalfW = 0.014;
          const ringCov = 1 - smoothstep(ringHalfW - eAa, ringHalfW + eAa, Math.abs(dDiamond));
          blendOver(px, COLORS.gold, ringCov * 0.85);

          // 4-point editorial collector star (✦)
          const dStar = sdFourPointStar(ex, ey, 0.44, 0.996);
          const starCov = 1 - smoothstep(-eAa, eAa, dStar);
          blendOver(px, COLORS.ivory, starCov);

          accR += px[0];
          accG += px[1];
          accB += px[2];
          accA += px[3];
        }
      }

      const idx = (y * size + x) * 4;
      const avgA = accA * 0.25;
      rgba[idx] = Math.min(255, Math.round(accR * 0.25));
      rgba[idx + 1] = Math.min(255, Math.round(accG * 0.25));
      rgba[idx + 2] = Math.min(255, Math.round(accB * 0.25));
      rgba[idx + 3] = fullBleed ? 255 : Math.min(255, Math.round(avgA * 255));
    }
  }

  return rgba;
}

function buildIconSvg() {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" fill="none">
  <defs>
    <radialGradient id="obsidianBg" cx="50%" cy="42%" r="65%">
      <stop offset="0%" stop-color="#211c19" />
      <stop offset="100%" stop-color="#181513" />
    </radialGradient>
    <linearGradient id="crimsonGrad" x1="256" y1="100" x2="256" y2="412" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#d0266b" />
      <stop offset="100%" stop-color="#b81d5b" />
    </linearGradient>
  </defs>
  <rect x="13" y="13" width="486" height="486" rx="92" fill="url(#obsidianBg)" />
  <rect x="41" y="41" width="430" height="430" rx="62" stroke="#d4af64" stroke-opacity="0.72" stroke-width="8.5" />
  <g transform="translate(256 256) rotate(45)">
    <rect x="-115" y="-115" width="230" height="230" rx="24" fill="url(#crimsonGrad)" stroke="#d4af64" stroke-opacity="0.85" stroke-width="7" />
  </g>
  <path
    d="M256 143 Q256 256 369 256 Q256 256 256 369 Q256 256 143 256 Q256 256 256 143 Z"
    fill="#fbf9f5"
  />
</svg>
`;
}

function main() {
  fs.mkdirSync(ICONS_DIR, { recursive: true });

  const svgPath = path.join(PUBLIC_DIR, "icon.svg");
  fs.writeFileSync(svgPath, buildIconSvg(), "utf8");
  console.log(`Generated ${path.relative(WEB_ROOT, svgPath)}`);

  const targets = [
    { file: "favicon-32.png", size: 32, fullBleed: false, emblemScale: 1.0 },
    { file: "apple-touch-icon.png", size: 180, fullBleed: true, emblemScale: 0.92 },
    { file: "icon-192.png", size: 192, fullBleed: false, emblemScale: 1.0 },
    { file: "icon-512.png", size: 512, fullBleed: false, emblemScale: 1.0 },
    { file: "icon-maskable-192.png", size: 192, fullBleed: true, emblemScale: 0.62 },
    { file: "icon-maskable-512.png", size: 512, fullBleed: true, emblemScale: 0.62 },
  ];

  for (const t of targets) {
    const rgba = renderIconRgba(t.size, t);
    const png = encodePngRgba(t.size, t.size, rgba);
    const outPath = path.join(ICONS_DIR, t.file);
    fs.writeFileSync(outPath, png);
    console.log(`Generated ${path.relative(WEB_ROOT, outPath)} (${t.size}x${t.size}, ${png.length} bytes)`);
  }
}

main();
