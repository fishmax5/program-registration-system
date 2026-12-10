// ============================================================================
// 5b. CALENDAR INVITATIONS  (RETIRED December 2026: no event ever gets a guest)
// ============================================================================
//
// RETIRED. The program calendars are public and embedded on the website, so a
// guest on one of their events is a member's name and email address that
// anybody can read. The rule now is that NO program event carries guests,
// ever, and this workbook never adds one:
//   • shouldInviteRegistrants() (15) is always false, so the hourly pass below
//     and the menu's picker do nothing whatever Config or Program_Settings say;
//   • changeEventGuestsQuietly_() refuses every ADD and only ever removes;
//   • moving a date to the other calendar (99zy) copies no guests across.
// Registrants hear about their sessions from the weekly email (70). The
// removal sweeps further down stay, because they are how guests already on
// events are taken off without Google emailing anybody.
//
// What follows is the history of the step, kept because the removal sweeps
// and the quiet-edit helpers still lean on it.
//
// A registration lands in this workbook, which is not where the person who
// made it looks. This step closes that gap: anyone who signs up is added as a
// GUEST on the actual Google Calendar event, so the program appears in their
// own calendar, with Google's own reminders, and moves if the event moves.
//
// THREE RULES, all of them about not sending mail we cannot justify:
//
//   UPCOMING ONLY. A past event's guest list is history. Adding somebody to
//   last Tuesday emails them an invitation to something that has happened.
//
//   ACTIVE ONLY, AND SYMMETRIC. Active registrants are invited; anyone whose
//   row is Cancelled, Superseded or Waitlisted is REMOVED if they were
//   previously invited. A one-way invite would leave a cancelled member
//   holding a calendar entry for a session they withdrew from, which is worse
//   than never having invited them.
//
//   ONCE. The ledger below records who has already been added per event, so a
//   sync that changes nothing sends nothing — without it, every hourly run
//   would re-add the same guests, and Google treats each add as an event
//   update worth notifying about.
//
// THE OFFICE IS NOT A GUEST. Addresses ticked for Calendar_Invite_Guest on
// Config's Admin Notification Emails table used to be added to the event
// alongside the registrants, which put every session anybody signed up for
// onto four or five staff calendars and mailed them a Google invitation for
// each one. They are told the same thing by mail instead: one digest per run
// (notifyOfficeOfCalendarInvites) naming every session that changed, who was
// invited to it and who came off. Staff addresses already sitting on events
// from the old behaviour are taken off by the one-time Admin item
// removeAdminGuestsFromCalendarEvents().
//
// Governed by Config's "📧 Calendar Invitations" switch (see
// CALENDAR_INVITE_OPTIONS); off means this whole section is a no-op. Under
// that switch, each PROGRAM says whether it wants invitations at all, with
// Program_Settings' Add_Guest_To_Calendar tick — see sections 9e and 9h.
// ============================================================================

/** Who we have already put on which event's guest list: { Event_ID: [email...] }. */
const CALENDAR_INVITE_PROP_KEY = 'CALENDAR_INVITES_V1';

let __calendarInviteLedgerCache = null;
let __calendarInviteLedgerDirty = false;

function getCalendarInviteLedger() {
  if (__calendarInviteLedgerCache) return __calendarInviteLedgerCache;
  const raw = PropertiesService.getScriptProperties().getProperty(CALENDAR_INVITE_PROP_KEY);
  __calendarInviteLedgerCache = raw ? JSON.parse(raw) : {};
  return __calendarInviteLedgerCache;
}

function saveCalendarInviteLedger() {
  if (!__calendarInviteLedgerDirty || !__calendarInviteLedgerCache) return;
  PropertiesService.getScriptProperties()
    .setProperty(CALENDAR_INVITE_PROP_KEY, JSON.stringify(__calendarInviteLedgerCache));
  __calendarInviteLedgerDirty = false;
}

/**
 * Ceiling on how many EVENTS one execution will touch. A guest add is a
 * calendar write; the hourly sync this rides on has a six-minute budget and
 * real work to do before it gets here. Anything left over is picked up next
 * run — the ledger makes the work strictly decreasing, so a backlog drains.
 */
const MAX_INVITE_EVENTS_PER_RUN = 40;

/**
 * Splits registrant rows into the emails that SHOULD be on each session's
 * guest list and the ones that should not.
 *
 * A person appearing in both (two rows, one cancelled and one active) counts
 * as wanted — the active row wins. Shared by the pass that actually sends and
 * by the dialog that reports what sending would do, so the two can never
 * disagree about a session having work outstanding.
 */
function partitionInviteEmails(rows, lrMap, sessionByEventId) {
  const wanted = {};
  const unwanted = {};
  (rows || []).forEach(row => {
    const eventId = String(row[lrMap['Event_ID']] || '').trim();
    if (!sessionByEventId[eventId]) return;
    const email = String(row[lrMap['Email']] || '').trim().toLowerCase();
    if (!isPlausibleEmail(email)) return;
    const status = String(row[lrMap['Program_Status']] || '').trim();
    const bucket = status === 'Active' ? wanted : unwanted;
    if (!bucket[eventId]) bucket[eventId] = new Set();
    bucket[eventId].add(email);
  });
  return { wanted, unwanted };
}

/**
 * Brings upcoming sessions' calendar guest lists into line with their
 * registrants. Returns { invited, removed, eventsTouched, deferred }.
 *
 * Every upcoming session by default — that is the hourly sync's job. Pass
 * `options.onlyEventIds` (a Set) to confine the pass to named sessions, which
 * is what the menu's picker does: a manual run is nearly always about one
 * program, and sweeping everything is not something to do by accident. See
 * showCalendarInviteDialog().
 *
 * Safe to call on every sync and safe to call by hand: it computes the
 * difference against the ledger and does nothing when there is none.
 */
