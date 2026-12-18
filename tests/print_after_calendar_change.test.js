// PRINTED SCHEDULES AFTER A CALENDAR EDIT (99zzu, Max Dec 18: "rebuild after
// each relevant cal change").
//
// What has to hold:
//   1. RELEVANT: an edit counts when its date is in the printed days, when it
//      is an event the last build read (moved off a printed month), or when it
//      was deleted with no date; an edit far outside counts for nothing.
//   2. BATCHED: one edit waits five quiet minutes, a burst waits at most
//      fifteen from its first edit, and no rebuild draws sooner than fifteen
//      minutes after the last one.
//   3. ONE TRIGGER: queuing a second edit does not arm a second trigger.
//   4. UNCHANGED INPUT DRAWS NOTHING: a build after an edit whose events,
//      wording, notes, settings and day match the last build returns no files.
//   5. ANSWERED: any build clears the edits queued before it started, and keeps
//      the ones queued after.
//   6. THE TRIGGER waits, re-arms, publishes with printAfterChange, or drops
//      the queue when automation is paused.
//   7. WIRING: 19 queues only for a delta the sync ignored, and the publisher
//      passes the flag through.
const vm = require('vm');
const crypto = require('crypto');
const assert = require('assert');
const src = require('./helpers/source').readSource();

let failures = 0;
function check(name, fn) {
  try { fn(); console.log(`  ok  ${name}`); }
  catch (err) { failures++; console.log(`  FAIL ${name}\n       ${err.message}`); }
}

const props = {};
let triggers = [];
let calendarReads = 0;
// New York in December is UTC-5; the stub formats every date that way.
const nyDay = d => new Date(d.getTime() - 5 * 3600 * 1000).toISOString().slice(0, 10);
const sandbox = {
  console,
  Utilities: {
    formatDate: (d, tz, f) => (f === 'H' ? '14' : nyDay(d)),
    computeDigest: (alg, text) => Array.from(crypto.createHash('sha256').update(String(text)).digest()).map(b => (b > 127 ? b - 256 : b)),
    DigestAlgorithm: { SHA_256: 'SHA_256' },
    Charset: { UTF_8: 'UTF_8' }
  },
  PropertiesService: { getScriptProperties: () => ({
    getProperty: k => (k in props ? props[k] : null),
    setProperty: (k, v) => { props[k] = String(v); },
    deleteProperty: k => { delete props[k]; }
  }) },
  CalendarApp: { getCalendarById: () => { calendarReads++; return null; } },
  SpreadsheetApp: { getActiveSpreadsheet: () => null },
  Session: { getScriptTimeZone: () => 'America/New_York', getEffectiveUser: () => ({ getEmail: () => '' }) },
  HtmlService: {}, LockService: {}, FormApp: { ItemType: {} }, DriveApp: {}, MailApp: {},
  DocumentApp: {}, UrlFetchApp: {}, Calendar: {},
  ScriptApp: {
    getProjectTriggers: () => triggers.slice(),
    deleteTrigger: t => { triggers = triggers.filter(x => x !== t); },
    newTrigger: handler => ({ timeBased: () => ({ after: ms => ({ create: () => {
      const t = { handler, ms, getHandlerFunction: () => handler };
      triggers.push(t);
      return t;
    } }) }) })
  }
};
vm.createContext(sandbox);
vm.runInContext(src, sandbox, { filename: 'program.gs' });
const P = sandbox;
const K = name => vm.runInContext(name, sandbox);
P.log = () => {};
P.readPrintWording_ = () => [];
P.readPrintCalendarNotes_ = () => [];

const SETTINGS_KEY = K('PRINT_SCHEDULES_SETTINGS_PROP_KEY');
const BUILT_KEY = K('PRINT_SCHEDULES_BUILT_PROP_KEY');
const INPUT_KEY = K('PRINT_SCHEDULES_INPUT_PROP_KEY');
const IDS_KEY = K('PRINT_SCHEDULES_EVENT_IDS_PROP_KEY');
const PENDING_KEY = K('PRINT_CHANGE_PENDING_PROP_KEY');
const HANDLER = K('PRINT_CHANGE_HANDLER');
const MIN = 60 * 1000;
const reset = () => { Object.keys(props).forEach(k => delete props[k]); triggers = []; };

console.log('printed schedules after a calendar edit');

