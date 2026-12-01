// A [GROUPED] SERIES GETS ONE FORM FOR ITS WHOLE RUN (24a, December 2026).
//
// Monday T'ai Chi (Winter) runs January and February. On December 1 the
// lookahead reached the end of January, and the form offered January only:
// half a class. Once the lookahead touches a grouped run, the form now carries
// every date of it. What this pins:
//
//   1. the trim keeps a grouped run past the horizon, and only that run;
//   2. per-month programs, and standing programs longer than a course, keep
//      the horizon they always had;
//   3. the read past the window finds the run's later dates on the calendar,
//      by exact title, without doubling a date the window already read.
const vm = require('vm');
const src = require('./helpers/source').readSource();

const pad = n => String(n).padStart(2, '0');
const sandbox = {
  console: { log: () => {} },
  Utilities: {
    formatDate: (d, tz, fmt) => (fmt === 'yyyy-MM-dd'
      ? `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` : d.toISOString()),
    sleep: () => {}
  },
  PropertiesService: { getScriptProperties: () => ({ getProperty: () => null, setProperty: () => {} }) },
  SpreadsheetApp: { getActiveSpreadsheet: () => null, getActive: () => null, flush: () => {} },
  FormApp: { ItemType: {}, PageNavigationType: {} },
  CalendarApp: {}, DriveApp: {}, HtmlService: {}, LockService: {},
  Session: { getScriptTimeZone: () => 'America/New_York', getEffectiveUser: () => ({ getEmail: () => 't@e.com' }) },
  ScriptApp: {}, MailApp: {}, DocumentApp: {}, UrlFetchApp: {}, Calendar: {}
};
vm.createContext(sandbox);
vm.runInContext(src + `
;this.trimGroupsToFormWindows = trimGroupsToFormWindows;
this.addGroupedRunsPastWindow_ = addGroupedRunsPastWindow_;
this.groupedRunSearchWord_ = groupedRunSearchWord_;
this.log = function () {};
// The settings a description would add are not what this file is about.
resolveEventSettings = function (ev, parsed) { return {}; };
`, sandbox, { filename: 'program.gs' });

let failures = 0;
function check(name, actual, expected) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) { failures++; console.log(`FAIL ${name}\n  got      ${a}\n  expected ${e}`); }
  else console.log(`ok   ${name}`);
}

const DAY = 24 * 60 * 60 * 1000;
const horizon = new Date(2027, 0, 31, 23, 59, 59); // end of January
const at = (y, m, d) => new Date(y, m, d, 10, 0);
const weekly = (from, count) => Array.from({ length: count }, (_, i) => new Date(from.getTime() + i * 7 * DAY));
const group = (isFixed, dates) => ({
  cleanTitle: "Monday T'ai Chi (Winter)", isFixed, isAssistance: false,
  sessions: dates.map(d => ({ event: { getStartTime: () => d } }))
});
const keptDates = g => g.sessions.map(s => s.event.getStartTime().getDate() + '/' + (s.event.getStartTime().getMonth() + 1));

// --- 1. the trim ---------------------------------------------------------------
{
  const winter = weekly(at(2027, 0, 4), 8); // Jan 4 .. Feb 22
  const [g] = sandbox.trimGroupsToFormWindows([group(true, winter)], { ordinaryEnd: horizon });
  check('a grouped run the horizon touches keeps every date, February included', g.sessions.length, 8);

  const spring = weekly(at(2027, 3, 5), 6); // April, after a five-week break
  const [g2] = sandbox.trimGroupsToFormWindows([group(true, winter.concat(spring))], { ordinaryEnd: horizon });
  check('...but the same title again after a long break is a new run, and waits', g2.sessions.length, 8);

  check('a grouped run the horizon does not touch at all is still dropped',
    sandbox.trimGroupsToFormWindows([group(true, spring)], { ordinaryEnd: horizon }).length, 0);

  const [monthly] = sandbox.trimGroupsToFormWindows([group(false, winter)], { ordinaryEnd: horizon });
  check('a per-month program keeps the horizon (its form is one month)', monthly.sessions.length, 4);

  const standing = weekly(at(2027, 0, 4), 40); // a whole year typed [Grouped]
  const [g3] = sandbox.trimGroupsToFormWindows([group(true, standing)], { ordinaryEnd: horizon });
  check('a standing program longer than a course keeps the horizon too', keptDates(g3).length, 4);
}

// --- 2. the read past the window ------------------------------------------------
{
  const ev = (title, start, opts) => ({
    getTitle: () => title, getStartTime: () => start,
    getId: () => (opts && opts.id) || title + start.getTime(),
    isAllDayEvent: () => !!(opts && opts.allDay)
  });
  const TITLE = "Monday T'ai Chi (Winter) [Grouped]";
  const readEnd = horizon;
  const inWindow = weekly(at(2027, 0, 4), 4).map(d => ev(TITLE, d));
  const later = weekly(at(2027, 1, 1), 4).map(d => ev(TITLE, d));
  const searches = [];
  sandbox.CalendarApp.getCalendarById = id => ({
    getEvents: (from, to, opts) => {
      searches.push({ id, word: opts && opts.search, from: from.getTime() === readEnd.getTime() });
      return later.concat([
        ev('Monday Yoga [Grouped]', at(2027, 1, 2)), // the search word matches; the title does not
        ev("*Monday T'ai Chi (Winter) [Grouped]", at(2027, 1, 3)), // tentative
        ev(TITLE, at(2027, 1, 4), { allDay: true }),
        inWindow[3] // a date straddling the edge the window already read
      ]);
    }
  });
  const parse = (e, calendarId) => {
    const parsed = sandbox.parseEventTitle(e.getTitle());
    sandbox.assignEventSettings(parsed, { isFixed: /\[Grouped\]/.test(e.getTitle()) });
    return { event: e, parsed, calendarId, locationName: 'Ashbridge' };
  };
  const sessions = inWindow.map(e => parse(e, 'ash'))
    .concat([parse(ev('Book Club [Grouped]', at(2026, 11, 2)), 'ash')]); // ended long before the edge
  const added = sandbox.addGroupedRunsPastWindow_(sessions, readEnd);
  check('February\'s four dates are read and added, nothing else', added, 4);
  check('...with the same title, calendar and building as the window\'s',
    sessions.slice(-4).every(s => s.parsed.cleanTitle === sessions[0].parsed.cleanTitle
      && s.calendarId === 'ash' && s.locationName === 'Ashbridge'), true);
  check('only the program near the edge is searched, from the edge on', searches.length === 1 && searches[0].from, true);
  check('...by the title\'s longest plain word', searches[0].word, 'Monday');
  check('a calendar that cannot be read leaves the program as it was', (() => {
    sandbox.CalendarApp.getCalendarById = () => { throw new Error('nope'); };
    return sandbox.addGroupedRunsPastWindow_(inWindow.map(e => parse(e, 'ash')), readEnd);
  })(), 0);
}

console.log(failures ? `\n${failures} failed` : '\nAll grouped whole-run checks passed');
process.exit(failures ? 1 : 0);
