// COMPUTER TECH SUPPORT TAKES WALK-INS AT THE DOOR (2026-12-08).
//
// An appointment program refuses an unbooked person at the door, because a
// slot is a chair at a time. Jim Mullahy kept arriving at Computer Tech
// Support without a booking, the tablet said "Signed in", and nothing was
// written. Max chose to let that one program take walk-ins
// (DOOR_WALK_IN_APPOINTMENT_TITLES).
//
// Pinned: the title list matches the program with or without its leader's
// name; the door writes such a walk-in instead of refusing it; the server
// takes a door walk-in there with no time (no slot taken from anyone); the
// desk still has to name a slot; and every other appointment program still
// refuses an unbooked person at the door.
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
this.appointmentTakesDoorWalkIns = appointmentTakesDoorWalkIns;
this.addQuickMarkWalkIn = addQuickMarkWalkIn;
this.LEDGER_SOURCES = LEDGER_SOURCES;
checkInPinAccepted = function () { return true; };
isDeskWorkBlocked = function () { return false; };
matchCheckInLocation = function (l) { return l; };
log = function () {};
readWalkInDay = function () { return __day(); };
applyQuickMarkFromDialog = function (a) { return __mark(a); };
findNearestSessionForProgram = function () { return __session(); };
isLunchOfferedOn = function () { return false; };
getSectionedRows = function () { return []; };
readBookedAppointmentTimes = function () { return {}; };
buildAppointmentSlots = function () { return [{ startLabel: '10:00 AM', rangeLabel: '10:00 AM - 10:30 AM' }]; };
resolveSlotMinutes = function () { return 30; };
`, sandbox, { filename: 'program.gs' });

let fail = 0;
function ok(name, cond) {
  if (cond) console.log('ok   ' + name);
  else { fail++; console.log('FAIL ' + name); }
}

ok('Computer Tech Support takes walk-ins', sandbox.appointmentTakesDoorWalkIns('Computer Tech Support'));
ok('...with its leader in the title', sandbox.appointmentTakesDoorWalkIns('Computer Tech Support with Kathy Williams') &&
  sandbox.appointmentTakesDoorWalkIns('Computer Tech Support w/ Gerry Hebert'));
ok('Low Cost Wills does not', !sandbox.appointmentTakesDoorWalkIns('Low Cost Wills'));
ok('nothing does not', !sandbox.appointmentTakesDoorWalkIns(''));

const TECH = 'Computer Tech Support with Kathy Williams';
const WILLS = 'Low Cost Wills';
sandbox.__day = () => ({
  dateKey: '2026-12-08',
  programs: [
    { value: TECH, title: TECH, byAppointment: true, walkIns: true },
    { value: WILLS, title: WILLS, byAppointment: true, walkIns: false }
  ],
  lunch: { offered: false, ruledOut: true },
  people: []
});
let marks = [];
sandbox.__mark = a => { marks.push(a); return { ok: true, message: `✅ ${a.name} — attended.` }; };

const jim = sandbox.walkInSignIn(JSON.stringify({ location: 'Ashbridge', name: 'Jim Mullahy', programs: [TECH] }));
ok('an unbooked walk-in at Computer Tech Support is signed in', jim.ok === true);
ok('...written as a walk-in, attended', marks.length === 1 && marks[0].register === true &&
  marks[0].attended === true && marks[0].ledgerSource === sandbox.LEDGER_SOURCES.DOOR);

marks = [];
const wills = sandbox.walkInSignIn(JSON.stringify({ location: 'Ashbridge', name: 'Jim Mullahy', programs: [WILLS] }));
ok('an unbooked walk-in at Low Cost Wills is still refused', wills.ok === false && marks.length === 0 && wills.refused === true);

// The server side: a today Computer Tech Support session, booked by appointment.
const today = new Date();
sandbox.__session = () => ({ isAssistance: true, date: today, end: today, location: 'Ashbridge',
  eventId: 'e1', eventTime: '10:00 AM - 12:00 PM' });
const base = { name: 'Jim Mullahy', selection: { title: TECH, dateKey: '2026-12-08' }, location: 'Ashbridge',
  attended: true, register: true };
const door = sandbox.addQuickMarkWalkIn(null, Object.assign({ ledgerSource: sandbox.LEDGER_SOURCES.DOOR }, base));
ok('the server takes a door walk-in with no time (asks to confirm the new row)',
  door.needsConfirm === true && !/pick a time/.test(door.message));
const desk = sandbox.addQuickMarkWalkIn(null, Object.assign({}, base));
ok('the desk still has to name a slot', desk.ok === false && /pick a time/.test(desk.message));
sandbox.__session = () => ({ isAssistance: true, date: today, end: today, location: 'Ashbridge', eventId: 'e2' });
const doorWills = sandbox.addQuickMarkWalkIn(null, Object.assign({ ledgerSource: sandbox.LEDGER_SOURCES.DOOR }, base,
  { selection: { title: WILLS, dateKey: '2026-12-08' } }));
ok('a door walk-in to another appointment program still needs a slot', doorWills.ok === false && /pick a time/.test(doorWills.message));

console.log(fail ? `\n${fail} FAILED` : '\nall passed');
process.exit(fail ? 1 : 0);
