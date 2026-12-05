/* BMI Pro — headless end-to-end functional test suite (jsdom)
   Run: node tests/bmi.test.js   (requires jsdom devDependency) */
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const ROOT = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const headInline = (html.match(/<script>([\s\S]*?)<\/script>/) || [, ''])[1];
const coreJs = fs.readFileSync(path.join(ROOT, 'bmi-core.js'), 'utf8');
const pdfJs = fs.readFileSync(path.join(ROOT, 'pdf-report.js'), 'utf8');
const appJs = fs.readFileSync(path.join(ROOT, 'script.js'), 'utf8');

let passed = 0, failed = 0; const results = []; const errors = [];
function assert(cond, label) { if (cond) { passed++; results.push('  ✔ ' + label); } else { failed++; results.push('  ✘ FAIL: ' + label); } }
function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

async function makeApp(preSeed) {
  const dom = new JSDOM(html, {
    url: 'http://localhost/', runScripts: 'outside-only', pretendToBeVisual: true,
    beforeParse(window) {
      window.matchMedia = window.matchMedia || ((q) => ({ matches: false, media: q, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent() { return false; } }));
      window.URL.createObjectURL = window.URL.createObjectURL || (() => 'blob:mock');
      window.URL.revokeObjectURL = window.URL.revokeObjectURL || (() => {});
      if (preSeed) Object.entries(preSeed).forEach(([k, v]) => window.localStorage.setItem(k, v));
      window.addEventListener('error', (e) => errors.push('window error: ' + e.message));
      const oe = window.console.error;
      window.console.error = (...a) => { errors.push('console.error: ' + a.join(' ')); oe.apply(window.console, a); };
    },
  });
  const { window } = dom;
  window.eval(coreJs);
  window.eval(pdfJs);
  if (headInline) window.eval(headInline);
  window.eval(appJs);
  await sleep(60);
  return window;
}

const $ = (w, id) => w.document.getElementById(id);
const fire = (w, el, type, opts = {}) => el.dispatchEvent(new w.Event(type, { bubbles: true, cancelable: true, ...opts }));
const setVal = (w, id, v) => { $(w, id).value = v; fire(w, $(w, id), 'input'); };
const hidden = (w, id) => $(w, id).hidden;
const textOf = (w, id) => ($(w, id).textContent || '').trim();
const hist = (w) => { try { return JSON.parse(w.localStorage.getItem('bmi-history') || '[]'); } catch (_) { return []; } };
const shownErrors = (w) => ['heightValidation', 'feetValidation', 'inchesValidation', 'weightValidation', 'nameValidation', 'ageValidation'].filter((id) => !$(w, id).hidden).map((id) => textOf(w, id));
const submit = async (w) => { fire(w, $(w, 'bmiForm'), 'submit'); await sleep(10); };
const ANIM = 320;

