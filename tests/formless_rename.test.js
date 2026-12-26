// A RENAMED PROGRAM WITH NO FORM (section 22, 4e-ii, Dec 2026).
//
// Friday T'ai Chi is [No Registration]: no form, regulars booked by its
// standing list. The rename detection only ever looked through a FORM, so
// renaming "Friday T'ai Chi (Winter)" on the calendar triaged every booking.
// What is pinned here:
//
//   THE DATES ARE THE EVIDENCE — a formless title whose current rows all sit
//   on the new title's dates and start times, and which is gone from the
//   calendar, is renamed; past rows come along.
//   SEVERAL SEASONS TO ONE NAME — each is its own rename onto the same title.
//   ONLY ON EVIDENCE — a one-off, a title still on the calendar, a date the
//   new title does not hold, a different start time, a row with a form, a new
//   title already on the table, or one old title claimed by two new ones:
//   nothing is renamed.
//   THE ROSTER HOLDS A PERSON ONCE — two seasons onto one club key do not put
//   a regular on it twice.
const vm = require('vm');
const src = require('./helpers/source').readSource();

const sandbox = {
  console: { log: () => {} },
  Utilities: {
    formatDate: (d, tz, pattern) => {
      const iso = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString();
      return pattern === 'yyyy-MM-dd' ? iso.slice(0, 10) : iso;
    },
    getUuid: () => 'x', sleep: () => {},
    computeDigest: (alg, s) => Array.from(require('crypto').createHash('md5').update(String(s)).digest()).map(b => b > 127 ? b - 256 : b),
    DigestAlgorithm: { MD5: 'MD5' }
  },
  PropertiesService: {
    getScriptProperties: () => ({ getProperty: () => null, setProperty: () => {}, deleteProperty: () => {} })
  },
  SpreadsheetApp: { getActiveSpreadsheet: () => null, getActive: () => null },
  FormApp: { ItemType: {} }, CalendarApp: {}, DriveApp: {}, HtmlService: {}, LockService: {},
  Session: { getScriptTimeZone: () => 'America/New_York', getEffectiveUser: () => ({ getEmail: () => 'a@b.c' }) },
  ScriptApp: {}, MailApp: {}, DocumentApp: {}, UrlFetchApp: {}, Calendar: {}
};
vm.createContext(sandbox);
vm.runInContext(src + `
;this.detectRenamedPrograms = detectRenamedPrograms;
this.renameClubRosterKeys = renameClubRosterKeys;
this.computeEventId = computeEventId;
this.formatDateKey = formatDateKey;
this.computeClubKey = computeClubKey;
this.HEADERS = HEADERS;
this.getIndexMap = getIndexMap;
this.normalizeNameKey = normalizeNameKey;
this.__rows = [];
this.__live = {};
this.__club = [];
this.__clubWritten = null;
getSectionedRows = function () { return this.__rows; }.bind(this);
collectLiveTitlesByCalendar = function () { return this.__live; }.bind(this);
resolveFormIdForUnknownGroup = function () { return ''; };
isFormBundleForm_ = function () { return false; };
readClubMemberRows = function () { return this.__club; }.bind(this);
renderClubMembersSheet = function (rows) { this.__clubWritten = rows; }.bind(this);
log = function () {};
`, sandbox, { filename: 'program.gs' });

const { detectRenamedPrograms, renameClubRosterKeys, computeEventId, formatDateKey, computeClubKey,
  HEADERS, getIndexMap, normalizeNameKey } = sandbox;

let failures = 0;
function check(label, got, expected) {
  const a = JSON.stringify(got);
  const b = JSON.stringify(expected);
  if (a === b) { console.log(`ok   ${label}`); return; }
  failures++;
  console.log(`FAIL ${label}\n  got      ${a}\n  expected ${b}`);
}

const map = getIndexMap(HEADERS.All_Program_Sessions);
const CAL = 'CAL';
function row(title, date, opts) {
  opts = opts || {};
  const r = new Array(HEADERS.All_Program_Sessions.length).fill('');
  r[map['Clean_Title']] = title;
  r[map['Event_Date']] = date;
  r[map['Event_ID']] = computeEventId(opts.cal || CAL, title, formatDateKey(date));
  r[map['Form_ID']] = opts.form || '';
  if (opts.noRegCell !== undefined) r[map['No_Registration']] = opts.noRegCell;
  r[map['Calendar_Source']] = opts.cal || CAL;
  r[map['Location']] = 'Ashbridge';
  return r;
}
function ev(date) { return { getStartTime: () => date, isAllDayEvent: () => false }; }
function group(title, dates, opts) {
  opts = opts || {};
  return {
    groupKey: `${CAL}::${title}::X`, cleanTitle: title, noRegistration: opts.noReg !== false,
    sessions: dates.map(d => ({ event: ev(d), calendarId: CAL }))
  };
}
const fri = (m, d) => new Date(2027, m, d, 10, 30);
const readStart = new Date(2026, 11, 1);
const live = titles => ({ CAL: new Set(titles.map(normalizeNameKey)) });
const stateOf = rows => ({ groupFormMap: {}, eventIds: new Set(rows.map(r => r[map['Event_ID']])) });

const WINTER = "Friday T'ai Chi (Winter)";
const SPRING = "Friday T'ai Chi (Spring)";
const NEW = "Friday T'ai Chi with Rosie";
const winterDates = [fri(0, 8), fri(0, 15), fri(0, 22)];
const springDates = [fri(2, 5), fri(2, 12)];

