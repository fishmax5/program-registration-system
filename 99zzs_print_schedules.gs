// ============================================================================
// 99zzs — PRINTED SCHEDULES: the monthly calendar and the weekly flyer, built
// live from the three Google Calendars, published beside the public pages.
// ============================================================================
//
// WHAT THIS REPLACES. Every month somebody copies last month's Canva calendar
// and retypes ~100 programs into it, and every week the same again for the
// "Week of …" flyer. Both follow written house rules (the monthly calendar's
// style sheet and the weekly flyer's builder), and both drift from the
// calendars the moment a program moves. This file applies those same rules to
// the calendars directly, after each calendar sync from the sheet and once
// each morning, so the printed schedule follows the calendars without anyone
// retyping it. Admin ▸ Sign-In & Door ▸ Rebuild Printed Schedules Now covers
// an edit that can't wait.
//
// WHERE THE DATA COMES FROM, AND WHY NOT THE SNAPSHOT. The public snapshot
// (86) is built for sign-ups: it drops cancelled sessions, past days, tentative
// titles and every all-day event. A printed calendar needs exactly those —
// "No Glee Club" in red, the whole month including last week, and the
// "Center Closed For Winter Holidays" banner. So the builder reads the three
// calendars itself (titles, times, all-day flags and locations only: never
// descriptions, never guests) for the first of this month through the end of
// next month, and applies the publishing standards in code:
//
//   * Page per site: Narberth + Zoom, Ashbridge + Zoom.
//   * Federal holidays close BOTH centres (observed date: Saturday → Friday,
//     Sunday → Monday), as do all-day "Closed"/"Closure" events, which apply
//     to both sites unless they name only one. A closed day shows the closure
//     alone, in red.
//   * The same program at the same time on a site calendar and on Zoom prints
//     once, tagged (H); every other Zoom program is tagged (Z).
//   * Cancelled sessions ("No X", "*No X", "Cancelled X", "CANCELLED…: X")
//     print as "No X" in red, below the day's black lines.
//   * A leading "*" that is NOT a cancellation is a tentative session (20:
//     parseEventTitle) and is held back; the manifest lists what was held.
//   * Titles are trimmed by the house rules (printStandardTitle_).
//   * Text is sized per cell to fill it, never below 8.7px.
//
// WHAT IT MAKES. SVG, laid out here with real font metrics (Liberation Sans,
// which is metric-compatible with Arial, so a browser draws the same lines):
//
//   print/monthly-<site>-<yyyy-mm>.svg            the full grid (every program)
//   print/monthly-<site>-<yyyy-mm>-compact.svg    weekly programs once, on top
//   print/weekly-<site>-<yyyy-mm-dd>.svg          1080×1350, for social posts
//   print/weekly-<site>-<yyyy-mm-dd>-letter.svg   the same flyer on letter paper
//   print/print.json                              the manifest
//   print/index.html                              the gallery staff print from
//
// Apps Script cannot rasterise, so PNG and PDF copies are made by a GitHub
// Action in the Pages repository (tools/print-schedules/ in this repository
// holds it, ready to install). Until it is installed the gallery serves the
// SVGs, which print correctly from any browser.
//
// OFF UNTIL TURNED ON. Publishing rides on the public-pages publisher (99zu)
// and adds nothing to it unless PRINT_SCHEDULES_SETTINGS_V1 says enabled —
// Admin ▸ Sign-In & Door ▸ Printed Schedules on GitHub Pages…. It rebuilds
// when a calendar sync finishes, once each morning from 6 AM (skipped if a
// sync already built that day; the daily sync runs at 5), and on Rebuild
// Printed Schedules Now — never on every hourly public pages run (Max, Dec 15:
// hourly was far too often). And since Dec 18 (Max: "rebuild after each
// relevant cal change") a few minutes after a calendar edit that touches the
// printed months — batched and only when the printed input really moved; the
// queue and its trigger are 99zzu. It pushes only files whose content changed.
//
// QR CODES are drawn here (printQrMatrix_, byte mode, level M), not copied
// from Canva, so their targets are settings, not pictures.

const PRINT_SCHEDULES_SETTINGS_PROP_KEY = 'PRINT_SCHEDULES_SETTINGS_V1';
const PRINT_SCHEDULES_BUILT_PROP_KEY = 'PRINT_SCHEDULES_BUILT_V1';
// The token of the last "redraw everything" (Rebuild Printed Schedules Now). It
// rides in print.json as renderAll; render_print.py redraws every picture when
// it changes, and an ordinary build keeps it, so nothing is redrawn twice.
const PRINT_SCHEDULES_RENDER_TOKEN_PROP_KEY = 'PRINT_SCHEDULES_RENDER_TOKEN_V1';
// The morning build: the first public pages run at or after this local hour
// builds, unless something already built that day.
const PRINT_SCHEDULES_MORNING_HOUR = 6;
const PRINT_SCHEDULES_FOLDER = 'print';
// What the last build was drawn FROM (99zzu, Dec 18): a digest of the events,
// wording, notes, settings and day. A build after a calendar edit whose input
// digest matches draws nothing — a description edit, or the script's own
// registration-link writes, changes no printed line.
const PRINT_SCHEDULES_INPUT_PROP_KEY = 'PRINT_SCHEDULES_INPUT_V1';
// Short hashes of the calendar event ids the last build read (99zzu). An edit
// to one of them is a printed change even when its NEW date is outside the
// printed months — the event was moved off a printed calendar.
const PRINT_SCHEDULES_EVENT_IDS_PROP_KEY = 'PRINT_SCHEDULES_EVENT_IDS_V1';

const PRINT_SCHEDULES_DEFAULTS = {
  enabled: false,
  allLinksUrl: 'https://www.newhorizonsseniorcenter.org/',
  donateUrl: 'https://givebutter.com/c/NewHorizonsSeniorCenter',
  appealUrl: 'https://givebutter.com/c/nh-annual-appeal-2026-27-o5ldiw',
  appealLabel: 'Annual Appeal',
  sites: ['Narberth', 'Ashbridge'],
  // Monthly pages default to the Canva-made backgrounds that ship with the
  // builder (tools/print-schedules/backgrounds/, copied into print/backgrounds/).
  backgrounds: { monthly: 'monthly-{site}.png', weekly: '', letter: '' },
  overlay: {},
  // Single calendar mode (Max, Dec 15): '' builds one calendar per site; a
  // site name puts both sites' programs on that site's calendar, each of the
  // other site's lines labeled "@ Narberth" (or "@ Ashbridge").
  singleCalendar: ''
};

const PRINT_SITE_INFO = {
  Narberth: {
    slug: 'narberth', upper: 'NARBERTH', place: 'NARBERTH', line2: '100 CONWAY AVE',
    address: '100 Conway Ave, Narberth, PA 19072', accent: '#c9971c',
    headerInk: '#6b2e0e', headerPlace: ['100 CONWAY AVE']
  },
  Ashbridge: {
    slug: 'ashbridge', upper: 'ASHBRIDGE', place: 'ASHBRIDGE HOUSE', line2: 'BRYN MAWR',
    address: 'Ashbridge House, 1301 Montgomery Ave, Bryn Mawr, PA 19010', accent: '#3f8f3a',
    headerInk: '#304902', headerPlace: ['ASHBRIDGE HOUSE', 'BRYN MAWR']
  }
};
// The pages are a see-through LAYER (text, grid, labels and tinted squares)
// that goes on top of a background Max designs. Each paint is "#color opacity"
// (or "none"), so the office can retune it from Script Properties without code.
const PRINT_OVERLAY_DEFAULTS = {
  textOpacity: 1,                 // solid text (Max, Dec 13)
  ink: '#111111', labelInk: '#1c4a44', red: '#e01b1b',
  panel: '#ffffff 0.55',          // every day square, and the label cards
  grid: '#1c4a44 0.7',            // grid lines
  bar: '#1c4a44 0.82',            // weekday bar, weekly header and footer bands
  highlights: {
    closed: '#ff2828 0.22',       // a closed day
    cancelled: 'none',            // a day with a "No X" line
    everyWeek: '#f2c94c 0.32',    // the compact layout's every-week row
    alsoThisMonth: '#f2c94c 0.4', // the weekend strip
    dayBand: '#f1e6dc',           // every other day on the weekly flyer, the Canva template's beige (Max, Dec 15)
    offMonth: 'none',             // squares before the 1st and after the last day
    note: '#f2c94c 0.25'          // a Calendar Notes box across empty squares
  }
};
// Background files, looked up next to the pages (print/backgrounds/) unless a
// full https link. {site} becomes narberth/ashbridge, {layout} full/compact.
const PRINT_BACKGROUND_KEYS = ['monthly', 'weekly', 'letter'];
const PRINT_BACKGROUND_DIR = 'backgrounds/';
const PRINT_PHONE = '(610) 664-2544';
const PRINT_WEBSITE = 'www.newhorizonsseniorcenter.org';

const PRINT_COLORS = {
  monthBg: '#b8db96', cell: '#ffffff', cellOff: '#d5ebc8', closed: '#ffcbcb',
  ink: '#111111', muted: '#5b6b66', teal: '#1c4a44', red: '#ff2828', sun: '#f2c94c',
  weekBg: '#f7f2e8', weekBand: '#f1e6dc', weekInk: '#1c3d3b', weekRed: '#c0392b',
  footer: '#1e4544', cream: '#fff7da'
};

const PRINT_FONT_FAMILY = "'Liberation Sans', Arial, Helvetica, sans-serif";
const PRINT_FONT_CHARS = " !\"#$%&'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~–—’‘“”·•éèñüöáíóúàçâêîôû…½°©®™";
const PRINT_FONT_BOLD = '278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584,556,1000,278,278,500,500,333,350,556,556,611,611,611,556,278,611,611,556,556,556,556,278,611,611,1000,834,400,737,737,1000';
// Lato Bold, the weekly flyer's face in Max's Canva template (fontRef YAFdJuFCnaw; widths matched to
// Canva's own text boxes to 0.01 px). Installed by render_print.py from tools/print-schedules/fonts.
const PRINT_FONT_LATO_BOLD = '243,281,396,580,580,820,724,212,274,274,425,580,234,373,238,466,580,580,580,580,580,580,580,580,580,580,258,270,580,580,580,460,844,694,658,662,760,575,566,726,770,296,430,686,520,945,770,808,619,808,643,548,600,742,694,1051,670,648,606,314,466,314,580,466,400,508,568,482,568,534,358,528,564,254,254,534,248,838,564,574,568,568,373,440,372,564,528,802,522,528,460,306,261,306,580,580,798,220,220,386,386,274,580,534,534,564,564,574,508,254,574,564,508,483,508,534,254,574,564,772,736,416,824,824,756';
const PRINT_FONT_REGULAR = '278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584,556,1000,222,222,333,333,333,350,556,556,556,556,556,556,278,556,556,556,500,556,556,278,556,556,1000,834,400,737,737,1000';

