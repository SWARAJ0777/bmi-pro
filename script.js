/* ============================================================
   BMI Pro — Application logic (vanilla JS, zero runtime deps)
   Uses BMICore (bmi-core.js) for math + BMIPdfReport (pdf-report.js).
   No fabricated data, no randomness; every number comes from inputs.
   Privacy: name/age are kept in memory only; never persisted.
   ============================================================ */
(function () {
  'use strict';

  var core = window.BMICore;
  var pdf = window.BMIPdfReport;

  /* ---------- Constants ---------- */
  var LS_THEME = 'bmi-theme';
  var LS_HISTORY = 'bmi-history';
  var LS_GOAL = 'bmi-goal';
  var HISTORY_CAP = 100;

  var CIRCUMFERENCE = 2 * Math.PI * 50; // gauge r=50

  var UNIT_LABELS = {
    metric:   { weight: 'kg',  weightFull: 'kilograms', heightBadge: 'cm', weightUnitShort: 'kg' },
    imperial: { weight: 'lbs', weightFull: 'pounds',   heightBadge: 'in', weightUnitShort: 'lbs' },
  };

  /* ---------- DOM refs ---------- */
  var $ = function (id) { return document.getElementById(id); };
  var els = {
    form: $('bmiForm'),
    nameInput: $('nameInput'),
    ageInput: $('ageInput'),
    nameValidation: $('nameValidation'),
    ageValidation: $('ageValidation'),
    ageNote: $('ageNote'),
    heightInput: $('heightInput'),
    heightGroupMetric: $('heightGroupMetric'),
    heightGroupImperial: $('heightGroupImperial'),
    feetInput: $('feetInput'),
    inchesInput: $('inchesInput'),
    weightInput: $('weightInput'),
    heightValidation: $('heightValidation'),
    feetValidation: $('feetValidation'),
    inchesValidation: $('inchesValidation'),
    weightValidation: $('weightValidation'),
    unitMetric: $('unitMetric'),
    unitImperial: $('unitImperial'),
    modeBadge: $('modeBadge'),
    heightUnitLabel: $('heightUnitLabel'),
    weightUnitLabel: $('weightUnitLabel'),
    heightUnitBadge: $('heightUnitBadge'),
    weightUnitBadge: $('weightUnitBadge'),
    calculateBtn: $('calculateBtn'),
    resetBtn: $('resetBtn'),
    resultPlaceholder: $('resultPlaceholder'),
    resultContent: $('resultContent'),
    resultBadge: $('resultBadge'),
    gaugeCircle: $('gaugeCircle'),
    gaugeValue: $('gaugeValue'),
    gaugeLabel: $('gaugeLabel'),
    scaleTrack: $('scaleTrack'),
    bmiMarker: $('bmiMarker'),
    enteredHeight: $('enteredHeight'),
    enteredWeight: $('enteredWeight'),
    healthyWeightRange: $('healthyWeightRange'),
    healthyBmiRange: $('healthyBmiRange'),
    bmiCategoryLabel: $('bmiCategoryLabel'),
    categoryDesc: $('categoryDesc'),
    statusTag: $('statusTag'),
    personalAdvice: $('personalAdvice'),
    downloadReportBtn: $('downloadReportBtn'),
    headerReportBtn: $('headerReportBtn'),
    goalWeight: $('goalWeight'),
    setGoalBtn: $('setGoalBtn'),
    goalWeightLabel: $('goalWeightLabel'),
    goalWeightUnit: $('goalWeightUnit'),
    goalCurrentLabel: $('goalCurrentLabel'),
    goalTargetLabel: $('goalTargetLabel'),
    goalDiffLabel: $('goalDiffLabel'),
    goalNote: $('goalNote'),
    historyCount: $('historyCount'),
    chartWrapper: $('chartWrapper'),
    chartEmpty: $('chartEmpty'),
    canvas: $('bmiChart'),
    clearBtn: $('clearHistoryBtn'),
    themeToggle: $('themeToggle'),
    toast: $('toast'),
    toastMessage: $('toastMessage'),
    confirmModal: $('confirmModal'),
    confirmTitle: $('confirmTitle'),
    confirmMsg: $('confirmMsg'),
    confirmOkBtn: $('confirmOkBtn'),
    confirmCancelBtn: $('confirmCancelBtn'),
    liveRegion: $('liveRegion'),
  };

  /* ---------- State ---------- */
  var unit = 'metric';
  var history = [];
  var goalWeightKg = null;   // canonical kg
  var currentResult = null;  // full result object for render + PDF
  var toastTimer = null;
  var confirmResolve = null;

  /* ============================================================
     Validation + reading inputs → canonical kg / cm
     ============================================================ */
  function trimVal(el) { return (el && typeof el.value === 'string') ? el.value.trim() : ''; }

  function clearAllErrors() {
    setFieldError('heightValidation', null); setFieldError('feetValidation', null);
    setFieldError('inchesValidation', null); setFieldError('weightValidation', null);
    setFieldError('nameValidation', null); setFieldError('ageValidation', null);
  }

  var FIELD_INPUT = {
    heightValidation: 'heightInput', feetValidation: 'feetInput',
    inchesValidation: 'inchesInput', weightValidation: 'weightInput',
    nameValidation: 'nameInput', ageValidation: 'ageInput',
  };

  function setFieldError(id, msg) {
    var el = $(id); if (!el) return;
    var input = FIELD_INPUT[id] ? $(FIELD_INPUT[id]) : null;
    var wrap = input && input.closest('.input-wrapper');
    if (msg) {
      el.textContent = msg; el.hidden = false;
      if (input) input.setAttribute('aria-invalid', 'true');
      if (wrap) wrap.classList.add('is-invalid');
    } else {
      el.textContent = ''; el.hidden = true;
      if (input) input.removeAttribute('aria-invalid');
      if (wrap) wrap.classList.remove('is-invalid');
    }
  }

  function applyErrors(errors) {
    setFieldError('heightValidation', errors.height || null);
    setFieldError('feetValidation', errors.feet || null);
    setFieldError('inchesValidation', errors.inches || null);
    setFieldError('weightValidation', errors.weight || null);
    setFieldError('nameValidation', errors.name || null);
    setFieldError('ageValidation', errors.age || null);
  }

  /* Strictly read current inputs. Returns {valid, errors, ...canonical}. */
  function readInputs() {
    var out = { valid: true, errors: {} };

    if (unit === 'metric') {
      var hRaw = trimVal(els.heightInput);
      var h = core.parseDecimal(hRaw);
      if (hRaw === '') out.errors.height = 'Enter your height in centimetres.';
      else if (h === null) out.errors.height = 'Enter a valid number.';
      else if (h <= 0) out.errors.height = 'Height must be greater than zero.';
      else out.heightCm = h;
    } else {
      var ftRaw = trimVal(els.feetInput);
      var inRaw = trimVal(els.inchesInput);
      if (ftRaw === '' && inRaw === '') {
        out.errors.feet = 'Enter your height (feet and/or inches).';
      } else {
        var ft = ftRaw === '' ? 0 : core.parseDecimal(ftRaw);
        var inc = inRaw === '' ? 0 : core.parseDecimal(inRaw);
        if (ftRaw !== '' && ft === null) out.errors.feet = 'Enter a valid number for feet.';
        else if (ft !== null && ft < 0) out.errors.feet = 'Height cannot be negative.';
        if (inRaw !== '' && inc === null) out.errors.inches = 'Enter a valid number for inches.';
        else if (inc !== null && inc < 0) out.errors.inches = 'Height cannot be negative.';
        else if (inc !== null && inc >= 12) out.errors.inches = 'Inches must be less than 12.';
        if (!out.errors.feet && !out.errors.inches) {
          var safeFt = ft === null ? 0 : ft;
          var safeInc = inc === null ? 0 : inc;
          var totalInches = safeFt * 12 + safeInc;
          if (!isFinite(totalInches) || totalInches <= 0) out.errors.feet = 'Height must be greater than zero.';
          else {
            out.heightCm = core.feetInchesToCm(safeFt, safeInc);
            out.totalInches = totalInches;
          }
        }
      }
    }

    var wRaw = trimVal(els.weightInput);
    var wUnit = unit === 'imperial' ? 'imperial' : 'metric';
    var w = core.parseDecimal(wRaw);
    if (wRaw === '') out.errors.weight = unit === 'imperial' ? 'Enter your weight in pounds.' : 'Enter your weight in kilograms.';
    else if (w === null) out.errors.weight = 'Enter a valid number.';
    else if (w <= 0) out.errors.weight = 'Weight must be greater than zero.';
    else out.weightKg = core.weightKgFrom(w, wUnit);

    // optional personal fields
    var name = trimVal(els.nameInput);
    if (name.length > 100) out.errors.name = 'Name must be 100 characters or fewer.';
    out.name = name.slice(0, 100);

    var ageRaw = trimVal(els.ageInput);
    if (ageRaw === '') { out.ageProvided = false; out.age = null; }
    else {
      var age = core.parseDecimal(ageRaw);
      if (age === null || !isFinite(age)) { out.errors.age = 'Enter a valid age.'; out.ageProvided = true; }
      else if (age < 0) { out.errors.age = 'Age cannot be negative.'; out.ageProvided = true; }
      else if (age > 130) { out.errors.age = 'Enter an age of 130 or less.'; out.ageProvided = true; }
      else if (Math.floor(age) !== age) { out.errors.age = 'Enter a whole number for age.'; out.ageProvided = true; }
      else { out.age = age; out.ageProvided = true; }
    }

    out.valid = Object.keys(out.errors).length === 0;
    return out;
  }

  /* ============================================================
     Build canonical result + render
     ============================================================ */
  function buildResult(r) {
    var bmi = core.calculateBMI(r.weightKg, r.heightCm);
    var cat = core.getCategory(bmi);
    var hw = core.healthyWeightRangeKg(r.heightCm);
    var heightDisplay, weightDisplay, heightUnitLabel, weightUnitShort;

    if (unit === 'metric') {
      heightDisplay = core.trimNumber(r.heightCm, 2) + ' cm';
      weightDisplay = core.trimNumber(enteredWeightRaw(), 2) + ' kg';
      heightUnitLabel = 'cm'; weightUnitShort = 'kg';
    } else {
      // imperial: show entered feet/inches + pounds
      var ftRaw = trimVal(els.feetInput); var inRaw = trimVal(els.inchesInput);
      var ft = ftRaw === '' ? 0 : core.parseDecimal(ftRaw) || 0;
      var inc = inRaw === '' ? 0 : core.parseDecimal(inRaw) || 0;
      heightDisplay = core.trimNumber(ft, 2) + ' ft ' + core.trimNumber(inc, 2) + ' in';
      weightDisplay = core.trimNumber(enteredWeightRaw(), 2) + ' lbs';
      heightUnitLabel = 'ft/in'; weightUnitShort = 'lbs';
    }

    return {
      bmi: bmi,
      categoryKey: cat.key,
      categoryLabel: cat.label,
      categoryRange: cat.rangeLabel,
      heightCm: r.heightCm,
      weightKg: r.weightKg,
      unitAtCalc: unit,
      heightDisplay: heightDisplay,
      weightDisplay: weightDisplay,
      heightUnitLabel: heightUnitLabel,
      weightUnitShort: weightUnitShort,
      healthyWeightLowKg: hw ? hw.lowKg : null,
      healthyWeightHighKg: hw ? hw.highKg : null,
      healthyBmiMin: core.HEALTHY_BMI_MIN,
      healthyBmiMax: core.HEALTHY_BMI_MAX,
      interpretation: core.interpretationFor(cat.key),
      name: r.name || '',
      age: (r.ageProvided && r.age != null) ? r.age : null,
    };
  }

  function enteredWeightRaw() { return core.parseDecimal(trimVal(els.weightInput)) || 0; }

  function renderResult(r) {
    currentResult = r;
    var pct = core.scalePct(r.bmi);
    var cssVar = { underweight: 'var(--bmi-underweight)', normal: 'var(--bmi-normal)', overweight: 'var(--bmi-overweight)', obese: 'var(--bmi-obese)' }[r.categoryKey];

    els.resultPlaceholder.hidden = true;
    els.resultContent.hidden = false;

    // gauge
    els.gaugeCircle.style.strokeDashoffset = String(CIRCUMFERENCE - (pct / 100) * CIRCUMFERENCE);
    els.gaugeCircle.style.stroke = cssVar;
    els.gaugeValue.textContent = core.formatBmi(r.bmi, 2);
    els.gaugeLabel.textContent = r.categoryLabel;
    els.gaugeLabel.style.color = cssVar;

    // scale marker + a11y
    els.bmiMarker.style.left = pct + '%';
    els.bmiMarker.style.background = cssVar;
    if (els.scaleTrack) els.scaleTrack.setAttribute('aria-label',
      'BMI ' + core.formatBmi(r.bmi, 2) + ', ' + r.categoryLabel + '. Healthy adult range 18.5 to 24.9.');

    // badge
    els.resultBadge.textContent = r.categoryLabel;
    els.resultBadge.className = 'card-badge badge-' + r.categoryKey;

    // entered measurements
    els.enteredHeight.textContent = r.heightDisplay;
    els.enteredWeight.textContent = r.weightDisplay;

    // healthy reference range
    els.healthyBmiRange.textContent = core.HEALTHY_BMI_MIN + ' – ' + core.HEALTHY_BMI_MAX + ' kg/m²';
    var showW = unit === 'metric' ? 1 : core.LB_PER_KG;
    var wUnit = unit === 'metric' ? 'kg' : 'lbs';
    var lowShown = r.healthyWeightLowKg * showW, highShown = r.healthyWeightHighKg * showW;
    els.healthyWeightRange.textContent = core.trimNumber(lowShown, 1) + ' – ' + core.trimNumber(highShown, 1) + ' ' + wUnit;

    // category + interpretation
    els.bmiCategoryLabel.textContent = r.categoryLabel;
    els.categoryDesc.textContent = r.categoryRange + ' · ' + core.formatBmi(r.bmi, 2) + ' kg/m²';
    els.statusTag.textContent = r.categoryLabel;
    els.statusTag.className = 'tag tag-' + r.categoryKey;
    els.personalAdvice.textContent = r.interpretation;

    updateGoalUI();
  }

  function showPlaceholder() {
    currentResult = null;
    els.resultPlaceholder.hidden = false;
    els.resultContent.hidden = true;
    els.resultBadge.textContent = 'Ready';
    els.resultBadge.className = 'card-badge';
    updateGoalUI();
  }

  function announce(text) { if (els.liveRegion) els.liveRegion.textContent = text; }

  /* Recompute everything from current inputs. */
  function refreshDashboard(showErrors) {
    var r = readInputs();
    // separate field errors (name/age) don't block BMI rendering of height/weight
    var bmiBlocking = !r.errors.height && !r.errors.feet && !r.errors.inches && !r.errors.weight &&
      (r.heightCm != null) && (r.weightKg != null) && isFinite(r.weightKg) && r.weightKg > 0 && isFinite(r.heightCm) && r.heightCm > 0;
    if (bmiBlocking) {
      var built = buildResult(r);
      renderResult(built);
    } else {
      showPlaceholder();
    }
    if (showErrors) applyErrors(r.errors);
    updateAgeNote(r);
    return r;
  }

  function updateAgeNote(r) {
    if (!els.ageNote) return;
    if (r.ageProvided && r.age != null && r.age < 18) {
      els.ageNote.hidden = false;
    } else els.ageNote.hidden = true;
  }

  /* Explicit calculate (button / Enter). */
  function calculate() {
    clearAllErrors();
    var r = refreshDashboard(true);
    var bmiOk = currentResult && isFinite(currentResult.bmi);
    if (!bmiOk || r.errors.height || r.errors.feet || r.errors.inches || r.errors.weight || r.errors.name || r.errors.age) {
      toast('Please fix the highlighted fields.', 'error');
      return;
    }
    commitHistory(currentResult);
    announce('BMI ' + core.formatBmi(currentResult.bmi, 2) + ', ' + currentResult.categoryLabel +
      '. Healthy adult range ' + core.HEALTHY_BMI_MIN + ' to ' + core.HEALTHY_BMI_MAX + ' kg/m².');
    toast('BMI calculated successfully.', 'success');
  }

  /* ============================================================
     History (localStorage; no personal name/age stored)
     ============================================================ */
  function loadHistory() {
    try {
      var raw = localStorage.getItem(LS_HISTORY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          history = parsed.filter(function (h) {
            return h && typeof h.bmi === 'number' && isFinite(h.bmi) && typeof h.date === 'string';
          }).map(function (h) {
            return {
              bmi: h.bmi,
              category: typeof h.category === 'string' ? h.category : (core.getCategory(h.bmi) || {}).key,
              heightCm: isFinite(Number(h.heightCm)) ? Number(h.heightCm) : (isFinite(Number(h.height)) ? Number(h.height) : null),
              weightKg: isFinite(Number(h.weightKg)) ? Number(h.weightKg) : (isFinite(Number(h.weight)) ? Number(h.weight) : null),
              unit: h.unit === 'imperial' ? 'imperial' : 'metric',
              date: h.date,
            };
          }).filter(function (h) { return h.heightCm != null && h.heightCm > 0 && h.weightKg != null && h.weightKg > 0; });
          history.sort(function (a, b) { return new Date(a.date) - new Date(b.date); });
          return;
        }
      }
    } catch (_) { /* corrupted → start fresh */ }
    history = [];
  }

  function saveHistory() {
    try { localStorage.setItem(LS_HISTORY, JSON.stringify(history)); }
    catch (_) { toast('Could not save history in this browser.', 'error'); }
    updateHistoryUI();
  }

  function commitHistory(r) {
    var rounded = core.roundTo(r.bmi, 4);
    var last = history[history.length - 1];
    // no duplicate record if BMI (rounded for display) is unchanged
    if (last && core.roundTo(last.bmi, 2) === core.roundTo(r.bmi, 2)) { updateHistoryUI(); return; }
    history.push({
      bmi: rounded,
      category: r.categoryKey,
      heightCm: core.roundTo(r.heightCm, 2),
      weightKg: core.roundTo(r.weightKg, 2),
      unit: r.unitAtCalc,
      date: new Date().toISOString(),
    });
    if (history.length > HISTORY_CAP) history = history.slice(-HISTORY_CAP);
    saveHistory();
    drawChart();
  }

  function updateHistoryUI() {
    var n = history.length;
    els.historyCount.textContent = n + ' record' + (n === 1 ? '' : 's');
    els.clearBtn.disabled = n === 0;
    if (n >= 2) drawChart();
    else { els.chartEmpty.style.display = 'flex'; els.canvas.style.display = 'none'; }
  }

  function clearHistory() {
    if (!history.length) return;
    askConfirm({
      title: 'Clear history?',
      message: 'All ' + history.length + ' BMI record' + (history.length === 1 ? '' : 's') + ' will be permanently deleted.',
      okLabel: 'Clear history',
    }).then(function (ok) {
      if (!ok) return;
      history = []; saveHistory(); drawChart(); toast('History cleared.', 'info');
    });
  }

  /* ============================================================
     Chart (canvas, DPI-aware)
     ============================================================ */
  function chartColors() {
    var dark = document.documentElement.getAttribute('data-theme') === 'dark';
    return {
      text: dark ? '#94a3b8' : '#64748b', line: dark ? '#60a5fa' : '#2563eb',
      grid: dark ? '#24334a' : '#e2e8f0', area: dark ? 'rgba(59,130,246,0.10)' : 'rgba(37,99,235,0.07)',
      pointBg: dark ? '#16202f' : '#ffffff', under: dark ? '#60a5fa' : '#3b82f6',
      normal: dark ? '#34d399' : '#10b981', over: dark ? '#fbbf24' : '#f59e0b',
    };
  }

  function drawChart() {
    if (history.length < 2) { els.chartEmpty.style.display = 'flex'; els.canvas.style.display = 'none'; return; }
    els.chartEmpty.style.display = 'none'; els.canvas.style.display = 'block';
    var wrapper = els.chartWrapper;
    var w = wrapper.clientWidth - 16, h = wrapper.clientHeight - 10;
    if (w <= 0 || h <= 0) return;
    var dpr = window.devicePixelRatio || 1;
    els.canvas.width = Math.round(w * dpr); els.canvas.height = Math.round(h * dpr);
    var ctx = els.canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
    ctx.font = '9px system-ui, sans-serif';

    var data = history.map(function (e) { return e.bmi; });
    var pad = { top: 14, bottom: 20, left: 30, right: 10 };
    var cw = w - pad.left - pad.right, chh = h - pad.top - pad.bottom;
    var minVal = Math.max(12, Math.floor(Math.min.apply(null, data) - 2));
    var maxVal = Math.ceil(Math.max.apply(null, data) + 2);
    var range = Math.max(1, maxVal - minVal);
    var X = function (i) { return pad.left + (data.length === 1 ? cw / 2 : (i / (data.length - 1)) * cw); };
    var Y = function (v) { return pad.top + chh - ((v - minVal) / range) * chh; };
    var colors = chartColors();

    ctx.strokeStyle = colors.grid; ctx.lineWidth = 1; ctx.setLineDash([3, 4]);
    for (var i = 0; i <= 4; i++) {
      var y = pad.top + (i / 4) * chh;
      ctx.beginPath(); ctx.moveTo(pad.left, y); ctx.lineTo(pad.left + cw, y); ctx.stroke();
      ctx.fillStyle = colors.text; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
      ctx.fillText(String(Math.round(maxVal - (i / 4) * range)), pad.left - 6, y);
    }
    ctx.setLineDash([]);

    [{ v: 18.5, c: colors.under }, { v: 25, c: colors.normal }, { v: 30, c: colors.over }]
      .filter(function (b) { return b.v >= minVal && b.v <= maxVal; })
      .forEach(function (b) {
        var yy = Y(b.v); ctx.strokeStyle = b.c; ctx.setLineDash([2, 4]); ctx.globalAlpha = 0.7;
        ctx.beginPath(); ctx.moveTo(pad.left, yy); ctx.lineTo(pad.left + cw, yy); ctx.stroke();
        ctx.setLineDash([]); ctx.globalAlpha = 1;
      });

    ctx.beginPath(); ctx.moveTo(X(0), pad.top + chh);
    data.forEach(function (v, idx) { ctx.lineTo(X(idx), Y(v)); });
    ctx.lineTo(X(data.length - 1), pad.top + chh); ctx.closePath(); ctx.fillStyle = colors.area; ctx.fill();

    ctx.beginPath();
    data.forEach(function (v, idx) { if (idx === 0) ctx.moveTo(X(idx), Y(v)); else ctx.lineTo(X(idx), Y(v)); });
    ctx.strokeStyle = colors.line; ctx.lineWidth = 2.5; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.stroke();

    data.forEach(function (v, idx) {
      ctx.fillStyle = colors.pointBg; ctx.strokeStyle = colors.line; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(X(idx), Y(v), 4, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      var d = new Date(history[idx].date);
      ctx.fillStyle = colors.text; ctx.font = '9px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      ctx.fillText(d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }), X(idx), pad.top + chh + 6);
      if (idx === data.length - 1) { ctx.font = 'bold 11px system-ui, sans-serif'; ctx.textBaseline = 'bottom'; ctx.fillText(v.toFixed(1), X(idx), Y(v) - 9); }
    });
  }

  /* ============================================================
     Goal planner (canonical kg; accurate "to go", no fake progress)
     ============================================================ */
  function loadGoal() {
    try {
      var raw = localStorage.getItem(LS_GOAL);
      if (raw) { var p = JSON.parse(raw); if (p && typeof p.weightKg === 'number' && isFinite(p.weightKg) && p.weightKg > 0) { goalWeightKg = p.weightKg; return; } }
    } catch (_) { /* ignore */ }
    goalWeightKg = null;
  }
  function saveGoal() {
    try { if (goalWeightKg !== null) localStorage.setItem(LS_GOAL, JSON.stringify({ weightKg: core.roundTo(goalWeightKg, 2) })); else localStorage.removeItem(LS_GOAL); }
    catch (_) { toast('Could not save your goal in this browser.', 'error'); }
  }

  function setGoal() {
    var raw = trimVal(els.goalWeight);
    var val = core.parseDecimal(raw);
    if (raw === '' || val === null || val <= 0) { toast('Enter a valid goal weight greater than zero.', 'error'); els.goalWeight.focus(); return; }
    var kg = unit === 'metric' ? val : core.lbsToKg(val);
    if (!isFinite(kg) || kg <= 0) { toast('Enter a valid goal weight greater than zero.', 'error'); return; }
    goalWeightKg = kg; saveGoal(); updateGoalUI(); toast('Goal set.', 'success');
  }

  function updateGoalUI() {
    var shownUnit = unit === 'metric' ? 'kg' : 'lbs';
    if (els.goalWeightLabel) els.goalWeightLabel.textContent = '(' + shownUnit + ')';
    if (els.goalWeightUnit) els.goalWeightUnit.textContent = shownUnit;
    var conv = function (kg) { return unit === 'metric' ? kg : core.kgToLbs(kg); };

    if (goalWeightKg === null || !currentResult) {
      els.goalCurrentLabel.textContent = 'Current: —';
      els.goalTargetLabel.textContent = 'Target: —';
      els.goalDiffLabel.textContent = 'To go: —';
      if (els.goalNote) els.goalNote.textContent = 'Set a goal weight to see how far you are from it.';
      return;
    }
    var current = currentResult.weightKg, target = goalWeightKg, diff = current - target;
    els.goalCurrentLabel.textContent = 'Current: ' + core.trimNumber(conv(current), 1) + ' ' + shownUnit;
    els.goalTargetLabel.textContent = 'Target: ' + core.trimNumber(conv(target), 1) + ' ' + shownUnit;
    els.goalDiffLabel.textContent = 'To go: ' + core.trimNumber(Math.abs(conv(diff)), 1) + ' ' + shownUnit;
    if (els.goalNote) {
      if (Math.abs(diff) < 0.05) els.goalNote.textContent = 'You are at your goal weight.';
      else if (diff > 0) els.goalNote.textContent = 'You need to lose ' + core.trimNumber(conv(diff), 1) + ' ' + shownUnit + ' to reach your goal.';
      else els.goalNote.textContent = 'You need to gain ' + core.trimNumber(conv(-diff), 1) + ' ' + shownUnit + ' to reach your goal.';
    }
  }

  function refreshGoalInput() {
    els.goalWeight.value = goalWeightKg === null ? '' : core.trimNumber(unit === 'metric' ? goalWeightKg : core.kgToLbs(goalWeightKg), 1);
  }

  /* ============================================================
     Unit switching (converts entered values across ALL fields)
     ============================================================ */
  function setUnit(next) {
    if (next === unit) return;
    var prev = unit;

    // capture current raw values in PREVIOUS unit before flipping
    var wRaw = trimVal(els.weightInput);
    var wVal = core.parseDecimal(wRaw);
    var hVal, ftVal, inVal;
    if (prev === 'metric') { hVal = core.parseDecimal(trimVal(els.heightInput)); }
    else { ftVal = core.parseDecimal(trimVal(els.feetInput)); inVal = core.parseDecimal(trimVal(els.inchesInput)); }

    unit = next;

    // --- weight conversion ---
    if (wVal !== null && wVal > 0) {
      if (next === 'imperial' && prev === 'metric') els.weightInput.value = String(core.roundTo(core.kgToLbs(wVal), 2));
      else if (next === 'metric' && prev === 'imperial') els.weightInput.value = String(core.roundTo(core.lbsToKg(wVal), 2));
    }

    // --- height conversion (across all height fields) ---
    var heightCm = null;
    if (prev === 'metric') { if (hVal !== null && hVal > 0) heightCm = hVal; }
    else {
      var cm = core.feetInchesToCm(ftVal || 0, inVal || 0);
      if (isFinite(cm) && cm > 0 && (ftVal != null || inVal != null)) heightCm = cm;
      // only convert if at least one imperial field had valid positive data
      if ((ftVal == null || ftVal < 0) && (inVal == null || inVal < 0)) heightCm = null;
    }

    if (heightCm !== null) {
      if (next === 'imperial') {
        var fi = core.cmToFeetInches(heightCm, 1);
        els.feetInput.value = String(fi.feet);
        els.inchesInput.value = String(core.roundTo(fi.inches, 1));
      } else {
        els.heightInput.value = String(core.roundTo(heightCm, 2));
      }
    }

    // --- toggle UI + labels ---
    els.unitMetric.classList.toggle('active', next === 'metric');
    els.unitImperial.classList.toggle('active', next === 'imperial');
    els.unitMetric.setAttribute('aria-pressed', String(next === 'metric'));
    els.unitImperial.setAttribute('aria-pressed', String(next === 'imperial'));
    els.modeBadge.textContent = next === 'metric' ? 'Metric' : 'Imperial';

    if (next === 'metric') {
      els.heightUnitLabel.textContent = '(cm)';
      els.weightUnitLabel.textContent = '(kg)';
      els.heightUnitBadge.textContent = 'cm';
      els.weightUnitBadge.textContent = 'kg';
    } else {
      els.heightUnitLabel.textContent = '(ft + in)';
      els.weightUnitLabel.textContent = '(lbs)';
      els.heightUnitBadge.textContent = 'ft/in';
      els.weightUnitBadge.textContent = 'lbs';
    }
    els.heightGroupMetric.hidden = next !== 'metric';
    els.heightGroupImperial.hidden = next === 'metric';

    clearAllErrors();
    refreshGoalInput();
    refreshDashboard(false);
    toast((next === 'metric' ? 'Metric' : 'Imperial') + ' units selected.', 'info');
  }

  /* ============================================================
     Reset
     ============================================================ */
  function resetAll() {
    els.form.reset();
    clearAllErrors();
    currentResult = null;
    els.resultContent.hidden = true;
    els.resultPlaceholder.hidden = false;
    els.resultBadge.textContent = 'Ready';
    els.resultBadge.className = 'card-badge';
    if (els.ageNote) els.ageNote.hidden = true;
    updateGoalUI();
    toast('Calculator reset.', 'info');
    var first = unit === 'metric' ? els.heightInput : els.feetInput;
    if (first) first.focus();
  }

  /* ============================================================
     PDF report download
     ============================================================ */
  function readAgeForReport() {
    var raw = trimVal(els.ageInput);
    if (raw === '') return null;
    var age = core.parseDecimal(raw);
    return (age !== null && isFinite(age) && age >= 0 && age <= 130 && Math.floor(age) === age) ? age : null;
  }

  function safeFilename(s) {
    var base = String(s || '').trim().replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
    return base;
  }

  function downloadReport() {
    var r = currentResult;
    if (!r || !isFinite(r.bmi)) { toast('Enter valid height and weight to generate a report.', 'error'); return; }
    try {
      var name = trimVal(els.nameInput).slice(0, 100);
      var age = readAgeForReport();
      var generatedAt = new Date().toString();
      var data = {
        name: name, age: age, unit: r.unitAtCalc,
        heightDisplay: r.heightDisplay, weightDisplay: r.weightDisplay,
        heightCm: r.heightCm, weightKg: r.weightKg,
        bmi: r.bmi, categoryKey: r.categoryKey, categoryLabel: r.categoryLabel, categoryRange: r.categoryRange,
        healthyWeightLowKg: r.healthyWeightLowKg, healthyWeightHighKg: r.healthyWeightHighKg,
        interpretation: r.interpretation, generatedAt: generatedAt,
      };
      var bytes = pdf.buildBmiReportPdf(data);
      var blob = new Blob([bytes], { type: 'application/pdf' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      var dateStamp = new Date().toISOString().slice(0, 10);
      var who = safeFilename(name);
      a.href = url;
      a.download = 'BMI-Report' + (who ? '-' + who : '') + '-' + dateStamp + '.pdf';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      toast('BMI report (PDF) downloaded.', 'success');
    } catch (e) {
      toast('Could not generate the PDF report — please try again.', 'error');
    }
  }

  /* ============================================================
     Theme
     ============================================================ */
  function applyTheme(dark, announce_) {
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    els.themeToggle.setAttribute('aria-checked', String(dark));
    els.themeToggle.classList.toggle('is-dark', dark);
    try { localStorage.setItem(LS_THEME, dark ? 'dark' : 'light'); } catch (_) { /* private */ }
    if (history.length >= 2) drawChart();
    if (announce_) toast(dark ? 'Dark theme on.' : 'Light theme on.', 'info');
  }
  function initTheme() {
    var saved = null; try { saved = localStorage.getItem(LS_THEME); } catch (_) { /* ignore */ }
    var dark = saved === 'dark' ? true : saved === 'light' ? false :
      !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    applyTheme(dark);
  }

  /* ============================================================
     Confirm dialog
     ============================================================ */
  function askConfirm(opts) {
    return new Promise(function (resolve) {
      els.confirmTitle.textContent = opts.title;
      els.confirmMsg.textContent = opts.message;
      els.confirmOkBtn.textContent = opts.okLabel;
      els.confirmModal.hidden = false;
      requestAnimationFrame(function () { els.confirmModal.classList.add('open'); });
      document.body.classList.add('modal-open');
      confirmResolve = resolve;
      setTimeout(function () { els.confirmCancelBtn.focus(); }, 50);
    });
  }
  function closeConfirm(result) {
    els.confirmModal.classList.remove('open');
    setTimeout(function () { els.confirmModal.hidden = true; }, 180);
    document.body.classList.remove('modal-open');
    if (confirmResolve) { confirmResolve(result); confirmResolve = null; }
  }
  function trapConfirmFocus(e) {
    var focusables = Array.prototype.slice.call(els.confirmModal.querySelectorAll('button:not([disabled])'));
    if (!focusables.length) return;
    var first = focusables[0], last = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }

  /* ============================================================
     Toast
     ============================================================ */
  var TOAST_ICON = { success: '#i-check-circle', error: '#i-alert', info: '#i-info' };
  function toast(message, type) {
    type = type || 'info';
    var use = els.toast.querySelector('use'); if (use) use.setAttribute('href', TOAST_ICON[type] || TOAST_ICON.info);
    els.toast.className = 'toast toast-' + type;
    els.toastMessage.textContent = message;
    els.toast.hidden = false;
    requestAnimationFrame(function () { els.toast.classList.add('show'); });
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { els.toast.classList.remove('show'); setTimeout(function () { els.toast.hidden = true; }, 240); }, 2800);
  }

  /* ============================================================
     Events
     ============================================================ */
  var INPUT_IDS = ['heightInput', 'feetInput', 'inchesInput', 'weightInput', 'nameInput', 'ageInput'];

  function wireEvents() {
    els.form.addEventListener('submit', function (e) { e.preventDefault(); calculate(); });

    INPUT_IDS.forEach(function (id) {
      var el = $(id); if (!el) return;
      el.addEventListener('input', function () {
        refreshDashboard(true); // re-validate live: render + show clear errors, clear when valid
      });
      // Enter in any field triggers a calculation; preventDefault avoids a double native submit
      el.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); calculate(); }
      });
    });

    els.unitMetric.addEventListener('click', function () { setUnit('metric'); });
    els.unitImperial.addEventListener('click', function () { setUnit('imperial'); });
    els.resetBtn.addEventListener('click', resetAll);

    els.setGoalBtn.addEventListener('click', setGoal);
    els.goalWeight.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); setGoal(); } });

    els.clearBtn.addEventListener('click', clearHistory);
    els.confirmOkBtn.addEventListener('click', function () { closeConfirm(true); });
    els.confirmCancelBtn.addEventListener('click', function () { closeConfirm(false); });
    els.confirmModal.addEventListener('mousedown', function (e) { if (e.target === els.confirmModal) closeConfirm(false); });
    els.confirmModal.addEventListener('keydown', function (e) { if (e.key === 'Tab') trapConfirmFocus(e); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !els.confirmModal.hidden) closeConfirm(false); });

    if (els.downloadReportBtn) els.downloadReportBtn.addEventListener('click', downloadReport);
    if (els.headerReportBtn) els.headerReportBtn.addEventListener('click', downloadReport);
    els.themeToggle.addEventListener('click', function () { applyTheme(document.documentElement.getAttribute('data-theme') !== 'dark', true); });

    var resizeTimer;
    window.addEventListener('resize', function () { clearTimeout(resizeTimer); resizeTimer = setTimeout(function () { if (history.length >= 2) drawChart(); }, 180); });
  }

  /* ============================================================
     Init
     ============================================================ */
  function init() {
    if (!core || !pdf) { /* engine failed to load; nothing we can safely do */ return; }
    initTheme();
    loadHistory();
    loadGoal();
    wireEvents();
    clearAllErrors();
    updateHistoryUI();
    refreshGoalInput();
    updateGoalUI();
    els.heightGroupMetric.hidden = false;
    els.heightGroupImperial.hidden = true;
    showPlaceholder();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
