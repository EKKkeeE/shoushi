const path = require('path');
const { execFileSync } = require('child_process');

const root = path.join(__dirname, '..');
const samplesDir = path.join(root, 'samples', 'fist');
const buildScript = path.join(__dirname, 'build-offline-html.js');

const files = require('fs').readdirSync(samplesDir)
  .filter((f) => /^fist-\d+\.png$/i.test(f))
  .sort();

if (!files.length) {
  console.error('No fist-*.png files in', samplesDir);
  process.exit(1);
}

console.log(`Found ${files.length} fist samples, rebuilding offline HTML...`);
execFileSync(process.execPath, [buildScript], { stdio: 'inherit', cwd: root });
console.log('握拳 sample gallery updated in hand-pose-classification-offline.html');
console.log('Files:', files.join(', '));
