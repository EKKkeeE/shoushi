#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
const https = require('https');

const ROOT = path.join(__dirname, '..');
const HEAD_PATH = path.join(ROOT, '_extracted_head.html');
const APP_PATH = path.join(ROOT, '_app.js');
const OUT_PATH = path.join(ROOT, 'hand-pose-classification-offline.html');
const CORRUPTED_PATH = OUT_PATH;
const SAMPLES_ROOT = path.join(ROOT, 'samples');

const CDN_LIBS = [
  {
    marker: '/* inlined: https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.20.0/dist/tf.min.js */',
    url: 'https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.20.0/dist/tf.min.js',
    tag: '<script src="https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.20.0/dist/tf.min.js"></script>'
  },
  {
    marker: '/* inlined: https://cdn.jsdelivr.net/npm/@mediapipe/camera_utils/camera_utils.js */',
    url: 'https://cdn.jsdelivr.net/npm/@mediapipe/camera_utils/camera_utils.js',
    tag: '<script src="https://cdn.jsdelivr.net/npm/@mediapipe/camera_utils/camera_utils.js" crossorigin="anonymous"></script>'
  },
  {
    marker: '/* inlined: https://cdn.jsdelivr.net/npm/@mediapipe/drawing_utils/drawing_utils.js */',
    url: 'https://cdn.jsdelivr.net/npm/@mediapipe/drawing_utils/drawing_utils.js',
    tag: '<script src="https://cdn.jsdelivr.net/npm/@mediapipe/drawing_utils/drawing_utils.js" crossorigin="anonymous"></script>'
  },
  {
    marker: '/* inlined: https://cdn.jsdelivr.net/npm/@mediapipe/hands/hands.js */',
    url: 'https://cdn.jsdelivr.net/npm/@mediapipe/hands/hands.js',
    tag: '<script src="https://cdn.jsdelivr.net/npm/@mediapipe/hands/hands.js" crossorigin="anonymous"></script>'
  }
];

const HANDS_BASE_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/hands/';
const HANDS_MUST_HAVE = [
  'hands.binarypb',
  'hands_solution_simd_wasm_bin.js',
  'hands_solution_simd_wasm_bin.wasm',
  'hands_solution_wasm_bin.js',
  'hands_solution_wasm_bin.wasm',
  'hands_solution_packed_assets_loader.js',
  'hands_solution_packed_assets.data'
];

const SAMPLE_GROUPS = [
  { dir: 'peace-sign', pattern: /\.png$/i, group: '比耶' },
  { dir: 'ok-sign', pattern: /\.png$/i, group: 'OK' },
  { dir: 'open-palm', pattern: /^hand_.*\.png$/i, group: '张开手掌' },
  { dir: 'fist', pattern: /^fist-\d+\.png$/i, group: '握拳' }
];

const IMPORT_PROGRESS_CSS = `
.sample-btn:disabled{
  opacity:.55;cursor:not-allowed;transform:none;
  box-shadow:0 2px 8px rgba(99,102,241,.12);
}
.class-body.importing .samples-wrap{display:none!important;}
.class-body.importing .import-progress{display:flex!important;}
.import-progress{
  flex:1;min-width:0;display:none;flex-direction:column;
  justify-content:center;gap:8px;padding:4px 0;
}
.import-progress-label{
  font-size:12px;font-weight:700;color:#6366f1;line-height:1.3;
}
.import-progress .import-prog-bg{
  height:8px;background:#eef2ff;border-radius:4px;overflow:hidden;
}
.import-progress .import-prog-fill{
  height:100%;width:0%;
  background:linear-gradient(90deg,#6366f1,#a855f7,#6366f1);
  background-size:200% 100%;
  border-radius:4px;
  transition:width .2s ease;
  animation:import-shimmer 1.2s linear infinite;
}
.import-progress.done .import-prog-fill{
  background:#10b981;
  animation:none;
}
.import-progress-text{
  font-size:11px;font-weight:600;color:#64748b;
}
@keyframes import-shimmer{
  0%{background-position:0% 50%;}
  100%{background-position:200% 50%;}
}
`;

function readText(filePath) {
  return fs.readFileSync(filePath, 'utf8');
}

function readHeadThroughScriptTag() {
  const head = readText(HEAD_PATH);
  const idx = head.lastIndexOf('<script>');
  if (idx < 0) throw new Error('_extracted_head.html: <script> not found');
  return head.slice(0, idx + '<script>'.length);
}