// --- The Friday case ---------------------------------------------------------
sandbox.__rows = winterDates.map(d => row(WINTER, d)).concat([row(WINTER, new Date(2026, 9, 2, 10, 30))]);
sandbox.__live = live([NEW]);
let renames = detectRenamedPrograms(null, [group(NEW, winterDates)], stateOf(sandbox.__rows), {}, readStart);
check('a formless series renamed on the calendar is a rename', renames.length, 1);
check('it names the old title', renames[0] && renames[0].oldTitle, WINTER);
check('every row moves, past ones too', renames[0] && renames[0].rowCount, 4);
check('it carries no form', renames[0] && renames[0].formId, '');
check('new ids are the new title\'s',
  renames[0] && renames[0].idMap[row(WINTER, winterDates[0])[map['Event_ID']]],
  computeEventId(CAL, NEW, formatDateKey(winterDates[0])));

// --- Two seasons to one name ---------------------------------------------------
sandbox.__rows = winterDates.map(d => row(WINTER, d)).concat(springDates.map(d => row(SPRING, d)));
renames = detectRenamedPrograms(null,
  [group(NEW, winterDates), group(NEW, springDates)], stateOf(sandbox.__rows), {}, readStart);
check('two seasons onto one name are two renames', renames.map(r => r.oldTitle).sort(), [SPRING, WINTER]);

// --- Only on evidence -------------------------------------------------------------
sandbox.__rows = [row(WINTER, winterDates[0])];
check('a one-off is not a renamed series',
  detectRenamedPrograms(null, [group(NEW, winterDates)], stateOf(sandbox.__rows), {}, readStart).length, 0);

sandbox.__rows = winterDates.map(d => row(WINTER, d));
sandbox.__live = live([NEW, WINTER]);
check('an old title still on the calendar is two programs',
  detectRenamedPrograms(null, [group(NEW, winterDates)], stateOf(sandbox.__rows), {}, readStart).length, 0);
sandbox.__live = live([NEW]);

check('a date the new title does not hold refuses',
  detectRenamedPrograms(null, [group(NEW, winterDates.slice(0, 2))], stateOf(sandbox.__rows), {}, readStart).length, 0);

check('a different start time refuses',
  detectRenamedPrograms(null, [group(NEW, winterDates.map(d => new Date(d.getTime() + 3600000)))],
    stateOf(sandbox.__rows), {}, readStart).length, 0);

sandbox.__rows = winterDates.map(d => row(WINTER, d, { form: 'FORM1' }));
check('an old title with a form is left to the form path',
  detectRenamedPrograms(null, [group(NEW, winterDates)], stateOf(sandbox.__rows), {}, readStart).length, 0);

// The real Friday rows: [No Registration] since Dec 16, but each still names
// the form it had before the tag took it down. That form is retired.
sandbox.__rows = winterDates.map(d => row(WINTER, d, { form: 'FORM1', noRegCell: true }));
renames = detectRenamedPrograms(null, [group(NEW, winterDates)], stateOf(sandbox.__rows), {}, readStart);
check('a form retired by [No Registration] does not stop the rename', renames.map(r => r.oldTitle), [WINTER]);
sandbox.__rows = winterDates.map(d => row(WINTER, d, { form: 'FORM1', noRegCell: 'TRUE' }));
check('the tick read off the sheet as text counts too',
  detectRenamedPrograms(null, [group(NEW, winterDates)], stateOf(sandbox.__rows), {}, readStart).length, 1);
sandbox.__rows = winterDates.map((d, i) => row(WINTER, d, { form: 'FORM1', noRegCell: i === 0 ? false : true }));
check('one row still taking registration keeps it on the form path',
  detectRenamedPrograms(null, [group(NEW, winterDates)], stateOf(sandbox.__rows), {}, readStart).length, 0);

sandbox.__rows = winterDates.map(d => row(WINTER, d)).concat([row(NEW, winterDates[0])]);
check('a new title already on the table is not new',
  detectRenamedPrograms(null, [group(NEW, winterDates)], stateOf(sandbox.__rows), {}, readStart).length, 0);

sandbox.__rows = winterDates.map(d => row(WINTER, d));
check('one old title claimed by two new titles refuses',
  detectRenamedPrograms(null, [group(NEW, winterDates), group('Other Friday Class', winterDates)],
    stateOf(sandbox.__rows), {}, readStart).length, 0);

check('a group that takes registration is not asked',
  detectRenamedPrograms(null, [group(NEW, winterDates, { noReg: false })], stateOf(sandbox.__rows), {}, readStart).length, 0);

// --- The roster holds a person once ---------------------------------------------------
const cmap = getIndexMap(HEADERS.Club_Members);
function member(club, name) {
  const r = new Array(HEADERS.Club_Members.length).fill('');
  r[cmap['Club']] = club; r[cmap['Location']] = 'Ashbridge'; r[cmap['Name']] = name;
  r[cmap['Person_Type']] = 'Attendee'; r[cmap['Club_Key']] = computeClubKey(club, 'Ashbridge', false);
  return r;
}
sandbox.__club = [member(WINTER, 'Leah Winikur'), member(SPRING, 'Leah Winikur'), member(SPRING, 'Terry Russell')];
renameClubRosterKeys({ getSheetByName: () => ({}) }, [
  { oldTitle: WINTER, newTitle: NEW }, { oldTitle: SPRING, newTitle: NEW }]);
const newKey = computeClubKey(NEW, 'Ashbridge', false);
const onNew = (sandbox.__clubWritten || []).filter(r => r[cmap['Club_Key']] === newKey).map(r => r[cmap['Name']]).sort();
check('each regular is on the new roster once', onNew, ['Leah Winikur', 'Terry Russell']);

if (failures > 0) {
  console.log(`\n${failures} failure(s)`);
  process.exit(1);
}
console.log('\nAll formless rename checks passed.');
