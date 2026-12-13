// THE PUBLIC PROGRAM CALENDAR (sections 17 and 17a) — the one page here that
// a stranger opens, on a link that may be printed.
//
// What has to hold, and what each one costs when it does not:
//
//   1. NO NAMES LEAVE THE WORKBOOK. The snapshot is built from the SESSION
//      tab and carries a fixed set of fields. A page on the open internet
//      that grew a roster field would be a privacy incident, not a bug, so
//      the field list is pinned here rather than described in a comment.
//   2. THE LINK IS THE ONE IN THE FORMULA. Form_Response_Link holds a
//      =HYPERLINK() formula whose VALUE is the words "View Live Form" — a
//      read that took values would publish a calendar of cards that open
//      nothing.
//   3. A SESSION NOBODY MAY REGISTER FOR CARRIES NO LINK, and a cancelled one
//      is not on the page at all. Both are dropped SERVER-side: a filter in
//      the page's JavaScript is not a filter.
//   4. THE WINDOW IS TODAY → THE END OF NEXT MONTH, so the page's week and
//      month filters are both subsets of one payload and neither costs a
//      round trip.
//   5. THE PAGE SURVIVES AN APOSTROPHE AND A </script>. Titles are typed by
//      staff into a calendar.
//   6. ?mode=public REACHES IT, in every spelling, and is never answered by a
//      page that asks for a staff PIN — and ?span=week / ?span=month are the
//      two printable links, which only choose the filter the page opens on.
//   7. THE TIME IS THE TIME, NOT THE FORMULA THAT MAKES IT. Event_Time holds
//      an =IF(…TEXT(…)) formula and this read is formula-preserving (see 2),
//      so the label is rebuilt from the row's own start and end. A public
//      page showing a spreadsheet formula where the time should be is what
//      this pins against.
//   8. THE PAGE READS BY PROGRAM. Every session carries the programKey the
//      tiles are grouped on, and a lunch-only row is called Lunch at its
//      building rather than "Lunch Only (no program)".
//   9. THE PAGE SAYS WHOSE CALENDAR IT IS. The snapshot carries the centre's
//      name, phone, email and the addresses of the buildings that have
//      something on — out of the same constants the forms print, so a
//      changed phone number cannot be right on a form and wrong here.
//  10. TAPPING A TILE OPENS ITS DETAILS, IN PLACE. The snapshot carries a
//      `details` map per program — the description the form already shows,
//      a room only when it is on the master Rooms list (never a setup note),
//      confirmed leader NAMES (never an address, never a title-match
//      proposal) and an interest-list link — and nothing else.
const vm = require('vm');
const src = require('./helpers/source').readSource();

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
  'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const pad = n => String(n).padStart(2, '0');

