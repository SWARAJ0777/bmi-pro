# BMI Pro — Smart BMI Calculator (v2.0, production-grade)

A **professional, accurate, secure, responsive** Body Mass Index calculator.
**Vanilla HTML/CSS/JavaScript — zero runtime dependencies, works fully offline, no build step.**
No fabricated data, no randomness; every number is derived from real user input.

> **Health disclaimer:** BMI is a **screening measure, not a medical diagnosis**.
> The adult categories below **are not intended for children or teenagers**.
> For personal health advice, consult a qualified healthcare professional.

---

## 1. What it does

- **Accurate BMI** — `BMI = weight(kg) / height(m)²`, computed at **full internal precision**, rounded **only for display** (2 dp).
- **Metric (kg + cm)** and **Imperial (lb + ft/in)** with exact conversions
  (`1 lb = 0.45359237 kg`, `1 in = 2.54 cm`, `1 ft = 12 in`); unit switching converts **all** fields correctly with no data loss.
- **Standard adult classification** (on the *unrounded* BMI):

  | BMI | Category |
  |---|---|
  | Below 18.5 | Underweight |
  | 18.5 – 24.9 | **Normal weight** |
  | 25.0 – 29.9 | Overweight |
  | 30.0 and above | Obesity |

  Boundary values (18.5, 24.9, 25.0, 29.9, 30.0) are classified correctly.

- **Strict input validation** — prevents **empty, invalid (non-numeric), zero, negative, and non-finite** values (incl. `Infinity`/`NaN`, trailing garbage like `175abc`, overflow). `<input type="number">` + a strict decimal parser. Clear, per-field, `aria`-wired error messages. Live re-validation; errors clear when input becomes valid.
- **Advanced results dashboard** (updates automatically as you type; **Calculate BMI** commits + records history):
  - accurate **BMI score** + **classification**
  - **visual indicator**: animated circular gauge + 4-segment category scale with marker + legend (single shared BMI 10→45 mapping)
  - **entered height & weight** (as entered + units)
  - **healthy adult BMI reference range** 18.5 – 24.9 kg/m²
  - **corresponding healthy weight range** for the entered height (18.5·m² … 24.9·m², shown in current units)
  - clear, accurate **interpretation** per category
  - adult-only + not-a-diagnosis disclaimer
- **Individual PDF report — “Download BMI Report.”** A **real, professionally formatted PDF 1.4** generated **on-device, zero dependencies** (`pdf-report.js`). Contains only real data: optional **name & age (when provided)**, height & weight & units, BMI + classification, BMI reference range, healthy weight range, formula, **report generation date**, interpretation, health disclaimer, category scale. **Downloadable + printable.** No fabricated/unrelated info. (Also available in header.)
- **Optional personal details** — name + age are **never stored**; used only to label a PDF you download. Age <18 shows a “not for children/teenagers” note. Name is never injected as HTML; PDF strings are escaped + sanitized.
- **Progress history** — accurate local-storage tracking + DPI-aware canvas line chart with 18.5/25/30 reference lines; no duplicate identical records; cap 100; **confirm** before clearing; corruption-resilient.
- **Goal weight** (optional) — canonical kg, converts on unit switch, accurate “to go” (no fabricated progress %), validated, persisted locally; **no personal name/age stored**.
- **Reset** (clears inputs + result + errors; keeps history/unit/goal) and **recalculate**.
- **Dark / light theme** — persisted, follows OS, no flash; `prefers-reduced-motion`.
- **Accessible** — labelled inputs, focus-visible, `aria-invalid`/`aria-describedby`, `role=switch`, skip link, `aria-live`, keyboard (**Enter** calculates; goal **Enter**; **Esc** closes dialog; focus-trapped confirm), AA contrast, color never the only signal.
- **Responsive** — mobile-first, no horizontal overflow (verified 320→1440 px + real Chromium).

## 2. Privacy & security

