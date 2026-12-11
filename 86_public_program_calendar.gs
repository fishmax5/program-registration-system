// ============================================================================
// 17. THE PUBLIC PROGRAM CALENDAR  (what is on, and the form to sign up with)
// ============================================================================
//
// Every page this deployment served before this one was written for somebody
// who is already INSIDE the system: a volunteer at a tablet, a staff member
// with the workbook open, or a member opening the cancel link out of their own
// calendar invitation. The person this file is for has none of those. They
// have heard there is a chair yoga class, they are on a phone, and the only
// answers available to them today are a phone call to the office or a form
// link somebody pasted into an email six weeks ago — which, for a Regular
// program, is last month's form.
//
// So this is one public, read-only page: everything running from now to as far
// ahead as the sync has gone, filtered to a week or a month with one tap, and every
// session carrying the CURRENT registration link for that session. Tapping a
// date opens the Google Form this workbook already generates and maintains for
// it. Nothing here registers anybody, and nothing here is a second place a
// registration can come from — the form is still the only door in.
//
// READ BY PROGRAM, NOT BY DATE. The page draws one card per PROGRAM carrying
// its dates (see 87), so each session says which program it belongs to
// (`programKey` — title + building) rather than being filed under a day of
// its own. A weekly class was eight near-identical cards down a phone screen
// and lunch was one a day for two months; both are one card now. Lunch is
// also RENAMED here: the session tab calls those rows "🥡 Lunch Only (no
// program)", which is machinery talking to itself, and on a flyer's calendar
// it is Lunch, at a building the card already names.
//
// WHAT IT DELIBERATELY DOES NOT CARRY, and why the page can be public at all:
//
//   1. NO NAMES. Not a roster, not a count of who, not a household. The only
//      facts about a session that leave the workbook are the ones already
//      printed on the calendar event a member can see anyway — title, date,
//      time, building — plus whether there is room. buildPublicSessionRow()
//      is the whole of that list, and it is built from the SESSION tab only;
//      All_Registrants is never read here.
//   2. NO WRITES, AND SO NO PIN. Every other door page asks for the desk PIN
//      because a link that leaks becomes the ability to write attendance into
//      this workbook. This one cannot write anything, so a PIN would buy
//      nothing and would cost the only thing the page is for: a link that
//      works when it is printed on a flyer.
//   3. NO EDIT LINKS. Edit_Form_Link is the form's own settings page and is
//      never read here — only Form_Response_Link, the published /viewform
//      address a respondent gets.
//
// WHY THE WHOLE WINDOW TRAVELS AT ONCE. The page's one job is to feel instant:
// a person deciding whether to come on Thursday taps between "this week" and
// "this month" three or four times, and a round trip per tap is a page that
// feels broken on a phone on a bus. Two months of sessions is a few hundred
// rows of short strings — smaller than the door's stored index — so the whole
// window is inlined into the page, every filter is arithmetic in the browser,
// and the server is asked again only when somebody pulls to refresh. See
// 87_public_program_calendar_html.gs for what the browser does with it.
//
// WHY IT IS BUILT AHEAD. Unlike the door pages there is no upper bound on who
// has this link: a flyer, a newsletter, a website. So nobody's page view
// reads the tab: the snapshot is built by a trigger every few minutes and at
// the end of every calendar sync, stored in the script cache with a Drive
// file behind it, and every view is served the stored one (99y). What that
// staleness costs is seats, and the FORM is the thing that refuses a booking,
// not this page — the page has never been the authority on whether there is
// a seat, and does not claim to be.
// ============================================================================

/** What lunch is called on a page a stranger reads. See buildPublicSessionRow(). */
const PUBLIC_LUNCH_PROGRAM_TITLE = 'Lunch';

/**
 * THE PARAGRAPH AT THE TOP OF THE PAGE — the only words here written for
 * somebody who does not yet know what this place is.
 *
 * Every other page this deployment serves opens straight onto a list, because
 * everybody holding one already knows whose list it is. This link is printed
 * on a flyer and forwarded by a neighbour, so the page has to say what it is
 * before it says what is on. Kept as one string here rather than typed into
 * the page's markup so the office can change the sentence without touching
 * HTML — and deliberately short: the calendar is what somebody came for.
 *
 * The NAME, PHONE and EMAIL beside it are not repeated here — they are
 * CENTER_NAME / CENTER_PHONE / CENTER_EMAIL in `04`, the same three constants
 * the forms and the sign-in sheet print, so a changed number cannot be right
 * on a form and wrong on the calendar.
 */
const PUBLIC_CALENDAR_INTRO =
  'Classes, clubs, trips, lunch and one-to-one help \u2014 most days, at both of our ' +
  'buildings. Pick a program below and tap a date to open its sign-up form. Would you ' +
  'rather sign up by phone, or have a question about a program? Please call us.';

