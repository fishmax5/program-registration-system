// NO CALENDAR GUESTS (December 2026). The program calendars are public and
// embedded on the website, so no program event may carry guests: the invite
// switch is always off, the hourly pass adds nobody, and moving a date to the
// other calendar never carries guests across.
const assert = require('assert');
const vm = require('vm');
const src = require('./helpers/source').readSource();

const calls = [];
let listItems = [];
const sandbox = {
  console: { log: () => {} },
  Utilities: { formatDate: () => '', sleep: () => {} },
  PropertiesService: { getScriptProperties: () => ({ getProperty: () => null, setProperty: () => {}, deleteProperty: () => {} }) },
  SpreadsheetApp: { getActiveSpreadsheet: () => null, getActive: () => null },
  FormApp: { ItemType: {} }, CalendarApp: {}, DriveApp: {}, HtmlService: {}, LockService: {},
  Session: { getScriptTimeZone: () => 'America/New_York', getEffectiveUser: () => ({ getEmail: () => 't@e.com' }) },
  ScriptApp: {}, MailApp: {}, DocumentApp: {}, UrlFetchApp: {}, CacheService: {},
  Calendar: {
    Events: {
      list: () => ({ items: listItems }),
      insert: (resource, calendarId, options) => { calls.push({ op: 'insert', resource, calendarId, options }); return { id: 'copy1' }; },
      move: (from, id, to, options) => { calls.push({ op: 'move', from, id, to, options }); return {}; },
      patch: (resource, calendarId, id, options) => { calls.push({ op: 'patch', resource, calendarId, id, options }); return {}; },
      remove: (calendarId, id, options) => { calls.push({ op: 'remove', calendarId, id, options }); }
    }
  }
};
vm.createContext(sandbox);
vm.runInContext(src + `
;this.shouldInviteRegistrants = shouldInviteRegistrants;
this.inviteRegistrantsToCalendarEvents = inviteRegistrantsToCalendarEvents;
this.relocateMoveCalendarEvent_ = relocateMoveCalendarEvent_;
log = function () {};
`, sandbox);

const START = new Date('2026-12-14T15:30:00Z');
const END = new Date('2026-12-14T16:30:00Z');
const fakeEvent = () => ({
  getStartTime: () => START, getEndTime: () => END, getTitle: () => 'Walking Club', isAllDayEvent: () => false
});
const guests = [{ email: 'member@example.com' }];

// 1. The switch is off whatever the Config tab says, and the hourly pass is a
//    no-op that never opens the workbook or a calendar.
{
  sandbox.SpreadsheetApp.getActiveSpreadsheet = () => { throw new Error('the pass must not read the workbook'); };
  assert.strictEqual(sandbox.shouldInviteRegistrants(), false);
  const result = sandbox.inviteRegistrantsToCalendarEvents(null, null);
  assert.strictEqual(result.skipped, true);
  assert.strictEqual(result.invited, 0);
  assert.strictEqual(calls.length, 0);
  sandbox.SpreadsheetApp.getActiveSpreadsheet = () => null;
}

// 2. A recurring date moved to the other calendar arrives with no guests.
{
  calls.length = 0;
  listItems = [{ id: 'abc_1', recurringEventId: 'abc', summary: 'Walking Club',
    start: { dateTime: START.toISOString() }, end: { dateTime: END.toISOString() }, attendees: guests }];
  sandbox.relocateMoveCalendarEvent_('from@group', 'to@group', fakeEvent());
  const insert = calls.filter(c => c.op === 'insert')[0];
  assert.ok(insert, 'the copy was inserted');
  assert.strictEqual(insert.resource.attendees, undefined);
  assert.strictEqual(insert.options.sendUpdates, 'none');
}

// 3. A one-off event moved to the other calendar has its guests taken off
//    there, quietly.
{
  calls.length = 0;
  listItems = [{ id: 'one1', summary: 'Walking Club',
    start: { dateTime: START.toISOString() }, end: { dateTime: END.toISOString() }, attendees: guests }];
  sandbox.relocateMoveCalendarEvent_('from@group', 'to@group', fakeEvent());
  assert.deepStrictEqual(calls.map(c => c.op), ['move', 'patch']);
  assert.strictEqual(JSON.stringify(calls[1].resource), JSON.stringify({ attendees: [] }));
  assert.strictEqual(calls[1].calendarId, 'to@group');
  assert.strictEqual(calls[1].options.sendUpdates, 'none');
}

// 4. A one-off event with no guests is just moved.
{
  calls.length = 0;
  listItems = [{ id: 'one2', summary: 'Walking Club',
    start: { dateTime: START.toISOString() }, end: { dateTime: END.toISOString() } }];
  sandbox.relocateMoveCalendarEvent_('from@group', 'to@group', fakeEvent());
  assert.deepStrictEqual(calls.map(c => c.op), ['move']);
}

console.log('no_calendar_guests: all passed');
