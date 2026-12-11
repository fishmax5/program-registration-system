// ============================================================================
// A [GROUPED] COURSE ON THE PUBLIC PAGE SHOWS ITS WHOLE RUN, LIKE ITS FORM
//
// Dec 2026 (HOLD for AARP Tax Help, Feb 17 -> Apr 14): once the lookahead
// touches a Grouped run, its form carries every date (24a). The page stopped at
// the ordinary edge (Feb 28), so March and April were on the form and nowhere
// on the page. Pins:
//
//   1. publicOpenGroupedForms_ collects the forms of Grouped rows dated today
//      -> the ordinary edge, and no others.
//   2. buildPublicSessionRow keeps a Grouped row past the edge when its form is
//      one of them, and still drops: an ordinary row, a Grouped row on another
//      form, a Grouped course that has not reached the window yet.
//   3. Called the old way (no sixth argument), nothing changes.
// ============================================================================
const assert = require('assert');
const vm = require('vm');
const { readSource } = require('./helpers/source');

const sandbox = {
  console: { log: () => {} },
  Utilities: {
    formatDate: (d, tz, pattern) => {
      const x = new Date(d);
      const pad = n => String(n).padStart(2, '0');
      if (pattern === 'yyyy-MM-dd') return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`;
      return x.toISOString();
    },
    sleep: () => {}
  },
  PropertiesService: { getScriptProperties: () => ({ getProperty: () => null, setProperty: () => {} }) },
  SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSpreadsheetTimeZone: () => 'America/New_York' }) },
  FormApp: { ItemType: {} }, CalendarApp: {}, DriveApp: {}, HtmlService: {}, LockService: {},
  Session: { getScriptTimeZone: () => 'America/New_York' },
  ScriptApp: {}, MailApp: {}, DocumentApp: {}, UrlFetchApp: {}, Calendar: {}, CacheService: {}
};
vm.createContext(sandbox);
vm.runInContext(readSource() + `
this.HEADERS = HEADERS;
this.getIndexMap = getIndexMap;
`, sandbox, { filename: 'program.gs' });
sandbox.log = () => {};

const headers = sandbox.HEADERS.All_Program_Sessions;
const map = sandbox.getIndexMap(headers);
const key = d => sandbox.formatDateKey(d);

function row(fields) {
  const out = new Array(headers.length).fill('');
  Object.keys(fields).forEach(k => { out[map[k]] = fields[k]; });
  return out;
}

const today = new Date();
const dayAt = n => new Date(today.getFullYear(), today.getMonth(), today.getDate() + n, 10, 30);
const todayKey = key(today);
const horizonKey = key(dayAt(60));
const appointmentHorizonKey = key(dayAt(110));
const link = '=HYPERLINK("https://docs.google.com/forms/d/e/x/viewform","View Live Form")';

const tax = n => row({
  Event_Date: dayAt(n), Location: 'Ashbridge', Clean_Title: 'HOLD for AARP Tax Help',
  Event_ID: `EVTAX${n}`, Type_Tag: 'Grouped', Form_ID: 'FORM-TAX', Form_Response_Link: link
});
const early = tax(50);   // inside the window
const late = tax(100);   // past the ordinary edge, on the same form
const otherForm = row({
  Event_Date: dayAt(100), Location: 'Ashbridge', Clean_Title: 'Memoir Writing',
  Event_ID: 'EVMEM', Type_Tag: 'Grouped', Form_ID: 'FORM-MEMOIR', Form_Response_Link: link
});
const ordinary = row({
  Event_Date: dayAt(100), Location: 'Ashbridge', Clean_Title: 'World Affairs',
  Event_ID: 'EVORD', Type_Tag: 'Regular', Form_ID: 'FORM-TAX', Form_Response_Link: link
});
const past = row({
  Event_Date: dayAt(-3), Location: 'Ashbridge', Clean_Title: 'HOLD for AARP Tax Help',
  Event_ID: 'EVTAXPAST', Type_Tag: 'Grouped', Form_ID: 'FORM-OLD'
});

// 1.
const open = sandbox.publicOpenGroupedForms_([early, late, otherForm, ordinary, past], map, todayKey, horizonKey);
assert.deepStrictEqual(Object.keys(open), ['FORM-TAX'],
  'only a Grouped course with a date inside the window counts');

// 2.
const kept = sandbox.buildPublicSessionRow(late, map, todayKey, horizonKey, appointmentHorizonKey, open);
assert.ok(kept, 'a later date of an open Grouped course is on the page');
assert.strictEqual(kept.dateKey, key(dayAt(100)));
assert.ok(sandbox.buildPublicSessionRow(early, map, todayKey, horizonKey, appointmentHorizonKey, open),
  'its date inside the window still is');
assert.strictEqual(sandbox.buildPublicSessionRow(otherForm, map, todayKey, horizonKey, appointmentHorizonKey, open),
  null, 'a Grouped course that has not reached the window stays off');
assert.strictEqual(sandbox.buildPublicSessionRow(ordinary, map, todayKey, horizonKey, appointmentHorizonKey, open),
  null, 'an ordinary row keeps the ordinary edge, even on that form');
assert.strictEqual(sandbox.buildPublicSessionRow(past, map, todayKey, horizonKey, appointmentHorizonKey, open),
  null, 'a past date is still off');

// 3.
assert.strictEqual(sandbox.buildPublicSessionRow(late, map, todayKey, horizonKey, appointmentHorizonKey),
  null, 'called the old way, the old edge holds');

console.log('public_calendar_grouped_run: ok');
