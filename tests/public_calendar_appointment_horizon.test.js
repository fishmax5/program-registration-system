// ============================================================================
// APPOINTMENT DATES REACH THE PUBLIC CALENDAR AS FAR AS THEIR FORM DOES
//
// An appointment ([Personalized Assistance]) form offers three months of dates
// (assistanceFormWindow, 94). The public page stopped at the ordinary edge
// (publicCalendarHorizonKey_, 86), so the third month had a working form and
// could not be found on the page, not even by search. Pins:
//
//   1. publicAppointmentHorizonKey_ is the end of the appointment window, and
//      never earlier than the ordinary edge.
//   2. buildPublicSessionRow keeps an appointment row up to that edge, and
//      still drops an ordinary row past the ordinary edge.
//   3. Called the old way (no fifth argument), nothing changes.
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

// ---------------------------------------------------------------------------
// 1. The appointment edge
// ---------------------------------------------------------------------------
{
  const dec1 = new Date(2026, 11, 1, 14, 0);
  // The ordinary edge on Dec 1 is Jan 31 (60 days, rounded to month end).
  const ordinary = '2027-01-31';
  assert.strictEqual(sandbox.publicAppointmentHorizonKey_(dec1, ordinary), '2027-02-28',
    'on Dec 1 an appointment row reaches the end of February, like its form');
  assert.strictEqual(sandbox.publicAppointmentHorizonKey_(dec1, '2027-03-31'), '2027-03-31',
    'never earlier than the ordinary edge');
}

// ---------------------------------------------------------------------------
// 2 & 3. Which rows the page keeps
// ---------------------------------------------------------------------------
{
  const today = new Date();
  const dayAt = n => new Date(today.getFullYear(), today.getMonth(), today.getDate() + n, 10, 30);
  const todayKey = key(today);
  const horizonKey = key(dayAt(60));
  const appointmentHorizonKey = key(dayAt(89));
  const late = dayAt(80); // past the ordinary edge, inside the appointment one

  const appt = row({
    Event_Date: late, Location: 'Ashbridge', Clean_Title: 'Medicare Counseling',
    Event_ID: 'EVAPPT', Personalized_Assistance: true,
    Form_Response_Link: '=HYPERLINK("https://docs.google.com/forms/d/e/x/viewform","View Live Form")'
  });
  const ordinary = row({
    Event_Date: late, Location: 'Ashbridge', Clean_Title: 'World Affairs', Event_ID: 'EVORD'
  });
  const tooLate = row({
    Event_Date: dayAt(120), Location: 'Ashbridge', Clean_Title: 'Medicare Counseling',
    Event_ID: 'EVAPPT2', Personalized_Assistance: true
  });

  const kept = sandbox.buildPublicSessionRow(appt, map, todayKey, horizonKey, appointmentHorizonKey);
  assert.ok(kept, 'an appointment date past the ordinary edge is on the page');
  assert.strictEqual(kept.appointment, true);
  assert.strictEqual(kept.title, 'Medicare Counseling');

  assert.strictEqual(sandbox.buildPublicSessionRow(ordinary, map, todayKey, horizonKey, appointmentHorizonKey),
    null, 'an ordinary program keeps the ordinary edge');
  assert.strictEqual(sandbox.buildPublicSessionRow(tooLate, map, todayKey, horizonKey, appointmentHorizonKey),
    null, 'an appointment date past its own window is still off');
  assert.strictEqual(sandbox.buildPublicSessionRow(appt, map, todayKey, horizonKey),
    null, 'called the old way, the old edge holds');
}

console.log('public_calendar_appointment_horizon: ok');