/**
 * THE CALL THE PAGE MAKES — and the one buildPublicCalendarHtml() inlines.
 *
 * Payload: { fresh } — anything truthy asks for a rebuild (rate-limited in
 * 99y), which is what the page's Refresh control sends. Everything else is ignored: this endpoint is
 * reachable by anyone with the link, so it takes no location, no PIN and no
 * identity, and there is nothing in it to get wrong.
 *
 * Returns { ok, generatedAt, todayKey, horizonKey, locations, sessions, details } — or
 * { ok: false, message } for a workbook that cannot be read, which the page
 * draws as a sentence rather than as an empty calendar. "Nothing is on" and
 * "we could not look" are the same picture otherwise, and only one of them is
 * a reason to phone the office.
 */
function publicProgramCalendar(payload) {
  const args = (payload && typeof payload === 'string') ? safeParsePublicPayload_(payload)
    : (payload || {});
  // BUILT AHEAD, NOT HERE (99y). A trigger and the end of every calendar
  // sync build the snapshot and store it; this reads what was stored and
  // builds live only when nothing usable is — once, storing the result.
  return getScheduleSnapshot_(!!args.fresh);
}

/** google.script.run hands strings; a payload that will not parse is an empty one. */
function safeParsePublicPayload_(payload) {
  try {
    return JSON.parse(payload) || {};
  } catch (err) {
    return {};
  }
}

/**
 * THE SNAPSHOT, built from one read of the session tab.
 *
 * The rows come back FORMULA-PRESERVING (getSectionedRows rather than
 * getSectionedRowValues) for one reason: Form_Response_Link holds a
 * `=HYPERLINK("…","View Live Form")` formula, and the values read of that cell
 * is the words "View Live Form" — the link this entire page exists to hand out
 * is only in the formula.
 */
/**
 * THE FAR EDGE OF THE PUBLIC PAGE: every future date the session tab holds.
 *
 * It was the end of next month (the door's month picker, deskMonthHorizonKey),
 * which for most of December stopped at January 31 while the sync had already
 * written February's dates to the tab. Those dates were then nowhere on the
 * page, not even in a search. The page now carries as far as the sync has
 * gone (its ordinary lookahead, computeSyncDateRange), and never less than
 * the end of next month: somebody holding a paper calendar asks about the
 * whole of next month, and a window that stops on the 19th of it looks like
 * a month with nothing in the back half.
 *
 * The sync's longer assistance window is NOT used for ordinary programs. It
 * IS used for appointment ([Personalized Assistance]) rows — see
 * publicAppointmentHorizonKey_() below.
 */
function publicCalendarHorizonKey_(now) {
  const deskKey = deskMonthHorizonKey(now || new Date());
  let syncedKey = '';
  try {
    syncedKey = formatDateKey(computeSyncDateRange().ordinaryEnd);
  } catch (err) {
    syncedKey = ''; // the sync's settings unreadable: the month picker's edge still holds
  }
  return syncedKey > deskKey ? syncedKey : deskKey;
}

/**
 * THE FAR EDGE FOR APPOINTMENT ROWS: the end of the appointment form's rolling
 * window (assistanceFormWindow, 94), and never short of the ordinary edge.
 *
 * Dec 2026: an appointment form (Medicare Counseling, Computer Tech Support,
 * Low-Cost Wills) offers this month and the three after it, but the page
 * stopped at the ordinary edge, so the furthest month's dates had a working form and could not
 * be found on the page, not even by search. An appointment program is one
 * card carrying its dates as chips, so the extra month adds chips to a card
 * that is already there, not a page of new cards. Ordinary programs keep the
 * ordinary edge.
 */
function publicAppointmentHorizonKey_(now, ordinaryKey) {
  const base = ordinaryKey || publicCalendarHorizonKey_(now);
  let assistKey = '';
  try {
    assistKey = formatDateKey(assistanceFormWindow(now || new Date()).end);
  } catch (err) {
    assistKey = '';
  }
  return assistKey > base ? assistKey : base;
}

/**
 * THE [GROUPED] COURSES ALREADY ON THE PAGE, by form: the Form_ID of every
 * Grouped row dated today → the ordinary edge.
 *
 * Dec 2026 (HOLD for AARP Tax Help, Feb 17 → Apr 14): once the lookahead
 * touches a [Grouped] run, its form carries every date of the run (24a), so a
 * person can sign up for April today. The page still stopped at the ordinary
 * edge (Feb 28), so the March and April dates were on the form and nowhere on
 * the page, not even by search. A Grouped row on one of these forms is now
 * kept whatever its date: the page shows what the form offers, no more. A
 * course whose first date is still past the edge has no row inside it, so it
 * stays off the page until the window reaches it, exactly as its form does.
 */
function publicOpenGroupedForms_(rows, map, todayKey, horizonKey) {
  const forms = {};
  if (map['Type_Tag'] === undefined || map['Form_ID'] === undefined) return forms;
  (rows || []).forEach(row => {
    if (!isGroupedTypeTag(row[map['Type_Tag']])) return;
    const formId = String(row[map['Form_ID']] || '').trim();
    if (!formId) return;
    const date = coerceDate(row[map['Event_Date']]);
    if (!date) return;
    const dateKey = formatDateKey(date);
    if (dateKey >= todayKey && dateKey <= horizonKey) forms[formId] = true;
  });
  return forms;
}