function inviteRegistrantsToCalendarEvents(sessionRows, registrantRows, options) {
  const onlyEventIds = (options && options.onlyEventIds) || null;
  const result = { invited: 0, removed: 0, eventsTouched: 0, deferred: 0, digests: 0, skipped: false };
  if (!shouldInviteRegistrants()) {
    result.skipped = true;
    return result;
  }

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const regHeaders = HEADERS.All_Program_Sessions;
  const regMap = getIndexMap(regHeaders);
  const registrySheet = ss.getSheetByName(SHEET_NAMES.PROGRAM_DASHBOARD);
  const sessions = sessionRows || (registrySheet ? getSectionedRows(registrySheet, regHeaders, 'Event_ID') : []);
  if (sessions.length === 0) return result;

  const todayKey = formatDateKey(new Date());
  const sessionByEventId = {};
  sessions.forEach(row => {
    const eventId = String(row[regMap['Event_ID']] || '').trim();
    const date = coerceDate(row[regMap['Event_Date']]);
    const calendarId = String(row[regMap['Calendar_Source']] || '').trim();
    if (!eventId || !date || !calendarId) return;
    if (formatDateKey(date) < todayKey) return; // upcoming only
    if (onlyEventIds && !onlyEventIds.has(eventId)) return;
    const session = {
      eventId, date, calendarId,
      title: String(row[regMap['Clean_Title']] || '').trim(),
      location: String(row[regMap['Location']] || '').trim(),
      isAssistance: isAssistanceColumnValue(row[regMap['Personalized_Assistance']])
    };
    // THE PROGRAM'S OWN SETTING, under the Config switch already checked
    // above: a program with Add_Guest_To_Calendar unticked keeps its guest list
    // empty, whatever else it sends. See section 9e.
    if (!notificationPolicyForSession(session).invite) return;
    sessionByEventId[eventId] = session;
  });
  if (Object.keys(sessionByEventId).length === 0) return result;

  const lrHeaders = HEADERS.All_Registrants;
  const lrMap = getIndexMap(lrHeaders);
  const registrantsSheet = ss.getSheetByName(SHEET_NAMES.REGISTRANT_DASH);
  const rows = registrantRows ||
    (registrantsSheet ? getSectionedRows(registrantsSheet, lrHeaders, 'Event_ID') : []);

  const { wanted, unwanted } = partitionInviteEmails(rows, lrMap, sessionByEventId);
  const nameByEmail = registrantNamesByEmail(rows, lrMap);
  const ledger = getCalendarInviteLedger();
  const eventIds = Object.keys(sessionByEventId);
  // What the office is told about afterwards, rather than added to. One entry
  // per event this pass actually changed; the digest is sent once at the end,
  // so a run that touches thirty sessions is one message and not thirty
  // calendar invitations.
  const changes = [];

  for (const eventId of eventIds) {
    const already = new Set(ledger[eventId] || []);
    const want = wanted[eventId] || new Set();
    const drop = unwanted[eventId] || new Set();

    const toAdd = Array.from(want).filter(email => !already.has(email));
    const toRemove = Array.from(drop).filter(email => already.has(email) && !want.has(email));
    if (toAdd.length === 0 && toRemove.length === 0) continue;

    if (result.eventsTouched >= MAX_INVITE_EVENTS_PER_RUN) {
      result.deferred++;
      continue;
    }

    const session = sessionByEventId[eventId];
    const event = findCalendarEventForSession(session);
    if (!event) {
      log(`ℹ️ Calendar invitations: no calendar event found for "${session.title}" on ` +
        `${formatDateLabel(session.date)} (${session.location}) — nobody was invited to it.`);
      continue;
    }

    let changed = false;
    const addedHere = [];
    const removedHere = [];
    // NOTHING IS ADDED WHILE THE REHEARSAL SWITCH IS ON. Google emails a guest
    // the moment they are added to an event, so this is mail in everything but
    // name — and the guest list is left untouched rather than added-and-removed,
    // because an invitation withdrawn a second later is two emails instead of
    // none. The office gets one line per person. See 99i.
    const holdInvites = isNotificationTestMode();
    // GUESTS NEVER SEE EACH OTHER. Every registrant on an event is a member's
    // personal address, and Google shows the whole guest list to every guest
    // by default — which publishes a class roster to everybody on it. Hidden
    // BEFORE anybody is added, so no invitation goes out on an event whose
    // list is still showing.
    // Hidden in the same quiet patch that adds them (changeEventGuestsQuietly_),
    // so no guest list is ever shown and no Google email goes out.
    const addNow = holdInvites ? [] : toAdd;
    if (holdInvites) {
      toAdd.forEach(email => {
        recordHeldCalendarInvite(email, session);
        result.deferred++;
      });
    }
    if (addNow.length > 0 || toRemove.length > 0) {
      if (changeEventGuestsQuietly_(event, addNow, toRemove)) {
        addNow.forEach(email => { already.add(email); addedHere.push(email); result.invited++; });
        toRemove.forEach(email => { already.delete(email); removedHere.push(email); result.removed++; });
        changed = true;
      } else {
        log(`⚠️ Nobody was added to or removed from "${session.title}" on ${formatDateLabel(session.date)} ` +
          `this sync — the next sync tries again.`);
      }
    }

    if (changed) {
      ledger[eventId] = Array.from(already);
      __calendarInviteLedgerDirty = true;
      result.eventsTouched++;
      changes.push({
        session,
        added: addedHere.map(email => describeInvitee(email, nameByEmail)),
        removed: removedHere.map(email => describeInvitee(email, nameByEmail))
      });
    }
  }

  saveCalendarInviteLedger();
  // AFTER the ledger is saved: a digest that failed to send must not be able
  // to cost the run the record of guests it did add.
  result.digests = notifyOfficeOfCalendarInvites(changes);
  if (result.invited > 0 || result.removed > 0) {
    log(`Calendar invitations: ${result.invited} guest(s) added, ${result.removed} removed, ` +
      `across ${result.eventsTouched} event(s)` + (result.deferred > 0 ? `; ${result.deferred} left for the next run.` : '.'));
    // The calendar just changed under the cached event lists.
    invalidateCalendarEventsCache();
  }
  return result;
}

/**
 * Finds the live CalendarEvent one session row refers to.
 *
 * Matched by DAY + cleanTitle rather than by a stored calendar event ID,
 * because this system has never stored one — Event_ID is its own hash of
 * calendar + title + date (computeEventId()), deliberately stable across an
 * event being deleted and re-made. Recurring events also change their
 * underlying IDs in ways a stored ID would not survive.
 *
 * Per-day event lists are memoized for the execution: a program with twelve
 * sessions across three calendars would otherwise re-fetch the same day
 * repeatedly.
 */
let __calendarDayEventsCache = {};

function findCalendarEventForSession(session) {
  const dayKey = `${session.calendarId}|${formatDateKey(session.date)}`;
  let events = __calendarDayEventsCache[dayKey];
  if (events === undefined) {
    try {
      const calendar = CalendarApp.getCalendarById(session.calendarId);
      if (!calendar) {
        events = null;
      } else {
        const start = parseDateKey(formatDateKey(session.date));
        const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
        events = calendar.getEvents(start, end);
      }
    } catch (err) {
      log(`⚠️ Calendar ${session.calendarId} could not be read for invitations (${err}).`);
      events = null;
    }
    __calendarDayEventsCache[dayKey] = events;
  }
  if (!events) return null;

  const wanted = normalizeNameKey(session.title);
  for (const ev of events) {
    if (ev.isAllDayEvent()) continue;
    const parsed = parseEventTitle(ev.getTitle());
    if (parsed && normalizeNameKey(parsed.cleanTitle) === wanted) return ev;
  }
  return null;
}

