/* BMI Pro — pure calculation-engine tests (no DOM, no dependencies).
   Run: node tests/core.test.js */
'use strict';
const core = require('../bmi-core.js');

let passed = 0, failed = 0; const results = [];
function assert(cond, label) { if (cond) { passed++; results.push('  ✔ ' + label); } else { failed++; results.push('  ✘ FAIL: ' + label); } }
function close(a, b, eps, label) { assert(typeof a === 'number' && Math.abs(a - b) <= (eps == null ? 1e-9 : eps), `${label} (got ${a}, expected ~${b})`); }

console.log('\n— BMI core engine tests —\n');

/* ============ MANDATORY TEST CASES ============ */
console.log('[Mandatory] verification table');
{
  const cases = [
    { w: 70, hCm: 175, expect: 22.86 },
    { w: 80, hCm: 180, expect: 24.69 },
    { w: 50, hCm: 160, expect: 19.53 },
    { w: 90, hCm: 170, expect: 31.14 },
  ];
  for (const c of cases) {
    const bmi = core.calculateBMI(c.w, c.hCm);
    // raw BMI keeps full precision; only DISPLAY rounds to the mandatory 2 dp
    close(bmi, c.w / ((c.hCm / 100) * (c.hCm / 100)), 1e-9, `raw BMI ${c.w}kg / ${c.hCm}cm`);
    assert(core.formatBmi(bmi, 2) === c.expect.toFixed(2), `display ${c.expect.toFixed(2)} for ${c.w}/${c.hCm}`);
  }
  // full precision retained internally (not pre-rounded)
  const raw = core.calculateBMI(70, 175);
  assert(Math.abs(raw - 22.857142857142858) < 1e-12, 'full internal precision (22.857142…)');
}

/* ============ Formula ============ */
console.log('[Formula] BMI = kg / m²');
{
  close(core.calculateBMI(100, 200), 25, 1e-12, '100kg / 2m² = 25');
  close(core.calculateBMI(81, 180), 25, 1e-12, '81kg / 1.8² = 25');
  close(core.calculateBMI(18.5, 100), 18.5, 1e-12, 'h=1m passthrough');
}

/* ============ Category boundaries (unrounded) ============ */
console.log('[Categories] standard adult classification + boundaries');
{
  const key = (bmi) => { const c = core.getCategory(bmi); return c ? c.key : null; };
  assert(key(0) === 'underweight', '0 → underweight');
  assert(key(10) === 'underweight', '10 → underweight');
  assert(key(18.499) === 'underweight', '18.499 → underweight');
  assert(key(18.4999) === 'underweight', '18.4999 → underweight');
  assert(key(18.5) === 'normal', '18.5 boundary → normal');
  assert(key(18.50001) === 'normal', 'just above 18.5 → normal');
  assert(key(22.857) === 'normal', '22.857 → normal');
  assert(key(24.9) === 'normal', '24.9 → normal');
  assert(key(24.999) === 'normal', '24.999 → normal (unrounded < 25)');
  assert(key(25) === 'overweight', '25 boundary → overweight');
  assert(key(25.00001) === 'overweight', 'just above 25 → overweight');
  assert(key(29.9) === 'overweight', '29.9 → overweight');
  assert(key(29.999) === 'overweight', '29.999 → overweight (unrounded < 30)');
  assert(key(30) === 'obese', '30 boundary → obese');
  assert(key(30.00001) === 'obese', 'just above 30 → obese');
  assert(key(100) === 'obese', '100 → obese');
  assert(key(Infinity) === null, 'Infinity → null');
  assert(key(NaN) === null, 'NaN → null');

  // labels
  const label = (bmi) => core.getCategory(bmi).label;
  assert(label(17) === 'Underweight', 'label Underweight');
  assert(label(20) === 'Normal weight', 'label Normal weight');
  assert(label(27) === 'Overweight', 'label Overweight');
  assert(label(35) === 'Obesity', 'label Obesity');

  // boundary construction at h=1m (weight == BMI)
  assert(key(core.calculateBMI(18.5, 100)) === 'normal', 'constructed 18.5 → normal');
  assert(key(core.calculateBMI(25, 100)) === 'overweight', 'constructed 25 → overweight');
  assert(key(core.calculateBMI(30, 100)) === 'obese', 'constructed 30 → obese');
  assert(key(core.calculateBMI(24.9, 100)) === 'normal', 'constructed 24.9 → normal');

  // classification on UNROUNDED value (24.96 displays 24.96 & is normal; 25.x overweight)
  assert(key(24.96) === 'normal', '24.96 unrounded → normal');
  assert(key(25.04) === 'overweight', '25.04 unrounded → overweight');

  // constants
  assert(core.HEALTHY_BMI_MIN === 18.5 && core.HEALTHY_BMI_MAX === 24.9, 'healthy range 18.5–24.9');
}

