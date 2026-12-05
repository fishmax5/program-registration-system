// THE NHSC METRICS FILE (99zzo): a separate spreadsheet, rewritten nightly.
//
// Pinned here are the counting fixes the file exists for, each one a number
// the old Metrics tab got wrong on the live workbook:
//
//   • a session counts as HELD only once its date has passed, and not when it
//     was called off — "this month so far" never counts tomorrow;
//   • unique people are counted ONCE per period, not summed across months;
//   • the attendance rate is asked only of sessions where attendance was
//     taken, and a session nobody marked is not a room of no-shows;
//   • "not tracked" stands where nothing was recorded, never a 0;
//   • program spellings listed in Also_Known_As are one program;
//   • typed Manual_Entry months count, and add up into All buildings;
//   • the file holds no names: Person_ID is scrambled, stable, one per person.
//
// And the writer: one header row, old cells blanked rather than cleared,
// Manual_Entry never rewritten.
const vm = require('vm');
const crypto = require('crypto');

const src = require('./helpers/source').readSource();

const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
  'August', 'September', 'October', 'November', 'December'];

const props = {};
const sandbox = {
  console: { log: () => {} },
  Utilities: {
    formatDate: (date, tz, pattern) => {
      const p = n => String(n).padStart(2, '0');
      if (pattern === 'yyyy-MM-dd') return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
      if (pattern === 'yyyy-MM') return `${date.getFullYear()}-${p(date.getMonth() + 1)}`;
      if (pattern === 'MMMM yyyy') return `${MONTHS_LONG[date.getMonth()]} ${date.getFullYear()}`;
      return date.toISOString();
    },
    computeDigest: (alg, text) => Array.from(crypto.createHash('sha256').update(String(text)).digest())
      .map(b => (b > 127 ? b - 256 : b)), // signed bytes, as Apps Script returns them
    DigestAlgorithm: { SHA_256: 'SHA_256', MD5: 'MD5' },
    Charset: { UTF_8: 'UTF-8' },
    getUuid: () => 'salt-1',
    sleep: () => {}
  },
  PropertiesService: { getScriptProperties: () => ({
    getProperty: k => (k in props ? props[k] : null), setProperty: (k, v) => { props[k] = v; },
    deleteProperty: k => { delete props[k]; } }) },
  SpreadsheetApp: {
    getActiveSpreadsheet: () => ({ getSheetByName: () => null, getSpreadsheetTimeZone: () => 'America/New_York' }),
    WrapStrategy: {}
  },
  FormApp: { ItemType: {} }, CalendarApp: {}, DriveApp: {}, HtmlService: {}, LockService: {},
  Session: { getScriptTimeZone: () => 'America/New_York', getEffectiveUser: () => ({ getEmail: () => 'a@b.c' }) },
  ScriptApp: {}, MailApp: {}, DocumentApp: {}, UrlFetchApp: {}, Calendar: {}
};
vm.createContext(sandbox);
vm.runInContext(src + `
;this.HEADERS = HEADERS;
this.getIndexMap = getIndexMap;
this.collectMetricsFileFacts = collectMetricsFileFacts;
this.buildMetricsFileTables = buildMetricsFileTables;
this.parseMetricsManualEntries = parseMetricsManualEntries;
this.metricsFilePersonId_ = metricsFilePersonId_;
this.writeMetricsFileTab_ = writeMetricsFileTab_;
this.readMetricsManualEntryTab_ = readMetricsManualEntryTab_;
this.makeLunchOnlyEventId = makeLunchOnlyEventId;
this.programAliasLookupKey_ = programAliasLookupKey_;
this.METRICS_FILE_HEADERS = METRICS_FILE_HEADERS;
this.METRICS_FILE_HANDLER = METRICS_FILE_HANDLER;
this.CANCELLED_SESSION_STATUS = CANCELLED_SESSION_STATUS;
`, sandbox, { filename: 'program.gs' });
sandbox.log = () => {};

let failures = 0;
function check(name, actual, expected) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) { failures++; console.log(`FAIL ${name}\n  got      ${a}\n  expected ${e}`); }
  else console.log(`ok   ${name}`);
}

const sH = sandbox.HEADERS.All_Program_Sessions;
const rH = sandbox.HEADERS.All_Registrants;
const sMap = sandbox.getIndexMap(sH);
const rMap = sandbox.getIndexMap(rH);
const d = (y, m, day) => new Date(y, m - 1, day);

