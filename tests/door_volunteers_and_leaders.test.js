// VOLUNTEERS AT THE DOOR, AND LEADERS ON THE ROSTER (99zzp).
//
// What is pinned here is what a figure the centre reports rests on:
//
//   A VOLUNTEER IS NEVER AN ATTENDEE. The tablet's volunteer sign-in plans one
//   Volunteer_Hours row and nothing else; what they help with is either one of
//   today's programs (role Program Helper) or one of the jobs, and anything
//   else is refused rather than filed under a made-up role.
//
//   A LEADER ON THEIR OWN CLASS IS NOT ATTENDING IT. Matched by name, never by
//   email (couples share one), only on the program and building they lead, and
//   never on a Title_Match guess nobody has confirmed. The metrics loops leave
//   their row out of registrations and attendance, but not out of the meals.
//
//   LEADER HOURS ARE LOGGED ONCE. Only classes that are over and not
//   cancelled; never a class already on the tab for that person; never one
//   logged before (so a row staff deleted stays deleted); one row per class
//   even when the session table holds it twice.
const vm = require('vm');
const src = require('./helpers/source').readSource();

const sandbox = {
  console: { log: () => {} },
  // Local calendar keys, the way the runtime formats them in the script's zone.
  Utilities: {
    formatDate: (d, tz, fmt) => {
      const p = n => String(n).padStart(2, '0');
      const key = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
      return fmt === 'yyyy-MM' ? key.slice(0, 7) : (fmt === 'yyyy-MM-dd' ? key : d.toString());
    },
    sleep: () => {}, getUuid: () => 'uuid'
  },
  PropertiesService: { getScriptProperties: () => ({ getProperty: () => null, setProperty: () => {} }) },
  SpreadsheetApp: { getActiveSpreadsheet: () => null, getActive: () => null },
  FormApp: { ItemType: {} }, CalendarApp: {}, DriveApp: {}, HtmlService: {}, LockService: {},
  Session: { getScriptTimeZone: () => 'America/New_York', getEffectiveUser: () => ({ getEmail: () => 't@e.com' }) },
  ScriptApp: {}, MailApp: {}, DocumentApp: {}, UrlFetchApp: {}, Calendar: {}
};
vm.createContext(sandbox);
vm.runInContext(src + `
;this.DOOR_VOLUNTEER_JOBS = DOOR_VOLUNTEER_JOBS;
this.VOLUNTEER_ROLES = VOLUNTEER_ROLES;
this.DOOR_VOLUNTEER_OPEN_NOTE = DOOR_VOLUNTEER_OPEN_NOTE;
this.planDoorVolunteerSignIn_ = planDoorVolunteerSignIn_;
this.openDoorVolunteerSignIns_ = openDoorVolunteerSignIns_;
this.recentVolunteerNames_ = recentVolunteerNames_;
this.doorVolunteerLoggedBy_ = doorVolunteerLoggedBy_;
this.programLeaderLookup_ = programLeaderLookup_;
this.isProgramLeaderRegistrantRow_ = isProgramLeaderRegistrantRow_;
this.planProgramLeaderHourRows = planProgramLeaderHourRows;
this.programLeaderRowTester = programLeaderRowTester;
this.leaderProgramKey = leaderProgramKey;
this.normalizeNameKey = normalizeNameKey;
this.computeProgramAttendance = computeProgramAttendance;
this.collectMetricsFileFacts = collectMetricsFileFacts;
this.CANCELLED_SESSION_STATUS = CANCELLED_SESSION_STATUS;
this.registrationSyncTailStepIds = () => REGISTRATION_SYNC_TAIL_STEPS.map(s => s.id);
this.HEADERS = HEADERS;
this.getIndexMap = getIndexMap;
`, sandbox, { filename: 'program.gs' });

let failures = 0;
function check(label, got, expected) {
  const a = JSON.stringify(got);
  const b = JSON.stringify(expected);
  if (a === b) { console.log(`ok   ${label}`); return; }
  failures++;
  console.log(`FAIL ${label}\n  got      ${a}\n  expected ${b}`);
}

