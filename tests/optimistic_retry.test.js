// AN OPTIMISTIC WRITE THAT DID NOT LAND IS TRIED AGAIN BEFORE ANYBODY IS MAILED.
//
// Quick Mark and the door app both answer before they write, so a refusal has
// nobody looking at it. The old answer was to mail the office at once; the
// commonest refusal by far is the workbook being mid-sync, which is a mark that
// would go through two minutes later. What is pinned here: the failure is
// queued rather than mailed, a retry that succeeds drops it silently, a busy
// lock costs no try, and the mail still happens once the retries are spent.
const vm = require('vm');
const src = require('./helpers/source').readSource();

let props = {};
let triggers = [];
let lockHeld = false;
let urgent = [];
let quickMarkResults = [];
let doorResults = [];
let quickMarkCalls = [];

const sandbox = {
  console: { log: () => {} },
  Utilities: { formatDate: d => d.toISOString().slice(0, 10), sleep: () => {} },
  PropertiesService: {
    getScriptProperties: () => ({
      getProperty: k => (props[k] === undefined ? null : props[k]),
      setProperty: (k, v) => { props[k] = String(v); },
      setProperties: o => { Object.keys(o).forEach(k => { props[k] = String(o[k]); }); },
      deleteProperty: k => { delete props[k]; },
      getKeys: () => Object.keys(props)
    })
  },
  SpreadsheetApp: { getActiveSpreadsheet: () => null, getActive: () => null },
  FormApp: { ItemType: {} }, CalendarApp: {}, DriveApp: {}, HtmlService: {},
  LockService: {
    getScriptLock: () => ({ tryLock: () => !lockHeld, releaseLock: () => {} }),
    getDocumentLock: () => ({ tryLock: () => true, releaseLock: () => {} })
  },
  Session: { getScriptTimeZone: () => 'America/New_York', getEffectiveUser: () => ({ getEmail: () => 't@e.com' }) },
  ScriptApp: {
    newTrigger: fn => ({ timeBased: () => ({ after: () => ({ create: () => { triggers.push(fn); } }) }) }),
    getProjectTriggers: () => triggers.map(fn => ({ getHandlerFunction: () => fn })),
    deleteTrigger: t => { triggers = triggers.filter(fn => fn !== t.getHandlerFunction()); }
  },
  MailApp: {}, DocumentApp: {}, UrlFetchApp: {}, Calendar: {}, CacheService: {}
};
vm.createContext(sandbox);
vm.runInContext(src + `
;this.queueOptimisticRetry = queueOptimisticRetry;
this.flushOptimisticRetryQueue = flushOptimisticRetryQueue;
this.readCheckInList = readCheckInList;
this.OPTIMISTIC_RETRY_PROP_KEY = OPTIMISTIC_RETRY_PROP_KEY;
this.OPTIMISTIC_RETRY_MAX_TRIES = OPTIMISTIC_RETRY_MAX_TRIES;
this.OPTIMISTIC_RETRY_HANDLER = OPTIMISTIC_RETRY_HANDLER;
this.reportOptimisticQuickMarkFailure = reportOptimisticQuickMarkFailure;
// The three collaborators this file stands on, replaced so the test drives
// what the writers answer rather than standing a whole workbook up.
isDeskWorkBlocked = function () { return false; };
notifyAdminUrgent = function (subject, body) { __urgent(subject, body); };
applyQuickMarkLocked = function (args) { __quickMarkCall(args); return __quickMarkResult(); };
walkInSignIn = function (args) { __doorCall(args); return __doorResult(); };
householdCompanionsOf = function () { return []; };
`, sandbox, { filename: 'program.gs' });

sandbox.__urgent = (s, b) => urgent.push({ subject: s, body: b });
sandbox.__quickMarkCall = a => quickMarkCalls.push(a);
sandbox.__quickMarkResult = () => quickMarkResults.shift() || { ok: false, message: 'still busy' };
sandbox.__doorCall = () => {};
sandbox.__doorResult = () => doorResults.shift() || { ok: false, message: 'still busy' };

let failures = 0;
function check(name, actual, expected) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  if (a === e) { console.log('ok   ' + name); return; }
  failures++; console.log('FAIL ' + name + '\n     expected ' + e + '\n     actual   ' + a);
}
function reset() {
  props = {}; triggers = []; lockHeld = false; urgent = [];
  quickMarkResults = []; doorResults = []; quickMarkCalls = [];
}
const queued = () => sandbox.readCheckInList(sandbox.OPTIMISTIC_RETRY_PROP_KEY);

