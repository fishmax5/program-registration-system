// THE DOOR APP (sections 16f and 16g) — one deployment, one link, one page.
//
// What this file pins is the handful of things that break SILENTLY on a page
// members of the public tap unsupervised:
//
//   1. THE DEFAULT PAGE IS THE APP. A bare URL has to be the door app, and the
//      two named modes have to keep working — a tablet on the wrong page is a
//      tablet nobody can tell is on the wrong page.
//   2. THE INLINED OPTIONS ARE ONE STRING LITERAL. Same hazard as every other
//      served page: a building called "St. Mary's </script>" ends the page
//      mid-sentence and the tablet goes blank with nothing in the log.
//   3. EITHER CONTACT DETAIL WILL DO. A good number of members have a phone
//      and no email at all, and refusing their sign-in is the door turning
//      away the person it exists for.
//   4. "THE REST OF THIS MONTH" STOPS AT THE END OF THE MONTH, and never
//      includes the day it was said on — that one is already being signed in.
//   5. A STANDING PLACE IS REFUSED ON AN APPOINTMENT PROGRAM, in words. One
//      person holding every slot a program will ever run is the failure.
//   6. THE FIRST SCREEN ASKS THE PERSON WHAT THEY ARE HERE FOR — not the
//      tablet, and not once in the morning. Nothing pre-ticked, cleared
//      between people, and the name list says which answer it is showing:
//      a filtered list and an empty one look identical to somebody who does
//      not know a filter is on.
//   7. A REGULAR IS OFFERED FOR TODAY'S SESSION, never for the one they came
//      to in August — and somebody who cancelled is not a regular.
const vm = require('vm');
const src = require('./helpers/source').readSource();