function ensureImportProgressCss(headHtml) {
  if (headHtml.includes('.import-progress{')) return headHtml;
  const styleEnd = headHtml.lastIndexOf('</style>');
  if (styleEnd < 0) return headHtml + IMPORT_PROGRESS_CSS;
  return headHtml.slice(0, styleEnd) + IMPORT_PROGRESS_CSS + headHtml.slice(styleEnd);
}

function extractInlineScriptBlocks(corruptedHtml) {
  const blocks = [];
  let pos = 0;
  while (true) {
    const open = corruptedHtml.indexOf('<script>', pos);
    if (open < 0) break;
    const close = corruptedHtml.indexOf('</script>', open);
    if (close < 0) break;
    const body = corruptedHtml.slice(open + '<script>'.length, close);
    if (body.includes('// Constants')) break;
    blocks.push(body);
    pos = close + '</script>'.length;
  }
  return blocks;
}

function downloadText(url) {
  return new Promise((resolve, reject) => {
    https.get(url, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        downloadText(res.headers.location).then(resolve).catch(reject);
        return;
      }
      if (res.statusCode !== 200) {
        reject(new Error(`HTTP ${res.statusCode} for ${url}`));
        return;
      }
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    }).on('error', reject);
  });
}

function downloadBytes(url) {
  return new Promise((resolve, reject) => {
    https.get(url, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        downloadBytes(res.headers.location).then(resolve).catch(reject);
        return;
      }
      if (res.statusCode !== 200) {
        reject(new Error(`HTTP ${res.statusCode} for ${url}`));
        return;
      }
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve(Buffer.concat(chunks)));
    }).on('error', reject);
  });
}

async function getLibBlocks(corruptedHtml) {
  const extracted = extractInlineScriptBlocks(corruptedHtml);
  if (extracted.length >= CDN_LIBS.length) {
    console.log(`Using ${extracted.length} inlined lib blocks from corrupted HTML`);
    return extracted.slice(0, CDN_LIBS.length);
  }

  console.log('Downloading CDN libraries...');
  const blocks = [];
  for (const lib of CDN_LIBS) {
    const text = await downloadText(lib.url);
    blocks.push(`/* inlined: ${lib.url} */\n${text}`);
    console.log('  downloaded', lib.url);
  }
  return blocks;
}

function mimeForName(name) {
  if (name.endsWith('.wasm')) return 'application/wasm';
  if (name.endsWith('.data')) return 'application/octet-stream';
  if (name.endsWith('.binarypb')) return 'application/octet-stream';
  if (name.endsWith('.tflite')) return 'application/octet-stream';
  return 'application/javascript';
}

function toDataUrl(buf, name) {
  const mime = mimeForName(name);
  return `data:${mime};base64,${buf.toString('base64')}`;
}

function collectHandsAssetNames(handsJs) {
  const found = new Set();
  const re = /([A-Za-z0-9_.-]+\.(?:wasm|data|binarypb|tflite|js))/g;
  let m;
  while ((m = re.exec(handsJs)) !== null) {
    const name = m[1];
    if (!name.startsWith('http') && !name.includes('/')) found.add(name);
  }
  for (const name of HANDS_MUST_HAVE) found.add(name);
  return [...found].sort();
}

function extractOfflineHandsAssets(corruptedHtml) {
  const marker = 'const OFFLINE_HANDS_ASSETS = ';
  const start = corruptedHtml.indexOf(marker);
  if (start < 0) return null;
  const after = corruptedHtml.slice(start + marker.length);
  if (!after.startsWith('{')) return null;
  let depth = 0;
  let end = -1;
  for (let i = 0; i < after.length; i++) {
    const ch = after[i];
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) {
        end = i;
        break;
      }
    }
  }
  if (end < 0) return null;
  const jsonText = after.slice(0, end + 1);
  try {
    const obj = JSON.parse(jsonText);
    if (obj && typeof obj === 'object' && Object.keys(obj).length > 0) {
      console.log(`Reused OFFLINE_HANDS_ASSETS from corrupted HTML (${Object.keys(obj).length} files)`);
      return obj;
    }
  } catch (_) {}
  return null;
}

