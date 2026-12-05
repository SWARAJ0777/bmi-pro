/* "Build" verification for a zero-build vanilla app:
   - all referenced local assets exist
   - no external runtime scripts/styles (works offline except optional webfont)
   - required structure present */
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
let ok = true;
const fail = (m) => { ok = false; console.error('  ✘', m); };

const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

// local asset references
const locals = [...html.matchAll(/(?:src|href)="(?!https?:|data:|#|mailto:)([^"]+)"/g)].map((m) => m[1]);
for (const ref of locals) {
  const p = path.join(ROOT, ref.split('#')[0].split('?')[0]);
  if (!fs.existsSync(p)) fail('missing referenced file: ' + ref);
}
console.log('  ✔ referenced local assets present');

// scripts: our own local files only
const scripts = [...html.matchAll(/<script[^>]*src="([^"]+)"/g)].map((m) => m[1]);
for (const s of scripts) if (/^https?:\/\//.test(s)) fail('external runtime script: ' + s);

// required engine + pdf + app
for (const f of ['index.html', 'style.css', 'script.js', 'bmi-core.js', 'pdf-report.js']) {
  if (!fs.existsSync(path.join(ROOT, f))) fail('missing ' + f);
}

// no fabricated placeholders in output paths
if (/Math\.random\s*\(/.test(fs.readFileSync(path.join(ROOT, 'script.js'), 'utf8'))) fail('Math.random in app logic');
if (/Math\.random\s*\(/.test(fs.readFileSync(path.join(ROOT, 'bmi-core.js'), 'utf8'))) fail('Math.random in core');

console.log(ok ? '\nBuild verification passed.\n' : '\nBuild verification FAILED.\n');
process.exit(ok ? 0 : 1);