/** Settings merged over the defaults. Never throws. */
function readPrintSchedulesSettings_() {
  const out = Object.assign({}, PRINT_SCHEDULES_DEFAULTS);
  try {
    const raw = PropertiesService.getScriptProperties().getProperty(PRINT_SCHEDULES_SETTINGS_PROP_KEY);
    if (raw) {
      const saved = JSON.parse(raw);
      if (saved && typeof saved === 'object') Object.assign(out, saved);
    }
  } catch (err) { /* defaults */ }
  ['allLinksUrl', 'donateUrl', 'appealUrl'].forEach(k => {
    if (!/^https:\/\/[^\s"<>]+$/.test(String(out[k] || ''))) out[k] = '';
  });
  out.enabled = out.enabled === true;
  const bg = Object.assign({}, PRINT_SCHEDULES_DEFAULTS.backgrounds, out.backgrounds || {});
  out.backgrounds = {};
  PRINT_BACKGROUND_KEYS.forEach(k => { out.backgrounds[k] = printBackgroundOk_(bg[k]) ? String(bg[k]) : ''; });
  out.overlay = out.overlay && typeof out.overlay === 'object' ? out.overlay : {};
  out.singleCalendar = PRINT_SITE_INFO[out.singleCalendar] ? out.singleCalendar : '';
  return out;
}

/** A background is a plain file name in print/backgrounds/ or an https link. */
function printBackgroundOk_(v) {
  const s = String(v || '');
  return /^[A-Za-z0-9._{}-]+\.(?:png|jpe?g|svg)$/i.test(s) || /^https:\/\/[^\s"<>]+$/.test(s);
}

/** "#rrggbb 0.5" -> { color, opacity }; "none" or anything unreadable -> null. */
function printPaint_(spec) {
  const m = /^\s*(#[0-9a-f]{3}(?:[0-9a-f]{3})?)\s*(?:\s([01](?:\.\d+)?|\.\d+))?\s*$/i.exec(String(spec || ''));
  if (!m) return null;
  const opacity = m[2] === undefined ? 1 : Math.max(0, Math.min(1, Number(m[2])));
  return { color: m[1], opacity };
}

/** fill attributes for a paint spec, or fill="none". */
function printFill_(spec) {
  const p = printPaint_(spec);
  if (!p || p.opacity === 0) return 'fill="none"';
  return p.opacity >= 1 ? `fill="${p.color}"` : `fill="${p.color}" fill-opacity="${p.opacity}"`;
}
function printStroke_(spec, width) {
  const p = printPaint_(spec);
  if (!p || p.opacity === 0) return '';
  return `stroke="${p.color}"${p.opacity < 1 ? ` stroke-opacity="${p.opacity}"` : ''} stroke-width="${width}"`;
}
/** A rectangle painted with a spec; '' when the spec is "none". */
function printRect_(x, y, w, h, spec, extra) {
  const fill = printFill_(spec);
  if (fill === 'fill="none"' && !(extra || '').includes('stroke=')) return '';
  return `<rect x="${printNum_(x)}" y="${printNum_(y)}" width="${printNum_(w)}" height="${printNum_(h)}" ${fill}${extra ? ' ' + extra : ''}/>`;
}

/** The overlay's look: defaults with any saved overrides that read correctly. */
function printLook_(settings) {
  const saved = (settings && settings.overlay) || {};
  const look = JSON.parse(JSON.stringify(PRINT_OVERLAY_DEFAULTS));
  const color = v => /^#[0-9a-f]{3}(?:[0-9a-f]{3})?$/i.test(String(v || ''));
  const paint = v => String(v).trim().toLowerCase() === 'none' || !!printPaint_(v);
  ['ink', 'labelInk', 'red'].forEach(k => { if (color(saved[k])) look[k] = saved[k]; });
  ['panel', 'grid', 'bar'].forEach(k => { if (saved[k] !== undefined && paint(saved[k])) look[k] = String(saved[k]); });
  const n = Number(saved.textOpacity);
  if (saved.textOpacity !== undefined && n > 0 && n <= 1) look.textOpacity = n;
  Object.keys(look.highlights).forEach(k => {
    const v = saved.highlights && saved.highlights[k];
    if (v !== undefined && paint(v)) look.highlights[k] = String(v);
  });
  return look;
}

/** The href for a background setting, with {site} and {layout} filled in. */
function printBackgroundHref_(spec, site, layout) {
  if (!spec || !printBackgroundOk_(spec)) return '';
  const filled = String(spec).replace(/\{site\}/g, PRINT_SITE_INFO[site] ? PRINT_SITE_INFO[site].slug : '')
    .replace(/\{layout\}/g, layout || '');
  return /^https:\/\//.test(filled) ? filled : PRINT_BACKGROUND_DIR + filled;
}

/**
 * The two pages for one layer: the layer alone (transparent, to drop onto a
 * background by hand) and the layer on its background (or on white when no
 * background is set), which is the one to print.
 */
function printPagePair_(w, h, title, layer, look, bgHref, paper) {
  // White (or the page's paper color) first, so a missing background file still prints cleanly.
  const back = `<rect width="${w}" height="${h}" fill="${paper || '#ffffff'}"/>` + (bgHref
    ? `<image x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="xMidYMid slice" href="${printEsc_(bgHref)}" xlink:href="${printEsc_(bgHref)}"/>`
    : '');
  return {
    overlay: printSvgDocument_(w, h, `${title} (overlay)`, layer, look),
    page: printSvgDocument_(w, h, title, back + layer, look)
  };
}

// ----------------------------------------------------------------------------
// Text metrics (Liberation Sans advance widths, per 1000 em)
// ----------------------------------------------------------------------------

let printFontTables_ = null;
function printFontTable_(bold) {
  if (!printFontTables_) {
    const build = csv => {
      const map = {};
      csv.split(',').forEach((w, i) => { map[PRINT_FONT_CHARS.charAt(i)] = Number(w); });
      return map;
    };
    printFontTables_ = { b: build(PRINT_FONT_BOLD), r: build(PRINT_FONT_REGULAR) };
  }
  return bold ? printFontTables_.b : printFontTables_.r;
}

let printLatoTable_cache = null;
function printLatoTable_() {
  if (!printLatoTable_cache) {
    printLatoTable_cache = {};
    PRINT_FONT_LATO_BOLD.split(',').forEach((w, i) => { printLatoTable_cache[PRINT_FONT_CHARS.charAt(i)] = Number(w); });
  }
  return printLatoTable_cache;
}

/** Width in px of `text` at `size` px. bold: true/undefined (Liberation Bold), false, or 'lato' (Lato Bold). */
function printTextWidth_(text, size, bold) {
  const table = bold === 'lato' ? printLatoTable_() : printFontTable_(bold !== false);
  let units = 0;
  for (const ch of String(text)) units += table[ch] !== undefined ? table[ch] : 600;
  return units * size / 1000;
}

/** Greedy word wrap; `widths` may be a number or [firstLine, rest]. */
function printWrap_(text, size, widths, bold) {
  const first = Array.isArray(widths) ? widths[0] : widths;
  const rest = Array.isArray(widths) ? widths[1] : widths;
  const lines = [];
  let cur = '';
  String(text).split(' ').filter(w => w !== '').forEach(word => {
    const limit = lines.length ? rest : first;
    const cand = cur ? `${cur} ${word}` : word;
    if (cur && printTextWidth_(cand, size, bold) > limit) { lines.push(cur); cur = word; }
    else cur = cand;
  });
  if (cur || !lines.length) lines.push(cur);
  return lines;
}

// ----------------------------------------------------------------------------
// Tags stay whole on their line (Max, Dec 21: "id like to keep tags and titles
// intact on their line if possible. if a tag danlges, try reducing it (Open to
// All -> Open, Enrollment closed -> Closed, Offsite @ PLACE -> Offsite) or
// changing font size or put the whole tag on the next line").
// A bracketed tag is one unit when lines are wrapped, never split partway.
// When it does not fit on the end of a line: its short form, if that fits;
// else the whole tag goes down to the next line. printFitCell_ then tries a
// slightly smaller size (at most PRINT_KEEP_WHOLE_SHRINK of it, never below
// the normal size) that keeps every tag, and then every program, on one line
// before it settles for a moved tag or a wrapped program. Staff add short forms with a Short row whose Find is the tag,
// brackets and all ("[Waitlisting]" -> "[Waitlist]"); those apply first.
// ----------------------------------------------------------------------------
const PRINT_TAG_SHORT = [
  [/^\[\s*Open to All\s*\]$/i, '[Open]'],
  [/^\[\s*Enrollment Closed\s*\]$/i, '[Closed]'],
  [/^\[\s*Offsite\s*@[^\]]*\]$/i, '[Offsite]']
];
// How much smaller (a share of the size) a box may go to keep tags and programs whole.
const PRINT_KEEP_WHOLE_SHRINK = 0.2;

/** A tag's short form ("[Open to All]" -> "[Open]"), or null when it has none. */
function printTagShort_(tag, where) {
  const w = where || {};
  const low = String(tag).trim().toLowerCase().replace(/\s+/g, ' ');
  const rows = ((typeof PRINT_WORDING !== 'undefined' && PRINT_WORDING && PRINT_WORDING.short) || [])
    .filter(r => String(r.find || '').trim().charAt(0) === '[' && printWordingApplies_(r, w.site, w.day));
  for (const r of rows) {
    if (String(r.find).trim().toLowerCase().replace(/\s+/g, ' ') === low) { r.used = true; return r.show; }
  }
  for (const [re, short] of PRINT_TAG_SHORT) {
    if (re.test(String(tag).trim()) && short.toLowerCase() !== low) return short;
  }
  return null;
}

/** The words of `text`, with each [bracketed tag] joined into one unit. */
function printWrapUnits_(text) {
  const units = [];
  let open = null;
  String(text).split(' ').filter(w => w !== '').forEach(word => {
    if (open !== null) {
      open += ' ' + word;
      if (word.indexOf(']') >= 0) { units.push({ text: open, tag: true }); open = null; }
    } else if (word.charAt(0) === '[' && word.indexOf(']') < 0) open = word;
    else units.push({ text: word, tag: word.charAt(0) === '[' && word.slice(-1) === ']' });
  });
  if (open !== null) units.push({ text: open, tag: true });
  return units;
}

/**
 * printWrap_, but a [tag] is never split: its short form if that fits on the
 * line, else the whole tag on the next line. The lines array also carries
 * tagsMoved and tagsShortened.
 */
function printWrapKeepTags_(text, size, widths, bold, where) {
  const first = Array.isArray(widths) ? widths[0] : widths;
  const rest = Array.isArray(widths) ? widths[1] : widths;
  const fits = (t, limit) => printTextWidth_(t, size, bold) <= limit;
  const lines = [];
  let cur = '';
  let moved = 0, shortened = 0;
  const limit = () => (lines.length ? rest : first);
  const add = word => {
    const cand = cur ? `${cur} ${word}` : word;
    if (cur && !fits(cand, limit())) { lines.push(cur); cur = word; }
    else cur = cand;
  };
  printWrapUnits_(text).forEach(unit => {
    if (!unit.tag) { add(unit.text); return; }
    const cand = cur ? `${cur} ${unit.text}` : unit.text;
    if (fits(cand, limit())) { cur = cand; return; }
    const short = printTagShort_(unit.text, where);
    if (short && fits(cur ? `${cur} ${short}` : short, limit())) { cur = cur ? `${cur} ${short}` : short; shortened++; return; }
    // The whole tag on the next line, short if even a line of its own is too narrow.
    if (cur) { lines.push(cur); cur = ''; moved++; }
    if (fits(unit.text, limit())) cur = unit.text;
    else if (short && fits(short, limit())) { cur = short; shortened++; }
    else unit.text.split(' ').forEach(add);
  });
  if (cur || !lines.length) lines.push(cur);
  lines.tagsMoved = moved;
  lines.tagsShortened = shortened;
  return lines;
}

function printEsc_(text) {
  return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function printNum_(n) {
  return String(Math.round(n * 100) / 100);
}

/** One <text> element. opts: size, bold, fill, anchor, italic, spacing, family. */
function printText_(x, y, text, opts) {
  const o = opts || {};
  const attrs = [`x="${printNum_(x)}"`, `y="${printNum_(y)}"`, `font-size="${printNum_(o.size || 12)}"`];
  if (o.family) attrs.push(`font-family="${o.family}"`);
  if (o.weight) attrs.push(`font-weight="${o.weight}"`);
  else if (o.bold !== false) attrs.push('font-weight="bold"');
  if (o.italic) attrs.push('font-style="italic"');
  if (o.anchor) attrs.push(`text-anchor="${o.anchor}"`);
  if (o.spacing) attrs.push(`letter-spacing="${o.spacing}"`);
  attrs.push(`fill="${o.fill || PRINT_COLORS.ink}"`);
  return `<text ${attrs.join(' ')}>${printEsc_(text)}</text>`;
}

// ----------------------------------------------------------------------------
// Days (plain 'yyyy-MM-dd' keys; arithmetic in UTC so no DST surprises)
// ----------------------------------------------------------------------------

const PRINT_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August',
  'September', 'October', 'November', 'December'];
const PRINT_WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function printDayKey_(y, m, d) {
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toISOString().slice(0, 10);
}
function printParseDay_(key) {
  const p = String(key).split('-').map(Number);
  return { y: p[0], m: p[1], d: p[2] };
}
function printAddDays_(key, n) {
  const p = printParseDay_(key);
  return printDayKey_(p.y, p.m, p.d + n);
}
/** 0 = Sunday … 6 = Saturday. */
function printWeekday_(key) {
  const p = printParseDay_(key);
  return new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay();
}
function printDaysInMonth_(y, m) {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}
/** The Monday on or before `key`. */
function printMondayOf_(key) {
  const wd = printWeekday_(key);
  return printAddDays_(key, wd === 0 ? -6 : 1 - wd);
}

/** "10:30" from minutes after midnight (no am/pm, as printed). */
function printClock_(min) {
  const h = Math.floor(min / 60), m = min % 60;
  return `${h % 12 || 12}:${('0' + m).slice(-2)}`;
}

// ----------------------------------------------------------------------------
// Federal holidays (observed). Both centres close on every one.
// ----------------------------------------------------------------------------

function printNthWeekday_(y, m, weekday, n) {
  const first = printDayKey_(y, m, 1);
  const offset = (weekday - printWeekday_(first) + 7) % 7;
  return printAddDays_(first, offset + 7 * (n - 1));
}
function printLastWeekday_(y, m, weekday) {
  const last = printDayKey_(y, m, printDaysInMonth_(y, m));
  return printAddDays_(last, -((printWeekday_(last) - weekday + 7) % 7));
}
function printObserved_(key) {
  const wd = printWeekday_(key);
  return wd === 6 ? printAddDays_(key, -1) : wd === 0 ? printAddDays_(key, 1) : key;
}

/** { 'yyyy-MM-dd': 'Holiday name' } for the observed federal holidays of `year`. */
function printFederalHolidays_(year) {
  const out = {};
  const add = (key, name) => { out[key] = name; };
  add(printObserved_(printDayKey_(year, 1, 1)), "New Year's Day");
  add(printNthWeekday_(year, 1, 1, 3), 'Martin Luther King Jr. Day');
  add(printNthWeekday_(year, 2, 1, 3), "Presidents' Day");
  add(printLastWeekday_(year, 5, 1), 'Memorial Day');
  add(printObserved_(printDayKey_(year, 6, 19)), 'Juneteenth');
  add(printObserved_(printDayKey_(year, 7, 4)), 'Independence Day');
  add(printNthWeekday_(year, 9, 1, 1), 'Labor Day');
  add(printNthWeekday_(year, 10, 1, 2), "Indigenous Peoples' Day");
  add(printObserved_(printDayKey_(year, 11, 11)), 'Veterans Day');
  add(printNthWeekday_(year, 11, 4, 4), 'Thanksgiving');
  add(printObserved_(printDayKey_(year, 12, 25)), 'Christmas');
  // Next New Year's Day, observed on Friday Dec 31 when Jan 1 is a Saturday.
  const next = printObserved_(printDayKey_(year + 1, 1, 1));
  if (next.slice(0, 4) === String(year)) add(next, "New Year's Day");
  return out;
}

// ----------------------------------------------------------------------------
// Titles — the house rules
// ----------------------------------------------------------------------------

const PRINT_CANCEL_PREFIX = /^\s*\*?\s*(?:no\s+|cancel+ed\b[^:]{0,60}:\s*|cancel+ed\s+)/i;
const PRINT_CANCEL_WORD = /[\s:–-]*\(?\bcancel+(?:ed|ation)?\b\)?[\s:!–-]*/i;
const PRINT_CLOSURE = /\bclos(?:ed|ure|ing)\b/i;
// Sign-up status tags as printed, first match wins. Friday T'ai Chi is invite
// only (Dec 16): its dates carry [No Registration], printed as Invite Only.
const PRINT_STATUS_TAGS = [['no registration', 'Invite Only'], ['invite only', 'Invite Only'],
  ['enrollment closed', 'Enrollment Closed'],
  ['current students only', 'Current Students Only'], ['waitlisting', 'Waitlisting'], ['open to all', 'Open to All']];
const PRINT_KEEP_TAGS = { 'time change': '[Time Change]', waitlist: '[Waitlist]' };
// Every tag sits at the end of the title in [square brackets] and is drawn
// lighter than the title (Max's legibility review, Dec 16).
const PRINT_TAG_RE = /\s*\[[^\]]*\]/g;

// (regex on the cleaned, lower-cased title, standard name). First match wins.
// The weekly flyer's list (build.py FIXED), so both print the same names.
const PRINT_FIXED_NAMES = [
  [/^(monday\s+)?t’ai chi( 1)?\b(?!.*(commit|intro|friday|2\b))/, 'T’ai Chi 1'],
  [/^(intro to t’ai chi|t’ai chi w\/ commitment)/, 'Intro to T’ai Chi'],
  [/^(friday\s+)?t’ai chi 2\b|^friday t’ai chi/, 'T’ai Chi 2'],
  [/chair yoga.*palm/, 'Chair Yoga w/ Roe'],
  [/^creative writing\b/, 'Creative Writing w/ Kath Hubbard'],
  [/^low[ -]cost wills$/, 'Low-Cost Wills'],
  [/^knit (and|&) chat$/, 'Knit & Chat'],
  [/^walk (and|&) talk$/, 'Walk & Talk'],
  [/^mah jongg free play \(?experienced only\)?$/, 'Mah Jongg Free Play (Experienced Only)'],
  [/^mah jongg free play – open$/, 'Mah Jongg Free Play Open'],
  [/^mah jongg \(for intermediate players\)$/, 'Mah Jongg (Int)'],
  [/^beginning mah jongg instruction$/, 'Beginning Mah Jongg'],
  [/^glee club rehearsal$/, 'Glee Club'],
  [/^rich – rich conversations$/, 'Rich Conversations'],
  [/^va\/ ?vet ?center outreach$/, 'VA/Vet Center Outreach']
];
const PRINT_TYPOS = [[/Luddington/g, 'Ludington'], [/Herbert\b/g, 'Hebert'], [/^Art [Ww]orkshop:/, 'Art:'], [/\bShafterr\b/g, 'Shafter'],
  [/\bBingocise\b/gi, 'Bingocize'], [/\bHealth Zoom\b/g, 'Health Talk']];

function printTagsOf_(raw) {
  const tags = [];
  String(raw).replace(/\[([^\]]*)\]/g, (m, t) => { tags.push(t.trim()); return m; });
  return tags;
}

/** The title's words with tags, stars, (Z)/(H) and filler removed. */
function printBaseClean_(raw) {
  let t = String(raw).replace(/ /g, ' ');
  t = t.replace(/\[[^\]]*\]/g, ' ');
  t = t.replace(/\((?:z|h|zoom|hybrid)\)/gi, ' ');
  t = t.trim().replace(/^\*+/, '').replace(/\*+$/, '').replace(/\*/g, '').trim();
  t = t.replace(/'/g, '’');
  t = t.replace(/(^|[\s(])"/g, '$1“').replace(/"/g, '”');
  t = t.replace(/\s*--+\s*/g, ' – ');
  t = t.replace(/\s*-\s+|\s+-\s*/g, ' – ');
  t = t.replace(/(\s)with(?=\s)/gi, '$1w/');
  t = t.replace(/\bw\/\s*(?=\S)/g, 'w/ ');
  // Filler the tags or the page already say (before the "– w/" collapse below,
  // so "Watercolor: topic w/ Carol" doesn't leave a dangling dash).
  t = t.replace(/\s*–?\s*\btopic\b\s*(?:tba|tbd)?\s*[:?]*\s*\??/gi, ' – ');
  t = t.replace(/\s+zoom\s*$/i, '');
  t = t.replace(/\s*\b(?:Film|Book|Topic)?\s*:\s*\?+\s*$/i, '');
  t = t.replace(/\s*:\s*–\s*/g, ': ').replace(/(?:\s*–)+\s+w\//g, ' w/').replace(/:\s+w\//g, ' w/');
  t = t.replace(/\(possibly\)/gi, ' ').replace(/\s+–\s+hybrid\b/gi, ' ');
  t = t.replace(/\s+\bby\s*$/i, '');
  PRINT_TYPOS.forEach(pair => { t = t.replace(pair[0], pair[1]); });
  t = t.replace(/\bSen\b(?!\.)/g, 'Sen.').replace(/\bMLH\b/g, 'Main Line Health').replace(/\bEdition\b/g, 'Ed.');
  t = t.replace(/\s+/g, ' ').replace(/(\s*–\s*)+/g, ' – ').replace(/^[\s–:]+|[\s–:]+$/g, '');
  return t;
}

/** Strip the site's own name off the front ("Ashbridge Art in Nature Club"). */
function printDropSitePrefix_(t) {
  return t.replace(/^(?:Ashbridge|Narberth)\s+(?!House)/i, '');
}

/**
 * The printed title. mode 'monthly' trims harder (the cells are small);
 * 'weekly' keeps presenters' full names and week counters.
 */
function printStandardTitle_(raw, location, mode) {
  const monthly = mode === 'monthly';
  const tags = printTagsOf_(raw);
  let t = printDropSitePrefix_(printBaseClean_(raw));
  const low = t.toLowerCase();
  for (let i = 0; i < PRINT_FIXED_NAMES.length; i++) {
    if (PRINT_FIXED_NAMES[i][0].test(low)) { t = PRINT_FIXED_NAMES[i][1]; break; }
  }
  if (monthly) {
    t = t.replace(/^Creative Writing w\/ Kath Hubbard$/, 'Creative Writing');
    t = t.replace(/\b(?:Zoom|Class|Workshop)\b/gi, ' ').replace(/\s+Only\b/g, '');
    t = t.replace(/\(\s*\)/g, '').replace(/\s+/g, ' ').replace(/^[\s–:]+|[\s–:]+$/g, '');
    t = t.replace(/\s+:/g, ':').replace(/\bw\/\s+:/, 'w/');
  }
  // A week counter typed in round brackets ("Bingocize (Week 3/10)") counts as a tag too.
  t = t.replace(/\s*\(\s*week\s*(\d+)\s*(?:of|\/)\s*(\d+)\s*\)/i, (m, a, b) => { tags.push(`Week ${a} of ${b}`); return ''; }).trim();
  // One place, one style: every tag goes at the end, in square brackets.
  // Sign-up status first (it decides whether someone can come), the week count last.
  const tail = [];
  const lower = tags.map(x => x.toLowerCase());
  const status = PRINT_STATUS_TAGS.filter(pair => lower.indexOf(pair[0]) >= 0)[0];
  if (status) tail.push(`[${status[1]}]`);
  if (/chair yoga.*palm/i.test(raw)) tail.push('[Offsite @ PALM]');
  else if (tags.some(x => /^offsite$/i.test(x)) || /\boffsite\b/i.test(raw)) {
    const place = printOffsitePlace_(location);
    tail.push(place ? `[Offsite @ ${place}]` : '[Offsite]');
  }
  tags.forEach(x => { if (PRINT_KEEP_TAGS[x.toLowerCase()]) tail.push(PRINT_KEEP_TAGS[x.toLowerCase()]); });
  if (!monthly) {
    const week = tags.map(x => /^week\s*(\d+)\s*(?:of|\/)\s*(\d+)$/i.exec(x)).filter(Boolean)[0];
    if (week) tail.push(`[Week ${week[1]} of ${week[2]}]`);
  }
  return [t].concat(tail).join(' ').trim();
}

/** The title without its [tags]. */
function printTitleWords_(title) {
  return String(title).replace(PRINT_TAG_RE, '').trim();
}

/**
 * Drops "in Narberth" / "at Narberth" from a title that is getting the
 * [At Narberth] tag, so the site isn't named twice.
 */
function printDropAtPhrase_(title, at) {
  if (!at) return title;
  return String(title).replace(new RegExp(`\\s+(?:in|at|@)\\s+${at}(?:\\s+House)?\\b`, 'i'), '');
}

/**
 * The title as the weekly flyer and monthly calendar print it: the program's
 * name, then its tags. mode 'monthly' keeps Max's (Z)/(H) shorthand, which the
 * calendar's footer explains; elsewhere Zoom is said in words.
 */
function printItemDisplay_(item, mode) {
  let t = printDropAtPhrase_(item.title, item.at);
  const words = printTitleWords_(t);
  const tags = t.slice(words.length).trim();
  const how = item.red ? '' : mode === 'monthly'
    ? (item.hybrid ? '(H)' : item.zoom ? '(Z)' : '')
    : (item.hybrid ? '[Also on Zoom]' : item.zoom ? '[Zoom]' : '');
  // The wording sheet's Tag rows rename these printed tags too.
  const site = item.at || item.site;
  return [words, printWordTag_(how, site, item.day), tags,
    item.at ? printWordTag_(`[At ${item.at}]`, site, item.day) : ''].filter(Boolean).join(' ');
}

/**
 * Wrapped lines split into runs, so tags can be drawn lighter:
 * [[{ text, tag }]] per line. A tag may wrap onto the next line.
 */
function printTagRuns_(lines) {
  let open = false;
  return lines.map(line => {
    const runs = [];
    let rest = String(line);
    if (open) {
      const end = rest.indexOf(']');
      if (end < 0) return [{ text: rest, tag: true }];
      runs.push({ text: rest.slice(0, end + 1), tag: true });
      rest = rest.slice(end + 1);
      open = false;
    }
    const re = /\[[^\]]*\]?|\((?:Z|H)\)/g;
    let last = 0, m;
    while ((m = re.exec(rest))) {
      if (m.index > last) runs.push({ text: rest.slice(last, m.index), tag: false });
      runs.push({ text: m[0], tag: true });
      if (m[0].charAt(0) === '[' && m[0].slice(-1) !== ']') open = true;
      last = m.index + m[0].length;
    }
    if (last < rest.length) runs.push({ text: rest.slice(last), tag: false });
    return runs;
  });
}

/** One line of runs as SVG text, the tags in `tagOpts` (lighter weight, softer color). */
function printRunsText_(x, y, runs, opts, tagOpts) {
  const base = printText_(x, y, runs.map(r => r.text).join(''), opts);
  if (!runs.some(r => r.tag)) return base;
  const t = tagOpts || {};
  const spans = runs.map(r => {
    if (!r.tag) return printEsc_(r.text);
    const a = [];
    if (t.weight) a.push(`font-weight="${t.weight}"`);
    if (t.fill) a.push(`fill="${t.fill}"`);
    return `<tspan ${a.join(' ')}>${printEsc_(r.text)}</tspan>`;
  }).join('');
  return base.replace(/>[^<]*<\/text>$/, `>${spans}</text>`);
}

/** Short venue name ("Ludington Library") or else the town. */
function printOffsitePlace_(location) {
  const parts = String(location || '').split(',').map(p => p.trim()).filter(Boolean);
  if (!parts.length) return '';
  if (parts[0].length <= 18 && !/^\d/.test(parts[0])) return parts[0];
  const st = parts.findIndex(p => /^[A-Z]{2}( \d{5}(-\d{4})?)?$/.test(p));
  return st >= 1 ? parts[st - 1] : '';
}

/** 'cancelled' | 'tentative' | 'normal', and the title without the marker. */
function printClassifyTitle_(raw) {
  const s = String(raw || '').trim();
  // The sync's own reading first (99zzc), so print and sign-up agree on every
  // shape: "Canceled X", "X [Canceled]", "X - CANCELLED", "CANCELLED…: X".
  if (isCancelledProgramTitle(s)) return { kind: 'cancelled', rest: stripProgramStatusPrefix(s) };
  if (PRINT_CANCEL_PREFIX.test(s)) return { kind: 'cancelled', rest: s.replace(PRINT_CANCEL_PREFIX, '') };
  if (/\bcancel+(?:ed|ation)\b/i.test(s)) return { kind: 'cancelled', rest: s.replace(PRINT_CANCEL_WORD, ' ').trim() };
  if (s.charAt(0) === '*') return { kind: 'tentative', rest: s.slice(1).trim() };
  return { kind: 'normal', rest: s };
}

/** Comparison key: the same program on two calendars. */
function printProgramKey_(title) {
  return String(title).toLowerCase().replace(/\[[^\]]*\]/g, '').replace(/[^a-z0-9]/g, '');
}

/** The program's name without its presenter or topic, to spot near-matches ("Art in Nature Club"). */
function printLooseKey_(title) {
  return printProgramKey_(String(title).replace(/^No\s+/, '').split(/\s+w\/\s|\s+–\s|:/)[0]);
}

/** "Center Closed For Winter Holidays" from an all-day closure title. */
function printClosureText_(raw) {
  let t = String(raw).replace(/\*/g, '').replace(/\b(?:Ashbridge|Narberth)(?:\s+House)?\b/gi, ' ')
    .replace(/\s+/g, ' ').trim();
  const m = /\b(?:center\s+)?clos(?:ed|ure|ing)\b\s*(for|[-–:])?\s*(.*)$/i.exec(t);
  const rest = m ? m[2].trim() : '';
  if (!rest) return 'Center Closed';
  const cap = rest.charAt(0).toUpperCase() + rest.slice(1);
  return m[1] && /for/i.test(m[1]) ? `Center Closed For ${cap}` : `Center Closed – ${cap}`;
}

// ----------------------------------------------------------------------------
// The model: one site's days, with closures, (Z)/(H), cancellations
// ----------------------------------------------------------------------------

// ----------------------------------------------------------------------------
// Max's wording sheet (Dec 16: "spot change labels, tags, etc, in a consistent
// way to overwrite the auto gen text"). One list of rows, read from the sheet
// "Printed Schedule Wording", applied in one place so the weekly flyer, the
// monthly calendar, the phone slides and the text version all agree.
//   Title  Find words in a program's name; Show instead replaces just those
//          words (blank deletes them). [Tags] in Show instead are added.
//   Tag    Rename a tag ([Invite Only], [Zoom], (Z)); a blank Show instead drops it.
//   Label  Replace a whole line of the design's own words (the tagline, the
//          key, a QR caption, a footer line); blank hides the line.
//   Hide   Leave any program whose name has Find off the printed schedules.
//   Short  Words to shorten (or an acronym to use) only in a crowded day box
//          on the monthly calendar ("Computer Tech Support" -> "Tech Help").
//   Fit    How a crowded day box makes room: Find "order" with the steps in
//          Show instead ("cancellations, last names, more"), or "normal size"
//          / "smallest size" with a number. See printFitDayItems_.
// Site (blank = both) and Date (blank = always; one day, or "from to") narrow a row.
// The first matching row of each type wins. Rows that change nothing are listed
// in the gallery's notes so a typo doesn't go unnoticed.
// ----------------------------------------------------------------------------
let PRINT_WORDING = null;
const PRINT_WORDING_TYPES = ['title', 'tag', 'label', 'hide', 'short', 'fit'];

/** A day key from a sheet value: Date, "2026-12-18" or "12/18/2026". */
function printWordingDay_(v) {
  if (v instanceof Date || (v && typeof v.getFullYear === 'function')) {
    return printDayKey_(v.getFullYear(), v.getMonth() + 1, v.getDate());
  }
  const s = String(v || '').trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if (m) return printDayKey_(Number(m[1]), Number(m[2]), Number(m[3]));
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  if (m) return printDayKey_(Number(m[3]), Number(m[1]), Number(m[2]));
  return null;
}

/** Rows ({type, find, show, site, date, row}) into rules, and rows it couldn't read. */
function printCompileWording_(rows) {
  const W = { title: [], tag: [], label: [], hide: [], short: [], fit: [], bad: [], at: null };
  (rows || []).forEach((r, i) => {
    const type = String(r.type || '').trim().toLowerCase();
    const find = String(r.find == null ? '' : r.find).trim();
    if (!type) return; // a row with no Type is switched off (the example rows)
    const row = r.row || i + 2;
    const where = `row ${row}`;
    if (PRINT_WORDING_TYPES.indexOf(type) < 0) { W.bad.push({ where, find, why: 'Type should be Title, Tag, Label, Hide, Short or Fit' }); return; }
    if (!find) { W.bad.push({ where, find: r.show || '', why: 'Find is empty' }); return; }
    const siteText = String(r.site || '').trim();
    const site = !siteText || /^(all|both)$/i.test(siteText) ? ''
      : Object.keys(PRINT_SITE_INFO).filter(s => s.toLowerCase() === siteText.toLowerCase())[0];
    if (site === undefined) { W.bad.push({ where, find, why: 'Site should be Ashbridge, Narberth or blank' }); return; }
    let from = '', to = '';
    const dateText = r.date instanceof Date ? r.date : String(r.date == null ? '' : r.date).trim();
    if (dateText instanceof Date || dateText) {
      const parts = dateText instanceof Date ? [dateText] : dateText.split(/\s+(?:to|through|-|–)\s+/i);
      from = printWordingDay_(parts[0]);
      to = parts[1] ? printWordingDay_(parts[1]) : from;
      if (!from || !to) { W.bad.push({ where, find, why: 'Date should look like 2026-12-18, or 2026-12-14 to 2026-12-31' }); return; }
    }
    const tagKey = s => String(s).trim().replace(/^[[(]\s*|\s*[\])]$/g, '').toLowerCase();
    const show = String(r.show == null ? '' : r.show).trim();
    if (type === 'short' && !show) { W.bad.push({ where, find, why: 'Show instead is empty (a Short row needs the shorter words)' }); return; }
    if (type === 'fit') {
      const key = find.toLowerCase().replace(/\s+/g, ' ');
      const rule = { type, row, find, key, site, from, to, used: false };
      if (key === 'order' || key === 'steps') {
        rule.key = 'order';
        rule.steps = /^(off|none)$/i.test(show) ? [] : printFitStepList_(show);
        if (!rule.steps) {
          W.bad.push({ where, find, why: `Show instead should list steps from: ${PRINT_FIT_ALL_STEPS.join(', ')}` });
          return;
        }
      } else if (key === 'normal size' || key === 'smallest size') {
        rule.size = Number(show);
        if (!(rule.size >= 6 && rule.size <= PRINT_MONTHLY.maxSize)) {
          W.bad.push({ where, find, why: `Show instead should be a size from 6 to ${PRINT_MONTHLY.maxSize}` });
          return;
        }
      } else {
        W.bad.push({ where, find, why: 'Find should be order, normal size or smallest size' });
        return;
      }
      W.fit.push(rule);
      return;
    }
    W[type].push({
      type, row, find, low: type === 'tag' ? tagKey(find) : find.toLowerCase().replace(/\s+/g, ' '),
      show: String(r.show == null ? '' : r.show).trim(), site, from, to, used: false
    });
  });
  return W;
}

function printWordingApplies_(rule, site, day) {
  if (rule.site && site && rule.site !== site) return false;
  if (rule.from && day && (day < rule.from || day > rule.to)) return false;
  return true;
}

/** True when a Hide row covers this program (raw calendar title or printed words). */
function printWordingHides_(raw, title, site, day) {
  if (!PRINT_WORDING) return false;
  const words = printTitleWords_(title).toLowerCase(), rawLow = String(raw || '').toLowerCase();
  const rule = PRINT_WORDING.hide.filter(r => printWordingApplies_(r, site, day) &&
    (words.indexOf(r.low) >= 0 || rawLow.indexOf(r.low) >= 0))[0];
  if (rule) rule.used = true;
  return !!rule;
}

/** A tag as printed ("[Zoom]", "(Z)") after Tag rows; '' when a row drops it. */
function printWordTag_(tag, site, day) {
  if (!PRINT_WORDING || !tag) return tag;
  const round = /^\(/.test(tag);
  const key = String(tag).trim().replace(/^[[(]\s*|\s*[\])]$/g, '').toLowerCase();
  const rule = PRINT_WORDING.tag.filter(r => r.low === key && printWordingApplies_(r, site, day))[0];
  if (!rule) return tag;
  rule.used = true;
  const inner = rule.show.replace(/^[[(]\s*|\s*[\])]$/g, '');
  if (!inner) return '';
  return round ? `(${inner})` : `[${inner}]`;
}

/**
 * A program's printed title after Title and Tag rows. Title rows match the
 * printed words first, then the calendar's own title (when the printer has
 * already reworded it, the whole name is replaced).
 */
function printWordTitle_(title, raw, site, day) {
  if (!PRINT_WORDING) return title;
  let words = printTitleWords_(title);
  let tags = String(title).match(/\[[^\]]*\]/g) || [];
  const rule = PRINT_WORDING.title.filter(r => printWordingApplies_(r, site, day) &&
    (words.toLowerCase().indexOf(r.low) >= 0 || String(raw || '').toLowerCase().indexOf(r.low) >= 0))[0];
  if (rule) {
    rule.used = true;
    const esc = rule.find.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
    const re = new RegExp(esc, 'gi');
    words = new RegExp(esc, 'i').test(words) ? words.replace(re, () => rule.show) : rule.show;
    const added = words.match(/\[[^\]]*\]/g) || [];
    words = printTitleWords_(words).replace(/\s+/g, ' ').replace(/^[\s–:-]+|[\s–:-]+$/g, '').trim();
    const have = tags.map(t => t.toLowerCase());
    tags = added.filter(t => have.indexOf(t.toLowerCase()) < 0).concat(tags);
  }
  tags = tags.map(t => printWordTag_(t, site, day)).filter(Boolean);
  if (!words) return '';
  return [words].concat(tags).join(' ');
}

/** A line of the design's own words after Label rows; '' hides it. */
function printLabel_(text) {
  const W = PRINT_WORDING;
  if (!W) return text;
  const at = W.at || {};
  const key = String(text).replace(/\s+/g, ' ').trim().toLowerCase();
  const rule = W.label.filter(r => r.low === key && (!r.site || !at.site || r.site === at.site) &&
    (!r.from || !at.from || (r.from <= at.to && r.to >= at.from)))[0];
  if (!rule) return text;
  rule.used = true;
  return rule.show;
}

/** Rows that changed nothing in this build, and rows it couldn't read, for the notes. */
function printWordingChecks_() {
  const W = PRINT_WORDING;
  if (!W) return [];
  const out = W.bad.map(b => ({ day: '', title: `Wording sheet ${b.where}: ${b.find}`, why: b.why }));
  PRINT_WORDING_TYPES.forEach(type => W[type].forEach(r => {
    if (!r.used) out.push({ day: r.from || '', title: `Wording sheet row ${r.row}: ${r.find}`, why: 'wording row matched nothing' });
  }));
  return out;
}

/**
 * A program held away from the centers, by its title ("Chair Yoga - offsite -
 * at The PALM", "[Offsite @ PALM]"). It still runs on a day the centers are
 * closed, so that day prints the closure AND it (Max, Dec 21: "show that the
 * offsite chair yoga is still hapening on the weekly fliers").
 */
function printHeldOffsite_(raw) {
  return /\boff-?site\b/i.test(String(raw || '')) || /chair yoga.*palm/i.test(String(raw || ''));
}

/**
 * events: [{ cal: 'Narberth'|'Ashbridge'|'Zoom', allDay, day, endDay, startMin,
 *            endMin, title, location }] — endDay is exclusive, for all-day events.
 * Returns { site, closed: {day: {text, source}}, days: {day: [item]}, held,
 *           weekend, dropped, checks }.
 */
function printSitePlan_(events, site, fromKey, toKey, mode) {
  const plan = { site, closed: {}, days: {}, held: [], weekend: [], dropped: [], checks: [] };
  const inRange = k => k >= fromKey && k <= toKey;
  const isWeekday = k => { const wd = printWeekday_(k); return wd >= 1 && wd <= 5; };

  for (let y = Number(fromKey.slice(0, 4)); y <= Number(toKey.slice(0, 4)); y++) {
    const fed = printFederalHolidays_(y);
    Object.keys(fed).forEach(k => {
      if (inRange(k) && isWeekday(k)) plan.closed[k] = { text: `Center Closed For ${fed[k]}`, source: 'federal' };
    });
  }
  (events || []).forEach(ev => {
    if (!ev.allDay || ev.cal === 'Zoom' || !PRINT_CLOSURE.test(ev.title)) return;
    const n = /narberth/i.test(ev.title), a = /ashbridge/i.test(ev.title);
    if ((n || a) && !(site === 'Narberth' ? n : a)) return;
    for (let k = ev.day; k < (ev.endDay || printAddDays_(ev.day, 1)); k = printAddDays_(k, 1)) {
      if (inRange(k) && isWeekday(k)) plan.closed[k] = { text: printClosureText_(ev.title), source: 'calendar' };
    }
  });

  // A Title row can reword a closure ("Center Closed For Christmas Day").
  Object.keys(plan.closed).forEach(k => {
    const text = printWordTitle_(plan.closed[k].text, plan.closed[k].text, site, k);
    if (text) plan.closed[k].text = text;
  });

  const twins = {};
  const mine = (events || []).filter(ev => ev.cal === site || ev.cal === 'Zoom')
    .slice().sort((a, b) => (a.cal === 'Zoom' ? 1 : 0) - (b.cal === 'Zoom' ? 1 : 0));
  mine.forEach(ev => {
    if (ev.allDay && ev.cal !== 'Zoom' && PRINT_CLOSURE.test(ev.title)) return;
    const cls = printClassifyTitle_(ev.title);
    const span = [];
    if (ev.allDay) {
      for (let k = ev.day; k < (ev.endDay || printAddDays_(ev.day, 1)); k = printAddDays_(k, 1)) span.push(k);
    } else span.push(ev.day);
    if (cls.kind === 'tentative') {
      span.filter(inRange).forEach(day => plan.held.push({ day, title: String(ev.title).trim(), cal: ev.cal }));
      return;
    }
    const base = printStandardTitle_(cls.rest, ev.location, mode);
    if (!base) return;
    const red = cls.kind === 'cancelled';
    span.forEach(day => {
      if (!inRange(day)) return;
      // Max's wording sheet: per site and day, before twins are matched.
      if (printWordingHides_(ev.title, base, site, day)) return;
      const title = printWordTitle_(base, ev.title, site, day);
      if (!title) return;
      const key = printProgramKey_(title);
      const twinKey = `${day}|${ev.allDay ? -1 : ev.startMin}|${key}|${red}`;
      const twin = twins[twinKey];
      if (twin) {
        if (ev.cal === 'Zoom' && !twin.zoom) twin.hybrid = true;
        return;
      }
      const item = {
        day, cal: ev.cal, allDay: !!ev.allDay, startMin: ev.allDay ? -1 : ev.startMin,
        endMin: ev.allDay ? -1 : ev.endMin, title: red ? `No ${title}` : title, key, red, site,
        zoom: ev.cal === 'Zoom', hybrid: false, raw: String(ev.title).trim(),
        offsite: !red && printHeldOffsite_(ev.title)
      };
      twins[twinKey] = item;
      if (!isWeekday(day)) { plan.weekend.push(item); return; }
      // A closed day keeps only what is held elsewhere (printHeldOffsite_).
      if (plan.closed[day] && !item.offsite) { if (!red) plan.dropped.push(item); return; }
      (plan.days[day] = plan.days[day] || []).push(item);
      if (!red && /\?|\btb[ad]\b|\btopic\b/i.test(item.raw)) {
        plan.checks.push({ day, title: item.raw, why: 'title still has a placeholder' });
      }
    });
  });
  Object.keys(plan.days).forEach(day => plan.days[day].sort(printItemOrder_));
  plan.weekend.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : printItemOrder_(a, b)));
  return plan;
}