const S = sandbox;
const d = (y, m, day, h, min) => new Date(y, m - 1, day, h || 0, min || 0);

// --- The vocabulary ----------------------------------------------------------
check('every job offered at the door is spelled as a Volunteer_Hours role',
  S.DOOR_VOLUNTEER_JOBS.filter(job => S.VOLUNTEER_ROLES.indexOf(job) === -1), []);

// --- Signing in at the tablet -------------------------------------------------
const programs = ['Mah Jongg', "T'ai Chi"];
let plan = S.planDoorVolunteerSignIn_({ name: '  Cathy   Ghezzi ', what: 'Mah Jongg', hours: 3, programs, now: d(2026, 12, 7, 9, 58) });
check('a helper in a class: Program Helper, the program, arrival rounded, departure estimated',
  [plan.name, plan.role, plan.program, plan.arrived, plan.departed, plan.hours],
  ['Cathy Ghezzi', 'Program Helper', 'Mah Jongg', '10:00', '13:00', 3]);
plan = S.planDoorVolunteerSignIn_({ name: 'Al Ray', what: 'Front Desk', hours: 99, programs, now: d(2026, 12, 7, 13, 2) });
check('a job is the role, with no program, and an odd hour count falls back to two',
  [plan.role, plan.program, plan.arrived, plan.departed], ['Front Desk', '', '13:00', '15:00']);
plan = S.planDoorVolunteerSignIn_({ name: 'Late Owl', what: 'Other', hours: 6, programs, now: d(2026, 12, 7, 21, 0) });
check('a departure never runs past midnight', [plan.arrived, plan.departed], ['21:00', '23:55']);
check('no name, no row', S.planDoorVolunteerSignIn_({ name: ' ', what: 'Other', programs, now: d(2026, 12, 7, 9) }).error,
  'Type your name first.');
check('a made-up job is refused, not filed', !!S.planDoorVolunteerSignIn_({ name: 'X', what: 'Bingo', programs, now: d(2026, 12, 7, 9) }).error, true);

// --- Who is still signed in -------------------------------------------------------
const vH = S.HEADERS.Volunteer_Hours;
const vMap = S.getIndexMap(vH);
function vrow(o) {
  const row = vH.map(() => '');
  row[vMap.Date] = o.date; row[vMap.Name] = o.name; row[vMap.Role] = o.role || '';
  row[vMap.Program] = o.program || ''; row[vMap.Location] = o.loc || 'Narberth';
  row[vMap.Arrived] = o.arrived || ''; row[vMap.Departed] = o.departed || '';
  row[vMap.Logged_By] = o.by || ''; row[vMap.Staff_Notes] = o.note || ''; row[vMap.Entry_ID] = o.id || '';
  return row;
}
const tablet = S.doorVolunteerLoggedBy_('Narberth');
const rawRows = [
  vrow({ date: d(2026, 12, 7), name: 'Cathy Ghezzi', program: 'Mah Jongg', arrived: '10:00 AM', by: tablet, note: S.DOOR_VOLUNTEER_OPEN_NOTE, id: 'a' }),
  vrow({ date: d(2026, 12, 7), name: 'Al Ray', role: 'Front Desk', arrived: '1:00 PM', by: tablet, note: 'Signed in and out at the tablet.', id: 'b' }),
  vrow({ date: d(2026, 12, 7), name: 'Bea Fox', role: 'Kitchen / Lunch', by: tablet, note: 'staff fixed this one', id: 'c' }),
  vrow({ date: d(2026, 12, 6), name: 'Old Day', role: 'Other', by: tablet, note: S.DOOR_VOLUNTEER_OPEN_NOTE, id: 'd' }),
  vrow({ date: d(2026, 12, 7), name: 'Other Building', role: 'Other', loc: 'Ashbridge', by: S.doorVolunteerLoggedBy_('Ashbridge'), note: S.DOOR_VOLUNTEER_OPEN_NOTE, id: 'e' })
];
check('only today\'s open tablet sign-ins at this building are offered under "Leaving?"',
  S.openDoorVolunteerSignIns_(rawRows, vMap, 'Narberth', '2026-12-07').map(o => [o.name, o.what, o.arrived]),
  [['Cathy Ghezzi', 'Mah Jongg', '10:00 AM']]);

