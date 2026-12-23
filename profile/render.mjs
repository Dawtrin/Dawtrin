import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import * as simpleIcons from 'simple-icons';
import subsetFont from 'subset-font';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const configPath = path.join(__dirname, 'config.json');
const dataPath = path.join(__dirname, 'data', 'github.json');
const cardsDir = path.join(__dirname, 'cards');
const fontsDir = path.join(__dirname, 'fonts');

const config = JSON.parse(await fs.readFile(configPath, 'utf8'));

// ---------- Helper: XML escape ----------
const esc = (s) => String(s)
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

// ---------- Helper: Short deterministic hash for git log ----------
const shortHash = (text) => crypto.createHash('sha1').update(text).digest('hex').slice(0, 7);

// ---------- Helper: Deterministic PRNG ----------
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- Helper: Wrap text into lines ----------
function wrapText(text, maxChars, maxLines = 2) {
  const words = String(text).split(/\s+/);
  const lines = [];
  let cur = '';
  for (const w of words) {
    if (!cur) {
      cur = w;
    } else if (cur.length + 1 + w.length <= maxChars) {
      cur += ' ' + w;
    } else {
      lines.push(cur);
      cur = w;
      if (lines.length === maxLines - 1) break;
    }
  }
  const usedWords = lines.join(' ').split(/\s+/).filter(Boolean).length;
  const remaining = words.slice(usedWords).join(' ');
  if (remaining) {
    lines.push(remaining.length > maxChars ? remaining.slice(0, maxChars - 1).trimEnd() + '…' : remaining);
  }
  return lines.slice(0, maxLines);
}

// ---------- Helper: Load fonts ----------
let regularFontBuf = null;
let boldFontBuf = null;
try {
  regularFontBuf = await fs.readFile(path.join(fontsDir, 'JetBrainsMono-Regular.ttf'));
} catch {}
try {
  boldFontBuf = await fs.readFile(path.join(fontsDir, 'JetBrainsMono-Bold.ttf'));
} catch {}

async function buildFontCss(textSample) {
  if (!regularFontBuf) return '';
  const uniq = [...new Set((textSample + ' ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789.,:;!?-_/@#$%&*()+[]{}<>→=…\'\"').split(''))].join('');
  try {
    const regSub = await subsetFont(regularFontBuf, uniq, { targetFormat: 'woff2' });
    let css = `@font-face{font-family:'JBMono';font-weight:400;font-style:normal;src:url(data:font/woff2;base64,${regSub.toString('base64')}) format('woff2');}`;
    if (boldFontBuf) {
      const boldSub = await subsetFont(boldFontBuf, uniq, { targetFormat: 'woff2' });
      css += `@font-face{font-family:'JBMono';font-weight:700;font-style:normal;src:url(data:font/woff2;base64,${boldSub.toString('base64')}) format('woff2');}`;
    }
    return css;
  } catch (err) {
    console.warn('Font subsetting warning:', err.message);
    return '';
  }
}

// ---------- Helper: Find simple-icons or custom line icon ----------
const CUSTOM_ICONS = {
  antigravity: {
    path: 'M12 2L3.5 19.5h3.2L12 8.2l5.3 11.3h3.2L12 2zm0 9.5l-2.6 5.5h5.2L12 11.5z',
    stroke: false
  },
  vscode: {
    path: 'M17.5 2.5l-9.8 8.9-4.1-3.1-1.6 1.2 3.8 3-3.8 3 1.6 1.2 4.1-3.1 9.8 8.9 4.5-2.1V4.6l-4.5-2.1zm0 4.3v10.4L11.4 12l6.1-5.2z',
    stroke: false
  },
  openai: {
    path: 'M22.28 9.82a5.98 5.98 0 0 0-.52-4.91 6.05 6.05 0 0 0-6.51-2.9A6.07 6.07 0 0 0 10.68 0a6.05 6.05 0 0 0-5.77 4.18 6 6 0 0 0-4 2.9 6.06 6.06 0 0 0 .74 7.1 5.98 5.98 0 0 0 .51 4.91 6.05 6.05 0 0 0 6.51 2.9A5.99 5.99 0 0 0 13.26 24a6.06 6.06 0 0 0 5.77-4.21 6 6 0 0 0 4-2.9 6.06 6.06 0 0 0-.75-7.07zM13.26 22.43a4.48 4.48 0 0 1-2.88-1.04l.14-.08 4.78-2.76a.8.8 0 0 0 .39-.68v-6.74l2.02 1.17a.07.07 0 0 1 .04.05v5.58a4.5 4.5 0 0 1-4.49 4.5zM3.6 18.3a4.47 4.47 0 0 1-.53-3.01l.14.08 4.78 2.76a.77.77 0 0 0 .78 0l5.84-3.37v2.33a.08.08 0 0 1-.03.06L9.74 19.95a4.5 4.5 0 0 1-6.14-1.65zM2.34 7.9a4.49 4.49 0 0 1 2.37-1.97V11.6a.77.77 0 0 0 .39.68l5.81 3.35-2.02 1.17a.08.08 0 0 1-.07 0l-4.83-2.79A4.5 4.5 0 0 1 2.34 7.9zm16.6 3.86L13.1 8.36l2.02-1.16a.08.08 0 0 1 .07 0l4.83 2.79a4.49 4.49 0 0 1-.68 8.1v-5.68a.79.79 0 0 0-.4-.65zm2.01-3.02l-.14-.09-4.77-2.78a.78.78 0 0 0-.79 0L9.41 9.23V6.9a.07.07 0 0 1 .03-.06l4.83-2.79a4.5 4.5 0 0 1 6.68 4.66zM8.31 12.86l-2.02-1.16a.08.08 0 0 1-.04-.06V6.07a4.5 4.5 0 0 1 7.38-3.45l-.14.08-4.78 2.76a.8.8 0 0 0-.39.68l-.01 6.72zm1.1-2.36L12 9l2.6 1.5v3L12 15l-2.6-1.5v-3z',
    stroke: false
  }
};

function getIconSvgPath(slugOrCustom) {
  if (!slugOrCustom) return '';
  if (slugOrCustom.startsWith('custom:')) {
    const key = slugOrCustom.slice(7);
    return CUSTOM_ICONS[key]?.path || CUSTOM_ICONS.antigravity.path;
  }
  const normalized = 'si' + slugOrCustom.charAt(0).toUpperCase() + slugOrCustom.slice(1).toLowerCase();
  const icon = simpleIcons[normalized]
    || Object.values(simpleIcons).find((i) => i && i.slug === slugOrCustom.toLowerCase());
  if (icon && icon.path) return icon.path;
  if (CUSTOM_ICONS[slugOrCustom.toLowerCase()]) return CUSTOM_ICONS[slugOrCustom.toLowerCase()].path;
  return 'M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z';
}