/**
 * Single calendar mode: the host site's plan with the other site's programs
 * added, each labeled with its site (item.at). Zoom programs are already on
 * the host plan; a program that is hybrid at the other site replaces the
 * host's Zoom-only line for it. A day closed only at the other site gets a
 * red "Narberth Closed" line; the host's own closures still close the day.
 */
function printMergedPlan_(events, host, fromKey, toKey, mode) {
  const other = Object.keys(PRINT_SITE_INFO).filter(s => s !== host)[0];
  const plan = printSitePlan_(events, host, fromKey, toKey, mode);
  const away = printSitePlan_(events, other, fromKey, toKey, mode);
  plan.single = { host, other };
  const label = it => Object.assign({}, it, { at: other, key: `${it.key}@${other}` });
  const swapZoomTwin = (list, it) => {
    const twin = (list || []).filter(h => h.zoom && h.day === it.day && h.startMin === it.startMin &&
      h.red === it.red && h.key === it.key)[0];
    if (twin) list.splice(list.indexOf(twin), 1);
  };
  Object.keys(away.days).forEach(day => away.days[day].forEach(it => {
    if (it.cal !== other) return;
    if (plan.closed[day] && !it.offsite) { if (!it.red) plan.dropped.push(it); return; }
    const list = plan.days[day] = plan.days[day] || [];
    if (it.hybrid) swapZoomTwin(list, it);
    list.push(label(it));
  }));
  Object.keys(away.closed).forEach(day => {
    if (plan.closed[day]) return;
    const why = printPhoneClosedReason_(away.closed[day].text);
    (plan.days[day] = plan.days[day] || []).push({
      day, cal: other, allDay: true, startMin: -1, endMin: -1, red: true, zoom: false, hybrid: false,
      title: `${other} Closed${why ? ` – ${why}` : ''}`, key: `closed@${other}`, closure: true, why, raw: away.closed[day].text
    });
  });
  away.weekend.filter(it => it.cal === other).forEach(it => {
    if (it.hybrid) swapZoomTwin(plan.weekend, it);
    plan.weekend.push(label(it));
  });
  plan.held = plan.held.concat(away.held.filter(h => h.cal === other));
  plan.checks = plan.checks.concat(away.checks);
  plan.dropped = plan.dropped.concat(away.dropped.filter(d => d.cal === other));
  Object.keys(plan.days).forEach(day => plan.days[day].sort(printItemOrder_));
  plan.weekend.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : printItemOrder_(a, b)));
  return plan;
}

// True time order: a cancelled program ("No Glee Club") sits at its own time,
// after anything else that starts then (Max's review, Dec 16).
function printItemOrder_(a, b) {
  if (a.startMin !== b.startMin) return a.startMin - b.startMin;
  if (a.red !== b.red) return a.red ? 1 : -1;
  return printTitleWords_(a.title).localeCompare(printTitleWords_(b.title));
}

function printItemTime_(item) {
  return item.allDay ? '' : `${printClock_(item.startMin)}–${printClock_(item.endMin)}`;
}

/** "10:30–11:30 Creative Writing (Z)" — the monthly line. */
function printMonthlyLabel_(item) {
  const time = printItemTime_(item);
  return `${time ? time + ' ' : ''}${printItemDisplay_(item, 'monthly')}`;
}

/**
 * The compact calendar's "every week" programs: a program that runs on every
 * open occurrence of its weekday in the month, missing at most one (with at
 * least three occurrences). Returns { byWeekday: {1..5: [item]}, groups }.
 */
function printRecurringPrograms_(plan, monthDays) {
  const open = {};
  monthDays.forEach(day => {
    const wd = printWeekday_(day);
    if (wd < 1 || wd > 5 || plan.closed[day]) return;
    (open[wd] = open[wd] || []).push(day);
  });
  const groups = {};
  monthDays.forEach(day => {
    (plan.days[day] || []).forEach(item => {
      if (item.red || item.allDay) return;
      const wd = printWeekday_(day);
      const g = `${wd}|${item.key}|${item.startMin}|${item.endMin}|${item.zoom}|${item.hybrid}`;
      (groups[g] = groups[g] || { wd, sample: item, days: {} }).days[day] = true;
    });
  });
  const byWeekday = { 1: [], 2: [], 3: [], 4: [], 5: [] };
  const chosen = [];
  Object.keys(groups).forEach(g => {
    const grp = groups[g];
    const openDays = open[grp.wd] || [];
    const count = openDays.filter(d => grp.days[d]).length;
    if (openDays.length >= 3 && count >= openDays.length - 1) {
      grp.openDays = openDays;
      chosen.push(grp);
      byWeekday[grp.wd].push(grp.sample);
    }
  });
  Object.keys(byWeekday).forEach(wd => byWeekday[wd].sort(printItemOrder_));
  return { byWeekday, groups: chosen };
}

/** The plan's day lists with the every-week programs taken out (and "No X" where one is missing). */
function printCompactDays_(plan, recurring) {
  const days = {};
  Object.keys(plan.days).forEach(day => { days[day] = plan.days[day].slice(); });
  recurring.groups.forEach(grp => {
    const s = grp.sample;
    grp.openDays.forEach(day => {
      const list = days[day] = days[day] || [];
      const at = list.findIndex(it => !it.red && it.key === s.key && it.startMin === s.startMin &&
        it.endMin === s.endMin && it.zoom === s.zoom && it.hybrid === s.hybrid);
      if (at >= 0) { list.splice(at, 1); return; }
      // A typo or a new topic can make this week's copy look different; when a
      // program with the same name is there, it isn't missing, so no "No".
      const loose = printLooseKey_(s.title);
      if (list.some(it => !it.red && printLooseKey_(it.title) === loose)) return;
      if (!list.some(it => it.red && printProgramKey_(it.title.replace(/^No\s+/, '')) === s.key)) {
        list.push(Object.assign({}, s, { day, red: true, title: `No ${s.title}`, synthetic: true, allDay: true, startMin: -1 }));
      }
    });
    Object.keys(days).forEach(day => days[day].sort(printItemOrder_));
  });
  return days;
}

// ----------------------------------------------------------------------------
// QR codes — byte mode, error correction level M, versions 1–15.
// The algorithm is the standard one (ISO/IEC 18004), written out after
// Project Nayuki's reference encoder; tests/print_schedules.test.js pins a
// matrix against an independent encoder.
// ----------------------------------------------------------------------------

const PRINT_QR_ECC_M = [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24];
const PRINT_QR_BLOCKS_M = [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10];

function printQrRawModules_(ver) {
  let result = (16 * ver + 128) * ver + 64;
  if (ver >= 2) {
    const numAlign = Math.floor(ver / 7) + 2;
    result -= (25 * numAlign - 10) * numAlign - 55;
    if (ver >= 7) result -= 36;
  }
  return result;
}
function printQrDataCodewords_(ver) {
  return Math.floor(printQrRawModules_(ver) / 8) - PRINT_QR_ECC_M[ver] * PRINT_QR_BLOCKS_M[ver];
}
function printQrAlignment_(ver) {
  if (ver === 1) return [];
  const numAlign = Math.floor(ver / 7) + 2;
  const step = Math.ceil((ver * 4 + 4) / (numAlign * 2 - 2)) * 2;
  const result = [6];
  for (let pos = ver * 4 + 10; result.length < numAlign; pos -= step) result.splice(1, 0, pos);
  return result;
}
function printQrMul_(x, y) {
  let z = 0;
  for (let i = 7; i >= 0; i--) {
    z = (z << 1) ^ ((z >>> 7) * 0x11D);
    z ^= ((y >>> i) & 1) * x;
  }
  return z & 0xFF;
}
function printQrDivisor_(degree) {
  const result = new Array(degree).fill(0);
  result[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < result.length; j++) {
      result[j] = printQrMul_(result[j], root);
      if (j + 1 < result.length) result[j] ^= result[j + 1];
    }
    root = printQrMul_(root, 0x02);
  }
  return result;
}
function printQrRemainder_(data, divisor) {
  const result = divisor.map(() => 0);
  data.forEach(b => {
    const factor = b ^ result.shift();
    result.push(0);
    divisor.forEach((coef, i) => { result[i] ^= printQrMul_(coef, factor); });
  });
  return result;
}
function printUtf8Bytes_(text) {
  const out = [];
  const s = unescape(encodeURIComponent(String(text)));
  for (let i = 0; i < s.length; i++) out.push(s.charCodeAt(i));
  return out;
}

/**
 * The module matrix (true = dark) for `text`, or null if it is too long.
 * `forceMask` (0–7) is for tests; otherwise the lowest-penalty mask is used.
 */
function printQrMatrix_(text, forceMask) {
  const bytes = printUtf8Bytes_(text);
  let ver = 0;
  for (let v = 1; v < PRINT_QR_ECC_M.length; v++) {
    const ccBits = v <= 9 ? 8 : 16;
    if (4 + ccBits + bytes.length * 8 <= printQrDataCodewords_(v) * 8) { ver = v; break; }
  }
  if (!ver) return null;

  // Data bits.
  const bits = [];
  const put = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
  put(4, 4);
  put(bytes.length, ver <= 9 ? 8 : 16);
  bytes.forEach(b => put(b, 8));
  const capacity = printQrDataCodewords_(ver) * 8;
  put(0, Math.min(4, capacity - bits.length));
  put(0, (8 - bits.length % 8) % 8);
  for (let pad = 0xEC; bits.length < capacity; pad ^= 0xEC ^ 0x11) put(pad, 8);
  const data = [];
  for (let i = 0; i < bits.length; i += 8) {
    let b = 0;
    for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
    data.push(b);
  }

  // Error correction, interleaved.
  const numBlocks = PRINT_QR_BLOCKS_M[ver];
  const eccLen = PRINT_QR_ECC_M[ver];
  const rawCodewords = Math.floor(printQrRawModules_(ver) / 8);
  const numShort = numBlocks - rawCodewords % numBlocks;
  const shortLen = Math.floor(rawCodewords / numBlocks);
  const divisor = printQrDivisor_(eccLen);
  const blocks = [];
  for (let i = 0, k = 0; i < numBlocks; i++) {
    const dat = data.slice(k, k + shortLen - eccLen + (i < numShort ? 0 : 1));
    k += dat.length;
    const ecc = printQrRemainder_(dat, divisor);
    if (i < numShort) dat.push(0);
    blocks.push(dat.concat(ecc));
  }
  const codewords = [];
  for (let i = 0; i < blocks[0].length; i++) {
    blocks.forEach((block, j) => {
      if (i !== shortLen - eccLen || j >= numShort) codewords.push(block[i]);
    });
  }

  // Function patterns.
  const size = ver * 4 + 17;
  const modules = [];
  const isFn = [];
  for (let y = 0; y < size; y++) { modules.push(new Array(size).fill(false)); isFn.push(new Array(size).fill(false)); }
  const setFn = (x, y, dark) => { modules[y][x] = dark; isFn[y][x] = true; };
  for (let i = 0; i < size; i++) { setFn(6, i, i % 2 === 0); setFn(i, 6, i % 2 === 0); }
  [[3, 3], [size - 4, 3], [3, size - 4]].forEach(c => {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const xx = c[0] + dx, yy = c[1] + dy;
        if (xx < 0 || yy < 0 || xx >= size || yy >= size) continue;
        const dist = Math.max(Math.abs(dx), Math.abs(dy));
        setFn(xx, yy, dist !== 2 && dist !== 4);
      }
    }
  });
  const align = printQrAlignment_(ver);
  const last = align.length - 1;
  align.forEach((ay, i) => align.forEach((ax, j) => {
    if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) return;
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) setFn(ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }
  }));
  const drawFormat = mask => {
    const fdata = (0 << 3) | mask;   // level M = 0b00
    let rem = fdata;
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    const fbits = ((fdata << 10) | rem) ^ 0x5412;
    const bit = i => ((fbits >>> i) & 1) !== 0;
    for (let i = 0; i <= 5; i++) setFn(8, i, bit(i));
    setFn(8, 7, bit(6)); setFn(8, 8, bit(7)); setFn(7, 8, bit(8));
    for (let i = 9; i < 15; i++) setFn(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) setFn(size - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) setFn(8, size - 15 + i, bit(i));
    setFn(8, size - 8, true);
  };
  drawFormat(0);
  if (ver >= 7) {
    let rem = ver;
    for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1F25);
    const vbits = (ver << 12) | rem;
    for (let i = 0; i < 18; i++) {
      const dark = ((vbits >>> i) & 1) !== 0;
      const a = size - 11 + i % 3, b = Math.floor(i / 3);
      setFn(a, b, dark); setFn(b, a, dark);
    }
  }

  // Codewords, zigzag.
  let n = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const upward = ((right + 1) & 2) === 0;
        const y = upward ? size - 1 - vert : vert;
        if (!isFn[y][x] && n < codewords.length * 8) {
          modules[y][x] = ((codewords[n >>> 3] >>> (7 - (n & 7))) & 1) !== 0;
          n++;
        }
      }
    }
  }

  const maskFns = [
    (x, y) => (x + y) % 2, (x, y) => y % 2, (x, y) => x % 3, (x, y) => (x + y) % 3,
    (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2, (x, y) => x * y % 2 + x * y % 3,
    (x, y) => (x * y % 2 + x * y % 3) % 2, (x, y) => ((x + y) % 2 + x * y % 3) % 2
  ];
  const applyMask = mask => {
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) if (!isFn[y][x] && maskFns[mask](x, y) === 0) modules[y][x] = !modules[y][x];
    }
  };
  let best = typeof forceMask === 'number' ? forceMask : -1;
  if (best < 0) {
    let bestScore = Infinity;
    for (let mask = 0; mask < 8; mask++) {
      applyMask(mask); drawFormat(mask);
      const score = printQrPenalty_(modules);
      if (score < bestScore) { bestScore = score; best = mask; }
      applyMask(mask);
    }
  }
  applyMask(best);
  drawFormat(best);
  return modules;
}

/** The four standard penalty rules, for choosing a mask. */
function printQrPenalty_(m) {
  const size = m.length;
  let score = 0;
  const lineScore = get => {
    for (let a = 0; a < size; a++) {
      let run = 1;
      for (let b = 1; b <= size; b++) {
        if (b < size && get(a, b) === get(a, b - 1)) run++;
        else { if (run >= 5) score += 3 + (run - 5); run = 1; }
      }
      for (let b = 0; b + 7 <= size; b++) {
        const p = [1, 0, 1, 1, 1, 0, 1].every((v, i) => get(a, b + i) === (v === 1));
        if (!p) continue;
        const lightBefore = [1, 2, 3, 4].every(i => b - i < 0 || !get(a, b - i));
        const lightAfter = [0, 1, 2, 3].every(i => b + 7 + i >= size || !get(a, b + 7 + i));
        if (lightBefore || lightAfter) score += 40;
      }
    }
  };
  lineScore((a, b) => m[a][b]);
  lineScore((a, b) => m[b][a]);
  let dark = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (m[y][x]) dark++;
      if (x + 1 < size && y + 1 < size && m[y][x] === m[y][x + 1] && m[y][x] === m[y + 1][x] && m[y][x] === m[y + 1][x + 1]) score += 3;
    }
  }
  score += Math.floor(Math.abs(dark * 20 - size * size * 10) / (size * size)) * 10;
  return score;
}

/** A QR code as an SVG group: white square (with quiet zone) and one dark path. */
function printQrSvg_(text, x, y, size, ink) {
  const matrix = text ? printQrMatrix_(text) : null;
  if (!matrix) return '';
  const n = matrix.length + 4;
  const cell = size / n;
  let d = '';
  matrix.forEach((row, r) => row.forEach((dark, c) => {
    if (dark) d += `M${printNum_(x + (c + 2) * cell)} ${printNum_(y + (r + 2) * cell)}h${printNum_(cell)}v${printNum_(cell)}h-${printNum_(cell)}z`;
  }));
  return `<g><rect x="${printNum_(x)}" y="${printNum_(y)}" width="${printNum_(size)}" height="${printNum_(size)}" fill="#ffffff"/>` +
    `<path d="${d}" fill="${ink || '#000000'}" shape-rendering="crispEdges"/></g>`;
}

// ----------------------------------------------------------------------------
// The monthly calendar — landscape letter, 1056 × 816 (11 × 8.5 in at 96 dpi)
// ----------------------------------------------------------------------------

const PRINT_MONTHLY = {
  W: 1056, H: 816, x0: 30, colW: 199, cols: 5, barTop: 166, barH: 38, gridTop: 204,
  gridBottom: 740, footTop: 745, footH: 67, maxSize: 14.5, minSize: 8.7, floorSize: 7.5, lineH: 1.3,
  numberW: 30, numberH: 20,
  dayNameSize: 31.4  // the Canva calendars' weekday names
};

/** The month's weekday cells: [{ day, inMonth }] in week rows of five. */
function printMonthWeeks_(y, m) {
  const first = printDayKey_(y, m, 1);
  const last = printDayKey_(y, m, printDaysInMonth_(y, m));
  let start = printMondayOf_(first);
  if (printWeekday_(first) === 0 || printWeekday_(first) === 6) start = printAddDays_(start, 7);
  const weeks = [];
  for (let monday = start; monday <= last; monday = printAddDays_(monday, 7)) {
    const row = [];
    for (let i = 0; i < 5; i++) {
      const day = printAddDays_(monday, i);
      row.push({ day, inMonth: day >= first && day <= last });
    }
    if (row.some(c => c.inMonth)) weeks.push(row);
  }
  return weeks;
}

/**
 * Lays out one cell's lines: the largest size (step 0.1) at which every line
 * fits, black first, red below. Returns { size, lines: [{text, red}], fits }.
 */
// labels: [{ text, red }] in time order (a cancelled program at its own time).
function printFitCell_(labels, width, height, opts) {
  const o = opts || {};
  const max = o.maxSize || PRINT_MONTHLY.maxSize;
  const min = o.minSize || PRINT_MONTHLY.minSize;
  const lineH = o.lineH || PRINT_MONTHLY.lineH;
  const wrapAll = size => printCellLines_(labels, width, size, o.reserveFirst, o.where);
  const step = size => Math.round((size - 0.1) * 10) / 10;
  // Past the usual floor, a crowded day may shrink to `floor` (flagged in the
  // manifest) so nothing spills into the next week's row.
  const floor = Math.min(min, o.floor || min);
  for (let size = max; size >= floor - 1e-9; size = step(size)) {
    const lines = wrapAll(size);
    if (lines.length * size * lineH > height) continue;
    // A tag that had to go down a line, or a program's line that wrapped: a
    // little smaller may keep it whole on its line. Tags count first. Never
    // more than PRINT_KEEP_WHOLE_SHRINK of the size, never below the normal size;
    // the largest size with the fewest broken lines wins.
    const broken = l => [l.tagsMoved, l.labelsWrapped];
    const fewer = (a, b) => a[0] !== b[0] ? a[0] < b[0] : a[1] < b[1];
    let best = { size, lines, score: broken(lines) };
    if (best.score[0] || best.score[1]) {
      const stop = Math.max(min, size * (1 - PRINT_KEEP_WHOLE_SHRINK));
      for (let s2 = step(size); s2 >= stop - 1e-9; s2 = step(s2)) {
        const l2 = wrapAll(s2);
        if (l2.length * s2 * lineH > height) continue;
        const score = broken(l2);
        if (fewer(score, best.score)) best = { size: s2, lines: l2, score };
        if (!score[0] && !score[1]) break;
      }
    }
    return { size: best.size, lines: best.lines, fits: best.size >= min - 1e-9, overflow: false };
  }
  return { size: floor, lines: wrapAll(floor), fits: false, overflow: true };
}

function printDrawLines_(lines, size, x, top, height, opts) {
  const o = opts || {};
  const lineH = o.lineH || PRINT_MONTHLY.lineH;
  const block = lines.length * size * lineH;
  const start = top + Math.max(0, (height - block) / 2);
  // Tags ([Open to All], (Z)) in regular weight so the program's name stands out.
  const runs = o.tags ? printTagRuns_(lines.map(l => l.text)) : null;
  return lines.map((line, i) => {
    const yy = start + size * 0.95 + i * size * lineH + (lineH - 1) * size / 2;
    const style = { size, fill: line.red ? (o.red || PRINT_COLORS.red) : (o.ink || PRINT_COLORS.ink), anchor: o.anchor };
    // A Calendar Notes line: the label color, in italics.
    if (line.note) return printText_(x, yy, line.text, Object.assign(style, { fill: o.noteInk || style.fill, italic: true }));
    return runs ? printRunsText_(x, yy, runs[i], style, { weight: 'normal' }) : printText_(x, yy, line.text, style);
  }).join('');
}

// ----------------------------------------------------------------------------
// A crowded day box (Max, Dec 16: "cancelation messages should drop first.
// also we should be willing to drop last names, switch to acronyms, etc to save
// space in the box in question. the user should be able to manipulate this").
// The text first shrinks to the normal size, as before. If the box is still too
// full, the steps below run in order, each only as far as the box needs, and
// each change only where it saves a line. Staff change the order (or leave a
// step out) with a Fit row on the wording sheet, and add their own short names
// and acronyms with Short rows; Site and Date narrow either to one box.
//   cancellations  leave "No X" lines off, the latest first (closures stay)
//   short names    the sheet's Short rows, then a few common words (Instr., Beg.)
//   last names     "w/ Kathy Williams" -> "w/ Kathy"; "w/ Prof. Alyssa Stark" -> "w/ Prof. Stark"
//   subtitles      drop a " – “The New World”" ending
//   smaller text   go below the normal size, down to the smallest size
//   end times      "10:30–12:00" -> "10:30"
//   more           leave the last programs off and end with "+2 more"
//   presenters     (not in the usual order) drop "w/ …" altogether
// Every change is listed in the gallery's notes, with the day.
// ----------------------------------------------------------------------------
const PRINT_FIT_STEPS = ['cancellations', 'short names', 'last names', 'subtitles', 'smaller text', 'end times', 'more'];
const PRINT_FIT_ALL_STEPS = PRINT_FIT_STEPS.concat(['presenters']);
// Other words staff may type for a step.
const PRINT_FIT_SAY = {
  cancellation: 'cancellations', cancelled: 'cancellations', cancellations: 'cancellations', 'no lines': 'cancellations',
  short: 'short names', 'short names': 'short names', shorten: 'short names', acronyms: 'short names', abbreviations: 'short names',
  'last name': 'last names', 'last names': 'last names', subtitle: 'subtitles', subtitles: 'subtitles',
  smaller: 'smaller text', 'smaller text': 'smaller text', 'end time': 'end times', 'end times': 'end times',
  more: 'more', '+ more': 'more', '+more': 'more', presenter: 'presenters', presenters: 'presenters'
};
// Common long words, shortened only in a crowded box.
const PRINT_FIT_WORDS = [
  [/\bInstruction\b/g, 'Instr.'], [/\bBeginners\b/g, 'Beg.'], [/\bBeginner\b/g, 'Beg.'],
  [/\bIntermediate\b/g, 'Int.'], [/\bExperienced\b/g, 'Exp.'], [/\bInformation\b/g, 'Info'],
  [/\bIntroduction\b/g, 'Intro'], [/\bProfessor\b/g, 'Prof.'], [/\bSenator\b/g, 'Sen.'],
  [/\bRepresentative\b/g, 'Rep.'], [/\band\b/g, '&'], [/\bthrough\b/g, 'thru']
];

/** A Fit row's step list ("cancellations, last names, more") as step keys, or null if a word isn't a step. */
function printFitStepList_(text) {
  const words = String(text || '').split(/\s*[,;\n]\s*|\s+then\s+/i).map(w => w.trim().toLowerCase()).filter(Boolean);
  if (!words.length) return null;
  const steps = [];
  for (const w of words) {
    const step = PRINT_FIT_SAY[w];
    if (!step) return null;
    if (steps.indexOf(step) < 0) steps.push(step);
  }
  return steps;
}

/** The steps and sizes for one box: { order, normal, smallest }, after Fit rows. */
function printFitPlan_(site, day) {
  const plan = { order: PRINT_FIT_STEPS.slice(), normal: PRINT_MONTHLY.minSize, smallest: PRINT_MONTHLY.floorSize };
  const W = PRINT_WORDING;
  if (!W || !W.fit) return plan;
  const rule = key => W.fit.filter(r => r.key === key && printWordingApplies_(r, site, day))[0];
  const order = rule('order');
  if (order) { order.used = true; plan.order = order.steps.slice(); }
  const normal = rule('normal size');
  if (normal) { normal.used = true; plan.normal = normal.size; }
  const smallest = rule('smallest size');
  if (smallest) { smallest.used = true; plan.smallest = smallest.size; }
  plan.smallest = Math.min(plan.smallest, plan.normal);
  return plan;
}

/** A program's name with the sheet's Short rows, then the common short words. */
function printShortName_(name, site, day) {
  let out = String(name);
  ((PRINT_WORDING && PRINT_WORDING.short) || []).forEach(r => {
    if (!printWordingApplies_(r, site, day)) return;
    const esc = r.find.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
    const re = new RegExp(`(^|[^A-Za-z0-9])${esc}(?=$|[^A-Za-z0-9])`, 'gi');
    out = out.replace(re, (m, lead) => lead + r.show);
  });
  PRINT_FIT_WORDS.forEach(([re, short]) => { out = out.replace(re, short); });
  return out.replace(/\s+/g, ' ').trim();
}

/** "w/ Kathy Williams" -> "w/ Kathy"; with a title, the title and last name ("w/ Prof. Stark"). */
function printFirstNamesOnly_(name) {
  const word = "[A-Z][A-Za-z’'.-]*";
  return String(name).replace(new RegExp(`\\bw\\/\\s+((?:Prof|Dr|Rev|Sen|Rep|Mr|Mrs|Ms)\\.?\\s+)?(${word})((?:\\s+${word}){1,2})(?=$|[\\s,–\\[(])`, 'g'),
    (m, title, first, rest) => {
      if (title) return `w/ ${title.trim()} ${rest.trim().split(/\s+/).pop()}`;
      // Two first names joined ("w/ Kathy & Bob") stay as they are.
      return `w/ ${first}`;
    });
}

/** Drops a " – subtitle" ending, keeping tags. */
function printNoSubtitle_(name) {
  const words = printTitleWords_(name);
  const tags = String(name).slice(words.length).trim();
  const cut = words.replace(/\s+–\s+.*$/, '');
  return cut === words ? String(name) : [cut, tags].filter(Boolean).join(' ');
}

/** Drops "w/ …" (the presenter), keeping tags. */
function printNoPresenter_(name) {
  const words = printTitleWords_(name);
  const tags = String(name).slice(words.length).trim();
  const cut = words.replace(/\s+w\/\s+[^–]*?(?=\s+–\s+|$)/, '');
  return cut === words ? String(name) : [cut, tags].filter(Boolean).join(' ');
}

/**
 * Every label's wrapped lines at `size`, the first line short of the day number.
 * Tags stay whole (printWrapKeepTags_); the array also carries tagsMoved and
 * tagsShortened, which printFitCell_ reads to pick a size. `where` is
 * { site, day } for the wording sheet's Short rows.
 */
