// A TICK THE DAY READ DID NOT FIND IS NOT A REFUSAL (2026-12-16).
//
// Ken Murray (Chess Instruction) and Sharon A. Nardelli (Advanced Stitch
// Club) signed in at the Ashbridge door while a sync held the workbook. Both
// were queued, and when the queue was replayed the day read came back without
// their programs — a read that landed while another run was rewriting the
// tabs. walkInSignIn() skipped every tick it could not find, wrote nothing,
// added no notes, and called that a refusal, so the office was mailed at once
// "Nothing was recorded … Read the notes below" with no notes, and the queue
// never tried again. Both were registered; both rows were there.
//
// Pinned: a ticked value missing from the day read is tried through the write
// path (which finds its own session and row under the lock); when that marks
// the row the sign-in succeeds; when it does not, the tick gets a line and the
// sign-in is NOT refused, so it is retried; a busy lock still counts as busy;
// and a genuine refusal for a program the read did find is unchanged.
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

const CHESS = 'Chess Instruction · Wed, Dec 16, 2026';
const STITCH = 'Advanced Stitch Club · Wed, Dec 16, 2026';
const WILLS = 'Low Cost Wills · Wed, Dec 16, 2026';
const sign = (name, programs) =>
  sandbox.walkInSignIn(JSON.stringify({ location: 'Ashbridge', name, programs, dateKey: '2026-12-16' }));

// The read that came back without today's programs.
const emptyDay = () => ({
  dateKey: '2026-12-16', programs: [], lunch: { offered: false, ruledOut: true }, people: []
});

// 1. The write path finds the row: signed in.
sandbox.__day = emptyDay;
let marks = [];
sandbox.__mark = a => { marks.push(a); return { ok: true, message: `✅ ${a.name} — attended.` }; };
let res = sign('Ken Murray', [CHESS]);
ok('a tick missing from the day read is still tried', marks.length === 1 && marks[0].session === CHESS);
ok('...as attended, without adding a walk-in row', marks[0].attended === true && marks[0].register === false);
ok('...and the sign-in succeeds when the row is there', res.ok === true && res.refused === false);
ok('...with the write path\'s answer as its note', res.lines.some(l => /Ken Murray — attended/.test(l)));

// 2. The write path finds nothing either: a line, and a retry rather than a refusal.
marks = [];
sandbox.__mark = a => { marks.push(a); return { ok: false, message: `⚠️ ${a.name} is not on the list.` }; };
res = sign('Sharon A. Nardelli', [STITCH]);
ok('a tick nobody can find writes nothing', res.ok === false);
ok('...and is not a refusal, so the queue tries again', res.refused === false);
ok('...with a note naming the program', res.lines.some(l => /Advanced Stitch Club was not on the list/.test(l)));

// 3. A busy lock is busy, not unmatched and not refused.
sandbox.__mark = () => ({ ok: false, busy: true, message: '⏳ busy' });
res = sign('Sharon A. Nardelli', [STITCH]);
ok('a busy lock on the fallback is retried', res.ok === false && res.refused === false);

// 4. A genuine refusal on a program the read DID find is unchanged.
sandbox.__day = () => ({
  dateKey: '2026-12-16',
  programs: [{ value: WILLS, title: 'Low Cost Wills', byAppointment: true }],
  lunch: { offered: false, ruledOut: true }, people: []
});
marks = [];
sandbox.__mark = a => { marks.push(a); return { ok: true, message: 'x' }; };
res = sign('Jim Mullahy', [WILLS]);
ok('an unbooked appointment is still refused at once', res.ok === false && res.refused === true && marks.length === 0);

// 5. A tick the read found is not tried twice.
sandbox.__day = () => ({
  dateKey: '2026-12-16',
  programs: [{ value: CHESS, title: 'Chess Instruction' }],
  lunch: { offered: false, ruledOut: true },
  people: [{ name: 'Ken Murray', key: 'ken murray', registered: [CHESS], attended: [], guests: [] }]
});
marks = [];
res = sign('Ken Murray', [CHESS]);
ok('a found tick is marked once', res.ok === true && marks.length === 1);

if (fail) { console.log(`\n${fail} failing`); process.exit(1); }
console.log('\nall passed');