function session(o) {
  const row = sH.map(() => '');
  row[sMap.Event_Date] = o.date;
  row[sMap.Clean_Title] = o.title;
  row[sMap.Location] = o.loc;
  row[sMap.Event_ID] = o.id;
  if (o.status) row[sMap.Status] = o.status;
  return row;
}
function reg(o) {
  const row = rH.map(() => '');
  row[rMap.Event_Date] = o.date;
  row[rMap.Event] = o.title;
  row[rMap.Location] = o.loc;
  row[rMap.Event_ID] = o.id;
  row[rMap.Name] = o.name;
  row[rMap.Program_Status] = o.status || 'Active';
  row[rMap.Attended] = o.attended ? true : '';
  row[rMap.Lunch_Served] = o.served ? true : '';
  return row;
}

const NOW = d(2026, 12, 5);
const lunchId = sandbox.makeLunchOnlyEventId('2026-11-10', 'Ashbridge');
const sessionRows = [
  // November, Ashbridge: yoga twice (once under its old name), attendance taken once.
  session({ date: d(2026, 11, 3), title: 'Mat Yoga', loc: 'Ashbridge', id: 'y1' }),
  session({ date: d(2026, 11, 10), title: 'Gentle Mat Yoga', loc: 'Ashbridge', id: 'y2' }),
  session({ date: d(2026, 11, 10), title: 'Lunch', loc: 'Ashbridge', id: lunchId }),
  // A session called off: never held.
  session({ date: d(2026, 11, 17), title: 'Mat Yoga', loc: 'Ashbridge', id: 'y3', status: sandbox.CANCELLED_SESSION_STATUS }),
  // December: one held (Dec 2), one tomorrow and later (not held).
  session({ date: d(2026, 12, 2), title: 'Bingo', loc: 'Narberth', id: 'b1' }),
  session({ date: d(2026, 12, 9), title: 'Bingo', loc: 'Narberth', id: 'b2' }),
  // Today: upcoming, not held.
  session({ date: d(2026, 12, 5), title: 'Mat Yoga', loc: 'Ashbridge', id: 'y4' })
];
const registrantRows = [
  reg({ date: d(2026, 11, 3), title: 'Mat Yoga', loc: 'Ashbridge', id: 'y1', name: 'Ann Lee', attended: true }),
  reg({ date: d(2026, 11, 3), title: 'Mat Yoga', loc: 'Ashbridge', id: 'y1', name: 'Bob Roy' }),
  // Not taken at y2: Ann and Bob are NOT no-shows.
  reg({ date: d(2026, 11, 10), title: 'Gentle Mat Yoga', loc: 'Ashbridge', id: 'y2', name: 'ann lee' }),
  reg({ date: d(2026, 11, 10), title: 'Gentle Mat Yoga', loc: 'Ashbridge', id: 'y2', name: 'Bob Roy' }),
  reg({ date: d(2026, 11, 10), title: 'Lunch', loc: 'Ashbridge', id: lunchId, name: 'Cy Fox', served: true }),
  reg({ date: d(2026, 11, 17), title: 'Mat Yoga', loc: 'Ashbridge', id: 'y3', name: 'Ann Lee' }),
  // Ann again in December, at the other building: one person all time.
  reg({ date: d(2026, 12, 2), title: 'Bingo', loc: 'Narberth', id: 'b1', name: 'Ann Lee', attended: true }),
  reg({ date: d(2026, 12, 2), title: 'Bingo', loc: 'Narberth', id: 'b1', name: 'Dee Kim', status: 'Cancelled' }),
  reg({ date: d(2026, 12, 9), title: 'Bingo', loc: 'Narberth', id: 'b2', name: 'Dee Kim' }),
  reg({ date: d(2026, 12, 9), title: 'Bingo', loc: 'Narberth', id: 'b2', name: 'Eve Ng', status: 'Waitlisted' }),
  reg({ date: d(2026, 12, 5), title: 'Mat Yoga', loc: 'Ashbridge', id: 'y4', name: 'Bob Roy' })
];
const aliasIndex = { aliases: { [sandbox.programAliasLookupKey_('Gentle Mat Yoga', 'Ashbridge')]: 'Mat Yoga' }, ambiguous: [] };