// ---------- 5x7 Pixel Font ----------
const PIXEL_FONT = {
  A: ['01110','10001','10001','11111','10001','10001','10001'],
  B: ['11110','10001','10001','11110','10001','10001','11110'],
  C: ['01110','10001','10000','10000','10000','10001','01110'],
  D: ['11110','10001','10001','10001','10001','10001','11110'],
  E: ['11111','10000','10000','11110','10000','10000','11111'],
  F: ['11111','10000','10000','11110','10000','10000','10000'],
  G: ['01110','10001','10000','10111','10001','10001','01110'],
  H: ['10001','10001','10001','11111','10001','10001','10001'],
  I: ['11111','00100','00100','00100','00100','00100','11111'],
  J: ['00111','00010','00010','00010','10010','10010','01100'],
  K: ['10001','10010','10100','11000','10100','10010','10001'],
  L: ['10000','10000','10000','10000','10000','10000','11111'],
  M: ['10001','11011','10101','10101','10001','10001','10001'],
  N: ['10001','11001','10101','10011','10001','10001','10001'],
  O: ['01110','10001','10001','10001','10001','10001','01110'],
  P: ['11110','10001','10001','11110','10000','10000','10000'],
  Q: ['01110','10001','10001','10001','10101','10010','01101'],
  R: ['11110','10001','10001','11110','10100','10010','10001'],
  S: ['01111','10000','10000','01110','00001','00001','11110'],
  T: ['11111','00100','00100','00100','00100','00100','00100'],
  U: ['10001','10001','10001','10001','10001','10001','01110'],
  V: ['10001','10001','10001','10001','10001','01010','00100'],
  W: ['10001','10001','10001','10101','10101','11011','10001'],
  X: ['10001','10001','01010','00100','01010','10001','10001'],
  Y: ['10001','10001','01010','00100','00100','00100','00100'],
  Z: ['11111','00001','00010','00100','01000','10000','11111'],
  '0': ['01110','10011','10101','10101','11001','10001','01110'],
  '1': ['00100','01100','00100','00100','00100','00100','01110'],
  '2': ['01110','10001','00001','00110','01000','10000','11111'],
  '3': ['11110','00001','00001','01110','00001','00001','11110'],
  '4': ['00010','00110','01010','10010','11111','00010','00010'],
  '5': ['11111','10000','11110','00001','00001','10001','01110'],
  '6': ['01110','10000','11110','10001','10001','10001','01110'],
  '7': ['11111','00001','00010','00100','01000','01000','01000'],
  '8': ['01110','10001','10001','01110','10001','10001','01110'],
  '9': ['01110','10001','10001','01111','00001','00010','01100'],
  ' ': ['000','000','000','000','000','000','000']
};

// ---------- Load GitHub data or generate labeled sample data ----------
let ghData = null;
let isSample = false;
try {
  const raw = await fs.readFile(dataPath, 'utf8');
  ghData = JSON.parse(raw);
} catch {
  isSample = true;
}

if (!ghData) {
  const rng = mulberry32(20261224);
  const weeks = [];
  const today = new Date('2026-12-23T00:00:00Z');
  const start = new Date(today);
  start.setUTCDate(start.getUTCDate() - (52 * 7 + today.getUTCDay()));

  let total = 0;
  let cur = new Date(start);
  for (let w = 0; w < 53; w++) {
    const days = [];
    for (let d = 0; d < 7; d++) {
      const dateStr = cur.toISOString().slice(0, 10);
      // Carve a nice 18-day streak around mid-year for demo
      let count = 0;
      if (w >= 32 && w <= 34 && !(w === 34 && d > 3)) {
        count = 2 + Math.floor(rng() * 8);
      } else if (w === 52 && d <= today.getUTCDay()) {
        count = 1 + Math.floor(rng() * 5);
      } else if (w === 52 && d > today.getUTCDay()) {
        count = 0;
      } else {
        const roll = rng();
        if (roll > 0.52) count = 1 + Math.floor(rng() * 3);
        if (roll > 0.80) count = 4 + Math.floor(rng() * 6);
        if (roll > 0.94) count = 10 + Math.floor(rng() * 8);
      }
      total += count;
      const level = count === 0 ? 'NONE' : count <= 2 ? 'FIRST_QUARTILE' : count <= 5 ? 'SECOND_QUARTILE' : count <= 9 ? 'THIRD_QUARTILE' : 'FOURTH_QUARTILE';
      days.push({ date: dateStr, contributionCount: count, contributionLevel: level });
      cur.setUTCDate(cur.getUTCDate() + 1);
    }
    weeks.push({ contributionDays: days });
  }

  ghData = {
    username: config.username,
    name: config.name,
    followers: 1,
    stats: {
      commits: 248,
      prs: 19,
      issues: 14,
      stars: 24,
      repos: 18
    },
    languages: [
      { name: 'Java', size: 38, color: '#E84A5F' },
      { name: 'JavaScript', size: 22, color: '#A855F7' },
      { name: 'Kotlin', size: 16, color: '#7F52FF' },
      { name: 'C', size: 12, color: '#4F8EF7' },
      { name: 'C++', size: 7, color: '#3B5BDB' },
      { name: 'PHP', size: 5, color: '#9D4EDD' }
    ],
    calendar: { totalContributions: total, weeks }
  };
}

// ---------- Compute streaks from calendar ----------
function computeStreaks(calendar) {
  const days = (calendar?.weeks ?? []).flatMap((w) => w.contributionDays ?? []);
  let longest = { len: 0, start: '', end: '' };
  let curLen = 0;
  let curStart = '';
  for (const d of days) {
    if (d.contributionCount > 0) {
      if (curLen === 0) curStart = d.date;
      curLen++;
      if (curLen > longest.len) {
        longest = { len: curLen, start: curStart, end: d.date };
      }
    } else {
      curLen = 0;
    }
  }
  // Current streak counting backward from last non-future day
  let current = { len: 0, start: '', end: '' };
  let i = days.length - 1;
  while (i >= 0 && days[i].contributionCount === 0) i--;
  if (i >= 0) {
    current.end = days[i].date;
    while (i >= 0 && days[i].contributionCount > 0) {
      current.start = days[i].date;
      current.len++;
      i--;
    }
  }
  return { days, longest, current };
}

const streakInfo = computeStreaks(ghData.calendar);

