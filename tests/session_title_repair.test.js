// A SESSION ROW'S TITLE, PUT BACK FROM ITS OWN Event_ID (99zzs_session_title_repair.gs).
//
// THE FAILURE THIS FILE GUARDS: on 2026-12-14 the Dec 14 Bingocise row on
// All_Program_Sessions read "Line Dancing w/ IBX" and the Line Dancing row under
// it read nothing, so the door app refused a Bingocise walk-in ("Couldn't find
// any session of "Bingocise" at Ashbridge"). Pinned here:
//
//   1. Both titles are put back from their Event_IDs, and healthy rows are not
//      touched.
//   2. A row no title on its calendar matches is left alone and reported, not
//      guessed at.
//   3. Lunch-only rows are skipped (their ids are not calendar digests).
//   4. The walk-in lookup finds the session by its Event_ID when the title cell
//      is wrong, and only for a named date.
//   5. renderProgramDashboard runs the repair before the table is drawn.
const vm = require('vm');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const src = require('./helpers/source').readSource();

const NOW = new Date(2026, 11, 15, 9, 0, 0); // Tue 15 Dec 2026
const RealDate = Date;

const world = { rows: [], ss: null };
const sandbox = {
  console: { log: () => {} },
  Date: class extends RealDate {
    constructor(...args) { super(...(args.length ? args : [NOW.getTime()])); }
    static now() { return NOW.getTime(); }
  },
  Utilities: {
    formatDate: (date, tz, pattern) => {
      const p = n => String(n).padStart(2, '0');
      const d = new RealDate(date);
      if (pattern === 'yyyy-MM-dd') return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
      if (pattern === 'h:mm a') {
        const h = d.getHours();
        return `${h % 12 === 0 ? 12 : h % 12}:${p(d.getMinutes())} ${h < 12 ? 'AM' : 'PM'}`;
      }
      return d.toDateString();
    },
    // The real digest, as Apps Script returns it: signed bytes.
    computeDigest: (alg, payload) => Array.from(crypto.createHash('md5').update(payload, 'utf8').digest())
      .map(b => (b > 127 ? b - 256 : b)),
    DigestAlgorithm: { MD5: 'MD5' },
    sleep: () => {}
  },
  PropertiesService: {
    getScriptProperties: () => ({ getProperty: () => null, setProperty: () => {}, deleteProperty: () => {} })
  },
  SpreadsheetApp: {
    getActiveSpreadsheet: () => world.ss,
    getActive: () => null
  },
  LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
  Session: { getScriptTimeZone: () => 'America/New_York', getEffectiveUser: () => ({ getEmail: () => '' }) },
  FormApp: { ItemType: {} }, ScriptApp: {}, CalendarApp: {}, DriveApp: {}, HtmlService: {},
  MailApp: {}, DocumentApp: {}, UrlFetchApp: {}, Calendar: {}, CacheService: {}
};
vm.createContext(sandbox);
vm.runInContext(src + `
;this.restoreSessionTitlesFromEventIds_ = restoreSessionTitlesFromEventIds_;
this.describeRestoredSessionTitles_ = describeRestoredSessionTitles_;
this.findNearestSessionForProgram = findNearestSessionForProgram;
this.computeEventId = computeEventId;
this.makeLunchOnlyEventId = makeLunchOnlyEventId;
this.getIndexMap = getIndexMap;
this.HEADERS = HEADERS;
this.__setHooks = function (hooks) {
  Object.keys(hooks).forEach(function (name) { this[name] = hooks[name]; }, this);
};
`, sandbox, { filename: 'program.gs' });

sandbox.__setHooks({ getSectionedRows: () => world.rows });
// Only after the script has loaded: a top-level read of the spreadsheet's time
// zone takes a null here as "no spreadsheet".
world.ss = { getSheetByName: () => ({ getName: () => 'All_Program_Sessions' }) };

let failures = 0;
function check(label, cond) {
  if (cond) console.log(`  ok   ${label}`);
  else { failures++; console.log(`  FAIL ${label}`); }
}

const headers = sandbox.HEADERS.All_Program_Sessions;
const map = sandbox.getIndexMap(headers);
const ASH = 'ashbridge@group.calendar.google.com';
const key = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function session(title, date, over) {
  const row = new Array(headers.length).fill('');
  row[map['Event_Date']] = date;
  row[map['Location']] = 'Ashbridge';
  row[map['Calendar_Source']] = ASH;
  row[map['Clean_Title']] = title;
  row[map['Event_ID']] = sandbox.computeEventId(ASH, title, key(date));
  Object.keys(over || {}).forEach(h => { row[map[h]] = over[h]; });
  return row;
}