/* ============ Healthy weight range ============ */
console.log('[Healthy weight range]');
{
  const r = core.healthyWeightRangeKg(175);
  close(r.lowKg, 18.5 * 1.75 * 1.75, 1e-9, 'low = 18.5·m²');
  close(r.highKg, 24.9 * 1.75 * 1.75, 1e-9, 'high = 24.9·m²');
  close(r.lowKg, 56.65625, 1e-6, '175cm low ≈ 56.66');
  close(r.highKg, 76.25625, 1e-6, '175cm high ≈ 76.26');
  assert(core.healthyWeightRangeKg(0) === null, 'zero height → null');
  assert(core.healthyWeightRangeKg(-5) === null, 'negative height → null');
  assert(core.healthyWeightRangeKg(NaN) === null, 'NaN height → null');
}

/* ============ Metric / imperial conversions ============ */
console.log('[Conversions] metric ↔ imperial accuracy');
{
  close(core.KG_PER_LB, 0.45359237, 1e-12, '1 lb = 0.45359237 kg');
  close(core.CM_PER_IN, 2.54, 1e-12, '1 in = 2.54 cm');
  close(core.LB_PER_KG, 1 / 0.45359237, 1e-9, '1 kg = 2.20462… lb');

  close(core.kgToLbs(70), 154.3235835294143, 1e-9, '70 kg → lbs');
  close(core.lbsToKg(154.3235835294143), 70, 1e-9, 'lbs → 70 kg');
  close(core.cmToInches(175), 68.89763779527559, 1e-9, '175 cm → in');
  close(core.inchesToCm(68.89763779527559), 175, 1e-9, 'in → 175 cm');

  // feet + inches
  close(core.feetInchesToCm(5, 9), 175.26, 1e-9, '5 ft 9 in → 175.26 cm');
  close(core.feetInchesToCm(6, 0), 182.88, 1e-9, '6 ft → 182.88 cm');
  close(core.feetInchesToCm(0, 12), 30.48, 1e-9, '12 in → 30.48 cm (1 ft)');
  const fi = core.cmToFeetInches(175.26);
  assert(fi.feet === 5 && Math.abs(fi.inches - 9) < 0.05, '175.26 cm → 5 ft 9 in');
  const fi2 = core.cmToFeetInches(182.88);
  assert(fi2.feet === 6 && fi2.inches === 0, '182.88 cm → 6 ft 0 in');
  // carry: inches rounding up to 12 rolls to next foot
  const fi3 = core.inchesToFeetInches(5 * 12 + 11.96, 1);
  assert(fi3.feet === 6 && fi3.inches === 0, 'inches rounding to 12 carries to next foot');

  // imperial → canonical
  close(core.heightCmFromImperial(5, 9), 175.26, 1e-9, 'imperial height → cm');
  assert(core.heightCmFromImperial(-1, 0) === null, 'negative feet → null');
  assert(core.heightCmFromImperial(0, -1) === null, 'negative inches → null');
  assert(core.heightCmFromImperial(0, 0) === null, 'zero height → null');
  assert(core.heightCmFromImperial(NaN, 0) === null, 'NaN → null');
  close(core.heightCmFromImperial(5, 0), 152.4, 1e-9, '5 ft 0 in → 152.4');
  close(core.heightCmFromImperial(0, 6), 15.24, 1e-9, '0 ft 6 in → 15.24');

  // weight canonical
  close(core.weightKgFrom(154.3235835294143, 'imperial'), 70, 1e-9, 'imperial weight → kg');
  close(core.weightKgFrom(70, 'metric'), 70, 1e-9, 'metric weight → kg');
  assert(core.weightKgFrom(0, 'metric') === null, 'zero weight → null');
  assert(core.weightKgFrom(-5, 'metric') === null, 'negative weight → null');
  assert(core.weightKgFrom(Infinity, 'metric') === null, 'Infinity → null');
}

/* ============ Imperial BMI equivalence ============ */
console.log('[Imperial BMI] same person → same BMI');
{
  // 70 kg @ 175 cm person
  const metric = core.bmiFromMetric(70, 175);
  const imperial = core.bmiFromImperial(core.kgToLbs(70), 5, 175 / 2.54 - 60); // 5ft + remainder in
  assert(typeof imperial === 'number', 'imperial BMI computed');
  assert(Math.abs(metric - imperial) < 0.01, `metric (${metric.toFixed(4)}) ≈ imperial (${imperial.toFixed(4)})`);

  // classic imperial formula sanity: 6ft0in, 176 lbs
  const b = core.bmiFromImperial(176, 6, 0);
  // exact conversion (not the 703 approximation)
  const exact = (176 * 0.45359237) / (1.8288 * 1.8288);
  close(b, exact, 1e-9, 'imperial exact-conversion BMI');
  assert(core.getCategory(b).key === 'normal', '6ft/176lbs → normal');
}