// ---------- Avatar 40x40 grid ----------
async function loadAvatarGrid(gridSize = 40) {
  const avatarPath = path.join(rootDir, config.avatar?.file || 'profile/avatar.jpg');
  try {
    await fs.access(avatarPath);
  } catch {
    console.warn(`Avatar not found at ${avatarPath}; using fallback pattern.`);
    return Array.from({ length: gridSize }, (_, y) =>
      Array.from({ length: gridSize }, (_, x) => {
        const dx = (x - gridSize / 2) / (gridSize / 2);
        const dy = (y - gridSize / 2) / (gridSize / 2);
        const dist = Math.hypot(dx, dy);
        if (dist > 0.85) return -1;
        return Math.min(6, Math.max(0, Math.floor((1 - dist) * 7)));
      })
    );
  }

  let img = sharp(avatarPath);
  const meta = await img.metadata();
  const side = Math.min(meta.width, meta.height);
  const left = Math.max(0, Math.floor((meta.width - side) / 2));
  const top = Math.max(0, Math.floor((meta.height - side) / 2));

  const { data, info } = await img
    .extract({ left, top, width: side, height: side })
    .resize(gridSize, gridSize, { fit: 'cover' })
    .grayscale()
    .normalise()
    .raw()
    .toBuffer({ resolveWithObject: true });

  // Estimate background luminance from border pixels (top row + side edges)
  const borderVals = [];
  for (let x = 0; x < gridSize; x++) borderVals.push(data[x]);
  for (let y = 0; y < Math.floor(gridSize * 0.6); y++) {
    borderVals.push(data[y * gridSize]);
    borderVals.push(data[y * gridSize + (gridSize - 1)]);
  }
  const avgBg = borderVals.reduce((s, v) => s + v, 0) / borderVals.length;

  const grid = [];
  for (let y = 0; y < gridSize; y++) {
    const row = [];
    for (let x = 0; x < gridSize; x++) {
      const lum = data[y * info.width + x];
      // Softly drop flat background near corners/edges while keeping subject intact
      const nx = (x - (gridSize - 1) / 2) / ((gridSize - 1) / 2);
      const ny = (y - (gridSize - 1) / 2) / ((gridSize - 1) / 2);
      const r = Math.hypot(nx * 0.92, ny * 0.92);
      if (r > 1.06 && Math.abs(lum - avgBg) < 34) {
        row.push(-1);
        continue;
      }
      // Quantize into 0..6 (7 shades)
      const level = Math.min(6, Math.max(0, Math.floor((lum / 256) * 7)));
      row.push(level);
    }
    grid.push(row);
  }
  return grid;
}

const avatarGrid = await loadAvatarGrid(config.avatar?.gridSize || 40);

// ---------- Shared SVG wrapper ----------
function wrapSvg({ width, height, title, css, body, fontCss = '', theme }) {
  const p = config.palette[theme];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(title)}">
  <title>${esc(title)}</title>
  <style>
    ${fontCss}
    :root { color-scheme: ${theme}; }
    text { font-family: 'JBMono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; }
    .card { fill: ${p.card}; stroke: ${p.border}; stroke-width: 1.5; }
    .txt { fill: ${p.text}; }
    .muted { fill: ${p.muted}; }
    .sample-pill { fill: ${p.squares[0]}; stroke: ${p.accentRed}; stroke-width: 1; }
    .sample-txt { fill: ${p.accentRed}; font-size: 10px; font-weight: 700; letter-spacing: 0.04em; }
    @media (prefers-reduced-motion: reduce) {
      * { animation: none !important; transition: none !important; }
    }
    ${css}
  </style>
  <rect class="card" x="0.75" y="0.75" width="${width - 1.5}" height="${height - 1.5}" rx="16" ry="16"/>
  ${body}
</svg>`;
}

function sampleBadge(x, y) {
  if (!isSample) return '';
  return `<g transform="translate(${x},${y})">
    <rect class="sample-pill" x="0" y="0" width="84" height="20" rx="10"/>
    <text class="sample-txt" x="42" y="13.5" text-anchor="middle">Sample data</text>
  </g>`;
}

// ---------- Card 1: Header (1280x420) ----------
async function renderHeader(theme) {
  const p = config.palette[theme];
  const W = 1280, H = 420;
  const textSample = `${config.name} ${config.role} ${config.location} @${config.username} // PROFILE`;
  const fontCss = await buildFontCss(textSample);

  // Subtle decorative top gradient bar (deep blue -> purple -> red)
  const barId = `hdrGrad-${theme}`;
  const defs = `<defs>
    <linearGradient id="${barId}" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="${p.accentBlue}"/>
      <stop offset="50%" stop-color="${p.accent}"/>
      <stop offset="100%" stop-color="${p.accentRed}"/>
    </linearGradient>
    <linearGradient id="sweep-${theme}" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="${p.squares[2]}" stop-opacity="0"/>
      <stop offset="50%" stop-color="${theme === 'dark' ? '#FFFFFF' : p.accentRed}" stop-opacity="${theme === 'dark' ? '0.45' : '0.35'}"/>
      <stop offset="100%" stop-color="${p.squares[4]}" stop-opacity="0"/>
    </linearGradient>
    <clipPath id="nameClip-${theme}">
      <rect x="440" y="92" width="790" height="170" rx="8"/>
    </clipPath>
  </defs>`;

  // Left: 40x40 avatar grid (320px box -> cell 7px, gap 1px)
  const avSize = avatarGrid.length;
  const avCell = 7, avGap = 1, avStep = avCell + avGap;
  const avX = 56, avY = 50;
  const shades = p.avatarShades; // 7 shades (flipped cleanly in palette config)
  const avatarRects = [];
  for (let y = 0; y < avSize; y++) {
    for (let x = 0; x < avSize; x++) {
      const lv = avatarGrid[y][x];
      const rx = avX + x * avStep;
      const ry = avY + y * avStep;
      if (lv < 0) {
        avatarRects.push(`<rect x="${rx}" y="${ry}" width="${avCell}" height="${avCell}" rx="1.8" fill="${p.squares[0]}" opacity="0.45"/>`);
      } else {
        // Invert mapping slightly in light mode so shadows stay dark and highlights stay light
        const shadeIdx = theme === 'light' ? (6 - lv) : lv;
        const fill = shades[shadeIdx];
        const delay = ((x + y) / (avSize * 2)) * 1.4;
        avatarRects.push(
          `<rect class="av-sq" x="${rx}" y="${ry}" width="${avCell}" height="${avCell}" rx="1.8" fill="${fill}" style="animation-delay:${delay.toFixed(2)}s"/>`
        );
      }
    }
  }

  // Right: 5x7 pixel font name on a background contribution grid
  const nameUpper = (config.name || 'RINNSAN').toUpperCase().slice(0, 8);
  const cols = [];
  for (let i = 0; i < nameUpper.length; i++) {
    const glyph = PIXEL_FONT[nameUpper[i]] || PIXEL_FONT[' '];
    for (let c = 0; c < glyph[0].length; c++) {
      cols.push(glyph.map((r) => r[c] === '1'));
    }
    if (i < nameUpper.length - 1) cols.push([false, false, false, false, false, false, false]);
  }
  const padX = 2, padY = 1;
  const gCols = cols.length + padX * 2;
  const gRows = 7 + padY * 2;
  const maxGridW = 770;
  const step = Math.min(18, Math.floor(maxGridW / gCols));
  const cell = step - 3;
  const startX = 448;
  const startY = 104;
  const rng = mulberry32(42);
  const nameRects = [];

  for (let c = 0; c < gCols; c++) {
    for (let r = 0; r < gRows; r++) {
      const gx = startX + c * step;
      const gy = startY + r * step;
      const inGlyph = c >= padX && c < gCols - padX && r >= padY && r < gRows - padY;
      const isOn = inGlyph ? cols[c - padX][r - padY] : false;
      if (isOn) {
        // Blend deep blue -> purple -> red horizontally across the name!
        const t = c / Math.max(1, gCols - 1);
        const color = t < 0.35 ? p.squares[1] : t < 0.68 ? p.squares[2] : (t < 0.85 ? p.squares[3] : p.squares[4]);
        const d = (c / gCols) * 1.1;
        nameRects.push(
          `<rect class="nm-on" x="${gx}" y="${gy}" width="${cell}" height="${cell}" rx="3.2" fill="${color}" style="animation-delay:${d.toFixed(2)}s"/>`
        );
      } else {
        const bgLv = rng() > 0.72 ? 1 : 0;
        const bgCol = bgLv === 1 ? p.squares[0] : p.border;
        nameRects.push(
          `<rect class="nm-bg" x="${gx}" y="${gy}" width="${cell}" height="${cell}" rx="3.2" fill="${bgCol}" opacity="${theme === 'dark' ? (bgLv ? 0.85 : 0.42) : (bgLv ? 0.8 : 0.45)}"/>`
        );
      }
    }
  }

  const css = `
    .av-sq {
      transform-box: fill-box;
      transform-origin: center;
      animation: avPulse 12s ease-in-out infinite;
    }
    @keyframes avPulse {
      0%   { opacity: 0.15; transform: scale(0.4); }
      14%  { opacity: 1; transform: scale(1); }
      82%  { opacity: 1; transform: scale(1); }
      94%  { opacity: 0.2; transform: scale(0.6); }
      100% { opacity: 0.15; transform: scale(0.4); }
    }
    .nm-on {
      transform-box: fill-box;
      transform-origin: center;
      animation: nmPop 12s cubic-bezier(.22,1,.36,1) infinite;
    }
    @keyframes nmPop {
      0%   { opacity: 0.12; transform: scale(0.5); }
      12%  { opacity: 1; transform: scale(1.08); }
      18%  { opacity: 1; transform: scale(1); }
      82%  { opacity: 1; transform: scale(1); }
      93%  { opacity: 0.15; transform: scale(0.55); }
      100% { opacity: 0.12; transform: scale(0.5); }
    }
    .sweep {
      opacity: 0;
      transform: translateX(-260px);
      animation: sweepMove 12s ease-in-out infinite;
    }
    @keyframes sweepMove {
      0%, 18% { transform: translateX(-260px); opacity: 0; }
      24% { opacity: 1; }
      46% { transform: translateX(920px); opacity: 1; }
      52%, 100% { transform: translateX(920px); opacity: 0; }
    }
  `;

  const body = `
    ${defs}
    <rect x="0.75" y="0.75" width="${W - 1.5}" height="5" rx="2.5" fill="url(#${barId})"/>
    <!-- Subtle avatar frame -->
    <rect x="${avX - 10}" y="${avY - 10}" width="${avSize * avStep + 19}" height="${avSize * avStep + 19}" rx="12" fill="none" stroke="${p.border}" stroke-width="1.2"/>
    ${avatarRects.join('')}
    <!-- Top right meta line -->
    <text class="muted" x="448" y="72" font-size="13" letter-spacing="0.08em">USER // @${esc(config.username.toUpperCase())}</text>
    <text x="1220" y="72" text-anchor="end" font-size="12" font-weight="700" fill="${p.accentRed}">● ONLINE</text>
    <!-- Pixel Name -->
    <g clip-path="url(#nameClip-${theme})">
      ${nameRects.join('')}
      <g transform="skewX(-18)">
        <rect class="sweep" x="430" y="96" width="120" height="170" fill="url(#sweep-${theme})"/>
      </g>
    </g>
    <!-- Divider -->
    <line x1="448" y1="286" x2="1220" y2="286" stroke="${p.border}" stroke-width="1.2"/>
    <!-- Role & Location -->
    <text class="txt" x="448" y="328" font-size="24" font-weight="700">${esc(config.role)}</text>
    <g transform="translate(448,348)">
      <rect x="0" y="2" width="10" height="10" rx="2.5" fill="${p.accentBlue}"/>
      <rect x="13" y="2" width="10" height="10" rx="2.5" fill="${p.accent}"/>
      <rect x="26" y="2" width="10" height="10" rx="2.5" fill="${p.accentRed}"/>
      <text class="muted" x="48" y="12" font-size="15">${esc(config.location)}</text>
    </g>
    <text class="muted" x="1220" y="360" text-anchor="end" font-size="12">40×40 PIXEL MATRIX // Y2K EDITION</text>
  `;

  return wrapSvg({ width: W, height: H, title: `${config.name} GitHub Header`, css, body, fontCss, theme });
}

