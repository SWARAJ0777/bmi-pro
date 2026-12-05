/* Temporary real-browser verification (Playwright + Chromium). Not part of the shipped app. */
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const PORT = 8123;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };

const server = http.createServer((req, res) => {
  let p = decodeURIComponent((req.url || '/').split('?')[0]);
  if (p === '/') p = '/index.html';
  const file = path.join(ROOT, p);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.statusCode = 404; res.end('nf'); return; }
  res.setHeader('Content-Type', TYPES[path.extname(file)] || 'text/plain');
  fs.createReadStream(file).pipe(res);
});

let passed = 0, failed = 0;
function check(cond, label) { if (cond) { passed++; console.log('  PASS', label); } else { failed++; console.log('  FAIL', label); } }

(async () => {
  await new Promise((r) => server.listen(PORT, r));
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const consoleErrors = [];
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  page.on('pageerror', (e) => consoleErrors.push('pageerror: ' + e.message));

  const base = `http://127.0.0.1:${PORT}/index.html`;
  await page.goto(base, { waitUntil: 'networkidle' });

  /* render + title */
  check((await page.title()).includes('BMI'), 'page title');
  check(await page.locator('#bmiForm').count() === 1, 'form rendered');

  /* metric accuracy + auto-update */
  await page.fill('#heightInput', '175');
  await page.fill('#weightInput', '70');
  await page.waitForTimeout(150);
  check((await page.textContent('#gaugeValue')).trim() === '22.86', 'auto-update BMI 22.86');
  check((await page.textContent('#bmiCategoryLabel')).trim() === 'Normal weight', 'classification Normal weight');
  check((await page.textContent('#enteredHeight')).includes('175'), 'entered height');
  check((await page.textContent('#enteredWeight')).includes('70'), 'entered weight');
  check((await page.textContent('#healthyWeightRange')).includes('56.7'), 'healthy weight range');

  /* Calculate commits + no console error */
  await page.click('#calculateBtn');
  await page.waitForTimeout(150);
  const histLen = await page.evaluate(() => JSON.parse(localStorage.getItem('bmi-history') || '[]').length);
  check(histLen === 1, 'Calculate commits history');

  /* unit switching round trip */
  await page.click('#unitImperial');
  await page.waitForTimeout(150);
  const lb = parseFloat(await page.inputValue('#weightInput'));
  const ft = parseFloat(await page.inputValue('#feetInput'));
  check(Math.abs(lb - 154.32) < 0.2, 'kg→lbs on switch');
  check(ft === 5, 'cm→ft populated');
  check(Math.abs(parseFloat(await page.textContent('#gaugeValue')) - 22.86) < 0.05, 'BMI stable across units');
  await page.click('#unitMetric'); await page.waitForTimeout(150);
  check(Math.abs(parseFloat(await page.inputValue('#heightInput')) - 175) < 0.5, 'ft→cm restored');

  /* invalid input */
  await page.fill('#weightInput', '0'); await page.waitForTimeout(100);
  check(await page.locator('#resultContent').isHidden(), 'zero weight hides result');
  check(await page.locator('.field-error:not([hidden])').count() >= 1, 'error message shown');
  // restore exact, unrounded inputs for PDF accuracy
  await page.fill('#heightInput', '175'); await page.fill('#weightInput', '70'); await page.waitForTimeout(100);
  check((await page.textContent('#gaugeValue')).trim() === '22.86', 'restored 22.86 before PDF');

  /* PDF download */
  await page.fill('#nameInput', 'Alex Smith'); await page.fill('#ageInput', '34'); await page.waitForTimeout(100);
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#downloadReportBtn')]);
  const tmp = path.join(os.tmpdir(), 'e2e-report.pdf');
  await download.saveAs(tmp);
  const pdf = fs.readFileSync(tmp);
  const pdfText = pdf.toString('latin1');
  check(pdf.slice(0, 4).toString('latin1') === '%PDF', 'downloaded .pdf file');
  check((download.suggestedFilename() || '').endsWith('.pdf'), 'suggested .pdf name');
  check(pdfText.includes('Alex Smith'), 'PDF has real name');
  check(pdfText.includes('22.86'), 'PDF has accurate BMI');
  check(pdfText.includes('34 years'), 'PDF has age');
  check(pdfText.includes('not a medical diagnosis'), 'PDF disclaimer');

  /* name/age not persisted */
  const stored = await page.evaluate(() => JSON.stringify(localStorage));
  check(!stored.includes('Alex Smith'), 'name not persisted');

  /* responsiveness: no horizontal overflow at many widths */
  for (const width of [1440, 1024, 768, 430, 390, 360, 320]) {
    await page.setViewportSize({ width, height: 800 });
    await page.waitForTimeout(120);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    check(overflow <= 1, `no horizontal overflow @ ${width}px (overflow=${overflow})`);
  }

  /* dark theme */
  await page.setViewportSize({ width: 1000, height: 800 });
  await page.click('#themeToggle'); await page.waitForTimeout(100);
  check((await page.getAttribute('html', 'data-theme')) === 'dark', 'dark theme toggles');

  /* reset */
  await page.click('#resetBtn'); await page.waitForTimeout(100);
  check((await page.inputValue('#weightInput')) === '', 'reset clears weight');
  check((await page.inputValue('#nameInput')) === '', 'reset clears name');
  check(await page.locator('#resultPlaceholder').isVisible(), 'reset shows placeholder');

  /* console cleanliness */
  check(consoleErrors.length === 0, `no console/page errors (${consoleErrors.length}${consoleErrors.length ? ': ' + consoleErrors.join(' | ') : ''})`);

  await browser.close();
  server.close();
  console.log(`\nE2E: ${passed} passed, ${failed} failed\n`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('E2E CRASH', e); server.close(); process.exit(2); });
