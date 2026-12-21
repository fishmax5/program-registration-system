// "[WEEK 3 OF 8]" ON A GROUPED PROGRAM'S CALENDAR TITLES (99zzj).
//
// Pins: the label never changes the clean title (so never a new Event_ID or
// form) and is not logged as a note; a cancellation keeps its number and a
// closure skips one; a twice-weekly course is one number per week; a long gap
// is a new run; Freeze keeps numbers when a date is deleted, Recount does not;
// a date added inside a frozen run is left unnumbered and reported; the
// apply pass writes, rewrites and takes labels off correctly; and "of M"
// counts every date of a course, however far past the sync window it runs.
const vm = require('vm');

const src = require('./helpers/source').readSource();
const logs = [];
const sandbox = {
  console: { log: () => {} },
  Utilities: { formatDate: (d) => d.toISOString().slice(0, 10), sleep: () => {},
    computeDigest: () => [1], DigestAlgorithm: { MD5: 'MD5' } },
  PropertiesService: { getScriptProperties: () => ({ getProperty: () => null, setProperty: () => {}, deleteProperty: () => {} }) },
  SpreadsheetApp: { getActiveSpreadsheet: () => null, getActive: () => null, flush: () => {} },
  FormApp: { ItemType: {} }, CalendarApp: {}, DriveApp: {}, HtmlService: {}, LockService: {},
  Session: { getScriptTimeZone: () => 'America/New_York', getEffectiveUser: () => ({ getEmail: () => 't@e.com' }) },
  ScriptApp: {}, MailApp: {}, DocumentApp: {}, UrlFetchApp: {}, Calendar: {}
};
vm.createContext(sandbox);
vm.runInContext(src + `
;this.computeSeriesWeekNumbers = computeSeriesWeekNumbers;
this.parseEventTitle = parseEventTitle;
this.titleWithSeriesWeekLabel = titleWithSeriesWeekLabel;
this.stripSeriesWeekLabel = stripSeriesWeekLabel;
this.applySeriesWeekLabels = applySeriesWeekLabels;
this.normalizeSeriesWeekMode = normalizeSeriesWeekMode;
this.buildSeriesWeekNumbersHtml = buildSeriesWeekNumbersHtml;
this.offeredDates = function () {
  function ev(t, d) { return { getTitle: () => t, getStartTime: () => new Date(d + 'T15:00:00Z'), getEndTime: () => new Date(d + 'T16:00:00Z') }; }
  const sessions = [['Memoir Writing', '2026-09-01'], ['CANCELLED: Memoir Writing', '2026-09-08']].map(([t, d]) => {
    const parsed = parseEventTitle(t); parsed.isFixed = true;
    return { event: ev(t, d), parsed, calendarId: 'c', locationName: 'N' };
  });
  const groups = buildEventGroups(sessions);
  return sessionsOfGroup(groups[0]).map(s => s.date.toISOString().slice(0, 10));
};
this.groupsOfOnlyCancelled = function () {
  const parsed = parseEventTitle('CANCELLED: Yoga'); parsed.isFixed = true;
  const e = { getTitle: () => 'x', getStartTime: () => new Date('2026-09-01T15:00:00Z'), getEndTime: () => new Date('2026-09-01T16:00:00Z') };
  return buildEventGroups([{ event: e, parsed, calendarId: 'c', locationName: 'N' }]).length;
};
this.realCollect = collectGroupedSeriesPrograms_;
this.hitFor = seriesWeekHitFor_;
this.collectFrom = function (rows) {
  const map = getIndexMap(HEADERS.All_Program_Sessions);
  const full = rows.map(r => { const a = HEADERS.All_Program_Sessions.map(() => ''); Object.keys(r).forEach(k => { a[map[k]] = r[k]; }); return a; });
  const savedSS = SpreadsheetApp.getActiveSpreadsheet, savedRows = getSectionedRows;
  SpreadsheetApp.getActiveSpreadsheet = () => ({ getSheetByName: () => ({}) });
  getSectionedRows = () => full;
  try { const p = realCollect(); return { kept: Object.keys(p).map(k => p[k].title).sort(), skipped: __seriesWeekSkipped.map(x => x.title + ':' + x.reason).sort() }; }
  finally { SpreadsheetApp.getActiveSpreadsheet = savedSS; getSectionedRows = savedRows; }
};
this.STORE = {};
this.PROGRAMS = {};
this.EVENTS = {};
this.MODE = 'freeze';
this.CALENDARS = {};
this.WINDOW_END = new Date('2027-01-01');
this.setWindow = function (end) { WINDOW_END = end; };
this.addBeyond = addSeriesDatesBeyondWindow_;
this.shiftKey = shiftDateKey_;
this.mondayKey = mondayOfDateKey_;
this.WRITES = [];
this.NOTES = [];
this.install = function () {
  resetCanonicalEventTitles_();
  loadSessionTableTitleSpellings_ = function () { return {}; };
  log = function (m) { __logs.push(String(m)); };
  readDocumentStoreProperty = function (k) { return k in STORE ? STORE[k] : null; };
  writeDocumentStoreProperty = function (k, v) { STORE[k] = v; };
  collectGroupedSeriesPrograms_ = function () { return JSON.parse(JSON.stringify(PROGRAMS)); };
  computeSyncDateRange = function () { return { start: new Date('2026-01-01'), end: WINDOW_END }; };
  CalendarApp.getCalendarById = function (id) { return CALENDARS[id] || null; };
  getCalendarEventsForWindow = function () { return EVENTS; };
  getSeriesWeekNumberingDefault = function () { return MODE; };
  setEventTitleQuietly = function (ev, t) { WRITES.push(t); ev.title = t; };
  spoolOfficeNote = function (s, m) { NOTES.push(m); };
};
`, Object.assign(sandbox, { __logs: logs }), { filename: 'program.gs' });
sandbox.install();

