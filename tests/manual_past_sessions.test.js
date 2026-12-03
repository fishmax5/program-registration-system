// A PAST SESSION NEVER ON ANY CALENDAR (section 99zzm).
//
// Pinned here: the refusals (title, building, date before today and inside the
// look-back, start time, end after start), the row's shape (MANUAL: Event_ID,
// BLANK Calendar_Source, no form), that `43`'s triage and `84`'s orphan check
// both leave such a row alone, that Bulk keeps a program whose only date is a
// hand-made past one, and that the write finds an existing session rather than
// writing a twin.
const vm = require('vm');
const src = require('./helpers/source').readSource();

const sandbox = {
  console: { log: () => {} },
  Utilities: { formatDate: (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, getUuid: () => 'x', sleep: () => {} },
  PropertiesService: { getScriptProperties: () => ({ getProperty: () => null, setProperty: () => {} }) },
  SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: () => null, getSpreadsheetTimeZone: () => 'America/New_York' }) },
  FormApp: { ItemType: {} }, CalendarApp: {}, DriveApp: {}, HtmlService: {}, LockService: {},
  Session: { getScriptTimeZone: () => 'America/New_York' }, ScriptApp: {}, MailApp: {}, DocumentApp: {}, UrlFetchApp: {}, Calendar: {}
};
vm.createContext(sandbox);
vm.runInContext(src + `
;this.__stub = function (name, fn) { eval(name + ' = fn'); };
`, sandbox, { filename: 'program.gs' });

let failures = 0;
function check(label, got, expected) {
  const a = JSON.stringify(got), b = JSON.stringify(expected);
  if (a === b) { console.log(`ok   ${label}`); return; }
  failures++;
  console.log(`FAIL ${label}\n  got      ${a}\n  expected ${b}`);
}

const keyOf = d => sandbox.formatDateKey(d);
const daysAgo = n => { const d = new Date(); d.setDate(d.getDate() - n); return keyOf(d); };
const today = keyOf(new Date());
const B = ['Ashbridge', 'Narberth'];
const V = a => sandbox.validateManualPastSession_(a, today, B, 120);
const ok = { title: ' Chair  Yoga ', location: 'Narberth', dateKey: daysAgo(3), start: '14:30', end: '15:30' };

// --- refusals ----------------------------------------------------------------
check('a good one', (({ ok, title, startMin, endMin }) => ({ ok, title, startMin, endMin }))(V(ok)),
  { ok: true, title: 'Chair Yoga', startMin: 870, endMin: 930 });
check('no title', V(Object.assign({}, ok, { title: ' ' })).ok, false);
check('unknown building', V(Object.assign({}, ok, { location: 'Mars' })).ok, false);
check('today refused', V(Object.assign({}, ok, { dateKey: today })).ok, false);
check('future refused', V(Object.assign({}, ok, { dateKey: daysAgo(-5) })).ok, false);
check('beyond the look-back refused', V(Object.assign({}, ok, { dateKey: daysAgo(130) })).ok, false);
check('garbage date refused', V(Object.assign({}, ok, { dateKey: '2026-13-45x' })).ok, false);
check('no start refused', V(Object.assign({}, ok, { start: '' })).ok, false);
check('end before start refused', V(Object.assign({}, ok, { end: '14:00' })).ok, false);
check('no end is fine', V(Object.assign({}, ok, { end: '' })).endMin, null);
check('2:30 PM reads like 14:30', sandbox.parseManualSessionTime_('2:30 PM'), 870);
check('12 AM is midnight', sandbox.parseManualSessionTime_('12:00 am'), 0);

// --- the row -----------------------------------------------------------------
const H = sandbox.HEADERS.All_Program_Sessions;
const map = sandbox.getIndexMap(H);
const v = V(ok);
const row = sandbox.buildManualSessionRow_(H, map, v);
check('Event_ID is MANUAL:<date>|<building>|<title>', row[map.Event_ID], `MANUAL:${ok.dateKey}|Narberth|Chair Yoga`);
check('recognized as manual', sandbox.isManualSessionEventId(row[map.Event_ID]), true);
check('calendar ids are not', sandbox.isManualSessionEventId('abc@group|Chair Yoga|2026-01-01'), false);
check('Calendar_Source blank, no form', [row[map.Calendar_Source], row[map.Form_ID], row[map['Calendar_Synced?']]], ['', '', false]);
check("link cell says no registration (repair skips it)", row[map.Form_Response_Link], "— no registration —");
check('start time on the date', [keyOf(row[map.Event_Date]), row[map.Event_Date].getHours(), row[map.Event_Date].getMinutes()], [ok.dateKey, 14, 30]);

// --- nothing cleans it up ----------------------------------------------------
const orphan = sandbox.findOrphanedSessionRows([row], map, ['cal@x']);
check('84 keeps it', [orphan.keep.length, orphan.orphans.length], [1, 0]);

// --- Bulk keeps a program whose only date is a hand-made past one -----------
const choice = { title: 'Chair Yoga', location: 'Narberth', dateKey: ok.dateKey, label: 'Chair Yoga · x', manual: true };
const plain = Object.assign({}, choice, { manual: false });
check('a past-only CALENDAR program is still not offered', sandbox.groupBulkRegistrantPrograms_([plain], null).length, 0);
const listed = sandbox.groupBulkRegistrantPrograms_([choice], null);
check('a manual past session keeps its program on the list',
  [listed.length, listed[0] && listed[0].sessions[0].past, listed[0] && listed[0].sessions[0].manual], [1, true, true]);

// --- the write: a twin is never written ---------------------------------------
let appended = 0;
const existing = H.map(() => '');
existing[map.Event_Date] = sandbox.parseDateKey(ok.dateKey);
existing[map.Location] = 'Narberth';
existing[map.Clean_Title] = 'Chair Yoga';
existing[map.Event_ID] = 'cal@x|Chair Yoga|' + ok.dateKey;
const sheet = { getLastRow: () => 5, getRange: () => ({ setValues: () => { appended++; } }) };
sandbox.__stub('manualSessionBuildings_', () => B);
sandbox.__stub('withScriptLock', (w, fn) => fn());
sandbox.__stub('getOrCreateSheet', () => sheet);
sandbox.__stub('projectSessionRowsOntoTab_', (s, h, rows) => rows);
sandbox.__stub('invalidateSectionedRowsCache', () => {});
sandbox.__stub('renderProgramDashboard', () => {});
sandbox.__stub('bulkProgramForSession_', (loc, title) => ({ key: loc + '|' + title }));
let tabRows = [existing];
sandbox.__stub('getSectionedRowValues', () => tabRows);
let res = sandbox.createManualPastSession(Object.assign({}, ok, { title: 'chair yoga' }));
check('same title, building and day as a calendar session → that one, nothing written',
  [res.ok, res.existing, appended, res.program.key], [true, true, 0, 'Narberth|Chair Yoga']);
tabRows = [];
res = sandbox.createManualPastSession(ok);
check('a new one is written once', [res.ok, res.existing, appended], [true, false, 1]);
res = sandbox.createManualPastSession(Object.assign({}, ok, { dateKey: today }));
check('a refusal writes nothing', [res.ok, appended], [false, 1]);

if (failures) { console.log(`\n${failures} failure(s)`); process.exit(1); }
console.log('\nall passed');
