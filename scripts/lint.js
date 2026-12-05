/* Simple, dependency-free lint: syntax-check all JS + sanity-check HTML wiring. */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
let ok = true;

const jsFiles = ['bmi-core.js', 'pdf-report.js', 'script.js', 'tests/bmi.test.js', 'tests/core.test.js', 'tests/pdf.test.js', 'scripts/lint.js', 'scripts/verify-build.js'];
for (const f of jsFiles) {
  const p = path.join(ROOT, f);
  if (!fs.existsSync(p)) continue;
  try { execFileSync(process.execPath, ['--check', p], { stdio: 'pipe' }); console.log('  ✔ syntax ok:', f); }
  catch (e) { ok = false; console.error('  ✘ syntax error in', f, '\n', e.stderr ? e.stderr.toString() : e.message); }
}

// HTML sanity
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const ids = [...html.matchAll(/id="([^"]+)"/g)].map((m) => m[1]);
const dupes = ids.filter((id, i) => ids.indexOf(id) !== i);
if (dupes.length) { ok = false; console.error('  ✘ duplicate ids:', dupes); } else console.log('  ✔ no duplicate ids');

// every id referenced in script.js getElementById exists
const appJs = fs.readFileSync(path.join(ROOT, 'script.js'), 'utf8');
const refs = [...appJs.matchAll(/\$\('([^']+)'\)/g)].map((m) => m[1]);
const missing = refs.filter((id) => !ids.includes(id));
if (missing.length) { ok = false; console.error('  ✘ script references missing ids:', [...new Set(missing)]); } else console.log('  ✔ all getElementById refs exist');

// script order: core before pdf before app
const iCore = html.indexOf('src="bmi-core.js"');
const iPdf = html.indexOf('src="pdf-report.js"');
const iApp = html.indexOf('src="script.js"');
if (!(iCore !== -1 && iPdf !== -1 && iApp !== -1 && iCore < iPdf && iPdf < iApp)) { ok = false; console.error('  ✘ script include order wrong'); } else console.log('  ✔ script include order');

console.log(ok ? '\nLint passed.\n' : '\nLint FAILED.\n');
process.exit(ok ? 0 : 1);