const facts = sandbox.collectMetricsFileFacts({
  sessionRows, sessionMap: sMap, registrantRows, registrantMap: rMap, aliasIndex,
  volunteerVisits: [{ dateKey: '2026-11-20', location: 'Narberth', hours: 2.5 }]
}, NOW);
const manual = sandbox.parseMetricsManualEntries([
  ['Month', 'Building', 'Sessions_Held', 'Attended', 'Unique_People', 'Meals_Served', 'Volunteer_Hours', 'Source', 'Notes'],
  ['2026-08', 'Ashbridge', 20, 180, 60, '', '', 'paper', ''],
  [d(2026, 8, 1), 'Narberth', 30, 250, 90, 400, '', 'CoPilot', ''],
  ['', 'Narberth', 5, '', '', '', '', '', 'no month: ignored'],
  ['2026-09', 'Narberth', '', '', '', '', '', '', 'nothing typed: ignored']
]);
check('manual entry: two readable rows', manual.map(m => `${m.monthKey}|${m.building}`), ['2026-08|Ashbridge', '2026-08|Narberth']);

const tables = sandbox.buildMetricsFileTables(facts, manual, NOW, key => sandbox.metricsFilePersonId_(key, 'salt'));
const H = sandbox.METRICS_FILE_HEADERS;
const objects = (name, rows) => rows.map(r => {
  const o = {};
  H[name].forEach((h, i) => { o[h] = r[i]; });
  return o;
});
const summary = objects('Summary', tables.Summary);
const monthly = objects('Monthly', tables.Monthly);
const programs = objects('Programs', tables.Programs);
const upcoming = objects('Upcoming', tables.Upcoming);
const visits = objects('Visits', tables.Visits);
const sessions = objects('Sessions', tables.Sessions);
const key = o => `${o.Month && typeof o.Month.getMonth === 'function' ? o.Month.getMonth() + 1 : o.Month}|${o.Building}`;
const row = (list, pred) => list.find(pred) || {};

// --- Held only. ---
check('held sessions: y1, y2, lunch, b1 (not the cancelled one, not today or later)',
  sessions.map(s => `${s.Program}@${s.Building}`), ['Mat Yoga@Ashbridge', 'Lunch@Ashbridge', 'Mat Yoga@Ashbridge', 'Bingo@Narberth']);
const thisMonth = row(summary, s => s.Period === 'This month so far' && s.Building === 'All buildings');
check('this month so far counts Dec 2 only', [thisMonth.Sessions_Held, thisMonth.Registrations], [1, 1]);

// --- Unique people once per period. ---
const allTime = row(summary, s => s.Period === 'All time' && s.Building === 'All buildings');
check('all time: Ann, Bob, Cy are three people (not 4 by adding months)', allTime.Unique_People, 3);
check('all time new people', allTime.New_People, 3);
check('all time people counted from Nov 3', allTime.People_Counted_From.getDate(), 3);
check('all time data from the typed August', [allTime.Data_From.getMonth() + 1, allTime.Data_From.getDate()], [8, 1]);
check('all time sessions add typed months (20 + 30 + 2 + 1)', allTime.Sessions_Held, 53);

// --- Attendance only where taken. ---
const novAsh = row(monthly, m => key(m) === '11|Ashbridge');
check('Nov Ashbridge: taken at 1 session, 2 there, 1 attended, 50%',
  [novAsh.Sessions_With_Attendance, novAsh.Registered_At_Those_Sessions, novAsh.Attended, novAsh.Attendance_Rate],
  [1, 2, 1, 0.5]);
check('Nov Ashbridge: aliases merged into one program', novAsh.Programs_Run, 1);
check('Nov Ashbridge: meals served counted', novAsh.Meals_Served, 1);
check('Nov Ashbridge: no volunteer hours → not tracked', novAsh.Volunteer_Hours, 'not tracked');
const novNar = row(monthly, m => key(m) === '11|Narberth');
check('Nov Narberth: only volunteers → hours, no meals tracked', [novNar.Volunteer_Hours, novNar.Meals_Served, novNar.Attendance_Rate],
  [2.5, 'not tracked', 'not tracked']);

// --- Typed months. ---
const augAll = row(monthly, m => key(m) === '8|All buildings');
check('Aug All buildings adds the typed rows', [augAll.Sessions_Held, augAll.Attended, augAll.Unique_People, augAll.Meals_Served],
  [50, 430, 150, 400]);
check('Aug is typed, registrations not tracked', [augAll.Source, augAll.Registrations], ['typed', 'not tracked']);
const augAsh = row(monthly, m => key(m) === '8|Ashbridge');
check('Aug Ashbridge meals not typed → not tracked', augAsh.Meals_Served, 'not tracked');