let failures = 0;
function check(name, actual, expected) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  if (a !== e) { failures++; console.log(`FAIL ${name}\n  got      ${a}\n  expected ${e}`); }
  else console.log(`ok   ${name}`);
}

// --- the label is invisible to identity ------------------------------------
const plain = sandbox.parseEventTitle('Memoir Writing');
const labelled = sandbox.parseEventTitle('Memoir Writing [Week 3 of 8]');
check('the label does not change the clean title', labelled.cleanTitle, plain.cleanTitle);
check('the label is not a tag', labelled.hasLegacyBrackets, false);
check('the label is not logged as a note', logs.filter(l => /Week 3 of 8/.test(l)).length, 0);
check('relabelling replaces, never stacks',
  sandbox.titleWithSeriesWeekLabel('Memoir Writing [Week 2 of 8]', '[Week 3 of 8]'), 'Memoir Writing [Week 3 of 8]');
check('a cancelled title keeps its words',
  sandbox.titleWithSeriesWeekLabel('CANCELLED: Memoir Writing', '[Week 4 of 8]'), 'CANCELLED: Memoir Writing [Week 4 of 8]');
check('other brackets are left alone', sandbox.stripSeriesWeekLabel('Yoga [Cap: 12] [Week 1 of 6]'), 'Yoga [Cap: 12]');
check('modes read in any spelling', ['Freeze', 'recount', 'Dynamic', 'OFF', 'x'].map(sandbox.normalizeSeriesWeekMode),
  ['freeze', 'recount', 'recount', 'off', '']);

// --- a CANCELLED rename keeps the session (99zzk) ---------------------------
const cancelled = sandbox.parseEventTitle('CANCELLED DUE TO ILLNESS: Memoir Writing');
check('a cancelled rename keeps the clean title', cancelled.cleanTitle, plain.cleanTitle);
check('and says it is cancelled', cancelled.isCancelled, true);
check('an ordinary title is not cancelled', plain.isCancelled, false);
const bare = sandbox.parseEventTitle('Canceled Guided Meditation (Z) zoom');
check('"Canceled X" with no colon is cancelled', [bare.cleanTitle, bare.isCancelled], ['Guided Meditation (Z) zoom', true]);
const tagged = sandbox.parseEventTitle('Memoir Writing [Cancelled]');
check('"X [Cancelled]" is cancelled and keeps the plain title', [tagged.cleanTitle, tagged.isCancelled], ['Memoir Writing', true]);
check('a cancelled date is not offered on the form', sandbox.offeredDates(), ['2026-09-01']);
check('a group of only cancelled dates makes no group', sandbox.groupsOfOnlyCancelled(), 0);