// 1. RELEVANT ----------------------------------------------------------------
const win = { from: '2026-11-24', to: '2027-02-08' };
const dayKeyOf = iso => nyDay(new Date(iso));
const touches = (evs, ids) => P.printChangeTouchesPrint_(evs, win, ids || '', dayKeyOf);
check('the printed days: a week before this month through the 8th of the month after next', () => {
  const w = P.printBuildWindow_('2026-12-18');
  assert.deepStrictEqual({ from: w.from, to: w.to }, win);
  const nov = P.printBuildWindow_('2026-11-03');
  assert.deepStrictEqual({ from: nov.from, to: nov.to }, { from: '2026-10-25', to: '2027-01-08' });
});
check('relevant: a "No Glee Club" date in the printed months, a closure running into them, a moved recurring date', () => {
  assert.strictEqual(touches([{ summary: 'No Glee Club', start: { dateTime: '2027-01-07T15:00:00-05:00' } }]), true);
  assert.strictEqual(touches([{ summary: 'Center Closed', start: { date: '2026-11-20' }, end: { date: '2026-11-25' } }]), true);
  assert.strictEqual(touches([{ start: { dateTime: '2027-03-03T15:00:00-05:00' }, originalStartTime: { dateTime: '2027-01-07T15:00:00-05:00' } }]), true);
  assert.strictEqual(touches([{ start: { date: '2027-02-07' }, end: { date: '2027-02-08' } }]), true);
});
check('relevant: an event the last build read, moved out of the printed months, and a deletion with no date', () => {
  const ids = P.printEventIdHashes_(['abc123@google.com', 'def@google.com']);
  assert.strictEqual(touches([{ iCalUID: 'abc123@google.com', start: { dateTime: '2027-05-01T10:00:00-04:00' } }], ids), true);
  assert.strictEqual(touches([{ id: 'xyz', status: 'cancelled' }]), true);
});
check('not relevant: an edit far outside the printed months, or the last day of the window exclusive', () => {
  assert.strictEqual(touches([{ iCalUID: 'other@google.com', start: { dateTime: '2027-05-01T10:00:00-04:00' } }],
    P.printEventIdHashes_(['abc123@google.com'])), false);
  assert.strictEqual(touches([{ start: { dateTime: '2027-02-08T10:00:00-05:00' } }]), false);
  assert.strictEqual(touches([{ start: { date: '2026-11-01' }, end: { date: '2026-11-24' } }]), false);
  assert.strictEqual(touches([{ id: 'no-date', status: 'confirmed' }]), false);
  assert.strictEqual(touches([]), false);
});
check('event ids: short unique hashes, capped under the Script Properties limit', () => {
  assert.strictEqual(P.printEventIdHashes_(['a', 'a', '', 'b']).split(',').length, 2);
  assert.ok(/^[0-9a-f]{8}$/.test(P.printEventIdHash_('x@google.com')));
  const many = Array.from({ length: 2000 }, (_, i) => `id${i}@google.com`);
  const text = P.printEventIdHashes_(many);
  assert.ok(text.length <= K('PRINT_EVENT_IDS_MAX_CHARS') && !/,$/.test(text));
});

// 2. BATCHED -----------------------------------------------------------------
check('timing: five quiet minutes, fifteen at most for a burst, fifteen between drawn builds', () => {
  const now = 100 * MIN;
  const wait = (p, built) => P.printChangeWaitMs_(p, built, now);
  assert.strictEqual(wait({ firstAt: now, lastAt: now }, 0), 5 * MIN);              // one edit
  assert.strictEqual(wait({ firstAt: now - 6 * MIN, lastAt: now - 6 * MIN }, 0), 0); // quiet: go
  assert.strictEqual(wait({ firstAt: now - 12 * MIN, lastAt: now - MIN }, 0), 3 * MIN); // burst: capped
  assert.strictEqual(wait({ firstAt: now - 15 * MIN, lastAt: now }, 0), 0);          // burst: fifteen reached
  assert.strictEqual(wait({ firstAt: now - 6 * MIN, lastAt: now - 6 * MIN }, now - 5 * MIN), 10 * MIN); // gap
});

