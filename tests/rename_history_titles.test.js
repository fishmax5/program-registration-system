// A RENAME ON A FORM THAT HAS HISTORY UNDER ANOTHER NAME (section 22, Dec 2026).
//
// An appointment form is one form for good (`94`), so it collects whatever
// its rows were ever called. Gerry's Tuesday tech form still carried
// September and October rows titled plain "Computer Tech Support", and
// detectRenamedPrograms()'s condition (c) — exactly one other title on the
// form — then refused the rename to "Tech Help w/ Gerry Hebert". A refused
// rename is a triage sweep of every booking on the program.
//
// What is pinned here:
//
//   HISTORY IS SET ASIDE — a title whose rows are ALL dated before the
//   calendar read began, and which is not on the calendar now, no longer
//   counts toward (c); the rename goes ahead and moves only the live title's
//   rows. The history rows keep their old name.
//
//   ONLY ON EVIDENCE — a second title with a row inside the read, or one
//   still live on the calendar, or a row with no readable date, still means
//   two programs, and nothing is renamed.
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
this.setAsideHistoryTitles_ = setAsideHistoryTitles_;
this.HEADERS = HEADERS;
this.getIndexMap = getIndexMap;
this.normalizeNameKey = normalizeNameKey;
this.__rows = [];
this.__live = {};
getSectionedRows = function () { return this.__rows; }.bind(this);
collectLiveTitlesByCalendar = function () { return this.__live; }.bind(this);
resolveFormIdForUnknownGroup = function () { return 'FORM1'; };
isFormBundleForm_ = function () { return false; };
log = function () {};
`, sandbox, { filename: 'program.gs' });

const { detectRenamedPrograms, setAsideHistoryTitles_, HEADERS, getIndexMap, normalizeNameKey } = sandbox;

let failures = 0;
function check(label, got, expected) {
  const a = JSON.stringify(got);
  const b = JSON.stringify(expected);
  if (a === b) { console.log(`ok   ${label}`); return; }
  failures++;
  console.log(`FAIL ${label}\n  got      ${a}\n  expected ${b}`);
}

const map = getIndexMap(HEADERS.All_Program_Sessions);
function row(title, date, id) {
  const r = new Array(HEADERS.All_Program_Sessions.length).fill('');
  r[map['Clean_Title']] = title;
  r[map['Event_Date']] = date;
  r[map['Event_ID']] = id;
  r[map['Form_ID']] = 'FORM1';
  r[map['Calendar_Source']] = 'CAL';
  r[map['Location']] = 'Ashbridge';
  return r;
}

const OLD = 'Computer Tech Support w/ Gerry Hebert';
const NEW = 'Tech Help w/ Gerry Hebert';
const PLAIN = 'Computer Tech Support';
const readStart = new Date(2026, 11, 1);
const group = { groupKey: `CAL::${NEW}::ASSIST`, cleanTitle: NEW };
const existing = { groupFormMap: {} };
const live = titles => ({ CAL: new Set(titles.map(normalizeNameKey)) });

// --- The case that was refused ---------------------------------------------
sandbox.__rows = [
  row(PLAIN, new Date(2026, 8, 3), 'p1'),
  row(PLAIN, new Date(2026, 9, 29), 'p2'),
  row(OLD, new Date(2026, 10, 24), 'g1'),
  row(OLD, new Date(2026, 11, 22), 'g2'),
  row(OLD, new Date(2027, 0, 5), 'g3')
];
sandbox.__live = live([NEW]);
let renames = detectRenamedPrograms(null, [group], existing, {}, readStart);
check('a past-only title no longer blocks the rename', renames.length, 1);
check('the old title is the live program, not the history', renames[0] && renames[0].oldTitle, OLD);
check('only the live title\'s rows move', renames[0] && Object.keys(renames[0].idMap).sort(), ['g1', 'g2', 'g3']);

// --- Still two programs ------------------------------------------------------
sandbox.__rows = [
  row(PLAIN, new Date(2026, 11, 3), 'p1'),     // inside the read
  row(OLD, new Date(2027, 0, 5), 'g3')
];
check('a second title with a row inside the read still refuses',
  detectRenamedPrograms(null, [group], existing, {}, readStart).length, 0);

sandbox.__rows = [
  row(PLAIN, new Date(2026, 8, 3), 'p1'),
  row(OLD, new Date(2027, 0, 5), 'g3')
];
sandbox.__live = live([NEW, PLAIN]);
check('a second title still on the calendar still refuses',
  detectRenamedPrograms(null, [group], existing, {}, readStart).length, 0);

sandbox.__rows = [
  row(PLAIN, '', 'p1'),
  row(OLD, new Date(2027, 0, 5), 'g3')
];
sandbox.__live = live([NEW]);
check('a row with no readable date is not history',
  detectRenamedPrograms(null, [group], existing, {}, readStart).length, 0);

// --- The helper alone ---------------------------------------------------------
const info = { titles: new Set([OLD]), rows: [row(OLD, new Date(2027, 0, 5), 'g3')] };
check('one title is returned untouched', setAsideHistoryTitles_(info, map, readStart, () => false) === info, true);
check('no read start sets nothing aside', setAsideHistoryTitles_(info, map, null, () => false) === info, true);

if (failures > 0) {
  console.log(`\n${failures} failure(s)`);
  process.exit(1);
}
console.log('\nAll rename history title checks passed.');