// --- only real courses are numbered ------------------------------------------
const base = { Calendar_Source: 'c', Type_Tag: 'Grouped', Event_Date: new Date('2026-12-01T15:00:00Z') };
const picked = sandbox.collectFrom([
  Object.assign({}, base, { Clean_Title: 'Memoir Writing', Event_ID: 'e1' }),
  Object.assign({}, base, { Clean_Title: 'Mah Jongg Club', Club: true, Event_ID: 'e2' }),
  // a club flag on ANY row of the program rules it out
  Object.assign({}, base, { Clean_Title: 'Book Club', Event_ID: 'e3' }),
  Object.assign({}, base, { Clean_Title: 'Book Club', Type_Tag: 'Regular', Club: true, Event_ID: 'e4', Event_Date: new Date('2026-12-08T15:00:00Z') }),
  Object.assign({}, base, { Clean_Title: 'Tech Help', Personalized_Assistance: true, Event_ID: 'e5' }),
  Object.assign({}, base, { Clean_Title: 'Open Studio', No_Registration: true, Event_ID: 'e6' }),
  // the title says club though the box is clear (the Stitch Clubs)
  Object.assign({}, base, { Clean_Title: 'Walking Club', Event_ID: 'e7' }),
  Object.assign({}, base, { Clean_Title: 'Mah Jongg Open Play(Experienced only)', Event_ID: 'e8' })
]);
check('only the course is numbered', picked.kept, ['Memoir Writing']);
check('clubs and other ongoing programs are listed as skipped', picked.skipped,
  ['Book Club:club', 'Mah Jongg Club:club', 'Mah Jongg Open Play(Experienced only):club', 'Open Studio:no registration', 'Tech Help:appointments', 'Walking Club:club']);
const year = []; for (let i = 0; i < 40; i++) year.push(new Date(Date.UTC(2026, 0, 6 + 7 * i)).toISOString().slice(0, 10));
check('a 40-week run is ongoing, not a course', sandbox.hitFor(sandbox.computeSeriesWeekNumbers(year, {}, 'freeze'), year[3]), null);

// --- the numbering --------------------------------------------------------
const wk = r => Object.keys(r.byWeek).sort().map(w => `${r.byWeek[w].week}/${r.byWeek[w].total}`);
// Tuesdays Sep 1 – Oct 20 2026, eight weeks.
const eight = ['2026-09-01', '2026-09-08', '2026-09-15', '2026-09-22', '2026-09-29', '2026-10-06', '2026-10-13', '2026-10-20'];
const first = sandbox.computeSeriesWeekNumbers(eight, {}, 'freeze');
check('eight weeks are 1..8 of 8', wk(first), ['1/8', '2/8', '3/8', '4/8', '5/8', '6/8', '7/8', '8/8']);

// A closure planned in week 4: no event on Sep 22, run extended to Oct 27.
const closure = ['2026-09-01', '2026-09-08', '2026-09-15', '2026-09-29', '2026-10-06', '2026-10-13', '2026-10-20', '2026-10-27'];
check('a closure skips a week', wk(sandbox.computeSeriesWeekNumbers(closure, {}, 'freeze')),
  ['1/8', '2/8', '3/8', '4/8', '5/8', '6/8', '7/8', '8/8']);

// A cancellation is still an event (renamed CANCELLED), so the dates are the same eight.
check('a cancellation keeps the numbers', wk(sandbox.computeSeriesWeekNumbers(eight, first.frozen, 'freeze')), wk(first));

// A date deleted to cancel it: freeze keeps every number, recount closes the gap.
const deleted = eight.filter(d => d !== '2026-09-22');
const frozenAfter = sandbox.computeSeriesWeekNumbers(deleted, first.frozen, 'freeze');
check('freeze: a deleted date does not renumber', wk(frozenAfter), ['1/8', '2/8', '3/8', '5/8', '6/8', '7/8', '8/8']);
check('freeze: the deleted week stays in the ledger', frozenAfter.frozen['2026-09-21'], 4);
check('recount: a deleted date closes the gap', wk(sandbox.computeSeriesWeekNumbers(deleted, first.frozen, 'recount')),
  ['1/7', '2/7', '3/7', '4/7', '5/7', '6/7', '7/7']);

