// REWRITE EVENT LINKS — which upcoming events with no form are a fault
// (classifyEventWithoutForm_, section 4f in 26).
//
//   A [No Registration] date has no form by design — by its row or its title.
//   A date past the ordinary sync window with no row is not synced yet.
//   Anything else with no form is the fault the office is told about.
const vm = require('vm');
const src = require('./helpers/source').readSource();

let failures = 0;
function check(name, actual, expected) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a === e) {
    console.log(`  ok   ${name}`);
  } else {
    failures++;
    console.log(`  FAIL ${name}\n       expected ${e}\n       got      ${a}`);
  }
}

const store = {};
const sandbox = {
  console: { log: () => {} },
  Utilities: { getUuid: () => 'uuid-1', sleep: () => {}, formatDate: d => d.toISOString().slice(0, 10) },
  PropertiesService: {
    getScriptProperties: () => ({ getProperty: k => store[k] || null, setProperty: (k, v) => { store[k] = v; }, deleteProperty: k => { delete store[k]; } }),
    getDocumentProperties: () => ({ getProperty: k => store[k] || null, setProperty: (k, v) => { store[k] = v; }, deleteProperty: k => { delete store[k]; } })
  },
  SpreadsheetApp: { getActiveSpreadsheet: () => null, getActive: () => null, getUi: () => { throw new Error('no ui'); } },
  FormApp: { ItemType: {} }, CalendarApp: {}, DriveApp: {}, HtmlService: {}, LockService: {},
  Session: { getScriptTimeZone: () => 'America/New_York', getEffectiveUser: () => ({ getEmail: () => '' }) },
  ScriptApp: {}, MailApp: {}, DocumentApp: {}, UrlFetchApp: {}, Calendar: {}, MimeType: {}
};
vm.createContext(sandbox);
vm.runInContext(src + `
;this.classify = classifyEventWithoutForm_;
this.isNoRegistrationColumnValue = isNoRegistrationColumnValue;
`, sandbox);

const ordinaryEnd = new Date('2027-02-28T23:59:59');
const feb = new Date('2027-02-10T10:00:00');
const mar = new Date('2027-03-10T10:00:00');
const plain = { legacyNoRegistration: false };

console.log('no form by design');
check('a [No Registration] row', sandbox.classify({ formId: '', noRegistration: true }, plain, feb, ordinaryEnd), 'noRegistration');
check('a [No Registration] title with no row yet', sandbox.classify(undefined, { legacyNoRegistration: true }, mar, ordinaryEnd), 'noRegistration');
check('the row tick reads as the session table writes it', sandbox.isNoRegistrationColumnValue(true), true);

console.log('not synced yet');
check('next month, no row', sandbox.classify(undefined, plain, mar, ordinaryEnd), 'notSyncedYet');

console.log('a real fault');
check('inside the window, no row', sandbox.classify(undefined, plain, feb, ordinaryEnd), 'noForm');
check('a row with no form inside the window', sandbox.classify({ formId: '', noRegistration: false }, plain, feb, ordinaryEnd), 'noForm');
check('a row past the window whose form will not open', sandbox.classify({ formId: 'x', noRegistration: false }, plain, mar, ordinaryEnd), 'noForm');
check('no window known', sandbox.classify(undefined, plain, mar, null), 'noForm');

if (failures) {
  console.log(`\n${failures} failure(s)`);
  process.exit(1);
}
console.log('\nall passed');