function buildPublicProgramCalendar() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss ? ss.getSheetByName(SHEET_NAMES.PROGRAM_DASHBOARD) : null;
  const rows = sheet ? getSectionedRows(sheet, HEADERS.All_Program_Sessions, 'Event_ID') : [];
  const map = getIndexMap(HEADERS.All_Program_Sessions);

  const todayKey = formatDateKey(new Date());
  // As far ahead as the session tab has been synced, and never short of the
  // end of next month (see publicCalendarHorizonKey_).
  const horizonKey = publicCalendarHorizonKey_(new Date());
  // Appointment rows reach as far as their form does (see above).
  const appointmentHorizonKey = publicAppointmentHorizonKey_(new Date(), horizonKey);
  // A [Grouped] course already on the page shows its whole run, like its form
  // (see publicOpenGroupedForms_ below).
  const openGroupedForms = publicOpenGroupedForms_(rows, map, todayKey, horizonKey);

  const sessions = [];
  const locations = {};
  // What the details panel says about each program (see PROGRAM DETAILS
  // below), gathered off the SAME rows in the same pass: the description and
  // the room are already on the session tab, so the panel costs no calendar
  // read and no second read of this tab.
  const detailRows = {};
  rows.forEach(row => {
    const session = buildPublicSessionRow(row, map, todayKey, horizonKey, appointmentHorizonKey,
      openGroupedForms);
    if (!session) return;
    sessions.push(session);
    if (session.location) locations[session.location] = true;
    if (session.lunch) return;
    (detailRows[session.programKey] = detailRows[session.programKey] || []).push({
      title: String(row[map['Clean_Title']] || '').trim(),
      location: session.location,
      date: coerceDate(row[map['Event_Date']]),
      calendarText: map['Event_Description'] === undefined
        ? '' : readEventDescriptionCell(row[map['Event_Description']]),
      room: map['Room'] === undefined ? '' : String(row[map['Room']] || '').trim()
    });
  });

  sessions.sort(comparePublicSessions_);

  return {
    ok: true,
    // WHO THIS IS, for the one reader who does not already know. See
    // PUBLIC_CALENDAR_INTRO — and note the addresses are only for buildings
    // that actually have something on, for the same reason the location
    // filter is: a page that names a building with nothing in it is a page
    // somebody drives to.
    intro: {
      name: CENTER_NAME,
      blurb: PUBLIC_CALENDAR_INTRO,
      phone: CENTER_PHONE,
      email: CENTER_EMAIL,
      places: Object.keys(locations).sort().map(describeLocationWithAddress)
    },
    // Stamped so the page can say how old what it is showing is, rather than
    // presenting a five-minute-old cache as this second's truth.
    generatedAt: Utilities.formatDate(new Date(), TIMEZONE, 'MMM d, h:mm a'),
    todayKey,
    horizonKey,
    // The buildings that actually have something on, not every configured
    // calendar: a filter chip for a location with no sessions behind it is a
    // chip that empties the page when it is tapped.
    locations: Object.keys(locations).sort(),
    sessions,
    // { programKey: { description, room, leaders, interestUrl } } — what the
    // page's details panel shows when a tile is tapped. Keyed like the tiles,
    // and only programs with something to say are in it.
    details: buildPublicProgramDetails_(detailRows)
  };
}

// ============================================================================
// PROGRAM DETAILS — what the panel says when somebody taps a tile
// ============================================================================
//
// A tile says what a program is called and when it runs; the panel under it
// says what it IS: the calendar event's own paragraph, the room, who leads it,
// and (where there is one) an interest list to join. Built ONCE per snapshot,
// on the hourly build (99y), never on a page view.
//
// WHAT MAY LEAVE THE WORKBOOK, and why each is safe on the open internet:
//
//   description  the text the program's sign-up form already opens with
//                (buildCalendarDescriptionBlock, 99t — our links and tag-only
//                brackets already stripped), so nothing here is newer or
//                more private than the form a stranger can already open;
//   room         ONLY a room on Room_Management's master list (99zw). The
//                Room cell is Program_Settings' Room_Or_Setup, which staff
//                also use for setup notes ("12 chairs, projector"), so text
//                that does not resolve to a listed room is never published;
//   leaders      Leader_Name off Program_Leaders, confirmed rows only — a
//                Title_Match PROPOSAL nobody has confirmed (65) is not a
//                claim about who teaches the class. Names only, never an
//                address;
//   interestUrl  the self-serve lists page (?mode=lists, 99zzh) with that
//                list pre-ticked, for an ACTIVE Interest list whose name
//                appears in the program's title ("T'ai Chi" → the T'ai Chi
//                list). It only ticks; joining still takes the person's
//                name, email and confirmation.
//
// Lunch has none of these: its description is a day's menu, not the program.
// Every read here is guarded — a tab that will not read is a panel with less
// in it, never a schedule that fails to build.
// ============================================================================