/**
 * MENU ENTRY. Opens the picker for a manual invitation run.
 *
 * IT ASKS WHICH EVENTS, which the old one-click version did not: it swept
 * every upcoming session at once, and "send mail to everyone signed up for
 * anything in the next three months" is not a thing anybody presses a menu
 * item to do deliberately. The common reasons for running this by hand are
 * narrow — one program's guest list needs to go out before the hourly sync
 * gets to it, or one event was fixed and its guests need re-adding — and both
 * of them are a couple of ticks in this dialog.
 *
 * The hourly pass (inviteRegistrantsToCalendarEvents() with no filter, from
 * syncRegistrationsInternal()) is unchanged: it still keeps every event's
 * guest list in line on its own, and this only decides where a MANUAL run
 * points.
 */
function showCalendarInviteDialog() {
  if (isBootstrapActive()) {
    toastIfPossible(bootstrapBusyMessage());
    return;
  }
  if (!shouldInviteRegistrants()) {
    toastIfPossible('Registrants are no longer added as guests on calendar events — the program ' +
      'calendars are public, so no event carries guests. The weekly email tells registrants instead.');
    return;
  }
  const sessions = listInvitableSessions();
  if (sessions.length === 0) {
    toastIfPossible('No upcoming sessions have anybody to invite or remove right now.');
    return;
  }
  const html = HtmlService.createHtmlOutput(buildCalendarInviteHtml(sessions))
    .setWidth(640)
    .setHeight(620);
  SpreadsheetApp.getUi().showModalDialog(html, 'Invite Registrants to Calendar Events');
}

/**
 * Every UPCOMING session with invitation work outstanding, soonest first —
 * somebody to add, or somebody previously invited who should now come off.
 *
 * Computed against the same ledger the send itself uses, so the counts in the
 * dialog are what would actually happen rather than an estimate. A session
 * already fully in line is left off the list entirely: offering it would be
 * offering a no-op.
 */
function listInvitableSessions() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const regHeaders = HEADERS.All_Program_Sessions;
  const regMap = getIndexMap(regHeaders);
  const registrySheet = ss.getSheetByName(SHEET_NAMES.PROGRAM_DASHBOARD);
  if (!registrySheet) return [];

  const todayKey = formatDateKey(new Date());
  const sessions = {};
  getSectionedRows(registrySheet, regHeaders, 'Event_ID').forEach(row => {
    const eventId = String(row[regMap['Event_ID']] || '').trim();
    const date = coerceDate(row[regMap['Event_Date']]);
    const calendarId = String(row[regMap['Calendar_Source']] || '').trim();
    if (!eventId || !date || !calendarId) return;
    const dateKey = formatDateKey(date);
    if (dateKey < todayKey) return;
    const session = {
      eventId, date, dateKey,
      title: String(row[regMap['Clean_Title']] || '').trim(),
      location: String(row[regMap['Location']] || '').trim(),
      isAssistance: isAssistanceColumnValue(row[regMap['Personalized_Assistance']])
    };
    // Offering a session this workbook would refuse to send for would be
    // offering a no-op — the same filter the send itself applies.
    if (!notificationPolicyForSession(session).invite) return;
    sessions[eventId] = session;
  });
  if (Object.keys(sessions).length === 0) return [];

  const lrHeaders = HEADERS.All_Registrants;
  const lrMap = getIndexMap(lrHeaders);
  const registrantsSheet = ss.getSheetByName(SHEET_NAMES.REGISTRANT_DASH);
  const rows = registrantsSheet ? getSectionedRows(registrantsSheet, lrHeaders, 'Event_ID') : [];

  const { wanted, unwanted } = partitionInviteEmails(rows, lrMap, sessions);
  const ledger = getCalendarInviteLedger();

  return Object.keys(sessions)
    .map(eventId => {
      const already = new Set(ledger[eventId] || []);
      const want = wanted[eventId] || new Set();
      const drop = unwanted[eventId] || new Set();
      const toAdd = Array.from(want).filter(email => !already.has(email)).length;
      const toRemove = Array.from(drop).filter(email => already.has(email) && !want.has(email)).length;
      return { session: sessions[eventId], toAdd, toRemove };
    })
    .filter(item => item.toAdd > 0 || item.toRemove > 0)
    .sort((a, b) => (a.session.dateKey < b.session.dateKey ? -1
      : (a.session.dateKey > b.session.dateKey ? 1 : a.session.title.localeCompare(b.session.title))))
    .map(item => ({
      value: item.session.eventId,
      label: `${formatDateLabel(item.session.date)} — ${item.session.title || '(untitled)'} ` +
        `(${item.session.location}) — ${item.toAdd} to invite` +
        (item.toRemove > 0 ? `, ${item.toRemove} to remove` : ''),
      toAdd: item.toAdd,
      toRemove: item.toRemove
    }));
}

