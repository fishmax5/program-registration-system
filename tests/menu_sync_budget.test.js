// A SYNC STARTED FROM THE MENU MUST FIT IN A MENU EXECUTION.
//
// Apps Script stops a person's click at six minutes, whatever the account; a
// trigger on Workspace gets thirty. Config's Sync_Minutes_Per_Run (25 by
// default) is sized for the trigger, and every menu press of a sync used to
// run on it — so "Update Everything Now" ran a 25-minute calendar slice and
// then a 25-minute registration slice inside six minutes, and Caroline got
// "Exceeded maximum execution time" (Dec 2026). This pins:
//
//   1. the per-run budget is the Config one in a trigger, and well under the
//      interactive ceiling when there is a UI;
//   2. both sliced syncs build their job on that per-run budget;
//   3. Update Everything Now runs ONE sync slice here, starts the registration
//      sync by trigger instead of running it, and says so in an alert;
//   4. that trigger's handler opens a registration window like a menu press.
const assert = require('assert');
const vm = require('vm');
const { readSource } = require('./helpers/source');

let UI = null;
const sandbox = {
  console: { log: () => {} },
  Utilities: { formatDate: d => String(d), getUuid: () => 'u', sleep: () => {} },
  PropertiesService: (() => {
    const store = {};
    const p = {
      getProperty: k => (k in store ? store[k] : null),
      setProperty: (k, v) => { store[k] = String(v); return p; },
      deleteProperty: k => { delete store[k]; return p; },
      getProperties: () => Object.assign({}, store)
    };
    return { getScriptProperties: () => p, getUserProperties: () => p, getDocumentProperties: () => p };
  })(),
  SpreadsheetApp: {
    getActiveSpreadsheet: () => null,
    getActive: () => null,
    getUi: () => { if (!UI) throw new Error('no ui'); return UI; },
    flush: () => {}
  },
  FormApp: { ItemType: {} }, CalendarApp: {}, DriveApp: {}, HtmlService: {}, LockService: {},
  Session: { getScriptTimeZone: () => 'America/New_York', getEffectiveUser: () => ({ getEmail: () => 'a@b.c' }) },
  ScriptApp: {}, MailApp: {}, DocumentApp: {}, UrlFetchApp: {}, Calendar: {}, CacheService: {}
};
vm.createContext(sandbox);
vm.runInContext(readSource() + `
this.DEFAULT_SYNC_BUDGET_MINUTES = DEFAULT_SYNC_BUDGET_MINUTES;
this.INTERACTIVE_SYNC_BUDGET_MINUTES = INTERACTIVE_SYNC_BUDGET_MINUTES;
this.INTERACTIVE_EXECUTION_CEILING_MINUTES = INTERACTIVE_EXECUTION_CEILING_MINUTES;
this.REGISTRATION_SYNC_AFTER_MENU_HANDLER = REGISTRATION_SYNC_AFTER_MENU_HANDLER;
`, sandbox, { filename: 'program.gs' });

const MIN = 60 * 1000;
const alerts = [];
const fakeUi = { ButtonSet: { OK: 'OK' }, alert: (t, b) => { alerts.push({ t, b }); } };
sandbox.log = () => {};
sandbox.toastIfPossible = () => {};
sandbox.getSyncSliceBudgetMs = () => sandbox.DEFAULT_SYNC_BUDGET_MINUTES * MIN;

// --- 1. The budget per run. ---------------------------------------------------
UI = null;
assert.strictEqual(sandbox.getSyncSliceBudgetMsForThisRun(), 25 * MIN,
  'a trigger run keeps the Config budget');
UI = fakeUi;
const interactive = sandbox.getSyncSliceBudgetMsForThisRun();
const ceiling = sandbox.INTERACTIVE_EXECUTION_CEILING_MINUTES * MIN;
assert.strictEqual(ceiling, 6 * MIN, 'the user-execution ceiling is six minutes');
assert.ok(interactive <= ceiling / 2,
  `a menu run's budget (${interactive / MIN} min) leaves at least half of the 6-minute ceiling as headroom`);
sandbox.getSyncSliceBudgetMs = () => 2 * MIN;
assert.strictEqual(sandbox.getSyncSliceBudgetMsForThisRun(), 2 * MIN, 'a smaller Config budget is kept');
sandbox.getSyncSliceBudgetMs = () => 25 * MIN;
console.log('ok — per-run budget');

// --- 2. Both sliced syncs build on it. ----------------------------------------
const jobs = [];
sandbox.runSlicedJob = job => { jobs.push(job); return { finished: true }; };
sandbox.getSlicedJobState = () => null;
sandbox.saveSlicedJobState = () => {};
sandbox.clearSlicedJobState = () => {};
sandbox.newRegistrationSyncPlan = () => ({});
sandbox.runCalendarSyncSlice({ openWindow: true });
sandbox.runRegistrationSyncSlice({ openWindow: true });
assert.strictEqual(jobs.length, 2);
jobs.forEach(j => {
  assert.ok(j.budgetMs <= ceiling / 2, `${j.label}: menu budget ${j.budgetMs / MIN} min`);
  assert.ok(j.watchdogDelayMs > ceiling,
    `${j.label}: the watchdog must not fire inside a still-running menu slice`);
});
console.log('ok — both syncs use the per-run budget');

// --- 3. Update Everything Now. ------------------------------------------------
const order = [];
let triggers = [];
sandbox.ScriptApp = {
  getProjectTriggers: () => triggers.map(h => ({ getHandlerFunction: () => h })),
  deleteTrigger: t => { triggers = triggers.filter(h => h !== t.getHandlerFunction()); },
  newTrigger: h => ({ timeBased: () => ({ after: () => ({ create: () => { triggers.push(h); } }) }) })
};
sandbox.getLastSyncTime = () => new Date(0);
sandbox.syncCalendars = () => {
  order.push(['syncCalendars', sandbox.getSyncSliceBudgetMsForThisRun()]);
  return { finished: false };
};
sandbox.syncRegistrations = e => { order.push(['syncRegistrations', e]); };
alerts.length = 0;
sandbox.syncEverythingNow();
assert.deepStrictEqual(order.map(o => o[0]), ['syncCalendars'],
  'only the calendar slice runs inside the menu execution');
assert.ok(order[0][1] <= ceiling / 2);
assert.deepStrictEqual(triggers, [sandbox.REGISTRATION_SYNC_AFTER_MENU_HANDLER],
  'the registration sync is started by a one-off trigger');
assert.strictEqual(alerts.length, 1, 'the person is told the work continues');
assert.ok(/background/i.test(alerts[0].b) && /still being read/.test(alerts[0].b));
// A second press replaces the pending trigger rather than stacking another.
sandbox.syncEverythingNow();
assert.strictEqual(triggers.length, 1);
console.log('ok — Update Everything Now hands off and alerts');

// --- 4. The handler. ----------------------------------------------------------
order.length = 0;
UI = null;
sandbox.startRegistrationSyncAfterMenu();
assert.deepStrictEqual(order, [['syncRegistrations', undefined]],
  'called with no event, so the every-three-hours rule does not hold it back');
assert.strictEqual(triggers.length, 0, 'the spent trigger is removed');
console.log('ok — the trigger handler');