async function buildOfflineHandsAssets(handsJsText, corruptedHtml) {
  const existing = extractOfflineHandsAssets(corruptedHtml);
  if (existing) return existing;

  const assets = {};
  const names = collectHandsAssetNames(handsJsText);
  console.log('Downloading MediaPipe hands assets...');
  for (const name of names) {
    try {
      const buf = await downloadBytes(HANDS_BASE_URL + name);
      assets[name] = toDataUrl(buf, name);
      console.log('  asset', name);
    } catch (err) {
      console.warn('  skip asset', name, '-', err.message);
    }
  }
  return assets;
}

function pngToDataUrl(filePath) {
  const buf = fs.readFileSync(filePath);
  return `"data:image/png;base64,${buf.toString('base64')}"`;
}

function buildPresetSampleLibrary() {
  const library = {};
  for (const { dir, pattern, group } of SAMPLE_GROUPS) {
    const folder = path.join(SAMPLES_ROOT, dir);
    if (!fs.existsSync(folder)) continue;
    const files = fs.readdirSync(folder)
      .filter((f) => pattern.test(f))
      .sort();
    if (!files.length) continue;
    library[group] = files.map((f) => pngToDataUrl(path.join(folder, f)));
    console.log(`  samples/${dir}: ${files.length} -> "${group}"`);
  }
  return library;
}

function serializePresetLibrary(library) {
  const groups = Object.keys(library);
  if (!groups.length) return '{}';
  const lines = ['{'];
  groups.forEach((group, gi) => {
    lines.push(`  '${group}': [`);
    const urls = library[group];
    urls.forEach((url, i) => {
      const comma = i < urls.length - 1 ? ',' : '';
      lines.push(`    ${url}${comma}`);
    });
    const groupComma = gi < groups.length - 1 ? ',' : '';
    lines.push(`  ]${groupComma}`);
  });
  lines.push('}');
  return lines.join('\n');
}

function patchAppJs(appJs, library, handsAssets) {
  let out = appJs;

  const libNeedle = 'const PRESET_SAMPLE_LIBRARY = {};';
  if (!out.includes(libNeedle)) {
    throw new Error('_app.js: PRESET_SAMPLE_LIBRARY placeholder not found');
  }
  out = out.replace(libNeedle, `const PRESET_SAMPLE_LIBRARY = ${serializePresetLibrary(library)};`);

  const handsNeedle = 'const OFFLINE_HANDS_ASSETS = {};';
  if (!out.includes(handsNeedle)) {
    throw new Error('_app.js: OFFLINE_HANDS_ASSETS placeholder not found');
  }
  out = out.replace(handsNeedle, `const OFFLINE_HANDS_ASSETS = ${JSON.stringify(handsAssets)};`);

  return out;
}

async function main() {
  const corruptedHtml = fs.existsSync(CORRUPTED_PATH) ? readText(CORRUPTED_PATH) : '';
  let headHtml = readHeadThroughScriptTag();
  headHtml = ensureImportProgressCss(headHtml);

  const libBlocks = await getLibBlocks(corruptedHtml);
  const handsJsText = libBlocks[3].replace(/^\/\*[\s\S]*?\*\/\s*/, '');

  console.log('Building PRESET_SAMPLE_LIBRARY from samples/...');
  const library = buildPresetSampleLibrary();

  const handsAssets = await buildOfflineHandsAssets(handsJsText, corruptedHtml);

  const appJs = patchAppJs(readText(APP_PATH), library, handsAssets);

  const parts = [headHtml];
  for (const block of libBlocks) {
    parts.push('\n', block, '\n</script>\n<script>');
  }
  parts.push('\n', appJs, '\n</script>\n</body>\n</html>\n');

  fs.writeFileSync(OUT_PATH, parts.join(''), 'utf8');

  const stats = {
    outLines: fs.readFileSync(OUT_PATH, 'utf8').split('\n').length,
    appLines: readText(APP_PATH).split('\n').length,
    groups: Object.keys(library),
    handsAssets: Object.keys(handsAssets).length
  };
  console.log('Wrote', OUT_PATH);
  console.log('  HTML lines:', stats.outLines);
  console.log('  _app.js lines:', stats.appLines);
  console.log('  preset groups:', stats.groups.length ? stats.groups.join(', ') : '(none)');
  console.log('  hands assets:', stats.handsAssets);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