/** The dialog's markup. Inline, so this project stays a single .gs file. */
function buildCalendarInviteHtml(sessions) {
  const totalAdd = sessions.reduce((n, s) => n + s.toAdd, 0);
  const totalRemove = sessions.reduce((n, s) => n + s.toRemove, 0);
  const sessionTags = sessions.map(s =>
    `<label class="row"><input type="checkbox" name="session" value="${escapeHtmlForDialog(s.value)}"> ` +
    `${escapeHtmlForDialog(s.label)}</label>`).join('\n');

  return `
<style>
  body { font-family: Arial, Helvetica, sans-serif; font-size: 13px; color: #222; margin: 12px; }
  h3 { margin: 0 0 6px 0; font-size: 15px; }
  p.hint { color: #666; margin: 0 0 10px 0; line-height: 1.4; }
  #sessions { border: 1px solid #ccc; border-radius: 4px; padding: 8px; height: 280px; overflow-y: auto; }
  label.row { display: block; padding: 2px 0; }
  .actions { margin: 8px 0 0 0; }
  .actions a { color: #1A73E8; cursor: pointer; text-decoration: underline; margin-right: 12px; font-size: 12px; }
  button { background: #1A73E8; color: #fff; border: 0; border-radius: 4px; padding: 9px 18px;
           font-size: 13px; cursor: pointer; margin-top: 14px; }
  button[disabled] { background: #9aa0a6; cursor: default; }
  #status { margin-top: 12px; min-height: 18px; font-weight: bold; line-height: 1.5; }
  .ok { color: #188038; } .err { color: #C5221F; } .busy { color: #666; font-weight: normal; }
</style>
<h3>Invite registrants to calendar events</h3>
<p class="hint">
  Tick the sessions to send for. Everyone actively registered who gave an email address is added as a
  guest on that session's Google Calendar event, and <b>Google emails each of them an invitation</b>.
  Anyone whose registration has since been cancelled is removed from the guest list, which Google also
  emails them about. People already invited are left alone.
</p>
<p class="hint">
  Only sessions with something outstanding are listed — ${totalAdd} person(s) to invite${totalRemove > 0
    ? ` and ${totalRemove} to remove` : ''} in total. The hourly sync does all of this on its own; this
  is for getting one session's invitations out now.
</p>
<div id="sessions">${sessionTags}</div>
<div class="actions"><a onclick="pick(true)">Select all</a><a onclick="pick(false)">Select none</a></div>

<button id="go" onclick="submit()">Send invitations</button>
<div id="status"></div>
<script>
  function boxes() { return [].slice.call(document.querySelectorAll('input[name=session]')); }
  function pick(on) { boxes().forEach(function (b) { b.checked = on; }); }
  function say(msg, cls) { var el = document.getElementById('status'); el.textContent = msg; el.className = cls || ''; }
  function submit() {
    var picked = boxes().filter(function (b) { return b.checked; }).map(function (b) { return b.value; });
    if (picked.length === 0) { say('Tick at least one session first.', 'err'); return; }
    document.getElementById('go').disabled = true;
    say('Sending… this can take a moment.', 'busy');
    google.script.run
      .withSuccessHandler(function (msg) {
        document.getElementById('go').disabled = false;
        say(msg, msg.indexOf('\\u26a0') === 0 ? 'err' : 'ok');
      })
      .withFailureHandler(function (err) {
        document.getElementById('go').disabled = false;
        say('Failed: ' + err.message, 'err');
      })
      .inviteRegistrantsForSessions(picked);
  }
</script>`;
}

/**
 * Called from the dialog. Runs the invitation pass over the chosen sessions
 * only, and returns a human-readable summary.
 */
function inviteRegistrantsForSessions(eventIds) {
  if (!shouldInviteRegistrants()) {
    return '⚠️ Registrants are no longer added as guests on calendar events (the program calendars are public).';
  }
  const wanted = new Set((eventIds || []).map(id => String(id || '').trim()).filter(Boolean));
  if (wanted.size === 0) return '⚠️ No sessions were selected.';

  const result = inviteRegistrantsToCalendarEvents(null, null, { onlyEventIds: wanted });
  const summary = `Calendar invitations ✅ — ${result.invited} invited, ${result.removed} removed, ` +
    `${result.eventsTouched} event(s) updated` +
    (result.deferred > 0 ? ` (${result.deferred} left over — run it again for those).` : '.');
  log(`inviteRegistrantsForSessions: ${summary}`);
  return summary;
}



// ============================================================================
// 5b-ii. WHAT THE OFFICE IS TOLD  (the digest that replaced the guest list)
// ============================================================================
//
// The office used to find out who had been invited to what by being invited
// to it themselves. That is the one thing this file will not do any more (see
// the banner at the top), so the same information is written out instead: one
// line per session whose guest list changed, naming who was added, who was
// taken off, and — the part a guest list never said — that Google's own
// calendar invitation is how each of them was told.
//
// IT IS NOT A MESSAGE OF ITS OWN any more. It was, briefly: one email per
// pass to everybody ticked for Calendar_Invite_Guest, which on a morning that
// caught up on three forms was three emails before the office had read
// anything else. The lines are spooled for the 10am digest instead (see
// 88_office_daily_digest.gs), where they sit beside the reminders and roster
// alerts that went out alongside them — and the pass spends no mail quota on
// the office at all.
// ============================================================================

/** Registrant rows as { email: name }, first name seen per address. */
function registrantNamesByEmail(rows, lrMap) {
  const names = {};
  (rows || []).forEach(row => {
    const email = String(row[lrMap['Email']] || '').trim().toLowerCase();
    if (!email || names[email]) return;
    const name = String(row[lrMap['Name']] || '').trim();
    if (name) names[email] = name;
  });
  return names;
}

/** "Ada Lovelace <ada@example.org>", or just the address when we have no name. */
function describeInvitee(email, nameByEmail) {
  const name = (nameByEmail || {})[String(email || '').toLowerCase()];
  return name ? `${name} <${email}>` : String(email || '');
}

/**
 * Files the invitation changes for the office's 10am digest. Returns how many
 * SESSIONS were written down.
 *
 * This used to be its own email to each address ticked for
 * Calendar_Invite_Guest, once per sync pass — which on a morning when three
 * forms filled up was three separate messages saying much the same thing,
 * before anything else the workbook had to report. It is now one line per
 * session in the daily digest (88_office_daily_digest.gs), where it sits next
 * to the reminders and the roster alerts it happened alongside. Nobody is
 * mailed here at all, so the pass spends no quota on the office.
 *
 * Never throws, and never blocks the pass: an office that was not told about
 * a set of invitations is a smaller problem than a sync that failed after
 * sending them.
 */
function notifyOfficeOfCalendarInvites(changes) {
  if (!changes || changes.length === 0) return 0;
  let noted = 0;
  try {
    changes.forEach(change => {
      const session = change.session || {};
      const where = `${formatDateLabel(session.date)} — ${session.title || '(untitled)'}` +
        (session.location ? ` (${session.location})` : '');
      const parts = [];
      // "invited" and "removed" are Google's own words for what it emailed
      // these people: the guest list is the message, and the office is being
      // told what the member already received.
      if (change.added && change.added.length > 0) parts.push(`invited ${change.added.join(', ')}`);
      if (change.removed && change.removed.length > 0) parts.push(`removed ${change.removed.join(', ')}`);
      if (parts.length === 0) return;
      if (spoolOfficeNote('Calendar invitations', `${where} — ${parts.join('; ')}`)) noted++;
    });
  } catch (err) {
    log(`⚠️ Calendar-invitation changes could not be noted for the office digest (${err}).`);
    return noted;
  }
  if (noted > 0) log(`Calendar invitations: ${noted} session(s) noted for the office digest.`);
  return noted;
}

// ============================================================================
// 5b-iii. THE ONE-TIME CLEANUP  (taking the office back off the guest lists)
// ============================================================================
//
// Every event this workbook invited anybody to while the old behaviour was
// live has the office's addresses on it. Nothing above removes them: the pass
// only ever takes off somebody whose REGISTRATION changed, and a staff address
// has no registration. So this Admin item does it once.
//
// UPCOMING ONLY, like everything else here. Removing somebody from a past
// event mails them a cancellation for something that already happened, and a
// guest list nobody will look at again is not worth that.
//
// Resumable and safe to run twice: every event it has looked at is recorded,
// so a second run costs a property read rather than a calendar round trip per
// event, and a run that hits the cap picks up where it left off.
// ============================================================================