check('the names offered as you type: recent volunteers, once each, A to Z',
  S.recentVolunteerNames_([
    { dateKey: '2026-12-01', nameKey: 'zed', name: 'Zed' },
    { dateKey: '2026-11-01', nameKey: 'amy', name: 'Amy' },
    { dateKey: '2026-11-02', nameKey: 'amy', name: 'amy' },
    { dateKey: '2026-06-01', nameKey: 'gone', name: 'Gone Long Ago' }
  ], '2026-12-07'), ['Amy', 'Zed']);

// --- Who leads what ---------------------------------------------------------------
const nk = name => S.normalizeNameKey(name);
const taiKey = S.leaderProgramKey("T'ai Chi", 'Ashbridge');
const index = {
  [taiKey]: [
    { name: 'Rosie Pressman', emails: ['shared@home.com'], matched: false },
    { name: 'Guess Person', emails: [], matched: true }
  ]
};
const lookup = S.programLeaderLookup_(index, nk);
check('a Title_Match guess is not a leader', lookup[taiKey].names, ['Rosie Pressman']);

const rH = S.HEADERS.All_Registrants;
const rMap = S.getIndexMap(rH);
function reg(o) {
  const row = rH.map(() => '');
  row[rMap.Event_Date] = o.date; row[rMap.Event] = o.title; row[rMap.Location] = o.loc;
  row[rMap.Event_ID] = o.id; row[rMap.Name] = o.name; row[rMap.Email] = o.email || '';
  row[rMap.Program_Status] = o.status || 'Active';
  row[rMap.Attended] = o.attended ? true : '';
  row[rMap.Lunch_Served] = o.served ? true : '';
  return row;
}
const isLeader = (row) => S.isProgramLeaderRegistrantRow_(lookup, row, rMap, nk);
check('the leader on their own class is a leader', isLeader(reg({ title: "T'ai Chi", loc: 'Ashbridge', name: 'rosie  pressman' })), true);
check('...but not on the same class at the other building', isLeader(reg({ title: "T'ai Chi", loc: 'Narberth', name: 'Rosie Pressman' })), false);
check('...nor on a class they only attend', isLeader(reg({ title: 'Mah Jongg', loc: 'Ashbridge', name: 'Rosie Pressman' })), false);
check('a spouse sharing their email still counts as attending',
  isLeader(reg({ title: "T'ai Chi", loc: 'Ashbridge', name: 'Sam Pressman', email: 'shared@home.com' })), false);
check('with no Program_Leaders tab, nobody is a leader', S.programLeaderRowTester()(reg({ title: "T'ai Chi", loc: 'Ashbridge', name: 'Rosie Pressman' }), rMap), false);

// --- The counts leave the leader out ----------------------------------------------
const sH = S.HEADERS.All_Program_Sessions;
const sMap = S.getIndexMap(sH);
function session(o) {
  const row = sH.map(() => '');
  row[sMap.Event_Date] = o.date; row[sMap.Clean_Title] = o.title; row[sMap.Location] = o.loc;
  row[sMap.Event_ID] = o.id;
  if (o.end) row[sMap.Event_End] = o.end;
  if (o.status) row[sMap.Status] = o.status;
  return row;
}
const NOW = d(2026, 12, 7, 8);
const regs = [
  reg({ date: d(2026, 12, 1, 10), title: "T'ai Chi", loc: 'Ashbridge', id: 't1', name: 'Rosie Pressman', attended: true, served: true }),
  reg({ date: d(2026, 12, 1, 10), title: "T'ai Chi", loc: 'Ashbridge', id: 't1', name: 'Ann Lee', attended: true })
];
const attendance = S.computeProgramAttendance({
  registrantRows: regs, registrantMap: rMap, isLeaderRow: isLeader
}, NOW, { startKey: '2026-07-01' });
check('program attendance: the leader is neither registered nor attending',
  [attendance.totals.all.registered, attendance.totals.all.attended], [1, 1]);