// ---------------------------------------------------------------------------
reset();
const failedMark = { optimistic: true, name: 'Joan Coltune', location: 'Narberth', session: 'Lunch' };
sandbox.reportOptimisticQuickMarkFailure(failedMark, { ok: false, message: '⏳ The workbook is mid-update' });
check('a failed desk mark is queued, not mailed', [queued().length, urgent.length], [1, 0]);
check('...and a retry is armed', triggers, [sandbox.OPTIMISTIC_RETRY_HANDLER]);
check('...carrying the arguments verbatim', queued()[0].args.name, 'Joan Coltune');

// A mark the desk IS waiting on still answers by returning, as it always did.
reset();
sandbox.reportOptimisticQuickMarkFailure({ name: 'Bob' }, { ok: false, message: 'no' });
check('a non-optimistic mark is neither queued nor mailed', [queued().length, urgent.length], [0, 0]);

// The walk-in question is not a failure.
reset();
sandbox.reportOptimisticQuickMarkFailure({ optimistic: true, name: 'Bob' }, { needsConfirm: true });
check('the walk-in question is not queued', queued().length, 0);

// ---------------------------------------------------------------------------
reset();
sandbox.reportOptimisticQuickMarkFailure(failedMark, { ok: false, message: 'mid-update' });
quickMarkResults = [{ ok: true, message: 'Marked.' }];
let res = sandbox.flushOptimisticRetryQueue({ waitMs: 1 });
check('a retry that works empties the queue', [res.applied, res.pending], [1, 0]);
check('...and nobody was mailed about it', urgent.length, 0);
check('...and the mark it re-applied is the one that failed',
  quickMarkCalls[0].name, 'Joan Coltune');

// ---------------------------------------------------------------------------
reset();
sandbox.reportOptimisticQuickMarkFailure(failedMark, { ok: false, message: 'mid-update' });
lockHeld = true;
res = sandbox.flushOptimisticRetryQueue({ waitMs: 1 });
check('a busy lock applies nothing', [res.applied, res.busy], [0, true]);
check('...and costs the entry no try', queued()[0].tries, 0);
lockHeld = false;

// ---------------------------------------------------------------------------
reset();
sandbox.reportOptimisticQuickMarkFailure(failedMark, { ok: false, message: 'nobody by that name' });
for (let i = 0; i < sandbox.OPTIMISTIC_RETRY_MAX_TRIES - 1; i++) {
  sandbox.flushOptimisticRetryQueue({ waitMs: 1 });
}
check('a mark that keeps failing is still queued short of the cap',
  [queued().length, urgent.length], [1, 0]);
sandbox.flushOptimisticRetryQueue({ waitMs: 1 });
check('...and on the last try it is reported and dropped',
  [queued().length, urgent.length], [0, 1]);
check('...naming the person', urgent[0].subject.indexOf('Joan Coltune') !== -1, true);
check('...and quoting the first refusal, not just the last',
  urgent[0].body.indexOf('nobody by that name') !== -1, true);

// ---------------------------------------------------------------------------
// The door's sign-in is retried too, and NOT under the script lock — its own
// writer takes that for itself, and a lock held here would refuse it silently.
reset();
sandbox.queueOptimisticRetry('doorSignIn', { name: 'Drew Meiers', location: 'Ashbridge' }, 'mid-update');
check('a door sign-in is queued the same way', queued().length, 1);
lockHeld = true; // would block the desk's half; must not block this one
doorResults = [{ ok: true }];
res = sandbox.flushOptimisticRetryQueue({ waitMs: 1 });
check('...and is applied without the script lock', [res.applied, res.pending], [1, 0]);

// A DOOR SIGN-IN THE WORKBOOK REFUSED IS NOT RETRIED FOR FORTY MINUTES. It
// waited behind a sync, was then tried against a free workbook and told no
// (an appointment nobody booked) — which it will be told every time. Justina
// Barrett on 2026-12-08 was mailed forty minutes after she had arrived.
reset();
sandbox.queueOptimisticRetry('doorSignIn', { name: 'Justina Barrett', location: 'Ashbridge' }, 'Queued behind a sync');
doorResults = [{ ok: false, refused: true,
  message: '⚠️ Nothing was recorded for Justina Barrett. Read the notes below, or ask a staff member.',
  lines: ['⚠️ Low Cost Wills is booked by appointment — see a staff member to make one. Nothing was added for it.'] }];
sandbox.flushOptimisticRetryQueue({ waitMs: 1 });
check('a refused door sign-in is reported on its first try', [queued().length, urgent.length], [0, 1]);
check('...quoting why, not just the headline', urgent[0].body.indexOf('booked by appointment') !== -1, true);
check('...and not claiming twenty retries', urgent[0].body.indexOf('retried') === -1, true);