- **Everything runs on your device.** No network calls for calculation/report. (Optional Google-Fonts *stylesheet*; system font fallback offline.)
- **No personal-info storage**: name & age are memory-only; never written to `localStorage`; nothing is sent anywhere. Only `bmi-theme`, `bmi-history` (metrics only), `bmi-goal` are stored locally; corrupted storage is recovered.
- **No fabricated data**, no `Math.random`, no `eval`, no `innerHTML` with user data; PDF strings escaped/sanitized (`(` `)` `\`, Unicode→ASCII).
- No secrets/keys. Minimal footprint. No console noise.

## 3. Architecture

```
index.html        app shell, semantic structure, inline SVG sprite, a11y, no external JS
style.css         premium responsive design system (tokens→base→components→responsive→motion)
bmi-core.js       PURE calculation engine (no DOM); UMD (browser global + Node module); unit-tested
pdf-report.js     zero-dependency real-PDF-1.4 writer + report layout; UMD; unit-tested
script.js         application logic: validation, rendering, unit switching, history, goal, theme, PDF wiring
tests/            core.test.js (pure math) · bmi.test.js (jsdom e2e) · pdf.test.js (PDF structure+extraction)
scripts/          lint.js · verify-build.js · e2e.playwright.js (real-browser)
```

**Zero runtime dependencies.** Dev-only: `jsdom`, `pdf-parse`, `playwright`.

## 4. Run

**App (no build):**
```bash
# open index.html directly in any modern browser, or serve the folder:
npx serve .            # then open the printed URL
# or: python -m http.server 8000   (open http://localhost:8000)
```

**Tests / lint / build** (Node ≥ 18):
```bash
npm install
npm run lint        # syntax + HTML wiring checks
npm run build       # verify structure, referenced files, no fabrication, include order
npm test            # test:core + test:app + test:pdf
npm run verify      # lint + build + test

# optional real-browser end-to-end (needs Chromium):
npx playwright install chromium
npm run test:e2e    # render, console, responsive, interactions, real PDF download
```

### Mandatory verification table (all passing)
| Weight | Height | Expected BMI | Result |
|---|---|---|---|
| 70 kg | 175 cm | 22.86 | ✔ |
| 80 kg | 180 cm | 24.69 | ✔ |
| 50 kg | 160 cm | 19.53 | ✔ |
| 90 kg | 170 cm | 31.14 | ✔ |

Plus metric/imperial equivalence, exact conversions, category boundaries, decimals, invalid/empty/zero/negative/non-finite rejection, dynamic updates, reset, PDF accuracy, console-clean, responsive, no-overflow.

## 5. Changes vs. the original upload (fixed bugs)

1. **Unit-switch height loss** — imperial height now populated; weight+height converted across all fields; round trips accurate.
2. **`heightUnitBadge`/labels** mismatch fixed; `goalWeightLabel`/unit synced.
3. **Lax validation** `parseFloat`/`||0` → strict decimal parser; rejects trailing garbage, invalid, empty, zero, negative, non-finite; no silent invalid→0.
4. **Category** `Healthy`→**Normal weight**; **display 1dp→2dp**; classification on unrounded; correct 18.5/25/30 boundaries.
5. **Imperial BMI** now uses exact unit conversion → same BMI as metric for the same person (not 703 approx).
6. **Fabricated data removed** — made-up *health score*, *daily-calorie* estimate, *body-fat* estimate, **`170`/`70` restored-history fallback**, meaningless *goal progress %*.
7. **`.txt` export → real PDF** report; added name/age; complete required content.
8. **Required dashboard fields added** — entered height/weight, healthy range, reference range; **children/teenager** + screening disclaimers.
9. **Fake loading removed**; artificial 260 ms delay removed; `console.info` removed; dead code removed.
10. **Result restoration on reload removed** (clean start; no fabricated result); history still persisted.
11. **Goal** progress math fixed; validated; `Enter`-in-goal no longer double-fires; not inside BMI form.
12. **Keyboard** — Enter submits; goal Enter; Esc; focus trap; `aria`.
13. **Responsive/overflow** fixed; reduced-motion; contrast; `[hidden]` enforcement.
14. **Goal progress `goalFill`** removed; **achievements** removed.

## 6. Features added / removed

**Added:** optional name + age (PDF only, never stored); **professional PDF report** (zero-dep PDF 1.4, printable); explicit children/teenager + screening disclaimers; accurate healthy-weight-range; live full-dashboard auto-update + live errors; `package.json`; real lint + build verification; `tests/core`, `tests/pdf`, jsdom e2e, Playwright e2e; `bmi-core.js` + `pdf-report.js` modules; goal `enter`/unit conversion correctness; dark-mode polish; reduced-motion.

**Removed:** fabricated *health score*, *calorie estimate*, *body-fat estimate*; made-up *achievements*; meaningless *goal progress %*; *`.txt` export*; fake *loading*; *restored-on-reload fabricated result*; `703` imperial shortcut; clutter. (History + chart, goal, theme, validation retained & improved.)

## 7. Limitations

- **No medical/clinical advice** — BMI is screening only; not for children/teenagers; not a diagnosis.
- History/goal persist **locally in this browser** (not synced); clearable; **name/age are never persisted**.
- Unit round-trips are accurate to ~0.1 unit (inputs are rounded for display); BMI always computed from the full value shown.
- **PDF** uses standard Helvetica, A4, single page, ASCII-sanitized; wrapped lines may split long phrases across lines (still valid + printable). Printing depends on your viewer/printer settings.
- Optional Google-Fonts needs network; app + report work offline with system fonts.
- Adult classification only; athletes/older adults/pregnant people may be misclassified (documented).