function printCellLines_(labels, width, size, reserveFirst, where) {
  const firstW = width - (reserveFirst || 0);
  const lines = [];
  lines.tagsMoved = 0;
  lines.tagsShortened = 0;
  lines.labelsWrapped = 0;
  labels.forEach(label => {
    // A Calendar Notes line is staff's own words and wraps as typed.
    const wrapped = label.note
      ? printWrap_(label.text, size, [lines.length ? width : firstW, width])
      : printWrapKeepTags_(label.text, size, [lines.length ? width : firstW, width], true, where);
    wrapped.forEach(text => lines.push({ text, red: label.red, note: label.note }));
    if (!label.note && wrapped.length > 1) lines.labelsWrapped++;
    lines.tagsMoved += wrapped.tagsMoved || 0;
    lines.tagsShortened += wrapped.tagsShortened || 0;
  });
  return lines;
}

/**
 * Fits one day's programs in its box with the steps above.
 * Returns { size, lines, fits, overflow, changes: [text for the notes] }.
 */
function printFitDayItems_(items, width, height, opts) {
  const o = opts || {};
  const L = PRINT_MONTHLY;
  const plan = printFitPlan_(o.site, o.day);
  const entries = items.map(it => ({
    it, red: !!it.red, keep: !!it.closure || !it.red,
    time: printItemTime_(it), start: it.allDay ? '' : printClock_(it.startMin),
    name: printItemDisplay_(it, 'monthly')
  }));
  // A Short row counts as used wherever its words are printed, crowded or not,
  // so the notes only list rows that match nothing (a typo).
  ((PRINT_WORDING && PRINT_WORDING.short) || []).forEach(r => {
    if (printWordingApplies_(r, o.site, o.day) && entries.some(e => e.name.toLowerCase().indexOf(r.low) >= 0)) r.used = true;
  });
  let more = 0;
  const left = [];
  const textOf = e => `${e.time ? e.time + ' ' : ''}${e.name}`;
  // Calendar Notes for the day come last and are never shortened or left off.
  const labels = () => entries.map(e => ({ text: textOf(e), red: e.red }))
    .concat(more ? [{ text: `+${more} more`, red: false }] : [])
    .concat((o.notes || []).map(text => ({ text, red: false, note: true })));
  let min = plan.normal;
  const where = { site: o.site, day: o.day };
  const lineCount = () => printCellLines_(labels(), width, min, o.reserveFirst, where).length;
  const fitsAt = () => lineCount() * min * L.lineH <= height;
  const result = changes => {
    const fit = printFitCell_(labels(), width, height, { reserveFirst: o.reserveFirst, minSize: min, floor: min, where });
    return { size: fit.size, lines: fit.lines, fits: !fit.overflow, overflow: fit.overflow, changes };
  };
  if (fitsAt()) return result([]);

  const changes = [];
  // One change at a time: the one that saves the most lines (the later program
  // on a tie), until the box fits or no change saves a line.
  const shorten = (change, say) => {
    let n = 0;
    while (!fitsAt()) {
      const before = lineCount();
      let best = null;
      entries.forEach((e, i) => {
        const next = change(e);
        if (!next || (next.name === e.name && next.time === e.time)) return;
        const keep = { name: e.name, time: e.time };
        Object.assign(e, next);
        const saved = before - lineCount();
        Object.assign(e, keep);
        if (saved > 0 && (!best || saved >= best.saved)) best = { e, next, saved };
      });
      if (!best) break;
      Object.assign(best.e, best.next);
      n++;
    }
    if (n) changes.push(say(n));
  };
  for (const step of plan.order) {
    if (fitsAt()) break;
    if (step === 'cancellations') {
      const gone = [];
      while (!fitsAt()) {
        let i = entries.length - 1;
        while (i >= 0 && entries[i].keep) i--;
        if (i < 0) break;
        gone.unshift(printTitleWords_(entries[i].name) || entries[i].name);
        entries.splice(i, 1);
      }
      if (gone.length) changes.push(`left off ${gone.join(', ')}`);
    } else if (step === 'short names') {
      shorten(e => ({ name: printShortName_(e.name, o.site, o.day), time: e.time }),
        n => `shortened ${n} name${n > 1 ? 's' : ''}`);
    } else if (step === 'last names') {
      shorten(e => ({ name: printFirstNamesOnly_(e.name), time: e.time }),
        n => `left off ${n} last name${n > 1 ? 's' : ''}`);
    } else if (step === 'subtitles') {
      shorten(e => ({ name: printNoSubtitle_(e.name), time: e.time }),
        n => `left off ${n} subtitle${n > 1 ? 's' : ''}`);
    } else if (step === 'presenters') {
      shorten(e => ({ name: printNoPresenter_(e.name), time: e.time }),
        n => `left off ${n} presenter${n > 1 ? 's' : ''}`);
    } else if (step === 'end times') {
      shorten(e => ({ name: e.name, time: e.start }),
        n => `left off ${n} end time${n > 1 ? 's' : ''}`);
    } else if (step === 'smaller text') {
      if (plan.smallest < min) {
        min = plan.smallest;
        const fit = printFitCell_(labels(), width, height, { reserveFirst: o.reserveFirst, minSize: plan.normal, floor: min, where });
        if (!fit.overflow) { changes.push(`smaller text (${fit.size}px)`); break; }
        changes.push(`smaller text (${min}px)`);
      }
    } else if (step === 'more') {
      while (!fitsAt()) {
        let i = entries.length - 1;
        while (i >= 0 && entries[i].it.closure) i--;
        if (i < 0 || entries.length < 2) break;
        left.unshift(printTitleWords_(entries[i].name) || entries[i].name);
        entries.splice(i, 1);
        more++;
      }
      if (more) changes.push(`+${more} more (left off ${left.join(', ')})`);
    }
  }
  const out = result(changes);
  if (out.overflow) changes.push(`still too full at ${min}px; the last lines are cut off`);
  return out;
}

// The header labels as Max's Canva calendar has them (Dec 13: "keep the
// original labels on the header from canva", then "copy the designs exactly so
// you get the font"): no cards, the same places, sizes, colors and letter
// spacing, in Canva's own face, Archivo Black (open licence; the renderer
// installs it from tools/print-schedules/fonts). tops are Canva's text boxes
// on the 1056x816 page; spacing is in em, as Canva gives it.
const PRINT_HEADER_FONT = "'Archivo Black', 'Liberation Sans', Arial, Helvetica, sans-serif";
const PRINT_HEADER = {
  Narberth: { left: 178.2, right: 880, place: [53.6, 20, 1.2], phone: 72.6, web: 106 },
  Ashbridge: { left: 176.8, right: 880, place: [48.4, 18.67, 1.08], phone: 90.1, web: 123.5 }
};

/** One header label, centered on cx, its Canva box top at `top`; shrinks to fit maxW. */
function printHeaderLabel_(cx, top, text, size, fill, maxW, spacingEm) {
  // Archivo Black runs up to ~1.19x Liberation Sans Bold's widths.
  const em = spacingEm || 0;
  const est = printTextWidth_(text, size) * 1.2 + em * size * (String(text).length - 1);
  const fit = est > maxW ? size * maxW / est : size;
  return printText_(cx + em * fit / 2, top + fit * 0.93, text,
    { size: fit, anchor: 'middle', fill, family: PRINT_HEADER_FONT, bold: false,
      spacing: em ? printNum_(em * fit) : 0 });
}

/** The header labels: NEW HORIZONS / site / MON YYYY / CALENDAR, and the address side. */
function printMonthlyHeader_(site, y, m, look) {
  // Labels only: the art (arches, wordmark, colors) is the background's.
  const info = PRINT_SITE_INFO[site];
  const at = PRINT_HEADER[site] || PRINT_HEADER.Ashbridge;
  const brown = info.headerInk || look.labelInk;
  const black = look.ink;
  const mon = PRINT_MONTHS[m - 1].slice(0, 3).toUpperCase();
  const out = [];
  out.push(printHeaderLabel_(at.left, 27.7, 'NEW HORIZONS', 19.94, brown, 246, -0.059));
  out.push(printHeaderLabel_(at.left, 51.1, info.upper, 38.2, black, 300));
  out.push(printHeaderLabel_(at.left, 89.4, `${mon} ${y}`, 38.2, black, 290));
  out.push(printHeaderLabel_(at.left, 133.1, 'CALENDAR', 19.94, brown, 246, -0.059));
  const [placeTop, placeSize, placeLh] = at.place;
  (info.headerPlace || [info.place]).forEach((line, i) =>
    out.push(printHeaderLabel_(at.right, placeTop + i * placeSize * placeLh, line, placeSize, brown, 330, -0.079)));
  out.push(printHeaderLabel_(at.right, at.phone, PRINT_PHONE, 33.5, black, 322));
  out.push(printHeaderLabel_(at.right, at.web, PRINT_WEBSITE, 17.33, brown, 336, -0.079));
  return out.join('');
}

// The footer as Max's Canva calendar lays it out (Dec 15): Website and Donate
// QR codes with their labels on the left, the thank-you between them, the
// sign-up notes on the right. Labels in Archivo Black, notes in the body face,
// the same pair of fonts the phone slides use.
function printMonthlyFooter_(settings, look) {
  const L = PRINT_MONTHLY;
  const top = L.footTop, h = L.footH;
  const ink = look.labelInk;
  // No panel: the footer sits on the page's own background (Max, Dec 15).
  const out = [];
  const q = 50, qTop = top + h - q - 3;
  const code = (url, label, x) => {
    out.push(printText_(x + q / 2, qTop - 4, label,
      { size: 10.5, anchor: 'middle', fill: ink, family: PRINT_HEADER_FONT, bold: false, spacing: 0.4 }));
    out.push(printQrSvg_(url, x, qTop, q, ink));
  };
  let x = 40;
  if (settings.allLinksUrl) { code(settings.allLinksUrl, printLabel_('WEBSITE'), x); x += q + 10; }
  ['New Horizons', 'Always Welcomes', 'Your Donations.', 'Thank You!'].forEach((line, i) =>
    out.push(printText_(x + 66, top + 17 + i * 14.5, printLabel_(line), { size: 12.5, anchor: 'middle', fill: ink })));
  x += 132;
  if (settings.donateUrl) code(settings.donateUrl, printLabel_('DONATE'), x);
  out.push(printText_(470, top + 30, printLabel_('Always visit the website for program'), { size: 12, anchor: 'middle', fill: ink, italic: true }));
  out.push(printText_(470, top + 46, printLabel_('details and last-minute updates'), { size: 12, anchor: 'middle', fill: ink, italic: true }));
  ['(Z) ZOOM  |  (H) HYBRID', 'PLEASE SIGN UP FOR ALL PROGRAMS AND LUNCH IN ADVANCE', 'CALL TO GET ONE ON ONE SUPPORT']
    .forEach((line, i) => out.push(printText_(1015, top + 21 + i * 17, printLabel_(line),
      { size: i ? 11.5 : 13, anchor: 'end', fill: i === 1 ? look.ink : ink, family: i ? undefined : PRINT_HEADER_FONT, bold: i ? undefined : false })));
  return out.join('');
}

/** One day cell. */
function printMonthlyCell_(x, y, w, h, cell, items, closed, notes, emptyText, look, extra) {
  const L = PRINT_MONTHLY;
  const H = look.highlights;
  const out = [];
  // Squares: the panel tint, then a highlight for what kind of day it is.
  const outline = printRect_(x, y, w, h, 'none', printStroke_(look.grid, 1));
  if (!cell.inMonth) {
    out.push(printRect_(x, y, w, h, H.offMonth), outline);
    return out.join('');
  }
  out.push(printRect_(x, y, w, h, look.panel));
  if (closed) out.push(printRect_(x, y, w, h, H.closed));
  else if (items.some(it => it.red)) out.push(printRect_(x, y, w, h, H.cancelled));
  out.push(outline);
  out.push(printText_(x + w - 5, y + 17, String(Number(cell.day.slice(8))), { size: 15.4, anchor: 'end', fill: look.ink }));
  const left = x + 5, width = w - 12, top = y + 4, height = h - 8;
  const dayNotes = (extra && extra.notes) || [];
  if (closed) {
    let size = 14, lines;
    for (;;) {
      lines = printWrap_(closed.text, size, width - 10).map(text => ({ text, red: true }))
        .concat(...items.map(it => printWrap_(printMonthlyLabel_(it), size, width - 10).map(text => ({ text, red: !!it.red }))))
        .concat(...dayNotes.map(n => printWrap_(n, size, width - 10).map(text => ({ text, red: false, note: true }))));
      if (size <= 9 || lines.length * size * L.lineH <= h - 26) break;
      size = Math.round((size - 0.5) * 10) / 10;
    }
    out.push(printDrawLines_(lines, size, x + w / 2, y + 20, h - 26, { anchor: 'middle', red: look.red, noteInk: look.labelInk }));
    return out.join('');
  }
  if (!items.length) {
    if (emptyText) {
      const lines = printWrap_(emptyText, 11, width - 16);
      out.push(lines.map((text, i) => printText_(x + w / 2, y + h / 2 + (i - (lines.length - 1) / 2) * 14 + 4, text,
        { size: 11, anchor: 'middle', fill: look.labelInk, bold: false, italic: true })).join(''));
    }
    return out.join('');
  }
  const fit = printFitDayItems_(items, width, height, { reserveFirst: L.numberW, site: (extra || {}).site, day: cell.day, notes: dayNotes });
  if (fit.changes.length && notes) notes.push({ day: cell.day, why: `${items.length} programs: ${fit.changes.join('; ')}` });
  // A cell never draws past its own borders.
  const clip = `cell-${cell.day}-${Math.round(x)}`;
  out.push(`<clipPath id="${clip}"><rect x="${printNum_(x)}" y="${printNum_(y)}" width="${printNum_(w)}" height="${printNum_(h)}"/></clipPath>`);
  out.push(`<g clip-path="url(#${clip})">${printDrawLines_(fit.lines, fit.size, left, top, height, { ink: look.ink, red: look.red, tags: true, noteInk: look.labelInk })}</g>`);
  return out.join('');
}

// ----------------------------------------------------------------------------
// Calendar Notes (Max, Dec 16: "I want a way to add text to the empty boxes,
// or even across the empty boxes"). Rows on the sheet "Calendar Notes":
//   Month  2027-01 (or January 2027)
//   Site   Ashbridge, Narberth or blank for both
//   Where  blank or "first empty boxes": the month's first run of empty boxes,
//          joined into one box; "last empty boxes"; "biggest empty boxes";
//          a date (Jan 6, 1/6, 2027-01-06) or two dates in one week
//          ("Dec 28 to Dec 31"). An empty box gets the note large; a box with
//          programs or a closure gets it as its own last line, which is never
//          shortened or left off.
//   Text   the words; a line break in the cell starts a new line
// A row with no Text is off. Notes that can't be placed go to the notes list.
// ----------------------------------------------------------------------------
const PRINT_MONTH_NAMES_LOW = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august',
  'september', 'october', 'november', 'december'];

/** "2027-01" from 2027-01, 2027-01-15, January 2027, Jan 2027 or 1/2027; '' if not a month. */
function printNoteMonth_(v) {
  const s = String(v == null ? '' : v).trim().toLowerCase();
  let m = /^(\d{4})-(\d{1,2})(?:-\d{1,2})?$/.exec(s);
  if (m) return Number(m[2]) >= 1 && Number(m[2]) <= 12 ? `${m[1]}-${('0' + m[2]).slice(-2)}` : '';
  m = /^([a-z]+)\.?,?\s+(\d{4})$/.exec(s);
  if (m) {
    const i = PRINT_MONTH_NAMES_LOW.findIndex(n => n.indexOf(m[1]) === 0 && m[1].length >= 3);
    return i >= 0 ? `${m[2]}-${('0' + (i + 1)).slice(-2)}` : '';
  }
  m = /^(\d{1,2})\/(\d{4})$/.exec(s);
  if (m) return Number(m[1]) >= 1 && Number(m[1]) <= 12 ? `${m[2]}-${('0' + m[1]).slice(-2)}` : '';
  return '';
}

/** A day key from "Jan 6", "January 6", "1/6", "1/6/2027" or "2027-01-06", near `month` (2027-01). */
function printNoteDay_(text, month) {
  const s = String(text || '').trim().toLowerCase().replace(/,/g, '');
  const y = Number(month.slice(0, 4)), mm = Number(month.slice(5, 7));
  const near = (mo, d) => {
    // The year that puts the day within a month or so of the note's month.
    let best = '';
    [y - 1, y, y + 1].forEach(yy => {
      if (mo < 1 || mo > 12 || d < 1 || d > printDaysInMonth_(yy, mo)) return;
      const gap = Math.abs((yy * 12 + mo) - (y * 12 + mm));
      if (gap <= 1) best = printDayKey_(yy, mo, d);
    });
    return best;
  };
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if (m) return printDayKey_(Number(m[1]), Number(m[2]), Number(m[3]));
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  if (m) return printDayKey_(Number(m[3]), Number(m[1]), Number(m[2]));
  m = /^(\d{1,2})\/(\d{1,2})$/.exec(s);
  if (m) return near(Number(m[1]), Number(m[2]));
  m = /^([a-z]+)\.?\s+(\d{1,2})(?:st|nd|rd|th)?$/.exec(s);
  if (m) {
    const i = PRINT_MONTH_NAMES_LOW.findIndex(n => n.indexOf(m[1]) === 0 && m[1].length >= 3);
    return i >= 0 ? near(i + 1, Number(m[2])) : '';
  }
  m = /^(\d{1,2})$/.exec(s);
  if (m) return near(mm, Number(m[1]));
  return '';
}

/**
 * Where this month's notes go, for one site and layout.
 * isEmpty(cell) says whether a box has nothing in it.
 * Returns { spans: [{ r, from, to, texts }], dayNotes: { day: [text] }, checks }.
 */
function printPlaceCalendarNotes_(rows, y, m, site, weeks, isEmpty) {
  const month = printDayKey_(y, m, 1).slice(0, 7);
  const out = { spans: [], dayNotes: {}, checks: [] };
  const runs = [];
  weeks.forEach((row, r) => {
    let start = -1;
    row.forEach((cell, i) => {
      if (isEmpty(cell)) { if (start < 0) start = i; }
      else if (start >= 0) { runs.push({ r, from: start, to: i - 1 }); start = -1; }
    });
    if (start >= 0) runs.push({ r, from: start, to: row.length - 1 });
  });
  const find = day => {
    for (let r = 0; r < weeks.length; r++) {
      const i = weeks[r].findIndex(c => c.day === day);
      if (i >= 0) return { r, i };
    }
    return null;
  };
  const addSpan = (span, text) => {
    const same = out.spans.filter(s => s.r === span.r && s.from === span.from && s.to === span.to)[0];
    if (same) { same.texts.push(text); return true; }
    if (out.spans.some(s => s.r === span.r && s.from <= span.to && span.from <= s.to)) return false;
    out.spans.push({ r: span.r, from: span.from, to: span.to, texts: [text] });
    return true;
  };
  (rows || []).forEach((row, k) => {
    const text = String(row.text == null ? '' : row.text).replace(/\r/g, '').trim();
    if (!text) return;
    const rowMonth = printNoteMonth_(row.month);
    const label = `Calendar Notes row ${row.row || k + 2}: ${text.split('\n')[0].slice(0, 40)}`;
    if (!rowMonth) {
      out.checks.push({ day: '', title: label, why: 'Month should look like 2027-01 or January 2027' });
      return;
    }
    if (rowMonth !== month) return;
    const siteText = String(row.site || '').trim().toLowerCase();
    if (siteText && !/^(all|both)$/.test(siteText) && siteText !== site.toLowerCase()) return;
    const where = String(row.where == null ? '' : row.where).trim().toLowerCase().replace(/\s+/g, ' ');
    const fail = why => out.checks.push({ day: '', title: label, why });
    if (!where || /^(first )?(empty|blank)( boxes?)?$/.test(where) || /^(last|biggest|largest) (empty|blank)( boxes?)?$/.test(where)) {
      if (!runs.length) { fail('this month has no empty boxes'); return; }
      let pick = runs[0];
      if (/^last/.test(where)) pick = runs[runs.length - 1];
      if (/^(biggest|largest)/.test(where)) pick = runs.reduce((a, b) => (b.to - b.from > a.to - a.from ? b : a));
      if (!addSpan(pick, text)) fail('those boxes already have another note');
      return;
    }
    const parts = where.split(/\s+(?:to|through|thru|-|–)\s+/);
    const days = parts.map(p => printNoteDay_(p, month));
    if (parts.length > 2 || days.some(d => !d)) { fail('Where should be blank, "last empty boxes", a date like Jan 6, or "Dec 28 to Dec 31"'); return; }
    const a = find(days[0]), b = find(days[days.length - 1]);
    if (!a || !b) { fail(`${parts.join(' to ')} is not a weekday on this calendar`); return; }
    if (days.length === 1) {
      const cell = weeks[a.r][a.i];
      if (isEmpty(cell)) { if (!addSpan({ r: a.r, from: a.i, to: a.i }, text)) fail('that box already has another note'); }
      else (out.dayNotes[cell.day] = out.dayNotes[cell.day] || []).push(text);
      return;
    }
    if (a.r !== b.r || b.i < a.i) { fail('a range of boxes has to be in one week, first day first'); return; }
    for (let i = a.i; i <= b.i; i++) {
      if (!isEmpty(weeks[a.r][i])) { fail(`${weeks[a.r][i].day} is not empty; a note across boxes needs empty boxes`); return; }
    }
    if (!addSpan({ r: a.r, from: a.i, to: b.i }, text)) fail('those boxes already have another note');
  });
  return out;
}

/** A note across empty boxes: one box, the words centered and as large as fit. */
function printMonthlyNoteBox_(x, y, w, h, cells, texts, look) {
  const H = look.highlights;
  const out = [];
  out.push(printRect_(x, y, w, h, look.panel), printRect_(x, y, w, h, H.note), printRect_(x, y, w, h, 'none', printStroke_(look.grid, 1)));
  const cellW = w / cells.length;
  let top = y + 6;
  cells.forEach((cell, i) => {
    if (!cell.inMonth) return;
    top = y + 22;
    out.push(printText_(x + (i + 1) * cellW - 5, y + 17, String(Number(cell.day.slice(8))), { size: 15.4, anchor: 'end', fill: look.ink }));
  });
  const width = w - 20, height = y + h - 6 - top;
  const paras = texts.join('\n\n').split('\n');
  const wrapAt = size => {
    const lines = [];
    paras.forEach(p => { if (!p.trim()) lines.push(''); else printWrap_(p.trim(), size, width).forEach(t => lines.push(t)); });
    return lines;
  };
  let size = 18, lines = wrapAt(size);
  const tooBig = (s, ls) => ls.length * s * PRINT_MONTHLY.lineH > height || ls.some(l => printTextWidth_(l, s) > width + 0.5);
  while (size > 9 && tooBig(size, lines)) { size = Math.round((size - 0.5) * 10) / 10; lines = wrapAt(size); }
  const clip = `note-${cells[0].day}-${Math.round(x)}`;
  out.push(`<clipPath id="${clip}"><rect x="${printNum_(x)}" y="${printNum_(y)}" width="${printNum_(w)}" height="${printNum_(h)}"/></clipPath>`);
  out.push(`<g clip-path="url(#${clip})">${printDrawLines_(lines.map(text => ({ text, red: false })), size, x + w / 2, top, height,
    { anchor: 'middle', ink: look.labelInk })}</g>`);
  return out.join('');
}

/** The Calendar Notes sheet's rows, or [] when there is no sheet. Never throws. */
function readPrintCalendarNotes_() {
  try {
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(PRINT_NOTES_SHEET);
    if (!sheet || sheet.getLastRow() < 2) return [];
    const values = sheet.getRange(2, 1, sheet.getLastRow() - 1, 4).getValues();
    const fmt = (v, f) => (v instanceof Date ? Utilities.formatDate(v, TIMEZONE, f) : v);
    return values.map((v, i) => ({ row: i + 2, month: fmt(v[0], 'yyyy-MM'), site: v[1], where: fmt(v[2], 'yyyy-MM-dd'), text: v[3] }))
      .filter(r => String(r.text || '').trim());
  } catch (e) {
    console.warn('Calendar notes not read: ' + (e && e.message));
    return [];
  }
}

/**
 * One site's month as a see-through layer. `layout` 'full' or 'compact'.
 * Returns { svg (the page to print), overlay (the layer alone), notes }.
 */