// A make-up date at the end grows the run.
const makeup = sandbox.computeSeriesWeekNumbers(eight.concat(['2026-10-27']), first.frozen, 'freeze');
check('a make-up date at the end is the next number', wk(makeup), ['1/9', '2/9', '3/9', '4/9', '5/9', '6/9', '7/9', '8/9', '9/9']);

// A date added inside a frozen run (in a closure week) cannot be numbered.
const closureFrozen = sandbox.computeSeriesWeekNumbers(closure, {}, 'freeze').frozen;
const inserted = sandbox.computeSeriesWeekNumbers(closure.concat(['2026-09-22']), closureFrozen, 'freeze');
check('a date inside a frozen run is unnumbered', inserted.unnumbered, ['2026-09-21']);
check('and the rest keep their numbers', inserted.byWeek['2026-09-28'], { week: 4, total: 8 });

// Twice a week is one number per week.
check('twice weekly is one number per week',
  wk(sandbox.computeSeriesWeekNumbers(['2026-09-01', '2026-09-03', '2026-09-08', '2026-09-10'], {}, 'freeze')), ['1/2', '2/2']);
const both = sandbox.computeSeriesWeekNumbers(['2026-09-01', '2026-09-03'], {}, 'freeze');
check('both days of the week share it', Object.keys(both.byWeek).length, 1);

// A long gap starts a second run.
const spring = ['2027-03-02', '2027-03-09'];
check('a second run starts at Week 1', wk(sandbox.computeSeriesWeekNumbers(eight.concat(spring), first.frozen, 'freeze')),
  ['1/8', '2/8', '3/8', '4/8', '5/8', '6/8', '7/8', '8/8', '1/2', '2/2']);

// --- the apply pass ---------------------------------------------------------
const CAL = 'cal-a';
function ev(title, date) {
  return { title, start: new Date(`${date}T15:00:00Z`), isAllDayEvent: () => false,
    getTitle() { return this.title; }, getStartTime() { return this.start; } };
}
const key = `${CAL}|${sandbox.parseEventTitle('Memoir Writing').cleanTitle.toLowerCase().replace(/[^a-z0-9]/g, '')}`;
const dates = {};
eight.forEach(d => { dates[d] = true; });
sandbox.PROGRAMS = { [key]: { key, title: 'Memoir Writing', calendarId: CAL, location: 'Narberth', dates } };
const events = eight.map(d => ev(d === '2026-09-22' ? 'CANCELLED DUE TO ILLNESS: Memoir Writing' : 'Memoir Writing', d));
const yoga = ev('Chair Yoga [Week 1 of 6]', '2026-09-01'); // typed by somebody, never ours
sandbox.EVENTS = { [CAL]: events.concat([yoga]) };

let r = sandbox.applySeriesWeekLabels();
check('every date is labelled', events.map(e => e.title.match(/\[Week (\d) of 8\]/) ? 1 : 0).join(''), '11111111');
check('the cancelled date keeps its number and its words', events[3].title, 'CANCELLED DUE TO ILLNESS: Memoir Writing [Week 4 of 8]');
check('a title on a program never labelled is left alone', yoga.title, 'Chair Yoga [Week 1 of 6]');
check('eight writes', r.written, 8);

sandbox.WRITES.length = 0;
r = sandbox.applySeriesWeekLabels();
check('a second pass writes nothing', sandbox.WRITES.length, 0);

// The program stops being grouped: our labels come back off.
sandbox.PROGRAMS = {};
r = sandbox.applySeriesWeekLabels();
check('a program no longer grouped loses our labels', events[0].title, 'Memoir Writing');
check('eight taken off', r.cleared, 8);

// Per-program Off, through the ledger.
sandbox.PROGRAMS = { [key]: { key, title: 'Memoir Writing', calendarId: CAL, location: 'Narberth', dates } };
sandbox.applySeriesWeekLabels();
const ledger = JSON.parse(sandbox.STORE.SERIES_WEEK_LABELS_V1);
ledger.programs[key].mode = 'off';
sandbox.STORE.SERIES_WEEK_LABELS_V1 = JSON.stringify(ledger);
sandbox.applySeriesWeekLabels();
check('a program set to Off is unlabelled', events[0].title, 'Memoir Writing');