// 3. ONE TRIGGER -------------------------------------------------------------
const turnOn = () => {
  props[SETTINGS_KEY] = JSON.stringify({ enabled: true });
  P.readPublicPagesSettings_ = () => ({ repo: 'x/y', branch: 'main' });
};
const inWindowEvent = () => ({ summary: 'No Glee Club', start: { dateTime: new Date().toISOString() } });
check('queue: off does nothing', () => {
  reset();
  P.readPublicPagesSettings_ = () => null;
  assert.strictEqual(P.queuePrintRebuildForCalendarChanges_('cal', [inWindowEvent()]), false);
  assert.ok(!(PENDING_KEY in props) && triggers.length === 0);
});
check('queue: a printed edit is queued with one trigger, and a second edit keeps the first time', () => {
  reset(); turnOn();
  assert.strictEqual(P.queuePrintRebuildForCalendarChanges_('cal', [inWindowEvent()]), true);
  assert.strictEqual(triggers.length, 1);
  assert.strictEqual(triggers[0].handler, HANDLER);
  assert.ok(triggers[0].ms >= 4 * MIN && triggers[0].ms <= 5 * MIN);
  const first = JSON.parse(props[PENDING_KEY]);
  assert.strictEqual(P.queuePrintRebuildForCalendarChanges_('cal', [inWindowEvent()]), true);
  assert.strictEqual(triggers.length, 1, 'no second trigger');
  const second = JSON.parse(props[PENDING_KEY]);
  assert.strictEqual(second.firstAt, first.firstAt);
  assert.ok(second.lastAt >= first.lastAt);
});
check('queue: an edit outside the printed months queues nothing', () => {
  reset(); turnOn();
  assert.strictEqual(P.queuePrintRebuildForCalendarChanges_('cal',
    [{ summary: 'Gala', start: { dateTime: new Date(Date.now() + 200 * 24 * 3600 * 1000).toISOString() } }]), false);
  assert.ok(!(PENDING_KEY in props) && triggers.length === 0);
});
check('queue: never throws into onCalendarChange', () => {
  reset();
  P.readPublicPagesSettings_ = () => { throw new Error('boom'); };
  props[SETTINGS_KEY] = JSON.stringify({ enabled: true });
  assert.strictEqual(P.queuePrintRebuildForCalendarChanges_('cal', [inWindowEvent()]), false);
});

// 4 + 5. THE BUILD -----------------------------------------------------------
const realRead = P.printReadCalendarEvents_;
let calendarEvents = [];
P.printReadCalendarEvents_ = (from, to, uids) => {
  calendarReads++;
  if (uids) calendarEvents.forEach(e => uids.push(e.uid));
  return calendarEvents.map(e => e.ev);
};
const ev = (uid, title) => ({ uid, ev: { cal: 'Ashbridge Monthly', allDay: false, title, location: '', day: '2027-01-07', endDay: '2027-01-07', startMin: 600, endMin: 660 } });
check('build: the first build remembers what it read and clears the queue before it', () => {
  reset(); turnOn();
  calendarEvents = [ev('glee@google.com', 'Glee Club')];
  props[PENDING_KEY] = JSON.stringify({ firstAt: Date.now() - MIN, lastAt: Date.now() - MIN });
  const files = P.buildPrintScheduleFilesForPublish_({ afterChange: true });
  assert.ok(files.length > 0);
  assert.ok(props[INPUT_KEY] && props[BUILT_KEY]);
  assert.strictEqual(props[IDS_KEY], P.printEventIdHashes_(['glee@google.com']));
  assert.ok(!(PENDING_KEY in props));
});
check('build: after an edit that changed nothing printed, no files and no new build time', () => {
  props[BUILT_KEY] = '1';
  props[PENDING_KEY] = JSON.stringify({ firstAt: Date.now() - MIN, lastAt: Date.now() - MIN });
  const files = P.buildPrintScheduleFilesForPublish_({ afterChange: true });
  assert.strictEqual(files.length, 0);
  assert.strictEqual(props[BUILT_KEY], '1');
  assert.ok(!(PENDING_KEY in props), 'the check answers the queue too');
});
check('build: after an edit that did change a printed line, it draws', () => {
  calendarEvents = [ev('glee@google.com', 'No Glee Club')];
  const before = props[INPUT_KEY];
  const files = P.buildPrintScheduleFilesForPublish_({ afterChange: true });
  assert.ok(files.length > 0 && props[INPUT_KEY] !== before);
});
check('build: a forced build always draws, and edits queued after it started stay queued', () => {
  props[PENDING_KEY] = JSON.stringify({ firstAt: Date.now(), lastAt: Date.now() + 60 * MIN });
  const files = P.buildPrintScheduleFilesForPublish_({ force: true });
  assert.ok(files.length > 0);
  assert.ok(PENDING_KEY in props);
});
check('build: an ordinary afternoon run still builds nothing (Max, Dec 15)', () => {
  const reads = calendarReads;
  props[BUILT_KEY] = String(Date.now());
  assert.strictEqual(P.buildPrintScheduleFilesForPublish_({}).length, 0);
  assert.strictEqual(calendarReads, reads);
});
P.printReadCalendarEvents_ = realRead;