/** Events this sweep has already looked at: { Event_ID: true }. */
const ADMIN_GUEST_CLEANUP_PROP_KEY = 'ADMIN_GUEST_CLEANUP_V1';

/** How many events one execution will open. The item is re-runnable. */
const MAX_ADMIN_GUEST_CLEANUP_EVENTS_PER_RUN = 60;

/**
 * Which of an event's guests are office addresses to take off.
 *
 * Pure, and separate from the sweep, because "is this address staff?" is the
 * whole decision: everybody on Config's Admin Notification Emails table,
 * ticked for anything or nothing, and nobody else. A registrant who happens
 * to also be on that table would be removed — which is correct, because this
 * workbook put them there as staff, and the next sync re-adds them from their
 * registration.
 */
function calendarInviteAdminCleanupTargets(guestEmails, adminEmails) {
  const admin = {};
  (adminEmails || []).forEach(email => { admin[String(email || '').trim().toLowerCase()] = true; });
  return dedupePreservingOrder((guestEmails || [])
    .map(email => String(email || '').trim().toLowerCase())
    .filter(email => email && admin[email]));
}

function getAdminGuestCleanupState() {
  const raw = PropertiesService.getScriptProperties().getProperty(ADMIN_GUEST_CLEANUP_PROP_KEY);
  return raw ? JSON.parse(raw) : {};
}

function saveAdminGuestCleanupState(state) {
  PropertiesService.getScriptProperties()
    .setProperty(ADMIN_GUEST_CLEANUP_PROP_KEY, JSON.stringify(state));
}

/**
 * MENU ENTRY (Admin ▸ Repair). Takes every Admin Notification Emails address
 * off the guest list of every upcoming session's calendar event, and out of
 * the invitation ledger so no later pass reasons about them again.
 */
function removeAdminGuestsFromCalendarEvents() {
  const adminEmails = getAllAdminNotificationEmails();
  if (adminEmails.length === 0) {
    toastIfPossible('There are no addresses on Config’s Admin Notification Emails table to remove.');
    return 'No admin addresses are configured, so there was nothing to take off any event.';
  }

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  // The SESSION table (SHEET_NAMES.PROGRAM_DASHBOARD is 'All_Program_Sessions'),
  // so its header list is HEADERS.All_Program_Sessions — the one carrying
  // Event_ID, Event_Date and Calendar_Source. Reading it under
  // HEADERS.Master_Program_Dashboard (the one-row-per-PROGRAM tab) left every
  // one of those three undefined, so every row was skipped and the sweep
  // reported nothing to remove however many guests were on the events.
  const regHeaders = HEADERS.All_Program_Sessions;
  const regMap = getIndexMap(regHeaders);
  const registrySheet = ss ? ss.getSheetByName(SHEET_NAMES.PROGRAM_DASHBOARD) : null;
  const rows = registrySheet ? getSectionedRows(registrySheet, regHeaders, 'Event_ID') : [];

  const todayKey = formatDateKey(new Date());
  const seen = getAdminGuestCleanupState();
  const ledger = getCalendarInviteLedger();
  let removed = 0;
  let eventsTouched = 0;
  let looked = 0;
  let deferred = 0;

  for (const row of rows) {
    const eventId = String(row[regMap['Event_ID']] || '').trim();
    const date = coerceDate(row[regMap['Event_Date']]);
    const calendarId = String(row[regMap['Calendar_Source']] || '').trim();
    if (!eventId || !date || !calendarId) continue;
    if (formatDateKey(date) < todayKey) continue; // upcoming only
    if (seen[eventId]) continue;
    if (looked >= MAX_ADMIN_GUEST_CLEANUP_EVENTS_PER_RUN) { deferred++; continue; }

    const session = {
      eventId, date, calendarId,
      title: String(row[regMap['Clean_Title']] || '').trim(),
      location: String(row[regMap['Location']] || '').trim()
    };
    const event = findCalendarEventForSession(session);
    looked++;
    if (!event) { seen[eventId] = true; continue; }

    let guests = [];
    try {
      guests = event.getGuestList().map(guest => guest.getEmail());
    } catch (err) {
      log(`⚠️ Could not read the guest list for "${session.title}" on ${formatDateLabel(session.date)} (${err}).`);
      continue; // NOT marked seen: an unread event is one to try again.
    }

    let changedHere = false;
    const targets = calendarInviteAdminCleanupTargets(guests, adminEmails);
    if (targets.length > 0 && changeEventGuestsQuietly_(event, [], targets)) {
      removed += targets.length;
      changedHere = true;
    }
    if (changedHere) eventsTouched++;

    // The ledger too, whether or not the calendar had them: an address left
    // in it is one a later pass would count as "already invited".
    if (Array.isArray(ledger[eventId])) {
      const kept = ledger[eventId].filter(email =>
        adminEmails.indexOf(String(email || '').trim().toLowerCase()) === -1);
      if (kept.length !== ledger[eventId].length) {
        ledger[eventId] = kept;
        __calendarInviteLedgerDirty = true;
      }
    }
    seen[eventId] = true;
  }

  saveCalendarInviteLedger();
  saveAdminGuestCleanupState(seen);
  if (removed > 0) invalidateCalendarEventsCache();

  const summary = `Removed ${removed} office guest(s) from ${eventsTouched} upcoming event(s); ` +
    `${looked} event(s) checked` +
    (deferred > 0 ? `. ${deferred} left — run it again to finish.` : '.');
  log(`removeAdminGuestsFromCalendarEvents: ${summary}`);
  toastIfPossible(summary);
  return summary;
}