// A door sign-in that wrote nothing only for want of the lock is still retried.
reset();
sandbox.queueOptimisticRetry('doorSignIn', { name: 'Drew Meiers', location: 'Ashbridge' }, 'busy');
doorResults = [{ ok: false, refused: false, message: 'busy', lines: [] }];
sandbox.flushOptimisticRetryQueue({ waitMs: 1 });
check('a door sign-in that was only busy stays queued', [queued().length, urgent.length], [1, 0]);

// The door's own path: a refusal the workbook gave straight away is mailed,
// not queued behind forty minutes of retries.
reset();
vm.runInContext(`this.doorSignInOne = doorSignInOne;`, sandbox);
doorResults = [{ ok: false, refused: true, message: 'Nothing was recorded for Ann.',
  lines: ['⚠️ Low Cost Wills is booked by appointment.'] }];
sandbox.doorSignInOne(JSON.stringify({ name: 'Ann', location: 'Ashbridge' }));
check('a refused door sign-in is mailed at once, not queued', [queued().length, urgent.length], [0, 1]);
doorResults = [{ ok: false, message: 'busy' }];
sandbox.doorSignInOne(JSON.stringify({ name: 'Ann', location: 'Ashbridge' }));
check('...while one that was not refused is still queued', [queued().length, urgent.length], [1, 1]);

// ---------------------------------------------------------------------------
// A QUEUED DESK MARK THAT IS GIVEN UP ON REACHES THE OFFICE, not only the next
// tablet to load a roster. The page list is dismissed by whoever sees it first
// — routinely a tablet at the other building — so it was the only record of a
// registration that never landed and it was consumed by the wrong person.
reset();
let spooled = [];
sandbox.__spool = (section, message) => { spooled.push({ section, message }); return true; };
vm.runInContext(`spoolOfficeNote = function (s, m) { return __spool(s, m); };`, sandbox);
vm.runInContext(`this.recordCheckInProblem = recordCheckInProblem;`, sandbox);
sandbox.recordCheckInProblem(
  { name: 'Joan Coltune', session: 'Lunch', location: 'Narberth' },
  'Nobody by that name is registered for this session.');
check('a given-up desk mark is spooled for the office digest', spooled.length, 1);
check('...naming the person', spooled[0].message.indexOf('Joan Coltune') !== -1, true);
check('...and saying it needs entering by hand',
  spooled[0].message.indexOf('by hand') !== -1, true);
check('...while the page list still has its own copy',
  sandbox.readCheckInList('CHECK_IN_PROBLEMS_V1').length, 1);

// TWO FLUSHES SIDE BY SIDE NEVER APPLY ONE ENTRY TWICE (2026-10-02). The
// five-minute pass and the retry trigger overlapped on a queued deletion; the
// later one had read the queue before waiting out the earlier one's lock and
// would have applied the same batch again — a meal counted twice for a Quick
// Mark. A flush now CLAIMS its batch before applying it.
reset();
sandbox.queueOptimisticRetry('quickMark', { name: 'Ann Lee', session: 'S1' }, 'busy');
let nested = null;
sandbox.__quickMarkResult = () => {
  // A second flush starts while the first is mid-apply.
  if (nested === null) nested = sandbox.flushOptimisticRetryQueue({ waitMs: 0 });
  return { ok: true };
};
const outer = sandbox.flushOptimisticRetryQueue({ waitMs: 0 });
check('the overlapping flush applies nothing', nested && nested.applied, 0);
check('...and leaves the claimed entry alone', nested && nested.claimedElsewhere, true);
check('the entry is written exactly once', quickMarkCalls.length, 1);
check('...by the flush that claimed it', outer.applied, 1);
check('...and is gone from the queue afterwards', queued().length, 0);

// A busy lock lifts the claim, so the next flush can take the entry.
reset();
sandbox.__quickMarkResult = () => quickMarkResults.shift() || { ok: false, message: 'still busy' };
sandbox.queueOptimisticRetry('quickMark', { name: 'Ann Lee', session: 'S1' }, 'busy');
lockHeld = true;
sandbox.flushOptimisticRetryQueue({ waitMs: 0 });
check('a busy flush leaves no claim behind', queued()[0].claimedUntil === undefined, true);
lockHeld = false;
quickMarkResults = [{ ok: true }];
check('...so the next flush writes it', sandbox.flushOptimisticRetryQueue({ waitMs: 0 }).applied, 1);

console.log(failures === 0 ? '\nAll optimistic-retry checks passed.' : `\n${failures} check(s) failed.`);
process.exit(failures === 0 ? 0 : 1);
