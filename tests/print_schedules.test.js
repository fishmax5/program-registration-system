// THE PRINTED SCHEDULES (99zzs): monthly calendars and weekly flyers built
// from the three Google Calendars and published with the public pages.
//
// What has to hold:
//   1. OFF = NOTHING: with the feature off, the publish step gets no files and
//      no calendar is read.
//   2. FEDERAL HOLIDAYS close both centers on the observed weekday.
//   3. TITLES follow the house rules: "No X" in red, "*" held back, presenter
//      kept, filler and placeholders trimmed, no dangling dashes.
//   4. ZOOM TWINS merge into one line tagged (H); other Zoom lines get (Z).
//   5. A CLOSURE that names one site closes only that site, and the day shows
//      the closure alone (dropped programs are listed for the office).
//   6. COMPACT moves every-week programs to the top row, and a missing week
//      shows "No X" only when nothing with that name is on the day.
//   7. QR CODES match an independent encoder (python `qrcode`) bit for bit.
//   8. FIT: day text never goes below the floor, and never draws outside its
//      cell; anything tight is listed in print.json.
//   9. THE FILES are well-formed SVG with escaped text, and the public pages
//      manifest carries no guests or descriptions (none are ever read).
const vm = require('vm');
const crypto = require('crypto');
const assert = require('assert');
const src = require('./helpers/source').readSource();

let failures = 0;
function check(name, fn) {
  try { fn(); console.log(`  ok  ${name}`); }
  catch (err) { failures++; console.log(`  FAIL ${name}\n       ${err.message}`); }
}

// ---------------------------------------------------------------------------
// Sandbox.
// ---------------------------------------------------------------------------
const props = {};
let calendarReads = 0;
const sandbox = {
  console,
  Utilities: { formatDate: () => '2026-12-13' },
  PropertiesService: { getScriptProperties: () => ({
    getProperty: k => (k in props ? props[k] : null),
    setProperty: (k, v) => { props[k] = String(v); },
    deleteProperty: k => { delete props[k]; }
  }) },
  CalendarApp: { getCalendarById: () => { calendarReads++; return null; } },
  SpreadsheetApp: { getActiveSpreadsheet: () => null },
  Session: { getScriptTimeZone: () => 'America/New_York', getEffectiveUser: () => ({ getEmail: () => '' }) },
  HtmlService: {}, LockService: {}, FormApp: { ItemType: {} }, DriveApp: {}, ScriptApp: {}, MailApp: {},
  DocumentApp: {}, UrlFetchApp: {}, Calendar: {}
};
vm.createContext(sandbox);
vm.runInContext(src, sandbox, { filename: 'program.gs' });
const P = sandbox;
// Top-level consts aren't properties of the context; read them by name.
const K = name => vm.runInContext(name, sandbox);
const SETTINGS_KEY = K('PRINT_SCHEDULES_SETTINGS_PROP_KEY');
const BUILT_KEY = K('PRINT_SCHEDULES_BUILT_PROP_KEY');
const MONTHLY = K('PRINT_MONTHLY');

// Event helpers (the shape printReadCalendarEvents_ returns).
const at = (cal, day, start, end, title, location) => {
  const m = s => { const [h, mi] = s.split(':').map(Number); return h * 60 + mi; };
  return { cal, allDay: false, title, location: location || '', day, endDay: day, startMin: m(start), endMin: m(end) };
};
const allDay = (cal, day, endDay, title) => ({ cal, allDay: true, title, location: '', day, endDay });

console.log('print schedules');

