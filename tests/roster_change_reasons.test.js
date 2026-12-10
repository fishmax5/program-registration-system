// WHY A ROSTER CHANGED (99zzr).
//
// On 2026-12-10 Rosie's roster alert said "Margaret Marian — Waitlisted →
// Cancelled" on five Tuesdays. It was a misspelled duplicate the office had
// just cleaned up, and two people read it as Marge dropping out. The ledger
// already knew better: kind `cancelled`, source `change-panel`, Note
// "Duplicate of her Margaret Mariani sign-up…". This pins that the alert now
// says so — and, just as much, that a line the ledger cannot explain is left
// exactly as it was (no reason is better than a wrong one), that no staff Note
// is ever copied into a leader's email, and that a ledger that cannot be read
// costs the alert nothing.
const vm = require('vm');

const src = require('./helpers/source').readSource();

let activeSpreadsheet = null;
const sandbox = {
  console: { log: () => {} },
  Utilities: {
    formatDate: (d, tz, pattern) => {
      const pad = n => String(n).padStart(2, '0');
      const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      if (pattern === 'yyyy-MM-dd') return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
      if (pattern === 'EEE, MMM d') return `${days[d.getDay()]}, ${months[d.getMonth()]} ${d.getDate()}`;
      return d.toISOString();
    },
    sleep: () => {},
    getUuid: () => `id-${Math.random()}`
  },
  PropertiesService: { getScriptProperties: () => ({ getProperty: () => null, setProperty: () => {}, setProperties: () => {}, deleteProperty: () => {} }) },
  SpreadsheetApp: { getActiveSpreadsheet: () => activeSpreadsheet, getActive: () => activeSpreadsheet },
  FormApp: { ItemType: {} }, CalendarApp: {}, DriveApp: {}, HtmlService: {}, LockService: {},
  Session: { getScriptTimeZone: () => 'America/New_York', getEffectiveUser: () => ({ getEmail: () => 't@e.com' }) },
  ScriptApp: {}, MailApp: {}, DocumentApp: {}, UrlFetchApp: {}, Calendar: {}, CacheService: {}
};
vm.createContext(sandbox);
vm.runInContext(src + `
;this.attachLeaderAlertReasons = attachLeaderAlertReasons;
this.describeLeaderAlertChange = describeLeaderAlertChange;
this.diffLeaderAlertRosters = diffLeaderAlertRosters;
this.buildLeaderAlertBody = buildLeaderAlertBody;
this.leaderProgramKey = leaderProgramKey;
this.getIndexMap = getIndexMap;
this.HEADERS = HEADERS;
this.LEDGER_PAYLOAD_RESERVED_KEYS = LEDGER_PAYLOAD_RESERVED_KEYS;
this.__pushPending = function (entry) { __ledgerBuffer.push(entry); };
this.__clearPending = function () { __ledgerBuffer = []; };
`, sandbox, { filename: 'program.gs' });

let failures = 0;
function check(name, actual, expected) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) { failures++; console.log(`FAIL ${name}\n  got      ${a}\n  expected ${e}`); }
  else console.log(`ok   ${name}`);
}

// --- fixtures ---------------------------------------------------------------