// ============================================================================
// 5d. TAKE EVERY GUEST BACK OFF  (the Admin undo for the whole channel)
// ============================================================================
//
// The sweep above answers one question — "are there STAFF addresses on these
// events?" — and it is the only question this file could ask until somebody
// needed the other one: "take the invitations off ALTOGETHER."
//
// There is no way to un-send a calendar invitation, but there is a way to stop
// it being an invitation: removing a guest from an event withdraws it from
// their calendar. So this is the item for the day the office decides the
// invitations were a mistake, or that a mis-keyed program invited the wrong
// list of people to the wrong week — a thing that otherwise has to be undone
// by hand, one event at a time, on every upcoming date of every program.
//
// WHAT IT DOES NOT DO, deliberately:
//   • it does not touch a PAST event. An event that has happened is a record
//     of who was invited to it, and rewriting the guest list of last Tuesday
//     tells nobody anything and loses that;
//   • it does not turn the channel off. Add_Guest_To_Calendar on
//     Program_Settings (section 81) is what decides whether the next sync
//     invites anybody, and a sweep that left it ticked would be undone within
//     the hour. So this SAYS so rather than deciding for somebody: the
//     confirmation names the tick and the summary names it again;
//   • it does not delete or alter the events themselves. The event is the
//     calendar's; this workbook has only ever added names to it.
//
// THE LEDGER IS CLEARED for every event it empties, which is the half that
// makes it stick within a run: an address left in CALENDAR_INVITES_V1 is one a
// later pass counts as "already invited" and never re-adds — fine while the
// tick is off, and exactly wrong once somebody turns it back on.
//
// Capped and resumable on the same pattern as the sweep above, with its own
// state key, because a centre with a hundred programs has more upcoming events
// than one execution can open.
// ============================================================================

/** Events this sweep has already emptied: { Event_ID: true }. */
const ALL_INVITE_REMOVAL_PROP_KEY = 'ALL_INVITE_REMOVAL_V1';

/** How many events one execution will open. The item is re-runnable. */
const MAX_INVITE_REMOVAL_EVENTS_PER_RUN = 60;

function getAllInviteRemovalState() {
  const raw = PropertiesService.getScriptProperties().getProperty(ALL_INVITE_REMOVAL_PROP_KEY);
  return raw ? JSON.parse(raw) : {};
}

function saveAllInviteRemovalState(state) {
  PropertiesService.getScriptProperties()
    .setProperty(ALL_INVITE_REMOVAL_PROP_KEY, JSON.stringify(state));
}

/**
 * Clears the record of what this sweep has already looked at, so the next run
 * starts from the top. Pressed when the office wants a second pass over events
 * a first pass emptied — a program re-invited in between, say.
 */
function resetRemoveAllCalendarInvitesSweep() {
  PropertiesService.getScriptProperties().deleteProperty(ALL_INVITE_REMOVAL_PROP_KEY);
  toastIfPossible('The invitation-removal sweep will start from the first upcoming event again.');
}

/**
 * MENU ENTRY (Admin ▸ Destructive). Takes EVERY guest off the calendar event
 * of every UPCOMING session, and empties the invitation ledger for each one.
 *
 * Gated, and asks first: the invitations are gone from other people's
 * calendars afterwards and nothing in this workbook puts them back — the next
 * sync re-invites only where Add_Guest_To_Calendar is still ticked, which is
 * a different decision on a different tab.
 */
function removeAllCalendarInvitesFromEvents() {
  if (!requireAuthorizedAdmin('Remove All Calendar Invites')) return;

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  // The SESSION table (SHEET_NAMES.PROGRAM_DASHBOARD is 'All_Program_Sessions'),
  // so its header list is HEADERS.All_Program_Sessions — the one carrying
  // Event_ID, Event_Date and Calendar_Source. Reading it under
  // HEADERS.Master_Program_Dashboard (the one-row-per-PROGRAM tab) left every
  // one of those three undefined, so every row was skipped and the sweep
  // reported nothing to remove however many guests were on the events.
  const regHeaders = HEADERS.All_Program_Sessions;
  const regMap = getIndexMap(regHeaders);
  const registrySheet = ss ? ss.getSheetByName(SHEET_NAMES.PROGRAM_DASHBOARD) : null;
  const rows = registrySheet ? getSectionedRows(registrySheet, regHeaders, 'Event_ID') : [];
  if (rows.length === 0) {
    toastIfPossible('There are no sessions on the dashboard, so there is nothing to take anybody off.');
    return 'No session rows, so no calendar events were opened.';
  }

  if (!confirmConsequentialAction(
    'Remove ALL calendar invitations?',
    'This takes every guest off the calendar event of every UPCOMING session — the invitation ' +
    'disappears from their calendar, and nothing here puts it back.\n\n' +
    'Past events are left exactly as they are.\n\n' +
    'It does NOT stop future invitations: untick Add_Guest_To_Calendar on Program_Settings for ' +
    'that, or the next hourly sync will invite everybody again.',
    false)) {
    return 'Cancelled — nothing was changed.';
  }

  const todayKey = formatDateKey(new Date());
  const seen = getAllInviteRemovalState();
  const ledger = getCalendarInviteLedger();
  let removed = 0;
  let eventsTouched = 0;
  let looked = 0;
  let deferred = 0;

  for (const row of rows) {
    const eventId = String(row[regMap['Event_ID']] || '').trim();
    const date = coerceDate(row[regMap['Event_Date']]);
    const calendarId = String(row[regMap['Calendar_Source']] || '').trim();
    if (!eventId || !date || !calendarId) continue;
    if (formatDateKey(date) < todayKey) continue; // upcoming only — see the banner
    if (seen[eventId]) continue;
    if (looked >= MAX_INVITE_REMOVAL_EVENTS_PER_RUN) { deferred++; continue; }

    const session = {
      eventId, date, calendarId,
      title: String(row[regMap['Clean_Title']] || '').trim(),
      location: String(row[regMap['Location']] || '').trim()
    };
    const event = findCalendarEventForSession(session);
    looked++;
    if (!event) { seen[eventId] = true; continue; }

    let guests = [];
    try {
      guests = event.getGuestList().map(guest => guest.getEmail());
    } catch (err) {
      log(`⚠️ Could not read the guest list for "${session.title}" on ${formatDateLabel(session.date)} (${err}).`);
      continue; // NOT marked seen: an unread event is one to try again.
    }

    let changedHere = false;
    const everyone = dedupePreservingOrder(guests.map(email => String(email || '').trim()).filter(Boolean));
    if (everyone.length > 0 && changeEventGuestsQuietly_(event, [], everyone)) {
      removed += everyone.length;
      changedHere = true;
    }
    if (changedHere) eventsTouched++;

    // The whole ledger entry, not a filtered one: nobody is invited to this
    // event any more, so a record saying otherwise is only a way to not
    // re-invite them if the office changes its mind.
    if (ledger[eventId]) {
      delete ledger[eventId];
      __calendarInviteLedgerDirty = true;
    }
    seen[eventId] = true;
  }

  saveCalendarInviteLedger();
  saveAllInviteRemovalState(seen);
  if (removed > 0) invalidateCalendarEventsCache();

  const summary = `Removed ${removed} guest(s) from ${eventsTouched} upcoming event(s); ` +
    `${looked} event(s) checked` +
    (deferred > 0 ? `. ${deferred} left — run it again to finish.` : '.') +
    ` Future invitations are governed by Add_Guest_To_Calendar on Program_Settings, which this ` +
    `did not change.`;
  log(`removeAllCalendarInvitesFromEvents: ${summary}`);
  toastIfPossible(summary);
  return summary;
}