// --- Programs. ---
const yoga = row(programs, p => p.Program === 'Mat Yoga' && p.Building === 'Ashbridge');
check('Mat Yoga: 2 held, next today, old title listed', [yoga.Sessions_Held, yoga.Next_Session.getDate(), yoga.Titles_Merged],
  [2, 5, 'Gentle Mat Yoga']);
check('Lunch is its own kind', row(programs, p => p.Program === 'Lunch').Kind, 'Lunch');

// --- Upcoming. ---
const decNar = row(upcoming, u => key(u) === '12|Narberth');
check('Dec Narberth upcoming: one session, Dee signed up, Eve waitlisted',
  [decNar.Sessions_Scheduled, decNar.Registrations_So_Far, decNar.Waitlisted], [1, 1, 1]);
check('Dec All upcoming includes today\'s yoga', row(upcoming, u => key(u) === '12|All buildings').Sessions_Scheduled, 2);

// --- No names, stable ids. ---
const flat = JSON.stringify(Object.keys(tables).filter(k => k !== 'About').map(k => tables[k]));
check('no name appears anywhere in the file', /\b(ann|lee|bob|roy|cy|fox|dee|kim|eve|ng)\b/i.test(flat), false);
const annIds = visits.filter(v => v.Program !== 'Lunch' && v.Attended === 1).map(v => v.Person_ID);
check('Ann has one id across buildings', annIds.length === 2 && annIds[0] === annIds[1] && /^P-[0-9a-f]{12}$/.test(annIds[0]), true);
check('untaken session: Attended blank, Attendance_Taken 0',
  visits.filter(v => v.Attendance_Taken === 0 && v.Kind === 'Program').map(v => v.Attended), ['', '']);

// --- The writer. ---
function fakeSheet(name, values) {
  const s = { name, values: values || [], frozen: 0, maxRows: 1000, maxCols: 26, formats: null };
  s.getName = () => name;
  s.getLastRow = () => s.values.length;
  s.getLastColumn = () => s.values.reduce((m, r) => Math.max(m, r.length), 0);
  s.getMaxRows = () => s.maxRows;
  s.getMaxColumns = () => s.maxCols;
  s.getRange = (r, c) => {
    const range = {
      setValues: grid => {
        for (let i = 0; i < grid.length; i++) {
          s.values[r - 1 + i] = s.values[r - 1 + i] || [];
          grid[i].forEach((v, j) => { s.values[r - 1 + i][c - 1 + j] = v; });
        }
        return range;
      },
      setNumberFormats: f => { s.formats = f; return range; },
      setFontWeight: () => range,
      getValues: () => s.values
    };
    return range;
  };
  s.getDataRange = () => ({ getValues: () => s.values });
  s.setFrozenRows = n => { s.frozen = n; };
  s.insertRowsAfter = () => {}; s.insertColumnsAfter = () => {};
  return s;
}
const sheets = { Monthly: fakeSheet('Monthly', [['old'], ['x', 'y'], ['z']]) };
const ss = {
  getSheetByName: n => sheets[n] || null,
  getSheets: () => Object.keys(sheets).map(n => sheets[n]),
  insertSheet: n => (sheets[n] = fakeSheet(n))
};
sandbox.writeMetricsFileTab_(ss, 'Monthly', [tables.Monthly[0]]);
check('rewrite: header, one row, old third row blanked',
  [sheets.Monthly.values[0][0], sheets.Monthly.values[2].every(v => v === '')], ['Month', true]);
sandbox.writeMetricsFileTab_(ss, 'Visits', tables.Visits);
check('new tab: header row frozen', sheets.Visits.frozen, 1);
check('formats: one row per data row, Date formatted', [sheets.Visits.formats.length, sheets.Visits.formats[0][0]],
  [tables.Visits.length, 'yyyy-mm-dd']);
check('Manual_Entry made with its header and nothing typed', sandbox.readMetricsManualEntryTab_(ss), []);
check('Manual_Entry header', sheets.Manual_Entry.values[0], H.Manual_Entry);
sheets.Manual_Entry.values.push(['2026-07', 'Ashbridge', 3]);
check('Manual_Entry read back, not rewritten', sandbox.readMetricsManualEntryTab_(ss).length, 1);
check('nightly handler name', sandbox.METRICS_FILE_HANDLER, 'writeMetricsFileNightly');

if (failures) { console.log(`\n${failures} failure(s)`); process.exit(1); }
console.log('\nall metrics file checks passed');