/** Longest description the panel carries; the form has the rest. */
const PUBLIC_DETAILS_MAX_DESCRIPTION_CHARS = 1500;

function buildPublicProgramDetails_(detailRows) {
  const keys = Object.keys(detailRows || {});
  if (!keys.length) return {};
  const rooms = publicDetailsRead_(() => readRoomsList(), []);
  const leaderIndex = publicDetailsRead_(() => buildProgramLeaderIndex(), {});
  const lists = publicDetailsRead_(() => activeInterestGroups_(), []);

  const out = {};
  keys.forEach(key => {
    const list = detailRows[key];
    const first = list[0];
    const entry = {};

    let description = publicDetailsRead_(() => buildCalendarDescriptionBlock(
      list.map(r => ({ date: r.date, calendarText: r.calendarText }))), '');
    description = String(description || '').trim();
    if (description.length > PUBLIC_DETAILS_MAX_DESCRIPTION_CHARS) {
      description = description.slice(0, PUBLIC_DETAILS_MAX_DESCRIPTION_CHARS).replace(/\s+\S*$/, '') + '\u2026';
    }
    if (description) entry.description = description;

    const room = publicDetailsRoom_(list, rooms);
    if (room) entry.room = room;

    const leaders = publicDetailsLeaders_(first.title, first.location, leaderIndex);
    if (leaders.length) entry.leaders = leaders;

    const interestUrl = publicDetailsInterestUrl_(first.title, lists);
    if (interestUrl) entry.interestUrl = interestUrl;

    if (Object.keys(entry).length) out[key] = entry;
  });
  return out;
}

/** fn(), or `fallback` when it throws — one unreadable tab costs one line of the panel. */
function publicDetailsRead_(fn, fallback) {
  try {
    const value = fn();
    return value === undefined || value === null ? fallback : value;
  } catch (err) {
    return fallback;
  }
}

/**
 * The room most of the program's dates are in, as the room's own name — or ''
 * when it is not a room on the master list. "Ashbridge: Studio" is published
 * as "Studio": the building is already on the tile.
 */
function publicDetailsRoom_(list, rooms) {
  if (!rooms || !rooms.length) return '';
  const counts = {};
  let best = '';
  list.forEach(r => {
    const label = resolveRoomLabel_(r.room, rooms);
    if (!label) return;
    counts[label] = (counts[label] || 0) + 1;
    if (!best || counts[label] > counts[best]) best = label;
  });
  if (!best) return '';
  const hit = rooms.filter(r => r.label === best)[0];
  return hit && hit.room ? hit.room : best;
}

/** Confirmed leader names for one program, once each, as typed. */
function publicDetailsLeaders_(title, location, index) {
  if (!title || !location || !index) return [];
  const rows = publicDetailsRead_(() => index[leaderProgramKey(title, location)], []) || [];
  const names = [];
  rows.forEach(r => {
    const name = String(r && r.name || '').trim();
    if (!name || r.matched || names.indexOf(name) !== -1) return;
    names.push(name);
  });
  return names;
}

