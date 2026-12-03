// [JOIN: TITLE] (99zzo): tie an event to an existing program or series, on this
// calendar or another building's. Pinned: title and description placement, the
// loose title match, the @ Building scope, that "Club" inside a joined title is
// not read as [Club], and that a joined date takes its series' grouping.
const vm = require('vm');
const fs = require('fs');
const path = require('path');
const src = require('./helpers/source').readSource();

const sandbox = {
  console: { log: () => {} },
  Utilities: { formatDate: (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, getUuid: () => 'x', sleep: () => {}, DigestAlgorithm: { MD5: 'md5' }, computeDigest: (a, s) => Array.from(require('crypto').createHash('md5').update(s).digest()).map(b => (b > 127 ? b - 256 : b)) },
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

let spellings = {};
sandbox.__stub('loadSessionTableTitleSpellings_', () => spellings);
vm.runInContext('__canonicalTitleSpellings = null;', sandbox);
const CM = vm.runInContext('CALENDAR_MAP', sandbox);
spellings = { [sandbox.eventTitleMatchKey('Chair Yoga')]: 'Chair Yoga' };
vm.runInContext('__canonicalTitleSpellings = null;', sandbox);

const t = sandbox.parseEventTitle('Make-up class [Join: chair yoga]');
check('title [Join] files under the existing spelling', t.cleanTitle, 'Chair Yoga');
check('no building named -> own calendar', t.joinCalendarId, null);
const d = sandbox.parseEventTitle('Make-up class', 'Bring a mat. [Join: Chair Yoga @ Narberth]');
check('description [Join] works too', d.cleanTitle, 'Chair Yoga');
const narberth = Object.keys(CM).find(id => CM[id] === 'Narberth');
check('@ Narberth resolves Narberth\'s calendar', d.joinCalendarId, narberth);
check('title bracket beats description', sandbox.parseEventTitle('X [Join: Chair Yoga]', '[Join: Other]').cleanTitle, 'Chair Yoga');
check('a joined title is a tag, not a note', sandbox.isTagOnlyBracket('Join: Book Club @ Zoom'), true);
check('"Club" in a joined title is not [Club]', sandbox.parseSettingsBrackets('[Join: Book Club]').isClub, false);
check('no [Join] leaves the title alone', sandbox.parseEventTitle('Bingo').cleanTitle, 'Bingo');

// Grouping and scope through buildEventGroups.
const zoom = Object.keys(CM).find(id => CM[id] === 'Zoom');
const mkEv = day => ({ getStartTime: () => new Date(2026, 11, day, 10), getEndTime: () => new Date(2026, 11, day, 11), getTitle: () => '', getId: () => 'e' + day });
const series = sandbox.parseEventTitle('Chair Yoga'); series.isFixed = true;
const joined = sandbox.parseEventTitle('Chair Yoga online', '[Join: Chair Yoga @ Narberth]'); joined.isFixed = false;
const sessions = [
  { event: mkEv(8), parsed: series, calendarId: narberth, locationName: 'Narberth' },
  { event: mkEv(15), parsed: joined, calendarId: zoom, locationName: 'Zoom' }
];
sandbox.inheritJoinedGrouping_(sessions);
check('the Zoom date takes the Narberth series\' grouping', joined.isFixed, true);
check('...and groups with it (same scope and title)',
  `${joined.joinCalendarId}::${joined.cleanTitle}`, `${narberth}::${series.cleanTitle}`);
check('its Event_ID stays on its own calendar',
  sandbox.computeEventId(zoom, joined.cleanTitle, '2026-12-15') !== sandbox.computeEventId(narberth, joined.cleanTitle, '2026-12-15'), true);

const reg = sandbox.parseEventTitle('Extra', '[Regular] [Join: Chair Yoga]'); reg.isFixed = false;
sandbox.inheritJoinedGrouping_([{ event: mkEv(8), parsed: series, calendarId: narberth }, { event: mkEv(9), parsed: reg, calendarId: narberth }]);
check('an explicit [Regular] on the joined event is obeyed', reg.isFixed, false);

if (failures) { console.log(`\n${failures} failure(s)`); process.exit(1); }
console.log('\nall joined-event checks passed');