function printMonthlySvg_(plan, y, m, site, settings, layout) {
  const L = PRINT_MONTHLY;
  const look = printLook_(settings);
  const H = look.highlights;
  const notes = [];
  const weeks = printMonthWeeks_(y, m);
  const monthDays = [];
  for (let d = 1; d <= printDaysInMonth_(y, m); d++) monthDays.push(printDayKey_(y, m, d));
  const monthPrefix = printDayKey_(y, m, 1).slice(0, 7);
  const specials = plan.weekend.filter(it => it.day.slice(0, 7) === monthPrefix);

  let days = plan.days;
  let everyWeek = null;
  if (layout === 'compact') {
    const recurring = printRecurringPrograms_(plan, monthDays);
    days = printCompactDays_(plan, recurring);
    everyWeek = recurring.byWeekday;
  }

  const out = [];
  out.push(printMonthlyHeader_(site, y, m, look));
  // The weekday row as the Canva calendars draw it (Max, Dec 21: "remove the
  // gap between days of the week and the calendar ... match the days of the
  // week to the original font and box fill"): "Monday" in the bold body font,
  // black, about 31px, in squares filled like the day squares below them, and
  // the row runs straight into the grid (barTop + barH = gridTop).
  const dayNames = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
  let daySize = PRINT_MONTHLY.dayNameSize;
  while (daySize > 16 && dayNames.some(n => printTextWidth_(n, daySize) > L.colW - 14)) daySize = Math.round((daySize - 0.5) * 10) / 10;
  dayNames.forEach((name, i) => {
    const x = L.x0 + i * L.colW;
    out.push(printRect_(x, L.barTop, L.colW, L.barH, look.panel));
    out.push(printRect_(x, L.barTop, L.colW, L.barH, 'none', printStroke_(look.grid, 1)));
    out.push(printText_(x + L.colW / 2, L.barTop + L.barH / 2 + daySize * 0.36, printLabel_(name),
      { size: daySize, anchor: 'middle', fill: look.ink }));
  });

  let gridTop = L.gridTop;
  let gridBottom = L.gridBottom;
  if (specials.length) {
    gridBottom -= 24;
    const text = 'ALSO THIS MONTH:  ' + specials.map(it => {
      const wd = PRINT_WEEKDAYS[printWeekday_(it.day)].slice(0, 3);
      const time = printItemTime_(it);
      return `${wd} ${Number(it.day.slice(5, 7))}/${Number(it.day.slice(8))}${time ? ' ' + time : ''} ${it.title}${it.hybrid ? ' (H)' : it.zoom ? ' (Z)' : ''}`;
    }).join('   ·   ');
    const size = Math.max(8.7, Math.min(13, 12.5 * 985 / Math.max(1, printTextWidth_(text, 12.5))));
    out.push(printRect_(30, gridBottom + 3, 995, 20, look.panel, 'rx="4"'));
    out.push(printRect_(30, gridBottom + 3, 995, 20, H.alsoThisMonth, 'rx="4"'));
    out.push(printText_(528, gridBottom + 17.5, text, { size, anchor: 'middle', fill: look.labelInk }));
  }

  if (everyWeek) {
    const width = L.colW - 10;
    const fits = [1, 2, 3, 4, 5].map(wd => everyWeek[wd].map(printMonthlyLabel_));
    let size = 12;
    const linesAt = s => Math.max(1, ...fits.map(labels => labels.reduce((n, l) => n + printWrapKeepTags_(l, s, width, true, { site }).length, 0)));
    while (size > 9.5 && linesAt(size) * size * L.lineH > 150) size = Math.round((size - 0.5) * 10) / 10;
    const h = Math.ceil(18 + linesAt(size) * size * L.lineH + 8);
    fits.forEach((labels, i) => {
      const x = L.x0 + i * L.colW;
      out.push(printRect_(x, gridTop, L.colW, h, look.panel));
      out.push(printRect_(x, gridTop, L.colW, h, H.everyWeek, printStroke_(look.grid, 1)));
      out.push(printText_(x + 5, gridTop + 13, printLabel_('EVERY WEEK · open days'), { size: 9, fill: look.labelInk, spacing: 1 }));
      const lines = [];
      labels.forEach(l => printWrapKeepTags_(l, size, width, true, { site }).forEach(text => lines.push({ text, red: false })));
      out.push(printDrawLines_(lines, size, x + 5, gridTop + 18, h - 22, { ink: look.ink }));
    });
    gridTop += h + 4;
  }

  const rowH = (gridBottom - gridTop) / weeks.length;
  // Calendar Notes: across empty boxes, or a last line in a box with programs.
  const placed = printPlaceCalendarNotes_(settings.calendarNotes, y, m, site, weeks,
    cell => !cell.inMonth || (!(days[cell.day] || []).length && !plan.closed[cell.day]));
  weeks.forEach((row, r) => {
    row.forEach((cell, i) => {
      const span = placed.spans.filter(sp => sp.r === r && sp.from <= i && i <= sp.to)[0];
      if (span) {
        if (span.from === i) {
          out.push(printMonthlyNoteBox_(L.x0 + i * L.colW, gridTop + r * rowH, (span.to - span.from + 1) * L.colW, rowH,
            row.slice(span.from, span.to + 1), span.texts, look));
        }
        return;
      }
      out.push(printMonthlyCell_(L.x0 + i * L.colW, gridTop + r * rowH, L.colW, rowH, cell,
        days[cell.day] || [], cell.inMonth ? plan.closed[cell.day] : null, notes,
        layout === 'compact' ? 'Every-week programs only' : '', look, { site, notes: placed.dayNotes[cell.day] }));
    });
  });
  out.push(printMonthlyFooter_(settings, look));
  const title = `New Horizons ${site} — ${PRINT_MONTHS[m - 1]} ${y}${layout === 'compact' ? ' (compact)' : ''}`;
  const bg = printBackgroundHref_(settings.backgrounds && settings.backgrounds.monthly, site, layout);
  const pair = printPagePair_(L.W, L.H, title, out.join(''), look, bg);
  return { svg: pair.page, overlay: pair.overlay, notes, checks: placed.checks };
}

function printSvgDocument_(w, h, title, body, look) {
  const style = look && look.textOpacity < 1 ? `<style>text{fill-opacity:${look.textOpacity}}</style>` : '';
  return `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" font-family="${printEsc_(PRINT_FONT_FAMILY)}">` +
    `<title>${printEsc_(title)}</title>${style}${body}</svg>\n`;
}

// ----------------------------------------------------------------------------
// The weekly flyer — 1080 × 1350 (and the same flyer on letter paper)
// ----------------------------------------------------------------------------

// Laid out like Max's Canva flyer ("Week of Dec 14 2026", DAHcxOFLHKg; Max, Dec 15:
// "make the weeklies match the canva template better"): green top stripe, teal
// header to y 132, cream page, beige band on every other day, times right-aligned
// at x 390, dots at 416, titles at 437, all in Lato Bold; teal footer from y 1220.
// Spacing follows his "Week of Dec 21 2026" (DAHdbBNRDpI; Max, Dec 15: "use this as
// the basis for weeklies, esp the space saving"): each day is only as tall as its
// rows, a closed day is one red line with no dot and no tint, and spare room is
// shared out with a cap so a light week stays together near the top.
const PRINT_WEEKLY = {
  W: 1080, H: 1350, stripeH: 14, headH: 132, Y0: 138, Y1: 1166, footTop: 1220, gap: 6,
  labelCx: 139, timeRight: 390, titleX: 414, right: 1032, labelH: 104,
  bandX: 41, bandW: 998, maxGrow: 90, maxGrowClosed: 50,
  // (line pitch, band padding, font size), largest first — the weekly builder's steps.
  steps: [[29, 20, 27], [28, 18, 27], [27, 16, 27], [27, 14, 27], [26, 14, 26], [25, 12, 25],
    [24, 12, 24], [22, 10, 22], [20, 8, 20], [18, 8, 18]]
};
// The template's own colors and faces.
const PRINT_WEEKLY_LOOK = {
  paper: '#f7f2e8', head: '#1e4544', soft: '#cfe0dc', ink: '#1c3d3b', red: '#c0392b',
  // Darker than Canva's gold, green and gray so text passes WCAG AA (4.5:1)
  // on the cream page and the beige band (Max's review, Dec 16).
  day: '#6b5220', legend: '#4f5c5a', tag: '#4f5c5a', badge: '#2f7a1f', qrBack: '#c8d1d9'
};
const PRINT_LATO = "Lato, 'Liberation Sans', Arial, Helvetica, sans-serif";
const PRINT_LATO_BLACK = "'Lato Black', Lato, 'Liberation Sans', Arial, Helvetica, sans-serif";
const PRINT_WEEKLY_ACCENT = { Narberth: '#e0b33a', Ashbridge: '#4da72d' };

function printWeekRangeText_(monday) {
  const friday = printAddDays_(monday, 4);
  const a = printParseDay_(monday), b = printParseDay_(friday);
  if (a.m === b.m) return `Week of ${PRINT_MONTHS[a.m - 1]} ${a.d} – ${b.d}, ${b.y}`;
  return `Week of ${PRINT_MONTHS[a.m - 1].slice(0, 3)} ${a.d} – ${PRINT_MONTHS[b.m - 1].slice(0, 3)} ${b.d}, ${b.y}`;
}

/** The week's five days as rows to draw: [{ day, closed, rows: [{time, title, red, dot}] }]. */
function printWeekRows_(plan, monday) {
  const out = [];
  for (let i = 0; i < 5; i++) {
    const day = printAddDays_(monday, i);
    const closed = plan.closed[day];
    // A closed day lists the closure, then anything still held elsewhere.
    const rows = (closed ? [{ time: 'All Day', title: closed.text, red: true }] : [])
      .concat((plan.days[day] || []).map(it => ({
        time: it.allDay ? 'All Day' : printItemTime_(it), title: printItemDisplay_(it, 'weekly'), red: it.red
      })));
    out.push({ day, closed: !!closed, rows });
  }
  return out;
}

/** Picks the largest step at which every day fits. */
function printWeeklyLayout_(days) {
  const L = PRINT_WEEKLY;
  const width = L.right - L.titleX;
  let chosen = null;
  for (let s = 0; s < L.steps.length; s++) {
    const [pitch, pad, size] = L.steps[s];
    days.forEach(d => {
      d.rows.forEach(r => {
        r.lines = printWrap_(r.title, size, width, 'lato');
      });
      d.n = Math.max(1, d.rows.reduce((n, r) => n + r.lines.length, 0));
      d.h = Math.max(L.labelH, d.n * pitch + pad);
    });
    const total = days.reduce((t, d) => t + d.h, 0) + 4 * L.gap;
    chosen = { pitch, pad, size, fits: total <= L.Y1 - L.Y0, total };
    if (chosen.fits) break;
  }
  return chosen;
}

/** Lato Bold text (the weekly flyer's face). */
function printLato_(x, y, text, opts) {
  return printText_(x, y, text, Object.assign({ family: PRINT_LATO }, opts || {}));
}

/** The flyer's body (without the <svg> wrapper), and notes. */
function printWeeklyBody_(plan, monday, site, settings, look) {
  const L = PRINT_WEEKLY, C = PRINT_WEEKLY_LOOK;
  const H = look.highlights;
  const notes = [];
  const days = printWeekRows_(plan, monday);
  const fit = printWeeklyLayout_(days);
  if (!fit.fits) notes.push({ day: monday, why: 'the week does not fit even at the smallest size' });
  const accent = PRINT_WEEKLY_ACCENT[site] || C.badge;

  const out = [];
  // Header: a thin accent stripe, then the teal band (Canva: 0–14 and 14–132).
  out.push(printRect_(0, 0, L.W, L.stripeH, accent));
  out.push(printRect_(0, L.stripeH, L.W, L.headH - L.stripeH, C.head));
  // Canva spells it with spaces between the letters; no-break spaces keep them in SVG.
  out.push(printText_(60, 52, 'N E W  H O R I Z O N S  AT'.replace(/ /g, '\u00a0'), { size: 22, fill: C.soft }));
  const siteName = site === 'Ashbridge' ? 'Ashbridge House' : site;
  const nameSize = Math.min(58, 58 * 490 / printTextWidth_(siteName, 58));
  out.push(printText_(60, 102, siteName, { size: nameSize, fill: accent }));
  const range = printWeekRangeText_(monday);
  const rangeSize = Math.min(24, 24 * 470 / printTextWidth_(range, 24, 'lato'));
  out.push(printLato_(1040, 54, range, { size: rangeSize, fill: C.soft, anchor: 'end' }));
  // The tagline in plain upright words (wide-spaced italic capitals are hard to read).
  out.push(printLato_(1040, 92, printLabel_('A daytime community center'), { size: 24, fill: C.soft, anchor: 'end' }));
  out.push(printLato_(1040, 121, printLabel_('for active adults 55+'), { size: 24, fill: C.soft, anchor: 'end' }));

  // Days: cream page, a beige band on every other day (Tue, Thu), closed days tinted.
  // Spare room: a closed day takes a smaller share, and no day grows past its cap.
  const spare = Math.max(0, (L.Y1 - L.Y0) - fit.total);
  const weight = d => d.closed ? 0.6 : 1;
  const unit = spare / days.reduce((t, d) => t + weight(d), 0);
  let y = L.Y0;
  days.forEach((d, i) => {
    const h = d.h + Math.min(unit * weight(d), d.closed ? L.maxGrowClosed : L.maxGrow);
    const tint = i % 2 === 1 ? H.dayBand : 'none';
    out.push(printRect_(L.bandX, y - L.gap / 2 + 1, L.bandW, h + L.gap - 2, tint, 'rx="8"'));
    const wd = PRINT_WEEKDAYS[printWeekday_(d.day)].slice(0, 3).toUpperCase();
    const dateNum = String(Number(d.day.slice(8)));
    const labelTop = y + Math.max(0, (h - L.labelH) / 2);
    out.push(printLato_(L.labelCx, labelTop + 23, wd, { size: 25.33, fill: C.day, anchor: 'middle' }));
    out.push(printText_(L.labelCx, labelTop + 98, dateNum, { size: 74.67, fill: C.ink, anchor: 'middle', family: PRINT_LATO_BLACK, bold: false, weight: 900 }));
    const block = d.n * fit.pitch;
    let ly = y + (h - block) / 2;
    if (!d.rows.length) {
      out.push(printLato_(L.titleX, ly + fit.pitch * 0.78, printLabel_('No programs scheduled'), { size: fit.size, fill: C.legend, italic: true }));
    }
    d.rows.forEach(r => {
      const color = r.red ? C.red : C.ink;
      const base = ly + fit.pitch * 0.78;
      if (r.time) out.push(printLato_(L.timeRight, base, r.time, { size: fit.size, fill: color, anchor: 'end' }));
      // Tags ([Zoom], [Open to All], [Week 3 of 10]) in Lato Regular, gray, so the title stands out.
      printTagRuns_(r.lines).forEach((runs, k) => {
        out.push(printRunsText_(L.titleX, base + k * fit.pitch, runs, { size: fit.size, fill: color, family: PRINT_LATO },
          { weight: 'normal', fill: r.red ? color : C.tag }));
      });
      ly += r.lines.length * fit.pitch;
    });
    y += h + L.gap;
  });

  // Key, on the page just above the footer (Canva: y 1180). Zoom is said in
  // words on each line, not by a hollow or filled dot.
  const key = printLabel_('Programs are in person unless tagged [Zoom] or [Also on Zoom]');
  const keySize = Math.min(24, 24 * 960 / printTextWidth_(key, 24, 'lato'));
  out.push(printTagRuns_([key]).map(runs => printRunsText_(60, 1206, runs, { size: keySize, fill: C.legend, family: PRINT_LATO },
    { weight: 'normal', fill: C.tag })).join(''));

  // Footer.
  const F = L.footTop;
  out.push(printRect_(0, F, L.W, L.H - F, C.head));
  const info = PRINT_SITE_INFO[site];
  const addrSize = Math.min(25, 25 * 700 / printTextWidth_(info.address, 25));
  out.push(printText_(60, 1257, info.address, { size: addrSize, fill: '#ffffff' }));
  out.push(printText_(60, 1290, `newhorizonsseniorcenter.org  ·  ${PRINT_PHONE.replace(/^\((\d{3})\) /, '$1-')}`, { size: 21, fill: '#ffffff', bold: false }));
  out.push(printRect_(60, 1304, 380, 36, C.badge, 'rx="4"'));
  out.push(printText_(75, 1328.5, printLabel_('Zoom link provided upon registration'), { size: 19, fill: '#ffffff' }));
  // Every code says what it opens: a caption over each, and a hint to the left.
  const give = settings.appealUrl ? [settings.appealUrl, printLabel_(settings.appealLabel || 'Annual Appeal')]
    : settings.donateUrl ? [settings.donateUrl, printLabel_('Donate')] : null;
  const codes = [];
  if (give) codes.push(give);
  if (settings.allLinksUrl) codes.push([settings.allLinksUrl, printLabel_('All Our Links')]);
  codes.forEach((c, i) => {
    const x = 925 - (codes.length - 1 - i) * 135;
    const capSize = Math.min(17, 17 * 116 / printTextWidth_(c[1], 17, 'lato'));
    out.push(printLato_(x + 59, 1240, c[1], { size: capSize, fill: '#ffffff', anchor: 'middle' }));
    out.push(printRect_(x + 5, 1246, 108, 100, C.qrBack));
    out.push(printQrSvg_(c[0], x + 13, 1250, 92, C.ink));
  });
  if (codes.length) {
    const x0 = 925 - (codes.length - 1) * 135;
    out.push(printLato_(x0 - 13, 1295, printLabel_('Scan with your'), { size: 19, fill: '#ffffff', anchor: 'end' }));
    out.push(printLato_(x0 - 13, 1322, printLabel_('phone camera'), { size: 19, fill: '#ffffff', anchor: 'end' }));
  }
  return { body: out.join(''), notes };
}

/** The weekly flyer and its letter-paper version, each as a page and an overlay. */
function printWeeklySvg_(plan, monday, site, settings) {
  const L = PRINT_WEEKLY;
  const look = printLook_(settings);
  const built = printWeeklyBody_(plan, monday, site, settings, look);
  const title = `New Horizons ${site} — ${printWeekRangeText_(monday)}`;
  const scale = 816 / L.W;
  const offset = (1056 - L.H * scale) / 2;
  const letterLayer = `<g transform="translate(0 ${printNum_(offset)}) scale(${scale.toFixed(6)})">${built.body}</g>`;
  const bgs = settings.backgrounds || {};
  const paper = PRINT_WEEKLY_LOOK.paper;
  const flyer = printPagePair_(L.W, L.H, title, built.body, look, printBackgroundHref_(bgs.weekly, site, 'weekly'), paper);
  const letter = printPagePair_(816, 1056, title + ' (letter)', letterLayer, look, printBackgroundHref_(bgs.letter, site, 'letter'), paper);
  return { svg: flyer.page, overlay: flyer.overlay, letter: letter.page, letterOverlay: letter.overlay, notes: built.notes };
}

// ----------------------------------------------------------------------------
// Phone slides for seniors — 1080 × 1350 portrait, one week as a set to swipe
// (Max, Dec 13). Large solid text on a plain panel, plain words, and the
// website and phone number on every slide, so each slide stands alone.
// ----------------------------------------------------------------------------

const PRINT_PHONE_SLIDES = {
  W: 1080, H: 1350, top: 310, bottom: 1150, left: 80, titleX: 390, titleW: 610,
  size: 34, pitch: 42, tagSize: 28, labelH: 78, blockGap: 10, maxPerPost: 20,
  head: { h: 290, site: 44, title: 96, date: 64 }, // header height and sizes (text shrinks to fit the arch)
  tail: 30, // the last row's space below its text, which may run into the panel's edge
  ink: '#111111', red: '#c0201b', teal: '#1c4a44',
  colors: {
    Narberth: { band: '#f7bf6f', arch: '#ffe083', panel: '#fff9e8', ink: '#6b2e0e', rule: '#ead9b4' },
    Ashbridge: { band: '#b8db96', arch: '#d5ebc8', panel: '#fbfff8', ink: '#304902', rule: '#cfdcc8' }
  }
};
// Bracket tags in plain words; anything else in brackets is shown lower case.
const PRINT_PHONE_TAGS = {
  'open to all': 'open to all', waitlisting: 'waiting list only', 'current students only': 'current students',
  'invite only': 'invite only', 'enrollment closed': 'enrollment closed', 'time change': 'new time', waitlist: 'waiting list'
};
const PRINT_PHONE_WORDS = [[/\bHealth Zoom\b/g, 'Health Talk'], [/ w\/ /g, ' with '], [/\s*&\s*/g, ' & ']];

/** "10:30 AM", for times shown without the day's grid around them. */
function printPhoneClock_(min) {
  return `${printClock_(min)} ${min >= 720 ? 'PM' : 'AM'}`;
}

function printPhoneTitle_(item) {
  if (item.closure) return item.title;
  let t = item.red ? String(item.title).replace(/^No\s+/, '') : String(item.title);
  t = t.replace(/\s*[[(]Week \d+\s*(?:\/|of)\s*\d+[\])]/gi, '');
  t = printDropAtPhrase_(t, item.at);
  let lead = '';
  t = t.replace(/\[\s*OFFSITE\s*(?:@\s*([^\]]+))?\]\s*/i, (m, place) => {
    lead = place ? `At ${place.trim()}: ` : 'Off site: ';
    return '';
  });
  const notes = [];
  t = t.replace(/\s*\[([^\]]+)\]\s*/g, (m, tag) => {
    const k = tag.trim().toLowerCase();
    notes.push(PRINT_PHONE_TAGS[k] || k);
    return ' ';
  });
  PRINT_PHONE_WORDS.forEach(([re, to]) => { t = t.replace(re, to); });
  t = lead + t.replace(/\s+/g, ' ').trim();
  if (notes.length) t += ` (${notes.join(', ')})`;
  return item.red ? `${t} is cancelled` : t;
}

/** One program as rows to draw, with its height. */
function printPhoneRow_(item) {
  const S = PRINT_PHONE_SLIDES;
  const lines = printWrap_(printPhoneTitle_(item), S.size, S.titleW);
  const how = item.red ? '' : printLabel_(item.hybrid ? 'In person + Zoom' : item.zoom ? 'On Zoom' : '');
  // Single calendar mode: the other site's programs say where they are.
  const tag = item.at && !item.red ? `At ${item.at}${how ? `, ${how.charAt(0).toLowerCase()}${how.slice(1)}` : ''}` : how;
  const time = item.allDay ? 'All day' : printItemTime_(item).replace('–', ' – ') +
    (item.startMin >= 17 * 60 ? ' PM' : '');
  return { time, lines, tag, red: item.red, h: 44 + lines.length * S.pitch + (tag ? 36 : 0) };
}

function printPhoneDayName_(day, long) {
  const p = printParseDay_(day);
  const wd = PRINT_WEEKDAYS[printWeekday_(day)];
  return long ? `${wd}, ${PRINT_MONTHS[p.m - 1]} ${p.d}` : `${wd}, ${PRINT_MONTHS[p.m - 1].slice(0, 3)} ${p.d}`;
}

/** "Center Closed – Parking Lot Work" → "Parking Lot Work"; "" when no reason is given. */
function printPhoneClosedReason_(text) {
  return String(text).replace(/^\s*(?:the\s+)?cent(?:er|re)\s+(?:is\s+)?closed\b\s*(?:for\b|due to\b)?[\s–—:,-]*/i, '').trim();
}

/** The blocks of one day: [{ label, rows | closed, h }], split if a day can't fit one slide. */
function printPhoneDayBlocks_(plan, day) {
  const S = PRINT_PHONE_SLIDES;
  const room = S.bottom - S.top;
  const closed = plan.closed[day];
  if (closed) {
    const why = printPhoneClosedReason_(closed.text);
    const lines = ['Closed'].concat(why ? printWrap_(why, 38, 900) : []);
    // Anything still held elsewhere that day goes under the closure.
    const away = (plan.days[day] || []).map(printPhoneRow_);
    return [{ day, days: [day], why, closed: lines, rows: away.length ? away : null,
      h: S.labelH + lines.length * 50 + 20 + away.reduce((t, r) => t + r.h, 0) }];
  }
  const rows = (plan.days[day] || []).map(printPhoneRow_);
  if (!rows.length) return [];
  const blocks = [];
  let cur = null;
  rows.forEach(r => {
    if (!cur || cur.h + r.h - S.tail > room) { cur = { day, days: [day], rows: [], h: S.labelH }; blocks.push(cur); }
    cur.rows.push(r); cur.h += r.h;
  });
  blocks.forEach((b, i) => { b.part = blocks.length > 1 ? [i + 1, blocks.length] : null; });
  return blocks;
}

/** Packs the given days into slides, never mixing weeks. */
function printPhoneDaySlides_(plan, dayKeys) {
  const S = PRINT_PHONE_SLIDES;
  const room = S.bottom - S.top;
  const slides = [];
  let cur = null, week = '';
  for (const day of dayKeys) {
    const wd = printWeekday_(day);
    if (wd === 0 || wd === 6) continue;
    printPhoneDayBlocks_(plan, day).forEach(block => {
      const monday = printMondayOf_(day);
      // Closed days in a row, for the same reason, share one block.
      const prev = cur && monday === week ? cur.blocks[cur.blocks.length - 1] : null;
      if (prev && prev.closed && block.closed && !prev.rows && !block.rows && prev.why === block.why &&
          printAddDays_(prev.days[prev.days.length - 1], 1) === day) {
        prev.days.push(day);
        return;
      }
      const add = cur ? S.blockGap + block.h : block.h;
      if (!cur || monday !== week || block.part || cur.blocks[0].part || cur.h + add - S.tail > room) {
        cur = { blocks: [], h: 0 }; slides.push(cur); week = monday;
        cur.h = block.h;
      } else cur.h += add;
      cur.blocks.push(block);
    });
  }
  return slides;
}

function printPhoneFrame_(site, title1, title2, page, total) {
  const S = PRINT_PHONE_SLIDES, C = S.colors[site];
  // Max, Dec 15: a larger header. The day is the headline and the date under
  // it is nearly as big; each line shrinks to the arch's width at its height.
  // The site name is in the footer band, larger.
  const head = (y, text, size, fill, em, maxW) => {
    const spaced = (s, e) => printTextWidth_(text, s) * 1.2 + (e || 0) * s * (String(text).length - 1);
    const est = spaced(size, em);
    const s = est > maxW ? size * maxW / est : size;
    return printText_(540 + (em || 0) * s / 2, y, text,
      { size: s, anchor: 'middle', fill, family: PRINT_HEADER_FONT, bold: false, spacing: em ? printNum_(em * s) : 0 });
  };
  const H = S.head.h;
  return [
    `<rect width="${S.W}" height="${S.H}" fill="${C.arch}"/>`,
    `<rect width="${S.W}" height="${H}" fill="${C.band}"/>`,
    `<path d="M0 ${H} C0 100 240 26 540 26 C840 26 1080 100 1080 ${H} Z" fill="${C.arch}"/>`,
    head(180, title1, S.head.title, S.ink, 0.02, 860),
    head(262, title2, S.head.date, C.ink, 0.02, 900),
    `<rect x="40" y="${H + 10}" width="1000" height="${1160 - H - 10}" rx="22" fill="${C.panel}"/>`,
    // Max, Dec 15: the site name moves down here, larger, as the slide's sign-off.
    `<rect x="0" y="1172" width="${S.W}" height="178" fill="${S.teal}"/>`,
    head(1230, `NEW HORIZONS · ${PRINT_SITE_INFO[site].upper}`, S.head.site, C.band, 0.06, 980),
    printText_(540, 1280, printLabel_(`Full calendar: ${PRINT_WEBSITE.replace(/^www\./, '')}`), { size: 30, anchor: 'middle', fill: '#ffffff' }),
    printText_(540, 1318, printLabel_(`Questions? Call ${PRINT_PHONE}`), { size: 30, anchor: 'middle', fill: '#ffffff' }),
    printText_(1040, 1335, `${page} of ${total}`, { size: 22, anchor: 'end', fill: '#cfe3dc' })
  ].join('');
}

function printPhoneDaySlideBody_(site, slide) {
  const S = PRINT_PHONE_SLIDES, C = S.colors[site];
  const out = [];
  const single = slide.blocks.length === 1;
  let y = S.top;
  slide.blocks.forEach((b, i) => {
    if (i) y += S.blockGap;
    let label = printPhoneDayName_(b.day);
    if (b.days.length > 1) {
      const a = printParseDay_(b.days[0]), z = printParseDay_(b.days[b.days.length - 1]);
      const join = b.days.length === 2 ? 'and' : 'to';
      label = `${PRINT_WEEKDAYS[printWeekday_(b.days[0])]} ${join} ${PRINT_WEEKDAYS[printWeekday_(b.days[b.days.length - 1])]}, ` +
        `${PRINT_MONTHS[a.m - 1].slice(0, 3)} ${a.d}${b.days.length === 2 ? ' and ' : '–'}${z.d}`;
    }
    if (single && b.rows && !b.closed) {
      const n = b.rows.filter(r => !r.red).length;
      if (n) label = `${n} program${n === 1 ? '' : 's'}`;
    }
    if (b.part && b.part[0] > 1) label += ', continued';
    out.push(printText_(S.left, y + 52, label, { size: 44, fill: C.ink, family: PRINT_HEADER_FONT, bold: false }));
    y += S.labelH;
    if (b.closed) {
      b.closed.forEach(ln => { out.push(printText_(S.left, y + 40, ln, { size: 38, fill: S.red })); y += 50; });
      y += 20;
      if (!b.rows) return;
    }
    b.rows.forEach(r => {
      const col = r.red ? S.red : S.ink;
      out.push(`<line x1="${S.left}" x2="1000" y1="${printNum_(y)}" y2="${printNum_(y)}" stroke="${C.rule}" stroke-width="2"/>`);
      out.push(printText_(S.left, y + 40, r.time, { size: S.size, fill: col }));
      r.lines.forEach((ln, k) => out.push(printText_(S.titleX, y + 40 + k * S.pitch, ln, { size: S.size, fill: col })));
      if (r.tag) out.push(printText_(S.titleX, y + 40 + r.lines.length * S.pitch, r.tag, { size: S.tagSize, fill: S.teal }));
      y += r.h;
    });
  });
  return out.join('');
}

