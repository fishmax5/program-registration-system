#!/usr/bin/env node
// PREVIEW THE PRINTED SCHEDULES (99zzs) WITHOUT APPS SCRIPT.
//
//   node tools/print-schedules/preview.js EVENTS.json YYYY-MM-DD OUT_DIR [SETTINGS.json]
//
// SETTINGS.json (optional) is merged over the defaults, for example
// { "backgrounds": { "monthly": "month.png" }, "overlay": { "textOpacity": 1 } }.
// Background files go in OUT_DIR/backgrounds/.
// EVENTS.json is a list of calendar events as the Google Calendar API gives
// them, flattened: [{ cal: 'Narberth'|'Ashbridge'|'Zoom', title, allDay,
// start, end }] where start/end are ISO date-times (or plain dates for all-day
// events). The script runs the real builder from the .gs files, as of the
// given day, and writes every file it would publish into OUT_DIR. Render them
// with render_print.py to see the PNG and PDF copies the GitHub Action makes.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { readSource } = require('../../tests/helpers/source');

const [eventsPath, today, outDir, settingsPath] = process.argv.slice(2);
if (!eventsPath || !/^\d{4}-\d{2}-\d{2}$/.test(today || '') || !outDir) {
  console.error('usage: preview.js EVENTS.json YYYY-MM-DD OUT_DIR [SETTINGS.json]');
  process.exit(2);
}

const NY = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
});
function local(iso) {
  const parts = {};
  NY.formatToParts(new Date(iso)).forEach(p => { parts[p.type] = p.value; });
  return { day: `${parts.year}-${parts.month}-${parts.day}`, min: Number(parts.hour) * 60 + Number(parts.minute) };
}
const events = JSON.parse(fs.readFileSync(eventsPath, 'utf8')).map(e => {
  if (e.allDay || /^\d{4}-\d{2}-\d{2}$/.test(e.start)) {
    return { cal: e.cal, allDay: true, title: e.title, location: e.location || '', day: e.start.slice(0, 10), endDay: e.end.slice(0, 10) };
  }
  const s = local(e.start), f = local(e.end);
  return { cal: e.cal, allDay: false, title: e.title, location: e.location || '', day: s.day, endDay: s.day,
    startMin: s.min, endMin: f.day === s.day ? f.min : 24 * 60 };
});

const sandbox = {
  console, Utilities: {}, PropertiesService: {}, CalendarApp: {}, HtmlService: {}, LockService: {},
  SpreadsheetApp: { getActiveSpreadsheet: () => null },
  Session: { getScriptTimeZone: () => 'America/New_York', getEffectiveUser: () => ({ getEmail: () => '' }) },
  FormApp: { ItemType: {} }, DriveApp: {}, ScriptApp: {}, MailApp: {}, DocumentApp: {}, UrlFetchApp: {}, Calendar: {}
};
vm.createContext(sandbox);
vm.runInContext(`${readSource()}\n;this.__build = printBuildScheduleFiles_;`, sandbox, { filename: 'program.gs' });

const settings = { allLinksUrl: 'https://www.newhorizonsseniorcenter.org/' };
const extra = settingsPath ? JSON.parse(fs.readFileSync(settingsPath, 'utf8')) : {};
const built = sandbox.__build(events, today, Object.assign({}, settings, extra));
fs.mkdirSync(outDir, { recursive: true });
built.files.forEach(f => fs.writeFileSync(path.join(outDir, f.name), f.content));
console.log(`${built.files.length} files in ${outDir}`);
const m = built.manifest;
console.log(JSON.stringify({ closures: m.closures, held: m.held, checks: m.checks, dropped: m.dropped, tight: m.tight }, null, 1));
