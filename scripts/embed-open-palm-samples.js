const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const htmlPath = path.join(root, 'hand-pose-classification-offline.html');
const samplesDir = path.join(root, 'samples', 'open-palm');
const groupName = '张开手掌';

const files = fs.readdirSync(samplesDir)
  .filter((f) => /^hand_\d+_.*\.png$/i.test(f))
  .sort();

if (!files.length) {
  console.error('No hand_*.png files in', samplesDir);
  process.exit(1);
}

const dataUrls = files.map((file) => {
  const buf = fs.readFileSync(path.join(samplesDir, file));
  return `"data:image/png;base64,${buf.toString('base64')}"`;
});

let html = fs.readFileSync(htmlPath, 'utf8');

const libMarker = "const PRESET_SAMPLE_LIBRARY = ";
const libStart = html.indexOf(libMarker);
if (libStart < 0) throw new Error('PRESET_SAMPLE_LIBRARY not found');

const libEnd = html.indexOf('\nconst PRESET_SAMPLE_DATA_URL_INDEX', libStart);
if (libEnd < 0) throw new Error('PRESET_SAMPLE_DATA_URL_INDEX marker not found');

const libChunk = html.slice(libStart, libEnd);
const groupBlock = `  '${groupName}': [\n    ${dataUrls.join(',\n    ')}\n  ]`;

let newLibChunk;
if (libChunk.includes(`'${groupName}':`)) {
  newLibChunk = libChunk.replace(
    new RegExp(`  '${groupName}': \\[[\\s\\S]*?\\n  \\]`),
    groupBlock
  );
  console.log(`Updated existing group "${groupName}" with ${files.length} images`);
} else {
  newLibChunk = libChunk.replace(/\n\};\s*$/, `,\n${groupBlock}\n};`);
  console.log(`Added group "${groupName}" with ${files.length} images`);
}

html = html.slice(0, libStart) + newLibChunk + html.slice(libEnd);

fs.writeFileSync(htmlPath, html, 'utf8');
console.log('Saved', htmlPath);
console.log('Files:', files.join(', '));