// ---------- Card 2: About (git log --graph, 1280x290) ----------
async function renderAbout(theme) {
  const p = config.palette[theme];
  const W = 1280, H = 290;
  const rows = config.about || [];
  const textSample = `git log --graph --oneline (HEAD -> main) ` + rows.map((r) => `${r.date} ${r.message}`).join(' ');
  const fontCss = await buildFontCss(textSample);

  const lineH = 48;
  const topY = 92;
  const dotColors = [p.accentRed, p.accent, p.accentBlue, p.squares[3]];

  const items = rows.map((r, i) => {
    const h = shortHash(`${r.date}:${r.message}`);
    const y = topY + i * lineH;
    const delay = 0.25 + i * 0.28;
    const isHead = i === 0;
    const col = dotColors[i % dotColors.length];
    return `<g class="log-row" style="animation-delay:${delay.toFixed(2)}s">
      <rect x="52" y="${y - 9}" width="14" height="14" rx="3.5" fill="${col}" stroke="${p.card}" stroke-width="2"/>
      <text x="84" y="${y + 3}" font-size="14" font-weight="700" fill="${p.accentRed}">${h}</text>
      ${isHead ? `<text x="160" y="${y + 3}" font-size="13" font-weight="700" fill="${p.accent}">(HEAD -&gt; main)</text>` : ''}
      <text class="txt" x="${isHead ? 298 : 160}" y="${y + 3}" font-size="15">${esc(r.message)}</text>
      <text class="muted" x="1224" y="${y + 3}" text-anchor="end" font-size="13">${esc(r.date)}</text>
    </g>`;
  }).join('');

  const railLen = (rows.length - 1) * lineH;
  const css = `
    .branch-line {
      stroke-dasharray: ${railLen};
      stroke-dashoffset: 0;
      animation: drawRail 11s ease-in-out infinite;
    }
    @keyframes drawRail {
      0% { stroke-dashoffset: ${railLen}; }
      18% { stroke-dashoffset: 0; }
      84% { stroke-dashoffset: 0; }
      95%, 100% { stroke-dashoffset: ${railLen}; }
    }
    .log-row {
      animation: fadeSlide 11s ease-in-out infinite;
    }
    @keyframes fadeSlide {
      0% { opacity: 0; transform: translateX(-10px); }
      12% { opacity: 1; transform: translateX(0); }
      84% { opacity: 1; transform: translateX(0); }
      95%, 100% { opacity: 0; transform: translateX(-6px); }
    }
  `;

  const body = `
    <text class="muted" x="48" y="42" font-size="13" font-weight="700" letter-spacing="0.06em">$ git log --graph --oneline --decorate</text>
    <text x="1224" y="42" text-anchor="end" font-size="12" fill="${p.accent}">// ABOUT</text>
    <line x1="48" y1="56" x2="1224" y2="56" stroke="${p.border}" stroke-width="1"/>
    <line class="branch-line" x1="59" y1="${topY - 2}" x2="59" y2="${topY + railLen - 2}" stroke="${p.accent}" stroke-width="2.5" stroke-linecap="round"/>
    ${items}
  `;

  return wrapSvg({ width: W, height: H, title: 'About git log', css, body, fontCss, theme });
}