// 6. THE TRIGGER -------------------------------------------------------------
let publishCalls = [];
P.publishPublicPagesToGitHub_ = (snapshot, opts) => { publishCalls.push(opts); return { ok: true, pushed: ['print/a.svg'], failed: [] }; };
P.getScheduleSnapshot_ = () => ({ ok: true });
P.automationGateAllows = () => true;
P.isBootstrapActive = () => false;
P.workbookHeldElsewhere = () => false;
check('trigger: nothing queued, nothing done', () => {
  reset(); turnOn(); publishCalls = [];
  P.rebuildPrintSchedulesAfterCalendarChange();
  assert.strictEqual(publishCalls.length, 0);
  assert.strictEqual(triggers.length, 0);
});
check('trigger: still within the quiet minutes, it re-arms and does not publish', () => {
  reset(); turnOn(); publishCalls = [];
  props[PENDING_KEY] = JSON.stringify({ firstAt: Date.now() - MIN, lastAt: Date.now() - MIN });
  P.rebuildPrintSchedulesAfterCalendarChange();
  assert.strictEqual(publishCalls.length, 0);
  assert.strictEqual(triggers.length, 1);
  assert.ok(triggers[0].ms >= 3 * MIN && triggers[0].ms <= 4 * MIN);
});
check('trigger: quiet long enough, it publishes with printAfterChange and clears the queue', () => {
  reset(); turnOn(); publishCalls = [];
  props[PENDING_KEY] = JSON.stringify({ firstAt: Date.now() - 6 * MIN, lastAt: Date.now() - 6 * MIN });
  P.rebuildPrintSchedulesAfterCalendarChange();
  assert.strictEqual(publishCalls.length, 1);
  assert.strictEqual(publishCalls[0].printAfterChange, true);
  assert.ok(!publishCalls[0].printForce && !publishCalls[0].printRedrawAll);
  assert.ok(!(PENDING_KEY in props) && triggers.length === 0);
});
check('trigger: a sync holding the workbook means check back later', () => {
  reset(); turnOn(); publishCalls = [];
  P.workbookHeldElsewhere = () => true;
  props[PENDING_KEY] = JSON.stringify({ firstAt: Date.now() - 6 * MIN, lastAt: Date.now() - 6 * MIN });
  P.rebuildPrintSchedulesAfterCalendarChange();
  P.workbookHeldElsewhere = () => false;
  assert.strictEqual(publishCalls.length, 0);
  assert.strictEqual(triggers.length, 1);
  assert.ok(PENDING_KEY in props);
});
check('trigger: automation paused drops the queue', () => {
  reset(); turnOn(); publishCalls = [];
  P.automationGateAllows = () => false;
  props[PENDING_KEY] = JSON.stringify({ firstAt: Date.now() - 6 * MIN, lastAt: Date.now() - 6 * MIN });
  P.rebuildPrintSchedulesAfterCalendarChange();
  P.automationGateAllows = () => true;
  assert.strictEqual(publishCalls.length, 0);
  assert.ok(!(PENDING_KEY in props) && triggers.length === 0);
});

// 7. WIRING ------------------------------------------------------------------
check('wiring: 19 queues only for a delta the sync ignored; the publisher passes the flag', () => {
  const fs = require('fs');
  const path = require('path');
  const nineteen = fs.readFileSync(path.join(__dirname, '../19_calendar_incremental_sync.gs'), 'utf8');
  const ignored = nineteen.slice(nineteen.indexOf('if (!relevant) {'), nineteen.indexOf('invalidateCalendarEventsCache();'));
  assert.ok(/queuePrintRebuildForCalendarChanges_\(calendarId, changedEvents\);\s*return;/.test(ignored));
  assert.strictEqual((nineteen.match(/queuePrintRebuildForCalendarChanges_/g) || []).length, 1);
  assert.ok(/afterChange: !!opts\.printAfterChange/.test(src));
  assert.strictEqual(P.printBuildIsDue_({ afterChange: true }, '2026-12-18', 14, '2026-12-18'), true);
  assert.strictEqual(typeof P.rebuildPrintSchedulesAfterCalendarChange, 'function');
});

if (failures) { console.log(`${failures} failing`); process.exit(1); }
