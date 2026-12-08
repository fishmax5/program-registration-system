// A GUEST CAN SIGN THEMSELVES IN AT THE DOOR (2026-12-08).
//
// readWalkInDay() folds a guest under the member who brought them, so the
// name list shows a party rather than three strangers. But the search box
// finds a guest by name off the member roll, and their sign-in arrives on its
// own. walkInSignIn() used to look only at the top-level cards, so a guest
// came back as nobody: every program they were booked on read as unbooked,
// and an appointment program refuses an unbooked walk-in — nothing written.
// Justina Barrett (Low Cost Wills, a guest of the staff member who booked her)
// and Mrs. Pavloff (Low Cost Wills, John Pavloff's guest) were both this.
//
// Pinned: the guest is found and marked present on their own booking; a
// top-level card of the same name still wins; and a sign-in the workbook
// turned down for a reason (not a busy lock) comes back `refused`, so the
// door mails it at once with the reason instead of retrying for forty minutes.
const vm = require('vm');
const src = require('./helpers/source').readSource();

const sandbox = {
  console: { log: () => {} },
  Utilities: { formatDate: d => d.toISOString().slice(0, 10), sleep: () => {} },
  PropertiesService: { getScriptProperties: () => ({ getProperty: () => null, setProperty: () => {} }) },
  SpreadsheetApp: { getActiveSpreadsheet: () => null }, FormApp: { ItemType: {} },
  CalendarApp: {}, DriveApp: {}, HtmlService: {}, LockService: {},
  Session: { getScriptTimeZone: () => 'America/New_York', getEffectiveUser: () => ({ getEmail: () => 'a@b.c' }) },
  ScriptApp: {}, MailApp: {}, DocumentApp: {}, UrlFetchApp: {}, Calendar: {}, CacheService: {}
};
vm.createContext(sandbox);
vm.runInContext(src + `
;this.walkInSignIn = walkInSignIn;
this.findWalkInDayPerson_ = findWalkInDayPerson_;
checkInPinAccepted = function () { return true; };
isDeskWorkBlocked = function () { return false; };
matchCheckInLocation = function (l) { return l; };
log = function () {};
readWalkInDay = function () { return __day(); };
applyQuickMarkFromDialog = function (a) { return __mark(a); };
`, sandbox, { filename: 'program.gs' });

let fail = 0;
function ok(name, cond) {
  if (cond) console.log('ok   ' + name);
  else { fail++; console.log('FAIL ' + name); }
}

const WILLS = 'Low Cost Wills';
const guest = { name: 'Justina Barrett', key: 'justina barrett', registered: [WILLS], attended: [],
  lunchRegistered: false, isGuest: true, primaryOf: 'John Wentz' };
const host = { name: 'John Wentz', key: 'john wentz', registered: [WILLS], attended: [],
  lunchRegistered: false, guests: [guest] };
const day = () => ({
  dateKey: '2026-12-08',
  programs: [{ value: WILLS, title: WILLS, byAppointment: true }],
  lunch: { offered: false, ruledOut: true },
  people: [host]
});
sandbox.__day = day;
let marks = [];
sandbox.__mark = a => { marks.push(a); return { ok: true, message: `✅ ${a.name} — attended.` }; };

ok('a guest is found under their host', sandbox.findWalkInDayPerson_(day().people, 'Justina Barrett') === guest);
ok('a top-level card is found as before', sandbox.findWalkInDayPerson_(day().people, 'John Wentz') === host);
ok('nobody is nobody', sandbox.findWalkInDayPerson_(day().people, 'Someone Else') === null);
const twin = { name: 'Justina Barrett', key: 'justina barrett', registered: [], guests: [] };
ok('a top-level card of the same name wins over a guest',
  sandbox.findWalkInDayPerson_([host, twin], 'Justina Barrett') === twin);

const res = sandbox.walkInSignIn(JSON.stringify({ location: 'Ashbridge', name: 'Justina Barrett', programs: [WILLS] }));
ok('a guest signing themselves in to their own appointment is signed in', res.ok === true);
ok('...marked present on their booking, not added as a walk-in',
  marks.length === 1 && marks[0].name === 'Justina Barrett' && marks[0].register === false && marks[0].attended === true);

// Somebody with no booking on an appointment program is still turned away —
// and that refusal is a REAL answer, so it says so.
marks = [];
const no = sandbox.walkInSignIn(JSON.stringify({ location: 'Ashbridge', name: 'Jim Mullahy', programs: [WILLS] }));
ok('an unbooked appointment is still refused', no.ok === false && marks.length === 0);
ok('...as a refusal, not a busy workbook', no.refused === true);
ok('...with the reason in its notes', no.lines.some(l => /booked by appointment/.test(l)));

// A mark turned away only for the lock is NOT a refusal: that one is retried.
sandbox.__day = () => Object.assign(day(), { programs: [{ value: 'Yoga', title: 'Yoga', byAppointment: false }] });
sandbox.__mark = () => ({ ok: false, busy: true, message: '⏳ The workbook is mid-update' });
const busy = sandbox.walkInSignIn(JSON.stringify({ location: 'Ashbridge', name: 'Ruth Klein', programs: ['Yoga'] }));
ok('a sign-in lost to a busy lock is not marked refused', busy.ok === false && busy.refused === false);

console.log(fail ? `\n${fail} FAILED` : '\nall passed');
process.exit(fail ? 1 : 0);