// ---------- Card 3: Stack (8 per row, 1280x336) ----------
async function renderStack(theme) {
  const p = config.palette[theme];
  const W = 1280, H = 336;
  const tools = (config.stack || []).slice(0, 16);
  const textSample = `STACK // ${tools.map((t) => t.name).join(' ')}`;
  const fontCss = await buildFontCss(textSample);

  const cols = 8;
  const tileW = 136, tileH = 108, gapX = 14, gapY = 14;
  const startX = 48, startY = 78;
  const tileAccents = [p.accentBlue, p.accent, p.accentRed];

  const tiles = tools.map((t, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = startX + col * (tileW + gapX);
    const y = startY + row * (tileH + gapY);
    const delay = 0.08 * i;
    const accent = tileAccents[(col + row) % tileAccents.length];
    const iconPath = getIconSvgPath(t.icon);
    return `<g transform="translate(${x},${y})">
      <g class="tile" style="animation-delay:${delay.toFixed(2)}s">
        <rect x="0" y="0" width="${tileW}" height="${tileH}" rx="12" fill="${p.squares[0]}" stroke="${p.border}" stroke-width="1.2"/>
        <rect x="0" y="0" width="${tileW}" height="4" rx="2" fill="${accent}" opacity="0.9"/>
        <g transform="translate(${(tileW - 34) / 2}, 22) scale(${34 / 24})">
          <path d="${iconPath}" fill="${p.text}"/>
        </g>
        <text class="txt" x="${tileW / 2}" y="86" text-anchor="middle" font-size="12.5" font-weight="700">${esc(t.name)}</text>
      </g>
    </g>`;
  }).join('');

  const css = `
    .tile {
      transform-box: fill-box;
      transform-origin: center;
      animation: tileFlip 12s cubic-bezier(.22,1,.36,1) infinite;
    }
    @keyframes tileFlip {
      0% { opacity: 0; transform: scaleY(0.15) scaleX(0.92); }
      10% { opacity: 1; transform: scaleY(1.04) scaleX(1); }
      15% { opacity: 1; transform: scaleY(1) scaleX(1); }
      84% { opacity: 1; transform: scaleY(1) scaleX(1); }
      94%, 100% { opacity: 0; transform: scaleY(0.15) scaleX(0.92); }
    }
  `;

  const body = `
    <text class="muted" x="48" y="42" font-size="13" font-weight="700" letter-spacing="0.06em">TECH STACK &amp; AI TOOLS</text>
    <text x="1232" y="42" text-anchor="end" font-size="12" fill="${p.accent}">// ${tools.length} LOADED</text>
    <line x1="48" y1="56" x2="1232" y2="56" stroke="${p.border}" stroke-width="1"/>
    ${tiles}
  `;

  return wrapSvg({ width: W, height: H, title: 'Tech Stack', css, body, fontCss, theme });
}

// ---------- Card 4: Stats (half width 630x340, stacked block towers) ----------
async function renderStats(theme) {
  const p = config.palette[theme];
  const W = 630, H = 340;
  const s = ghData.stats;
  const entries = [
    { label: 'Commits', val: s.commits, col: p.accentRed },
    { label: 'PRs', val: s.prs, col: p.accent },
    { label: 'Issues', val: s.issues, col: p.accentBlue },
    { label: 'Stars', val: s.stars, col: p.squares[3] },
    { label: 'Repos', val: s.repos, col: p.squares[2] }
  ];
  const textSample = `STATS 0123456789 Sample data ${entries.map((e) => e.label).join(' ')}`;
  const fontCss = await buildFontCss(textSample);

  const maxLog = Math.max(...entries.map((e) => Math.log10(e.val + 1)), 1);
  const maxBlocks = 10;
  const colW = 106;
  const baseY = 278;
  const blockW = 58, blockH = 14, blockGap = 4;
  const startX = 48;

  const towers = entries.map((e, i) => {
    const count = Math.max(1, Math.round((Math.log10(e.val + 1) / maxLog) * maxBlocks));
    const cx = startX + i * colW + blockW / 2;
    const blocks = [];
    for (let b = 0; b < count; b++) {
      const by = baseY - (b + 1) * (blockH + blockGap);
      const delay = i * 0.14 + b * 0.055;
      blocks.push(
        `<rect class="blk" x="${startX + i * colW}" y="${by}" width="${blockW}" height="${blockH}" rx="3.5" fill="${e.col}" opacity="${(0.55 + (b / Math.max(1, count)) * 0.45).toFixed(2)}" style="animation-delay:${delay.toFixed(2)}s"/>`
      );
    }
    const topY = baseY - count * (blockH + blockGap) - 10;
    return `<g>
      ${blocks.join('')}
      <text class="txt" x="${cx}" y="${topY}" text-anchor="middle" font-size="16" font-weight="700">${e.val}</text>
      <text class="muted" x="${cx}" y="306" text-anchor="middle" font-size="12.5">${esc(e.label)}</text>
    </g>`;
  }).join('');

  const css = `
    .blk {
      animation: dropIn 11s cubic-bezier(.22,1,.36,1) infinite;
    }
    @keyframes dropIn {
      0% { opacity: 0; transform: translateY(-28px); }
      14% { opacity: 1; transform: translateY(0); }
      84% { opacity: 1; transform: translateY(0); }
      94%, 100% { opacity: 0; transform: translateY(10px); }
    }
  `;

  const body = `
    <text class="muted" x="36" y="40" font-size="13" font-weight="700" letter-spacing="0.06em">GITHUB STATS</text>
    ${sampleBadge(510, 25)}
    <line x1="36" y1="54" x2="594" y2="54" stroke="${p.border}" stroke-width="1"/>
    <line x1="36" y1="${baseY + 4}" x2="594" y2="${baseY + 4}" stroke="${p.border}" stroke-width="1.2"/>
    ${towers}
  `;

  return wrapSvg({ width: W, height: H, title: 'GitHub Stats', css, body, fontCss, theme });
}

