/* BMI Pro — PDF report generator tests (structure + real text extraction).
   Run: node tests/pdf.test.js   (uses pdf-parse devDependency for verification) */
'use strict';
const { buildBmiReportPdf, toAscii, pdfEscape } = require('../pdf-report.js');
const core = require('../bmi-core.js');

let passed = 0, failed = 0; const results = [];
function check(cond, label) { if (cond) { passed++; results.push('  PASS ' + label); } else { failed++; results.push('  FAIL ' + label); } }

const sample = { name:'Alex Smith', age:34, unit:'metric', heightDisplay:'175 cm', weightDisplay:'70 kg', heightCm:175, weightKg:70, bmi:70/1.75/1.75, categoryKey:'normal', categoryLabel:'Normal weight', categoryRange:'18.5 - 24.9', healthyWeightLowKg:18.5*1.75*1.75, healthyWeightHighKg:24.9*1.75*1.75, interpretation:core.interpretationFor('normal'), generatedAt:'Wed Dec 03 2026 10:00:00 GMT+0000' };

(async () => {
  const buf = Buffer.from(buildBmiReportPdf(sample));
  const s = buf.toString('latin1');

  /* structure */
  check(s.startsWith('%PDF-1.4'), 'starts with %PDF header');
  check(s.trimEnd().endsWith('%%EOF'), 'ends with %%EOF');
  check(s.includes('/Type /Catalog') && s.includes('/Type /Pages') && s.includes('/Type /Page'), 'Catalog/Pages/Page objects');
  check(s.includes('/BaseFont /Helvetica') && s.includes('/BaseFont /Helvetica-Bold'), 'standard fonts');
  check(s.includes('/MediaBox [0 0'), 'A4 MediaBox');
  const sx = s.match(/startxref\s+(\d+)\s+%%EOF/);
  check(sx && s.slice(Number(sx[1]), Number(sx[1]) + 4) === 'xref', 'startxref points to xref');
  const xrefSection = s.slice(Number(sx[1])).match(/xref\s+0\s+(\d+)\s+([\s\S]*?)trailer/);
  const count = Number(xrefSection[1]);
  const entries = xrefSection[2].trim().split(/\n/);
  let offsetsOk = entries.length === count;
  for (let n = 1; n < count; n++) { const off = Number(entries[n].slice(0, 10)); if (!s.slice(off).startsWith(n + ' 0 obj')) offsetsOk = false; }
  check(offsetsOk, 'xref offsets correct');
  const m = s.match(/\/Length (\d+)\s*>>\s*stream\n([\s\S]*?)\nendstream/);
  check(m && Number(m[1]) === m[2].length, '/Length matches stream');
  let asciiOnly = true; for (const ch of m[2]) if (ch.charCodeAt(0) > 126) asciiOnly = false;
  check(asciiOnly, 'stream pure ASCII');
  let nulCount = 0; for (let i = 0; i < buf.length; i++) if (buf[i] === 0) nulCount++;
  check(nulCount === 0, 'no NUL bytes');

  /* sanitization */
  check(pdfEscape('a(b)c\\d') === 'a\\(b\\)c\\\\d', 'escapes ( ) backslash');
  check(toAscii('kg/m2') === 'kg/m2', 'ascii passthrough');
  check(toAscii('m2') === 'm2', 'ascii passthrough 2');

  /* real text extraction */
  const pdfParse = require('pdf-parse');
  const data = await pdfParse(buf);
  const t = data.text;
  const tNorm = t.replace(/\s+/g, ' '); // undo PDF line-wrapping for phrase checks
  const has = (str, label) => check(tNorm.includes(str), 'PDF contains ' + label);
  has('BMI Report', 'title'); has('Alex Smith', 'name'); has('34 years', 'age');
  has('175 cm', 'height'); has('70 kg', 'weight'); has('22.86', 'BMI'); has('kg/m2', 'unit');
  has('Normal weight', 'classification'); has('18.5 - 24.9', 'healthy range');
  has('56.7', 'healthy weight low'); has('76.3', 'healthy weight high');
  has('BMI = weight(kg) / height(m)^2', 'formula'); has('Wed Dec 03 2026', 'date');
  has('not a medical diagnosis', 'disclaimer'); has('not intended for children or teenagers', 'children note');
  has('screening measure', 'screening'); 
  check(!/undefined|NaN|null|Infinity/.test(t), 'no undefined/NaN/null leaked');
  check(data.numpages === 1, 'single page');

  // pdf-parse v1.1.4 caches documents in-process; verify subsequent reports on the RAW pdf bytes
  const anonRaw = Buffer.from(buildBmiReportPdf({ ...sample, name: null, age: null })).toString('latin1');
  check(anonRaw.includes('Not provided'), 'Not provided when absent'); check(!anonRaw.includes('Alex Smith'), 'no fabricated name');

  const impRaw = Buffer.from(buildBmiReportPdf({ ...sample, unit:'imperial', heightDisplay:'5 ft 9 in', weightDisplay:'154.3 lbs', heightCm:175.26, weightKg:70, bmi:sample.bmi })).toString('latin1');
  check(impRaw.includes('Imperial'), 'imperial'); check(impRaw.includes('5 ft 9 in'), 'imp height'); check(impRaw.includes('154.3 lbs'), 'imp weight');

  console.log(results.join('\n'));
  console.log('\n' + passed + ' passed, ' + failed + ' failed\n');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('SUITE CRASH:', e); process.exit(2); });
