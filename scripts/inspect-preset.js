const fs = require('fs');
const path = require('path');
const htmlPath = path.join(__dirname, '..', 'hand-pose-classification-offline.html');
const html = fs.readFileSync(htmlPath, 'utf8');

const libStart = html.indexOf('const PRESET_SAMPLE_LIBRARY = ');
const libEnd = html.indexOf('\nconst PRESET_SAMPLE_DATA_URL_INDEX');
const libChunk = html.slice(libStart, libEnd);
const libMatch = libChunk.match(/const PRESET_SAMPLE_LIBRARY = (\{[\s\S]*\});/);
if (!libMatch) {
  console.error('PRESET_SAMPLE_LIBRARY not found');
  process.exit(1);
}
const lib = eval('(' + libMatch[1] + ')');
console.log('Groups:', Object.keys(lib));
for (const [k, v] of Object.entries(lib)) {
  const first = v[0] || '';
  console.log(`  ${k}: ${v.length} images, first=${first.slice(0, 60)}...`);
}

const clsMatch = html.match(/const DEFAULT_CLASSES = (\[[\s\S]*?\]);/);
if (clsMatch) {
  const classes = eval('(' + clsMatch[1] + ')');
  console.log('DEFAULT_CLASSES:', classes.map(c => c.name));
}

const idxStart = html.indexOf('const PRESET_SAMPLE_DATA_URL_INDEX = ');
const idxEnd = html.indexOf('\n', idxStart + 500);
const idxLine = html.slice(idxStart, html.indexOf(';\n', idxStart) + 1);
const idxMatch = idxLine.match(/const PRESET_SAMPLE_DATA_URL_INDEX = (\{[\s\S]*\});/);
if (idxMatch) {
  const idx = eval('(' + idxMatch[1] + ')');
  console.log('INDEX keys sample:', Object.keys(idx).slice(0, 5));
  console.log('INDEX total keys:', Object.keys(idx).length);
}