// ---------- Card 5: Languages (half width 630x340, 10x10 grid) ----------
async function renderLanguages(theme) {
  const p = config.palette[theme];
  const W = 630, H = 340;
  const rawLangs = ghData.languages || [];
  const totalSize = rawLangs.reduce((s, l) => s + l.size, 0) || 1;
  // Build rounded percentages summing to 100
  const langs = rawLangs.slice(0, 6).map((l, idx) => ({
    name: l.name,
    pct: Math.max(1, Math.round((l.size / totalSize) * 100)),
    color: [p.accentRed, p.accent, p.accentBlue, p.squares[3], p.squares[2], p.squares[1]][idx % 6]
  }));
  const diff = 100 - langs.reduce((s, l) => s + l.pct, 0);
  if (langs.length > 0) langs[0].pct = Math.max(1, langs[0].pct + diff);

  const textSample = `LANGUAGES Sample data 0123456789% ${langs.map((l) => l.name).join(' ')}`;
  const fontCss = await buildFontCss(textSample);

  const sqColors = [];
  for (const l of langs) {
    for (let k = 0; k < l.pct; k++) sqColors.push(l.color);
  }
  while (sqColors.length < 100) sqColors.push(p.squares[0]);

  const cell = 19, gap = 3, step = cell + gap;
  const gridX = 40, gridY = 82;
  const squares = [];
  for (let i = 0; i < 100; i++) {
    const r = Math.floor(i / 10);
    const c = i % 10;
    const delay = i * 0.018;
    squares.push(
      `<rect class="lsq" x="${gridX + c * step}" y="${gridY + r * step}" width="${cell}" height="${cell}" rx="4" fill="${sqColors[i]}" style="animation-delay:${delay.toFixed(2)}s"/>`
    );
  }

  const legend = langs.map((l, i) => {
    const ly = 102 + i * 33;
    return `<g transform="translate(300,${ly})">
      <rect x="0" y="-11" width="14" height="14" rx="3.5" fill="${l.color}"/>
      <text class="txt" x="24" y="1" font-size="14" font-weight="700">${esc(l.name)}</text>
      <text class="muted" x="286" y="1" text-anchor="end" font-size="14">${l.pct}%</text>
    </g>`;
  }).join('');

  const css = `
    .lsq {
      transform-box: fill-box;
      transform-origin: center;
      animation: lPop 11s ease-in-out infinite;
    }
    @keyframes lPop {
      0% { opacity: 0.1; transform: scale(0.4); }
      14% { opacity: 1; transform: scale(1); }
      84% { opacity: 1; transform: scale(1); }
      94%, 100% { opacity: 0.12; transform: scale(0.5); }
    }
  `;

  const body = `
    <text class="muted" x="36" y="40" font-size="13" font-weight="700" letter-spacing="0.06em">LANGUAGES · 10×10</text>
    ${sampleBadge(510, 25)}
    <line x1="36" y1="54" x2="594" y2="54" stroke="${p.border}" stroke-width="1"/>
    ${squares.join('')}
    ${legend}
  `;

  return wrapSvg({ width: W, height: H, title: 'Top Languages', css, body, fontCss, theme });
}

// ---------- Card 6: Streak (1280x350) ----------
async function renderStreak(theme) {
  const p = config.palette[theme];
  const W = 1280, H = 356;
  const { days, longest, current } = streakInfo;
  const textSample = `CONTRIBUTION STREAK Total Current Longest days Sample data 0123456789- ${longest.start} ${longest.end}`;
  const fontCss = await buildFontCss(textSample);

  const cell = 18, gap = 4, step = cell + gap;
  const gridX = 58, gridY = 82;
  const levelMap = { NONE: 0, FIRST_QUARTILE: 1, SECOND_QUARTILE: 2, THIRD_QUARTILE: 3, FOURTH_QUARTILE: 4 };

  const rects = [];
  const weeks = ghData.calendar?.weeks ?? [];
  let streakStep = 0;
  weeks.forEach((w, wi) => {
    (w.contributionDays ?? []).forEach((d, di) => {
      const lv = levelMap[d.contributionLevel] ?? 0;
      const inLongest = longest.len > 0 && d.date >= longest.start && d.date <= longest.end;
      const rx = gridX + wi * step;
      const ry = gridY + di * step;
      if (inLongest) {
        const delay = 0.4 + streakStep * 0.08;
        streakStep++;
        rects.push(
          `<rect class="stk-on" x="${rx}" y="${ry}" width="${cell}" height="${cell}" rx="3.8" fill="${p.accentRed}" style="animation-delay:${delay.toFixed(2)}s"/>`
        );
      } else {
        rects.push(
          `<rect x="${rx}" y="${ry}" width="${cell}" height="${cell}" rx="3.8" fill="${p.squares[lv]}"/>`
        );
      }
    });
  });

  const statY = 268;
  const css = `
    .stk-on {
      transform-box: fill-box;
      transform-origin: center;
      animation: stkGlow 12s ease-in-out infinite;
    }
    @keyframes stkGlow {
      0% { opacity: 0.28; fill: ${p.squares[1]}; transform: scale(0.82); }
      16% { opacity: 1; fill: ${p.accentRed}; transform: scale(1.12); }
      22% { opacity: 1; fill: ${p.accentRed}; transform: scale(1); }
      84% { opacity: 1; fill: ${p.accentRed}; transform: scale(1); }
      94%, 100% { opacity: 0.28; fill: ${p.squares[1]}; transform: scale(0.85); }
    }
  `;

  const body = `
    <text class="muted" x="48" y="42" font-size="13" font-weight="700" letter-spacing="0.06em">CONTRIBUTION CALENDAR &amp; STREAK</text>
    ${sampleBadge(1144, 26)}
    <line x1="48" y1="56" x2="1232" y2="56" stroke="${p.border}" stroke-width="1"/>
    ${rects.join('')}
    <line x1="48" y1="248" x2="1232" y2="248" stroke="${p.border}" stroke-width="1"/>
    <!-- 3 Summary Blocks -->
    <g transform="translate(48,${statY})">
      <text class="muted" x="0" y="14" font-size="12">TOTAL CONTRIBUTIONS</text>
      <text class="txt" x="0" y="48" font-size="30" font-weight="700">${ghData.calendar.totalContributions}</text>
      <text class="muted" x="0" y="68" font-size="11.5">last 365 days</text>
    </g>
    <g transform="translate(470,${statY})">
      <text class="muted" x="0" y="14" font-size="12">CURRENT STREAK</text>
      <text x="0" y="48" font-size="30" font-weight="700" fill="${p.accent}">${current.len} days</text>
      <text class="muted" x="0" y="68" font-size="11.5">${current.start ? `${current.start} → ${current.end}` : 'No active streak'}</text>
    </g>
    <g transform="translate(890,${statY})">
      <text class="muted" x="0" y="14" font-size="12">LONGEST STREAK</text>
      <text x="0" y="48" font-size="30" font-weight="700" fill="${p.accentRed}">${longest.len} days</text>
      <text class="muted" x="0" y="68" font-size="11.5">${longest.start ? `${longest.start} → ${longest.end}` : '—'}</text>
    </g>
  `;

  return wrapSvg({ width: W, height: H, title: 'Contribution Streak', css, body, fontCss, theme });
}

