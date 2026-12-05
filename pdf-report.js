/* ============================================================
   BMI Pro — Individual PDF report generator
   Zero-dependency, production PDF 1.4 writer.
   Produces a real, downloadable/printable PDF (Helvetica / Type1
   standard-14 fonts; no embedding; pure ASCII content; proper xref).

   NO fabricated data — everything printed comes from `data`.
   Usage:
     var bytes = BMIPdfReport.buildBmiReportPdf(data); // Uint8Array
     browser: new Blob([bytes], { type: 'application/pdf' })
     node   : fs.writeFileSync('report.pdf', Buffer.from(bytes))
   ============================================================ */
(function (root, factory) {
  'use strict';
  var core = null;
  if (typeof module === 'object' && module.exports) {
    core = require('./bmi-core.js');
  } else if (root && root.BMICore) {
    core = root.BMICore;
  }
  var api = factory(core);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.BMIPdfReport = api;
})(typeof self !== 'undefined' ? self : (typeof globalThis !== 'undefined' ? globalThis : this), function (core) {
  'use strict';

  /* ---------------- ASCII sanitization (PDF WinAnsi safe) ---------------- */
  var MAP = {
    '‘': "'", '’': "'", '‚': "'", '′': "'",
    '“': '"', '”': '"', '„': '"', '″': '"',
    '–': '-', '—': '-', '―': '-', '−': '-', '‐': '-', '‑': '-',
    '…': '...', '•': '-', '·': '-', ' ': ' ', ' ': ' ', ' ': ' ',
    '²': '2', '³': '3', '¹': '1', '°': 'deg', '×': 'x', '÷': '/',
    '≥': '>=', '≤': '<=', '≠': '!=', '≈': '~', '±': '+/-',
    '™': '(tm)', '®': '(r)', '©': '(c)', 'µ': 'u', 'ß': 'ss',
    'é': 'e', 'è': 'e', 'ê': 'e', 'ë': 'e', 'á': 'a', 'à': 'a', 'â': 'a', 'ä': 'a', 'å': 'a',
    'í': 'i', 'ì': 'i', 'î': 'i', 'ï': 'i', 'ó': 'o', 'ò': 'o', 'ô': 'o', 'ö': 'o', 'ø': 'o',
    'ú': 'u', 'ù': 'u', 'û': 'u', 'ü': 'u', 'ñ': 'n', 'ç': 'c', 'É': 'E', 'Á': 'A', 'Í': 'I',
    'Ó': 'O', 'Ú': 'U', 'Ñ': 'N', 'Ç': 'C', 'Ä': 'A', 'Ö': 'O', 'Ü': 'U',
  };
  function toAscii(s) {
    if (s === null || s === undefined) return '';
    s = String(s);
    var out = '';
    for (var i = 0; i < s.length; i++) {
      var ch = s.charAt(i);
      var code = s.charCodeAt(i);
      if (code >= 32 && code <= 126) out += ch;
      else if (MAP[ch]) out += MAP[ch];
      else if (code === 10 || code === 13 || code === 9) out += ' ';
      else out += '?';
    }
    return out;
  }
  function pdfEscape(s) {
    return toAscii(s).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  }
  function num(n) { // compact number formatting for PDF
    if (!isFinite(n)) return '0';
    var r = Math.round(n * 1000) / 1000;
    return String(r);
  }
  function pad10(n) { var s = String(n); while (s.length < 10) s = '0' + s; return s; }

  /* ---------------- Minimal PDF writer ---------------- */
  function PdfWriter() { this.bytes = []; this.offsets = {}; this.objCount = 0; }
  PdfWriter.prototype.pushStr = function (s) {
    for (var i = 0; i < s.length; i++) this.bytes.push(s.charCodeAt(i) & 0xFF);
  };
  PdfWriter.prototype.pushBytes = function (arr) { for (var i = 0; i < arr.length; i++) this.bytes.push(arr[i] & 0xFF); };
  PdfWriter.prototype.addObj = function (n, body) {
    this.offsets[n] = this.bytes.length;
    this.pushStr(n + ' 0 obj\n' + body + '\nendobj\n');
    if (n > this.objCount) this.objCount = n;
  };
  PdfWriter.prototype.toUint8Array = function () { return new Uint8Array(this.bytes); };

  /* ---------------- Layout helpers ---------------- */
  var PAGE_W = 595.28, PAGE_H = 841.89; // A4 pt
  var MARGIN = 50;
  var CONTENT_W = PAGE_W - MARGIN * 2;

  // rough Helvetica advance width for wrapping (fraction of font size)
  function stringWidth(s, size, bold) {
    s = toAscii(s);
    var factor = bold ? 0.56 : 0.52;
    var w = 0;
    for (var i = 0; i < s.length; i++) {
      var c = s.charAt(i);
      if (c === ' ') w += 0.28; else if ('iIljtf.,;:\'!|()[]{}'.indexOf(c) >= 0) w += 0.30;
      else if ('mwMW'.indexOf(c) >= 0) w += 0.85; else w += factor;
    }
    return w * size;
  }
  function wrapText(text, maxWidth, size, bold) {
    var words = toAscii(text).split(/\s+/).filter(Boolean);
    var lines = [], line = '';
    for (var i = 0; i < words.length; i++) {
      var test = line ? line + ' ' + words[i] : words[i];
      if (line && stringWidth(test, size, bold) > maxWidth) { lines.push(line); line = words[i]; }
      else line = test;
    }
    if (line) lines.push(line);
    return lines.length ? lines : [''];
  }

  /* ---------------- Colors ---------------- */
  var COL = {
    ink: [0.06, 0.09, 0.16], ink2: [0.28, 0.34, 0.43], muted: [0.42, 0.47, 0.56],
    line: [0.85, 0.88, 0.92], panel: [0.96, 0.97, 0.98], header: [0.10, 0.13, 0.24],
    white: [1, 1, 1], accent: [0.15, 0.39, 0.92],
    under: [0.23, 0.51, 0.96], normal: [0.04, 0.62, 0.45], over: [0.85, 0.47, 0.05], obese: [0.88, 0.24, 0.24],
  };
  var CAT_COLOR = { underweight: COL.under, normal: COL.normal, overweight: COL.over, obese: COL.obese };

  /* ---------------- Content-stream builder ---------------- */
  function Page() { this.ops = []; }
  Page.prototype.fill = function (rgb) { this.ops.push(num(rgb[0]) + ' ' + num(rgb[1]) + ' ' + num(rgb[2]) + ' rg'); };
  Page.prototype.stroke = function (rgb) { this.ops.push(num(rgb[0]) + ' ' + num(rgb[1]) + ' ' + num(rgb[2]) + ' RG'); };
  Page.prototype.rectFill = function (x, y, w, h, rgb) { this.fill(rgb); this.ops.push(num(x) + ' ' + num(y) + ' ' + num(w) + ' ' + num(h) + ' re f'); };
  Page.prototype.rectStroke = function (x, y, w, h, rgb, lw) { this.stroke(rgb); this.ops.push(num(lw || 0.8) + ' w'); this.ops.push(num(x) + ' ' + num(y) + ' ' + num(w) + ' ' + num(h) + ' re S'); };
  Page.prototype.line = function (x1, y1, x2, y2, rgb, lw) { this.stroke(rgb); this.ops.push(num(lw || 0.8) + ' w'); this.ops.push(num(x1) + ' ' + num(y1) + ' m ' + num(x2) + ' ' + num(y2) + ' l S'); };
  Page.prototype.text = function (x, y, size, text, opts) {
    opts = opts || {};
    var font = opts.bold ? '/F2' : '/F1';
    this.fill(opts.color || COL.ink);
    this.ops.push('BT ' + font + ' ' + num(size) + ' Tf ' + num(opts.tracking || 0) + ' Tc 1 0 0 1 ' + num(x) + ' ' + num(y) + ' Tm (' + pdfEscape(text) + ') Tj ET');
  };

  /* ================= BMI scale bar ================= */
  function drawScaleBar(page, x, y, w, h, bmi, core_) {
    var C = core_ || core;
    var min = C ? C.SCALE_MIN : 10, max = C ? C.SCALE_MAX : 45;
    var bounds = [min, 18.5, 25, 30, max];
    var segCols = [COL.under, COL.normal, COL.over, COL.obese];
    for (var i = 0; i < 4; i++) {
      var x0 = x + (bounds[i] - min) / (max - min) * w;
      var x1 = x + (bounds[i + 1] - min) / (max - min) * w;
      page.rectFill(x0, y, x1 - x0, h, segCols[i]);
    }
    // threshold ticks
    [18.5, 25, 30].forEach(function (t) {
      var tx = x + (t - min) / (max - min) * w;
      page.line(tx, y - 2, tx, y + h + 2, COL.white, 1);
    });
    // marker
    var pct = C ? C.scalePct(bmi) : Math.min(Math.max((bmi - min) / (max - min) * 100, 0), 100);
    var mx = x + pct / 100 * w;
    page.line(mx, y - 4, mx, y + h + 4, COL.ink, 1.6);
    // small triangle marker
    page.ops.push(COL.ink[0] + ' ' + COL.ink[1] + ' ' + COL.ink[2] + ' rg');
    var triY = y + h + 5;
    page.ops.push(num(mx - 4) + ' ' + num(triY) + ' m ' + num(mx + 4) + ' ' + num(triY) + ' l ' + num(mx) + ' ' + num(triY + 6) + ' l f');
    return { markerX: mx };
  }

  /* ================= Build report ================= */
  function buildBmiReportPdf(data) {
    data = data || {};
    var C = core;
    var unit = data.unit === 'imperial' ? 'imperial' : 'metric';
    var weightUnit = unit === 'imperial' ? 'lbs' : 'kg';
    var LB_PER_KG = C ? C.LB_PER_KG : 2.2046226218487757;

    var bmi = typeof data.bmi === 'number' && isFinite(data.bmi) ? data.bmi : null;
    var category = data.categoryKey || (C && bmi !== null ? C.getCategory(bmi).key : null);
    var catInfo = (C ? C.CATEGORIES : []).filter(function (c) { return c.key === category; })[0] ||
      { label: data.categoryLabel || 'Unknown', rangeLabel: '' };
    var catLabel = data.categoryLabel || catInfo.label || 'Unknown';
    var catRange = data.categoryRange || catInfo.rangeLabel || '';
    var catColor = CAT_COLOR[category] || COL.accent;

    // healthy weight range (kg → display unit)
    var hwLow = null, hwHigh = null;
    if (data.healthyWeightLowKg != null && data.healthyWeightHighKg != null) {
      hwLow = data.healthyWeightLowKg; hwHigh = data.healthyWeightHighKg;
    } else if (C && typeof data.heightCm === 'number') {
      var r = C.healthyWeightRangeKg(data.heightCm);
      if (r) { hwLow = r.lowKg; hwHigh = r.highKg; }
    }
    function dispWeight(kg) {
      if (kg == null) return '—';
      var v = unit === 'imperial' ? kg * LB_PER_KG : kg;
      return round1(v) + ' ' + weightUnit;
    }
    function round1(n) { return String(Math.round(n * 10) / 10); }

    var bmiMin = C ? C.HEALTHY_BMI_MIN : 18.5;
    var bmiMax = C ? C.HEALTHY_BMI_MAX : 24.9;
    var disclaimer = data.disclaimer || (C ? C.ADULT_DISCLAIMER :
      'BMI is a screening measure, not a medical diagnosis. These adult categories are not intended for children or teenagers. Consult a qualified healthcare professional.');
    var interpretation = data.interpretation || (C ? C.interpretationFor(category) : '');

    var generatedAt = data.generatedAt ? String(data.generatedAt) : new Date().toString();
    var name = (data.name && String(data.name).trim()) ? String(data.name).trim() : null;
    var ageRaw = data.age;
    var age = (ageRaw !== null && ageRaw !== undefined && String(ageRaw).trim() !== '' && isFinite(Number(ageRaw))) ? String(ageRaw).trim() : null;

    var page = new Page();
    var y = PAGE_H - MARGIN;

    /* ---- Header band ---- */
    page.rectFill(0, PAGE_H - 96, PAGE_W, 96, COL.header);
    page.text(MARGIN, PAGE_H - 52, 22, 'BMI Report', { bold: true, color: COL.white });
    page.text(MARGIN, PAGE_H - 74, 10.5, 'Personal Body Mass Index Analysis', { color: [0.80, 0.85, 0.93] });
    // right-aligned generated date
    var dateLabel = 'Generated: ' + generatedAt;
    var dw = stringWidth(dateLabel, 9.5, false);
    page.text(PAGE_W - MARGIN - dw, PAGE_H - 52, 9.5, dateLabel, { color: [0.80, 0.85, 0.93] });
    var sysLabel = unit === 'imperial' ? 'Imperial (lb, ft/in)' : 'Metric (kg, cm)';
    var sw = stringWidth(sysLabel, 9.5, false);
    page.text(PAGE_W - MARGIN - sw, PAGE_H - 70, 9.5, sysLabel, { color: [0.80, 0.85, 0.93] });

    y = PAGE_H - 96 - 26;

    /* ---- Result hero ---- */
    var heroH = 96;
    page.rectFill(MARGIN, y - heroH, CONTENT_W, heroH, COL.panel);
    page.rectStroke(MARGIN, y - heroH, CONTENT_W, heroH, COL.line, 0.8);
    // BMI big number on left
    page.text(MARGIN + 18, y - 30, 11, 'BODY MASS INDEX (BMI)', { bold: true, color: COL.muted, tracking: 0.4 });
    page.text(MARGIN + 18, y - 66, 34, bmi !== null ? bmi.toFixed(2) : '—', { bold: true, color: catColor });
    page.text(MARGIN + 100, y - 60, 11, 'kg/m2', { color: COL.ink2 });
    // category pill on right
    var pillText = catLabel.toUpperCase();
    var pillW = stringWidth(pillText, 11, true) + 24;
    var pillX = PAGE_W - MARGIN - 18 - pillW;
    page.rectFill(pillX, y - 44, pillW, 22, catColor);
    page.text(pillX + 12, y - 39, 11, pillText, { bold: true, color: COL.white });
    page.text(PAGE_W - MARGIN - 18 - stringWidth(catRange, 9.5, false), y - 60, 9.5, catRange, { color: COL.ink2 });
    y -= heroH + 22;

    /* ---- Person & measurements (two columns) ---- */
    var colW = (CONTENT_W - 18) / 2;
    var boxTop = y;
    // Person details
    drawSectionBox(page, MARGIN, boxTop, colW, 'PERSON DETAILS', [
      ['Name', name || 'Not provided'],
      ['Age', age ? age + ' years' : 'Not provided'],
      ['Measurement system', sysLabel],
    ]);
    // Measurements
    drawSectionBox(page, MARGIN + colW + 18, boxTop, colW, 'MEASUREMENTS', [
      ['Height', data.heightDisplay || '—'],
      ['Weight', data.weightDisplay || '—'],
      ['Height (canonical)', typeof data.heightCm === 'number' ? round1(data.heightCm) + ' cm' : '—'],
      ['Weight (canonical)', typeof data.weightKg === 'number' ? round1(data.weightKg) + ' kg' : '—'],
    ]);
    // advance y by tallest box
    y = boxTop - sectionHeight(page, 4) - 22;

    /* ---- Visual scale ---- */
    page.text(MARGIN, y, 11, 'BMI CATEGORY SCALE', { bold: true, color: COL.muted, tracking: 0.4 });
    y -= 14;
    var barX = MARGIN, barW = CONTENT_W, barH = 14;
    if (bmi !== null) drawScaleBar(page, barX, y - barH, barW, barH, bmi, C);
    else { page.rectFill(barX, y - barH, barW, barH, COL.line); }
    y -= barH + 16;
    // scale labels
    var ticks = [{ v: 0, l: '0' }, { v: 18.5, l: '18.5' }, { v: 25, l: '25' }, { v: 30, l: '30' }, { v: 45, l: '45' }];
    var SMIN = C ? C.SCALE_MIN : 10, SMAX = C ? C.SCALE_MAX : 45;
    ticks.forEach(function (t) {
      var tx = barX + (t.v - SMIN) / (SMAX - SMIN) * barW;
      page.text(tx - stringWidth(t.l, 7.5, false) / 2, y - 8, 7.5, t.l, { color: COL.muted });
    });
    // legend
    y -= 14;
    var legend = [
      { c: COL.under, t: 'Underweight <18.5' }, { c: COL.normal, t: 'Normal 18.5-24.9' },
      { c: COL.over, t: 'Overweight 25.0-29.9' }, { c: COL.obese, t: 'Obesity >=30.0' },
    ];
    var lx = MARGIN;
    legend.forEach(function (item) {
      page.rectFill(lx, y - 7, 8, 8, item.c);
      page.text(lx + 12, y - 6, 8, item.t, { color: COL.ink2 });
      lx += stringWidth(item.t, 8, false) + 28;
    });
    y -= 26;

    /* ---- Reference range + healthy weight ---- */
    var refRows = [
      ['Healthy adult BMI range', bmiMin + ' - ' + bmiMax + ' kg/m2'],
      ['Your healthy weight range', (hwLow != null ? dispWeight(hwLow) + ' - ' + dispWeight(hwHigh) : '—')],
      ['Underweight', 'BMI below 18.5'],
      ['Normal weight', 'BMI 18.5 to 24.9'],
      ['Overweight', 'BMI 25.0 to 29.9'],
      ['Obesity', 'BMI 30.0 and above'],
    ];
    drawTable(page, MARGIN, y, CONTENT_W, 'BMI REFERENCE', refRows);
    y -= tableHeight(refRows) + 24;

    /* ---- Calculation ---- */
    page.text(MARGIN, y, 11, 'CALCULATION', { bold: true, color: COL.muted, tracking: 0.4 });
    y -= 16;
    var formula = 'BMI = weight(kg) / height(m)^2';
    page.text(MARGIN, y, 11, formula, { bold: true, color: COL.ink });
    y -= 15;
    var heightM = (typeof data.heightCm === 'number') ? round3(data.heightCm / 100) : null;
    var weightKg = (typeof data.weightKg === 'number') ? round3(data.weightKg) : null;
    var workLine = (weightKg !== null && heightM !== null && bmi !== null)
      ? 'BMI = ' + weightKg + ' kg / (' + heightM + ' m)^2 = ' + bmi.toFixed(2) + ' kg/m2'
      : 'BMI = ' + (bmi !== null ? bmi.toFixed(2) : '—') + ' kg/m2';
    wrapText(workLine, CONTENT_W, 10).forEach(function (ln) { page.text(MARGIN, y, 10, ln, { color: COL.ink2 }); y -= 13; });
    if (unit === 'imperial') {
      wrapText('Imperial inputs converted exactly: 1 lb = 0.45359237 kg; 1 in = 2.54 cm; 1 ft = 12 in. Height/weight above are the values entered.', CONTENT_W, 9).forEach(function (ln) { page.text(MARGIN, y, 9, ln, { color: COL.muted }); y -= 11; });
    }
    y -= 8;
    function round3(n) { return Math.round(n * 1000) / 1000; }

    /* ---- Interpretation ---- */
    if (interpretation) {
      page.text(MARGIN, y, 11, 'INTERPRETATION', { bold: true, color: COL.muted, tracking: 0.4 });
      y -= 15;
      wrapText(interpretation, CONTENT_W, 10).forEach(function (ln) { page.text(MARGIN, y, 10, ln, { color: COL.ink2 }); y -= 13; });
      y -= 6;
    }

    /* ---- Disclaimer box ---- */
    var discLines = wrapText(disclaimer, CONTENT_W - 24, 9);
    var discH = discLines.length * 12 + 18;
    page.rectFill(MARGIN, y - discH, CONTENT_W, discH, [0.94, 0.96, 1.0]);
    page.rectStroke(MARGIN, y - discH, CONTENT_W, discH, COL.line, 0.8);
    page.text(MARGIN + 12, y - 14, 9.5, 'HEALTH DISCLAIMER', { bold: true, color: COL.accent });
    var dy = y - 27;
    discLines.forEach(function (ln) { page.text(MARGIN + 12, dy, 9, ln, { color: COL.ink2 }); dy -= 12; });
    y -= discH + 14;

    /* ---- Footer ---- */
    page.line(MARGIN, 46, PAGE_W - MARGIN, 46, COL.line, 0.8);
    page.text(MARGIN, 32, 8, 'Generated by BMI Pro. No data leaves your device. Adult screening only.', { color: COL.muted });
    page.text(MARGIN, 32 - 11, 8, 'Report date: ' + generatedAt, { color: COL.muted });

    /* ---------------- Assemble PDF ---------------- */
    var content = page.ops.join('\n');
    var contentLen = content.length; // pure ASCII

    var w = new PdfWriter();
    w.pushStr('%PDF-1.4\n');
    w.pushBytes([0x25, 0xE2, 0xE3, 0xCF, 0xD3, 0x0A]); // binary marker

    w.addObj(1, '<< /Type /Catalog /Pages 2 0 R >>');
    w.addObj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
    w.addObj(3,
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + num(PAGE_W) + ' ' + num(PAGE_H) + '] ' +
      '/Resources << /Font << /F1 4 0 R /F2 5 0 R >> /ProcSet [/PDF /Text] >> /Contents 6 0 R >>');
    w.addObj(4, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    w.addObj(5, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
    w.addObj(6, '<< /Length ' + contentLen + ' >>\nstream\n' + content + '\nendstream');

    var xrefOffset = w.bytes.length;
    var size = w.objCount + 1;
    w.pushStr('xref\n0 ' + size + '\n');
    w.pushStr('0000000000 65535 f \n');
    for (var n = 1; n <= w.objCount; n++) w.pushStr(pad10(w.offsets[n]) + ' 00000 n \n');
    w.pushStr('trailer\n<< /Size ' + size + ' /Root 1 0 R >>\nstartxref\n' + xrefOffset + '\n%%EOF\n');

    return w.toUint8Array();
  }

  /* ---------------- Section box helpers ---------------- */
  var BOX_ROW_H = 17, BOX_PAD = 12, BOX_HEAD = 20;
  function sectionHeight(page, rowCount) { return BOX_HEAD + rowCount * BOX_ROW_H + BOX_PAD; }
  function drawSectionBox(page, x, top, w, title, rows) {
    var h = sectionHeight(page, rows.length);
    page.rectFill(x, top - h, w, h, COL.panel);
    page.rectStroke(x, top - h, w, h, COL.line, 0.8);
    page.text(x + BOX_PAD, top - 15, 9.5, title, { bold: true, color: COL.muted, tracking: 0.3 });
    var ry = top - BOX_HEAD - 12;
    rows.forEach(function (r) {
      page.text(x + BOX_PAD, ry, 9.5, r[0], { color: COL.muted });
      var val = toAscii(r[1]);
      var vw = stringWidth(val, 9.5, true);
      var maxV = w - BOX_PAD * 2 - stringWidth(r[0], 9.5, false) - 10;
      if (vw > maxV) { // trim with ellipsis
        while (val.length > 1 && stringWidth(val + '...', 9.5, true) > maxV) val = val.slice(0, -1);
        val = val + '...';
      }
      page.text(x + w - BOX_PAD - stringWidth(val, 9.5, true), ry, 9.5, val, { bold: true, color: COL.ink });
      ry -= BOX_ROW_H;
    });
    return h;
  }

  /* ---------------- Table helpers ---------------- */
  var TABLE_ROW_H = 18;
  function tableHeight(rows) { return 24 + rows.length * TABLE_ROW_H + 6; }
  function drawTable(page, x, top, w, title, rows) {
    page.text(x, top, 11, title, { bold: true, color: COL.muted, tracking: 0.4 });
    var ty = top - 12;
    var labelW = w * 0.5;
    rows.forEach(function (r, i) {
      var rowTop = ty - i * TABLE_ROW_H;
      if (i % 2 === 0) page.rectFill(x, rowTop - TABLE_ROW_H + 4, w, TABLE_ROW_H, COL.panel);
      page.text(x + 8, rowTop - TABLE_ROW_H + 8, 9.5, r[0], { color: COL.ink2 });
      page.text(x + labelW, rowTop - TABLE_ROW_H + 8, 9.5, r[1], { bold: true, color: COL.ink });
    });
    var totalH = rows.length * TABLE_ROW_H;
    page.line(x, ty - totalH + 2, x + w, ty - totalH + 2, COL.line, 0.8);
  }

  return {
    buildBmiReportPdf: buildBmiReportPdf,
    toAscii: toAscii,
    pdfEscape: pdfEscape,
    _internal: { PdfWriter: PdfWriter, wrapText: wrapText, stringWidth: stringWidth },
  };
});