function printPhoneSlideTitles_(slide) {
  const days = [];
  slide.blocks.forEach(b => b.days.forEach(d => { if (days.indexOf(d) < 0) days.push(d); }));
  const a = printParseDay_(days[0]), z = printParseDay_(days[days.length - 1]);
  const wd = k => PRINT_WEEKDAYS[printWeekday_(k)].toUpperCase();
  const month = PRINT_MONTHS[a.m - 1];
  if (days.length === 1) {
    const part = slide.blocks[0].part;
    return [wd(days[0]), `${month} ${a.d}${part ? ` (${part[0]} of ${part[1]})` : ''}`];
  }
  if (days.length === 2) return [`${wd(days[0])} + ${wd(days[1])}`, `${month} ${a.d} and ${z.d}`];
  return [`${wd(days[0])} TO ${wd(days[days.length - 1])}`, `${month} ${a.d} to ${z.d}`];
}

/** The cover for first..last: closed days, weekend and evening events, and cancellations. */
function printPhoneCoverBody_(plan, first, last, site) {
  const S = PRINT_PHONE_SLIDES, C = S.colors[site];
  const inMonth = k => k >= first && k <= last;
  const reason = printPhoneClosedReason_;
  const sections = [];

  const closedDays = Object.keys(plan.closed).filter(inMonth).sort();
  const runs = [];
  closedDays.forEach(day => {
    const why = reason(plan.closed[day].text);
    const prev = runs[runs.length - 1];
    let next = prev && printAddDays_(prev.to, 1);
    while (next && (printWeekday_(next) === 0 || printWeekday_(next) === 6)) next = printAddDays_(next, 1);
    if (prev && next === day && prev.why === why) prev.to = day;
    else runs.push({ from: day, to: day, why });
  });
  // Single calendar mode: days when only the other site is closed.
  const siteOnly = [];
  Object.keys(plan.days).filter(inMonth).sort().forEach(day => plan.days[day].forEach(it => {
    if (it.closure) siteOnly.push({ text: `${printPhoneDayName_(day, true)}: ${it.cal} only${it.why ? ` (${it.why})` : ''}`, fill: S.red });
  }));
  if (runs.length || siteOnly.length) {
    sections.push({ head: 'Closures', lines: runs.map(r => ({
      text: `${printPhoneDayName_(r.from, true)}${r.to !== r.from ? ` to ${printPhoneDayName_(r.to, true)}` : ''}${r.why ? ` (${r.why})` : ''}`,
      fill: S.red
    })).concat(siteOnly) });
  }

  const special = plan.weekend.filter(it => inMonth(it.day) && !it.red);
  Object.keys(plan.days).filter(inMonth).forEach(day => plan.days[day].forEach(it => {
    if (!it.red && !it.allDay && it.startMin >= 17 * 60) special.push(it);
  }));
  special.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : a.startMin - b.startMin));
  if (special.length) {
    const lines = [];
    special.forEach((it, i) => {
      if (i) lines.push({ text: '', gap: true });
      const when = it.allDay ? '' : `, ${printPhoneClock_(it.startMin)} – ${printPhoneClock_(it.endMin)}`;
      lines.push({ text: `${printPhoneDayName_(it.day)}${when}`, fill: S.ink });
      lines.push({ text: printPhoneTitle_(it) + (it.at ? ` (at ${it.at})` : ''), fill: S.ink });
    });
    sections.push({ head: 'Special events', lines });
  }

  // One line per program: "Glee Club: Thursday, Dec 17".
  const byProgram = {}, order = [];
  Object.keys(plan.days).filter(inMonth).sort().forEach(day => plan.days[day].forEach(it => {
    if (!it.red || it.closure) return;
    const name = printPhoneTitle_(it).replace(/ is cancelled$/, '') + (it.at ? ` at ${it.at}` : '');
    if (!byProgram[name]) { byProgram[name] = []; order.push(name); }
    byProgram[name].push(printPhoneDayName_(day));
  }));
  const dayList = ds => ds.length === 1 ? ds[0] : `${ds.slice(0, -1).join(', ')} and ${ds[ds.length - 1]}`;
  if (order.length) {
    sections.push({ head: 'Cancelled', lines: order.map(n => ({ text: `${n}: ${dayList(byProgram[n])}`, fill: S.red })) });
  }

  if (!sections.length) sections.push({ head: 'All programs as usual', lines: [] });

  // Lay out, wrapping long lines; if the cover runs out of room, the rest of a
  // list becomes "and N more" (each day's slide still shows them).
  const out = [];
  let yy = S.top + 50;
  const tipY = S.bottom - 10;
  const room = tipY - 58;
  sections.forEach(sec => {
    if (yy + 58 + 48 > room) return;
    out.push(printText_(S.left, yy, sec.head, { size: 44, fill: C.ink, family: PRINT_HEADER_FONT, bold: false }));
    yy += 58;
    for (let i = 0; i < sec.lines.length; i++) {
      const ln = sec.lines[i];
      if (ln.gap) { yy += 30; continue; }
      const wrapped = printWrap_(ln.text, 36, 920);
      const rest = sec.lines.slice(i + 1).some(l => !l.gap);
      if (yy + wrapped.length * 48 + (rest ? 48 : 0) > room) {
        const left = sec.lines.slice(i).filter(l => !l.gap).length;
        out.push(printText_(S.left, yy, `and ${left} more (see each day)`, { size: 36, fill: S.ink }));
        yy += 48;
        break;
      }
      wrapped.forEach(w => { out.push(printText_(S.left, yy, w, { size: 36, fill: ln.fill })); yy += 48; });
    }
    yy += 14;
  });
  out.push(printText_(S.left, tipY, printLabel_('Swipe to see each day.'), { size: 34, fill: S.teal }));
  return out.join('');
}

/**
 * Pure: one week's phone slides for one site, [svg], cover first (Max, Dec 15:
 * "plan is to post slides week by week"). The cover covers Monday to Sunday,
 * so a weekend event shows; the day slides are Monday to Friday.
 * notes lists anything staff should look at (too many slides for one post).
 */
function printPhoneWeekSlides_(plan, monday, site) {
  const S = PRINT_PHONE_SLIDES;
  const weekdays = [0, 1, 2, 3, 4].map(i => printAddDays_(monday, i));
  const days = printPhoneDaySlides_(plan, weekdays);
  const total = days.length + 1;
  const a = printParseDay_(monday);
  const name = `New Horizons ${site} — ${printWeekRangeText_(monday)}`;
  const slides = [];
  slides.push(printSvgDocument_(S.W, S.H, `${name}, phone slide 1 of ${total}`,
    printPhoneFrame_(site, `WEEK OF ${PRINT_MONTHS[a.m - 1].slice(0, 3).toUpperCase()} ${a.d}`, 'What to know this week', 1, total) +
    printPhoneCoverBody_(plan, monday, printAddDays_(monday, 6), site)));
  days.forEach((slide, i) => {
    const [t1, t2] = printPhoneSlideTitles_(slide);
    slides.push(printSvgDocument_(S.W, S.H, `${name}, phone slide ${i + 2} of ${total}`,
      printPhoneFrame_(site, t1, t2, i + 2, total) + printPhoneDaySlideBody_(site, slide)));
  });
  const notes = total > S.maxPerPost
    ? [{ day: monday, why: `${total} phone slides, more than one post holds (${S.maxPerPost}); the page splits them into posts` }]
    : [];
  return { slides, notes };
}

// ----------------------------------------------------------------------------
// Building every file
// ----------------------------------------------------------------------------

/** The weeks the flyer covers: this week (next week from Saturday on) and the one after. */
function printFlyerWeeks_(todayKey) {
  const wd = printWeekday_(todayKey);
  const first = wd === 0 || wd === 6 ? printAddDays_(printMondayOf_(todayKey), 7) : printMondayOf_(todayKey);
  return [first, printAddDays_(first, 7)];
}

/**
 * Pure: every printed file for `events` as of `todayKey`.
 * Returns { files: [{ name, content, kind }], manifest }.
 */
function printBuildScheduleFiles_(events, todayKey, settingsIn) {
  // The wording sheet's rows (settings.wording) hold for this build only.
  const before = PRINT_WORDING;
  PRINT_WORDING = (settingsIn || {}).wording && settingsIn.wording.length ? printCompileWording_(settingsIn.wording) : null;
  try {
    return printBuildScheduleFilesNow_(events, todayKey, settingsIn);
  } finally {
    PRINT_WORDING = before;
  }
}

/** Where the design being drawn is, for Label rows narrowed by site or date. */
function printWordingAt_(site, from, to) {
  if (PRINT_WORDING) PRINT_WORDING.at = { site, from, to };
}

function printBuildScheduleFilesNow_(events, todayKey, settingsIn) {
  const settings = Object.assign({}, PRINT_SCHEDULES_DEFAULTS, settingsIn || {});
  const t = printParseDay_(todayKey);
  const months = [[t.y, t.m], t.m === 12 ? [t.y + 1, 1] : [t.y, t.m + 1]];
  const weeks = printFlyerWeeks_(todayKey);
  const from = printDayKey_(months[0][0], months[0][1], 1) < weeks[0] ? printDayKey_(months[0][0], months[0][1], 1) : weeks[0];
  const lastMonthEnd = printDayKey_(months[1][0], months[1][1], printDaysInMonth_(months[1][0], months[1][1]));
  const lastWeekEnd = printAddDays_(weeks[1], 6);
  const to = lastMonthEnd > lastWeekEnd ? lastMonthEnd : lastWeekEnd;
  const single = PRINT_SITE_INFO[settings.singleCalendar] ? settings.singleCalendar : '';
  const sites = single ? [single] : (settings.sites || []).filter(s => PRINT_SITE_INFO[s]);
  const weeklySites = single ? [single] : (settings.weeklySites || ['Ashbridge']).filter(s => PRINT_SITE_INFO[s]);
  const planFor = (site, mode) => single ? printMergedPlan_(events, site, from, to, mode) : printSitePlan_(events, site, from, to, mode);

  const files = [];
  const manifest = {
    builtAt: new Date().toISOString(), today: todayKey, months: [], weeks: [],
    closures: [], held: [], checks: [], dropped: [], tight: [], links: {}, single,
    renderAll: String(settings.renderAll || ''),
    backgrounds: Object.assign({}, settings.backgrounds || {}),
    // Calendar Extra Pages (Max, Dec 21): PDF pages added after a monthly
    // calendar's page in its PDF, by the calendar's SVG name. render_print.py
    // appends them; the pictures are not touched.
    extraPages: {},
    // The web app the gallery's upload boxes post to (99zzv's doPost).
    uploadUrl: /^https:\/\/script\.google\.com\/[^\s"'<>]+$/.test(String(settings.uploadUrl || ''))
      ? String(settings.uploadUrl) : ''
  };
  const extraRows = (settings.extraPages || []).map(r => Object.assign({ matched: false }, r));
  // pageSite: the site the page is drawn for; linkSite: the site a fixed-name copy is named for.
  const addExtras = (name, monthKey, pageSite, layout, fixed, linkSite) => {
    extraRows.forEach(r => {
      if (r.error || !r.file || r.month !== monthKey) return;
      if (r.layout && r.layout !== layout) return;
      if (r.site && r.site !== pageSite && r.site !== (linkSite || pageSite)) return;
      if (fixed && !r.links) return;
      r.matched = true;
      const list = manifest.extraPages[name] = manifest.extraPages[name] || [];
      if (list.indexOf(r.file) < 0) list.push(r.file);
    });
  };
  const weekEntry = monday => {
    let entry = manifest.weeks.filter(e => e.monday === monday)[0];
    if (!entry) {
      entry = { monday, label: printWeekRangeText_(monday), sites: {} };
      manifest.weeks.push(entry);
    }
    return entry;
  };
  const seen = {};
  const once = (list, entry) => {
    const k = JSON.stringify(entry);
    if (!seen[k]) { seen[k] = true; list.push(entry); }
  };
  extraRows.filter(r => r.error).forEach(r => once(manifest.checks,
    { day: r.month ? `${r.month}-01` : '', site: r.site || '', title: `Calendar Extra Pages row ${r.row}`, why: r.error }));

  sites.forEach(site => {
    const plan = planFor(site, 'monthly');
    // The phone slides spell titles out, as the weekly flyer does.
    const phonePlan = planFor(site, 'weekly');
    Object.keys(plan.closed).sort().forEach(day => once(manifest.closures, Object.assign({ day, site }, plan.closed[day])));
    plan.held.forEach(h => once(manifest.held, { day: h.day, site, title: h.title }));
    plan.checks.forEach(c => once(manifest.checks, { day: c.day, site, title: c.title, why: c.why }));
    plan.dropped.forEach(d => once(manifest.dropped, { day: d.day, site, title: d.raw }));
    months.forEach(([y, m]) => {
      const monthKey = printDayKey_(y, m, 1).slice(0, 7);
      let entry = manifest.months.filter(e => e.month === monthKey)[0];
      if (!entry) {
        entry = { month: monthKey, label: `${PRINT_MONTHS[m - 1]} ${y}`, sites: {} };
        manifest.months.push(entry);
      }
      entry.sites[site] = {};
      ['full', 'compact'].forEach(layout => {
        const name = `monthly-${PRINT_SITE_INFO[site].slug}-${monthKey}${layout === 'compact' ? '-compact' : ''}.svg`;
        printWordingAt_(site, printDayKey_(y, m, 1), printDayKey_(y, m, printDaysInMonth_(y, m)));
        const built = printMonthlySvg_(plan, y, m, site, settings, layout);
        const overlayName = name.replace(/\.svg$/, '-overlay.svg');
        files.push({ name, content: built.svg, kind: 'monthly' });
        files.push({ name: overlayName, content: built.overlay, kind: 'overlay' });
        addExtras(name, monthKey, site, layout, false);
        entry.sites[site][layout] = name;
        entry.sites[site][layout + 'Overlay'] = overlayName;
        built.notes.forEach(n => once(manifest.tight, { day: n.day, site, layout, why: n.why }));
        built.checks.forEach(c => once(manifest.checks, Object.assign({ site }, c)));
      });
    });
    // Phone slides, one set per week (Max, Dec 15), for this week and next.
    weeks.forEach(monday => {
      const entry = weekEntry(monday);
      printWordingAt_(site, monday, printAddDays_(monday, 6));
      const phone = printPhoneWeekSlides_(phonePlan, monday, site);
      entry.sites[site] = Object.assign(entry.sites[site] || {}, {
        phone: phone.slides.map((svg, i) => {
          const name = `phone-${PRINT_SITE_INFO[site].slug}-${monday}-${('0' + (i + 1)).slice(-2)}.svg`;
          files.push({ name, content: svg, kind: 'phone' });
          return name;
        })
      });
      phone.notes.forEach(n => once(manifest.tight, { day: n.day, site, layout: 'phone', why: n.why }));
    });
    // Fixed names for the website (Max, Dec 15): these files keep the same
    // address every month, so a picture linked from the website always shows
    // the newest calendar. "this-month" moves on when the month does.
    const slug = PRINT_SITE_INFO[site].slug;
    manifest.links[site] = {};
    [['thisMonth', 'this-month', months[0]], ['nextMonth', 'next-month', months[1]]].forEach(([key, tag, [y, m]]) => {
      const monthKey = printDayKey_(y, m, 1).slice(0, 7);
      const entry = manifest.months.filter(e => e.month === monthKey)[0];
      const source = files.filter(f => f.name === entry.sites[site].full)[0];
      const name = `monthly-${slug}-${tag}.svg`;
      files.push({ name, content: source.content, kind: 'monthly' });
      addExtras(name, monthKey, site, 'full', true);
      manifest.links[site][key] = { file: name, label: entry.label };
      // Single calendar mode: the other site's website links show the shared
      // calendar too, so a picture already on the website keeps working.
      if (single) {
        Object.keys(PRINT_SITE_INFO).filter(s => s !== site).forEach(o => {
          const alias = `monthly-${PRINT_SITE_INFO[o].slug}-${tag}.svg`;
          files.push({ name: alias, content: source.content, kind: 'monthly' });
          addExtras(alias, monthKey, site, 'full', true, o);
          manifest.links[o] = manifest.links[o] || {};
          manifest.links[o][key] = { file: alias, label: `${entry.label} (shared with ${site})` };
        });
      }
    });
  });

  weeklySites.forEach(site => {
    const plan = planFor(site, 'weekly');
    weeks.forEach(monday => {
      const entry = weekEntry(monday);
      const base = `weekly-${PRINT_SITE_INFO[site].slug}-${monday}`;
      printWordingAt_(site, monday, printAddDays_(monday, 6));
      const built = printWeeklySvg_(plan, monday, site, settings);
      files.push({ name: `${base}.svg`, content: built.svg, kind: 'weekly' });
      files.push({ name: `${base}-letter.svg`, content: built.letter, kind: 'weekly' });
      files.push({ name: `${base}-overlay.svg`, content: built.overlay, kind: 'overlay' });
      files.push({ name: `${base}-letter-overlay.svg`, content: built.letterOverlay, kind: 'overlay' });
      entry.sites[site] = Object.assign(entry.sites[site] || {}, {
        square: `${base}.svg`, letter: `${base}-letter.svg`,
        squareOverlay: `${base}-overlay.svg`, letterOverlay: `${base}-letter-overlay.svg`
      });
      built.notes.forEach(n => once(manifest.tight, { day: n.day, site, layout: 'weekly', why: n.why }));
    });
  });

  // An extra-pages row for a month on the page that matched no calendar
  // (a site or layout that isn't built) is listed in the notes.
  const builtMonths = months.map(([y, m]) => printDayKey_(y, m, 1).slice(0, 7));
  extraRows.filter(r => !r.error && !r.matched && builtMonths.indexOf(r.month) >= 0).forEach(r => once(manifest.checks,
    { day: `${r.month}-01`, site: r.site || '', title: `Calendar Extra Pages row ${r.row}`, why: 'matched no monthly calendar (check Site and Calendar)' }));

  // Links that never change for the weeks too (Max, Dec 15: "stable links for
  // downloading"): this week's and next week's flyer under fixed names, and each
  // week's phone slides as one zip, dated and fixed. The zips are made by the
  // picture Action (render_print.py), from manifest.zips, once the PNGs exist.
  manifest.zips = [];
  [['thisWeek', 'this-week', weeks[0]], ['nextWeek', 'next-week', weeks[1]]].forEach(([key, tag, monday]) => {
    const entry = weekEntry(monday);
    Object.keys(entry.sites).forEach(site => {
      const s = entry.sites[site], slug = PRINT_SITE_INFO[site].slug;
      const link = { label: entry.label, monday };
      if (s.square) {
        link.flyer = `weekly-${slug}-${tag}.svg`;
        link.letter = `weekly-${slug}-${tag}-letter.svg`;
        files.push({ name: link.flyer, content: files.filter(f => f.name === s.square)[0].content, kind: 'weekly' });
        files.push({ name: link.letter, content: files.filter(f => f.name === s.letter)[0].content, kind: 'weekly' });
      }
      if (s.phone && s.phone.length) {
        const a = printParseDay_(monday);
        const inside = s.phone.map((svg, i) => [svg.replace(/\.svg$/, '.png'),
          `NHSC ${site} week of ${PRINT_MONTHS[a.m - 1].slice(0, 3)} ${a.d} - ${('0' + (i + 1)).slice(-2)}.png`]);
        s.phoneZip = `phone-${slug}-${monday}.zip`;
        link.phoneZip = `phone-${slug}-${tag}.zip`;
        if (!manifest.zips.some(z => z.name === s.phoneZip)) manifest.zips.push({ name: s.phoneZip, files: inside });
        manifest.zips.push({ name: link.phoneZip, files: inside });
      }
      manifest.links[site] = manifest.links[site] || {};
      manifest.links[site][key] = link;
    });
  });

  // A text version of every schedule, for screen readers and large type
  // (Max's accessibility review, Dec 16). Its anchors never change.
  const textParts = [];
  sites.concat(weeklySites.filter(s => sites.indexOf(s) < 0)).forEach(site => {
    const plan = planFor(site, 'weekly');
    const slug = PRINT_SITE_INFO[site].slug;
    weeks.forEach((monday, i) => textParts.push({ id: `${slug}-${i ? 'next' : 'this'}-week`, site,
      heading: printWeekRangeText_(monday), days: [0, 1, 2, 3, 4].map(k => printAddDays_(monday, k)), plan }));
    months.forEach(([y, m], i) => textParts.push({ id: `${slug}-${i ? 'next' : 'this'}-month`, site,
      heading: `${PRINT_MONTHS[m - 1]} ${y}`,
      days: Array.from({ length: printDaysInMonth_(y, m) }, (_, k) => printDayKey_(y, m, k + 1))
        .filter(d => printWeekday_(d) >= 1 && printWeekday_(d) <= 5), plan }));
  });
  files.push({ name: PRINT_TEXT_PAGE, content: printScheduleTextHtml_(textParts, single), kind: 'page' });
  manifest.text = PRINT_TEXT_PAGE;

  // Wording sheet rows that changed nothing (a typo, or a program that isn't on
  // these weeks), so they show in the gallery's notes.
  printWordingChecks_().forEach(c => once(manifest.checks, Object.assign({ site: '' }, c)));
  files.push({ name: 'print.json', content: JSON.stringify(manifest, null, 1), kind: 'manifest' });
  files.push({ name: 'index.html', content: printGalleryHtml_(manifest), kind: 'page' });
  return { files, manifest };
}

/**
 * The page staff print and post from (Max, Dec 15: "imagine you are the user.
 * optimize the site for easy downloading"). Static; it reads print.json only
 * for the time and the notes. Pictures are shown as the rendered PNGs, which
 * carry the real fonts (a browser drawing the SVG falls back to its own), with
 * the SVG as a stand-in until the picture Action has run.
 */
const PRINT_TEXT_PAGE = 'schedule-text.html';

/** One program as a plain sentence for the text version. */
function printTextLine_(item) {
  if (item.closure) return item.title;
  const time = item.allDay ? 'All day' : `${printPhoneClock_(item.startMin)} to ${printPhoneClock_(item.endMin)}`;
  const plain = printDropAtPhrase_(item.title, item.at);
  const words = printTitleWords_(plain).replace(/^No\s+/, '');
  const notes = (plain.slice(printTitleWords_(plain).length).match(/\[[^\]]*\]/g) || []).map(t => t.slice(1, -1));
  if (!item.red) {
    if (item.hybrid) notes.push('in person and on Zoom');
    else if (item.zoom) notes.push('on Zoom');
  }
  if (item.at) notes.push(`at ${item.at}`);
  return `${time}: ${item.red ? `Cancelled, ${words}` : words}${notes.length ? ` (${notes.join(', ')})` : ''}`;
}

/**
 * The text version: every site's weeks and months as headed lists, with ids
 * like "ashbridge-this-week" that never change, for the gallery, the website
 * code and screen readers.
 */
function printScheduleTextHtml_(parts, single) {
  const e = printEsc_;
  const body = parts.map(part => {
    const kind = /week$/.test(part.id) ? 'Weekly schedule' : 'Monthly calendar';
    const days = part.days.map(day => {
      const closed = part.plan.closed[day];
      const items = part.plan.days[day] || [];
      const lines = closed ? [closed.text || 'Center closed'].concat(items.map(printTextLine_))
        : items.length ? items.map(printTextLine_) : ['No programs scheduled'];
      return `<h3>${e(printPhoneDayName_(day, true))}</h3><ul>${lines.map(l => `<li>${e(l)}</li>`).join('')}</ul>`;
    }).join('');
    return `<section id="${e(part.id)}"><h2>${e(part.site)}: ${e(kind)}, ${e(part.heading)}</h2>${days}</section>`;
  }).join('');
  const nav = parts.map(p => `<li><a href="#${e(p.id)}">${e(p.site)}, ${e(p.heading)}</a></li>`).join('');
  return '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>New Horizons schedules, text version</title>' +
    '<style>body{font-family:Lato,Arial,Helvetica,sans-serif;font-size:20px;line-height:1.5;color:#111;background:#fff;max-width:760px;margin:0 auto;padding:16px}' +
    'h1{font-size:30px}h2{font-size:26px;margin-top:40px;border-top:3px solid #1c4a44;padding-top:16px}h3{font-size:21px;margin:22px 0 4px}' +
    'ul{margin:0;padding-left:24px}a{color:#1c4a44}</style></head><body>' +
    '<h1>New Horizons Senior Center schedules</h1>' +
    `<p>The same programs as the printed flyers and calendars, as plain text.${single ? ` Both sites are on the ${e(single)} schedule.` : ''} ` +
    `Please sign up in advance. Call ${e(PRINT_PHONE)} for help, or visit newhorizonsseniorcenter.org for last-minute changes.</p>` +
    `<nav aria-label="Schedules"><ul>${nav}</ul></nav>${body}</body></html>`;
}