// ---------- Card 7a: Projects Heading (1280x68) ----------
async function renderProjectsHeading(theme) {
  const p = config.palette[theme];
  const W = 1280, H = 68;
  const fontCss = await buildFontCss('FEATURED PROJECTS // 4 REPOS');
  const body = `
    <rect x="28" y="24" width="12" height="12" rx="3" fill="${p.accentBlue}"/>
    <rect x="44" y="24" width="12" height="12" rx="3" fill="${p.accent}"/>
    <rect x="60" y="24" width="12" height="12" rx="3" fill="${p.accentRed}"/>
    <text class="txt" x="86" y="36" font-size="16" font-weight="700" letter-spacing="0.06em">FEATURED PROJECTS</text>
    <text class="muted" x="1248" y="36" text-anchor="end" font-size="12">CLICK ANY CARD TO OPEN REPO ↗</text>
  `;
  return wrapSvg({ width: W, height: H, title: 'Featured Projects', css: '', body, fontCss, theme });
}

// ---------- Card 7b: Project Card (630x210) ----------
async function renderProjectCard(proj, idx, theme) {
  const p = config.palette[theme];
  const W = 630, H = 210;
  const textSample = `${proj.name} ${proj.description} ${proj.language} ${proj.tags.join(' ')} ↗`;
  const fontCss = await buildFontCss(textSample);

  const lines = wrapText(proj.description, 46, 2);
  const accent = [p.accentBlue, p.accent, p.accentRed, p.squares[2]][idx % 4];
  let tagX = 32;
  const tagEls = (proj.tags || []).slice(0, 3).map((tag) => {
    const tw = Math.max(54, tag.length * 8.2 + 20);
    const el = `<g transform="translate(${tagX},152)">
      <rect x="0" y="0" width="${tw}" height="24" rx="6" fill="${p.squares[0]}" stroke="${p.border}" stroke-width="1"/>
      <text class="muted" x="${tw / 2}" y="16" text-anchor="middle" font-size="11.5" font-weight="700">${esc(tag)}</text>
    </g>`;
    tagX += tw + 10;
    return el;
  }).join('');

  const css = `
    .p-dot {
      animation: pulseDot 10s ease-in-out infinite;
    }
    @keyframes pulseDot {
      0%, 100% { opacity: 1; }
      50% { opacity: 0.45; }
    }
  `;

  const body = `
    <rect x="0.75" y="0.75" width="${W - 1.5}" height="4" rx="2" fill="${accent}"/>
    <text class="txt" x="32" y="48" font-size="20" font-weight="700">${esc(proj.name)}</text>
    <text x="596" y="48" text-anchor="end" font-size="16" font-weight="700" fill="${accent}">↗</text>
    ${lines.map((ln, i) => `<text class="muted" x="32" y="${84 + i * 24}" font-size="14">${esc(ln)}</text>`).join('')}
    ${tagEls}
    <g transform="translate(596,168)">
      <circle class="p-dot" cx="-${proj.language.length * 8 + 14}" cy="-4" r="5" fill="${proj.languageColor || accent}"/>
      <text class="txt" x="0" y="0" text-anchor="end" font-size="13" font-weight="700">${esc(proj.language)}</text>
    </g>
  `;

  return wrapSvg({ width: W, height: H, title: proj.name, css, body, fontCss, theme });
}

// ---------- Card 8: Link Button (396x82) ----------
async function renderLinkCard(link, idx, theme) {
  const p = config.palette[theme];
  const W = 396, H = 82;
  const textSample = `${link.label} ${link.handle} ↗`;
  const fontCss = await buildFontCss(textSample);
  const accent = [p.accentRed, p.accent, p.accentBlue][idx % 3];
  const iconPath = getIconSvgPath(link.icon);

  const body = `
    <rect x="16" y="17" width="48" height="48" rx="12" fill="${p.squares[0]}" stroke="${accent}" stroke-width="1.3"/>
    <g transform="translate(27,28) scale(${26 / 24})">
      <path d="${iconPath}" fill="${p.text}"/>
    </g>
    <text class="txt" x="80" y="38" font-size="16" font-weight="700">${esc(link.label)}</text>
    <text class="muted" x="80" y="59" font-size="12.5">${esc(link.handle)}</text>
    <text x="372" y="47" text-anchor="end" font-size="16" font-weight="700" fill="${accent}">↗</text>
  `;

  return wrapSvg({ width: W, height: H, title: link.label, css: '', body, fontCss, theme });
}

// ---------- Card 9: Footer (1280x116) ----------
async function renderFooter(theme) {
  const p = config.palette[theme];
  const W = 1280, H = 116;
  const fontCss = await buildFontCss('$ git push origin main Everything up-to-date');

  const count = 54;
  const sq = 16, gap = 6, step = sq + gap;
  const startX = 48;
  const rects = [];
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const col = t < 0.35 ? p.accentBlue : t < 0.68 ? p.accent : p.accentRed;
    const delay = (i / count) * 2.2;
    rects.push(
      `<rect class="ft-sq" x="${startX + i * step}" y="66" width="${sq}" height="${sq}" rx="3.5" fill="${col}" style="animation-delay:${delay.toFixed(2)}s"/>`
    );
  }

  const css = `
    .ft-sq {
      animation: ftFill 10s ease-in-out infinite;
    }
    @keyframes ftFill {
      0% { opacity: 0.15; }
      22% { opacity: 1; }
      84% { opacity: 1; }
      95%, 100% { opacity: 0.15; }
    }
    .ft-done {
      animation: ftDone 10s ease-in-out infinite;
    }
    @keyframes ftDone {
      0%, 18% { opacity: 0; }
      26%, 84% { opacity: 1; }
      95%, 100% { opacity: 0; }
    }
  `;

  const body = `
    <text class="txt" x="48" y="44" font-size="16" font-weight="700">$ git push origin main</text>
    <text class="ft-done" x="1232" y="44" text-anchor="end" font-size="14" font-weight="700" fill="${p.accent}">Everything up-to-date</text>
    ${rects.join('')}
  `;

  return wrapSvg({ width: W, height: H, title: 'Footer git push', css, body, fontCss, theme });
}

// ---------- Write all cards ----------
await fs.mkdir(cardsDir, { recursive: true });
const written = [];