// Recount once renumbers one program without changing its mode.
ledger.programs[key].mode = 'freeze';
ledger.programs[key].weeks = { '2026-08-31': 5 };
sandbox.STORE.SERIES_WEEK_LABELS_V1 = JSON.stringify(ledger);
sandbox.applySeriesWeekLabels({ recountKey: key });
check('recount once renumbers from the dates', events[0].title, 'Memoir Writing [Week 1 of 8]');
check('and keeps the mode', JSON.parse(sandbox.STORE.SERIES_WEEK_LABELS_V1).programs[key].mode, 'freeze');

// The dialog never writes a title as markup.
const html = sandbox.buildSeriesWeekNumbersHtml([{ key: 'k', title: '</script><b>x', location: 'N', override: '', upcoming: [] }], 'freeze');
check('a title cannot end the dialog script', html.indexOf('</script><b>') === -1, true);

// --- "of M" counts the whole course, not the part the window reaches ----------
// Bingocise (Ashbridge, Nov 2026): Mon + Fri, Nov 30 – Feb 19, closed the two
// holiday weeks. 20 dates, 10 weeks. The window ends Jan 31, which holds 7 of them.
const BCAL = 'cal-b';
const bingo = [];
['2026-11-30', '2026-12-07', '2026-12-14', '2027-01-04', '2027-01-11', '2027-01-18',
  '2027-01-25', '2027-02-01', '2027-02-08', '2027-02-15'].forEach(mon => {
  bingo.push(mon, sandbox.shiftKey(mon, 4));
});
const windowEnd = new Date('2027-01-31T23:59:59Z');
const inWindow = bingo.filter(d => d <= '2027-01-31');
const later = bingo.filter(d => d > '2027-01-31');
check('the fixture is 20 dates, 14 in the window', [bingo.length, inWindow.length], [20, 14]);
const bkey = `${BCAL}|${sandbox.parseEventTitle('Bingocise').cleanTitle.toLowerCase().replace(/[^a-z0-9]/g, '')}`;
const bingoEvents = inWindow.map(d => ev('Bingocise', d));
const bingoLater = later.map(d => ev('Bingocise', d))
  .concat([ev('Bingocise Advanced', '2027-02-03'), ev('*Bingocise', '2027-02-10')]); // search near-misses
const READS = [];
sandbox.CALENDARS = {
  [BCAL]: { getEvents(from, to, opts) {
    READS.push({ from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10), search: opts && opts.search });
    return bingoLater.filter(e => e.start >= from && e.start < to);
  } }
};
sandbox.setWindow(windowEnd);
const bdates = {};
inWindow.forEach(d => { bdates[d] = true; });
sandbox.STORE = {};
sandbox.WRITES.length = 0;
sandbox.PROGRAMS = { [bkey]: { key: bkey, title: 'Bingocise', calendarId: BCAL, location: 'Ashbridge', dates: bdates } };
sandbox.EVENTS = { [BCAL]: bingoEvents };
sandbox.applySeriesWeekLabels();
check('a course past the window is counted whole: of 10, not of 7', bingoEvents[0].title, 'Bingocise [Week 1 of 10]');
check('both days of the last week in the window', [bingoEvents[12].title, bingoEvents[13].title],
  ['Bingocise [Week 7 of 10]', 'Bingocise [Week 7 of 10]']);
check('N skips the closed weeks', bingoEvents[6].title, 'Bingocise [Week 4 of 10]');
check('the read past the window searches by the title', READS.map(r => r.search), ['Bingocise']);
check('and starts where the window ends', READS[0].from, '2027-01-31');
// Dec 2026 (HOLD for AARP Tax Help): the form carries the whole run (24a), so
// the calendar labels it too, not only the part the window reaches.
check('every date of the course is written, past the window too', sandbox.WRITES.length, 20);
check('a date past the window gets its number', bingoLater[0].title, 'Bingocise [Week 8 of 10]');
check('the last week is numbered on both days', [bingoLater[4].title, bingoLater[5].title],
  ['Bingocise [Week 10 of 10]', 'Bingocise [Week 10 of 10]']);