const sandbox = {
  console: { log: () => {} },
  Utilities: {
    formatDate: (d, tz, fmt) => {
      // Midday, pinned — quiet hours (section 9g) would otherwise decide at
      // run time whether the door's urgent notices go out.
      if (fmt === 'H') return '12';
      if (fmt === 'yyyy-MM-dd') {
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-` +
          `${String(d.getDate()).padStart(2, '0')}`;
      }
      if (fmt === 'EEE, MMM d, yyyy') {
        const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
        const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct',
          'Nov', 'Dec'];
        return `${days[d.getDay()]}, ${months[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
      }
      return '9:00 AM';
    },
    getUuid: () => 'x', sleep: () => {},
    computeDigest: () => [1], DigestAlgorithm: { MD5: 'MD5' }
  },
  PropertiesService: {
    getScriptProperties: () => ({
      getProperty: () => null, setProperty: () => {}, deleteProperty: () => {}
    })
  },
  SpreadsheetApp: { getActiveSpreadsheet: () => null },
  FormApp: { ItemType: {} }, CalendarApp: {}, DriveApp: {}, HtmlService: {}, LockService: {},
  Session: {
    getScriptTimeZone: () => 'America/New_York',
    getEffectiveUser: () => ({ getEmail: () => 'a@b.c' })
  },
  ScriptApp: {}, MailApp: {}, DocumentApp: {}, UrlFetchApp: {}, Calendar: {}, CacheService: {}
};
vm.createContext(sandbox);
vm.runInContext(src + ';this.HEADERS = HEADERS;', sandbox, { filename: 'program.gs' });

let fail = 0;
function ok(name, cond) {
  if (cond) console.log('ok   ' + name);
  else { fail++; console.log('FAIL ' + name); }
}

// ---------------------------------------------------------------------------
// 1. Which page a URL asks for.
// ---------------------------------------------------------------------------
ok('a bare URL is not the staff roster', sandbox.checkInRosterModeRequested({}) === false);
ok('?mode=session still is', sandbox.checkInRosterModeRequested({ mode: 'session' }) === true);
// The old door page is retired and ?mode=walkin is no longer a route, so an
// unchanged bookmark has to fall through to THIS app rather than to an error.
ok('a stale ?mode=walkin bookmark is not claimed by the roster',
  sandbox.checkInRosterModeRequested({ mode: 'walkin' }) === false);

// ---------------------------------------------------------------------------
// 2. The page's inlined options.
// ---------------------------------------------------------------------------
const nasty = 'St. Mary\'s </script><script>alert("x")</script>';
const page = sandbox.buildDoorAppHtml({
  location: nasty, pinRequired: true, locations: [nasty, 'Narberth'], todayKey: '2025-09-02'
});
const body = page.substring(page.indexOf('<script>'));
ok('the page has exactly one closing script tag', body.split('</script>').length - 1 === 1);
const literal = /var OPTS = JSON\.parse\(("(?:[^"\\]|\\.)*")\);/.exec(page);
ok('the options are inlined as a single string literal', !!literal);
if (literal) {
  const opts = JSON.parse(JSON.parse(literal[1]));
  ok('the hostile location survives the round trip', opts.location === nasty);
  ok('the buildings travel with the page', opts.locations.indexOf('Narberth') !== -1);
  ok('the PIN requirement travels with it', opts.pinRequired === true);
  // The tablet has no clock anybody should trust. The SERVER's date is what
  // decides whether a stored setup is stale.
  ok("and so does the server's own date", opts.todayKey === '2025-09-02');
}
const inner = page.substring(page.indexOf('<script>') + '<script>'.length, page.lastIndexOf('</script>'));
let parses = true;
try { new vm.Script(inner); } catch (err) { parses = false; }
ok('the page script parses as JavaScript', parses);
ok('the setup screen asks for a building and a day',
  /Which building\?/.test(page) && /Which day\?/.test(page));
ok('there is no walk-in button — a name nobody knows just carries on',
  !/Sign in as a walk-in/.test(page) && /'Sign in as ' \+ typed/.test(page));
ok('the confirmation covers the screen rather than a strip at the bottom',
  /id="done"/.test(page) && /You\\'re signed in!/.test(page) && /showDone\(name, partyNames/.test(page));
ok('the walk-in form asks for either contact detail',
  /An email or a phone number/.test(page));
ok('the recurring choices are offered', /rest of this month/i.test(page) && /club list/i.test(page));
ok('and the membership question is asked', /Are you a member\?/.test(page));
ok('with a note that membership is dues and not required',
  /paying annual dues to New Horizons/.test(page) && /not required to take part/.test(page));
// THE APPLICATION ITSELF IS GONE. It was a screen of the office's own form
// drawn on the tablet; what is left is the question and one note filed for the
// office. A page that still called doorMembershipForm() would be a screen
// asking for ten minutes of personal detail against an endpoint that no longer
// exists — a blank screen with nothing in any log.
ok('but the application is never drawn on the tablet',
  !/doorMembershipForm|doorMembershipSubmit/.test(page));
ok('and the endpoints it called are gone with it',
  sandbox.doorMembershipForm === undefined && sandbox.doorMembershipSubmit === undefined);
ok('an unregistered lunch is still never promised',
  /meals are ordered in advance/i.test(page));

// ---------------------------------------------------------------------------
// 2b. THE FIRST SCREEN IS A QUESTION ASKED OF THE PERSON, not a desk filter.
//
// The failures worth pinning are the ones nobody at a door reports: the
// question worded as setup (a member reads it as staff's and taps past it), a
// tablet that carries one person's answer into the next person's visit, a
// filtered list that does not say it is filtered (an empty one looks exactly
// like nobody came), and no way past the question for somebody who cannot
// work out which class is theirs.
// ---------------------------------------------------------------------------
ok('the person is asked what THEY are here for',
  /What are you here for today\?/.test(page));
ok('and told what the answer is for',
  /then find your name on the next screen/.test(page));
ok('the events are not pre-ticked — HERE_FOR starts empty',
  /var HERE_FOR = \{\};/.test(page));
ok('and every visit starts from an empty one',
  /function startNextPerson\(\)[\s\S]{0,200}HERE_FOR = \{\}; SHOW_ALL = false;/.test(page));
ok('a completed sign-in goes back to that question, not to the name list',
  /startNextPerson\(\);\s*\n\s*STEP = 'events';/.test(page));
ok('the name list says what it is showing, with a red way back to the programs',
  /Signed up for ' \+ whatIsShowing\(\)/.test(page) && /button\('plain back', '← Back to programs'/.test(page));
ok('a tapped name asks for confirmation in a full-screen popup before signing in',
  /askConfirm\(lines, submit/.test(page) && /id="confirm"/.test(page) && /'← Back'/.test(page));
ok('a local sign-in survives a re-read of the day, so the name stays green',
  /function reapplyLocalSignIns/.test(page) && /DAY = res\.day;\s*\n\s*reapplyLocalSignIns\(\)/.test(page));
ok('and staff can get past the question entirely',
  /Not sure\? Show everyone here today/.test(page));
ok('the regulars have a section of their own', /Here recently/.test(page));

// ---------------------------------------------------------------------------
// 2c. WHO COUNTS AS A REGULAR — foldPastRegistrants(), section 16h.
// ---------------------------------------------------------------------------
{
  const programs = [
    { value: 'Chair Yoga · Tue, Sep 2, 2025', title: 'Chair Yoga' },
    { value: 'Bingo · Tue, Sep 2, 2025', title: 'Bingo' }
  ];
  const rows = [
    { name: 'Ruth Adler', title: 'chair  yoga', dateKey: '2025-08-26', phone: '610-555-0100' },
    { name: 'Ruth Adler', title: 'Chair Yoga', dateKey: '2025-08-19', phone: '' },
    { name: 'Sam Boyd', title: 'Concert in the Hall', dateKey: '2025-08-20', phone: '' },
    { name: 'Joan Alvarez', title: 'Bingo', dateKey: '2025-08-05', phone: '' }
  ];
  // Joan is on today's list already — a person twice on one screen is a
  // volunteer wondering which card is the real one.
  const past = sandbox.foldPastRegistrants(rows, programs, { 'joan alvarez': {} });
  const names = past.map(p => p.name);
  ok('a regular of one of today\'s programs is offered', names.indexOf('Ruth Adler') !== -1);
  ok('somebody whose program is not on today is not', names.indexOf('Sam Boyd') === -1);
  ok('and neither is somebody already expected today', names.indexOf('Joan Alvarez') === -1);
  const ruth = past.filter(p => p.name === 'Ruth Adler')[0];
  if (ruth) {
    // A retyped space is not a different program, and the value handed back is
    // TODAY'S session — a mark against August lands on the wrong session or none.
    ok('the title match survives a retyped space', ruth.values.length === 1);
    ok('and what comes back is today\'s session, never the old one',
      ruth.values[0] === 'Chair Yoga · Tue, Sep 2, 2025');
    ok('the most recent visit is what is shown', ruth.lastDateKey === '2025-08-26');
    ok('and a phone number found on any of their rows carries', ruth.phone === '610-555-0100');
  }
}

// ---------------------------------------------------------------------------
// 2d. WHICH ROWS EVEN REACH THAT FOLD — collectPastRegistrantRow().
// ---------------------------------------------------------------------------
{
  const map = { Name: 0, Event: 1, Program_Status: 2, Phone: 3 };
  const row = (name, title, status) => [name, title, status, ''];
  const take = (rowValues, key) => {
    const out = [];
    sandbox.collectPastRegistrantRow(out, rowValues, map, key, '2025-07-02', '2025-09-02');
    return out;
  };
  ok('a row inside the window is kept', take(row('A', 'Chair Yoga', 'Active'), '2025-08-01').length === 1);
  ok('a row older than the window is not', take(row('A', 'Chair Yoga', 'Active'), '2025-06-01').length === 0);
  ok('and neither is a future one', take(row('A', 'Chair Yoga', 'Active'), '2025-09-20').length === 0);
  // "They signed up and then cancelled" is exactly the person the door should
  // not be offering as a regular — 71_cancellation.gs keeps that difference on
  // purpose, so it is read here rather than flattened.
  ok('a cancelled row is not an attendance',
    take(row('A', 'Chair Yoga', 'Cancelled'), '2025-08-01').length === 0);
  ok('nor is a superseded one',
    take(row('A', 'Chair Yoga', 'Superseded'), '2025-08-01').length === 0);
}

// ---------------------------------------------------------------------------
// 3. A way to reach somebody — either kind.
// ---------------------------------------------------------------------------
ok('a phone number is a contact detail', sandbox.isPlausiblePhone('610-555-0134') === true);
ok('so is one typed as digits', sandbox.isPlausiblePhone('6105550134') === true);
ok('an extension number is not', sandbox.isPlausiblePhone('204') === false);
ok('nor is a blank', sandbox.isPlausiblePhone('') === false);
ok('an email alone is enough', sandbox.hasDoorContact('a@b.co', '') === true);
ok('a phone alone is enough', sandbox.hasDoorContact('', '610-555-0134') === true);
ok('neither is not', sandbox.hasDoorContact('', '') === false);
ok('and half an email is not', sandbox.hasDoorContact('joan@', '') === false);

// ---------------------------------------------------------------------------
// 4. "The rest of this month."
// ---------------------------------------------------------------------------
// Read through readDeskMonthSessions() (section 16e), which is stubbed here:
// what this pins is the MONTH BOUNDARY and the title match, not that function's
// own read, which has its own test.
sandbox.readDeskMonthSessions = () => ([
  { dateKey: '2025-09-02', monthKey: '2025-09', sessions: [
    { value: 'Chair Yoga · Tue, Sep 2, 2025', title: 'Chair Yoga' }] },
  { dateKey: '2025-09-09', monthKey: '2025-09', sessions: [
    { value: 'Chair Yoga · Tue, Sep 9, 2025', title: 'Chair Yoga' },
    { value: 'Bingo · Tue, Sep 9, 2025', title: 'Bingo' }] },
  { dateKey: '2025-09-16', monthKey: '2025-09', sessions: [
    { value: 'Chair Yoga · Tue, Sep 16, 2025', title: 'Chair Yoga' }] },
  { dateKey: '2025-10-07', monthKey: '2025-10', sessions: [
    { value: 'Chair Yoga · Tue, Oct 7, 2025', title: 'Chair Yoga' }] }
]);
const later = sandbox.doorRemainingMonthSessions('Narberth', 'Chair Yoga', '2025-09-02');
ok('the later sessions this month are found', later.length === 2);
ok('and they are in date order',
  later[0].dateKey === '2025-09-09' && later[1].dateKey === '2025-09-16');
// The day itself is already being signed in; next month is a different promise
// from the one the door made.
ok('the day itself is not one of them', later.every(s => s.dateKey !== '2025-09-02'));
ok('next month is not either', later.every(s => s.dateKey.indexOf('2025-10') !== 0));
ok('and another program on the same day is not', later.every(s => s.title === 'Chair Yoga'));
// Every write is made against a Quick Mark session choice, so the value has to
// parse back to the same title and date — a value that does not is a mark that
// lands on the wrong session, or on none.
const parsed = sandbox.parseQuickMarkProgramChoice(later[0].value);
ok('the value parses back to the same session',
  parsed.title === 'Chair Yoga' && parsed.dateKey === '2025-09-09');

// ---------------------------------------------------------------------------
// 5. The standing place itself.
// ---------------------------------------------------------------------------
const marks = [];
sandbox.applyQuickMarkFromDialog = args => {
  marks.push(args);
  return { ok: true, message: `marked ${args.session}` };
};
const monthLines = sandbox.applyDoorRecurring({
  location: 'Narberth', name: 'Joan Alvarez', dateKey: '2025-09-02', choice: 'month',
  programs: [{ value: 'Chair Yoga · Tue, Sep 2, 2025', title: 'Chair Yoga', byAppointment: false }]
});
ok('a month of sessions is registered one at a time', marks.length === 2);
ok('and registered, never marked present — being here is a fact about the day',
  marks.every(m => m.register === true && !m.attended));
ok('the receipt says how many', /2 further sessions/.test(monthLines.join(' ')));

marks.length = 0;
const clubLines = sandbox.applyDoorRecurring({
  location: 'Narberth', name: 'Joan Alvarez', dateKey: '2025-09-02', choice: 'club', lunch: true,
  programs: [{ value: 'Chair Yoga · Tue, Sep 2, 2025', title: 'Chair Yoga', byAppointment: false }]
});
ok('a club place is one write, not a loop', marks.length === 1);
ok('and it is the standing one', marks[0].standing === true && marks[0].register === true);
ok('a ticked lunch makes it a standing lunch too', marks[0].standingLunch === true);
ok('and the receipt carries what came back', clubLines.length === 1);

marks.length = 0;
const apptLines = sandbox.applyDoorRecurring({
  location: 'Narberth', name: 'Joan Alvarez', dateKey: '2025-09-02', choice: 'club',
  programs: [{ value: 'Tech Help · Tue, Sep 2, 2025', title: 'Tech Help', byAppointment: true }]
});
ok('an appointment program takes no standing place', marks.length === 0);
ok('and is refused in words rather than silently',
  /booked by appointment/i.test(apptLines.join(' ')));

marks.length = 0;
ok('"just today" writes nothing at all',
  sandbox.applyDoorRecurring({ location: 'Narberth', name: 'Joan Alvarez', choice: 'none',
    programs: [{ value: 'x', title: 'x' }] }).length === 0 && marks.length === 0);

// ---------------------------------------------------------------------------
// 6. doorSignIn() — the app does not wait on it (see 73's send()), so this is
//    the only place a failed sign-in is ever going to be seen. It has to
//    catch everything walkInSignIn() can do and turn it into one admin email,
//    to the same people notifyAdmin() already reaches everywhere else — the
//    Sync_Digest ticks on Config's Admin Notification Emails table — except a
//    wrong PIN, which the app still catches and re-prompts for itself.
// ---------------------------------------------------------------------------
sandbox.getAdminNotificationRows = () => [
  { email: 'admin@example.org', syncDigest: true, leaderRosterAlerts: false,
    registrantReminders: false, calendarInviteGuest: false }
];
const sentMail = [];
sandbox.MailApp.sendEmail = (a, subject, body) => sentMail.push(typeof a === "object" ? a : { to: a, subject, body });

sandbox.walkInSignIn = () => ({ ok: true, message: '✅ Signed in — Joan Alvarez.', lines: [], name: 'Joan Alvarez' });
const okRes = sandbox.doorSignIn(JSON.stringify({ name: 'Joan Alvarez', location: 'Narberth' }));
ok('a successful sign-in passes straight through', okRes.ok === true);
ok('and sends no email', sentMail.length === 0);

sandbox.walkInSignIn = () => ({ ok: false, message: '⚠️ Nothing was recorded for Joan Alvarez.', lines: [], name: 'Joan Alvarez' });
const failRes = sandbox.doorSignIn(JSON.stringify({ name: 'Joan Alvarez', location: 'Narberth', dateKey: '2025-09-02' }));
ok('a failed sign-in is still handed back', failRes.ok === false);
ok('and staff is emailed about it', sentMail.length === 1);
if (sentMail.length) {
  ok('naming who it was', /Joan Alvarez/.test(sentMail[0].body));
  ok('and where', /Narberth/.test(sentMail[0].body));
  ok('and the reason walkInSignIn gave', /Nothing was recorded/.test(sentMail[0].body));
  ok('to Caroline, not the office table', sentMail[0].to === vm.runInContext('MAIL_REPLY_TO', sandbox));
}

// THE NOTES UNDER THE HEADLINE GO IN THE MAIL. The headline for a sign-in
// that wrote nothing is always "Nothing was recorded … Read the notes below",
// and the office used to be sent the headline alone — so it could not tell
// why Jim Mullahy kept being turned away (an appointment he had not booked).
sentMail.length = 0;
sandbox.walkInSignIn = () => ({ ok: false, refused: true,
  message: '⚠️ Nothing was recorded for Jim Mullahy. Read the notes below, or ask a staff member.',
  lines: ['⚠️ Computer Tech Support is booked by appointment — see a staff member to make one. Nothing was added for it.'],
  name: 'Jim Mullahy' });
sandbox.doorSignIn(JSON.stringify({ name: 'Jim Mullahy', location: 'Ashbridge' }));
ok('a refused sign-in is mailed', sentMail.length === 1);
if (sentMail.length) {
  ok('with the reason under the headline, not just the headline',
    /booked by appointment/.test(sentMail[0].body));
  ok('naming the person in the subject', /Jim Mullahy/.test(sentMail[0].subject));
}

sentMail.length = 0;
sandbox.walkInSignIn = () => ({ ok: false, needsPin: true, message: 'Wrong PIN.' });
const pinRes = sandbox.doorSignIn(JSON.stringify({ name: 'Joan Alvarez', location: 'Narberth' }));
ok('a wrong PIN is handed back too', pinRes.needsPin === true);
ok('but is not emailed — the tablet catches that one itself', sentMail.length === 0);

sentMail.length = 0;
sandbox.walkInSignIn = () => { throw new Error('sheet is locked'); };
const thrownRes = sandbox.doorSignIn(JSON.stringify({ name: 'Joan Alvarez', location: 'Narberth' }));
ok('a thrown error never reaches the caller', thrownRes && thrownRes.ok === false);
ok('and is emailed to staff too', sentMail.length === 1);
if (sentMail.length) ok('with the error in it', /sheet is locked/.test(sentMail[0].body));

// ---------------------------------------------------------------------------
// Door app, Oct 2026: box ticks / row goes on, several people at once, green
// at once, guests on the walk-in screen.
// ---------------------------------------------------------------------------
ok('an event row goes on to the names when tapped anywhere but its box',
  /li\.onclick = function \(e\)/.test(page) && /className = 'tickzone'/.test(page));
ok('names carry a tick for signing several people in on one confirm screen',
  /function personTile\(/.test(page) && /function drawGroup\(/.test(page) && /function submitGroup\(/.test(page));
ok('a group is capped at the server\'s party size plus the head', /DOOR_GROUP_MAX = 9/.test(page));
ok('a sign-in turns the name green before the server answers', /markSignedInLocally\(\[payload\]/.test(page));
ok('the idle list is re-read on a timer', /setInterval\(function \(\) \{/.test(page));
ok('a re-read that finds a later server day moves the page on to it',
  /function rollToNewDay\(serverToday, now\)/.test(page) && /if \(rollToNewDay\(res\.today\)\) return;/.test(page) &&
  /if \(rollToNewDay\(res\.today, true\)\) return;/.test(page));
ok('and the list is re-read when the screen comes back',
  /addEventListener\('visibilitychange', syncOnReturn\)/.test(page) && /addEventListener\('focus', syncOnReturn\)/.test(page));
ok('the walk-in screen can add guests, sent as the party', /Add a guest/.test(page) && /party: guests/.test(page));

// ---------------------------------------------------------------------------
// The interest-list pop-up (99zzh), Dec 2026: the regexes AS SERVED. The page
// is a template literal, which eats a lone backslash; written singly, the name
// key reached the tablet as /s+/g (so "Jess Moss" never matched the server's
// key and was asked to type an address the workbook already had) and the
// email check refused any address with an "s" in it.
// ---------------------------------------------------------------------------
{
  const grab = name => {
    const at = page.indexOf('function ' + name + '(');
    const end = page.indexOf('\n  }\n', at);
    return (at === -1 || end === -1) ? '' : page.slice(at, end + 4);
  };
  const keySrc = grab('interestNameKey');
  ok('the served name key is found', !!keySrc);
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(keySrc, ctx);
  ok('the served name key matches the server\'s for a name full of s\'s',
    ctx.interestNameKey('  Jess   Moss ') === sandbox.normalizeNameKey('  Jess   Moss '));
  const mailRe = /var mailOk = !mail \|\| (\/.*\/)\.test\(/.exec(page);
  ok('the served email check is found', !!mailRe);
  if (mailRe) {
    const re = vm.runInNewContext(mailRe[1]);
    ok('the served email check takes an address with an s in it', re.test('jess.moss@gmail.com'));
    ok('and still refuses one with a space or no dot', !re.test('jess moss@gmail.com') && !re.test('jess@gmailcom'));
  }
  ok('asked-already comes from the server\'s done map', /info\.done\s*\?\s*!!info\.done\[key\]/.test(page));
}

console.log(fail ? `\n${fail} FAILURE(S)` : '\nall passed');
process.exit(fail ? 1 : 0);
