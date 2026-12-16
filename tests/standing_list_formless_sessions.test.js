// A STANDING LIST KEEPS BOOKING WHEN THE PROGRAM HAS NO FORM.
//
// An invitation-only class tagged [No Registration] has its form taken down,
// and every date the sync writes after that carries no Form_ID. The club
// catch-up took its sessions from buildRegistryIndex(), which skips rows with
// no Form_ID, so the standing list booked nobody into those dates. Pinned:
// buildFormlessSessionEntries() returns them with the same program key as a
// form's session, the catch-up books active members into them, past dates
// and appointment programs are still skipped, a session in both lists is
// booked once, and the form index itself is unchanged.
const vm = require('vm');
const src = require('./helpers/source').readSource();

let uuidN = 0;
const sandbox = {
  console: { log: () => {} },
  Utilities: {
    formatDate: (date, tz, pattern) => {
      const p = n => String(n).padStart(2, '0');
      if (pattern === 'yyyy-MM-dd') return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
      return `${date.getMonth() + 1}/${date.getDate()}/${date.getFullYear()}`;
    },
    getUuid: () => `uuid-${++uuidN}`,
    sleep: () => {}
  },
  PropertiesService: { getScriptProperties: () => ({ getProperty: () => null, setProperty: () => {}, deleteProperty: () => {} }) },
  SpreadsheetApp: { getActiveSpreadsheet: () => null, getActive: () => ({ getSheetByName: () => ({}) }) },
  FormApp: { ItemType: {} }, CalendarApp: {}, DriveApp: {}, HtmlService: {}, LockService: {},
  Session: { getScriptTimeZone: () => 'America/New_York', getEffectiveUser: () => ({ getEmail: () => 'desk@centre.org' }) },
  ScriptApp: {}, MailApp: {}, DocumentApp: {}, UrlFetchApp: {}, Calendar: {}
};
vm.createContext(sandbox);
vm.runInContext(src + `
;this.HEADERS = HEADERS;
this.getIndexMap = getIndexMap;
this.buildRegistryIndex = buildRegistryIndex;
this.buildFormlessSessionEntries = buildFormlessSessionEntries;
this.applyClubRosterCatchup = applyClubRosterCatchup;
this.computeClubKey = computeClubKey;
this.takeImportLedgerEntries = takeImportLedgerEntries;
this.setSessionRows = function (rows) { getSectionedRows = function () { return rows; }; };
this.setMembers = function (rows) { readClubMemberRows = function () { return rows; }; };
getSharedFormIdSet = function () { return new Set(); };
SpreadsheetApp.getActiveSpreadsheet = function () { return { getSheetByName: function () { return {}; }, getSpreadsheetTimeZone: function () { return 'America/New_York'; } }; };
readLedgerEntries = function () { return []; };
getRegistrantTombstone = function () { return null; };
computeOrderAheadFlag = function () { return ''; };
canonicalMemberName = function (n) { return n; };
`, sandbox, { filename: 'program.gs' });

const { HEADERS, getIndexMap, buildRegistryIndex, buildFormlessSessionEntries, applyClubRosterCatchup,
  computeClubKey, takeImportLedgerEntries, setSessionRows, setMembers } = sandbox;

let failures = 0;
function check(label, got, expected) {
  const a = JSON.stringify(got);
  const b = JSON.stringify(expected);
  if (a === b) { console.log(`ok   ${label}`); return; }
  failures++;
  console.log(`FAIL ${label}\n  got      ${a}\n  expected ${b}`);
}

const TITLE = "T'ai Chi Friday";
const smap = getIndexMap(HEADERS.All_Program_Sessions);
function sessionRow(formId, date, eventId, extra) {
  const r = new Array(HEADERS.All_Program_Sessions.length).fill('');
  r[smap['Form_ID']] = formId;
  r[smap['Event_Date']] = date;
  r[smap['Location']] = 'Ashbridge';
  r[smap['Clean_Title']] = TITLE;
  r[smap['Event_ID']] = eventId;
  Object.keys(extra || {}).forEach(k => { r[smap[k]] = extra[k]; });
  return r;
}

const today = new Date();
const day = n => new Date(today.getFullYear(), today.getMonth(), today.getDate() + n, 10, 30);
const past = day(-7), withForm = day(7), noForm1 = day(80), noForm2 = day(87);

setSessionRows([
  sessionRow('F1', past, 'a|fri|past'),
  sessionRow('F1', withForm, 'a|fri|1'),
  sessionRow('', noForm1, 'a|fri|2'),
  sessionRow('', noForm2, 'a|fri|3'),
  sessionRow('', day(-14), 'a|fri|old'),
  // the same session again with no form, e.g. a duplicate row
  sessionRow('', withForm, 'a|fri|1'),
  // an appointment program with no form is never a standing booking
  sessionRow('', noForm1, 'a|wills|2', { Clean_Title: 'Low Cost Wills', Personalized_Assistance: true })
]);

const index = buildRegistryIndex({});
check('the form index still holds only sessions with a form',
  Object.keys(index).map(k => index[k].eventId).sort(), ['a|fri|1', 'a|fri|past']);

const formless = buildFormlessSessionEntries({});
check('the form-less list holds the sessions with no form, once each',
  formless.map(e => e.eventId), ['a|fri|2', 'a|fri|3', 'a|fri|old', 'a|fri|1', 'a|wills|2']);
const key = computeClubKey(TITLE, 'Ashbridge', false);
check('a form-less session carries the same program key as a form session',
  formless[0].programKey, index[Object.keys(index).find(k => index[k].eventId === 'a|fri|1')].programKey);
check('...which is the program key', formless[0].programKey, key);
check('...and an empty form id', formless[0].formId, '');

const cmap = getIndexMap(HEADERS.Club_Members);
function member(name, active) {
  const r = new Array(HEADERS.Club_Members.length).fill('');
  r[cmap['Club_Key']] = key;
  r[cmap['Name']] = name;
  r[cmap['Person_Type']] = 'Attendee';
  r[cmap['Active']] = active;
  r[cmap['Lunch']] = 'No Lunch';
  return r;
}
setMembers([member('Leah Winikur', true), member('Gone Person', false)]);

function run(withFormless) {
  const newRows = [];
  const n = applyClubRosterCatchup(index, new Set(), new Map(), 3, newRows,
    withFormless ? formless : undefined);
  takeImportLedgerEntries();
  const rmap = getIndexMap(HEADERS.All_Registrants);
  return { n, ids: newRows.map(r => r[rmap['Event_ID']]).sort(), rows: newRows, rmap };
}

const before = run(false);
check('without the form-less list, only the dated form session is booked (the old behavior)',
  before.ids, ['a|fri|1']);

const after = run(true);
check('with it, the active member is booked into every upcoming session, form or not',
  after.ids, ['a|fri|1', 'a|fri|2', 'a|fri|3']);
check('...the inactive member into none',
  after.rows.every(r => r[after.rmap['Name']] === 'Leah Winikur'), true);
check('...as Active', after.rows.map(r => r[after.rmap['Program_Status']]), ['Active', 'Active', 'Active']);
check('...from the standing list', after.rows.every(r => r[after.rmap['Form_Source']] === 'Standing list'), true);

if (failures) {
  console.log(`\n${failures} failure(s)`);
  process.exit(1);
}
console.log('\nall standing-list form-less session checks passed');
