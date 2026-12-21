// AN ART CLUB MEMBER IS BOOKED ON EVERY ART PROGRAM, ON THE DAYS THEY PICKED
// (section 99zzw, through the club catch-up in 41).
//
// Pinned: a bundled session is also filed under its bundle's club key, so a
// member of "Art Club" is booked whatever each program is called; Days narrows
// it to the weekdays they chose and blank means every day; a row typed by hand
// with no hidden key still books; a program outside the bundle is never
// touched; and a program's own club keeps booking as it did.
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
this.applyClubRosterCatchup = applyClubRosterCatchup;
this.computeClubKey = computeClubKey;
this.takeImportLedgerEntries = takeImportLedgerEntries;
this.setSessionRows = function (rows) { getSectionedRows = function () { return rows; }; };
this.setMembers = function (rows) { readClubMemberRows = function () { return rows; }; };
__formBundleRulesCache = [{ name: 'Art Programs', location: 'Ashbridge', clubName: 'Art Club',
  words: ['art workshop', 'art inspiration', 'watercolor'] }];
getSharedFormIdSet = function () { return new Set(); };
SpreadsheetApp.getActiveSpreadsheet = function () { return { getSheetByName: function () { return {}; }, getSpreadsheetTimeZone: function () { return 'America/New_York'; } }; };
readLedgerEntries = function () { return []; };
getRegistrantTombstone = function () { return null; };
computeOrderAheadFlag = function () { return ''; };
canonicalMemberName = function (n) { return n; };
`, sandbox, { filename: 'program.gs' });

const { HEADERS, getIndexMap, buildRegistryIndex, applyClubRosterCatchup, computeClubKey,
  takeImportLedgerEntries, setSessionRows, setMembers } = sandbox;

let failures = 0;
function check(label, got, expected) {
  const a = JSON.stringify(got);
  const b = JSON.stringify(expected);
  if (a === b) { console.log(`ok   ${label}`); return; }
  failures++;
  console.log(`FAIL ${label}\n  got      ${a}\n  expected ${b}`);
}

const smap = getIndexMap(HEADERS.All_Program_Sessions);
function sessionRow(title, date, eventId, extra) {
  const r = new Array(HEADERS.All_Program_Sessions.length).fill('');
  r[smap['Form_ID']] = 'BUNDLE';
  r[smap['Event_Date']] = date;
  r[smap['Location']] = 'Ashbridge';
  r[smap['Clean_Title']] = title;
  r[smap['Event_ID']] = eventId;
  Object.keys(extra || {}).forEach(k => { r[smap[k]] = extra[k]; });
  return r;
}
// The next Monday and Friday at least a week out, local time.
function next(weekday) {
  const d = new Date();
  d.setDate(d.getDate() + 7);
  while (d.getDay() !== weekday) d.setDate(d.getDate() + 1);
  d.setHours(13, 0, 0, 0);
  return d;
}
const mon = next(1), fri = next(5);
setSessionRows([
  sessionRow('Art Inspiration with Jane Shafter', mon, 'mon-art', { Club: true }),
  sessionRow('Art Workshop - Zentangle', fri, 'fri-art'),
  sessionRow('Watercolor Class with Carol Kardon', new Date(fri.getTime() + 7 * 864e5), 'fri-water'),
  sessionRow('Chess Instruction', fri, 'fri-chess', { Form_ID: 'CHESS' })
]);
const index = buildRegistryIndex({});

const cmap = getIndexMap(HEADERS.Club_Members);
function member(name, fields) {
  const r = new Array(HEADERS.Club_Members.length).fill('');
  r[cmap['Name']] = name;
  r[cmap['Person_Type']] = 'Attendee';
  r[cmap['Active']] = true;
  r[cmap['Lunch']] = 'No Lunch';
  Object.keys(fields).forEach(k => { r[cmap[k]] = fields[k]; });
  return r;
}
setMembers([
  member('Fri Only', { Club: 'Art Club', Location: 'Ashbridge', Days: 'Fridays' }), // typed by hand, no key
  member('Every Day', { Club_Key: computeClubKey('Art Club', 'Ashbridge', false), Club: 'Art Club', Location: 'Ashbridge' }),
  member('Jane Regular', { Club_Key: computeClubKey('Art Inspiration with Jane Shafter', 'Ashbridge', false) })
]);

const newRows = [];
applyClubRosterCatchup(index, new Set(), new Map(), 3, newRows);
takeImportLedgerEntries();
const rmap = getIndexMap(HEADERS.All_Registrants);
const booked = name => newRows.filter(r => r[rmap['Name']] === name).map(r => r[rmap['Event_ID']]).sort();

check('a Fridays member is booked on the Friday art programs only', booked('Fri Only'), ['fri-art', 'fri-water']);
check('a member with no days is booked on every art program', booked('Every Day'), ['fri-art', 'fri-water', 'mon-art']);
check('nobody from the Art Club is put in chess', newRows.some(r => r[rmap['Event_ID']] === 'fri-chess'), false);
check("Jane's own club still books its Monday", booked('Jane Regular'), ['mon-art']);

if (failures) {
  console.log(`\n${failures} failure(s)`);
  process.exit(1);
}
console.log('\nall Art Club checks passed');