/* ============ Invalid / non-finite / zero / negative rejection ============ */
console.log('[Invalid input] rejection');
{
  // calculateBMI rejects
  for (const [w, h, label] of [
    [0, 175, 'zero weight'], [-70, 175, 'negative weight'], [70, 0, 'zero height'], [70, -175, 'negative height'],
    [NaN, 175, 'NaN weight'], [70, NaN, 'NaN height'], [Infinity, 175, 'Infinity weight'], [70, Infinity, 'Infinity height'],
    [-Infinity, 175, '-Infinity weight'], [null, 175, 'null weight'], [70, null, 'null height'],
    [undefined, 175, 'undefined weight'], ['70', 175, 'string weight'], [70, '175', 'string height'], ['', 175, 'empty weight'],
  ]) assert(core.calculateBMI(w, h) === null, 'calculateBMI rejects ' + label);

  // strict decimal parsing
  const good = ['0', '1', '70', '70.5', '.5', '175.25', '1e2', '+70', ' 70 ', '00070', '0.0001'];
  for (const s of good) assert(core.parseDecimal(s) !== null, `parseDecimal accepts "${s}"`);
  const bad = ['', ' ', '  ', 'abc', '70abc', 'abc70', '70 70', '1,70', 'NaN', 'Infinity', '-Infinity', 'inf', '0x10', '1.2.3', '--5', '5-', 'e5', '.', '+.', 'null', 'undefined', '1e', '1e999', 'Infinity', '-Infinity'];
  for (const s of bad) assert(core.parseDecimal(s) === null, `parseDecimal rejects "${s}"`);
  assert(core.parseDecimal('1e999') === null, 'overflow → null');
  assert(core.parseDecimal(null) === null, 'null → null');
  assert(core.parseDecimal(undefined) === null, 'undefined → null');
  assert(core.parseDecimal(70) === 70, 'number passthrough');
  assert(core.parseDecimal(Infinity) === null, 'Infinity number → null');
  assert(core.parseDecimal(NaN) === null, 'NaN number → null');

  // huge but finite
  assert(core.parseDecimal('1e15') === 1e15, 'large finite ok');
}

/* ============ Decimal handling ============ */
console.log('[Decimals]');
{
  close(core.calculateBMI(70.5, 175.5), 70.5 / (1.755 * 1.755), 1e-9, 'decimal weight + height');
  close(core.calculateBMI(65.25, 168.4), 65.25 / (1.684 * 1.684), 1e-9, 'decimals');
  const imp = core.bmiFromImperial(154.5, 5, 9.5); // from existing app test
  const expImp = (154.5 * 0.45359237) / (((5 * 12 + 9.5) * 2.54 / 100) ** 2);
  close(imp, expImp, 1e-9, 'imperial decimals (5ft9.5in, 154.5lb)');
}

/* ============ Display rounding (round only for display) ============ */
console.log('[Rounding]');
{
  assert(core.formatBmi(22.857142857, 2) === '22.86', '22.86 display');
  assert(core.formatBmi(22.857142857, 1) === '22.9', '1dp option');
  assert(core.roundTo(2.5, 0) === 3 || core.roundTo(2.5, 0) === 2, 'roundTo works');
  close(core.roundTo(56.65625, 1), 56.7, 1e-9, 'roundTo 1dp');
  // scale mapping
  assert(core.scalePct(10) === 0 && core.scalePct(45) === 100, 'scale clamps 10→45');
  assert(core.scalePct(5) === 0 && core.scalePct(999) === 100, 'scale clamps outside');
  close(core.scalePct(18.5), (18.5 - 10) / 35 * 100, 1e-9, 'scale 18.5 position');
  close(core.scalePct(25), (25 - 10) / 35 * 100, 1e-9, 'scale 25 position');
}

/* ============ No fabrication / no randomness ============ */
console.log('[Integrity]');
{
  assert(core.ADULT_DISCLAIMER.includes('not a medical diagnosis'), 'screening disclaimer');
  assert(core.ADULT_DISCLAIMER.toLowerCase().includes('not intended for children or teenagers'), 'children/teenager note');
  const a = core.calculateBMI(70, 175), b = core.calculateBMI(70, 175);
  assert(a === b, 'deterministic');
}

console.log(results.join('\n'));
console.log(`\n${passed} passed, ${failed} failed\n`);
process.exit(failed ? 1 : 0);