function printGalleryHtml_(manifest) {
  const e = printEsc_;
  const png = svg => svg.replace(/\.svg$/, '.png');
  const pdf = svg => svg.replace(/\.svg$/, '.pdf');
  const img = (svg, alt, cls) => `<img${cls ? ` class="${cls}"` : ''} src="${e(png(svg))}" data-svg="${e(svg)}" alt="${e(alt)}" loading="lazy">`;
  // A download button, shown once its file exists (the Action makes PNG, PDF and zip files).
  const btn = (href, label, saveAs, cls) =>
    `<a class="btn opt${cls ? ` ${cls}` : ''}" data-src="${e(href)}" href="${e(href)}" download${saveAs ? `="${e(saveAs)}"` : ''} hidden>${e(label)}</a>`;
  const copy = (href, label) => `<button type="button" class="copy" data-href="${e(href)}">${e(label || 'Copy link')}</button>`;
  const textLink = (site, when) => manifest.text
    ? `<a class="textver" href="${e(manifest.text)}#${e(PRINT_SITE_INFO[site] ? PRINT_SITE_INFO[site].slug : '')}-${e(when)}">Text version</a>` : '';
  const sections = [];
  const nav = [];

  // 1. This week and next week: phone slides as one set, and the weekly flyer.
  manifest.weeks.forEach((entry, w) => {
    const when = w === 0 ? 'This week' : w === 1 ? 'Next week' : entry.label;
    const id = `week${w + 1}`;
    nav.push(`<a href="#${id}">${e(when)}</a>`);
    const blocks = [];
    Object.keys(entry.sites).forEach(site => {
      const s = entry.sites[site];
      const parts = [];
      if (s.phone && s.phone.length) {
        const a = printParseDay_(entry.monday);
        const named = s.phone.map((svg, i) => [png(svg),
          `NHSC ${site} week of ${PRINT_MONTHS[a.m - 1].slice(0, 3)} ${a.d} - ${('0' + (i + 1)).slice(-2)}.png`]);
        const per = PRINT_PHONE_SLIDES.maxPerPost;
        const thumbs = s.phone.map((svg, i) =>
          `<a class="slide" href="${e(png(svg))}" download="${e(named[i][1])}" title="Save slide ${i + 1}">${img(svg,
            `${site} phone slide ${i + 1} of ${s.phone.length}, ${entry.label}`)}<span>${i + 1}</span></a>`);
        parts.push(`<div class="set"><h4>Phone slides, large print <span class="meta">${s.phone.length} slides, cover first</span></h4>` +
          `<button type="button" class="saveall opt" data-src="${e(named[0][0])}" data-files="${e(JSON.stringify(named))}"` +
          `${s.phoneZip ? ` data-zip="${e(s.phoneZip)}"` : ''} hidden>Save all ${s.phone.length} slides</button>` +
          `<p class="meta">On a phone, choose <b>Save Images</b> and they go to Photos in order, ready to post together${s.phone.length > per ? ` (a post holds ${per})` : ''}. ` +
          'On a computer they download as one zip file. Tap one slide to save just that one.</p>' +
          `<div class="strip">${thumbs.join('')}</div>${textLink(site, w ? 'next-week' : 'this-week')}</div>`);
      }
      if (s.square) {
        const label = `NHSC ${site} ${entry.label.replace(/,/g, '')}`;
        parts.push(`<div class="flyer"><h4>Weekly flyer</h4><a href="${e(png(s.square))}" target="_blank" rel="noopener">${img(s.square, `${site} weekly schedule flyer, ${entry.label}. The text version is linked below.`, 'tall')}</a>` +
          `<div class="btns">${btn(png(s.square), 'For Instagram (PNG)', `${label}.png`, 'main')}` +
          `${btn(pdf(s.letter), 'To print (letter PDF)', `${label} letter.pdf`)}</div>${textLink(site, w ? 'next-week' : 'this-week')}</div>`);
      }
      if (parts.length) blocks.push(`<div class="site"><h3>${e(site)}</h3><div class="row">${parts.join('')}</div></div>`);
    });
    sections.push(`<section id="${id}"><h2>${e(when)} <span class="meta">${e(entry.label)}</span></h2>${blocks.join('')}</section>`);
  });

  // 2. The monthly calendars.
  nav.push('<a href="#months">Monthly calendars</a>');
  const months = [];
  manifest.months.forEach((entry, mi) => Object.keys(entry.sites).forEach(site => {
    const s = entry.sites[site];
    const label = `NHSC ${site} ${entry.label} calendar`;
    // Which PDFs carry a final page (Calendar Extra Pages), so an upload can be seen to have landed.
    const extra = (svg, what) => {
      const n = ((manifest.extraPages || {})[svg] || []).length;
      return n ? `${what} PDF has ${n} extra page${n === 1 ? '' : 's'}` : '';
    };
    const extras = [extra(s.full, 'The'), extra(s.compact, 'The compact')].filter(Boolean);
    // Add a page after this calendar, right here (Max, Dec 21: "just let me
    // upload straight to the site without taking me elsewhere"). The box posts
    // to the web app (99zzv's doPost) with the staff PIN, kept on this device.
    const addPage = manifest.uploadUrl && entry.month
      ? `<details class="addpage" data-month="${e(entry.month)}" data-site="${e(site)}"><summary>Add a page after this calendar</summary>` +
        '<p class="meta">A PDF (for example a Canva design) printed after the calendar. The picture does not change.</p>' +
        '<label class="pinrow">Staff PIN <input type="password" inputmode="numeric" autocomplete="off" class="pin"></label>' +
        '<input type="file" accept="application/pdf,.pdf" class="file">' +
        '<label>Add it to <select class="layout"><option value="">the Full and Compact PDFs</option><option value="full">the Full PDF only</option><option value="compact">the Compact PDF only</option></select></label>' +
        '<label class="tick"><input type="checkbox" class="links" checked> also on the website\'s this month / next month PDF</label>' +
        '<button type="button" class="upload">Upload</button><p class="status" aria-live="polite"></p></details>'
      : '';
    const removePages = manifest.uploadUrl && entry.month && extras.length
      ? `<button type="button" class="removepages" data-month="${e(entry.month)}" data-site="${e(site)}">Remove the extra page</button>`
      : '';
    months.push(`<div class="month"><h4>${e(site)} · ${e(entry.label)}</h4><a href="${e(png(s.full))}" target="_blank" rel="noopener">${img(s.full, `${site} monthly calendar, ${entry.label}. The text version is linked below.`, 'wide')}</a>` +
      `<div class="btns">${btn(png(s.full), 'Picture (PNG)', `${label}.png`, 'main')}${btn(pdf(s.full), 'To print (PDF)', `${label}.pdf`)}` +
      `${btn(png(s.compact), 'Compact picture', `${label} compact.png`)}${btn(pdf(s.compact), 'Compact PDF', `${label} compact.pdf`)}</div>` +
      (extras.length ? `<p class="meta extras">${e(extras.join('. '))}. ${removePages}</p>` : '') +
      `${addPage}${textLink(site, mi ? 'next-month' : 'this-month')}</div>`);
  }));
  sections.push(`<section id="months"><h2>Monthly calendars</h2><div class="row">${months.join('')}</div></section>`);

  // 3. Links that never change: the same address always gives the newest file.
  nav.push('<a href="#links">Links that never change</a>');
  if (manifest.text) nav.push(`<a href="${e(manifest.text)}">Text version</a>`);
  const rows = [];
  const linkRow = (what, now, items) => rows.push(`<tr><th>${e(what)}<span class="meta">now ${e(now)}</span></th><td>${items.join('')}</td></tr>`);
  Object.keys(manifest.links || {}).forEach(site => {
    const l = manifest.links[site];
    [['thisWeek', 'this week'], ['nextWeek', 'next week']].forEach(([key, when]) => {
      const k = l[key];
      if (!k) return;
      const items = [];
      if (k.phoneZip) items.push(copy(k.phoneZip, 'Phone slides (zip)'));
      if (k.flyer) items.push(copy(png(k.flyer), 'Flyer picture'), copy(pdf(k.flyer), 'Flyer PDF'), copy(pdf(k.letter), 'Letter PDF'));
      if (items.length) linkRow(`${site}, ${when}`, k.label, items);
    });
    [['thisMonth', 'this month'], ['nextMonth', 'next month']].forEach(([key, when]) => {
      const k = l[key];
      if (!k) return;
      linkRow(`${site} calendar, ${when}`, k.label, [copy(png(k.file), 'Picture'), copy(pdf(k.file), 'PDF')]);
    });
  });
  const embeds = [];
  Object.keys(manifest.links || {}).forEach(site => {
    const l = manifest.links[site];
    ['thisMonth', 'nextMonth'].forEach(key => {
      if (!l[key] || !l[key].file) return;
      const base = l[key].file.replace(/\.svg$/, '');
      const what = key === 'thisMonth' ? 'This month' : 'Next month';
      embeds.push(`<div class="link"><strong>${e(site)} · ${what}</strong> <span class="meta">(now ${e(l[key].label)})</span>` +
        `<code class="abs" data-png="${e(base)}.png" data-pdf="${e(base)}.pdf" data-alt="New Horizons ${e(site)} monthly calendar of programs"` +
        `${manifest.text ? ` data-text="${e(manifest.text)}#${e(PRINT_SITE_INFO[site] ? PRINT_SITE_INFO[site].slug : '')}-${key === 'thisMonth' ? 'this' : 'next'}-month"` : ''}></code>` +
        `<button type="button" class="copycode">Copy website code</button></div>`);
    });
  });
  sections.push('<section id="links"><h2>Links that never change</h2>' +
    '<p class="meta">Each link always gives the newest file: "this week" moves on by itself on Saturday, "this month" on the 1st. ' +
    'Copy one into an email, a post or a web page. A PDF opens with its own download button.</p>' +
    `<table class="links">${rows.join('')}</table>` +
    (embeds.length ? '<h3>For the website</h3><p class="meta">Paste into a Squarespace Code block once; the page always shows the newest calendar (tap it for the PDF).</p>' + embeds.join('') : '') +
    '</section>');

  // 4. Everything else, for designers: SVG pages and see-through overlays.
  const card = (label, svg, overlay) =>
    `<li>${e(label)}: <a href="${e(svg)}" download>SVG</a>${overlay ? ` <a href="${e(overlay)}" download>Overlay SVG</a> ${btn(png(overlay), 'Overlay PNG')}` : ''}</li>`;
  const more = [];
  manifest.months.forEach(entry => Object.keys(entry.sites).forEach(site => {
    const s = entry.sites[site];
    more.push(card(`${site} ${entry.label}`, s.full, s.fullOverlay), card(`${site} ${entry.label} compact`, s.compact, s.compactOverlay));
  }));
  manifest.weeks.forEach(entry => Object.keys(entry.sites).forEach(site => {
    const s = entry.sites[site];
    if (s.square) more.push(card(`${site} ${entry.label} flyer`, s.square, s.squareOverlay), card(`${site} ${entry.label} letter`, s.letter, s.letterOverlay));
  }));
  sections.push('<details id="more"><summary>More formats, for designers</summary>' +
    '<p class="meta">Each page is printed on its background from backgrounds/ (or on white). An overlay is the text, grid and labels alone, see-through, to place on any design.</p>' +
    `<ul>${more.join('')}</ul></details>`);

  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<title>New Horizons schedules to post and print</title>
<style>
body{font-family:Arial,Helvetica,sans-serif;margin:0;padding:20px;background:#f7f2e8;color:#1c3d3b;max-width:1200px}
h1{margin:0 0 4px;font-size:26px}h2{font-size:22px;margin:30px 0 10px}h3{font-size:18px;margin:16px 0 8px}h4{font-size:16px;margin:0 0 8px}
.meta{color:#4b6461;font-size:14px;font-weight:normal;margin:0}h2 .meta,h4 .meta{margin-left:6px}
nav{position:sticky;top:0;background:#f7f2e8;padding:8px 0;z-index:2;display:flex;flex-wrap:wrap;gap:8px}
nav a{background:#1c4a44;color:#fff;text-decoration:none;border-radius:20px;padding:7px 14px;font-weight:bold;font-size:14px}
.site,.month{background:#fff;border-radius:12px;padding:14px;margin:12px 0;box-shadow:0 1px 3px rgba(0,0,0,.12)}
.row{display:flex;flex-wrap:wrap;gap:18px;align-items:flex-start}
.set{flex:1 1 420px;min-width:0}.flyer{flex:0 0 260px}
.strip{display:flex;gap:8px;overflow-x:auto;padding:6px 0 4px}
.slide{position:relative;flex:0 0 auto;width:112px;text-decoration:none}
.slide img{width:112px;height:140px;object-fit:cover;border-radius:6px;border:1px solid #d8d2c4;display:block}
.slide span{position:absolute;left:4px;top:4px;background:#1c4a44;color:#fff;border-radius:10px;font-size:12px;font-weight:bold;padding:1px 7px}
img.tall{width:240px;height:auto;border-radius:6px;border:1px solid #d8d2c4;display:block}
img.wide{width:100%;max-width:520px;height:auto;border-radius:6px;border:1px solid #d8d2c4;display:block}
.btns{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}
.btn,.saveall,.copy,.copycode{display:inline-block;background:#e6efe9;color:#1c4a44;border:0;border-radius:10px;padding:9px 13px;font-weight:bold;font-size:14px;text-decoration:none;cursor:pointer;font-family:inherit}
.btn.main,.saveall{background:#1c4a44;color:#fff}.saveall{font-size:17px;padding:12px 18px;margin:4px 0 8px}
.btn::before{content:"⬇ "}
table.links{border-collapse:collapse;background:#fff;border-radius:12px;width:100%}
table.links th,table.links td{text-align:left;padding:10px 12px;border-bottom:1px solid #eee5d6;vertical-align:top}
table.links th{width:230px}table.links th .meta{display:block}
table.links td .copy{margin:2px 6px 2px 0}
.textver{display:inline-block;margin-top:8px;color:#1c4a44;font-weight:bold;font-size:15px}
.link{background:#fff;border-radius:10px;padding:10px 14px;margin:8px 0;font-size:14px}
.link code{display:block;margin:6px 0;font-size:12px;word-break:break-all;color:#1c4a44}
details{margin-top:30px}summary{font-weight:bold;cursor:pointer;font-size:16px}
details li{margin:6px 0;font-size:14px}details a{color:#1c4a44;font-weight:bold;margin-right:8px}details .btn{padding:3px 8px;font-size:13px}
#notes{font-size:14px;background:#fff;border-radius:10px;padding:10px 14px;margin-top:14px}
details.addpage{margin-top:12px;background:#f7f2e8;border-radius:10px;padding:10px 12px}details.addpage summary{font-size:15px}
details.addpage label{display:block;margin:8px 0;font-size:14px}details.addpage .pinrow input{margin-left:6px;padding:6px;font-size:15px;width:110px}
details.addpage select{font-size:14px;padding:4px;margin-left:4px}details.addpage .file{display:block;margin:8px 0;font-size:14px}
details.addpage .upload,.removepages{background:#1c4a44;color:#fff;border:0;border-radius:10px;padding:9px 16px;font-weight:bold;font-size:15px;cursor:pointer;font-family:inherit}
.removepages{background:#fff;color:#b3261e;border:1px solid #b3261e;padding:4px 10px;font-size:13px;margin-left:6px}
details.addpage .status{font-size:14px;font-weight:bold;margin:8px 0 0}.status.err,.extras .err{color:#b3261e}.status.ok{color:#1e7b34}
#notes:empty{display:none}#notes li{margin:2px 0}
</style></head><body>
<h1>New Horizons schedules to post and print</h1>
<p class="meta">Built from the Narberth, Ashbridge and Zoom calendars. <span id="built"></span> Pictures appear a few minutes after a change.</p>
<div id="notes"></div>
<nav>${nav.join('')}</nav>
${sections.join('\n')}
<script>
(function () {
  function abs(rel) { return new URL(rel, location.href).href; }
  // Show the SVG until the picture exists.
  document.querySelectorAll('img[data-svg]').forEach(function (im) {
    im.addEventListener('error', function () { if (im.getAttribute('src') !== im.getAttribute('data-svg')) im.src = im.getAttribute('data-svg'); });
  });
  document.querySelectorAll('.opt').forEach(function (a) {
    fetch(a.getAttribute('data-src'), { method: 'HEAD', cache: 'no-store' })
      .then(function (r) { if (r.ok) a.hidden = false; }).catch(function () {});
  });
  function flash(b, text) { var t = b.textContent; b.textContent = text; setTimeout(function () { b.textContent = t; }, 1600); }
  document.querySelectorAll('button.copy').forEach(function (b) {
    b.addEventListener('click', function () {
      navigator.clipboard.writeText(abs(b.getAttribute('data-href'))).then(function () { flash(b, 'Copied'); });
    });
  });
  document.querySelectorAll('code.abs').forEach(function (c) {
    var alt = c.getAttribute('data-alt').replace(/"/g, '');
    c.textContent = '<a href="' + abs(c.getAttribute('data-pdf')) + '"><img src="' + abs(c.getAttribute('data-png')) + '" alt="' + alt + '" style="width:100%;height:auto"></a>' +
      (c.getAttribute('data-text') ? '<p><a href="' + abs(c.getAttribute('data-text')) + '">Text version of this calendar</a></p>' : '');
    c.parentNode.querySelector('.copycode').addEventListener('click', function (e) {
      navigator.clipboard.writeText(c.textContent).then(function () { flash(e.target, 'Copied'); });
    });
  });
  // Save all: on a phone, the share sheet's Save Images puts the whole set in
  // Photos in order; elsewhere, the zip; with neither, one file after another.
  document.querySelectorAll('button.saveall').forEach(function (b) {
    b.addEventListener('click', function () {
      var list = JSON.parse(b.getAttribute('data-files'));
      var zip = b.getAttribute('data-zip');
      var touch = window.matchMedia && matchMedia('(pointer: coarse)').matches;
      function one(i) {
        if (i >= list.length) return;
        var a = document.createElement('a'); a.href = list[i][0]; a.download = list[i][1];
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { one(i + 1); }, 400);
      }
      function fallback() {
        if (!zip) return one(0);
        fetch(zip, { method: 'HEAD', cache: 'no-store' }).then(function (r) {
          if (!r.ok) return one(0);
          var a = document.createElement('a'); a.href = zip; a.download = ''; document.body.appendChild(a); a.click(); a.remove();
        }).catch(function () { one(0); });
      }
      if (!(touch && navigator.canShare)) return fallback();
      flash(b, 'Getting the slides…');
      Promise.all(list.map(function (f) {
        return fetch(f[0], { cache: 'no-store' }).then(function (r) { return r.blob(); })
          .then(function (blob) { return new File([blob], f[1], { type: 'image/png' }); });
      })).then(function (files) {
        if (!navigator.canShare({ files: files })) return fallback();
        return navigator.share({ files: files });
      }).catch(function (err) { if (!err || err.name !== 'AbortError') fallback(); });
    });
  });
  // Add a page after a calendar (99zzv). The PIN stays on this device.
  var UPLOAD = ${JSON.stringify(String(manifest.uploadUrl || '')).replace(/</g, '\\u003c')};
  var PIN_KEY = 'nhscPrintStaffPin';
  function savedPin() { try { return localStorage.getItem(PIN_KEY) || ''; } catch (e) { return ''; } }
  function keepPin(p) { try { localStorage.setItem(PIN_KEY, p); } catch (e) {} }
  function send(body) {
    return fetch(UPLOAD, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json(); });
  }
  function askPin() {
    var p = savedPin() || (window.prompt('Staff PIN') || '').trim();
    return p;
  }
  document.querySelectorAll('details.addpage').forEach(function (d) {
    var pin = d.querySelector('.pin'), file = d.querySelector('.file'), go = d.querySelector('.upload'), st = d.querySelector('.status');
    if (savedPin()) d.querySelector('.pinrow').hidden = true;
    function say(t, cls) { st.textContent = t || ''; st.className = 'status ' + (cls || ''); }
    go.addEventListener('click', function () {
      var p = savedPin() || pin.value.trim();
      var f = file.files && file.files[0];
      if (!p) { d.querySelector('.pinrow').hidden = false; say('Type the staff PIN first.', 'err'); return; }
      if (!f) { say('Pick the PDF first.', 'err'); return; }
      if (f.size > 15 * 1024 * 1024) { say('That file is over 15 MB. Export it smaller from Canva.', 'err'); return; }
      go.disabled = true; say('Uploading…');
      var reader = new FileReader();
      reader.onload = function () {
        send({ action: 'upload', pin: p, month: d.getAttribute('data-month'), site: d.getAttribute('data-site'),
          layout: d.querySelector('.layout').value, links: d.querySelector('.links').checked,
          fileName: f.name, data: String(reader.result || '').replace(/^data:[^,]*,/, '') })
          .then(function (res) {
            go.disabled = false;
            if (res.needsPin) { try { localStorage.removeItem(PIN_KEY); } catch (e) {} d.querySelector('.pinrow').hidden = false; }
            if (res.ok) { keepPin(p); file.value = ''; d.querySelector('.pinrow').hidden = true; }
            say(res.message, res.ok ? 'ok' : 'err');
          })
          .catch(function () { go.disabled = false; say('The upload did not go through. Check the connection and try again.', 'err'); });
      };
      reader.onerror = function () { go.disabled = false; say('The file could not be read. Pick it again.', 'err'); };
      reader.readAsDataURL(f);
    });
  });
  document.querySelectorAll('button.removepages').forEach(function (b) {
    b.addEventListener('click', function () {
      if (!b.classList.contains('sure')) { b.classList.add('sure'); b.textContent = 'Tap again to remove'; return; }
      var p = askPin();
      if (!p) return;
      b.disabled = true; b.textContent = 'Removing…';
      send({ action: 'remove', pin: p, month: b.getAttribute('data-month'), site: b.getAttribute('data-site') })
        .then(function (res) {
          if (res.ok) keepPin(p); else if (res.needsPin) { try { localStorage.removeItem(PIN_KEY); } catch (e) {} }
          var m = document.createElement('span'); m.className = res.ok ? '' : 'err'; m.textContent = ' ' + res.message;
          b.replaceWith(m);
        })
        .catch(function () { b.disabled = false; b.textContent = 'Remove the extra page'; });
    });
  });
  fetch('print.json', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (m) {
    var built = document.getElementById('built');
    if (m.builtAt) built.textContent = 'Updated ' + new Date(m.builtAt).toLocaleString() + '.';
    var items = [];
    function add(list, text) { (list || []).forEach(function (x) { items.push(text(x)); }); }
    add(m.checks, function (x) {
      if (/^Wording sheet/.test(x.title)) return x.title + ' (' + x.why + ')';
      return x.day + ' ' + x.site + ': check the title "' + x.title + '"';
    });
    add(m.held, function (x) { return x.day + ' ' + x.site + ': not printed, marked tentative: "' + x.title + '"'; });
    add(m.dropped, function (x) { return x.day + ' ' + x.site + ': on a closed day, not printed: "' + x.title + '"'; });
    add(m.tight, function (x) { return x.day + ' ' + x.site + ' (' + x.layout + '): ' + x.why; });
    if (!items.length) return;
    var box = document.getElementById('notes');
    var h = document.createElement('strong'); h.textContent = 'For staff to check'; box.appendChild(h);
    var ul = document.createElement('ul');
    items.forEach(function (t) { var li = document.createElement('li'); li.textContent = t; ul.appendChild(li); });
    box.appendChild(ul);
  }).catch(function () {});
})();
</script>
</body></html>
`;
}

// ----------------------------------------------------------------------------
// Reading the calendars (titles, times, all-day flags, locations — nothing else)
// ----------------------------------------------------------------------------

/**
 * `uids`, when given, collects each event's iCalUID (99zzu remembers them as
 * short hashes so a later edit to one of these events is known to matter).
 */
function printReadCalendarEvents_(fromKey, toKeyExclusive, uids) {
  const tz = TIMEZONE;
  const from = Utilities.parseDate(`${fromKey} 00:00`, tz, 'yyyy-MM-dd HH:mm');
  const to = Utilities.parseDate(`${toKeyExclusive} 00:00`, tz, 'yyyy-MM-dd HH:mm');
  const out = [];
  Object.keys(CALENDAR_MAP).forEach(id => {
    const name = CALENDAR_MAP[id];
    const cal = CalendarApp.getCalendarById(id);
    if (!cal) throw new Error(`calendar ${name} is not reachable`);
    cal.getEvents(from, to).forEach(ev => {
      if (uids) { try { uids.push(String(ev.getId() || '')); } catch (err) { /* the build never needs it */ } }
      const title = String(ev.getTitle() || '');
      let location = '';
      try { location = String(ev.getLocation() || ''); } catch (err) { location = ''; }
      if (ev.isAllDayEvent()) {
        out.push({
          cal: name, allDay: true, title, location,
          day: Utilities.formatDate(ev.getAllDayStartDate(), tz, 'yyyy-MM-dd'),
          endDay: Utilities.formatDate(ev.getAllDayEndDate(), tz, 'yyyy-MM-dd')
        });
        return;
      }
      const start = ev.getStartTime(), end = ev.getEndTime();
      const day = Utilities.formatDate(start, tz, 'yyyy-MM-dd');
      const mins = d => { const p = Utilities.formatDate(d, tz, 'H:mm').split(':'); return Number(p[0]) * 60 + Number(p[1]); };
      const endMin = Utilities.formatDate(end, tz, 'yyyy-MM-dd') === day ? mins(end) : 24 * 60;
      out.push({ cal: name, allDay: false, title, location, day, endDay: day, startMin: mins(start), endMin });
    });
  });
  return out;
}

/**
 * Whether this run builds (Max, Dec 15): always when forced (the menu), at
 * the end of a calendar sync, or after a calendar edit queued by 99zzu (Max,
 * Dec 18; that one still draws nothing if its input is unchanged); otherwise
 * only the first run of the day at or after PRINT_SCHEDULES_MORNING_HOUR, and
 * not if anything built today. Pure.
 */
function printBuildIsDue_(opts, nowDay, nowHour, lastDay) {
  if (opts.force || opts.afterSync || opts.afterChange) return true;
  return nowHour >= PRINT_SCHEDULES_MORNING_HOUR && lastDay !== nowDay;
}

/**
 * The days every build reads: a week before the first of this month through
 * the 8th of the month after next (this month, next month, and the weeks
 * that run into them). Shared with 99zzu, which asks whether a calendar edit
 * landed inside them. Pure.
 */
function printBuildWindow_(today) {
  const t = printParseDay_(today);
  return {
    from: printAddDays_(printDayKey_(t.y, t.m, 1), -7),
    to: printDayKey_(t.m >= 11 ? t.y + 1 : t.y, ((t.m + 1) % 12) + 1, 8)
  };
}

/** SHA-256 of what a build is drawn from, or '' when it can't be taken (then nothing is ever skipped). */
function printInputFingerprint_(parts) {
  try { return publicPagesDigest_(JSON.stringify(parts)); } catch (err) { return ''; }
}

/**
 * The files to publish this run, for 99zu: [] unless turned on, and [] unless
 * a build is due (printBuildIsDue_). The publisher's digests already skip
 * unchanged files; the gate also skips the calendar reads. Never throws.
 */
function buildPrintScheduleFilesForPublish_(options) {
  const opts = options || {};
  try {
    const settings = readPrintSchedulesSettings_();
    if (!settings.enabled) return [];
    const props = PropertiesService.getScriptProperties();
    const last = Number(props.getProperty(PRINT_SCHEDULES_BUILT_PROP_KEY) || 0);
    const now = new Date();
    const today = Utilities.formatDate(now, TIMEZONE, 'yyyy-MM-dd');
    const hour = Number(Utilities.formatDate(now, TIMEZONE, 'H'));
    const lastDay = last > 0 ? Utilities.formatDate(new Date(last), TIMEZONE, 'yyyy-MM-dd') : '';
    if (!printBuildIsDue_(opts, today, hour, lastDay)) return [];
    const startedAt = now.getTime();
    const win = printBuildWindow_(today);
    const uids = [];
    const events = printReadCalendarEvents_(win.from, win.to, uids);
    const wording = readPrintWording_();
    const calendarNotes = readPrintCalendarNotes_();
    const tm = printParseDay_(today);
    const extra = resolvePrintExtraPages_(readPrintExtraPageRows_(), today.slice(0, 7),
      printDayKey_(tm.m === 12 ? tm.y + 1 : tm.y, tm.m === 12 ? 1 : tm.m + 1, 1).slice(0, 7));
    const extraPages = extra.rows.map(r => ({ row: r.row, month: r.month, site: r.site, layout: r.layout, links: r.links, file: r.file, error: r.error }));
    // After a calendar edit (99zzu), draw only if something printed moved:
    // the same events, words, notes, extra pages, settings and day draw the same files.
    const fingerprint = printInputFingerprint_({ today, events, wording, calendarNotes, extraPages, settings });
    if (opts.afterChange && !opts.force && fingerprint &&
        fingerprint === props.getProperty(PRINT_SCHEDULES_INPUT_PROP_KEY)) {
      printRememberBuildInputs_(props, uids, '', startedAt);
      log('Printed schedules: a calendar edit changed nothing printed — not redrawn.');
      return [];
    }
    // Rebuild Now (Max, Dec 16: "force rebuild even if there are no changes to
    // make"): a new token redraws every picture, and every file is checked
    // against GitHub and pushed again if it isn't there as built.
    let renderAll = props.getProperty(PRINT_SCHEDULES_RENDER_TOKEN_PROP_KEY) || '';
    if (opts.redrawAll) {
      renderAll = String(Date.now());
      props.setProperty(PRINT_SCHEDULES_RENDER_TOKEN_PROP_KEY, renderAll);
    }
    let uploadUrl = '';
    try { uploadUrl = checkInPageUrl({}); } catch (e) { uploadUrl = ''; }
    const built = printBuildScheduleFiles_(events, today, Object.assign({}, settings,
      { wording, calendarNotes, renderAll, extraPages, uploadUrl }));
    props.setProperty(PRINT_SCHEDULES_BUILT_PROP_KEY, String(Date.now()));
    printRememberBuildInputs_(props, uids, fingerprint, startedAt);
    // The extra pages go first, so the PDFs that name them can find them.
    return extra.files.map(f => ({
      name: `${PRINT_SCHEDULES_FOLDER}/${f.file}`,
      content: '',
      contentB64: f.b64,
      hashSource: f.file,
      heartbeat: false,
      verify: !!opts.redrawAll
    })).concat(built.files.map(file => ({
      name: `${PRINT_SCHEDULES_FOLDER}/${file.name}`,
      content: file.content,
      hashSource: file.kind === 'manifest' ? publicPagesStableJson_(JSON.parse(file.content)) : file.content,
      heartbeat: false,
      verify: !!opts.redrawAll
    })));
  } catch (err) {
    log(`Printed schedules: not built this run (${String(err).slice(0, 160)}).`);
    return [];
  }
}

/**
 * After a build (or a check that found nothing to draw): which events it read
 * and what it was drawn from, for 99zzu's next decision, and the queued
 * calendar edits it answered are cleared. Edits queued after `startedAt` stay
 * queued, since this read may have missed them. Never throws.
 */
function printRememberBuildInputs_(props, uids, fingerprint, startedAt) {
  try {
    props.setProperty(PRINT_SCHEDULES_EVENT_IDS_PROP_KEY, printEventIdHashes_(uids));
    if (fingerprint) props.setProperty(PRINT_SCHEDULES_INPUT_PROP_KEY, fingerprint);
    clearPrintChangeIfAnswered_(props, startedAt);
  } catch (err) {
    log(`Printed schedules: could not note what this build read (${String(err).slice(0, 120)}).`);
  }
}

// ----------------------------------------------------------------------------
// Admin ▸ Sign-In & Door ▸ Printed Schedules on GitHub Pages…
// ----------------------------------------------------------------------------

function describePrintSchedulesStatus_() {
  const s = readPrintSchedulesSettings_();
  const pages = readPublicPagesSettings_();
  const where = pages ? `${publicPagesBaseUrl_(pages)}${PRINT_SCHEDULES_FOLDER}/` : '(set up Public Pages on GitHub Pages first)';
  return `Printed schedules are ${s.enabled ? 'ON' : 'OFF'}.\nGallery: ${where}\n` +
    `All-links QR: ${s.allLinksUrl || '(none)'}\nDonate QR: ${s.donateUrl || '(none)'}\n` +
    `Weekly flyer QR: ${s.appealUrl || '(none)'}${s.appealUrl ? ` (${s.appealLabel})` : ''}\n` +
    `Single calendar mode: ${s.singleCalendar ? `ON (both sites on the ${s.singleCalendar} calendar)` : 'OFF (one calendar per site)'}`;
}

/** Saves the settings. Returns { ok, message }. */
function savePrintSchedulesSettings_(input) {
  const current = readPrintSchedulesSettings_();
  const next = Object.assign({}, current);
  if (typeof input.enabled === 'boolean') next.enabled = input.enabled;
  const bad = [];
  ['allLinksUrl', 'donateUrl', 'appealUrl'].forEach(k => {
    if (input[k] === undefined) return;
    const v = String(input[k]).trim();
    if (v === '-' ) next[k] = '';
    else if (v === '') return;
    else if (/^https:\/\/[^\s"<>]+$/.test(v)) next[k] = v;
    else bad.push(k);
  });
  if (input.appealLabel) next.appealLabel = String(input.appealLabel).trim().slice(0, 30);
  if (input.backgrounds && typeof input.backgrounds === 'object') {
    next.backgrounds = Object.assign({}, current.backgrounds);
    PRINT_BACKGROUND_KEYS.forEach(k => {
      if (input.backgrounds[k] === undefined) return;
      const v = String(input.backgrounds[k]).trim();
      if (v === '-') next.backgrounds[k] = '';
      else if (printBackgroundOk_(v)) next.backgrounds[k] = v;
      else if (v) bad.push(k);
    });
  }
  if (input.overlay && typeof input.overlay === 'object') next.overlay = input.overlay;
  if (input.singleCalendar !== undefined) {
    const v = String(input.singleCalendar || '');
    if (v && !PRINT_SITE_INFO[v]) bad.push('singleCalendar');
    else next.singleCalendar = v;
  }
  if (bad.length) return { ok: false, message: 'Links must start with https://, and a background must be a file name ending .png, .jpg or .svg (or an https link). Nothing was saved.' };
  PropertiesService.getScriptProperties().setProperty(PRINT_SCHEDULES_SETTINGS_PROP_KEY, JSON.stringify(next));
  PropertiesService.getScriptProperties().deleteProperty(PRINT_SCHEDULES_BUILT_PROP_KEY);
  return { ok: true, message: `Saved.\n\n${describePrintSchedulesStatus_()}` };
}

function setUpPrintSchedules() {
  if (!requireAuthorizedAdmin('Set Up Printed Schedules')) return;
  const ui = SpreadsheetApp.getUi();
  const title = 'Printed schedules';
  const ask = (step, text) => {
    const answer = ui.prompt(`${title} (${step} of 3)`, text, ui.ButtonSet.OK_CANCEL);
    return answer.getSelectedButton() === ui.Button.OK ? String(answer.getResponseText() || '').trim() : null;
  };
  const onOff = ask(1, `${describePrintSchedulesStatus_()}\n\nType ON to build and publish the monthly calendars and weekly flyers ` +
    'after each calendar sync, a few minutes after a calendar edit that changes them, and each morning, ' +
    'OFF to stop, or leave blank to keep it as it is.');
  if (onOff === null) return;
  const links = ask(2, 'Optional: new QR links, one per line, as\n  links https://…\n  donate https://…\n  flyer https://… Label\n' +
    'Use - in place of a link to remove that code. Leave blank to keep them.');
  if (links === null) return;
  const backs = ask(3, 'Optional: background art, one per line, as\n  monthly ashbridge-month.png\n  weekly flyer-{site}.png\n  letter letter.png\n' +
    'Put the files in the Pages repo under print/backgrounds/ (or give an https link). {site} becomes narberth or ashbridge; ' +
    '{layout} becomes full or compact. Sizes: monthly 1056×816, weekly 1080×1350, letter 816×1056. Use - to remove one. Leave blank to keep them.');
  if (backs === null) return;
  const input = {};
  backs.split(/\n+/).forEach(line => {
    const m = /^\s*(monthly|weekly|letter)\s+(\S+)\s*$/i.exec(line);
    if (!m) return;
    input.backgrounds = input.backgrounds || {};
    input.backgrounds[m[1].toLowerCase()] = m[2];
  });
  if (/^on$/i.test(onOff)) input.enabled = true;
  if (/^off$/i.test(onOff)) input.enabled = false;
  links.split(/\n+/).forEach(line => {
    const m = /^\s*(links|donate|flyer)\s+(\S+)\s*(.*)$/i.exec(line);
    if (!m) return;
    const key = { links: 'allLinksUrl', donate: 'donateUrl', flyer: 'appealUrl' }[m[1].toLowerCase()];
    input[key] = m[2];
    if (key === 'appealUrl' && m[3]) input.appealLabel = m[3];
  });
  const done = savePrintSchedulesSettings_(input);
  ui.alert(title, done.message, ui.ButtonSet.OK);
  if (done.ok && input.enabled === true && readPublicPagesSettings_()) {
    const result = publishPublicPagesToGitHub_(buildScheduleSnapshot_(), { printForce: true });
    ui.alert(title, result && result.ok ? 'Published.' : `Not published yet (${(result && (result.reason || (result.failed[0] || {}).error)) || 'unknown'}). It will try again after the next calendar sync or tomorrow morning, or use Rebuild Printed Schedules Now.`, ui.ButtonSet.OK);
  }
}

/**
 * Menu: turn single calendar mode on or off (Max, Dec 15). On, both sites'
 * programs go on one site's monthly calendar, phone slides and weekly flyer,
 * with the other site's lines labeled "@ Narberth" (or "@ Ashbridge").
 */
function toggleSingleCalendarMode() {
  if (!requireAuthorizedAdmin('Single Calendar Mode')) return;
  const ui = SpreadsheetApp.getUi();
  const title = 'Single calendar mode';
  const now = readPrintSchedulesSettings_().singleCalendar;
  const answer = ui.prompt(title,
    `Now: ${now ? `ON, both sites on the ${now} calendar` : 'OFF, one calendar per site'}.\n\n` +
    'Type ASHBRIDGE to put Narberth programs on the Ashbridge calendar, NARBERTH to put Ashbridge programs ' +
    'on the Narberth calendar, or OFF for one calendar per site.', ui.ButtonSet.OK_CANCEL);
  if (answer.getSelectedButton() !== ui.Button.OK) return;
  const text = String(answer.getResponseText() || '').trim().toLowerCase();
  const pick = text === 'off' ? '' : Object.keys(PRINT_SITE_INFO).filter(s => s.toLowerCase() === text)[0];
  if (pick === undefined) { ui.alert(title, 'Type ASHBRIDGE, NARBERTH or OFF. Nothing changed.', ui.ButtonSet.OK); return; }
  const done = savePrintSchedulesSettings_({ singleCalendar: pick });
  ui.alert(title, done.message, ui.ButtonSet.OK);
  const s = readPrintSchedulesSettings_();
  if (done.ok && s.enabled && readPublicPagesSettings_()) {
    const result = publishPublicPagesToGitHub_(buildScheduleSnapshot_(), { printForce: true });
    ui.alert(title, result && result.ok ? 'Published.' : 'Not published yet. Use Rebuild Printed Schedules Now to try again.', ui.ButtonSet.OK);
  }
}

const PRINT_WORDING_SHEET = 'Printed Schedule Wording';
const PRINT_NOTES_SHEET = 'Calendar Notes';
const PRINT_NOTES_HEADERS = ['Month', 'Site', 'Where', 'Text', 'Notes'];
// Calendar Extra Pages (Max, Dec 21: "I often need to attach another canva
// design to the second page of the pdf for print ... let me choose which
// elements it adds to (monthly only)"). One row per extra page (or set of
// pages): the PDF is added after the calendar's page in that month's PDF.
const PRINT_EXTRA_SHEET = 'Calendar Extra Pages';
const PRINT_EXTRA_HEADERS = ['Month', 'Site', 'Calendar', 'PDF', 'Website links', 'Notes'];
const PRINT_EXTRA_FOLDER = 'Calendar Extra Pages';
const PRINT_EXTRA_DIR = 'extra-pages';
const PRINT_EXTRA_MAX_BYTES = 15 * 1024 * 1024;
const PRINT_WORDING_HEADERS = ['Type', 'Find', 'Show instead', 'Site', 'Date', 'Notes'];

/** The wording sheet's rows, or [] when there is no sheet. Never throws. */
function readPrintWording_() {
  try {
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(PRINT_WORDING_SHEET);
    if (!sheet || sheet.getLastRow() < 2) return [];
    const values = sheet.getRange(2, 1, sheet.getLastRow() - 1, 5).getValues();
    return values.map((v, i) => ({
      row: i + 2, type: v[0], find: v[1], show: v[2], site: v[3],
      date: v[4] instanceof Date ? Utilities.formatDate(v[4], TIMEZONE, 'yyyy-MM-dd') : v[4]
    })).filter(r => String(r.type || '').trim());
  } catch (e) {
    console.warn('Printed schedule wording not read: ' + (e && e.message));
    return [];
  }
}

/**
 * Admin ▸ Sign-In & Door ▸ Printed Schedule Wording… (Max, Dec 16): opens the
 * sheet where a row changes what the printed schedules say, making it the first
 * time with its headings and a few example rows switched off (Type blank).
 */
function setUpPrintWordingSheet() {
  if (!requireAuthorizedAdmin('Printed Schedule Wording')) return;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const ui = SpreadsheetApp.getUi();
  let sheet = ss.getSheetByName(PRINT_WORDING_SHEET);
  if (!sheet) {
    sheet = ss.insertSheet(PRINT_WORDING_SHEET);
    sheet.getRange(1, 1, 1, PRINT_WORDING_HEADERS.length).setValues([PRINT_WORDING_HEADERS]).setFontWeight('bold');
    sheet.getRange(2, 1, 5, 6).setValues([
      ['', 'Bingocise', 'Bingocize', '', '', 'Examples: type Title, Tag, Label or Hide in column A to use a row.'],
      ['', '[Invite Only]', '[Enrollment Closed]', '', '', 'Tag: renames a tag everywhere. Blank Show instead removes it.'],
      ['', 'A daytime community center', 'A community center for all', '', '', 'Label: one whole line of the design\'s own words.'],
      ['', 'Knitting', '', 'Ashbridge', '2026-12-24', 'Hide: leaves a program off. Site and Date narrow any row.'],
      ['', 'Glee Club', 'Glee Club [Concert Week]', '', '2026-12-14 to 2026-12-18', 'Title: changes words in a program name; [brackets] add a tag.']
    ]);
    sheet.getRange(2, 4, 200, 1).setDataValidation(SpreadsheetApp.newDataValidation()
      .requireValueInList(['Ashbridge', 'Narberth'], true).setAllowInvalid(true).build());
    sheet.getRange(2, 5, 200, 1).setNumberFormat('@');
    sheet.setFrozenRows(1);
    sheet.setColumnWidths(1, 1, 80);
    sheet.setColumnWidths(2, 4, 220);
    sheet.setColumnWidth(6, 420);
  }
  // Short and Fit rows (Dec 16) came after the sheet: add their examples once,
  // below the rows already there, and keep the Type list up to date.
  const typeCol = sheet.getLastRow() > 1 ? sheet.getRange(2, 1, sheet.getLastRow() - 1, 6).getValues() : [];
  if (!typeCol.some(v => /^(short|fit)$/i.test(String(v[0]).trim()) || /Short:|Fit:/.test(String(v[5])))) {
    sheet.getRange(sheet.getLastRow() + 1, 1, 3, 6).setValues([
      ['', 'Computer Tech Support', 'Tech Help', '', '', 'Short: shorter words or an acronym, used only in a crowded monthly box.'],
      ['', 'order', PRINT_FIT_STEPS.join(', '), '', '', 'Fit: how a crowded box makes room, in this order. Leave a step out to never use it; add presenters to allow it.'],
      ['', 'normal size', String(PRINT_MONTHLY.minSize), '', '', 'Fit: text shrinks to this size before any step runs (smallest size sets the smaller text step).']
    ]);
  }
  sheet.getRange(2, 1, Math.max(200, sheet.getMaxRows() - 1), 1).setDataValidation(SpreadsheetApp.newDataValidation()
    .requireValueInList(['Title', 'Tag', 'Label', 'Hide', 'Short', 'Fit'], true).setAllowInvalid(true).build());
  ss.setActiveSheet(sheet);
  ui.alert('Printed schedule wording',
    'Each row changes what the weekly flyer, monthly calendar, phone slides and text version say.\n\n' +
    'Title: change words in a program name. Tag: rename or remove a tag. Label: replace a line of the design\'s own words. ' +
    'Hide: leave a program off. Short: shorter words for a crowded monthly box. Fit: the order a crowded box makes room in ' +
    `(${PRINT_FIT_STEPS.join(', ')}).\n\nSite and Date are optional; a Date narrows a Short or Fit row to one day's box. ` +
    'Changes show at the next build; use Rebuild Printed Schedules Now to see them sooner. A row that changes nothing is listed in the notes on the schedules page.',
    ui.ButtonSet.OK);
}

/**
 * Admin ▸ Sign-In & Door ▸ Calendar Notes… (Max, Dec 16): opens the sheet of
 * words to put in the monthly calendar's empty boxes (or across them), making it
 * the first time with its headings and an example row switched off (Text blank).
 */
function setUpPrintCalendarNotesSheet() {
  if (!requireAuthorizedAdmin('Calendar Notes')) return;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const ui = SpreadsheetApp.getUi();
  let sheet = ss.getSheetByName(PRINT_NOTES_SHEET);
  if (!sheet) {
    sheet = ss.insertSheet(PRINT_NOTES_SHEET);
    sheet.getRange(1, 1, 1, PRINT_NOTES_HEADERS.length).setValues([PRINT_NOTES_HEADERS]).setFontWeight('bold');
    sheet.getRange(2, 1, 200, 1).setNumberFormat('@');
    sheet.getRange(2, 3, 200, 1).setNumberFormat('@');
    sheet.getRange(2, 1, 3, 5).setValues([
      ['2027-01', 'Ashbridge', '', '', 'Example: type words in Text to use a row. Blank Where = the month\'s first empty boxes, joined into one.'],
      ['2027-01', '', 'last empty boxes', '', 'Where can also be "biggest empty boxes", a date (Jan 6), or "Dec 28 to Dec 31" in one week.'],
      ['2027-01', '', 'Jan 14', '', 'A date with programs gets the note as its last line, never shortened. Blank Site = both sites.']
    ]);
    sheet.getRange(2, 2, 200, 1).setDataValidation(SpreadsheetApp.newDataValidation()
      .requireValueInList(['Ashbridge', 'Narberth'], true).setAllowInvalid(true).build());
    sheet.setFrozenRows(1);
    sheet.setColumnWidths(1, 2, 100);
    sheet.setColumnWidth(3, 160);
    sheet.setColumnWidth(4, 320);
    sheet.setColumnWidth(5, 480);
  }
  ss.setActiveSheet(sheet);
  ui.alert('Calendar notes',
    'Each row puts words on a monthly calendar: in its empty boxes (joined into one box), or as the last line of a day.\n\n' +
    'Month: 2027-01. Site: Ashbridge, Narberth or blank for both. Where: blank for the first empty boxes, "last empty boxes", ' +
    '"biggest empty boxes", a date like Jan 6, or "Dec 28 to Dec 31". Text: the words (a line break starts a new line).\n\n' +
    'Notes stay through every rebuild. Use Rebuild Printed Schedules Now to see them sooner. A note that can\'t be placed is ' +
    'listed in the notes on the schedules page.',
    ui.ButtonSet.OK);
}

/** A month cell ("2027-01", "Jan 2027", "January 2027" or a date) as yyyy-MM, or ''. */
function printExtraMonth_(value) {
  if (value instanceof Date) return Utilities.formatDate(value, TIMEZONE, 'yyyy-MM');
  return printNoteMonth_(String(value || '').trim()) || '';
}

/** One sheet row as { row, month, site, layout, ref, links, error }. Pure. */
function printExtraRow_(v, row) {
  const out = { row, month: printExtraMonth_(v[0]), site: '', layout: '', ref: String(v[3] || '').trim(), links: true, error: '' };
  const site = String(v[1] || '').trim();
  const match = Object.keys(PRINT_SITE_INFO).filter(s => s.toLowerCase() === site.toLowerCase())[0];
  if (site && !match) out.error = `Site "${site}" is not Ashbridge or Narberth`;
  out.site = match || '';
  const cal = String(v[2] || '').trim().toLowerCase();
  if (/^(full|regular|monthly|month)$/.test(cal)) out.layout = 'full';
  else if (/^compact/.test(cal)) out.layout = 'compact';
  else if (cal && !/^(both|all)$/.test(cal)) out.error = out.error || `Calendar "${v[2]}" is not Full, Compact or blank`;
  out.links = !/^(no|n|false|dated only|print only)$/i.test(String(v[4] || '').trim());
  if (!out.month) out.error = out.error || `Month "${v[0]}" is not a month like 2027-01`;
  return out;
}

/** The Calendar Extra Pages rows that have a PDF, or [] when there is no sheet. Never throws. */
function readPrintExtraPageRows_() {
  try {
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(PRINT_EXTRA_SHEET);
    if (!sheet || sheet.getLastRow() < 2) return [];
    return sheet.getRange(2, 1, sheet.getLastRow() - 1, 5).getValues()
      .map((v, i) => printExtraRow_(v, i + 2)).filter(r => r.ref);
  } catch (e) {
    console.warn('Calendar extra pages not read: ' + (e && e.message));
    return [];
  }
}

/** A Drive id out of a link or a bare id, or ''. */
function printExtraDriveId_(ref) {
  const m = String(ref).match(/\/d\/([A-Za-z0-9_-]{20,})/) || String(ref).match(/[?&]id=([A-Za-z0-9_-]{20,})/);
  if (m) return m[1];
  return /^[A-Za-z0-9_-]{25,}$/.test(String(ref).trim()) ? String(ref).trim() : '';
}

/**
 * The rows for the months being built, each with its PDF read from Drive:
 * { rows: [{ ...row, file | error }], files: [{ file, b64 }] }. A file is named
 * by its own bytes (extra-pages/<digest>.pdf), so a PDF replaced in Drive is
 * a new file and redraws the calendars it goes on. Never throws.
 */
function resolvePrintExtraPages_(rows, fromMonth, toMonth) {
  const out = { rows: [], files: [] };
  const done = {};
  let folder = null;
  (rows || []).forEach(r => {
    if (!r.month || r.month < fromMonth || r.month > toMonth) return;
    const row = Object.assign({}, r);
    out.rows.push(row);
    if (row.error) return;
    try {
      let file = null;
      const id = printExtraDriveId_(row.ref);
      if (id) file = DriveApp.getFileById(id);
      else {
        if (folder === null) folder = getOrCreateSystemFolder(PRINT_EXTRA_FOLDER) || false;
        const it = folder ? folder.getFilesByName(row.ref) : null;
        file = it && it.hasNext() ? it.next() : null;
        if (!file) { row.error = `no PDF named "${row.ref}" in the ${PRINT_EXTRA_FOLDER} folder`; return; }
      }
      const blob = file.getBlob();
      if (String(blob.getContentType()) !== 'application/pdf') { row.error = `"${file.getName()}" is not a PDF`; return; }
      const bytes = blob.getBytes();
      if (bytes.length > PRINT_EXTRA_MAX_BYTES) { row.error = `"${file.getName()}" is over 15 MB`; return; }
      const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, bytes)
        .map(b => ((b + 256) % 256).toString(16).padStart(2, '0')).join('').slice(0, 16);
      row.file = `${PRINT_EXTRA_DIR}/${digest}.pdf`;
      if (!done[row.file]) { done[row.file] = true; out.files.push({ file: row.file, b64: Utilities.base64Encode(bytes) }); }
    } catch (err) {
      row.error = `the PDF could not be opened (${String(err && err.message || err).slice(0, 80)})`;
    }
  });
  return out;
}

/**
 * Admin ▸ Sign-In & Door ▸ Calendar Extra Pages… (Max, Dec 21): opens the sheet
 * of PDFs to add after a monthly calendar in its PDF, making it (and the Drive
 * folder they can live in) the first time.
 */
function setUpPrintExtraPagesSheet() {
  if (!requireAuthorizedAdmin('Calendar Extra Pages')) return;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const ui = SpreadsheetApp.getUi();
  const sheet = ensurePrintExtraPagesSheet_(true);
  let folderUrl = '';
  try { const folder = getOrCreateSystemFolder(PRINT_EXTRA_FOLDER); folderUrl = folder ? folder.getUrl() : ''; } catch (e) { folderUrl = ''; }
  ss.setActiveSheet(sheet);
  ui.alert('Calendar extra pages',
    'Each row adds a PDF (a Canva design downloaded as PDF) after a monthly calendar\'s page in its PDF. The pictures are not changed.\n\n' +
    'Month: 2027-01. Site: Ashbridge, Narberth or blank for both. Calendar: Full, Compact or blank for both. ' +
    'PDF: a Drive link to the file, or its name in the Calendar Extra Pages folder' + (folderUrl ? ` (${folderUrl})` : '') + '. ' +
    'Website links: Yes also puts it on the this-month/next-month PDF; No keeps it to the dated PDF.\n\n' +
    'Rows for other months wait for their month. Use Rebuild Printed Schedules Now to add a page right away. ' +
    'A row that can\'t be used is listed in the notes on the schedules page. ' +
    'The schedules page also has an "Add a final page" link that uploads a PDF and adds its row here.',
    ui.ButtonSet.OK);
}

/**
 * The Calendar Extra Pages sheet, made the first time it is needed (from the
 * menu, or by the upload page in 99zzv). `examples` adds the two example rows,
 * which have no PDF and so are off. Returns the sheet.
 */
function ensurePrintExtraPagesSheet_(examples) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(PRINT_EXTRA_SHEET);
  if (!sheet) {
    sheet = ss.insertSheet(PRINT_EXTRA_SHEET);
    sheet.getRange(1, 1, 1, PRINT_EXTRA_HEADERS.length).setValues([PRINT_EXTRA_HEADERS]).setFontWeight('bold');
    sheet.getRange(2, 1, 200, 1).setNumberFormat('@');
    if (examples) sheet.getRange(2, 1, 2, 6).setValues([
      ['2027-01', 'Ashbridge', 'Full', '', 'Yes', 'Example: put a Drive link to a PDF (or its name in the Calendar Extra Pages folder) in PDF to use a row.'],
      ['2027-01', '', '', '', 'No', 'Blank Site = both sites. Blank Calendar = Full and Compact. Website links No = only the dated PDF, not this-month/next-month.']
    ]);
    sheet.getRange(2, 2, 200, 1).setDataValidation(SpreadsheetApp.newDataValidation()
      .requireValueInList(Object.keys(PRINT_SITE_INFO), true).setAllowInvalid(true).build());
    sheet.getRange(2, 3, 200, 1).setDataValidation(SpreadsheetApp.newDataValidation()
      .requireValueInList(['Full', 'Compact'], true).setAllowInvalid(true).build());
    sheet.getRange(2, 5, 200, 1).setDataValidation(SpreadsheetApp.newDataValidation()
      .requireValueInList(['Yes', 'No'], true).setAllowInvalid(true).build());
    sheet.setFrozenRows(1);
    sheet.setColumnWidths(1, 3, 100);
    sheet.setColumnWidth(4, 360);
    sheet.setColumnWidth(5, 110);
    sheet.setColumnWidth(6, 520);
  }
  return sheet;
}

/**
 * Admin ▸ Sign-In & Door ▸ Rebuild Printed Schedules Now (Max, Dec 15): for a
 * calendar edit that shouldn't wait for the next sync or the morning build.
 */
function rebuildPrintSchedulesNow() {
  if (!requireAuthorizedAdmin('Rebuild Printed Schedules Now')) return;
  const ui = SpreadsheetApp.getUi();
  const title = 'Rebuild printed schedules';
  if (!readPrintSchedulesSettings_().enabled) {
    ui.alert(title, 'Printed schedules are OFF. Turn them on in Printed Schedules on GitHub Pages\u2026 first.', ui.ButtonSet.OK);
    return;
  }
  if (!readPublicPagesSettings_()) {
    ui.alert(title, 'Set up Public Pages on GitHub Pages first.', ui.ButtonSet.OK);
    return;
  }
  const result = publishPublicPagesToGitHub_(buildScheduleSnapshot_(), { printForce: true, printRedrawAll: true });
  const printed = f => f.indexOf(`${PRINT_SCHEDULES_FOLDER}/`) === 0;
  ui.alert(title, result && result.ok
    ? `Rebuilt everything from the calendars. ${result.pushed.filter(printed).length} file(s) pushed and ` +
      `${(result.checked || []).length} already on the website as built. All the pictures and PDFs are being redrawn; ` +
      'they follow in a few minutes.'
    : `Not published (${(result && (result.reason || (result.failed[0] || {}).error)) || 'unknown'}).`, ui.ButtonSet.OK);
}
