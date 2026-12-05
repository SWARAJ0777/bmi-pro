/* ============================================================
   BMI Pro — Core calculation engine
   Pure functions, NO DOM access, NO randomness, NO hardcoded results.
   Works in the browser (window.BMICore) and in Node (module.exports).

   Canonical unit: kilograms + centimetres + metres.
   BMI = weight(kg) / height(m)²   (full precision; round only for display)
   ============================================================ */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.BMICore = api;
})(typeof self !== 'undefined' ? self : (typeof globalThis !== 'undefined' ? globalThis : this), function () {
  'use strict';

  /* ---------- Unit conversion constants (exact, international) ---------- */
  var KG_PER_LB = 0.45359237;      // exact international pound
  var LB_PER_KG = 1 / KG_PER_LB;   // = 2.2046226218487757…
  var CM_PER_IN = 2.54;            // exact inch
  var IN_PER_CM = 1 / CM_PER_IN;
  var IN_PER_FT = 12;
  var CM_PER_FT = IN_PER_FT * CM_PER_IN; // 30.48

  /* ---------- Standard adult BMI classification (WHO) ----------
     Underweight  : BMI < 18.5
     Normal weight: 18.5 ≤ BMI < 25   (conventionally shown as 18.5–24.9)
     Overweight   : 25 ≤ BMI < 30     (shown as 25.0–29.9)
     Obesity      : BMI ≥ 30
     Boundary values are classified on the UNROUNDED BMI.            */
  var HEALTHY_BMI_MIN = 18.5;
  var HEALTHY_BMI_MAX = 24.9;   // top of displayed healthy range
  var HEALTHY_BMI_MAX_CLASS = 25; // classification boundary (exclusive)
  var OBESITY_BMI = 30;

  var CATEGORIES = [
    { key: 'underweight', label: 'Underweight',   min: 0,             max: HEALTHY_BMI_MIN,       rangeLabel: 'Below 18.5'   },
    { key: 'normal',      label: 'Normal weight', min: HEALTHY_BMI_MIN, max: HEALTHY_BMI_MAX_CLASS, rangeLabel: '18.5 – 24.9'  },
    { key: 'overweight',  label: 'Overweight',    min: HEALTHY_BMI_MAX_CLASS, max: OBESITY_BMI,   rangeLabel: '25.0 – 29.9'  },
    { key: 'obese',       label: 'Obesity',       min: OBESITY_BMI,   max: Infinity,              rangeLabel: '30.0 and above' },
  ];

  /* ---------- Visual scale mapping (shared by marker + bands) ---------- */
  var SCALE_MIN = 10;
  var SCALE_MAX = 45;
  var SCALE_SPAN = SCALE_MAX - SCALE_MIN;

  var ADULT_DISCLAIMER =
    'BMI is a screening measure, not a medical diagnosis. ' +
    'These adult categories are not intended for children or teenagers. ' +
    'For personal health advice, consult a qualified healthcare professional.';

  /* ================= Numeric safety ================= */

  function isFiniteNumber(v) {
    return typeof v === 'number' && isFinite(v);
  }

  /* Strict decimal parsing. Rejects: empty, whitespace, non-strings that
     aren't numbers, trailing garbage ("175abc"), hex, Infinity, NaN. */
  var DECIMAL_RE = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
  function parseDecimal(raw) {
    if (typeof raw === 'number') return isFinite(raw) ? raw : null;
    if (typeof raw !== 'string') return null;
    var s = raw.trim();
    if (s === '') return null;
    if (!DECIMAL_RE.test(s)) return null;
    var n = Number(s);
    return isFinite(n) ? n : null;
  }

  /* ================= Conversions ================= */

  function cmToInches(cm) { return cm * IN_PER_CM; }
  function inchesToCm(inches) { return inches * CM_PER_IN; }
  function kgToLbs(kg) { return kg * LB_PER_KG; }
  function lbsToKg(lbs) { return lbs * KG_PER_LB; }

  /* total inches → { feet, inches } (inches in [0,12)), rounded sensibly */
  function inchesToFeetInches(totalInches, inchDp) {
    var dp = typeof inchDp === 'number' ? inchDp : 1;
    var total = Math.round(totalInches * Math.pow(10, dp)) / Math.pow(10, dp);
    var feet = Math.floor(total / IN_PER_FT);
    var inches = total - feet * IN_PER_FT;
    // re-round remainder (floating point safety)
    inches = Math.round(inches * Math.pow(10, dp)) / Math.pow(10, dp);
    if (inches >= IN_PER_FT) { inches = 0; feet += 1; } // carry
    if (inches < 0) inches = 0;
    return { feet: feet, inches: inches };
  }

  function feetInchesToCm(feet, inches) {
    var ft = isFiniteNumber(feet) ? feet : 0;
    var inc = isFiniteNumber(inches) ? inches : 0;
    return (ft * IN_PER_FT + inc) * CM_PER_IN;
  }

  function cmToFeetInches(cm, inchDp) { return inchesToFeetInches(cmToInches(cm), inchDp); }

  /* ================= BMI ================= */

  /* Convert an entered height to centimetres (canonical). Returns null if invalid. */
  function heightCmFromMetric(heightCm) {
    var h = isFiniteNumber(heightCm) ? heightCm : null;
    return (h !== null && h > 0) ? h : null;
  }

  /* Imperial height (feet + inches) → centimetres. Returns null if invalid/negative. */
  function heightCmFromImperial(feet, inches) {
    if (feet === null || feet === undefined) feet = 0;
    if (inches === null || inches === undefined) inches = 0;
    if (!isFiniteNumber(feet) || !isFiniteNumber(inches)) return null;
    if (feet < 0 || inches < 0) return null;
    var totalInches = feet * IN_PER_FT + inches;
    if (!isFinite(totalInches) || totalInches <= 0) return null;
    return totalInches * CM_PER_IN;
  }

  /* Weight → kilograms (canonical). unit = 'metric' (kg) | 'imperial' (lbs). */
  function weightKgFrom(weight, unit) {
    if (!isFiniteNumber(weight) || weight <= 0) return null;
    return unit === 'imperial' ? weight * KG_PER_LB : weight;
  }

  /* Core BMI. weightKg & heightCm must be finite, positive. Returns null otherwise. */
  function calculateBMI(weightKg, heightCm) {
    if (!isFiniteNumber(weightKg) || !isFiniteNumber(heightCm)) return null;
    if (weightKg <= 0 || heightCm <= 0) return null;
    var heightM = heightCm / 100;
    var bmi = weightKg / (heightM * heightM);
    return isFinite(bmi) && bmi > 0 ? bmi : null;
  }

  /* Convenience: calculate from raw entered values. */
  function bmiFromMetric(weightKg, heightCm) {
    return calculateBMI(weightKg, heightCm);
  }
  function bmiFromImperial(weightLbs, feet, inches) {
    var kg = weightKgFrom(weightLbs, 'imperial');
    var cm = heightCmFromImperial(feet, inches);
    if (kg === null || cm === null) return null;
    return calculateBMI(kg, cm);
  }

  /* ================= Classification ================= */

  /* Classify on the UNROUNDED BMI. min inclusive, max exclusive. */
  function getCategory(bmi) {
    if (!isFiniteNumber(bmi) || bmi < 0) return null;
    for (var i = 0; i < CATEGORIES.length; i++) {
      var c = CATEGORIES[i];
      if (bmi >= c.min && bmi < c.max) return c;
    }
    return CATEGORIES[CATEGORIES.length - 1];
  }

  /* ================= Healthy weight range =================
     Weights (kg) that keep BMI inside the healthy adult band. */
  function healthyWeightRangeKg(heightCm) {
    if (!isFiniteNumber(heightCm) || heightCm <= 0) return null;
    var hM = heightCm / 100;
    var area = hM * hM;
    return { lowKg: HEALTHY_BMI_MIN * area, highKg: HEALTHY_BMI_MAX * area };
  }

  /* ================= Display formatting (round ONLY here) ================= */

  function roundTo(value, dp) {
    var p = Math.pow(10, typeof dp === 'number' ? dp : 0);
    return Math.round((value + Number.EPSILON) * p) / p;
  }

  function formatBmi(bmi, dp) {
    if (!isFiniteNumber(bmi)) return '—';
    var d = typeof dp === 'number' ? dp : 2;
    return bmi.toFixed(d);
  }

  function scalePct(bmi) {
    if (!isFiniteNumber(bmi)) return 0;
    var pct = (bmi - SCALE_MIN) / SCALE_SPAN * 100;
    return Math.min(Math.max(pct, 0), 100);
  }

  /* Human-readable helpers for display/PDF (ASCII-safe). */
  function trimNumber(n, dp) {
    var r = roundTo(n, typeof dp === 'number' ? dp : 1);
    return String(r);
  }

  /* Plain-text interpretation per category (no fabricated numbers). */
  var INTERPRETATION = {
    underweight:
      'Your BMI is below the healthy adult range (18.5–24.9), which can indicate underweight. ' +
      'This is not a diagnosis; consider a check-up with a qualified healthcare professional.',
    normal:
      'Your BMI is within the healthy adult range (18.5–24.9). Keep up balanced nutrition, ' +
      'regular activity, and good sleep. This is not a diagnosis.',
    overweight:
      'Your BMI is above the healthy adult range (18.5–24.9). Small, sustainable changes to ' +
      'nutrition and activity can help. This is not a diagnosis.',
    obese:
      'Your BMI is in the obesity range (30.0 and above). You may benefit from guidance from a ' +
      'qualified healthcare professional. This is not a diagnosis.',
  };

  function interpretationFor(categoryKey) {
    return INTERPRETATION[categoryKey] || '';
  }

  return {
    // constants
    KG_PER_LB: KG_PER_LB, LB_PER_KG: LB_PER_KG, CM_PER_IN: CM_PER_IN, IN_PER_FT: IN_PER_FT, CM_PER_FT: CM_PER_FT,
    HEALTHY_BMI_MIN: HEALTHY_BMI_MIN, HEALTHY_BMI_MAX: HEALTHY_BMI_MAX,
    HEALTHY_BMI_MAX_CLASS: HEALTHY_BMI_MAX_CLASS, OBESITY_BMI: OBESITY_BMI,
    CATEGORIES: CATEGORIES, SCALE_MIN: SCALE_MIN, SCALE_MAX: SCALE_MAX, SCALE_SPAN: SCALE_SPAN,
    ADULT_DISCLAIMER: ADULT_DISCLAIMER, INTERPRETATION: INTERPRETATION,
    // numeric safety
    isFiniteNumber: isFiniteNumber, parseDecimal: parseDecimal,
    // conversions
    cmToInches: cmToInches, inchesToCm: inchesToCm, kgToLbs: kgToLbs, lbsToKg: lbsToKg,
    inchesToFeetInches: inchesToFeetInches, feetInchesToCm: feetInchesToCm, cmToFeetInches: cmToFeetInches,
    // BMI
    heightCmFromMetric: heightCmFromMetric, heightCmFromImperial: heightCmFromImperial,
    weightKgFrom: weightKgFrom, calculateBMI: calculateBMI, bmiFromMetric: bmiFromMetric, bmiFromImperial: bmiFromImperial,
    // classification
    getCategory: getCategory, healthyWeightRangeKg: healthyWeightRangeKg, interpretationFor: interpretationFor,
    // formatting
    roundTo: roundTo, formatBmi: formatBmi, scalePct: scalePct, trimNumber: trimNumber,
  };
});