// 1. OFF = NOTHING -----------------------------------------------------------
check('off: no files and no calendar reads', () => {
  assert.ok(SETTINGS_KEY && BUILT_KEY);
  const files = P.buildPrintScheduleFilesForPublish_({ force: true });
  assert.strictEqual(files.length, 0);
  assert.strictEqual(calendarReads, 0);
});
check('on: no build on an ordinary run once today is built (Max, Dec 15: hourly was too often)', () => {
  props[SETTINGS_KEY] = JSON.stringify({ enabled: true });
  props[BUILT_KEY] = String(Date.now());
  const fmt = sandbox.Utilities.formatDate;
  sandbox.Utilities.formatDate = (d, tz, f) => (f === 'H' ? '14' : '2026-12-13');
  try {
    assert.strictEqual(P.buildPrintScheduleFilesForPublish_({}).length, 0);
    assert.strictEqual(calendarReads, 0);
  } finally {
    sandbox.Utilities.formatDate = fmt;
    delete props[SETTINGS_KEY];
    delete props[BUILT_KEY];
  }
});
check('build timing: after a sync, each morning once, and on demand (Max, Dec 15)', () => {
  const due = (opts, day, hour, lastDay) => P.printBuildIsDue_(opts, day, hour, lastDay);
  // Forced (Rebuild Printed Schedules Now) and after a sync: always.
  assert.strictEqual(due({ force: true }, '2026-12-15', 14, '2026-12-15'), true);
  assert.strictEqual(due({ afterSync: true }, '2026-12-15', 14, '2026-12-15'), true);
  assert.strictEqual(due({ afterSync: true }, '2026-12-15', 3, '2026-12-15'), true);
  // Ordinary hourly runs: only the first at or after 6 AM on a day with no build.
  assert.strictEqual(due({}, '2026-12-15', 5, '2026-12-14'), false);
  assert.strictEqual(due({}, '2026-12-15', 6, '2026-12-14'), true);
  assert.strictEqual(due({}, '2026-12-15', 9, ''), true);
  assert.strictEqual(due({}, '2026-12-15', 7, '2026-12-15'), false);   // the 5 AM sync built today
  assert.strictEqual(due({}, '2026-12-15', 23, '2026-12-15'), false);
  // The publisher passes the sync flag through, and the sync sets it.
  assert.ok(/printAfterSync: true/.test(src), 'the end of a sync asks for a print build');
  assert.ok(/afterSync: !!opts\.printAfterSync/.test(src), 'the publisher passes it on');
  assert.ok(!/PRINT_SCHEDULES_REBUILD_MS/.test(src), 'the hourly throttle is gone');
  // The menu item and its usage wrapper.
  assert.ok(/menuFn_\('rebuildPrintSchedulesNow'\)/.test(src));
  assert.strictEqual(typeof P.menu_rebuildPrintSchedulesNow, 'function');
  assert.strictEqual(typeof P.rebuildPrintSchedulesNow, 'function');
});
check('settings: only https links are kept', () => {
  props[SETTINGS_KEY] = JSON.stringify({ enabled: true, donateUrl: 'javascript:alert(1)', appealUrl: 'http://x.org' });
  const s = P.readPrintSchedulesSettings_();
  assert.strictEqual(s.donateUrl, '');
  assert.strictEqual(s.appealUrl, '');
  assert.ok(/^https:\/\//.test(s.allLinksUrl));
  delete props[SETTINGS_KEY];
});

// 2. FEDERAL HOLIDAYS --------------------------------------------------------
check('holidays: observed dates', () => {
  const h27 = P.printFederalHolidays_(2027);
  assert.strictEqual(h27['2027-06-18'], 'Juneteenth');          // Sat Jun 19 -> Fri
  assert.strictEqual(h27['2027-07-05'], 'Independence Day');    // Sun Jul 4 -> Mon
  assert.strictEqual(h27['2027-12-24'], 'Christmas');           // Sat Dec 25 -> Fri
  assert.strictEqual(h27['2027-12-31'], "New Year's Day");      // Sat Jan 1 2028 -> Fri
  assert.strictEqual(h27['2027-01-18'], 'Martin Luther King Jr. Day');
  assert.strictEqual(h27['2027-11-25'], 'Thanksgiving');
  assert.strictEqual(h27['2027-10-11'], "Indigenous Peoples' Day");
  assert.strictEqual(Object.keys(P.printFederalHolidays_(2026)).length, 11);
});
check('holidays: close both sites and drop that day\'s programs', () => {
  const ev = [at('Ashbridge', '2027-01-18', '10:00', '11:00', 'Chair Yoga'), at('Zoom', '2027-01-18', '12:00', '13:00', 'Guided Meditation')];
  ['Narberth', 'Ashbridge'].forEach(site => {
    const plan = P.printSitePlan_(ev, site, '2027-01-01', '2027-01-31', 'monthly');
    assert.strictEqual(plan.closed['2027-01-18'].source, 'federal');
    assert.ok(!plan.days['2027-01-18']);
  });
  const ash = P.printSitePlan_(ev, 'Ashbridge', '2027-01-01', '2027-01-31', 'monthly');
  assert.strictEqual(ash.dropped.length, 2);
});

// 3. TITLES ------------------------------------------------------------------
const titleCases = [
  ['Watercolor Class: topic* w/Carol Kardon', 'Watercolor w/ Carol Kardon', 'Watercolor Class w/ Carol Kardon'],
  [' Art in Nature Club - topic:? with Jane Shafterr', 'Art in Nature Club w/ Jane Shafter', 'Art in Nature Club w/ Jane Shafter'],
  ['Guided Meditation (Z) zoom', 'Guided Meditation', 'Guided Meditation'],
  ['Health Zoom with Marisa', 'Health Talk w/ Marisa', 'Health Talk w/ Marisa'],
  ['NEW American History through Film with Bob Bond Film: ?*', 'NEW American History through Film w/ Bob Bond', 'NEW American History through Film w/ Bob Bond'],
  ['Ashbridge Art in Nature Club', 'Art in Nature Club', 'Art in Nature Club']
];
titleCases.forEach(([raw, monthly, weekly]) => check(`title: ${raw.trim()}`, () => {
  assert.strictEqual(P.printStandardTitle_(raw, '', 'monthly'), monthly);
  assert.strictEqual(P.printStandardTitle_(raw, '', 'weekly'), weekly);
}));
check('title: status tags go in brackets at the end', () => {
  assert.ok(/\[Waitlisting\]$/.test(P.printStandardTitle_('Intro to T\'ai Chi [Waitlisting]', '', 'monthly')));
});
check('title: cancelled -> "No X" in red; "*" -> held back, not printed', () => {
  const ev = [
    at('Ashbridge', '2026-12-17', '10:00', '12:00', 'NO Glee Club Rehearsal'),
    at('Ashbridge', '2026-12-17', '13:00', '14:00', 'CANCELLED: The Environment - with Phyllis'),
    at('Ashbridge', '2026-12-17', '14:00', '15:00', '*Maybe Bingo')
  ];
  const plan = P.printSitePlan_(ev, 'Ashbridge', '2026-12-01', '2026-12-31', 'monthly');
  const day = plan.days['2026-12-17'];
  assert.deepStrictEqual(Array.from(day, it => [it.title, it.red]), [['No Glee Club', true], ['No The Environment w/ Phyllis', true]]);
  assert.strictEqual(plan.held.length, 1);
});

// 4. ZOOM TWINS --------------------------------------------------------------
check('zoom: same title and time on a site and Zoom is one (H) line', () => {
  const ev = [
    at('Ashbridge', '2026-12-16', '10:30', '11:30', 'Book Club: "Hamnet"'),
    at('Zoom', '2026-12-16', '10:30', '11:30', 'Book Club: "Hamnet" (Z)'),
    at('Zoom', '2026-12-16', '13:00', '14:00', 'Health Lecture with Marisa')
  ];
  const plan = P.printSitePlan_(ev, 'Ashbridge', '2026-12-01', '2026-12-31', 'monthly');
  const labels = plan.days['2026-12-16'].map(P.printMonthlyLabel_);
  assert.deepStrictEqual(Array.from(labels), ['10:30–11:30 Book Club: “Hamnet” (H)', '1:00–2:00 Health Lecture w/ Marisa (Z)']);
});

// 5. CLOSURE SCOPE -----------------------------------------------------------
check('closure: one site named = that site only; the day shows the closure alone', () => {
  const ev = [
    allDay('Ashbridge', '2026-12-09', '2026-12-10', 'Ashbridge Closed - Parking Lot Inaccessible for Maintenance'),
    at('Zoom', '2026-12-09', '10:30', '11:30', 'Creative Writing (Z)')
  ];
  const ash = P.printSitePlan_(ev, 'Ashbridge', '2026-12-01', '2026-12-31', 'monthly');
  const nar = P.printSitePlan_(ev, 'Narberth', '2026-12-01', '2026-12-31', 'monthly');
  assert.ok(ash.closed['2026-12-09']);
  assert.ok(!nar.closed['2026-12-09']);
  assert.ok(!ash.days['2026-12-09']);
  assert.strictEqual(ash.dropped.length, 1);
  assert.strictEqual(nar.days['2026-12-09'].length, 1);
});
check('closure: a site calendar closure with no site name closes both', () => {
  const ev = [allDay('Narberth', '2026-12-24', '2026-12-26', 'Closed for Winter Holidays')];
  ['Narberth', 'Ashbridge'].forEach(site => {
    const plan = P.printSitePlan_(ev, site, '2026-12-01', '2026-12-31', 'monthly');
    assert.strictEqual(plan.closed['2026-12-24'].text, 'Center Closed For Winter Holidays');
  });
});
check('weekend events go to the "also this month" list', () => {
  const ev = [at('Ashbridge', '2026-12-06', '08:00', '12:00', 'Garden Workday')];
  const plan = P.printSitePlan_(ev, 'Ashbridge', '2026-12-01', '2026-12-31', 'monthly');
  assert.strictEqual(plan.weekend.length, 1);
});

// 6. COMPACT -----------------------------------------------------------------
check('compact: every-week programs move up; a real gap gets "No X"; a typo does not', () => {
  const mondays = ['2027-01-04', '2027-01-11', '2027-01-25'];       // Jan 18 is MLK Day
  const ev = [];
  mondays.forEach(d => ev.push(at('Ashbridge', d, '10:00', '11:00', 'T\'ai Chi 1 [Open to All]')));
  ev.push(at('Ashbridge', '2027-01-04', '13:00', '15:00', 'Art in Nature Club with Jane Shafter'));
  ev.push(at('Ashbridge', '2027-01-11', '13:00', '15:00', 'Art in Nature Club with Jane Shafter'));
  ev.push(at('Ashbridge', '2027-01-25', '13:00', '15:00', 'Art in Nature Club - topic: Birds with Jane Shafter'));
  ev.push(at('Ashbridge', '2027-01-04', '11:00', '12:00', 'Walking Club'));
  ev.push(at('Ashbridge', '2027-01-11', '11:00', '12:00', 'Walking Club'));
  ev.push(at('Ashbridge', '2027-01-25', '11:00', '12:00', 'Walking Club'));
  ev.push(at('Ashbridge', '2027-01-25', '14:00', '15:00', 'Film Discussion'));
  // Drop T'ai Chi on the 25th: that is a real gap.
  const events = ev.filter(e => !(e.day === '2027-01-25' && /T'ai Chi/.test(e.title)));
  events.push(at('Ashbridge', '2027-01-11', '10:00', '11:00', 'T\'ai Chi 1 [Open to All]'));
  const plan = P.printSitePlan_(events, 'Ashbridge', '2027-01-01', '2027-01-31', 'monthly');
  const monthDays = [];
  for (let d = 1; d <= 31; d++) monthDays.push(`2027-01-${String(d).padStart(2, '0')}`);
  const rec = P.printRecurringPrograms_(plan, monthDays);
  const days = P.printCompactDays_(plan, rec);
  const jan25 = Array.from(days['2027-01-25'], it => it.title);
  assert.ok(!jan25.some(t => /Walking Club/.test(t)), 'every-week program removed from the day');
  assert.ok(!jan25.some(t => /^No Art in Nature/.test(t)), 'no "No" for a retitled week');
  assert.ok(jan25.includes('Film Discussion'));
});

// 7. QR ----------------------------------------------------------------------
// sha256 of the module rows ('1' dark, '0' light, '\n' between rows), from
// python's `qrcode` (error correction M, automatic mask and version).
const qrHash = m => crypto.createHash('sha256').update(Array.from(m, r => Array.from(r, x => (x ? '1' : '0')).join('')).join('\n')).digest('hex');
[
  ['https://www.newhorizonsseniorcenter.org/', undefined, 29, '687653ae309a7991f2b7f350cd84257d86b30569580771310bcdab516df3d834'],
  ['https://givebutter.com/c/NewHorizonsSeniorCenter', undefined, 33, '12decb8d4153580c30acbdc4870a0f84e61dc7727fae68f862eb4ac6b43cb8d4'],
  ['https://www.newhorizonsseniorcenter.org/', 2, 29, 'aa35ee34343dbaffccd90dbfb8d16184082d1d2229d2b96875ee3ebb75bdceec']
].forEach(([url, mask, size, hash]) => check(`qr: ${url}${mask === undefined ? '' : ` mask ${mask}`}`, () => {
  const m = P.printQrMatrix_(url, mask);
  assert.strictEqual(m.length, size);
  assert.strictEqual(qrHash(m), hash);
}));

// 8. FIT ---------------------------------------------------------------------
check('fit: shrinks, stops at the floor, and reports overflow', () => {
  const few = P.printFitCell_([{ text: '10:00–11:00 Chair Yoga', red: false }], 187, 96, {});
  assert.strictEqual(few.size, MONTHLY.maxSize);
  assert.ok(few.fits);
  const many = Array.from({ length: 14 }, (_, i) => ({ text: `1:00–2:00 Program number ${i} with a long name`, red: false }));
  const crowded = P.printFitCell_(many, 187, 96, { floor: MONTHLY.floorSize });
  assert.strictEqual(crowded.size, MONTHLY.floorSize);
  assert.ok(crowded.overflow && !crowded.fits);
  crowded.lines.forEach(l => assert.ok(P.printTextWidth_(l.text, crowded.size) <= 187 + 1e-6 || !/\s/.test(l.text)));
});

// 9. THE FILES ---------------------------------------------------------------
check('files: whole build is well-formed, escaped, clipped, and listed in print.json', () => {
  const ev = [
    at('Ashbridge', '2026-12-14', '10:00', '11:00', 'Tea & <Talk> "Q&A"'),
    at('Ashbridge', '2026-12-15', '10:00', '11:00', 'Chair Yoga')
  ];
  for (let i = 0; i < 12; i++) ev.push(at('Ashbridge', '2026-12-16', '10:00', '11:00', `Long program name number ${i} w/ a presenter`));
  const built = P.printBuildScheduleFiles_(ev, '2026-12-13', { allLinksUrl: 'https://www.newhorizonsseniorcenter.org/' });
  const names = Array.from(built.files, f => f.name);
  ['monthly-ashbridge-2026-12.svg', 'monthly-ashbridge-2026-12-compact.svg', 'monthly-narberth-2027-01.svg',
    'weekly-ashbridge-2026-12-14.svg', 'weekly-ashbridge-2026-12-14-letter.svg', 'weekly-ashbridge-2026-12-21.svg',
    'print.json', 'index.html'].forEach(n => assert.ok(names.includes(n), `missing ${n}`));
  built.files.filter(f => /\.svg$/.test(f.name)).forEach(f => {
    assert.ok(/^<\?xml[^>]*\?>\n<svg [^>]*>[\s\S]*<\/svg>\n$/.test(f.content), `${f.name} shape`);
    const text = f.content.replace(/<\?xml[^>]*\?>/, '');
    assert.ok(!/<[^a-zA-Z/!]/.test(text), `${f.name} has an unescaped <`);
    assert.ok(!/&(?!amp;|lt;|gt;|quot;|#\d+;|apos;)/.test(text), `${f.name} has an unescaped &`);
  });
  const month = built.files.find(f => f.name === 'monthly-ashbridge-2026-12.svg').content;
  assert.ok(month.includes('&amp;') && month.includes('&lt;Talk&gt;'));
  assert.ok(/<clipPath id="cell-2026-12-16-/.test(month));
  const manifest = JSON.parse(built.files.find(f => f.name === 'print.json').content);
  assert.ok(manifest.tight.some(t => t.day === '2026-12-16'));
  assert.ok(!/guest|attendee|description|@/i.test(JSON.stringify(manifest)));
});
check('overlay: see-through layer, background page, and safe settings', () => {
  const ev = [at('Ashbridge', '2026-12-14', '10:00', '11:00', 'Chair Yoga'), at('Ashbridge', '2026-12-15', '10:00', '11:00', 'No Book Club')];
  const plain = P.printBuildScheduleFiles_(ev, '2026-12-13', {});
  const names = Array.from(plain.files, f => f.name);
  ['monthly-ashbridge-2026-12-overlay.svg', 'monthly-ashbridge-2026-12-compact-overlay.svg',
    'weekly-ashbridge-2026-12-14-overlay.svg', 'weekly-ashbridge-2026-12-14-letter-overlay.svg']
    .forEach(n => assert.ok(names.includes(n), `missing ${n}`));
  const get = (b, n) => b.files.find(f => f.name === n).content;
  const overlay = get(plain, 'monthly-ashbridge-2026-12-overlay.svg');
  // The layer alone: no page fill, no image, translucent squares and text.
  assert.ok(!/<rect width="1056" height="816"/.test(overlay) && !/<image/.test(overlay));
  assert.ok(/fill="#ffffff" fill-opacity="0.55"/.test(overlay), 'panel tint');
  assert.ok(!/fill-opacity:/.test(overlay), 'text is solid by default');
  assert.ok(/<style>text\{fill-opacity:0.8\}<\/style>/.test(get(P.printBuildScheduleFiles_(ev, '2026-12-13', { overlay: { textOpacity: 0.8 } }), 'monthly-ashbridge-2026-12-overlay.svg')), 'text opacity setting');
  // The header labels are Canva's: no cards, Archivo Black, site colors, the current phone.
  assert.ok(!/rx="12"/.test(overlay), 'no header cards');
  ['NEW HORIZONS', 'ASHBRIDGE', 'DEC 2026', 'CALENDAR', 'ASHBRIDGE HOUSE', 'BRYN MAWR', '(610) 664-2544', 'www.newhorizonsseniorcenter.org']
    .forEach(t => assert.ok(overlay.includes(`>${t}</text>`), t));
  assert.ok(/font-size="[\d.]+" font-family="'Archivo Black'[^"]*" text-anchor="middle" letter-spacing="-[\d.]+" fill="#304902">CALENDAR</.test(overlay), 'Ashbridge green label in Canva\'s face');
  assert.ok(!/font-weight="bold"[^>]*>DEC 2026</.test(overlay), 'no synthetic bold on the header face');
  assert.ok(get(plain, 'monthly-narberth-2027-01-overlay.svg').includes('fill="#6b2e0e">100 CONWAY AVE</text>'), 'Narberth brown address');
  assert.ok(/stroke="#1c4a44" stroke-opacity="0.7"/.test(overlay), 'grid');
  // No background set: the page is the layer on white.
  assert.ok(/<rect width="1056" height="816" fill="#ffffff"\/>/.test(get(plain, 'monthly-ashbridge-2026-12.svg')));
  const withBg = P.printBuildScheduleFiles_(ev, '2026-12-13', {
    backgrounds: { monthly: 'month-{site}-{layout}.png', weekly: 'https://example.org/a.png?x=1&y=2', letter: '' }
  });
  assert.ok(get(withBg, 'monthly-ashbridge-2026-12-compact.svg').includes('href="backgrounds/month-ashbridge-compact.png"'));
  assert.ok(get(withBg, 'weekly-ashbridge-2026-12-14.svg').includes('href="https://example.org/a.png?x=1&amp;y=2"'));
  assert.ok(!/<image/.test(get(withBg, 'weekly-ashbridge-2026-12-14-letter.svg')));
  assert.ok(!/<image/.test(get(withBg, 'weekly-ashbridge-2026-12-14-overlay.svg')));
  // The monthly pages default to the Canva-made backgrounds, on white in case a file is missing.
  assert.strictEqual(K('PRINT_SCHEDULES_DEFAULTS').backgrounds.monthly, 'monthly-{site}.png');
  const byDefault = P.printBuildScheduleFiles_(ev, '2026-12-13', { backgrounds: K('PRINT_SCHEDULES_DEFAULTS').backgrounds });
  const narb = get(byDefault, 'monthly-narberth-2027-01.svg');
  assert.ok(/<rect width="1056" height="816" fill="#ffffff"\/><image [^>]*href="backgrounds\/monthly-narberth.png"/.test(narb), 'white then image');
  assert.ok(get(byDefault, 'monthly-ashbridge-2026-12-compact.svg').includes('href="backgrounds/monthly-ashbridge.png"'));
  assert.ok(!/<image/.test(get(byDefault, 'weekly-ashbridge-2026-12-14.svg')), 'weekly stays on white');
  // Overrides are taken only when they read as colors; highlights can be turned off.
  const look = P.printLook_({ overlay: { ink: 'red;}', grid: '#000 0.4', textOpacity: 3, highlights: { closed: 'none', everyWeek: '"><x' } } });
  assert.strictEqual(look.ink, '#111111');
  assert.strictEqual(look.grid, '#000 0.4');
  assert.strictEqual(look.textOpacity, 1);
  assert.strictEqual(look.highlights.closed, 'none');
  assert.strictEqual(look.highlights.everyWeek, '#f2c94c 0.32');
  assert.strictEqual(P.printRect_(0, 0, 5, 5, 'none'), '');
  ['bg.png', 'a-{site}.jpg', 'https://x.org/b.svg'].forEach(v => assert.ok(P.printBackgroundOk_(v), v));
  ['../bg.png', 'bg.gif', 'javascript:x.png', 'http://x.org/b.png', 'a b.png'].forEach(v => assert.ok(!P.printBackgroundOk_(v), v));
  // The gallery offers each overlay, and a save-to-phone button per picture.
  const html = get(plain, 'index.html');
  assert.ok(html.includes('monthly-ashbridge-2026-12-overlay.svg') && html.includes('More formats, for designers'));
  assert.ok(html.includes('download="NHSC Ashbridge Week of December 14 – 18 2026.png"'));
});
check('phone slides: one set per week, large plain text, a cover, and a split past 20 (Max, Dec 15)', () => {
  const ev = [
    at('Ashbridge', '2026-12-14', '10:00', '11:00', 'T’ai Chi 1 [Open to All]'),
    at('Ashbridge', '2026-12-14', '13:00', '14:00', 'Bingocise (Week 3/10)'),
    at('Ashbridge', '2026-12-14', '18:00', '20:00', 'Winter Solstice Cookie Exchange'),
    at('Zoom', '2026-12-15', '12:00', '13:00', 'Health Zoom w/ Marisa'),
    at('Ashbridge', '2026-12-15', '10:30', '11:30', '[OFFSITE @ PALM] Chair Yoga w/ Roe', 'PALM, Ardmore, PA'),
    at('Ashbridge', '2026-12-15', '10:00', '12:00', 'No Glee Club'),
    at('Ashbridge', '2026-12-17', '10:00', '12:00', 'No Glee Club'),
    at('Ashbridge', '2026-12-20', '08:00', '12:00', 'Garden Workday'),
    at('Ashbridge', '2026-12-10', '10:00', '11:00', 'Last week, not on these slides'),
    allDay('Ashbridge', '2026-12-16', '2026-12-17', 'Ashbridge Closed - Parking Lot Inaccessible for Maintenance'),
    allDay('Ashbridge', '2026-12-21', '2026-12-25', 'Closed for Winter Holidays')
  ];
  const built = P.printBuildScheduleFiles_(ev, '2026-12-13', {});
  const names = Array.from(built.files.filter(f => f.kind === 'phone'), f => f.name);
  assert.ok(!names.some(n => /^phone-ashbridge-2026-12-\d\d\.svg$/.test(n)), 'no month sets');
  const ash = names.filter(n => /^phone-ashbridge-2026-12-14-\d\d\.svg$/.test(n));
  assert.ok(ash[0] === 'phone-ashbridge-2026-12-14-01.svg' && ash.length >= 3, ash.join());
  assert.ok(names.includes('phone-ashbridge-2026-12-21-01.svg'), 'next week too');
  const get = n => built.files.find(f => f.name === n).content;
  const all = ash.map(get).join('');
  const cover = get(ash[0]);
  // Every slide: phone, website, page number, and nothing smaller than 28px but those notes.
  ash.forEach((n, i) => {
    const svg = get(n);
    assert.ok(svg.includes('>Questions? Call (610) 664-2544</text>') && svg.includes('>Full calendar: newhorizonsseniorcenter.org</text>'), n);
    assert.ok(svg.includes(`>${i + 1} of ${ash.length}</text>`), `${n} page number`);
    assert.ok(/<svg [^>]*width="1080" height="1350"/.test(svg), `${n} size`);
    const small = (svg.match(/font-size="([\d.]+)"/g) || []).map(x => Number(x.slice(11, -1))).filter(x => x < 34);
    assert.ok(small.every(x => x === 28 || x === 22 || x === 30), `${n} has small text ${small}`);
  });
  // The cover: the week's closures with plain reasons, weekend and evening events, grouped cancellations.
  assert.ok(cover.includes('>WEEK OF DEC 14</text>') && cover.includes('>What to know this week</text>'));
  const words = cover.replace(/<\/text>/g, ' ').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ');
  assert.ok(words.includes('Wednesday, December 16 (Parking Lot Inaccessible for Maintenance)'), 'closure reason');
  assert.ok(cover.includes('>Sunday, Dec 20, 8:00 AM – 12:00 PM</text>') && cover.includes('>Garden Workday</text>'), 'weekend event');
  assert.ok(cover.includes('>Monday, Dec 14, 6:00 PM – 8:00 PM</text>'), 'evening event');
  assert.ok(words.includes('Glee Club: Tuesday, Dec 15 and Thursday, Dec 17'), 'cancellations grouped');
  assert.ok(!all.includes('Last week'), 'only this week');
  // Plain words on the day slides.
  assert.ok(all.includes('>T’ai Chi 1 (open to all)</text>') && !/Week 3\/10|\[/.test(all), 'tags in words');
  assert.ok(all.includes('>At PALM: Chair Yoga with Roe</text>'), 'off-site place');
  assert.ok(all.includes('>Health Talk with Marisa</text>') && all.includes('>On Zoom</text>'), 'Zoom spelled out');
  assert.ok(all.includes('>6:00 – 8:00 PM</text>'), 'evening time says PM');
  assert.ok(all.includes('>Glee Club is cancelled</text>'), 'cancelled in words');
  const next = names.filter(n => /^phone-ashbridge-2026-12-21-/.test(n)).map(get).join('');
  assert.ok(/Monday to Thursday, Dec 21–24<\/text>/.test(next), 'closed days in a row share a block');
  // Program text is 34px.
  assert.ok(/font-size="34"[^>]*>Bingocize<\/text>/.test(all), '34px program text');
  // Zips for the set, dated and fixed, named for the phone's photos.
  const zips = built.manifest.zips;
  const dated = zips.find(z => z.name === 'phone-ashbridge-2026-12-14.zip');
  const fixed = zips.find(z => z.name === 'phone-ashbridge-this-week.zip');
  assert.ok(dated && fixed && JSON.stringify(dated.files) === JSON.stringify(fixed.files));
  assert.strictEqual(JSON.stringify(dated.files[0]), JSON.stringify(['phone-ashbridge-2026-12-14-01.png', 'NHSC Ashbridge week of Dec 14 - 01.png']));
  assert.ok(zips.some(z => z.name === 'phone-ashbridge-next-week.zip'));
  // The gallery: this week first, one Save all button, each slide savable.
  const html = built.files.find(f => f.name === 'index.html').content;
  assert.ok(html.indexOf('id="week1"') < html.indexOf('id="months"'), 'weeks first');
  assert.ok(html.includes(`>Save all ${ash.length} slides</button>`) && html.includes('data-zip="phone-ashbridge-2026-12-14.zip"'));
  assert.ok(html.includes('download="NHSC Ashbridge week of Dec 14 - 01.png"'));
  assert.ok(/src="phone-ashbridge-2026-12-14-01\.png" data-svg="phone-ashbridge-2026-12-14-01\.svg"/.test(html), 'shows the picture, SVG as stand-in');
  const busy = [];
  for (let d = 14; d <= 18; d++) {
    for (let i = 0; i < 25; i++) busy.push(at('Ashbridge', `2026-12-${d}`, '10:00', '11:00', `Program ${i} with a fairly long presenter name here`));
  }
  const big = P.printBuildScheduleFiles_(busy, '2026-12-13', {});
  assert.ok(big.manifest.tight.some(t => t.layout === 'phone' && /more than one post/.test(t.why)));
  assert.ok(/a post holds 20/.test(big.files.find(f => f.name === 'index.html').content));
});
check('links that never change, and day striping on the weekly flyer (Max, Dec 15)', () => {
  const ev = [at('Ashbridge', '2026-12-14', '10:00', '11:00', 'Bingocise'), at('Ashbridge', '2026-12-22', '10:00', '11:00', 'Book Club')];
  const built = P.printBuildScheduleFiles_(ev, '2026-12-13', {});
  const file = n => built.files.find(f => f.name === n);
  assert.strictEqual(file('weekly-ashbridge-this-week.svg').content, file('weekly-ashbridge-2026-12-14.svg').content);
  assert.strictEqual(file('weekly-ashbridge-next-week-letter.svg').content, file('weekly-ashbridge-2026-12-21-letter.svg').content);
  const l = built.manifest.links.Ashbridge;
  assert.strictEqual(l.thisWeek.label, 'Week of December 14 – 18, 2026');
  assert.strictEqual(l.thisWeek.phoneZip, 'phone-ashbridge-this-week.zip');
  assert.ok(built.manifest.links.Narberth.thisWeek.phoneZip && !built.manifest.links.Narberth.thisWeek.flyer, 'Narberth: slides, no flyer');
  const html = file('index.html').content;
  ['weekly-ashbridge-this-week.png', 'weekly-ashbridge-this-week.pdf', 'phone-ashbridge-this-week.zip',
    'monthly-ashbridge-this-month.pdf', 'monthly-narberth-next-month.png'].forEach(h => assert.ok(html.includes(`data-href="${h}"`), h));
  // Every other day on the weekly flyer has a visible band.
  const flyer = file('weekly-ashbridge-2026-12-14.svg').content;
  assert.ok((flyer.match(/fill="#f1e6dc" rx="8"/g) || []).length === 2, 'Tuesday and Thursday striped');
});
check('weekly flyer follows Max\'s Canva flyers (Dec 14 and Dec 21)', () => {
  const ev = [at('Ashbridge', '2026-12-21', '10:00', '11:00', 'Walking Club'), at('Ashbridge', '2026-12-22', '9:30', '12:00', 'Low-Cost Wills')];
  const built = P.printBuildScheduleFiles_(ev, '2026-12-13', {});
  const flyer = built.files.find(f => f.name === 'weekly-ashbridge-2026-12-21.svg').content;
  // Cream page, times in Lato right-aligned at x 390, the template's header sizes.
  assert.ok(flyer.includes('fill="#f7f2e8"'), 'cream page');
  assert.ok(/<text x="390"[^>]*font-family="Lato,[^>]*text-anchor="end"[^>]*>10:00–11:00</.test(flyer), 'time in Lato, right-aligned');
  assert.ok(/font-size="58"[^>]*>Ashbridge House</.test(flyer), 'site name at 58');
  // A closed day is one red line: no dot and no pink tint, the bands keep alternating.
  const closed = flyer.slice(flyer.indexOf('>FRI<'), flyer.lastIndexOf('<circle', flyer.indexOf('cy="1196"'))); // up to the legend
  assert.ok(/>Center Closed For [^<]+</.test(closed), 'closure shown');
  assert.ok(!/<circle/.test(closed), 'no dot on a closed day');
  // A light week stays together: no day grows past its cap.
  assert.ok((flyer.match(/fill="#f1e6dc" rx="8"/g) || []).length === 2, 'Tuesday and Thursday banded, closed or not');
});
check('website links, Canva footer and shared fonts (Max, Dec 15)', () => {
  const ev = [at('Ashbridge', '2026-12-14', '10:00', '11:00', 'Bingocise'), at('Narberth', '2027-01-05', '10:00', '11:00', 'Book Club')];
  const built = P.printBuildScheduleFiles_(ev, '2026-12-13', { allLinksUrl: 'https://www.newhorizonsseniorcenter.org/' });
  const file = n => built.files.find(f => f.name === n);
  // Fixed names carry the same page as the dated file, and print.json says which month.
  assert.strictEqual(file('monthly-ashbridge-this-month.svg').content, file('monthly-ashbridge-2026-12.svg').content);
  assert.strictEqual(file('monthly-narberth-next-month.svg').content, file('monthly-narberth-2027-01.svg').content);
  assert.strictEqual(built.manifest.links.Ashbridge.thisMonth.label, 'December 2026');
  const html = file('index.html').content;
  assert.ok(html.includes('For the website') && html.includes('data-png="monthly-ashbridge-this-month.png"'));
  // The footer: labelled Website and Donate codes, the sign-up notes on the right.
  const month = file('monthly-ashbridge-2026-12.svg').content;
  assert.ok(/Archivo Black[^>]*>WEBSITE<\/text>/.test(month) && />DONATE<\/text>/.test(month));
  assert.ok(/text-anchor="end"[^>]*>PLEASE SIGN UP FOR ALL PROGRAMS AND LUNCH IN ADVANCE<\/text>/.test(month));
  // Weekday row as on the Canva calendars (Max, Dec 21): "Monday" in the bold
  // body font, black, about 31px, filled like the day squares, no gap above the grid.
  assert.ok(/font-size="3\d(\.\d+)?" font-weight="bold" text-anchor="middle" fill="#111111"[^>]*>Monday<\/text>/.test(month), 'weekday name');
  assert.ok(!/>MONDAY<\/text>/.test(month), 'no capitals');
  assert.ok(!month.includes('fill="#1c4a44" fill-opacity="0.82"'), 'no green bar');
  assert.strictEqual(MONTHLY.barTop + MONTHLY.barH, MONTHLY.gridTop, 'no gap');
  // The phone header: the day at 96px in Archivo Black, the site line spaced between rules.
  const slide = built.files.find(f => /^phone-ashbridge-2026-12-14-02\.svg$/.test(f.name)).content;
  assert.ok(/font-size="96" font-family="'Archivo Black'/.test(slide) || /font-size="9\d(\.\d+)?" font-family="'Archivo Black'/.test(slide));
  assert.ok(/font-size="44"[^>]*letter-spacing="2\.64"[^>]*>NEW HORIZONS · ASHBRIDGE<\/text>/.test(slide), 'site name in the footer, larger');
  // Max, Dec 15 (2): a bigger date line, no rules outside the arch, no footer panel, "Closures".
  assert.ok(/font-size="64"[^>]*>December /.test(slide), '64px date');
  assert.ok(!/<line x1="150"/.test(slide), 'no rules');
  assert.ok(!/<rect x="30" y="745"/.test(month), 'footer on the page background');
  const closedEv = ev.concat([allDay('Ashbridge', '2026-12-16', '2026-12-17', 'Closed - Parking Lot Work')]);
  const cover = P.printBuildScheduleFiles_(closedEv, '2026-12-13', {}).files.find(f => f.name === 'phone-ashbridge-2026-12-14-01.svg').content;
  assert.ok(cover.includes('>Closures</text>') && !cover.includes('Center closed'));
});
check('single calendar mode: both sites on one calendar, labelled (Max, Dec 15)', () => {
  const ev = [
    at('Ashbridge', '2026-12-14', '10:00', '11:00', 'Bingocise'),
    at('Narberth', '2026-12-15', '13:00', '14:00', 'Book Club'),
    at('Narberth', '2026-12-16', '10:30', '11:30', 'Creative Writing'),
    at('Zoom', '2026-12-16', '10:30', '11:30', 'Creative Writing'),
    at('Zoom', '2026-12-17', '12:00', '13:00', 'Guided Meditation'),
    allDay('Narberth', '2026-12-18', '2026-12-19', 'Narberth Closed - Floor Repair')
  ];
  const built = P.printBuildScheduleFiles_(ev, '2026-12-13', { singleCalendar: 'Ashbridge' });
  const names = built.files.map(f => f.name);
  const file = n => built.files.find(f => f.name === n);
  assert.ok(!names.some(n => /^monthly-narberth-2026|^phone-narberth|^weekly-narberth/.test(n)), 'no separate Narberth files');
  assert.strictEqual(built.manifest.single, 'Ashbridge');
  const month = file('monthly-ashbridge-2026-12.svg').content;
  const words = month.replace(/<\/text>/g, ' ').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ');
  assert.ok(words.includes('Book Club [At Narberth]'), 'labelled');
  assert.ok(words.includes('Bingocize') && !words.includes('Bingocize [At'), 'host lines unlabelled');
  // A hybrid Narberth program is one line, not a Zoom line plus a Narberth line.
  assert.strictEqual((words.match(/Creative Writing/g) || []).length, 1, 'hybrid once');
  assert.ok(/Creative Writing \(H\) \[At Narberth\]/.test(words), 'hybrid labelled');
  assert.ok(words.includes('Guided Meditation (Z)') && !words.includes('Guided Meditation (Z) [At'), 'Zoom unlabelled');
  assert.ok(/Narberth Closed/.test(words), 'other site closure as a red line');
  // The website's Narberth link shows the shared calendar.
  assert.strictEqual(file('monthly-narberth-this-month.svg').content, file('monthly-ashbridge-this-month.svg').content);
  // Phone slides and the weekly flyer label it too.
  const phone = built.files.filter(f => /^phone-ashbridge-2026-12/.test(f.name)).map(f => f.content).join('');
  assert.ok(phone.includes('>At Narberth</text>') && phone.includes('>At Narberth, in person + Zoom</text>'));
  assert.ok(phone.includes('Friday, December 18: Narberth only (Floor Repair)'));
  assert.ok(file('weekly-ashbridge-2026-12-14.svg').content.replace(/<[^>]+>/g, '').includes('Book Club [At Narberth]'));
  // Off by default; a bad name never saves.
  assert.strictEqual(P.readPrintSchedulesSettings_().singleCalendar, '');
  assert.strictEqual(P.savePrintSchedulesSettings_({ singleCalendar: 'Elsewhere' }).ok, false);
  assert.strictEqual(P.savePrintSchedulesSettings_({ singleCalendar: 'Ashbridge' }).ok, true);
  assert.strictEqual(P.readPrintSchedulesSettings_().singleCalendar, 'Ashbridge');
  P.savePrintSchedulesSettings_({ singleCalendar: '' });
});
check('flyer weeks: this week on a weekday, next week on a weekend', () => {
  assert.deepStrictEqual(Array.from(P.printFlyerWeeks_('2026-12-16')), ['2026-12-14', '2026-12-21']);
  assert.deepStrictEqual(Array.from(P.printFlyerWeeks_('2026-12-13')), ['2026-12-14', '2026-12-21']);
});

check('legibility review: tags, Zoom in words, time order, contrast, QR labels, text version (Max, Dec 16)', () => {
  // One tag style, at the end; status before the week count; Invite Only; Bingocize.
  assert.strictEqual(P.printStandardTitle_('Bingocise (Week 3/10)', '', 'weekly'), 'Bingocize [Week 3 of 10]');
  assert.strictEqual(P.printStandardTitle_("Friday T'ai Chi [No Registration]", '', 'weekly'), 'T’ai Chi 2 [Invite Only]');
  assert.strictEqual(P.printStandardTitle_("T'ai Chi with Commitment [Waitlisting] [Week 14 of 15]", '', 'weekly'),
    'Intro to T’ai Chi [Waitlisting] [Week 14 of 15]');
  assert.strictEqual(P.printStandardTitle_('[OFFSITE @ PALM] Chair Yoga w/ Roe', 'PALM, Ardmore, PA', 'weekly'), 'Chair Yoga w/ Roe [Offsite @ PALM]');
  // The site is named once.
  assert.strictEqual(P.printItemDisplay_({ title: 'Holiday Luncheon in Narberth', at: 'Narberth', red: false, zoom: false, hybrid: false }),
    'Holiday Luncheon [At Narberth]');
  const ev = [
    at('Ashbridge', '2026-12-17', '11:00', '12:00', 'Knit & Chat'),
    at('Ashbridge', '2026-12-17', '10:00', '12:00', '*No Glee Club Rehearsal'),
    at('Ashbridge', '2026-12-17', '13:00', '14:00', 'Mat Yoga'),
    at('Zoom', '2026-12-16', '10:30', '11:30', 'Creative Writing')
  ];
  const plan = P.printSitePlan_(ev, 'Ashbridge', '2026-12-14', '2026-12-18', 'weekly');
  assert.deepStrictEqual(Array.from(plan.days['2026-12-17'], i => i.title), ['No Glee Club', 'Knit & Chat', 'Mat Yoga'], 'notices in time order');
  const built = P.printBuildScheduleFiles_(ev, '2026-12-13', { allLinksUrl: 'https://example.org/links', appealUrl: 'https://example.org/give' });
  const file = n => built.files.find(f => f.name === n).content;
  const flyer = file('weekly-ashbridge-2026-12-14.svg');
  assert.ok(flyer.replace(/<[^>]+>/g, '').includes('Creative Writing w/ Kath Hubbard [Zoom]'), 'Zoom in words');
  assert.ok(/<tspan font-weight="normal" fill="#4f5c5a">\[Zoom\]<\/tspan>/.test(flyer), 'tags lighter than titles');
  assert.ok(!/<circle/.test(flyer), 'no dots');
  assert.ok(/<text [^>]*font-size="24"(?![^>]*italic)[^>]*>A daytime community center<\/text>/.test(flyer) && !/letter-spacing="3.15"/.test(flyer), 'plain tagline');
  assert.ok(flyer.includes('#2f7a1f') && flyer.includes('#6b5220'), 'AA colors');
  assert.ok(flyer.includes('>Annual Appeal</text>') && flyer.includes('>All Our Links</text>'), 'every code labelled');
  // Monthly: the cancelled line sits at its time.
  const month = file('monthly-ashbridge-2026-12.svg').replace(/<\/text>/g, '\n').replace(/<[^>]+>/g, '');
  assert.ok(month.indexOf('10:00–12:00 No Glee') >= 0 && month.indexOf('10:00–12:00 No Glee') < month.indexOf('11:00–12:00 Knit'), 'monthly time order');
  // Text version, linked from the gallery with alt text that says what each picture is.
  const text = file('schedule-text.html');
  assert.ok(text.includes('id="ashbridge-this-week"') && text.includes('10:00 AM to 12:00 PM: Cancelled, Glee Club'));
  assert.ok(text.includes('Creative Writing w/ Kath Hubbard (on Zoom)'));
  const page = file('index.html');
  assert.ok(page.includes('href="schedule-text.html#ashbridge-this-week"') && page.includes('weekly schedule flyer, Week of December 14'));
  assert.ok(page.includes('data-text="schedule-text.html#ashbridge-this-month"'));
});

check('wording sheet: titles, tags, labels and hides change every design the same way (Max, Dec 16)', () => {
  // The calendars now say [Enrollment Closed] for Friday T'ai Chi; print that.
  assert.strictEqual(P.printStandardTitle_("Friday T'ai Chi [Enrollment Closed]", '', 'weekly'), 'T’ai Chi 2 [Enrollment Closed]');
  const ev = [
    at('Ashbridge', '2026-12-15', '13:00', '14:00', 'Bingocise (Week 3/10)'),
    at('Ashbridge', '2026-12-18', '10:30', '11:30', "Friday T'ai Chi [No Registration]"),
    at('Ashbridge', '2026-12-16', '11:00', '12:00', 'Knit & Chat'),
    at('Ashbridge', '2026-12-23', '11:00', '12:00', 'Knit & Chat'),
    at('Zoom', '2026-12-17', '10:30', '11:30', 'Creative Writing'),
    at('Narberth', '2026-12-17', '13:00', '14:00', 'Bingocise')
  ];
  const wording = [
    { type: 'Title', find: 'Bingocize', show: 'Bingocize Fitness', site: 'Ashbridge' },
    { type: 'Title', find: 'Creative Writing', show: 'Creative Writing [Bring a Pen]', date: '2026-12-17' },
    { type: 'tag', find: '[Invite Only]', show: 'Enrollment Closed' },
    { type: 'Tag', find: 'Zoom', show: '[Online]' },
    { type: 'Tag', find: '(Z)', show: 'Online' },
    { type: 'Label', find: 'A daytime community center', show: 'A community center' },
    { type: 'Label', find: 'phone camera', show: '' },
    { type: 'Hide', find: 'knit', date: '2026-12-14 to 2026-12-18' },
    { type: 'Title', find: 'Line Dancing', show: 'x' },
    { type: 'Tilte', find: 'oops' },
    { type: '', find: 'An example row, switched off' }
  ];
  const settings = { sites: ['Ashbridge', 'Narberth'], weeklySites: ['Ashbridge'], allLinksUrl: 'https://example.org/links', wording };
  const built = P.printBuildScheduleFiles_(ev, '2026-12-13', settings);
  const file = n => built.files.find(f => f.name === n).content;
  const words = n => file(n).replace(/<\/text>/g, '\n').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&');
  const flyer = words('weekly-ashbridge-2026-12-14.svg');
  assert.ok(flyer.includes('Bingocize Fitness [Week 3 of 10]'), 'a Title row changes just the words');
  assert.ok(flyer.includes('T’ai Chi 2 [Enrollment Closed]') && !flyer.includes('Invite Only'), 'a Tag row renames the tag');
  const flat = flyer.replace(/\n/g, ' ');
  assert.ok(flat.includes('Creative Writing w/ Kath Hubbard [Online] [Bring a Pen]'), 'Zoom tag renamed, and brackets in Show instead add a tag');
  assert.ok(flyer.includes('A community center') && !flyer.includes('A daytime'), 'a Label row replaces a line');
  assert.ok(!flyer.includes('phone camera'), 'a blank Label hides the line');
  assert.ok(!flyer.includes('Knit'), 'a Hide row leaves the program off that week');
  assert.ok(words('weekly-ashbridge-2026-12-21.svg').includes('Knit & Chat'), 'but only on its dates');
  // The same change on the monthly, the phone slides and the text version.
  const month = words('monthly-ashbridge-2026-12.svg').replace(/\n/g, ' ');
  assert.ok(month.includes('Bingocize Fitness') && month.includes('Writing (Online)') && !month.includes('Writing (Z)'), 'monthly agrees');
  const phones = built.files.filter(f => /^phone-ashbridge-2026-12-14-/.test(f.name)).map(f => f.content).join('');
  assert.ok(phones.includes('Bingocize Fitness') && phones.includes('enrollment closed'), 'phone slides agree');
  const text = file('schedule-text.html');
  assert.ok(text.includes('Bingocize Fitness (Week 3 of 10)') && text.includes('(Enrollment Closed)'), 'text version agrees');
  // The site column: Narberth keeps the calendar's name.
  const narb = words('monthly-narberth-2026-12.svg');
  assert.ok(narb.includes('Bingocize') && !narb.includes('Fitness'));
  // Rows that change nothing, or can't be read, are listed; switched-off rows are not.
  const notes = built.manifest.checks.filter(c => /^Wording sheet/.test(c.title));
  assert.deepStrictEqual(Array.from(notes, c => c.why).sort(), ['Type should be Title, Tag, Label, Hide, Short or Fit', 'wording row matched nothing']);
  assert.ok(!notes.some(c => /example/.test(c.title)));
  // No sheet, no change; the rows hold for one build only.
  const plain = P.printBuildScheduleFiles_(ev, '2026-12-13', { sites: ['Ashbridge'], weeklySites: ['Ashbridge'] });
  assert.ok(plain.files.find(f => f.name === 'weekly-ashbridge-2026-12-14.svg').content.includes('A daytime community center'));
  // The menu item and its usage wrapper; the publish build reads the sheet.
  assert.ok(/menuFn_\('setUpPrintWordingSheet'\)/.test(src));
  assert.strictEqual(typeof P.menu_setUpPrintWordingSheet, 'function');
  assert.ok(/const wording = readPrintWording_\(\)/.test(src) && /wording, calendarNotes, renderAll/.test(src));
});


// 10. A CROWDED BOX (Max, Dec 16: "cancelation messages should drop first. also
//     we should be willing to drop last names, switch to acronyms, etc ... the
//     user should be able to manipulate this").
const crowdDay = '2027-01-28';
const crowd = () => [
  at('Ashbridge', crowdDay, '10:00', '12:00', 'Knit & Chat'),
  at('Ashbridge', crowdDay, '10:00', '12:00', 'Sen. Cappelletti Satellite Hours'),
  at('Ashbridge', crowdDay, '10:00', '12:00', 'No Glee Club'),
  at('Ashbridge', crowdDay, '10:30', '12:00', 'Computer Tech Support w/ Kathy Williams'),
  at('Ashbridge', crowdDay, '10:30', '11:30', 'Mat Yoga'),
  at('Ashbridge', crowdDay, '10:30', '12:00', 'World Affairs w/ Dick Bernstein'),
  at('Ashbridge', crowdDay, '12:00', '2:00', 'Mah Jongg Instruction for Beginners'),
  at('Ashbridge', crowdDay, '13:00', '15:00', 'American History through Film w/ Bob Bond – The New World'),
  at('Ashbridge', crowdDay, '13:00', '14:00', 'Zumba Gold w/ Rosanna')
];
const dayItems = (events, wording) => {
  vm.runInContext(`PRINT_WORDING = ${wording ? 'printCompileWording_(' + JSON.stringify(wording) + ')' : 'null'}`, sandbox);
  return P.printSitePlan_(events, 'Ashbridge', '2027-01-25', '2027-01-29', 'monthly').days[crowdDay];
};
const fitDay = (items, h, wording) => {
  if (wording) vm.runInContext(`PRINT_WORDING = printCompileWording_(${JSON.stringify(wording)})`, sandbox);
  try { return P.printFitDayItems_(items, MONTHLY.colW - 12, h, { reserveFirst: MONTHLY.numberW, site: 'Ashbridge', day: crowdDay }); }
  finally { vm.runInContext('PRINT_WORDING = null', sandbox); }
};
const said = fit => fit.lines.map(l => l.text).join(' ');
check('crowded box: roomy boxes are left as they are', () => {
  const fit = fitDay(dayItems(crowd()).slice(0, 3), 100);
  assert.deepStrictEqual(Array.from(fit.changes), []);
  assert.ok(said(fit).includes('No Glee Club'));
});
check('crowded box: the cancellation goes first, and alone when that is enough', () => {
  const items = dayItems(crowd());
  // A box just one line short at the normal size.
  const lines = P.printCellLines_(items.map(it => ({ text: P.printMonthlyLabel_(it), red: it.red })), MONTHLY.colW - 12, MONTHLY.minSize, MONTHLY.numberW).length;
  const fit = fitDay(items, (lines - 1) * MONTHLY.minSize * MONTHLY.lineH + 0.1);
  assert.deepStrictEqual(Array.from(fit.changes), ['left off No Glee Club']);
  assert.ok(!said(fit).includes('Glee') && said(fit).includes('Kathy Williams'));
  assert.ok(fit.fits && fit.size >= MONTHLY.minSize);
});
check('crowded box: then short names, last names, subtitles, smaller text, end times, and "+N more"', () => {
  // Each step only where it saves a line, in the usual order.
  const stepOf = c => /^left off No /.test(c) ? 0 : /^shortened/.test(c) ? 1 : /last name/.test(c) ? 2
    : /subtitle/.test(c) ? 3 : /^smaller text/.test(c) ? 4 : /end time/.test(c) ? 5 : /^\+\d more/.test(c) ? 6 : -1;
  [130, 110, 90, 60].forEach(h => {
    const fit = fitDay(dayItems(crowd()), h);
    const steps = fit.changes.map(stepOf);
    assert.ok(steps.length && steps[0] === 0 && steps.every((n, i) => n >= 0 && (!i || n > steps[i - 1])), `${h}: ${fit.changes.join(' | ')}`);
    assert.ok(fit.fits && !fit.overflow, `${h} fits`);
  });
  const tiny = fitDay(dayItems(crowd()), 60);
  assert.ok(/\+\d more$/.test(said(tiny)) && tiny.size < MONTHLY.minSize, said(tiny));
  // The words each step changes.
  assert.strictEqual(P.printShortName_('Mah Jongg Instruction for Beginners', 'Ashbridge', crowdDay), 'Mah Jongg Instr. for Beg.');
  assert.strictEqual(P.printFirstNamesOnly_('World Affairs w/ Dick Bernstein'), 'World Affairs w/ Dick');
  assert.strictEqual(P.printNoSubtitle_('History through Film w/ Bob – The New World [Open to All]'), 'History through Film w/ Bob [Open to All]');
  assert.strictEqual(P.printNoPresenter_('World Affairs w/ Dick Bernstein [Open to All]'), 'World Affairs [Open to All]');
});
check('crowded box: Short rows and a Fit order on the wording sheet change it, one box at a time', () => {
  const items = dayItems(crowd());
  const lines = P.printCellLines_(items.map(it => ({ text: P.printMonthlyLabel_(it), red: it.red })), MONTHLY.colW - 12, MONTHLY.minSize, MONTHLY.numberW).length;
  const h = (lines - 2) * MONTHLY.minSize * MONTHLY.lineH + 0.1;
  const fit = fitDay(items, h, [
    { row: 2, type: 'Fit', find: 'order', show: 'end times, short names', date: crowdDay },
    { row: 3, type: 'Short', find: 'Computer Tech Support', show: 'CTS' }
  ]);
  assert.ok(said(fit).includes('No Glee Club'), 'cancellations left out of the order stay');
  assert.ok(/end time/.test(fit.changes[0]), fit.changes.join(' | '));
  // On another day the usual order holds.
  const other = P.printFitDayItems_(items, MONTHLY.colW - 12, h, { reserveFirst: MONTHLY.numberW, site: 'Ashbridge', day: '2027-01-27' });
  assert.strictEqual(other.changes[0], 'left off No Glee Club');
  assert.strictEqual(P.printFirstNamesOnly_('Talk w/ Prof. Alyssa Stark [Open to All]'), 'Talk w/ Prof. Stark [Open to All]');
  assert.strictEqual(P.printFirstNamesOnly_('Chair Yoga w/ Roe [Offsite @ PALM]'), 'Chair Yoga w/ Roe [Offsite @ PALM]');
  vm.runInContext(`PRINT_WORDING = printCompileWording_(${JSON.stringify([{ row: 3, type: 'Short', find: 'Computer Tech Support', show: 'CTS' }])})`, sandbox);
  assert.strictEqual(P.printShortName_('Computer Tech Support w/ Kathy', 'Ashbridge', crowdDay), 'CTS w/ Kathy');
  vm.runInContext('PRINT_WORDING = null', sandbox);
});
check('crowded box: bad Fit and Short rows are listed, and the notes say what changed', () => {
  const ev = crowd().concat([at('Ashbridge', '2027-01-26', '10:00', '11:00', 'Chair Yoga')]);
  const built = P.printBuildScheduleFiles_(ev, '2026-12-16', { sites: ['Ashbridge'], weeklySites: ['Ashbridge'], wording: [
    { row: 2, type: 'Fit', find: 'order', show: 'cancellations, haircuts' },
    { row: 3, type: 'Fit', find: 'normal size', show: '40' },
    { row: 4, type: 'Short', find: 'Chess', show: '' },
    { row: 5, type: 'Short', find: 'Zumba Gold', show: 'Zumba' },
    { row: 6, type: 'Short', find: 'Pottery', show: 'Pot.' }
  ] });
  const checks = built.manifest.checks.filter(c => /Wording sheet/.test(c.title)).map(c => c.title.split(':')[0] + ': ' + c.why);
  assert.ok(checks.some(c => /row 2: Show instead should list steps/.test(c)), checks.join(' | '));
  assert.ok(checks.some(c => /row 3: Show instead should be a size/.test(c)));
  assert.ok(checks.some(c => /row 4: Show instead is empty/.test(c)));
  assert.ok(checks.some(c => /row 6: wording row matched nothing/.test(c)) && !checks.some(c => /row 5/.test(c)));
  const tight = built.manifest.tight.filter(t => t.day === crowdDay && t.layout === 'full');
  assert.ok(tight.length === 1 && /^9 programs: left off No Glee Club/.test(tight[0].why), JSON.stringify(tight));
});

// 11. CALENDAR NOTES (Max, Dec 16: "add text to the empty boxes, or even across
//     the empty boxes").
check('calendar notes: across the first empty boxes, as a day\'s last line, and checks for the rest', () => {
  const ev = crowd().concat([at('Ashbridge', '2027-01-26', '10:00', '11:00', 'Chair Yoga'),
    at('Ashbridge', '2027-01-06', '10:00', '11:00', 'Chair Yoga')]);
  const notes = [
    { row: 2, month: '2027-01', site: 'Ashbridge', where: '', text: 'Happy New Year!\nSee you Jan 4' },
    { row: 3, month: 'January 2027', site: '', where: 'Jan 26', text: 'Talk at 1 PM & more' },
    { row: 4, month: '2027-01', site: 'Narberth', where: '', text: 'Only Narberth' },
    { row: 5, month: '2027-01', site: '', where: 'Jan 5 to Jan 7', text: 'Across a busy day' },
    { row: 6, month: 'Smarch', site: '', where: '', text: 'Bad month' },
    { row: 7, month: '2027-01', site: '', where: 'Dec 30 to Dec 31', text: '' }
  ];
  const built = P.printBuildScheduleFiles_(ev, '2026-12-16', { sites: ['Ashbridge'], weeklySites: ['Ashbridge'], calendarNotes: notes });
  const svg = built.files.find(f => f.name === 'monthly-ashbridge-2027-01.svg').content;
  // Dec 28 to 31 is one box (Jan 1 is closed), with the words as large as fit.
  const box = /<clipPath id="note-2026-12-28-(\d+)"><rect x="[\d.]+" y="[\d.]+" width="([\d.]+)"/.exec(svg);
  assert.ok(box && Number(box[2]) === 4 * MONTHLY.colW, 'one box four columns wide');
  assert.ok(svg.includes('>Happy New Year!<') && svg.includes('>See you Jan 4<'));
  assert.ok(/font-style="italic"[^>]*>Talk at 1 PM &amp; more</.test(svg) || /Talk at 1 PM &amp; more/.test(svg));
  assert.ok(!svg.includes('Only Narberth'));
  assert.ok(built.files.find(f => f.name === 'monthly-ashbridge-2027-01-compact.svg').content.includes('Happy New Year!'));
  const checks = built.manifest.checks.filter(c => /^Calendar Notes/.test(c.title)).map(c => `${c.title.split(':')[0]}: ${c.why}`);
  assert.ok(checks.some(c => /row 5: .*not empty/.test(c)), checks.join(' | '));
  assert.ok(checks.some(c => /row 6: Month should look like/.test(c)));
  assert.ok(!checks.some(c => /row 7/.test(c)), 'a row with no Text is off');
  // The note on a busy day is never left off, however crowded the box.
  const fit = fitDay(dayItems(crowd()), 60);
  const withNote = P.printFitDayItems_(dayItems(crowd()), MONTHLY.colW - 12, 60, { reserveFirst: MONTHLY.numberW, site: 'Ashbridge', day: crowdDay, notes: ['Bring a friend'] });
  assert.ok(withNote.lines[withNote.lines.length - 1].note && said(withNote).endsWith('Bring a friend'));
  assert.ok(fit.lines.length >= withNote.lines.length - 1);
  // The menu item and its usage wrapper; the publish build reads the sheet.
  assert.ok(/menuFn_\('setUpPrintCalendarNotesSheet'\)/.test(src));
  assert.strictEqual(typeof P.menu_setUpPrintCalendarNotesSheet, 'function');
  assert.ok(/const calendarNotes = readPrintCalendarNotes_\(\)/.test(src) && /wording, calendarNotes, renderAll/.test(src));
});
check('calendar notes: where words', () => {
  assert.strictEqual(P.printNoteMonth_('Jan 2027'), '2027-01');
  assert.strictEqual(P.printNoteMonth_('2027-01-15'), '2027-01');
  assert.strictEqual(P.printNoteDay_('Dec 31', '2027-01'), '2026-12-31');
  assert.strictEqual(P.printNoteDay_('2/1', '2027-01'), '2027-02-01');
  assert.strictEqual(P.printNoteDay_('Jan 6th', '2027-01'), '2027-01-06');
  assert.strictEqual(P.printNoteDay_('June 6', '2027-01'), '');
});

// 12. REBUILD NOW redraws every picture: a new token in print.json, kept by
//     ordinary builds so nothing is redrawn twice.
check('rebuild now: a new redraw token, the files marked for checking, and ordinary builds keep it', () => {
  const TOKEN_KEY = K('PRINT_SCHEDULES_RENDER_TOKEN_PROP_KEY');
  props[SETTINGS_KEY] = JSON.stringify({ enabled: true });
  delete props[TOKEN_KEY];
  const manifestOf = files => JSON.parse(files.find(f => /print\.json$/.test(f.name)).content);
  const read = sandbox.printReadCalendarEvents_;
  sandbox.printReadCalendarEvents_ = () => [];
  try {
  const forced = P.buildPrintScheduleFilesForPublish_({ force: true, redrawAll: true });
  assert.ok(forced.length && forced.every(f => f.verify === true));
  const token = props[TOKEN_KEY];
  assert.ok(token && manifestOf(forced).renderAll === token);
  const plain = P.buildPrintScheduleFilesForPublish_({ force: true });
  assert.ok(plain.every(f => f.verify === false) && manifestOf(plain).renderAll === token);
  } finally { sandbox.printReadCalendarEvents_ = read; delete props[SETTINGS_KEY]; }
  assert.ok(/printRedrawAll: true/.test(src) && /'\*\*\/print\/print\.json'/.test(require('fs').readFileSync(require('path').join(__dirname, '../tools/print-schedules/render-print.yml'), 'utf8')));
});

// 13. TAGS STAY WHOLE (Max, Dec 21): a tag that would dangle is shortened if
//     that fits, the box tries a little smaller, else the whole tag moves down.
check('tags: never split; short form, then smaller text, then the next line', () => {
  const wrap = (text, size, width, where) => Array.from(P.printWrapKeepTags_(text, size, width, true, where));
  const whole = lines => lines.every(l => (l.match(/\[/g) || []).length === (l.match(/\]/g) || []).length);
  // Width chosen so "[Open to" fits on the line and "All]" would not.
  const t = '10:00–11:00 T’ai Chi 1 [Open to All]';
  const w = P.printTextWidth_('10:00–11:00 T’ai Chi 1 [Open to', 9.5) + 1;
  assert.deepStrictEqual(Array.from(P.printWrap_(t, 9.5, w)), ['10:00–11:00 T’ai Chi 1 [Open to', 'All]'], 'the old wrap dangles');
  assert.deepStrictEqual(wrap(t, 9.5, w), ['10:00–11:00 T’ai Chi 1 [Open]']);
  assert.strictEqual(P.printTagShort_('[Enrollment Closed]'), '[Closed]');
  assert.strictEqual(P.printTagShort_('[Offsite @ Saunders House]'), '[Offsite]');
  assert.strictEqual(P.printTagShort_('[Offsite]'), null);
  assert.strictEqual(P.printTagShort_('[Waitlisting]'), null);
  // No short form fits: the whole tag goes to the next line, counted as moved.
  const t2 = '10:30–11:30 Intro to T’ai Chi [Waitlisting]';
  const w2 = P.printTextWidth_('10:30–11:30 Intro to T’ai Chi [Wait', 9.5);
  const moved = P.printWrapKeepTags_(t2, 9.5, w2);
  assert.deepStrictEqual(Array.from(moved), ['10:30–11:30 Intro to T’ai Chi', '[Waitlisting]']);
  assert.strictEqual(moved.tagsMoved, 1);
  // A tag that fits whole on the end of its line keeps every word.
  const t3 = '2:00–3:00 Glee Club Performance [Offsite @ Saunders House]';
  assert.deepStrictEqual(wrap(t3, 9.5, P.printTextWidth_(t3, 9.5) + 1), [t3]);
  // One line short of that, it is shortened to stay on the title's line.
  assert.deepStrictEqual(wrap(t3, 9.5, P.printTextWidth_(t3, 9.5) - 5), ['2:00–3:00 Glee Club Performance [Offsite]']);
  // The box: a size that keeps every tag on its own line is preferred to one that moves it.
  const width = P.printTextWidth_('10:30–11:30 Intro to T’ai Chi [Waitlisting]', 10) + 0.5;
  const fit = P.printFitCell_([{ text: t2, red: false }], width, 200, { maxSize: 10.5, minSize: 8.7 });
  assert.ok(fit.size <= 10 && fit.size >= 9 && fit.lines.length === 1, `kept on one line at ${fit.size}`);
  // A staff Short row for a tag ("[Waitlisting]" -> "[Waitlist]") is used first.
  vm.runInContext("PRINT_WORDING = { short: [{ find: '[Waitlisting]', show: '[Waitlist]', low: '[waitlisting]' }], label: [], fit: [], at: {} }", sandbox);
  try {
    const w4 = P.printTextWidth_('10:30–11:30 Intro to T’ai Chi [Waitlist]', 9.5) + 1;
    assert.deepStrictEqual(wrap(t2, 9.5, w4), ['10:30–11:30 Intro to T’ai Chi [Waitlist]']);
  } finally { vm.runInContext('PRINT_WORDING = null', sandbox); }
  // Built calendar: no tag split across lines in any day box.
  props[SETTINGS_KEY] = JSON.stringify({ enabled: true });
  const read = sandbox.printReadCalendarEvents_;
  sandbox.printReadCalendarEvents_ = () => [
    at('Ashbridge', '2027-01-05', '10:00', '11:00', 'T’ai Chi 1 [Open to All]'),
    at('Ashbridge', '2027-01-05', '10:30', '11:30', 'T’ai Chi 2 [Enrollment Closed]'),
    at('Ashbridge', '2027-01-05', '10:30', '11:30', 'Chair Yoga w/ Roe [Offsite @ PALM]'),
    at('Ashbridge', '2027-01-05', '10:30', '12:00', 'Computer Tech Support w/ Gerry Hebert'),
    at('Ashbridge', '2027-01-05', '13:00', '16:00', 'Mah Jongg Free Play (Experienced)')
  ];
  try {
    const files = P.buildPrintScheduleFilesForPublish_({ force: true });
    const svg = files.find(f => /monthly-ashbridge-2027-01\.svg$/.test(f.name)).content;
    const texts = (svg.match(/<text[^>]*>.*?<\/text>/g) || []).map(x => x.replace(/<[^>]+>/g, ''));
    assert.ok(texts.length && whole(texts), 'every tag whole on its line');
  } finally { sandbox.printReadCalendarEvents_ = read; delete props[SETTINGS_KEY]; }
});

// 14. CALENDAR EXTRA PAGES (Max, Dec 21): a PDF added after a monthly
//     calendar's page, on the sites, layouts and links a row chooses.
check('extra pages: rows, which calendars get them, and the notes', () => {
  const row = (v, n) => P.printExtraRow_(v, n || 2);
  const r1 = row(['2027-01', 'ashbridge', 'Full', 'x', '']);
  assert.ok(r1.month === '2027-01' && r1.site === 'Ashbridge' && r1.layout === 'full' && r1.links === true && !r1.error);
  const r2 = row(['Jan 2027', '', 'compact', 'x', 'No']);
  assert.ok(r2.month === '2027-01' && r2.site === '' && r2.layout === 'compact' && r2.links === false && !r2.error);
  assert.ok(/Site/.test(row(['2027-01', 'Wynnewood', '', 'x', '']).error));
  assert.ok(/Calendar/.test(row(['2027-01', '', 'Weekly', 'x', '']).error));
  assert.ok(/Month/.test(row(['soon', '', '', 'x', '']).error));
  assert.strictEqual(P.printExtraDriveId_('https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz012345/view?usp=sharing'), '1AbCdEfGhIjKlMnOpQrStUvWxYz012345');
  assert.strictEqual(P.printExtraDriveId_('Appeal flyer.pdf'), '');

  const build = extraPages => P.printBuildScheduleFiles_([], '2026-12-21', { extraPages });
  const manifestOf = built => JSON.parse(built.files.find(f => f.name === 'print.json').content);
  // Both sites, every calendar of January, and its website links.
  let m = manifestOf(build([{ row: 2, month: '2027-01', site: '', layout: '', links: true, file: 'extra-pages/aaaa.pdf' }]));
  assert.deepStrictEqual(Object.keys(m.extraPages).sort(), [
    'monthly-ashbridge-2027-01-compact.svg', 'monthly-ashbridge-2027-01.svg', 'monthly-ashbridge-next-month.svg',
    'monthly-narberth-2027-01-compact.svg', 'monthly-narberth-2027-01.svg', 'monthly-narberth-next-month.svg'].sort());
  assert.deepStrictEqual(m.extraPages['monthly-ashbridge-2027-01.svg'], ['extra-pages/aaaa.pdf']);
  assert.ok(!Object.keys(m.extraPages).some(n => /overlay|2026-12|this-month/.test(n)), 'not on overlays or December');
  // One site, Full only, the dated PDF only; two rows add two files in sheet order.
  m = manifestOf(build([
    { row: 2, month: '2027-01', site: 'Ashbridge', layout: 'full', links: false, file: 'extra-pages/aaaa.pdf' },
    { row: 3, month: '2027-01', site: 'Ashbridge', layout: 'full', links: false, file: 'extra-pages/bbbb.pdf' }]));
  assert.deepStrictEqual(m.extraPages, { 'monthly-ashbridge-2027-01.svg': ['extra-pages/aaaa.pdf', 'extra-pages/bbbb.pdf'] });
  // A row that couldn't be read, and one that matches nothing built, go in the notes.
  m = manifestOf(build([
    { row: 4, month: '2027-01', site: 'Ashbridge', layout: '', links: true, error: 'no PDF named "x" in the Calendar Extra Pages folder' },
    { row: 5, month: '2026-12', site: 'Ashbridge', layout: 'full', links: false, file: 'extra-pages/cccc.pdf' }]));
  assert.ok(m.checks.some(c => /row 4/.test(c.title) && /no PDF named/.test(c.why)));
  assert.ok(!m.checks.some(c => /row 5/.test(c.title)), 'a matched row is not a note');
  assert.deepStrictEqual(Object.keys(m.extraPages), ['monthly-ashbridge-2026-12.svg']);
  // Single calendar mode: the other site's website links follow the shared calendar.
  const single = JSON.parse(P.printBuildScheduleFiles_([], '2026-12-21', { singleCalendar: 'Ashbridge',
    extraPages: [{ row: 2, month: '2027-01', site: 'Narberth', layout: '', links: true, file: 'extra-pages/dddd.pdf' }] })
    .files.find(f => f.name === 'print.json').content);
  assert.deepStrictEqual(Object.keys(single.extraPages), ['monthly-narberth-next-month.svg']);
  // Rows for months not being built are never read from Drive.
  const resolved = P.resolvePrintExtraPages_([{ row: 2, month: '2027-03', site: '', layout: '', links: true, ref: 'x' }], '2026-12', '2027-01');
  assert.strictEqual(JSON.stringify(resolved), JSON.stringify({ rows: [], files: [] }));
  // The picture Action appends them (pypdf) and redraws a PDF when its pages change.
  const fs = require('fs'), path = require('path');
  const py = fs.readFileSync(path.join(__dirname, '../tools/print-schedules/render_print.py'), 'utf8');
  const yml = fs.readFileSync(path.join(__dirname, '../tools/print-schedules/render-print.yml'), 'utf8');
  assert.ok(/extraPages/.test(py) && /append_pages/.test(py) && /'\|extra:'/.test(py));
  assert.ok(/pypdf==/.test(yml) && /print\/extra-pages\/\*\.pdf/.test(yml));
});

check('a closed day still shows what is held offsite (Max, Dec 21: Chair Yoga at the PALM)', () => {
  const ev = [
    allDay('Ashbridge', '2026-12-24', '2027-01-04', 'Center Closed For Winter Holidays'),
    at('Ashbridge', '2026-12-29', '10:30', '11:30', 'Chair Yoga - offsite - at The PALM in Ardmore with Roe'),
    at('Ashbridge', '2026-12-30', '13:00', '14:00', 'Painting [Offsite @ Library]'),
    at('Ashbridge', '2026-12-30', '10:00', '11:00', 'Bingocize'),
    at('Ashbridge', '2026-12-31', '10:00', '12:00', 'Cancelled: Offsite Walk')
  ];
  const plan = P.printSitePlan_(ev, 'Ashbridge', '2026-12-28', '2027-01-01', 'weekly');
  assert.ok(plan.closed['2026-12-29'] && plan.closed['2026-12-30']);
  assert.strictEqual((plan.days['2026-12-29'] || []).length, 1);
  assert.ok(/Chair Yoga/.test(plan.days['2026-12-29'][0].title));
  assert.strictEqual((plan.days['2026-12-30'] || []).length, 1);
  assert.ok(/^Painting \[Offsite/.test(plan.days['2026-12-30'][0].title));
  assert.ok(plan.dropped.some(d => /Bingocize/.test(d.raw)), 'an ordinary program on a closed day is still dropped');
  assert.ok(!plan.days['2026-12-31'], 'a cancelled offsite program is not shown');
  // Weekly flyer: the closure, then the program.
  const rows = P.printWeekRows_(plan, '2026-12-28');
  const tue = rows[1];
  assert.strictEqual(tue.closed, true);
  assert.strictEqual(tue.rows.length, 2);
  assert.ok(tue.rows[0].red && /Closed/.test(tue.rows[0].title));
  assert.ok(!tue.rows[1].red && tue.rows[1].time === '10:30–11:30' && /Chair Yoga/.test(tue.rows[1].title));
  assert.strictEqual(rows[0].rows.length, 1, 'Monday is the closure alone');
  // Phone slides: the closed block carries the program, and is not merged with the closed days around it.
  const blocks = P.printPhoneDayBlocks_(plan, '2026-12-29');
  assert.strictEqual(blocks.length, 1);
  assert.ok(blocks[0].closed && blocks[0].rows && blocks[0].rows.length === 1);
  const slides = P.printPhoneDaySlides_(plan, ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01']);
  const labels = slides.map(sl => sl.blocks.map(b => b.days.join('+'))).join(' | ');
  assert.ok(/2026-12-29(?!\+)/.test(labels), labels);
  // Monthly: the program prints in the closed box.
  const files = P.printBuildScheduleFiles_(ev, '2026-12-21', {}).files;
  const dec = files.find(f => f.name === 'monthly-ashbridge-2026-12.svg').content;
  assert.ok(/Chair Yoga/.test(dec) && /Center Closed For Winter/.test(dec));
  const week = files.find(f => f.name === 'weekly-ashbridge-2026-12-28.svg').content;
  assert.ok(/Chair Yoga/.test(week) && !/Bingocize/.test(week));
});

if (failures) { console.log(`${failures} failing`); process.exit(1); }