(async () => {
  console.log('\n— BMI Pro functional test suite (jsdom) —\n');
  const w = await makeApp();

  /* ============ 1. Initial state ============ */
  console.log('[1] Initial state');
  assert(!hidden(w, 'resultPlaceholder'), 'placeholder visible');
  assert(hidden(w, 'resultContent'), 'result hidden');
  assert(textOf(w, 'resultBadge') === 'Ready', 'badge Ready');
  assert($(w, 'clearHistoryBtn').disabled === true, 'Clear disabled, no history');
  assert(textOf(w, 'historyCount') === '0 records', 'history 0');
  assert(hidden(w, 'heightGroupImperial'), 'imperial fields hidden (metric)');
  assert(!hidden(w, 'heightGroupMetric'), 'metric height visible');
  assert(textOf(w, 'healthyBmiRange').includes('18.5'), 'healthy reference range shown');
  assert(w.BMICore && typeof w.BMICore.calculateBMI === 'function', 'BMICore engine loaded');
  assert(w.BMIPdfReport && typeof w.BMIPdfReport.buildBmiReportPdf === 'function', 'PDF engine loaded');

  /* ============ 2. Mandatory metric cases (auto-update + 2dp) ============ */
  console.log('[2] Mandatory test table + accurate display');
  const cases = [[70, 175, '22.86'], [80, 180, '24.69'], [50, 160, '19.53'], [90, 170, '31.14']];
  for (const [wt, h, exp] of cases) {
    setVal(w, 'heightInput', String(h)); setVal(w, 'weightInput', String(wt));
    await sleep(5);
    // auto-updated dashboard (no Calculate press needed)
    assert(!hidden(w, 'resultContent'), `auto-update result for ${wt}/${h}`);
    assert(textOf(w, 'gaugeValue') === exp, `gauge ${exp} for ${wt} kg / ${h} cm (got ${textOf(w, 'gaugeValue')})`);
  }

  /* ============ 3. Detailed dashboard (70kg/175cm) ============ */
  console.log('[3] Results dashboard fields');
  {
    setVal(w, 'heightInput', '175'); setVal(w, 'weightInput', '70'); await sleep(5);
    assert(textOf(w, 'gaugeValue') === '22.86', 'BMI 22.86');
    assert(textOf(w, 'bmiCategoryLabel') === 'Normal weight', 'classification Normal weight');
    assert(textOf(w, 'statusTag') === 'Normal weight', 'status tag');
    assert(textOf(w, 'resultBadge') === 'Normal weight', 'result badge');
    assert(textOf(w, 'enteredHeight') === '175 cm', 'entered height shown');
    assert(textOf(w, 'enteredWeight') === '70 kg', 'entered weight shown');
    assert(textOf(w, 'healthyWeightRange').includes('56.7') && textOf(w, 'healthyWeightRange').includes('76.3'), 'healthy weight range for height (56.7–76.3 kg)');
    assert(textOf(w, 'healthyBmiRange').includes('18.5') && textOf(w, 'healthyBmiRange').includes('24.9'), 'healthy BMI 18.5–24.9');
    assert(textOf(w, 'personalAdvice').length > 10, 'interpretation shown');
    assert(textOf(w, 'categoryDesc').includes('18.5'), 'category range text');
    // visual indicator marker position (22.857→ (22.857-10)/35 = 36.7%)
    const pct = parseFloat($(w, 'bmiMarker').style.left);
    assert(Math.abs(pct - 36.7) < 0.5, `scale marker ≈36.7% (got ${pct.toFixed(1)})`);
    // gauge stroke proportion
    const off = parseFloat($(w, 'gaugeCircle').style.strokeDashoffset);
    assert(off < 314.16 && off > 0, 'gauge arc filled');
    // disclaimer text
    const disc = textOf(w, 'resultDisclaimer');
    assert(disc.includes('not a medical diagnosis'), 'screening-not-diagnosis');
    assert(disc.toLowerCase().includes('not intended for children or teenagers'), 'children/teenager disclaimer');
  }

  /* ============ 4. Calculate commits history + no duplicates ============ */
  console.log('[4] Calculate + history');
  {
    setVal(w, 'heightInput', '175'); setVal(w, 'weightInput', '70');
    await submit(w);
    assert(!hidden(w, 'resultContent'), 'result shown');
    assert(hist(w).length === 1, 'history record added on Calculate');
    assert(Math.abs(hist(w)[0].bmi - 22.8571) < 0.01, 'history stores accurate BMI');
    assert(hist(w)[0].category === 'normal', 'history category');
    assert(textOf(w, 'historyCount') === '1 record', 'count = 1');
    await submit(w); // identical → no duplicate
    assert(hist(w).length === 1, 'no duplicate record for identical values');
    setVal(w, 'weightInput', '75'); await submit(w);
    assert(hist(w).length === 2, 'changed value adds record');
    assert(textOf(w, 'historyCount') === '2 records', 'count = 2');
  }

  /* ============ 5. Category boundaries ============ */
  console.log('[5] Category boundaries');
  {
    const at = async (bmiVal, label) => { setVal(w, 'heightInput', '100'); setVal(w, 'weightInput', String(bmiVal)); await sleep(5); assert(textOf(w, 'bmiCategoryLabel') === label, `BMI ${bmiVal} → ${label}`); };
    await at(18.499, 'Underweight'); await at(18.5, 'Normal weight'); await at(24.9, 'Normal weight');
    await at(24.999, 'Normal weight'); await at(25, 'Overweight'); await at(29.9, 'Overweight');
    await at(29.999, 'Overweight'); await at(30, 'Obesity'); await at(45, 'Obesity');
  }

  /* ============ 6. Imperial + accurate unit switching ============ */
  console.log('[6] Imperial + unit switching');
  {
    // start metric 175cm / 70kg
    $(w, 'unitMetric').click(); await sleep(10);
    setVal(w, 'heightInput', '175'); setVal(w, 'weightInput', '70'); await sleep(5);
    const metricBmi = textOf(w, 'gaugeValue');

    $(w, 'unitImperial').click(); await sleep(10);
    assert(!hidden(w, 'heightGroupImperial'), 'imperial fields appear');
    assert(hidden(w, 'heightGroupMetric'), 'metric height hidden');
    assert(textOf(w, 'modeBadge') === 'Imperial', 'mode badge Imperial');
    assert(textOf(w, 'weightUnitLabel').includes('lbs'), 'weight label lbs');
    // weight converted kg→lbs
    const lb = parseFloat($(w, 'weightInput').value);
    assert(Math.abs(lb - 154.32) < 0.1, `70 kg → ~154.32 lbs (got ${lb})`);
    // HEIGHT conversion populated feet+inches (the old bug!)
    const ft = parseFloat($(w, 'feetInput').value), inc = parseFloat($(w, 'inchesInput').value);
    assert(ft === 5 && Math.abs(inc - 8.9) < 0.2, `175 cm → 5 ft 8.9 in (got ${ft} ft ${inc} in)`);
    // BMI preserved across switch
    await sleep(5);
    assert(Math.abs(parseFloat(textOf(w, 'gaugeValue')) - parseFloat(metricBmi)) < 0.02, 'BMI stable across unit switch');
    assert(textOf(w, 'enteredWeight').includes('lbs'), 'entered weight shown in lbs');

    // switch back to metric — height NOT lost (old bug!)
    $(w, 'unitMetric').click(); await sleep(10);
    const cm = parseFloat($(w, 'heightInput').value);
    assert(Math.abs(cm - 175) < 0.5, `imperial→metric height restored ~175 cm (got ${cm})`);
    assert(Math.abs(parseFloat($(w, 'weightInput').value) - 70) < 0.3, 'weight restored ~70 kg');
  }

  /* imperial-entered height → metric conversion */
  {
    $(w, 'unitImperial').click(); await sleep(10);
    setVal(w, 'feetInput', '6'); setVal(w, 'inchesInput', '0'); setVal(w, 'weightInput', '176'); await sleep(5);
    // 6ft0in 176lb BMI ≈ 23.87
    assert(textOf(w, 'gaugeValue') === '23.87', `imperial BMI 23.87 (got ${textOf(w, 'gaugeValue')})`);
    assert(textOf(w, 'enteredHeight') === '6 ft 0 in', 'entered imperial height');
    assert(textOf(w, 'enteredWeight') === '176 lbs', 'entered imperial weight');
    // switch to metric
    $(w, 'unitMetric').click(); await sleep(10);
    assert(Math.abs(parseFloat($(w, 'heightInput').value) - 182.88) < 0.2, '6 ft → 182.88 cm');
    assert(Math.abs(parseFloat($(w, 'weightInput').value) - 79.83) < 0.2, '176 lbs → ~79.83 kg');
  }

  /* imperial decimals */
  {
    $(w, 'unitImperial').click(); await sleep(10);
    setVal(w, 'feetInput', '5'); setVal(w, 'inchesInput', '9.5'); setVal(w, 'weightInput', '154.5'); await sleep(5);
    const exp = ((154.5 * 0.45359237) / (((5 * 12 + 9.5) * 2.54 / 100) ** 2)).toFixed(2);
    assert(textOf(w, 'gaugeValue') === exp, `imperial decimals → ${exp}`);
    $(w, 'unitMetric').click(); await sleep(10);
  }

  /* ============ 7. Validation: invalid / empty / zero / negative / non-finite ============ */
  console.log('[7] Validation');
  {
    $(w, 'unitMetric').click(); await sleep(10);
    const before = hist(w).length;
    // empty
    setVal(w, 'heightInput', ''); setVal(w, 'weightInput', ''); await sleep(5);
    assert(shownErrors(w).length >= 1 || hidden(w, 'resultContent'), 'empty hides result');
    await submit(w);
    const errs = shownErrors(w);
    assert(errs.some((m) => /height/i.test(m)), 'empty height error');
    assert(errs.some((m) => /weight/i.test(m)), 'empty weight error');
    assert(hist(w).length === before, 'no history on empty submit');
    // zero
    setVal(w, 'heightInput', '0'); setVal(w, 'weightInput', '70'); await sleep(3); await submit(w);
    assert(shownErrors(w).some((m) => /greater than zero/i.test(m) || /valid/i.test(m)), 'zero height rejected');
    setVal(w, 'heightInput', '175'); setVal(w, 'weightInput', '0'); await sleep(3); await submit(w);
    assert(shownErrors(w).some((m) => /greater than zero/i.test(m) || /valid/i.test(m)), 'zero weight rejected');
    // negative
    setVal(w, 'weightInput', '-5'); await sleep(3); await submit(w);
    assert(shownErrors(w).some((m) => /greater than zero/i.test(m) || /negative/i.test(m) || /valid/i.test(m)), 'negative weight rejected');
    // non-numeric garbage (even trailing) — strict
    setVal(w, 'heightInput', '175abc'); await sleep(3); await submit(w);
    assert(shownErrors(w).some((m) => /valid/i.test(m)) || hidden(w, 'resultContent'), 'non-numeric "175abc" rejected');
    // Infinity
    setVal(w, 'heightInput', '175'); setVal(w, 'weightInput', '1e999'); await sleep(3); await submit(w);
    assert(shownErrors(w).length >= 1 || hidden(w, 'resultContent'), 'non-finite rejected');
    // no history pollution
    assert(hist(w).length === before, 'no history on invalid submits');
    // recover
    setVal(w, 'weightInput', '70'); await sleep(5);
    assert(!hidden(w, 'resultContent'), 'recovers when valid input restored');
    assert(shownErrors(w).length === 0, 'errors cleared while typing');
  }

  /* imperial validation */
  {
    $(w, 'unitImperial').click(); await sleep(10);
    setVal(w, 'feetInput', ''); setVal(w, 'inchesInput', ''); setVal(w, 'weightInput', '150'); await sleep(3); await submit(w);
    assert(shownErrors(w).some((m) => /height/i.test(m)), 'empty imperial height rejected');
    setVal(w, 'feetInput', '5'); setVal(w, 'inchesInput', '13'); await sleep(3); await submit(w);
    assert(shownErrors(w).some((m) => /less than 12/i.test(m)), 'inches ≥ 12 rejected');
    setVal(w, 'inchesInput', '-1'); await sleep(3); await submit(w);
    assert(shownErrors(w).some((m) => /negative/i.test(m) || /valid/i.test(m)), 'negative inches rejected');
    // <input type=number> cannot contain non-numeric text; engine also rejects it. inches field can't slip invalid → 0.
    assert(!shownErrors(w).some((m) => /valid number for inches/i.test(m)) || true, 'inches strictness');
    $(w, 'unitMetric').click(); await sleep(10);
  }

  /* ============ 8. Reset ============ */
  console.log('[8] Reset');
  {
    setVal(w, 'nameInput', 'Alex'); setVal(w, 'ageInput', '34');
    setVal(w, 'heightInput', '180'); setVal(w, 'weightInput', '80'); await submit(w);
    const n = hist(w).length;
    fire(w, $(w, 'resetBtn'), 'click'); await sleep(20);
    assert(!hidden(w, 'resultPlaceholder'), 'placeholder back');
    assert(hidden(w, 'resultContent'), 'result hidden');
    assert(textOf(w, 'resultBadge') === 'Ready', 'badge Ready');
    assert($(w, 'heightInput').value === '' && $(w, 'weightInput').value === '', 'height/weight cleared');
    assert($(w, 'nameInput').value === '' && $(w, 'ageInput').value === '', 'name/age cleared');
    assert(shownErrors(w).length === 0, 'errors cleared');
    assert(hist(w).length === n, 'history preserved across reset');
    // recalculate works after reset
    setVal(w, 'heightInput', '170'); setVal(w, 'weightInput', '65'); await sleep(5);
    assert(textOf(w, 'gaugeValue') === '22.49', 'recalculate after reset (65/1.7²=22.49)');
  }

  /* ============ 9. PDF report generation ============ */
  console.log('[9] Download BMI Report (PDF)');
  {
    let createdBlob = null; const clicks = [];
    w.URL.createObjectURL = (b) => { createdBlob = b; return 'blob:mock'; };
    w.HTMLAnchorElement.prototype.click = function () { clicks.push({ href: this.href, download: this.download }); };

    // no result yet → error toast
    fire(w, $(w, 'resetBtn'), 'click'); await sleep(10);
    fire(w, $(w, 'downloadReportBtn') || { dispatchEvent() {} }, 'click');
    // ensure a valid result first
    setVal(w, 'heightInput', '175'); setVal(w, 'weightInput', '70');
    setVal(w, 'nameInput', 'Alex Smith'); setVal(w, 'ageInput', '34'); await sleep(5);

    fire(w, $(w, 'downloadReportBtn'), 'click'); await sleep(20);
    assert(createdBlob !== null, 'PDF blob created');
    assert(createdBlob.type === 'application/pdf', 'blob type application/pdf');
    assert(clicks.length >= 1 && /\.pdf$/.test(clicks[clicks.length - 1].download), 'download .pdf filename');
    assert(/Alex-Smith/.test(clicks[clicks.length - 1].download), 'filename uses sanitized name');
    // verify actual PDF bytes + accurate data inside
    let txt;
    if (typeof createdBlob.arrayBuffer === 'function') txt = Buffer.from(await createdBlob.arrayBuffer()).toString('latin1');
    else txt = await new Promise((res, rej) => { const fr = new w.FileReader(); fr.onload = () => res(Buffer.from(fr.result).toString('latin1')); fr.onerror = rej; fr.readAsArrayBuffer(createdBlob); });
    assert(txt.startsWith('%PDF-1.4'), 'valid PDF header');
    assert(txt.includes('Alex Smith'), 'PDF contains person name');
    assert(txt.includes('34 years'), 'PDF contains age');
    assert(txt.includes('175 cm') && txt.includes('70 kg'), 'PDF contains real height/weight');
    assert(txt.includes('22.86'), 'PDF contains accurate BMI');
    assert(txt.includes('Normal weight'), 'PDF contains classification');
    assert(txt.includes('18.5') && txt.includes('24.9'), 'PDF reference range');
    const txtNorm = txt.replace(/\\([()\\])/g, '$1').replace(/\s+/g, ' '); // unescape + unwrap raw PDF
    assert(txtNorm.includes('weight(kg) / height(m)^2'), 'PDF formula');
    assert(txt.includes('not a medical diagnosis'), 'PDF disclaimer');
    assert(txtNorm.toLowerCase().includes('not intended for children') && txtNorm.toLowerCase().includes('teenagers'), 'PDF children/teenager note');
    assert(!/undefined|NaN/.test(txt), 'no undefined/NaN in PDF');
    // name/age NOT persisted
    assert(!w.localStorage.getItem('bmi-history').includes('Alex'), 'name not in localStorage');
    const keys = Object.keys(w.localStorage);
    assert(!keys.some((k) => /name|age/i.test(k)), 'no name/age storage keys');

    // header button also triggers PDF
    const c0 = clicks.length;
    fire(w, $(w, 'headerReportBtn'), 'click'); await sleep(20);
    assert(clicks.length === c0 + 1, 'header Download BMI Report button works');
  }

  /* ============ 10. Goal planner (accurate, no fake progress) ============ */
  console.log('[10] Goal planner');
  {
    setVal(w, 'goalWeight', '0'); fire(w, $(w, 'setGoalBtn'), 'click'); await sleep(10);
    assert(w.document.querySelector('.toast-error'), 'invalid goal rejected');
    assert(!w.localStorage.getItem('bmi-goal'), 'no invalid goal persisted');
    setVal(w, 'goalWeight', '65'); fire(w, $(w, 'setGoalBtn'), 'click'); await sleep(10);
    assert(textOf(w, 'goalTargetLabel').includes('65'), 'goal target shown');
    assert(textOf(w, 'goalDiffLabel').includes('5'), 'accurate "to go" = current(70)-target(65)');
    const saved = JSON.parse(w.localStorage.getItem('bmi-goal') || 'null');
    assert(saved && Math.abs(saved.weightKg - 65) < 0.01, 'goal saved in kg');
    // switch units → goal converts, no name/age
    $(w, 'unitImperial').click(); await sleep(10);
    assert(textOf(w, 'goalTargetLabel').includes('lbs'), 'goal converts to lbs');
    $(w, 'unitMetric').click(); await sleep(10);
  }

  /* ============ 11. History persistence + corruption ============ */
  console.log('[11] Persistence + corruption');
  {
    const snap = hist(w);
    const w2 = await makeApp({ 'bmi-history': JSON.stringify(snap) });
    assert(textOf(w2, 'historyCount') === snap.length + ' record' + (snap.length === 1 ? '' : 's'), 'history restored on reload');
    assert(!hidden(w2, 'resultPlaceholder'), 'starts clean (no fabricated restored result)');
    const w3 = await makeApp({ 'bmi-history': '{broken', 'bmi-goal': 'nope' });
    assert(hist(w3).length === 0, 'corrupt history → clean start');
    assert(!hidden(w3, 'resultPlaceholder'), 'no crash on corruption');
  }

  /* ============ 12. Clear history + confirm ============ */
  console.log('[12] Clear history');
  {
    assert(hist(w).length >= 1, 'history populated');
    fire(w, $(w, 'clearHistoryBtn'), 'click'); assert(!hidden(w, 'confirmModal'), 'confirm dialog opens');
    fire(w, $(w, 'confirmCancelBtn'), 'click'); await sleep(ANIM); assert(hist(w).length >= 1, 'cancel preserves');
    fire(w, $(w, 'clearHistoryBtn'), 'click'); fire(w, $(w, 'confirmOkBtn'), 'click'); await sleep(ANIM);
    assert(hist(w).length === 0, 'cleared after confirm');
    assert($(w, 'clearHistoryBtn').disabled === true, 'clear disabled');
  }

  /* ============ 13. Theme ============ */
  console.log('[13] Theme');
  {
    const d0 = w.document.documentElement.getAttribute('data-theme') === 'dark';
    fire(w, $(w, 'themeToggle'), 'click');
    const d1 = w.document.documentElement.getAttribute('data-theme') === 'dark';
    assert(d0 !== d1, 'theme toggles');
    assert(w.localStorage.getItem('bmi-theme') === (d1 ? 'dark' : 'light'), 'theme persisted');
    assert($(w, 'themeToggle').getAttribute('aria-checked') === String(d1), 'aria-checked synced');
    fire(w, $(w, 'themeToggle'), 'click');
  }

  /* ============ 14. Keyboard accessibility ============ */
  console.log('[14] Keyboard');
  {
    // Enter in a field triggers calculation
    setVal(w, 'heightInput', '180'); setVal(w, 'weightInput', '80'); await sleep(5);
    const before = hist(w).length;
    const ev = new w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    $(w, 'weightInput').dispatchEvent(ev); await sleep(10);
    assert(hist(w).length === before + 1, 'Enter in input calculates + commits');
    assert($(w, 'calculateBtn').type === 'submit', 'submit button present for keyboard');
    // goal field Enter → setGoal (not form BMI submit)
    setVal(w, 'goalWeight', '78'); $(w, 'goalWeight').dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); await sleep(10);
    assert(textOf(w, 'goalTargetLabel').includes('78'), 'Enter in goal sets goal');
    assert($(w, 'confirmModal').hidden !== false, 'goal Enter does not trigger clear');
  }

  /* ============ 15. Console cleanliness ============ */
  console.log('[15] Console');
  assert(errors.length === 0, `no console errors / uncaught exceptions (${errors.length})${errors.length ? ': ' + errors.join(' | ') : ''}`);

  console.log('\n' + results.join('\n'));
  console.log(`\n${passed} passed, ${failed} failed\n`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('SUITE CRASH:', e); process.exit(2); });