const sandbox = {
  console: { log: () => {} },
  Utilities: {
    formatDate: (d, tz, fmt) => {
      switch (fmt) {
        case 'yyyy-MM-dd': return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
        case 'EEE': return DAYS[d.getDay()].slice(0, 3);
        case 'EEE MMM d': return `${DAYS[d.getDay()].slice(0, 3)} ${MONTHS[d.getMonth()].slice(0, 3)} ${d.getDate()}`;
        case 'h:mm a': {
          const h = d.getHours() % 12 || 12;
          return `${h}:${pad(d.getMinutes())} ${d.getHours() < 12 ? 'AM' : 'PM'}`;
        }
        case 'EEEE, MMMM d': return `${DAYS[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}`;
        case 'MMMM yyyy': return `${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
        case 'HHmm': return `${pad(d.getHours())}${pad(d.getMinutes())}`;
        default: return `${MONTHS[d.getMonth()].slice(0, 3)} ${d.getDate()}, 9:00 AM`;
      }
    },
    getUuid: () => 'x', sleep: () => {},
    computeDigest: () => [1], DigestAlgorithm: { MD5: 'MD5' }
  },
  PropertiesService: {
    getScriptProperties: () => ({
      getProperty: key => (key === 'CHECK_IN_WEB_APP_URL'
        ? 'https://script.google.com/macros/s/ABC/exec' : null),
      setProperty: () => {}, deleteProperty: () => {}
    })
  },
  SpreadsheetApp: {
    getActiveSpreadsheet: () => ({
      getSpreadsheetTimeZone: () => 'America/New_York',
      getSheetByName: name => ({ getName: () => name })
    })
  },
  FormApp: { ItemType: {} }, CalendarApp: {}, DriveApp: {}, LockService: {},
  HtmlService: {
    XFrameOptionsMode: { ALLOWALL: 'ALLOWALL', DEFAULT: 'DEFAULT' },
    createHtmlOutput: html => ({
      html, title: '', metaTags: [], xFrame: '',
      setTitle(t) { this.title = t; return this; },
      addMetaTag(name, content) { this.metaTags.push(`${name}=${content}`); return this; },
      setXFrameOptionsMode(mode) { this.xFrame = mode; return this; }
    })
  },
  Session: {
    getScriptTimeZone: () => 'America/New_York',
    getEffectiveUser: () => ({ getEmail: () => 'a@b.c' })
  },
  ScriptApp: {}, MailApp: {}, DocumentApp: {}, UrlFetchApp: {}, Calendar: {},
  // No cache in these tests: every call builds, which is what makes the
  // fixtures below the only thing deciding an answer.
  CacheService: { getScriptCache: () => { throw new Error('no cache here'); } }
};
vm.createContext(sandbox);
// `const`s declared at the top of a vm script are not properties of its
// global object, so the few this file asserts on are handed out by name.
vm.runInContext(src + ';this.HEADERS = HEADERS;'
  + 'this.CENTER_NAME = CENTER_NAME; this.CENTER_PHONE = CENTER_PHONE;'
  + 'this.CENTER_EMAIL = CENTER_EMAIL;', sandbox, { filename: 'program.gs' });

let fail = 0;
function ok(name, cond) {
  if (cond) console.log('ok   ' + name);
  else { fail++; console.log('FAIL ' + name); }
}

// ---------------------------------------------------------------------------
// The fixture. Dates are relative to today for the reason every date-bearing
// fixture in this repo is: a hard-coded month expires.
// ---------------------------------------------------------------------------
const headers = sandbox.HEADERS.All_Program_Sessions;
const map = sandbox.getIndexMap(headers);
const today = new Date();
const dayAt = offset => {
  const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset, 9, 30);
  return d;
};

function row(fields) {
  const out = new Array(headers.length).fill('');
  Object.keys(fields).forEach(key => { out[map[key]] = fields[key]; });
  return out;
}

// The far edge of the page's own window (`deskMonthHorizonKey`): the last day
// of NEXT month, which is a month-ish out whatever day of the month it is run.
const lastDayOfNextMonth = new Date(today.getFullYear(), today.getMonth() + 2, 0, 9, 30);

const VIEW = 'https://docs.google.com/forms/d/e/PUB1/viewform';
const endAt = (offset, hour) => new Date(today.getFullYear(), today.getMonth(),
  today.getDate() + offset, hour, 30);
const rows = [
  row({
    // Event_Time as the FORMULA the session tab actually holds — this read is
    // formula-preserving, so this is what a public page was handed.
    Event_Date: dayAt(2), Location: 'Narberth', Clean_Title: "Ruth's Chair Yoga",
    Event_Time: '=IF(W9="",TEXT(A9,"h:mm AM/PM"),TEXT(A9,"h:mm AM/PM")&" – "&TEXT(W9,"h:mm AM/PM"))',
    Event_End: endAt(2, 10),
    Status: '🟢 Open', Event_ID: 'EV1',
    Form_Response_Link: `=HYPERLINK("${VIEW}","View Live Form")`,
    Max_Capacity: 20, Remaining_Seats: 12
  }),
  // The same program a week later — one card, two dates.
  row({
    Event_Date: dayAt(9), Location: 'Narberth', Clean_Title: "Ruth's Chair Yoga",
    Event_Time: '=IF(W10="",TEXT(A10,"h:mm AM/PM"),"")', Event_End: endAt(9, 10),
    Status: '🟢 Open', Event_ID: 'EV1B',
    Form_Response_Link: `=HYPERLINK("${VIEW}","View Live Form")`,
    Max_Capacity: 20, Remaining_Seats: 12
  }),
  // Two lunch-only rows at one building: one program called Lunch, not two
  // cards called "Lunch Only (no program)".
  row({
    Event_Date: dayAt(1), Location: 'Narberth', Clean_Title: '🥡 Lunch Only (no program)',
    Status: '🟢 Open', Event_ID: 'LUNCHONLY:2099-01-01|Narberth',
    Form_Response_Link: `=HYPERLINK("${VIEW}","View Live Form")`
  }),
  row({
    Event_Date: dayAt(2), Location: 'Narberth', Clean_Title: 'Lunch @ Narberth — Chx Parm',
    Status: '🟢 Open', Event_ID: 'LUNCHONLY:2099-01-02|Narberth',
    Form_Response_Link: `=HYPERLINK("${VIEW}","View Live Form")`
  }),
  // Almost full, and the seat count is the fact that changes an afternoon.
  row({
    Event_Date: dayAt(3), Location: 'Ashbridge', Clean_Title: 'Watercolor <script>alert(1)</script>',
    Event_Time: '1:00 PM', Status: '🟡 Almost Full', Event_ID: 'EV2',
    Form_Response_Link: `=HYPERLINK("${VIEW}","View Live Form")`,
    Max_Capacity: 10, Remaining_Seats: 1
  }),
  // No registration taken: on the page, but with no link behind it.
  row({
    Event_Date: dayAt(4), Location: 'Narberth', Clean_Title: 'Open Studio',
    Event_Time: '2:00 PM', Status: '🟢 Open', Event_ID: 'EV3',
    No_Registration: true, Form_Response_Link: '— no registration —'
  }),
  // Full: the form is still the way in, it just leads to a waiting list.
  row({
    Event_Date: dayAt(5), Location: 'Narberth', Clean_Title: 'Book Club',
    Event_Time: '11:00 AM', Status: '🔴 Waitlist Only', Event_ID: 'EV4', Club: true,
    Form_Response_Link: `=HYPERLINK("${VIEW}","View Live Form")`,
    Max_Capacity: 8, Remaining_Seats: 0
  }),
  // A month out, with no form generated yet — a real state, not an error.
  // Dated off the HORIZON rather than by a day offset: the window is "end of
  // next month", so a fixed +40 days falls outside it whenever today is late
  // in the month, and the fixture expires the way this file's own banner warns.
  row({
    Event_Date: lastDayOfNextMonth, Location: 'Ashbridge', Clean_Title: 'Tai Chi',
    Event_Time: '10:00 AM', Status: '🟢 Open', Event_ID: 'EV5'
  }),
  // The last day the sync has written to the tab (its ordinary lookahead),
  // which for most of a month is PAST the end of next month: February's
  // dates, in December. They belong on the page, where a search can find them.
  row({
    Event_Date: (() => {
      const end = sandbox.computeSyncDateRange().ordinaryEnd;
      return new Date(end.getFullYear(), end.getMonth(), end.getDate(), 9, 30);
    })(),
    Location: 'Ashbridge', Clean_Title: 'Synced Ahead', Event_Time: '9:30 AM',
    Status: '🟢 Open', Event_ID: 'EV5B'
  }),
  row({ Event_Date: dayAt(-3), Location: 'Narberth', Clean_Title: 'Last Week', Event_ID: 'EV6' }),
  row({ Event_Date: dayAt(400), Location: 'Narberth', Clean_Title: 'Next Year', Event_ID: 'EV7' }),
  row({
    Event_Date: dayAt(2), Location: 'Narberth', Clean_Title: 'Called Off',
    Status: 'Cancelled', Event_ID: 'EV8'
  })
];
sandbox.getSectionedRows = () => rows.map(r => r.slice());

const snap = sandbox.buildPublicProgramCalendar();
const byTitle = title => snap.sessions.filter(s => s.title === title)[0];

// ---------------------------------------------------------------------------
// 1. What may leave the workbook — the whole field list, pinned.
// ---------------------------------------------------------------------------
// The intro is snapshot-level, not session-level: it is the same four facts
// for everybody and carries nothing about anybody.
ok('the snapshot introduces the centre by the constants the forms print',
  snap.intro.name === sandbox.CENTER_NAME && snap.intro.phone === sandbox.CENTER_PHONE
  && snap.intro.email === sandbox.CENTER_EMAIL && !!snap.intro.blurb);
ok('and names only the buildings that have something on, with their addresses',
  snap.intro.places.length === 2
  && snap.intro.places[0].indexOf('Ashbridge') === 0
  && snap.intro.places[1].indexOf('100 Conway') !== -1);

const ALLOWED = ['id', 'dateKey', 'weekday', 'dayLabel', 'shortLabel', 'monthLabel', 'title',
  'programKey', 'location', 'time', 'sortTime', 'lunch', 'club', 'appointment', 'url',
  'state', 'seats'];
const extra = Object.keys(snap.sessions[0]).filter(k => ALLOWED.indexOf(k) === -1);
ok('a public session carries only the agreed fields (found: ' + extra.join(', ') + ')',
  extra.length === 0);
ok('and every one of them is there', ALLOWED.every(k => k in snap.sessions[0]));
ok('nothing in the snapshot mentions a registrant',
  JSON.stringify(snap).toLowerCase().indexOf('registrant') === -1);

// ---------------------------------------------------------------------------
// 2. The link is the one inside the formula.
// ---------------------------------------------------------------------------
ok('the sign-up link is read out of the =HYPERLINK() formula',
  byTitle("Ruth's Chair Yoga").url === VIEW);
ok('and never the words the cell displays',
  snap.sessions.every(s => s.url.indexOf('View Live Form') === -1));

// ---------------------------------------------------------------------------
// 3. Which rows are on the page at all, and which carry a link.
// ---------------------------------------------------------------------------
ok('a past session is not on the page', !byTitle('Last Week'));
ok('a session past what the sync has written is not on the page', !byTitle('Next Year'));
ok('a cancelled session is not on the page', !byTitle('Called Off'));
ok('a no-registration session IS on the page', !!byTitle('Open Studio'));
ok('...and carries no link', byTitle('Open Studio').url === '');
ok('...and says so', byTitle('Open Studio').state === 'none');
ok('a full session still links to its form', byTitle('Book Club').url === VIEW);
ok('...as a waiting list', byTitle('Book Club').state === 'waitlist'
  && byTitle('Book Club').seats === 'Waiting list');
ok('a session whose form is not built yet says so rather than nothing',
  byTitle('Tai Chi').state === 'soon' && byTitle('Tai Chi').url === '');
ok('an almost-full session names the number of seats',
  byTitle('Watercolor <script>alert(1)</script>').seats === '1 seat left');
ok('a session with room says so without publishing a headcount',
  byTitle("Ruth's Chair Yoga").seats === 'Seats available');
ok('the club tag reaches the page', byTitle('Book Club').club === true);

// ---------------------------------------------------------------------------
// 3a. The time is the time, and lunch is called Lunch.
// ---------------------------------------------------------------------------
ok('no session carries a spreadsheet formula where its time should be',
  snap.sessions.every(s => s.time.charAt(0) !== '='));
ok('a session with an end time reads as a range',
  byTitle("Ruth's Chair Yoga").time === '9:30 AM – 10:30 AM');
ok('a lunch-only row is called Lunch and nothing else',
  snap.sessions.filter(s => s.lunch).length === 2
  && snap.sessions.filter(s => s.lunch).every(s => s.title === 'Lunch'));
ok('lunch is contained by building, so both of its dates are one program',
  new Set(snap.sessions.filter(s => s.lunch).map(s => s.programKey)).size === 1);
ok('...and that building is on the row that says so',
  snap.sessions.filter(s => s.lunch).every(s => s.location === 'Narberth'));
ok('no session still carries the "no program" wording',
  JSON.stringify(snap).indexOf('no program') === -1);

// ---------------------------------------------------------------------------
// 3b. The grouping the page reads by.
// ---------------------------------------------------------------------------
const yoga = snap.sessions.filter(s => s.title === "Ruth's Chair Yoga");
ok('two dates of one program share one programKey',
  yoga.length === 2 && yoga[0].programKey === yoga[1].programKey);
ok('two different programs do not',
  yoga[0].programKey !== byTitle('Book Club').programKey);
ok('the same program at two buildings would be two cards',
  yoga[0].programKey.indexOf('narberth') !== -1);
ok('every session carries the short date label a chip is drawn with',
  snap.sessions.every(s => !!s.shortLabel));

// ---------------------------------------------------------------------------
// 4. The window and the ordering.
// ---------------------------------------------------------------------------
ok('the window starts today', snap.todayKey === sandbox.formatDateKey(new Date()));
const syncedEndKey = sandbox.formatDateKey(sandbox.computeSyncDateRange().ordinaryEnd);
const deskEndKey = sandbox.deskMonthHorizonKey(new Date());
ok('and ends as far ahead as the sync has gone',
  snap.horizonKey === (syncedEndKey > deskEndKey ? syncedEndKey : deskEndKey));
ok('...never before the end of next month', snap.horizonKey >= deskEndKey);
ok('a date on the sync\'s last day is on the page, where a search can find it',
  !!byTitle('Synced Ahead'));
ok('sessions come back in date order',
  snap.sessions.every((s, i) => i === 0 || snap.sessions[i - 1].dateKey <= s.dateKey));
ok('only the buildings that have something on are offered as filters',
  JSON.stringify(snap.locations) === JSON.stringify(['Ashbridge', 'Narberth']));

// ---------------------------------------------------------------------------
// 5. The page itself.
// ---------------------------------------------------------------------------
const html = sandbox.buildPublicCalendarHtml(snap);
ok('the whole window is inlined, so the first frame needs no request',
  html.indexOf(VIEW) !== -1 && html.indexOf('Chair Yoga') !== -1);
ok('a program title cannot end the page mid-sentence',
  html.indexOf('<script>alert(1)</script>') === -1);
ok('an apostrophe survives', html.indexOf('Ruth') !== -1);
// Every script tag in the page is one this file opened: a title containing a
// closing tag would show up as an extra one.
// A title carrying a closing tag is the one that ends the page early, and the
// double-JSON escape of "</" is what stops it: the emitted page contains
// exactly ONE closing script tag, this file's own.
ok('a title cannot close the page\'s script block',
  (html.match(/<\/script>/g) || []).length === 1);
ok('no data is written into the page with innerHTML',
  html.indexOf('innerHTML') === -1);
ok('the page draws one tile per program rather than one per date',
  html.indexOf('programsFrom') !== -1 && html.indexOf('programKey') !== -1);
ok('the introduction is inlined with the first frame',
  html.indexOf(sandbox.CENTER_NAME) !== -1 && html.indexOf(sandbox.CENTER_PHONE) !== -1
  && html.indexOf('Ashbridge House') !== -1);
ok('the tiles are laid out two to a row',
  /#list \{[^}]*grid-template-columns: repeat\(2/.test(html));
ok('lunch is pinned ahead of everything else',
  html.indexOf('return lunch.concat(rest);') !== -1);
ok('the whole tile is the button, and its dates are still their own links',
  html.indexOf("card.setAttribute('role', 'button')") !== -1
  && html.indexOf('event.stopPropagation();') !== -1);
ok('a keyboard gets what the mouse gets',
  html.indexOf('card.tabIndex = 0') !== -1 && html.indexOf("event.key === 'Enter'") !== -1);
ok('"waiting list" is said about a program only when every date in view is full',
  html.indexOf('var everyDateFull = withForm.length > 0 && fullDates.length === withForm.length;')
    !== -1);
ok('...and a full date is coloured rather than hidden',
  html.indexOf(".chip.full {") !== -1 && html.indexOf("' full'") !== -1);
ok('the page offers a week, a month and everything',
  html.indexOf('This week') !== -1 && html.indexOf('This month') !== -1
  && html.indexOf('Everything') !== -1);
ok('the form opens in its own tab, so the calendar is still behind it',
  html.indexOf("node.target = '_blank'") !== -1);

// The span the printed links carry reaches the page as its opening range.
// Built NOW rather than lazily: section 6 below replaces the page builder
// with a stub, and a lambda called after that would be testing the stub.
const weekHtml = sandbox.buildPublicCalendarHtml(snap, { span: 'week' });
const defaultSpanHtml = sandbox.buildPublicCalendarHtml(snap, {});

// A read that failed is a sentence, not an empty calendar.
const failedHtml = sandbox.buildPublicCalendarHtml({ ok: false, message: 'Could not look.' });
ok('a failed read is inlined as its own message',
  failedHtml.indexOf('Could not look.') !== -1);

// ---------------------------------------------------------------------------
// 5b. THE EMBED (section 17b) — the same page inside somebody else's website.
//
// What has to hold: the chrome comes off, the pins are applied and are
// RESOLVED against real buildings, the page can tell its host how tall it is,
// and a building name off the query string cannot end the page mid-sentence.
// ---------------------------------------------------------------------------
const embedHtml = sandbox.buildPublicCalendarHtml(snap,
  sandbox.publicCalendarViewOptions({ embed: '1', building: 'narberth', span: 'week' }));

ok('the embed drops the introduction, which is the host site\'s job',
  embedHtml.indexOf('id="orgName"') === -1 && html.indexOf('id="orgName"') !== -1);
ok('and takes its own background off, so it inherits the site around it',
  embedHtml.indexOf('background: transparent') !== -1);
ok('the pinned building is resolved to the spelling the workbook uses',
  embedHtml.indexOf('\\"location\\":\\"Narberth\\"') !== -1);
// The range is the SAME mechanism the printed links use — one vocabulary, one
// reader — so an embed pinning a week is a page that opens on SPAN 'week'.
ok('the pinned range rides the printed links\' own span',
  embedHtml.indexOf('var SPAN = "week"') !== -1);
ok('the embed knows to report its height', embedHtml.indexOf('postMessage') !== -1);
ok('...and the printed page, which is nobody\'s frame, never does',
  html.indexOf('\\"embed\\":false') !== -1 && html.indexOf('\\"location\\":\\"\\"') !== -1);

// A pin nobody can satisfy is dropped, not applied: a website showing an
// empty calendar because a building was renamed is the failure nobody
// reports, because it looks deliberate.
const staleHtml = sandbox.buildPublicCalendarHtml(snap,
  sandbox.publicCalendarViewOptions({ embed: '1', building: 'Bala Cynwyd' }));
ok('a building the workbook has never heard of is ignored rather than obeyed',
  staleHtml.indexOf('\\"location\\":\\"\\"') !== -1);

// The query string is typed by whoever holds the link.
const hostileHtml = sandbox.buildPublicCalendarHtml(snap,
  sandbox.publicCalendarViewOptions({ embed: '1', building: '</script><script>alert(1)' }));
ok('a building name cannot close the page\'s script block',
  (hostileHtml.match(/<\/script>/g) || []).length === 1);

ok('?embed=no is not an embed',
  sandbox.publicCalendarViewOptions({ embed: 'no' }).embed === false);
ok('a bare ?embed is', sandbox.publicCalendarViewOptions({ embed: '' }).embed === true);
ok('and a URL that never mentions it is not',
  sandbox.publicCalendarViewOptions({}).embed === false);

// ---------------------------------------------------------------------------
// 6. Routing, and the gate that is deliberately absent.
// ---------------------------------------------------------------------------
sandbox.buildCancelPageHtml = () => 'PAGE:cancel';
sandbox.readyCheckInSessionIndex = () => ({ sessions: [] });
sandbox.buildCheckInHtml = () => 'PAGE:roster';
sandbox.buildDoorAppHtml = () => 'PAGE:door';
const realBuildCalendarHtml = sandbox.buildPublicCalendarHtml; // section 11 draws real pages
sandbox.buildPublicCalendarHtml = () => 'PAGE:public';

['public', 'calendar', 'programs', 'events', 'signup', 'sign-up', 'signups', 'PUBLIC']
  .forEach(mode => {
    ok(`?mode=${mode} opens the public calendar`,
      sandbox.doGet({ parameter: { mode } }).html === 'PAGE:public');
  });
ok('?view=calendar opens it too',
  sandbox.doGet({ parameter: { view: 'calendar' } }).html === 'PAGE:public');
ok('the door app is still what an unrecognized mode gets',
  sandbox.doGet({ parameter: { mode: 'zzz' } }).html === 'PAGE:door');
ok('the staff roster still answers ?mode=session',
  sandbox.doGet({ parameter: { mode: 'session' } }).html === 'PAGE:roster');

// The public read takes no PIN and reads no identity — the one endpoint here
// that anybody with the link may call.
ok('the public read answers without a PIN',
  sandbox.publicProgramCalendar({}).ok === true);
ok('the link the dialog prints carries the mode the router answers to',
  sandbox.checkInPageUrl({ mode: 'public' })
    === 'https://script.google.com/macros/s/ABC/exec?mode=public');

// TWO PRINTABLE LINKS, one page. The span only decides which filter is
// already pressed, and a spelling the page would ignore is never written.
ok('there is a weekly link',
  sandbox.checkInPageUrl({ mode: 'public', span: 'week' })
    === 'https://script.google.com/macros/s/ABC/exec?mode=public&span=week');
ok('and a monthly one',
  sandbox.checkInPageUrl({ mode: 'public', span: 'monthly' })
    === 'https://script.google.com/macros/s/ABC/exec?mode=public&span=month');
ok('a span nobody recognizes is left off the link rather than printed',
  sandbox.checkInPageUrl({ mode: 'public', span: 'fortnight' })
    === 'https://script.google.com/macros/s/ABC/exec?mode=public');
['week', 'weekly', '7'].forEach(span => {
  ok(`?span=${span} is read as the week`,
    sandbox.publicCalendarSpanRequested_({ span }) === 'week');
});
['month', 'monthly', '31'].forEach(span => {
  ok(`?span=${span} is read as the month`,
    sandbox.publicCalendarSpanRequested_({ span }) === 'month');
});
ok('and the page opens on the range the link asked for',
  weekHtml.indexOf('var SPAN = "week"') !== -1
  && defaultSpanHtml.indexOf('var SPAN = ""') !== -1);

// ---------------------------------------------------------------------------
// 7. FRAMING IS A PER-ROUTE PERMISSION. Exactly one page here may be put in
// somebody else's <iframe>, and it is the one that cannot write anything: a
// door page that could be framed is a tap on another site turned into a
// check-in on this workbook.
// ---------------------------------------------------------------------------
ok('the public calendar may be framed',
  sandbox.doGet({ parameter: { mode: 'public' } }).xFrame === 'ALLOWALL');
ok('the door app may not', !sandbox.doGet({ parameter: {} }).xFrame);
ok('the staff roster may not',
  !sandbox.doGet({ parameter: { mode: 'session' } }).xFrame);
ok('the cancel page may not',
  !sandbox.doGet({ parameter: { mode: 'cancel', form: 'F1' } }).xFrame);

// ---------------------------------------------------------------------------
// 8. The snippet somebody pastes into their website.
// ---------------------------------------------------------------------------
const snippet = sandbox.publicCalendarEmbedSnippet({});
ok('the embed URL carries the mode the router answers to and asks for the skin',
  sandbox.publicCalendarEmbedUrl({})
    === 'https://script.google.com/macros/s/ABC/exec?mode=public&embed=1');
ok('a pinned building is encoded rather than pasted raw',
  sandbox.publicCalendarEmbedUrl({ location: "St. John's", span: 'week' })
    .indexOf('building=St.%20John\'s') !== -1);
ok('...and the embed spells its range the way the printed links do',
  sandbox.publicCalendarEmbedUrl({ span: 'weekly' })
    === 'https://script.google.com/macros/s/ABC/exec?mode=public&span=week&embed=1');
ok('the snippet is an iframe on that address',
  snippet.indexOf('<iframe') !== -1 && snippet.indexOf(sandbox.publicCalendarEmbedUrl({})) !== -1);
ok('...with a fallback height, for a host that never hears the message',
  snippet.indexOf('ready(1150)') !== -1);
ok('...a loading line until the first height arrives, and no lazy loading',
  snippet.indexOf('Loading schedule') !== -1 && snippet.indexOf('loading="lazy"') === -1);
ok('...and a listener that answers only its own mode, from a googleusercontent frame',
  snippet.indexOf('data.mode !== "public"') !== -1
  && snippet.indexOf('googleusercontent') !== -1
  && snippet.indexOf('event.source') === -1);
ok('the page posts its height to the website (window.top), tagged with its mode',
  embedHtml.indexOf('window.top.postMessage') !== -1
  && embedHtml.indexOf('window.parent.postMessage') === -1
  && embedHtml.indexOf('var HEIGHT_MODE = "public"') !== -1);
ok('the background re-read goes through getScheduleSnapshot and skips an unchanged builtAt',
  embedHtml.indexOf('.getScheduleSnapshot(') !== -1
  && embedHtml.indexOf('res.builtAt === DATA.builtAt') !== -1);
// Named as a literal rather than read off the constant, because the whole
// point of it is that the listener is pasted into somebody else's website and
// goes on running there: changing the string is changing a contract with pages
// this repo cannot see, and that should have to be done here too.
ok('the listener and the page agree on the message type',
  snippet.indexOf('programCalendarHeight.v1') !== -1
  && embedHtml.indexOf('programCalendarHeight.v1') !== -1);

// ---------------------------------------------------------------------------
// 10. The details panel: what it may carry, and that the page opens it.
// ---------------------------------------------------------------------------
ok('the tile opens the details panel rather than the form',
  html.indexOf('toggleDetails(group, card)') !== -1
  && html.indexOf("window.open(url, '_blank', 'noopener')") === -1);
ok('...which says whether it is open, and which panel it controls',
  html.indexOf("card.setAttribute('aria-expanded'") !== -1
  && html.indexOf("card.setAttribute('aria-controls', detailId(panelKeyOf(group)))") !== -1);
// The day list (Dec 2026): the page OPENS by day, and "By program" is one tap.
ok('the page opens on the day list, with By day / By program buttons',
  html.indexOf("var view = { days: 7, location: '', q: '', layout: 'day' };") !== -1
  && html.indexOf('id="lday" onclick="setLayout(\'day\')"') !== -1
  && html.indexOf('id="lprogram" onclick="setLayout(\'program\')"') !== -1);
ok('...a browser remembers the layout it was last on, and an old saved choice without one opens by day',
  html.indexOf("if (saved.layout === 'day' || saved.layout === 'program') view.layout = saved.layout;") !== -1
  && html.indexOf('JSON.stringify({ days: view.days, location: view.location, layout: view.layout })') !== -1);
ok('...each day is a heading over its sessions, walked in the snapshot\'s date-then-time order',
  html.indexOf("el('h2', 'dayhead')") !== -1 && html.indexOf('visible().forEach(function (s) {') !== -1);
ok('...a row\'s Sign up is that session\'s own form link, and a row with no form says why instead',
  html.indexOf("var link = el('a', 'dgo' + (full ? ' warn' : ''), full ? 'Join waiting list' : 'Sign up');") !== -1
  && html.indexOf('link.href = s.url;') !== -1
  && html.indexOf("words = s.state === 'none' ? 'No sign-up needed, just come' : (s.state === 'soon' ? 'Sign-up opens soon' : '');") !== -1);
ok('...a row opens its program\'s details panel, and only the row tapped is open',
  html.indexOf('toggleDetails(group, row)') !== -1
  && html.indexOf("panelKey: key + '@' + s.dateKey") !== -1
  && html.indexOf('function panelKeyOf(group) { return group.panelKey || group.key; }') !== -1);
ok('...and the day list is written with textContent like everything else',
  html.indexOf('head.appendChild(document.createTextNode(day.label));') !== -1);
ok('...closes with Escape and a Close button, handing focus back to the tile',
  html.indexOf("event.key === 'Escape'") !== -1 && html.indexOf("'dclose', 'Close'") !== -1
  && html.indexOf('if (returnFocus) card.focus();') !== -1);
ok('...stays open across a redraw',
  html.indexOf('else list.appendChild(detailPanel(group));') !== -1
  && html.indexOf('if (floatAgain) placeDetail(floatAgain.group, floatAgain.card);') !== -1);
ok('...and is styled large for reading',
  /\.detail \.ddesc \{[^}]*font-size: 17px/.test(html));

const detailRowsFixture = [
  row({
    Event_Date: dayAt(2), Location: 'Ashbridge', Clean_Title: "T'ai Chi (Mon) [Open to All]",
    Event_End: endAt(2, 10), Status: '🟢 Open', Event_ID: 'TC1', Room: 'Ashbridge: Sunroom',
    Event_Description: 'Gentle movement for balance.\nWear comfortable shoes.',
    Form_Response_Link: `=HYPERLINK("${VIEW}","View Live Form")`
  }),
  row({
    Event_Date: dayAt(9), Location: 'Ashbridge', Clean_Title: "T'ai Chi (Mon) [Open to All]",
    Event_End: endAt(9, 10), Status: '🟢 Open', Event_ID: 'TC2', Room: 'Ashbridge: Sunroom',
    Event_Description: 'Gentle movement for balance.\nWear comfortable shoes.',
    Form_Response_Link: `=HYPERLINK("${VIEW}","View Live Form")`
  }),
  // A setup note in the Room cell — not a listed room, so never published.
  row({
    Event_Date: dayAt(3), Location: 'Narberth', Clean_Title: 'Smartphone Help',
    Status: '🟢 Open', Event_ID: 'SP1', Room: '12 chairs, projector, door code 4411',
    Form_Response_Link: `=HYPERLINK("${VIEW}","View Live Form")`
  }),
  row({
    Event_Date: dayAt(1), Location: 'Narberth', Clean_Title: '🥡 Lunch Only (no program)',
    Status: '🟢 Open', Event_ID: 'LUNCHONLY:2099-02-01|Narberth', Event_Description: 'Chicken parm',
    Form_Response_Link: `=HYPERLINK("${VIEW}","View Live Form")`
  })
];
sandbox.getSectionedRows = () => detailRowsFixture.map(r => r.slice());
sandbox.readRoomsList = () => [{ building: 'Ashbridge', room: 'Sunroom', label: 'Ashbridge: Sunroom' }];
sandbox.buildProgramLeaderIndex = () => ({
  [sandbox.leaderProgramKey("T'ai Chi (Mon) [Open to All]", 'Ashbridge')]: [
    { name: 'Rosie Pressman', emails: ['rosie@example.org'], matched: false },
    { name: 'Proposed Person', emails: ['p@example.org'], matched: true }
  ],
  [sandbox.leaderProgramKey('Smartphone Help', 'Narberth')]: [
    { name: 'Kathy', emails: ['k@example.org'], matched: false }
  ]
});
sandbox.activeInterestGroups_ = () => [
  { group: 'interest-tai-chi@example.org', label: "T'ai Chi" },
  { group: 'interest-art@example.org', label: 'Art' }
];
const dsnap = sandbox.buildPublicProgramCalendar();
const tcKey = dsnap.sessions.filter(s => s.title.indexOf('Chi') !== -1)[0].programKey;
const spKey = dsnap.sessions.filter(s => s.title === 'Smartphone Help')[0].programKey;
const tc = dsnap.details[tcKey] || {};
const sp = dsnap.details[spKey] || {};
const DETAIL_FIELDS = ['description', 'room', 'leaders', 'interestUrl'];
ok('a program\'s details carry only the agreed fields',
  Object.keys(dsnap.details).every(k => Object.keys(dsnap.details[k])
    .every(f => DETAIL_FIELDS.indexOf(f) !== -1)));
ok('...the description is the calendar text the form shows, once',
  tc.description === 'Gentle movement for balance.\nWear comfortable shoes.');
ok('...a listed room is published by its own name', tc.room === 'Sunroom');
ok('...a setup note in the Room cell never is', !('room' in sp)
  && JSON.stringify(dsnap).indexOf('door code') === -1);
ok('...leaders are confirmed names only, never an address or a proposal',
  JSON.stringify(tc.leaders) === JSON.stringify(['Rosie Pressman'])
  && JSON.stringify(dsnap).indexOf('Proposed Person') === -1);
ok('...no leader address anywhere in the snapshot',
  JSON.stringify(dsnap).indexOf('rosie@') === -1 && JSON.stringify(dsnap).indexOf('k@example') === -1);
ok('...an interest list whose name is in the title is offered, pre-ticked',
  tc.interestUrl === 'https://script.google.com/macros/s/ABC/exec?mode=lists&list=tai-chi');
ok('..."Art" does not match "Smartphone"', !('interestUrl' in sp));
ok('lunch has no details panel content (its description is a menu)',
  !Object.keys(dsnap.details).some(k => k.indexOf('lunch|') === 0));

sandbox.readRoomsList = () => { throw new Error('tab will not read'); };
sandbox.buildProgramLeaderIndex = () => { throw new Error('tab will not read'); };
sandbox.activeInterestGroups_ = () => { throw new Error('tab will not read'); };
let survived = null;
try { survived = sandbox.buildPublicProgramCalendar(); } catch (e) { survived = null; }
ok('an unreadable tab costs a line of the panel, never the schedule',
  survived && survived.ok && survived.sessions.length === dsnap.sessions.length
  && survived.details[tcKey] && survived.details[tcKey].description && !survived.details[tcKey].room);

// ---------------------------------------------------------------------------
// 11. A frame the website cuts off (?fit=750, the home page): the panel
//     floats inside the part that shows instead of opening below its tile.
// ---------------------------------------------------------------------------
const fitOpts = q => sandbox.publicCalendarViewOptions(q).fit;
ok('?fit= is a height in pixels, inside sane bounds; anything else is 0',
  fitOpts({ fit: '750' }) === 750 && fitOpts({ fit: ' 750PX ' }) === 750
  && fitOpts({}) === 0 && fitOpts({ fit: '' }) === 0 && fitOpts({ fit: 'tall' }) === 0
  && fitOpts({ fit: '50' }) === 0 && fitOpts({ fit: '99999' }) === 0 && fitOpts({ fit: '7.5e2' }) === 0);
const fitHtml = realBuildCalendarHtml(dsnap, { embed: true, fit: 750, span: 'all' });
ok('the page is told the height, through EMBED, and a bad one becomes 0',
  fitHtml.indexOf('\\"fit\\":750') !== -1
  && realBuildCalendarHtml(dsnap, { embed: true, fit: '<b>' }).indexOf('\\"fit\\":0') !== -1);
ok('...only an embed floats its panel; everything else opens it under the tile',
  fitHtml.indexOf('var FIT = EMBED.embed && EMBED.fit > 0 ? EMBED.fit : 0;') !== -1
  && fitHtml.indexOf('if (!FIT) {\n      card.parentNode.insertBefore(panel, card.nextSibling);') !== -1);
ok('...the floating panel stays above the fade and scrolls inside itself',
  fitHtml.indexOf('var bottom = FIT - FIT_FADE_PX;') !== -1
  && fitHtml.indexOf("panel.style.maxHeight = Math.max(200, bottom - 16) + 'px';") !== -1
  && /\.detail\.is-floating \{[^}]*overflow-y: auto/.test(fitHtml));
ok('...a tap on the shade behind it closes it, and a redraw puts it back',
  fitHtml.indexOf("shade.addEventListener('click', function () { closeDetails(true); });") !== -1
  && fitHtml.indexOf('removeFloating();') !== -1);

ok('...and never scrolls the website\'s fixed-height box (it is overflow: hidden)',
  /if \(!FIT\) \{\s*try \{ panel\.scrollIntoView/.test(fitHtml)
  && (fitHtml.match(/panel\.scrollIntoView/g) || []).length === 1);

// ---------------------------------------------------------------------------
// 12. A search looks at every upcoming date, whatever range is pressed: the
//     page opens on this week, and "tai chi" typed in December must still
//     find January's classes. Without a search the range still decides.
// ---------------------------------------------------------------------------
const plainHtml = realBuildCalendarHtml(dsnap, {});
ok('a search ignores the range; no search keeps it',
  plainHtml.indexOf("var last = view.days && !searchWords().length ? keyPlusDays(todayKey(), view.days - 1) : '';") !== -1);
ok('...and the search bar says it looked at every upcoming date',
  plainHtml.indexOf("drawSearchBar(groups.length, 'on every upcoming date');") !== -1);

// ---------------------------------------------------------------------------
// 13. READ AT ARM'S LENGTH (Dec 2026): large type, thumb-sized buttons, events
//     first on a phone, times in words, a text-size button and a phone line.
// ---------------------------------------------------------------------------
const armHtml = realBuildCalendarHtml(dsnap, {});
const armSheet = armHtml.slice(armHtml.indexOf("READ AT ARM'S LENGTH"));
ok('the calendar sheet sets no text under 16px (the building dot aside)',
  armSheet.indexOf('body { font-size: 18px; }') !== -1
  && (armSheet.match(/font-size:\s*(\d+)px/g) || []).every(function (m) {
    var n = Number(m.replace(/\D/g, '')); return n >= 16 || m === 'font-size: 12px'; }));
ok('...and every button is at least 48px tall',
  /\.seg button \{[^}]*min-height: 48px/.test(armSheet)
  && /\.locbar button \{[^}]*min-height: 48px/.test(armSheet)
  && /\.drow \.dgo \{[^}]*min-height: 48px/.test(armSheet)
  && /\.count button \{[^}]*min-height: 48px/.test(armSheet));
ok('on a phone the layout buttons and search fold behind More choices, and the day heading sticks',
  armHtml.indexOf('<div class="seg opt" role="group" aria-label="How to list them">') !== -1
  && armHtml.indexOf('<div class="row2 opt">') !== -1
  && /\.controls \.opt \{ display: none; \}/.test(armSheet)
  && /\.dayhead \{ position: sticky; top: 0;/.test(armSheet)
  && armHtml.indexOf("var on = moreOpen || !!view.q.trim() || view.layout !== 'day';") !== -1);
ok('times are written with "to", not a dash',
  armHtml.indexOf("s.time = s.time.replace(/\\s*[\\u2013\\u2014-]\\s*/, ' to ');") !== -1
  && 'Tue · 10:30 AM – 11:30 AM'.replace(/\s*[–—-]\s*/, ' to ') === 'Tue · 10:30 AM to 11:30 AM');
ok('Larger text is a reader setting kept under its own key, even on a pinned embed',
  armHtml.indexOf("var TEXT_KEY = 'publicCalendarText.v1';") !== -1
  && armHtml.indexOf("document.documentElement.classList.toggle('big-text', bigText);") !== -1
  && /html\.big-text body \{ zoom: 1\.25; \}/.test(armSheet));
ok('an embed (which has no header) says "Questions? Call" with a tap-to-dial number',
  armHtml.indexOf('<p class="callline" id="callline"></p>') !== -1
  && armHtml.indexOf("line.appendChild(document.createTextNode('Questions? Call '));") !== -1
  && armHtml.indexOf("if (!intro.phone || !isEmbedded()) { line.style.display = 'none'; return; }") !== -1);

console.log(fail ? `\n${fail} failed` : '\nAll public calendar checks passed');
process.exit(fail ? 1 : 0);
