const fs = require('fs');
const path = require('path');

const htmlPath = path.join(__dirname, '..', 'hand-pose-classification-offline.html');
const html = fs.readFileSync(htmlPath, 'utf8');

console.log('size', html.length);
console.log('ends with </html>', html.trimEnd().endsWith('</html>'));

const s = html.indexOf('const PRESET_SAMPLE_LIBRARY');
let depth = 0;
let i = s;
for (; i < html.length; i++) {
  if (html[i] === '{') depth++;
  else if (html[i] === '}') {
    depth--;
    if (depth === 0) {
      i++;
      break;
    }
  }
}
const libStr = html.slice(s, i);
const keys = [...libStr.matchAll(/^\s*'([^']+)':\s*\[/gm)].map((m) => m[1]);
console.log('groups:', keys.join(', '));
keys.forEach((k) => {
  const re = new RegExp(`'${k.replace(/'/g, "\\'")}':\\s*\\[([\\s\\S]*?)\\n  \\]`);
  const m = libStr.match(re);
  const n = m ? (m[1].match(/data:image/g) || []).length : 0;
  console.log(`  ${k}: ${n} images`);
});

const cm = html.match(/let classes = (\[[\s\S]*?\]);/);
if (cm) console.log('classes:', eval(cm[1]).map((c) => c.name).join(', '));