const DEC14 = new RealDate(2026, 11, 14, 13, 0);
const DEC11 = new RealDate(2026, 11, 11, 13, 0);
const NOV16 = new RealDate(2026, 10, 16, 13, 0);

// The workbook as it stood on Dec 15: the Dec 14 titles moved up one row.
function brokenTab() {
  const bingo = session('Bingocise', DEC14);
  const dance = session('Line Dancing w/ IBX', DEC14);
  bingo[map['Clean_Title']] = 'Line Dancing w/ IBX';
  dance[map['Clean_Title']] = '';
  return [
    bingo, dance,
    session('Ashbridge Art in Nature Club', DEC14),
    session('Bingocise', DEC11),
    session('Line Dancing w/ IBX', NOV16)
  ];
}

console.log('1. both titles put back, healthy rows untouched');
{
  const rows = brokenTab();
  const before = rows.slice(2).map(r => r.slice());
  const result = sandbox.restoreSessionTitlesFromEventIds_(rows, map);
  check('Bingocise row restored', rows[0][map['Clean_Title']] === 'Bingocise');
  check('Line Dancing row restored', rows[1][map['Clean_Title']] === 'Line Dancing w/ IBX');
  check('two restored, none unresolved', result.restored.length === 2 && result.unresolved.length === 0);
  check('healthy rows unchanged', JSON.stringify(rows.slice(2)) === JSON.stringify(before));
  const lines = sandbox.describeRestoredSessionTitles_(result);
  check('one ⚠️ line per restored row', lines.length === 2 && lines.every(l => l.startsWith('⚠️')));
  check('the line names both titles', /"Line Dancing w\/ IBX" but is "Bingocise"/.test(lines[0]));
  const again = sandbox.restoreSessionTitlesFromEventIds_(rows, map);
  check('a healthy tab says nothing', sandbox.describeRestoredSessionTitles_(again).length === 0);
}

console.log('2. no matching title: left alone and reported');
{
  const lost = session('Zumba Gold with Rosanna', DEC14);
  lost[map['Clean_Title']] = 'Walking Club';
  const rows = [lost, session('Bingocise', DEC11)];
  const result = sandbox.restoreSessionTitlesFromEventIds_(rows, map);
  check('title kept as it was', rows[0][map['Clean_Title']] === 'Walking Club');
  check('reported as unresolved', result.unresolved.length === 1 && result.restored.length === 0);
  check('the report says it was left', /left as it is/.test(sandbox.describeRestoredSessionTitles_(result)[0]));
}

console.log('3. lunch-only rows skipped');
{
  const lunch = new Array(headers.length).fill('');
  lunch[map['Event_Date']] = DEC14;
  lunch[map['Location']] = 'Narberth';
  lunch[map['Clean_Title']] = 'Lunch @ Narberth — Cheese Lasagna';
  lunch[map['Event_ID']] = sandbox.makeLunchOnlyEventId('2026-12-14', 'Narberth');
  const result = sandbox.restoreSessionTitlesFromEventIds_([lunch], map);
  check('nothing restored or reported', result.restored.length === 0 && result.unresolved.length === 0);
}

console.log('4. the walk-in lookup falls back to the Event_ID');
{
  world.rows = brokenTab();
  const found = sandbox.findNearestSessionForProgram('Bingocise', 'Ashbridge', '2026-12-14');
  check('Dec 14 Bingocise found', !!found && found.eventId === sandbox.computeEventId(ASH, 'Bingocise', '2026-12-14'));
  check('under its own name', !!found && found.title === 'Bingocise');
  const dance = sandbox.findNearestSessionForProgram('Line Dancing w/ IBX', 'Ashbridge', '2026-12-14');
  check('Dec 14 Line Dancing found by its id, not the wrong title on the row above',
    !!dance && dance.eventId === sandbox.computeEventId(ASH, 'Line Dancing w/ IBX', '2026-12-14'));
  const other = sandbox.findNearestSessionForProgram('Bingocise', 'Ashbridge', '2026-12-11');
  check('a healthy date still found by title', !!other && other.dateKey === '2026-12-11');
  world.rows = [world.rows[0]];
  check('no fallback without a date',
    sandbox.findNearestSessionForProgram('Bingocise', 'Ashbridge', '') === null);
}

console.log('5. the render repairs before it draws');
{
  const text = fs.readFileSync(path.join(__dirname, '..', '43_program_dashboard.gs'), 'utf8');
  const repair = text.indexOf('restoreSessionTitlesFromEventIds_(sessionRows, map)');
  const draw = text.indexOf('writeProgramDashboardSheet(sheet, headers, map, sessionRows');
  check('repair runs before the table is written', repair > 0 && draw > repair);
}

if (failures > 0) { console.log(`\n${failures} failure(s)`); process.exit(1); }
console.log('\nall passed');