function daysFromToday(days) {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + days);
  return d;
}
function key(d) {
  const pad = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const sessionHeaders = sandbox.HEADERS.All_Program_Sessions;
const sessionMap = sandbox.getIndexMap(sessionHeaders);
function session(eventId, date, title, location) {
  const r = new Array(sessionHeaders.length).fill('');
  r[sessionMap['Event_ID']] = eventId;
  r[sessionMap['Event_Date']] = date;
  r[sessionMap['Clean_Title']] = title;
  r[sessionMap['Location']] = location;
  return r;
}

const D1 = daysFromToday(26);
const D2 = daysFromToday(33);
const D3 = daysFromToday(40);
const TITLE = "T'ai Chi with Commitment (Winter)";
const SESSIONS = [
  session('EV1', D1, TITLE, 'Ashbridge'),
  session('EV2', D2, TITLE, 'Ashbridge'),
  session('EV3', D3, 'Monday T\'ai Chi (Winter)', 'Ashbridge')
];
const PK = sandbox.leaderProgramKey(TITLE, 'Ashbridge');

const ledgerHeaders = sandbox.HEADERS.Registration_Ledger;
const lmap = sandbox.getIndexMap(ledgerHeaders);
let ledgerRows = [];
let ledgerReads = 0;
function ledger(kind, eventId, name, source, extra) {
  const e = extra || {};
  const r = new Array(ledgerHeaders.length).fill('');
  r[lmap['Entry_ID']] = `e${ledgerRows.length}`;
  r[lmap['Entry_At']] = e.at || new Date();
  r[lmap['Kind']] = kind;
  r[lmap['Registration_ID']] = e.reg || `reg-${name}-${eventId}`;
  r[lmap['Event_ID']] = eventId;
  r[lmap['Name']] = name;
  r[lmap['Source']] = source;
  r[lmap['Payload']] = e.payload ? JSON.stringify(e.payload) : '';
  r[lmap['Note']] = e.note || '';
  ledgerRows.push(r);
}

function fakeLedgerSheet() {
  return {
    getLastRow: () => ledgerRows.length + 1,
    getLastColumn: () => ledgerHeaders.length,
    getRange: (row, col, nRows, nCols) => ({
      getValues: () => {
        ledgerReads++;
        if (row === 1) return [ledgerHeaders.slice(0, nCols)];
        return ledgerRows.slice(row - 2, row - 2 + nRows);
      }
    }),
    getDataRange: () => { throw new Error('the reasons pass must not read the whole ledger'); }
  };
}
activeSpreadsheet = {
  getSheetByName: name => (name === 'Registration_Ledger' ? fakeLedgerSheet() : null),
  getSpreadsheetTimeZone: () => 'America/New_York'
};

function reasonsFor(changes) {
  const diffs = { [`${PK}\u0000rosie@x.com`]: changes };
  sandbox.attachLeaderAlertReasons(diffs, SESSIONS);
  return changes.map(c => sandbox.describeLeaderAlertChange(c));
}

function reset() { ledgerRows = []; ledgerReads = 0; sandbox.__clearPending(); }

// --- the case that started it ----------------------------------------------

reset();
ledger('registered', 'EV1', 'Margaret Marian', 'import', { at: daysFromToday(-2) });
ledger('waitlisted', 'EV1', 'Margaret Marian', 'import', { at: daysFromToday(-2) });
ledger('cancelled', 'EV1', 'Margaret Marian', 'change-panel', {
  note: 'Duplicate of her Margaret Mariani sign-up (misspelled name and email); cancelled at staff request.'
});
check('Dec 10: a cancellation whose reason says duplicate reads as a duplicate, not a dropout',
  reasonsFor([{ kind: 'status', dateKey: key(D1), name: 'margaret marian', from: 'W', to: 'C', partySize: 1 }]),
  ['~ Margaret Marian — Waitlisted → Cancelled (duplicate sign-up removed by the office; not a real cancellation)']);

// --- who did it --------------------------------------------------------------

reset();
ledger('cancelled', 'EV1', 'Ann Lee', 'cancel-page', { note: 'Cancelled by the registrant: feeling unwell after surgery' });
ledger('cancelled', 'EV1', 'Bo Kim', 'change-panel', { note: 'Called in, daughter visiting' });
ledger('cancelled', 'EV1', 'Cy Tan', 'door');
ledger('cancelled', 'EV1', 'Di Roe', 'leader-sheet');
const cancels = reasonsFor(['ann lee', 'bo kim', 'cy tan', 'di roe'].map(name =>
  ({ kind: 'status', dateKey: key(D1), name, from: 'A', to: 'C', partySize: 1 })));
check('a cancel link, the office, the desk and the leader sheet each say who', cancels, [
  '~ Ann Lee — Active → Cancelled (cancelled by the registrant with their own cancel link)',
  '~ Bo Kim — Active → Cancelled (cancelled by the office)',
  '~ Cy Tan — Active → Cancelled (cancelled at the front desk)',
  '~ Di Roe — Active → Cancelled (cancelled on the leader sign-up sheet)'
]);
check('no staff Note is ever copied into a leader email',
  cancels.some(line => /surgery|daughter/.test(line)), false);

// --- the other two duplicate roads -------------------------------------------

reset();
ledger('merged', 'EV1', 'Margaret Mariani', 'dedupe', {
  payload: { absorbed: 'reg-x', absorbedName: 'Margaret Marian', Program_Status: 'Waitlisted' }
});
ledger('removed', 'EV2', 'Margaret Marian', 'change-panel', {
  note: 'Deleted at the desk — a row that should never have existed. The form response was left in place.'
});
check('Find Duplicates (merged) and Delete Row (removed) explain a vanished line',
  reasonsFor([
    { kind: 'left', dateKey: key(D1), name: 'margaret marian', from: 'A', partySize: 1 },
    { kind: 'left', dateKey: key(D2), name: 'margaret marian', from: 'A', partySize: 1 }
  ]), [
    "- Margaret Marian — no longer on the roster (duplicate of Margaret Mariani's sign-up, merged by the office; not a cancellation)",
    '- Margaret Marian — no longer on the roster (removed by the office as an entry made in error; not a cancellation)'
  ]);

// --- sign-ups, moves, waitlist ------------------------------------------------

reset();
ledger('registered', 'EV1', 'Eve Park', 'import');
ledger('registered', 'EV1', 'Fay Ross', 'quick-mark');
ledger('moved', 'EV2', 'Gil Hart', 'change-panel', { payload: { from: 'EV1' } });
ledger('reactivated', 'EV1', 'Hal Fox', 'change-panel');
const moves = reasonsFor([
  { kind: 'joined', dateKey: key(D1), name: 'eve park', to: 'A', partySize: 1 },
  { kind: 'joined', dateKey: key(D1), name: 'fay ross', to: 'A', partySize: 1 },
  { kind: 'left', dateKey: key(D1), name: 'gil hart', from: 'A', partySize: 1 },
  { kind: 'joined', dateKey: key(D2), name: 'gil hart', to: 'A', partySize: 1 },
  { kind: 'status', dateKey: key(D1), name: 'hal fox', from: 'W', to: 'A', partySize: 1 }
]);
const d1 = sandbox.Utilities.formatDate(new Date(D1.getFullYear(), D1.getMonth(), D1.getDate()), '', 'EEE, MMM d');
const d2 = sandbox.Utilities.formatDate(new Date(D2.getFullYear(), D2.getMonth(), D2.getDate()), '', 'EEE, MMM d');
check('online and desk sign-ups, both ends of a move, and a place off the waitlist', moves, [
  '+ Eve Park — signed up (signed up online)',
  '+ Fay Ross — signed up (added at the front desk)',
  `- Gil Hart — no longer on the roster (moved to ${d2})`,
  `+ Gil Hart — signed up (moved here from ${d1})`,
  '~ Hal Fox — Waitlisted → Active (given a place off the waitlist by the office)'
]);

// --- never guess ------------------------------------------------------------

reset();
ledger('registered', 'EV1', 'Ivy Chase', 'import', { at: daysFromToday(-3) });
ledger('corrected', 'EV1', 'Ivy Chase', 'door', { payload: { Attended: true } });
ledger('registered', 'EV1', 'Jo Bell', 'migration');
ledger('cancelled', 'EV1', 'Kit Moss', 'change-panel', { at: daysFromToday(-30) });
check('an entry of the wrong kind, an attendance mark, a migration and a stale entry explain nothing',
  reasonsFor([
    { kind: 'status', dateKey: key(D1), name: 'ivy chase', from: 'A', to: 'C', partySize: 1 },
    { kind: 'joined', dateKey: key(D1), name: 'jo bell', to: 'A', partySize: 1 },
    { kind: 'status', dateKey: key(D1), name: 'kit moss', from: 'A', to: 'C', partySize: 1 },
    { kind: 'left', dateKey: key(D1), name: 'lu wong', from: 'A', partySize: 1 }
  ]), [
    '~ Ivy Chase — Active → Cancelled',
    '+ Jo Bell — signed up',
    '~ Kit Moss — Active → Cancelled',
    '- Lu Wong — no longer on the roster'
  ]);

reset();
ledger('cancelled', 'EV1', 'Max Ode', 'change-panel', { at: daysFromToday(-1) });
ledger('reactivated', 'EV1', 'Max Ode', 'change-panel');
check('only the LATEST entry is asked: a cancel then a reactivation does not explain a new cancel',
  reasonsFor([{ kind: 'status', dateKey: key(D1), name: 'max ode', from: 'A', to: 'C', partySize: 1 }]),
  ['~ Max Ode — Active → Cancelled']);

reset();
ledger('cancelled', 'EV3', 'Ned Ray', 'change-panel');
check('an entry on another program does not explain this one',
  reasonsFor([{ kind: 'status', dateKey: key(D3), name: 'ned ray', from: 'A', to: 'C', partySize: 1 }]),
  ['~ Ned Ray — Active → Cancelled']);

// --- this execution's unflushed entries count -------------------------------

reset();
sandbox.__pushPending({
  entryId: 'p1', entryAt: new Date(), kind: 'cancelled', registrationId: 'r', eventId: 'EV1',
  name: 'Oona Pike', source: 'cancel-page', payload: {}, note: ''
});
check('an entry still in the buffer explains a line',
  reasonsFor([{ kind: 'status', dateKey: key(D1), name: 'oona pike', from: 'A', to: 'C', partySize: 1 }]),
  ['~ Oona Pike — Active → Cancelled (cancelled by the registrant with their own cancel link)']);

// --- cost and failure --------------------------------------------------------

reset();
ledger('cancelled', 'EV1', 'Pat Quill', 'door');
sandbox.attachLeaderAlertReasons({ [`${PK}\u0000rosie@x.com`]: [] }, SESSIONS);
check('no change, no ledger read', ledgerReads, 0);

const saved = activeSpreadsheet;
activeSpreadsheet = { getSheetByName: () => { throw new Error('boom'); }, getSpreadsheetTimeZone: () => 'America/New_York' };
const failed = [{ kind: 'status', dateKey: key(D1), name: 'pat quill', from: 'A', to: 'C', partySize: 1 }];
let threw = false;
try { reasonsFor(failed); } catch (err) { threw = true; }
check('a ledger that cannot be read never throws', threw, false);
check('…and leaves the line as it always was', sandbox.describeLeaderAlertChange(failed[0]),
  '~ Pat Quill — Active → Cancelled');
activeSpreadsheet = saved;

// --- the whole email ---------------------------------------------------------

reset();
ledger('cancelled', 'EV1', 'Margaret Marian', 'change-panel', { note: 'duplicate entry' });
const programChanges = [{ kind: 'status', dateKey: key(D1), name: 'margaret marian', from: 'W', to: 'C', partySize: 1 }];
reasonsFor(programChanges);
const body = sandbox.buildLeaderAlertBody({ name: 'Rosie' },
  [{ title: TITLE, location: 'Ashbridge', changes: programChanges }]);
check('the reason reaches the email body',
  body.indexOf('Margaret Marian — Waitlisted → Cancelled (duplicate sign-up removed by the office; not a real cancellation)') !== -1, true);

check('absorbedName is the ledger\'s own vocabulary, not a column the fold would try to write',
  sandbox.LEDGER_PAYLOAD_RESERVED_KEYS.indexOf('absorbedName') !== -1, true);

if (failures) { console.log(`\n${failures} failure(s)`); process.exit(1); }
console.log('\nall roster change reason checks passed');