// ============================================================================
// 5b-iii. GUEST LISTS ARE HIDDEN  (no member sees who else is invited)
// ============================================================================
//
// Google Calendar shows every guest the whole guest list unless the event says
// otherwise, and this section puts members' personal addresses on events — so
// every invitation used to hand each registrant the name and email of everybody
// else signed up. `inviteRegistrantsToCalendarEvents` now hides the list before
// it adds anybody (hideEventGuestList_), and `hideAllCalendarGuestLists()` is
// the one-time sweep for the events already invited before that existed.
//
// The sweep reads the CALENDARS rather than the session table, because the
// fault is a property of the event, not of anything the workbook records: an
// event a staff member added guests to by hand is just as exposed. It touches
// only events that HAVE guests, so a recurring series is not split into a
// hundred exceptions for a setting nobody would see. Upcoming only, idempotent,
// asks nothing (it only takes visibility away), and a run that reaches its
// time budget says so and can simply be pressed again.
// ============================================================================

/** How far ahead the sweep looks. Past the registration horizon on purpose. */
const HIDE_GUEST_LIST_SWEEP_DAYS = 400;

/** Stop starting new events after this long, well inside the execution ceiling. */
const HIDE_GUEST_LIST_SWEEP_BUDGET_MS = 4.5 * 60 * 1000;

/**
 * Turns "guests can see the guest list" off on one event. Never throws: a
 * refusal is logged and the caller carries on — but note that the caller then
 * still adds guests, because withholding a registrant's invitation over a
 * display setting would be the wrong trade; the log line is how it is found.
 * Returns true if it changed the event.
 */
function hideEventGuestList_(event, session) {
  try {
    if (typeof event.guestsCanSeeGuests === 'function' && !event.guestsCanSeeGuests()) return false;
    event.setGuestsCanSeeGuests(false);
    return true;
  } catch (err) {
    const what = session
      ? `"${session.title}" on ${formatDateLabel(session.date)}`
      : `"${safeEventTitle_(event)}"`;
    log(`⚠️ Could not hide the guest list on ${what} (${err}).`);
    return false;
  }
}

function safeEventTitle_(event) {
  try { return event.getTitle(); } catch (e) { return '(untitled event)'; }
}

/**
 * MENU ENTRY (Admin ▸ One-Time Jobs). Hides the guest list on every upcoming
 * event, on every calendar in CALENDAR_MAP, that has at least one guest.
 * Ungated: it only takes visibility away, and it is what somebody presses the
 * moment they learn members can see each other's addresses.
 */
function hideAllCalendarGuestLists() {
  const started = Date.now();
  const from = new Date();
  const to = new Date(from.getTime() + HIDE_GUEST_LIST_SWEEP_DAYS * 24 * 60 * 60 * 1000);
  let checked = 0;
  let withGuests = 0;
  let hidden = 0;
  let failed = 0;
  let outOfTime = false;
  const unreadable = [];

  for (const calendarId of Object.keys(CALENDAR_MAP)) {
    if (outOfTime) break;
    let events = [];
    try {
      const calendar = CalendarApp.getCalendarById(calendarId);
      if (!calendar) { unreadable.push(CALENDAR_MAP[calendarId]); continue; }
      events = calendar.getEvents(from, to);
    } catch (err) {
      log(`⚠️ Hide guest lists: could not read the ${CALENDAR_MAP[calendarId]} calendar (${err}).`);
      unreadable.push(CALENDAR_MAP[calendarId]);
      continue;
    }
    for (const event of events) {
      if (Date.now() - started > HIDE_GUEST_LIST_SWEEP_BUDGET_MS) { outOfTime = true; break; }
      checked++;
      let guestCount = 0;
      try {
        guestCount = event.getGuestList().length;
      } catch (err) {
        failed++;
        log(`⚠️ Hide guest lists: could not read the guests of "${safeEventTitle_(event)}" (${err}).`);
        continue;
      }
      if (guestCount === 0) continue;
      withGuests++;
      let alreadyHidden = false;
      try { alreadyHidden = !event.guestsCanSeeGuests(); } catch (e) { /* try the write */ }
      if (alreadyHidden) continue;
      if (hideEventGuestList_(event, null)) hidden++;
      else failed++;
    }
  }

  if (hidden > 0) invalidateCalendarEventsCache();
  const summary =
    `Guest lists hidden on ${hidden} upcoming event(s); ${withGuests} event(s) with guests ` +
    `out of ${checked} checked.` +
    (failed > 0 ? ` ${failed} could not be changed — see the log.` : '') +
    (unreadable.length > 0 ? ` Could not read: ${unreadable.join(', ')}.` : '') +
    (outOfTime ? ' Ran out of time before the end — press it again to finish (it skips what is done).' : '') +
    ' New invitations hide the guest list automatically.';
  log(`hideAllCalendarGuestLists: ${summary}`);
  toastIfPossible(summary);
  try {
    SpreadsheetApp.getUi().alert('Calendar guest lists', summary, SpreadsheetApp.getUi().ButtonSet.OK);
  } catch (e) { /* no UI on a trigger run */ }
  return summary;
}

// ============================================================================
// 5c. QUIET EVENT EDITS  (the sync's own edits never email the guests)
// ============================================================================
//
// CalendarApp has no "don't notify" switch. Every setDescription() or
// setTime() on an event that has guests makes Google send each of them an
// "Updated invitation — Changed: description" mail, and the sync rewrites
// descriptions for its own reasons: a new month's sign-up link, a tag
// stripped, a "not open yet" line swapped for the link, a time block merged.
// None of that is news to a member; it was most of the Google mail they got
// (2026-11-20 audit: a member forwarded one back to the office).
//
// So an edit to an event WITH guests goes through the Advanced Calendar
// service with sendUpdates: 'none' — the same switch the relocation tool (99zy)
// already uses. An event with no guests keeps the plain CalendarApp call: no
// one can be mailed, and it saves the lookup.
//
// Adding a guest (5b) still sends Google's invitation — that one mail is the
// point of inviting — and removing one still sends its cancellation. Only the
// sync's housekeeping is silenced.
//
// If the API copy of the event cannot be told apart (two dates in one slot
// with one title), the edit falls back to CalendarApp and is logged: a stale
// sign-up link is worse than one update mail, and the log is how it is found.
// ============================================================================

/** True when the event has at least one guest. Never throws. */
function eventHasGuests_(event) {
  try {
    return !!event && typeof event.getGuestList === 'function' && event.getGuestList().length > 0;
  } catch (err) {
    return false;
  }
}