check('a near-miss title is not labelled', bingoLater[6].title, 'Bingocise Advanced');
check('nor a tentative one', bingoLater[7].title, '*Bingocise');
check('a near-miss title or a tentative one is not counted',
  JSON.parse(sandbox.STORE.SERIES_WEEK_LABELS_V1).programs[bkey].weeks['2027-02-15'], 10);

// The frozen run then keeps 10 as the window moves on.
READS.length = 0;
sandbox.applySeriesWeekLabels();
check('a second pass writes nothing more', sandbox.WRITES.length, 20);

// The same event returned by two overlapping reads is labelled once.
{
  const dupKey = '2027-02-05';
  const once = {};
  const collected = {};
  sandbox.CALENDARS = { [BCAL]: { getEvents() { return [bingoLater[0], bingoLater[0]]; } } };
  sandbox.addBeyond({ [bkey]: { key: bkey, title: 'Bingocise', calendarId: BCAL, location: 'A', dates: { [dupKey]: true } } },
    windowEnd, collected);
  check('one event read twice is collected once', (collected[bkey] || []).length, 1);
  sandbox.CALENDARS = {
    [BCAL]: { getEvents(from, to, opts) {
      READS.push({ from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10), search: opts && opts.search });
      return bingoLater.filter(e => e.start >= from && e.start < to);
    } }
  };
}

// A program that ended well inside the window is not read past it.
const done = {};
['2026-12-01', '2026-12-08'].forEach(d => { done[d] = true; });
READS.length = 0;
sandbox.PROGRAMS = { [bkey]: { key: bkey, title: 'Bingocise', calendarId: BCAL, location: 'Ashbridge', dates: done } };
sandbox.EVENTS = { [BCAL]: [] };
sandbox.applySeriesWeekLabels();
check('a run that ended inside the window costs no read', READS.length, 0);

// No distance limit: a long course is read a step at a time until it ends.
const far = {};
const farDates = [];
for (let i = 0; i < 20; i++) farDates.push(sandbox.shiftKey('2027-01-05', 21 * i)); // every third week
const farLast = farDates[farDates.length - 1];
check('the far course runs more than a step past the window', farLast > '2028-02-01', true);
far['2027-01-05'] = true; far['2027-01-26'] = true;
const farEvents = farDates.filter(d => d > '2027-01-31').map(d => ev('Memoir Writing', d));
READS.length = 0;
sandbox.CALENDARS = { [BCAL]: { getEvents(from, to, opts) {
  READS.push({ from: from.toISOString().slice(0, 10) });
  return farEvents.filter(e => e.start >= from && e.start < to);
} } };
const mkey = `${BCAL}|${sandbox.parseEventTitle('Memoir Writing').cleanTitle.toLowerCase().replace(/[^a-z0-9]/g, '')}`;
const farProgram = { [mkey]: { key: mkey, title: 'Memoir Writing', calendarId: BCAL, location: 'Narberth', dates: far } };
sandbox.addBeyond(farProgram, windowEnd);
check('every date of a long course is found', Object.keys(far).length, 20);
check('in more than one step', READS.length > 1, true);
check('which counts all 20 weeks', sandbox.computeSeriesWeekNumbers(Object.keys(far), {}, 'freeze')
  .byWeek[sandbox.mondayKey('2027-01-05')].total, 20);

// A standing program typed [Grouped] stops being read once it is past a course's length.
const standing = { '2027-01-25': true };
const weekly = []; for (let i = 1; i < 200; i++) weekly.push(ev('Memoir Writing', sandbox.shiftKey('2027-01-25', 7 * i)));
READS.length = 0;
sandbox.CALENDARS = { [BCAL]: { getEvents(from, to) { READS.push(1); return weekly.filter(e => e.start >= from && e.start < to); } } };
sandbox.addBeyond({ [mkey]: { key: mkey, title: 'Memoir Writing', calendarId: BCAL, location: 'N', dates: standing } }, windowEnd);
check('a run past 26 weeks stops the read', READS.length, 1);

if (failures) { console.log(`\n${failures} failure(s)`); process.exit(1); }
console.log('\nall passed');