const facts = S.collectMetricsFileFacts({
  sessionRows: [session({ date: d(2026, 12, 1, 10), title: "T'ai Chi", loc: 'Ashbridge', id: 't1' })],
  sessionMap: sMap, registrantRows: regs, registrantMap: rMap, isLeaderRow: isLeader, volunteerVisits: []
}, NOW);
check('metrics file: one visit (Ann), and the leader\'s lunch is still a meal',
  [facts.visits.length, facts.meals.length], [1, 1]);

// --- Leader hours -------------------------------------------------------------------
const sessions = [
  // Over, led: logged.
  session({ date: d(2026, 12, 1, 10), end: d(2026, 12, 1, 11, 30), title: "T'ai Chi", loc: 'Ashbridge', id: 't1' }),
  // The same class twice on the table under another Event_ID: still one row.
  session({ date: d(2026, 12, 1, 10), end: d(2026, 12, 1, 11, 30), title: "T'ai Chi", loc: 'Ashbridge', id: 't1b' }),
  // Cancelled: nothing.
  session({ date: d(2026, 12, 2, 10), end: d(2026, 12, 2, 11), title: "T'ai Chi", loc: 'Ashbridge', id: 't2', status: S.CANCELLED_SESSION_STATUS }),
  // Logged before and since deleted: stays deleted.
  session({ date: d(2026, 12, 3, 10), end: d(2026, 12, 3, 11), title: "T'ai Chi", loc: 'Ashbridge', id: 't3' }),
  // Already on the tab, typed by staff: nothing.
  session({ date: d(2026, 12, 4, 10), end: d(2026, 12, 4, 11), title: "T'ai Chi", loc: 'Ashbridge', id: 't4' }),
  // No end time: nothing to count.
  session({ date: d(2026, 12, 5, 10), title: "T'ai Chi", loc: 'Ashbridge', id: 't5' }),
  // Today: not over yet.
  session({ date: d(2026, 12, 7, 10), end: d(2026, 12, 7, 11), title: "T'ai Chi", loc: 'Ashbridge', id: 't7' }),
  // Too long ago.
  session({ date: d(2026, 11, 20, 10), end: d(2026, 11, 20, 11), title: "T'ai Chi", loc: 'Ashbridge', id: 't0' }),
  // A class with no leader.
  session({ date: d(2026, 12, 1, 13), end: d(2026, 12, 1, 15), title: 'Mah Jongg', loc: 'Ashbridge', id: 'm1' })
];
const hoursPlan = S.planProgramLeaderHourRows({
  sessionRows: sessions, sessionMap: sMap, lookup, nameKeyOf: nk,
  visits: [{ dateKey: '2026-12-04', nameKey: 'rosie pressman', program: "T'ai Chi" }],
  logged: { '2026-12-03|t3|rosie pressman': true },
  todayKey: '2026-12-07', lookbackDays: 7
});
check('leader hours: one row, for the one class that is over and not yet credited',
  hoursPlan.rows.map(r => [r.dateKey, r.name, r.program, r.location, r.arrived, r.departed]),
  [['2026-12-01', 'Rosie Pressman', "T'ai Chi", 'Ashbridge', '10:00 AM', '11:30 AM']]);
check('the window starts a week back', hoursPlan.windowFromKey, '2026-11-30');

// --- Wiring ---------------------------------------------------------------------------
const ids = S.registrationSyncTailStepIds();
check('the leader-hours step runs in the hourly tail, before the room check',
  ids.indexOf('leader_hours') !== -1 && ids.indexOf('leader_hours') < ids.indexOf('room_conflicts'), true);

console.log(failures ? `\n${failures} FAILED` : '\nall passed');
if (failures) process.exitCode = 1;