/** A title worn down for matching: apostrophes dropped, then the list slug. */
function publicDetailsSlug_(text) {
  return groupSlug_(String(text || '').replace(/['\u2019]/g, ''));
}

/**
 * The lists page with this program's interest list pre-ticked, or ''. A list
 * matches when its whole name is a run of whole words in the title, so "Art"
 * matches "Art Class" and never "Smartphone Help".
 */
function publicDetailsInterestUrl_(title, lists) {
  if (!title || !lists || !lists.length) return '';
  const haystack = `-${publicDetailsSlug_(title)}-`;
  const hit = lists.filter(l => {
    const needle = publicDetailsSlug_(l.label);
    return needle && needle !== 'group' && haystack.indexOf(`-${needle}-`) !== -1;
  })[0];
  if (!hit) return '';
  const list = normalizeGroupEmail_(hit.group).split('@')[0].replace(/^interest-/, '');
  return publicDetailsRead_(() => checkInPageUrl({ mode: 'lists', params: { list } }), '');
}

/** Date first, then start time as it is written, then title. */
function comparePublicSessions_(a, b) {
  if (a.dateKey !== b.dateKey) return a.dateKey < b.dateKey ? -1 : 1;
  if (a.sortTime !== b.sortTime) return a.sortTime < b.sortTime ? -1 : 1;
  return a.title.localeCompare(b.title);
}

/**
 * isLunchOfferedOn() (15), except that a read that fails keeps the day: the
 * whole public page is not lost to one unreadable menu tab, and the row is
 * shown exactly as it was before this check existed.
 */
function publicLunchDayServed_(date, location) {
  try {
    return isLunchOfferedOn(date, location);
  } catch (err) {
    return true;
  }
}

/**
 * ONE SESSION ROW, AS MUCH OF IT AS A STRANGER MAY SEE — or null for a row
 * that does not belong on a public calendar at all.
 *
 * Dropped here rather than in the page, because a session that must not be
 * shown must not be SENT: the page is one string of HTML on the open internet,
 * and a filter in its JavaScript is not a filter.
 *
 *   - anything outside today → publicCalendarHorizonKey_(), or for an
 *     appointment row → appointmentHorizonKey (publicAppointmentHorizonKey_),
 *     which defaults to the ordinary edge when not given. A [Grouped] row
 *     whose Form_ID is in openGroupedForms (publicOpenGroupedForms_) has no
 *     far edge: its course is already open on its form. Left out, nothing
 *     changes;
 *   - a row with no title, which is a half-written or half-deleted row;
 *   - a CANCELLED session (Status), which is the one status that means the
 *     thing is not happening.
 */
function buildPublicSessionRow(row, map, todayKey, horizonKey, appointmentHorizonKey, openGroupedForms) {
  const date = coerceDate(row[map['Event_Date']]);
  if (!date) return null;
  const dateKey = formatDateKey(date);
  const appointmentRow = isAssistanceColumnValue(row[map['Personalized_Assistance']]);
  const edgeKey = (appointmentRow && appointmentHorizonKey && appointmentHorizonKey > horizonKey)
    ? appointmentHorizonKey : horizonKey;
  const openRun = !!openGroupedForms && isGroupedTypeTag(row[map['Type_Tag']])
    && !!openGroupedForms[String(row[map['Form_ID']] || '').trim()];
  if (dateKey < todayKey || (dateKey > edgeKey && !openRun)) return null;

  const title = String(row[map['Clean_Title']] || '').trim();
  if (!title) return null;

  const status = String(row[map['Status']] || '').trim();
  if (/cancel/i.test(status)) return null;

  const eventId = String(row[map['Event_ID']] || '').trim();
  const lunch = isLunchOnlyEventId(eventId);
  // A LUNCH DAY THE KITCHEN IS NOT SERVING is not on the schedule, whatever its
  // row's status. The row can outlive its menu (13 keeps one people signed up
  // for), and a public card offering lunch that day is the one thing it must
  // not do.
  if (lunch && !publicLunchDayServed_(date, String(row[map['Location']] || '').trim())) return null;
  const linkCell = row[map['Form_Response_Link']];
  const url = hyperlinkFormulaUrl(linkCell);
  const noRegistration = isNoRegistrationColumnValue(row[map['No_Registration']])
    || String(linkCell || '').trim() === NO_REGISTRATION_LINK_LABEL;
  const waitlistOnly = isWaitlistOnlyColumnValue(row[map['Waitlist_Only']])
    || status === WAITLIST_ONLY_STATUS;

  const location = String(row[map['Location']] || '').trim();
  // WHAT THE LUNCH ROWS ARE CALLED HERE. On the session tab a lunch-only row
  // is named for the machinery that made it — "🥡 Lunch Only (no program)",
  // or "Lunch @ Narberth — Chx Parm" — and a stranger reading a flyer's
  // calendar has no idea what "(no program)" is denying. It is lunch, at a
  // building, and the building is already on the card: one program called
  // Lunch per location, which is also what stops twenty dated lunch rows
  // filling the page.
  const publicTitle = lunch ? PUBLIC_LUNCH_PROGRAM_TITLE : title;

  return {
    // Nothing is keyed on this in the workbook — it is the browser's own list
    // key, so a redraw reuses a card instead of rebuilding one under a finger.
    id: `${dateKey}|${eventId || title}`,
    dateKey,
    weekday: Utilities.formatDate(date, TIMEZONE, 'EEE'),
    dayLabel: Utilities.formatDate(date, TIMEZONE, 'EEEE, MMMM d'),
    // The short form the date chips on a program card are drawn with — one
    // per session, so the label a person taps is built once, here, rather
    // than by parsing a date key in the browser.
    shortLabel: Utilities.formatDate(date, TIMEZONE, 'EEE MMM d'),
    monthLabel: Utilities.formatDate(date, TIMEZONE, 'MMMM yyyy'),
    title: publicTitle,
    // WHAT THE PAGE GROUPS ON. The calendar reads by PROGRAM, not by date:
    // a weekly class is one card carrying its dates, not six cards a page
    // apart. Title + building, because that is the thing a person signs up
    // for — a `[Shared]` program running in two buildings is two cards, and
    // has to be: they are two different rooms to turn up at.
    programKey: `${(publicTitle || '').toLowerCase()}|${location.toLowerCase()}`,
    location,
    time: publicSessionTimeLabel_(row, map, date),
    // Sorting on the CELL is what puts 9:30 AM above 1:00 PM; sorting on the
    // label would put "1:00 PM" first, every day, on every building.
    sortTime: publicSessionSortTime_(date),
    lunch,
    club: isClubColumnValue(row[map['Club']]),
    appointment: appointmentRow,
    // The link is withheld from a session nobody may register for, so a card
    // that says "just come along" cannot also be a card that opens a form.
    url: (noRegistration || !url) ? '' : url,
    state: publicSessionState_(noRegistration, waitlistOnly, url, status),
    seats: publicSeatsPhrase_(row, map, noRegistration, waitlistOnly)
  };
}

/**
 * THE TIME, AS WORDS — BUILT, NEVER READ OFF THE CELL.
 *
 * Event_Time on the session tab is a FORMULA (see setEventTimeFormulas), and
 * this file's read is deliberately formula-preserving because the sign-up
 * link exists only inside a formula. So the Event_Time cell arrives here as
 * `=IF(W9="",TEXT(A9,"h:mm AM/PM"),…)` — which is exactly what a page printed
 * on the open internet put where the time should have been.
 *
 * Rebuilt from the row's own start and end instead, which is where that
 * formula was reading it from anyway. The cell is still the fallback for a
 * row that holds words rather than a formula (a hand-typed or legacy row);
 * a value that starts with '=' is never one of those.
 */
function publicSessionTimeLabel_(row, map, date) {
  const start = formatTimeLabel(date);
  const endCell = map['Event_End'] === undefined ? '' : row[map['Event_End']];
  const end = formatTimeLabel(coerceDate(endCell));
  if (start && end && end !== start) return `${start} \u2013 ${end}`;
  if (start) return start;
  const raw = String(row[map['Event_Time']] || '').trim();
  return raw.charAt(0) === '=' ? '' : raw;
}

/** 'HHmm' from the session's start, for sorting. */
function publicSessionSortTime_(date) {
  return Utilities.formatDate(date, TIMEZONE, 'HHmm');
}

/**
 * WHAT THE CARD SAYS ABOUT SIGNING UP, as one of four words the page draws
 * differently. The distinction that matters to a stranger is not how full a
 * session is, it is whether there is something for them to DO:
 *
 *   open       there is a form and there is room — tap it
 *   waitlist   there is a form and it will put you on a waiting list
 *   none       no registration is taken; come along
 *   soon       registration for this one is not open yet — the sessions are
 *              on the calendar but the form has not been generated, which is
 *              a real and ordinary state a month out (see buildEventGroups)
 */
function publicSessionState_(noRegistration, waitlistOnly, url, status) {
  if (noRegistration) return 'none';
  if (!url) return 'soon';
  if (waitlistOnly) return 'waitlist';
  return /almost/i.test(status) ? 'almost' : 'open';
}

/**
 * THE SEAT SENTENCE, or ''. Deliberately vague at the top end and exact at
 * the bottom: "3 seats left" is what changes somebody's afternoon, and
 * "37 registered" is an internal number that tells a stranger nothing and
 * tells a neighbour how popular their neighbour's class is.
 */
function publicSeatsPhrase_(row, map, noRegistration, waitlistOnly) {
  if (noRegistration) return '';
  if (waitlistOnly) return 'Waiting list';
  const remaining = Number(row[map['Remaining_Seats']]);
  const capacity = Number(row[map['Max_Capacity']]);
  if (!capacity || !isFinite(capacity) || capacity <= 0) return '';
  if (!isFinite(remaining)) return '';
  if (remaining <= 0) return 'Waiting list';
  if (remaining <= Math.max(1, Math.ceil(capacity * 0.15))) {
    return remaining === 1 ? '1 seat left' : `${remaining} seats left`;
  }
  return 'Seats available';
}

// ============================================================================
// 17b. THE EMBED  (the same page, inside somebody else's website)
// ============================================================================
//
// The link above is the thing you print. This is the thing you PASTE — into
// the organization's own site, where a Google Calendar embed would otherwise
// be: a grid in Google's typeface with Google's chrome around it, which shows
// a title and a time and cannot say whether there is a seat, cannot carry the
// sign-up form for THIS month's session, and cannot be made to look like the
// page it sits on. This page can do all three, and it is already built.
//
// So an embed is not a second page. It is the SAME route with ?embed=1 on it,
// which does three things and no more:
//
//   1. TAKES THE CHROME OFF. No heading, no page background of its own, no
//      footer paragraph — the host page has already said who this
//      organization is, and a card with its own grey backdrop inside a white
//      website reads as a screenshot of another site rather than as part of
//      this one.
//   2. LETS THE FRAME BE THE RIGHT HEIGHT. An iframe has a fixed height and
//      the page inside it does not; the two disagree as an inner scrollbar,
//      which on a phone is the interaction where a person scrolls the frame
//      when they meant to scroll the page and concludes the site is broken.
//      The page measures itself and posts its height out (see the resizer in
//      publicCalendarEmbedSnippet) — the host listens and grows the frame, so
//      there is one scrollbar on the screen and it belongs to the website.
//   3. LETS ONE PAGE BE ONE BUILDING. ?building= pins the building and ?span=
//      the range — the same ?span= the two printed links carry, read by the
//      same function — so the Narberth page embeds Narberth's week and the
//      events page embeds everything.
//
// WHAT IT DELIBERATELY DOES NOT DO IS RELAX ANYTHING. The embed reads the same
// snapshot the public link reads, through the same function, with the same
// fields in it — there is no second read here and nothing new leaves the
// workbook. The one permission granted anywhere for this is the ALLOWALL in
// servePublicEmbed() (91), which serves the public pages and nothing else, for
// the reason its banner gives: these are the only pages here that cannot
// write.
// ============================================================================

/**
 * What the parent page listens for. Versioned in the STRING rather than in a
 * key, because the listener is pasted into somebody else's website and will
 * still be running there long after this file has moved on: a message shape
 * that changes gets a new type, and the old snippet goes on being ignored
 * politely rather than resizing a frame to the wrong number.
 */
const PUBLIC_CALENDAR_EMBED_MESSAGE = 'programCalendarHeight.v1';

/**
 * WHERE "CLEAR SEARCH" GOES — the website page that hosts the embed, with no
 * ?q= on it. EDIT THIS ONE LINE if the page moves. The link is opened in the
 * top window (target="_top"), because the frame this page lives in is not the
 * address bar anybody is looking at.
 */
const PUBLIC_CALENDAR_SEARCH_HOME_URL = 'https://lynx-heron-7t43.squarespace.com/programming';

/** The longest search term read off a URL; anything past it is cut. */
const PUBLIC_CALENDAR_SEARCH_MAX_CHARS = 100;

/**
 * THE PRESENTATION OPTIONS IN A REQUEST — and nothing else is read from one.
 *
 * Deliberately separate from publicProgramCalendar(): what the snapshot
 * CONTAINS must not depend on the query string, because the snapshot is cached
 * and served to everybody, and because a page whose payload varies with its URL
 * is a page somebody will one day widen with a parameter. These are how the
 * already-public payload is DRAWN, so they are read here and applied in the
 * browser.
 *
 * { embed, location, span, query } — location is what the visitor typed and is
 * resolved against the real buildings in buildPublicCalendarHtml(), span is ''
 * when the URL did not ask, meaning "whatever this browser last chose", and
 * query is the ?q= search term the host website passed through (trimmed,
 * whitespace folded, cut at PUBLIC_CALENDAR_SEARCH_MAX_CHARS). The query only
 * decides which tiles are SHOWN: the snapshot is the same for everybody.
 */
function publicCalendarViewOptions(params) {
  const p = params || {};
  return {
    query: publicCalendarSearchQuery_(p),
    embed: isPublicCalendarEmbedRequest_(p),
    // ?building= is the word a person writing the embed reaches for; ?location=
    // is what every other page on this deployment already calls it, and a URL
    // that carries both is answered by the one that is about this page.
    location: String(p.building || p.location || p.loc || '').trim(),
    // ONE VOCABULARY FOR THE RANGE, and it is the printed link's. An embed
    // pinning a week and a newsletter link opening on one are the same thing
    // said by two different people, so they are read by one function
    // (publicCalendarSpanRequested_, in 91) and a spelling that works in a
    // newsletter works in an iframe without anybody having to know it should.
    span: publicCalendarSpanRequested_(p),
    // ?fit=750 — THE HOME PAGE'S EMBED, cut off by the website at that many
    // pixels. A details panel there floats inside the visible part instead of
    // opening below its tile, where it would be cut off (87, placeDetail).
    fit: publicCalendarFitRequested_(p)
  };
}

/** The smallest and largest ?fit= a page believes; anything else is "not cut off". */
const PUBLIC_CALENDAR_FIT_MIN_PX = 300;
const PUBLIC_CALENDAR_FIT_MAX_PX = 3000;

/**
 * HOW TALL THE WEBSITE LETS THE FRAME BE, when it cuts it off: ?fit=750 (or
 * 750px). 0 means the frame grows to fit the page, which is every embed
 * except one inside a fixed-height box.
 */
function publicCalendarFitRequested_(params) {
  const p = params || {};
  if (!Object.prototype.hasOwnProperty.call(p, 'fit')) return 0;
  const raw = String(p.fit === undefined || p.fit === null ? '' : p.fit).trim().toLowerCase().replace(/px$/, '');
  if (!/^[0-9]{1,5}$/.test(raw)) return 0;
  const n = Number(raw);
  return n >= PUBLIC_CALENDAR_FIT_MIN_PX && n <= PUBLIC_CALENDAR_FIT_MAX_PX ? n : 0;
}

/** The ?q= search term of a request: a string, trimmed, one space between words, capped. */
function publicCalendarSearchQuery_(params) {
  const raw = params && params.q;
  if (raw === undefined || raw === null) return '';
  return String(raw).replace(/\s+/g, ' ').trim().slice(0, PUBLIC_CALENDAR_SEARCH_MAX_CHARS).trim();
}

/**
 * Is this request asking for the embed skin? Any of the usual ways somebody
 * writes "yes" — and the bare `?embed` a hand-typed URL ends up with, which
 * arrives as an empty string and would otherwise read as "no".
 */
function isPublicCalendarEmbedRequest_(params) {
  const p = params || {};
  if (!Object.prototype.hasOwnProperty.call(p, 'embed')) return false;
  const value = String(p.embed === undefined || p.embed === null ? '' : p.embed)
    .trim().toLowerCase();
  return value !== 'no' && value !== 'false' && value !== '0';
}

/**
 * THE URL A WEBSITE FRAMES. Same route, same page, ?embed=1 on it.
 *
 * options: { location, span } — both optional, both pins (see the banner), and
 * the span is spelled the way the printed links spell it. Returns '' when the
 * script has never been deployed, which the dialog draws as "no link yet"
 * rather than as a snippet nobody can use.
 */
function publicCalendarEmbedUrl(options) {
  const opts = options || {};
  // THE FASTER ROAD, WHEN IT EXISTS (99zu): the same page as a static file on
  // GitHub Pages, once every file has been published. It falls back to Apps
  // Script by itself if anything is wrong, so choosing it is never a risk for
  // the visitor — and until it is live this is the address it always was.
  const pages = publicPagesEmbedUrl_('public', opts);
  if (pages) return pages;
  return checkInPageUrl({
    mode: 'public',
    span: opts.span || '',
    params: { embed: '1', building: opts.location || '' }
  });
}

/**
 * THE WHOLE THING SOMEBODY PASTES INTO THEIR WEBSITE, as one string.
 *
 * A placeholder, an <iframe> and a short listener. The listener answers only
 * messages carrying this file's own type AND this frame's mode, and only from
 * a googleusercontent.com origin — it cannot check event.source any more,
 * because the page posts from a frame NESTED inside the one the website made
 * (see publicEmbedHeightScript in 91). All it ever does is set a height.
 *
 * The iframe is NOT lazy-loaded (the calendar should start loading with the
 * page), starts collapsed behind a "Loading schedule…" line, and is given
 * PUBLIC_EMBED_FALLBACK_HEIGHT_PX if no height arrives within
 * PUBLIC_EMBED_FALLBACK_AFTER_MS — a site whose CSP blocks the script, or a
 * browser that drops the message, still gets a calendar that scrolls inside
 * itself rather than none.
 */
function publicCalendarEmbedSnippet(options) {
  const url = publicCalendarEmbedUrl(options);
  return publicEmbedSnippetFor_(url, {
    id: 'program-calendar',
    title: 'Programs and sign-ups',
    mode: 'public',
    origin: publicPagesOriginForUrl_(url)
  });
}

/** What the snippet falls back to when no height message ever arrives. */
const PUBLIC_EMBED_FALLBACK_HEIGHT_PX = 1150;
const PUBLIC_EMBED_FALLBACK_AFTER_MS = 10000;

/**
 * THE SNIPPET, FOR EITHER PUBLIC PAGE. The calendar and the regular-programs
 * page are embedded the same way and report their height with the same
 * message, so the listener is written once — and given their own frame
 * `id` and `mode`, because a website that embeds BOTH would otherwise have two listeners
 * resizing one frame and one page that never grows.
 */
function publicEmbedSnippetFor_(url, options) {
  if (!url) return '';
  const opts = options || {};
  const id = String(opts.id || 'program-calendar');
  const title = String(opts.title || 'Programs and sign-ups');
  const mode = String(opts.mode || 'public');
  // Set only for the GitHub Pages form: its origin, as well as Google's.
  const origin = String(opts.origin || '');
  return [
    `<div id="${id}-loading" style="padding:32px 0;text-align:center;opacity:.7">Loading schedule\u2026</div>`,
    `<iframe id="${id}" src="${url}"`,
    `        title="${title}"`,
    '        style="width:100%;height:0;border:0;display:block"></iframe>',
    '<script>',
    '(function () {',
    `  var frame = document.getElementById(${JSON.stringify(id)});`,
    `  var loading = document.getElementById(${JSON.stringify(id + '-loading')});`,
    '  var sized = false;',
    '  function ready(height) {',
    '    if (!frame) return;',
    '    frame.style.height = Math.ceil(height) + "px";',
    '    if (loading && loading.parentNode) loading.parentNode.removeChild(loading);',
    '  }',
    '  window.addEventListener("message", function (event) {',
    // The Apps Script page posts from a googleusercontent frame; the GitHub
    // Pages page (99zu) from its own origin, and falls back to the former.
    `    var origin = String(event.origin || "");`,
    `    if (!/\\.googleusercontent\\.com$/.test(origin)${origin ? ` && origin !== ${JSON.stringify(origin)}` : ''}) return;`,
    '    var data = event.data;',
    `    if (!data || data.type !== ${JSON.stringify(PUBLIC_CALENDAR_EMBED_MESSAGE)}) return;`,
    `    if (data.mode !== ${JSON.stringify(mode)}) return;`,
    '    var height = Number(data.height);',
    '    if (height > 0) { sized = true; ready(height); }',
    '  });',
    '  setTimeout(function () {',
    `    if (!sized) ready(${PUBLIC_EMBED_FALLBACK_HEIGHT_PX});`,
    `  }, ${PUBLIC_EMBED_FALLBACK_AFTER_MS});`,
    '}());',
    '</script>'
  ].join('\n');
}