for (const theme of ['dark', 'light']) {
  const outputs = [
    ['header', await renderHeader(theme)],
    ['about', await renderAbout(theme)],
    ['stack', await renderStack(theme)],
    ['stats', await renderStats(theme)],
    ['languages', await renderLanguages(theme)],
    ['streak', await renderStreak(theme)],
    ['projects-heading', await renderProjectsHeading(theme)],
    ['footer', await renderFooter(theme)]
  ];
  for (let i = 0; i < (config.projects || []).length; i++) {
    outputs.push([`project-${i}`, await renderProjectCard(config.projects[i], i, theme)]);
  }
  for (let i = 0; i < (config.links || []).length; i++) {
    outputs.push([`link-${i}`, await renderLinkCard(config.links[i], i, theme)]);
  }

  for (const [name, svg] of outputs) {
    const file = path.join(cardsDir, `${name}-${theme}.svg`);
    await fs.writeFile(file, svg, 'utf8');
    written.push(`${name}-${theme}.svg`);
  }
}

// ---------- Build README.md ----------
function pic(name, alt, widthPct = '100%') {
  return `<picture><source media="(prefers-color-scheme: dark)" srcset="./profile/cards/${name}-dark.svg"><source media="(prefers-color-scheme: light)" srcset="./profile/cards/${name}-light.svg"><img alt="${esc(alt)}" src="./profile/cards/${name}-dark.svg" width="${widthPct}"></picture>`;
}

const projectLines = [];
for (let i = 0; i < (config.projects || []).length; i += 2) {
  const p1 = config.projects[i];
  const p2 = config.projects[i + 1];
  let row = `<a href="${esc(p1.url)}">${pic(`project-${i}`, `${p1.name}: ${p1.description}`, '49%')}</a>`;
  if (p2) {
    row += `\n  <a href="${esc(p2.url)}">${pic(`project-${i + 1}`, `${p2.name}: ${p2.description}`, '49%')}</a>`;
  }
  projectLines.push(`<p align="center">\n  ${row}\n</p>`);
}

const linkWidth = (config.links?.length === 3) ? '32%' : '23%';
const linkRow = (config.links || []).map((l, i) =>
  `<a href="${esc(l.url)}">${pic(`link-${i}`, `${l.label} (${l.handle})`, linkWidth)}</a>`
).join('\n  ');

const readme = `<p align="center">
  ${pic('header', `${config.name} — ${config.role}`, '100%')}
</p>

<p align="center">
  ${pic('about', `About ${config.name} as git log`, '100%')}
</p>

<p align="center">
  ${pic('stack', 'Tech stack and AI tools', '100%')}
</p>

<p align="center">
  ${pic('stats', 'GitHub stats', '49%')}
  ${pic('languages', 'Top languages', '49%')}
</p>

<p align="center">
  ${pic('streak', 'GitHub contribution streak', '100%')}
</p>

<p align="center">
  ${pic('projects-heading', 'Featured projects', '100%')}
</p>

${projectLines.join('\n\n')}

<p align="center">
  ${linkRow}
</p>

<p align="center">
  ${pic('footer', 'git push origin main — Everything up-to-date', '100%')}
</p>
`;

await fs.writeFile(path.join(rootDir, 'README.md'), readme, 'utf8');

// ---------- Build local preview.html ----------
const previewHtml = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${esc(config.name)} — Profile README Preview</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 24px 16px 64px;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      transition: background .25s ease, color .25s ease;
    }
    body.dark { background: #0d1117; color: #e6edf3; }
    body.light { background: #ffffff; color: #1f2328; }
    .toolbar {
      max-width: 896px;
      margin: 0 auto 20px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 12px 16px;
      border-radius: 12px;
      border: 1px solid rgba(139,92,246,.35);
      background: rgba(139,92,246,.08);
    }
    .toolbar button {
      cursor: pointer;
      border: 1px solid rgba(139,92,246,.5);
      background: #6A2FB5;
      color: #fff;
      padding: 8px 14px;
      border-radius: 8px;
      font-weight: 700;
      font-family: inherit;
    }
    .readme {
      max-width: 896px;
      margin: 0 auto;
      padding: 24px;
      border-radius: 12px;
      border: 1px solid;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    body.dark .readme { border-color: #30363d; background: #0d1117; }
    body.light .readme { border-color: #d0d7de; background: #ffffff; }
    .row { display: flex; gap: 12px; justify-content: center; flex-wrap: nowrap; }
    .row img { display: block; height: auto; }
    .full { width: 100%; }
    .half { width: 49%; }
    .third { width: 32%; }
    a.card-link { display: contents; }
  </style>
</head>
<body class="dark">
  <div class="toolbar">
    <div><strong>@${esc(config.username)}</strong> · GitHub README Preview (896px width)</div>
    <button id="toggle">Switch to Light Mode</button>
  </div>
  <div class="readme" id="readme"></div>
  <script>
    const projects = ${JSON.stringify(config.projects || [])};
    const links = ${JSON.stringify(config.links || [])};
    let mode = 'dark';
    function render() {
      document.body.className = mode;
      document.getElementById('toggle').textContent = mode === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode';
      const el = document.getElementById('readme');
      el.innerHTML = \`
        <div class="row"><img class="full" src="./profile/cards/header-\${mode}.svg" /></div>
        <div class="row"><img class="full" src="./profile/cards/about-\${mode}.svg" /></div>
        <div class="row"><img class="full" src="./profile/cards/stack-\${mode}.svg" /></div>
        <div class="row">
          <img class="half" src="./profile/cards/stats-\${mode}.svg" />
          <img class="half" src="./profile/cards/languages-\${mode}.svg" />
        </div>
        <div class="row"><img class="full" src="./profile/cards/streak-\${mode}.svg" /></div>
        <div class="row"><img class="full" src="./profile/cards/projects-heading-\${mode}.svg" /></div>
        <div class="row">
          <a class="card-link" href="\${projects[0].url}" target="_blank"><img class="half" src="./profile/cards/project-0-\${mode}.svg" /></a>
          <a class="card-link" href="\${projects[1].url}" target="_blank"><img class="half" src="./profile/cards/project-1-\${mode}.svg" /></a>
        </div>
        <div class="row">
          <a class="card-link" href="\${projects[2].url}" target="_blank"><img class="half" src="./profile/cards/project-2-\${mode}.svg" /></a>
          <a class="card-link" href="\${projects[3].url}" target="_blank"><img class="half" src="./profile/cards/project-3-\${mode}.svg" /></a>
        </div>
        <div class="row">
          \${links.map((l, i) => \`<a class="card-link" href="\${l.url}" target="_blank"><img class="third" src="./profile/cards/link-\${i}-\${mode}.svg" /></a>\`).join('')}
        </div>
        <div class="row"><img class="full" src="./profile/cards/footer-\${mode}.svg" /></div>
      \`;
    }
    document.getElementById('toggle').addEventListener('click', () => {
      mode = mode === 'dark' ? 'light' : 'dark';
      render();
    });
    render();
  </script>
</body>
</html>
`;

await fs.writeFile(path.join(rootDir, 'preview.html'), previewHtml, 'utf8');
console.log(`Rendered ${written.length} SVG cards (${isSample ? 'sample data' : 'live GitHub data'}), README.md, and preview.html`);