/**
 * The Advanced Calendar API's copy of ONE CalendarApp event. getId() is the
 * SERIES id for every date of a recurring event, so the instance is found by
 * listing the event's own slot with singleEvents and matching start + title.
 * Returns null when that is not exactly one item.
 */
function findApiEventForCalendarEvent_(calendarId, event) {
  const startMs = event.getStartTime().getTime();
  const found = Calendar.Events.list(calendarId, {
    timeMin: new Date(startMs).toISOString(),
    timeMax: new Date(event.getEndTime().getTime()).toISOString(),
    singleEvents: true,
    maxResults: 50
  });
  const title = String(event.getTitle() || '');
  // An all-day event's API copy has start.date ("2026-11-24"), not a time.
  const allDay = typeof event.isAllDayEvent === 'function' && event.isAllDayEvent();
  const dayKey = allDay ? formatDateKey(event.getStartTime()) : '';
  const hits = ((found && found.items) || []).filter(item => {
    if (String(item.summary || '') !== title || !item.start) return false;
    if (allDay) return item.start.date === dayKey;
    const dt = item.start.dateTime;
    return !!dt && new Date(dt).getTime() === startMs;
  });
  return hits.length === 1 ? hits[0] : null;
}

/**
 * Adds and removes guests WITHOUT Google emailing anybody (November 2026: the
 * center sends one weekly email of its own instead, see 70). CalendarApp's
 * addGuest() IS an invitation email and removeGuest() a cancellation, with no
 * switch to stop either, so this patches the instance's attendee list through
 * the Advanced Calendar service with sendUpdates: 'none', and hides the guest
 * list from guests in the same call.
 *
 * NO FALLBACK to addGuest/removeGuest: those are exactly the email this is
 * here to stop. Returns false and changes nothing when the instance cannot be
 * found or the patch fails, so the caller leaves its ledger alone and the next
 * sync tries again.
 *
 * A guest added this way gets no invitation. A Gmail or Google account sees
 * the event on their calendar anyway; any other address sees nothing until it
 * is opened from a Google calendar, which is why the weekly email exists.
 */
function changeEventGuestsQuietly_(event, add, remove) {
  // NOBODY IS EVER ADDED (December 2026): the program calendars are public, so
  // a guest is a member's address on a public page. A caller still passing
  // addresses to add has them ignored, and the log says so; removals still run.
  if ((add || []).length > 0) {
    log(`⚠️ Refused to add ${add.length} guest(s) to "${safeEventTitle_(event)}" — ` +
      `no calendar event may carry guests.`);
    add = [];
  }
  if ((remove || []).length === 0) return true;
  try {
    const calendarId = event.getOriginalCalendarId();
    const api = calendarId ? findApiEventForCalendarEvent_(calendarId, event) : null;
    if (!api || !api.id) {
      log(`⚠️ Could not find the calendar's own copy of "${safeEventTitle_(event)}" — its guest list was left as it was.`);
      return false;
    }
    const lower = email => String(email || '').trim().toLowerCase();
    const dropping = {};
    (remove || []).forEach(email => { dropping[lower(email)] = true; });
    const attendees = (api.attendees || []).filter(guest => !dropping[lower(guest.email)]);
    const present = {};
    attendees.forEach(guest => { present[lower(guest.email)] = true; });
    (add || []).forEach(email => {
      if (present[lower(email)]) return;
      attendees.push({ email: String(email).trim() });
      present[lower(email)] = true;
    });
    Calendar.Events.patch({ attendees, guestsCanSeeOtherGuests: false }, calendarId, api.id,
      { sendUpdates: 'none' });
    return true;
  } catch (err) {
    log(`⚠️ Could not change the guest list of "${safeEventTitle_(event)}" quietly (${err}) — it was left as it was.`);
    return false;
  }
}

/**
 * Deletes an event without mailing its guests a cancellation. An event with
 * no guests is deleted the ordinary way; one whose API copy cannot be found
 * falls back to the ordinary delete, which does mail them, and says so.
 */
function deleteEventQuietly(event) {
  if (eventHasGuests_(event)) {
    try {
      const calendarId = event.getOriginalCalendarId();
      const api = calendarId ? findApiEventForCalendarEvent_(calendarId, event) : null;
      if (api && api.id) {
        Calendar.Events.remove(calendarId, api.id, { sendUpdates: 'none' });
        return;
      }
      log(`⚠️ Could not find the calendar's own copy of "${safeEventTitle_(event)}" to delete it quietly — deleted it the ordinary way, so its guests were sent Google's cancellation.`);
    } catch (err) {
      log(`⚠️ A quiet delete of "${safeEventTitle_(event)}" failed (${err}) — deleted it the ordinary way, so its guests were sent Google's cancellation.`);
    }
  }
  event.deleteEvent();
}

/** Patches an event with guests without mailing them. Returns false if it could not. */
function patchEventQuietly_(event, patch, what) {
  try {
    const calendarId = event.getOriginalCalendarId();
    const api = calendarId ? findApiEventForCalendarEvent_(calendarId, event) : null;
    if (api && api.id) {
      Calendar.Events.patch(patch, calendarId, api.id, { sendUpdates: 'none' });
      return true;
    }
    log(`⚠️ Could not find the calendar's own copy of "${safeEventTitle_(event)}" to change its ${what} quietly — changed it the ordinary way, so its guests were sent Google's update.`);
  } catch (err) {
    log(`⚠️ A quiet ${what} change on "${safeEventTitle_(event)}" failed (${err}) — changed it the ordinary way, so its guests were sent Google's update.`);
  }
  return false;
}

/**
 * The one way the sync writes an event description. Guests are never mailed
 * about it (see the banner above).
 */
function setEventDescriptionQuietly(event, description) {
  const text = String(description === null || description === undefined ? '' : description);
  if (eventHasGuests_(event) && patchEventQuietly_(event, { description: text }, 'description')) return;
  event.setDescription(text);
}

/**
 * The one way the sync changes an event TITLE (the series week label, 99zzj).
 * Guests are never mailed about it.
 */
function setEventTitleQuietly(event, title) {
  const text = String(title === null || title === undefined ? '' : title);
  if (eventHasGuests_(event) && patchEventQuietly_(event, { summary: text }, 'title')) return;
  event.setTitle(text);
}

/** The one way the sync moves an event's time. Guests are never mailed about it. */
function setEventTimeQuietly(event, start, end) {
  if (eventHasGuests_(event) && patchEventQuietly_(event, {
    start: { dateTime: new Date(start).toISOString() },
    end: { dateTime: new Date(end).toISOString() }
  }, 'time')) return;
  event.setTime(start, end);
}
