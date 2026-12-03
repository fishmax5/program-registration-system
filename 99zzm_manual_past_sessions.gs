// =============================================================================
// 99zzm — A PAST SESSION THAT WAS NEVER ON ANY CALENDAR
// =============================================================================
//
// Every session row on All_Program_Sessions is made by the calendar sync
// (`26`), so a class that ran without ever being put on a Google Calendar —
// a make-up session, a one-off the leader arranged by phone, a week somebody
// forgot to add — has no row, and with no row neither Quick Mark nor Update
// Registrations in Bulk (`99q`) can register anybody on it or mark them
// attended. The people came; the workbook cannot say so; Metrics (`83`) and
// the fiscal-year attendance block count them as never having been here.
//
// So this writes that missing row, by hand, from four facts: a title, a
// building, a date and a time. It is reached from the Bulk dialog's program
// step ("Add a past session that is not on any calendar"), and the session it
// makes is then picked in the same dialog so the list goes through Bulk's
// own review — roll matching, the already-registered check, and every write
// through Quick Mark's Register with the ledger entry (`99k`) that comes with
// it. Nothing about registering is new here; only the row is.
//
// THE ROW IS SHAPED SO NOTHING CLEANS IT UP:
//   • `Calendar_Source` is BLANK — the same load-bearing blank the lunch-only
//     rows carry (`13`). `43`'s triage skips a row it cannot attribute to a
//     calendar it just read, and `84`'s orphan check skips a row with no
//     source at all, so neither can ever take this row off the table.
//   • `Event_ID` is `MANUAL:<yyyy-MM-dd>|<building>|<title>` — stable, so a
//     second press for the same session finds the first row rather than
//     writing a twin (`99l` would otherwise have to merge it), and prefixed
//     so it can never collide with a calendar `calendarId|title|date` id or
//     with `STANDING:` (`99zv`) or a lunch-only id.
//   • No form is made and `Form_ID` is blank. The link cell carries
//     NO_REGISTRATION_LINK_LABEL, which `32`'s repair deliberately skips — a
//     blank link cell would read as "a form whose link has not been written
//     yet" and invite a repair to go looking for one.
//
// PAST ONLY, and within Bulk's look-back (BULK_REGISTRANT_LOOKBACK_DAYS):
// a future class belongs on the calendar, where it gets a form and the public
// pages; a date older than the look-back could be made but not then chosen in
// the dialog that exists to fill it. Today is refused too — a class running
// today is a calendar event somebody can still add.
//
// IT COUNTS LIKE ANY OTHER SESSION because Metrics counts REGISTRANT rows —
// Active, dated before today, `Attended` for the attendance half, by the
// `Event` title — and the rows written onto this session are ordinary
// registrant rows. Choosing an existing program title is what puts them in
// that program's line; a new title is a program of its own.
//
// Not gated (`ADMIN_GATED_ACTIONS`): it only adds, and a mistaken session is
// removed the way any other is (`48`).
//
// Behavior only. Its constant stands alone, and everything it reaches for it
// reads at CALL time or through a hoisted function declaration.
// =============================================================================

const MANUAL_SESSION_EVENT_ID_PREFIX = 'MANUAL:';

/** The Event_ID of a hand-made past session. Stable for the same four facts. */
function manualSessionEventId(dateKey, location, title) {
  return `${MANUAL_SESSION_EVENT_ID_PREFIX}${dateKey}|${String(location || '').trim()}|${String(title || '').trim()}`;
}

function isManualSessionEventId(eventId) {
  return String(eventId || '').indexOf(MANUAL_SESSION_EVENT_ID_PREFIX) === 0;
}

/** Every building a calendar is configured for, de-duplicated, sorted. */
function manualSessionBuildings_() {
  const seen = {};
  Object.keys(CALENDAR_MAP || {}).forEach(id => {
    const name = String(CALENDAR_MAP[id] || '').trim();
    if (name) seen[name] = true;
  });
  return Object.keys(seen).sort();
}

/** "14:30" (a time input) or "2:30 PM" → minutes past midnight, or null. */
function parseManualSessionTime_(value) {
  const text = String(value || '').trim().toUpperCase();
  if (!text) return null;
  const m = text.match(/^(\d{1,2})(?::(\d{2}))?\s*(AM|PM)?$/);
  if (!m) return null;
  let h = Number(m[1]);
  const min = m[2] ? Number(m[2]) : 0;
  if (min > 59) return null;
  if (m[3]) {
    if (h < 1 || h > 12) return null;
    if (m[3] === 'PM' && h !== 12) h += 12;
    if (m[3] === 'AM' && h === 12) h = 0;
  } else if (h > 23) {
    return null;
  }
  return h * 60 + min;
}

/**
 * Pure. The one list of refusals, shared by the dialog's answer and the
 * write. Returns { ok, error } or { ok, title, location, dateKey, startMin,
 * endMin } with everything trimmed.
 */
function validateManualPastSession_(args, todayKey, buildings, lookbackDays) {
  args = args || {};
  const title = String(args.title || '').replace(/\s+/g, ' ').trim();
  const location = String(args.location || '').trim();
  const dateKey = String(args.dateKey || '').trim();
  if (!title) return { ok: false, error: 'Type a program title, or choose one.' };
  if (title.length > 120) return { ok: false, error: 'That title is too long.' };
  if ((buildings || []).indexOf(location) === -1) return { ok: false, error: 'Choose a building.' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey) || !parseDateKey(dateKey)) {
    return { ok: false, error: 'Choose a date.' };
  }
  if (dateKey >= todayKey) {
    return { ok: false, error: 'Only a date before today can be added here — a class today or later belongs on the calendar, where it gets a form.' };
  }
  const since = parseDateKey(todayKey);
  since.setDate(since.getDate() - (lookbackDays || 0));
  if (dateKey < formatDateKey(since)) {
    return { ok: false, error: `That date is more than ${lookbackDays} days ago, which is further back than the list can reach.` };
  }
  const startMin = parseManualSessionTime_(args.start);
  if (startMin === null) return { ok: false, error: 'Give the time it started.' };
  let endMin = null;
  if (String(args.end || '').trim()) {
    endMin = parseManualSessionTime_(args.end);
    if (endMin === null || endMin <= startMin) return { ok: false, error: 'The end time must be after the start time.' };
  }
  return { ok: true, title, location, dateKey, startMin, endMin };
}

/** Pure. One session-table row, in `headers` order, for a validated session. */
function buildManualSessionRow_(headers, map, s) {
  const row = new Array(headers.length).fill('');
  const at = min => {
    const d = parseDateKey(s.dateKey);
    d.setHours(Math.floor(min / 60), min % 60, 0, 0);
    return d;
  };
  const start = at(s.startMin);
  const end = s.endMin === null ? '' : at(s.endMin);
  const set = (col, value) => { if (map[col] !== undefined) row[map[col]] = value; };
  set('Event_Date', start);
  set('Event_End', end);
  set('Location', s.location);
  set('Clean_Title', s.title);
  set('Event_Time', formatTimeRange(start, end));
  // Real checkbox columns get a boolean, never a blank — see `26`.
  set('Club', false);
  set('No_Registration', false);
  set('Personalized_Assistance', false);
  set('Waitlist_Only', false);
  set('Active_Count', 0);
  set('Status', '🟢 Unlimited');
  set('Form_Response_Link', NO_REGISTRATION_LINK_LABEL);
  set('Form_ID', '');
  set('Event_ID', manualSessionEventId(s.dateKey, s.location, s.title));
  // BLANK ON PURPOSE — what keeps `43`'s triage and `84`'s orphan check off it.
  set('Calendar_Source', '');
  set('Calendar_Synced?', false);
  return row;
}

/** What the dialog needs to draw the form: titles and buildings. */
function manualPastSessionChoices() {
  let titles = [];
  try { titles = listKnownProgramTitles() || []; } catch (err) {
    log(`ℹ️ Could not list program titles for a past session (${err}).`);
  }
  return { titles, buildings: manualSessionBuildings_(), todayKey: formatDateKey(new Date()) };
}

/**
 * Writes the row (or finds the one already there) and hands back the Bulk
 * program it now belongs to, so the dialog can pick it. Idempotent: the same
 * four facts are the same Event_ID, and a calendar session of the same title
 * at the same building on the same day is used instead of a second row.
 */
function createManualPastSession(args) {
  const todayKey = formatDateKey(new Date());
  const v = validateManualPastSession_(args, todayKey, manualSessionBuildings_(), BULK_REGISTRANT_LOOKBACK_DAYS);
  if (!v.ok) return v;

  const headers = HEADERS.All_Program_Sessions;
  const map = getIndexMap(headers);
  const outcome = withScriptLock(DESK_LOCK_WAIT_MS * 5, () => {
    const sheet = getOrCreateSheet(SpreadsheetApp.getActiveSpreadsheet(), SHEET_NAMES.PROGRAM_DASHBOARD);
    const rows = getSectionedRowValues(sheet, headers, 'Event_ID');
    const eventId = manualSessionEventId(v.dateKey, v.location, v.title);
    const titleKey = programTitleMatchKey(v.title);
    const sameDay = rows.filter(r => {
      const d = coerceDate(r[map['Event_Date']]);
      return d && formatDateKey(d) === v.dateKey &&
        String(r[map['Location']] || '').trim() === v.location &&
        programTitleMatchKey(r[map['Clean_Title']]) === titleKey;
    });
    if (sameDay.length) {
      // Already there — the one we made earlier, or the calendar's own.
      return { title: String(sameDay[0][map['Clean_Title']] || v.title).trim(), existing: true };
    }
    const row = buildManualSessionRow_(headers, map, v);
    const projected = projectSessionRowsOntoTab_(sheet, headers, [row]);
    sheet.getRange(sheet.getLastRow() + 1, 1, 1, projected[0].length).setValues(projected);
    invalidateSectionedRowsCache(sheet);
    log(`➕ Past session added by hand: ${eventId}`);
    // Put it in date order with the rest; the row is already safe either way.
    try { renderProgramDashboard(true, { skipTriage: true }); } catch (err) {
      log(`ℹ️ Session table not redrawn after adding a past session (${err}) — the next sync will.`);
    }
    return { title: v.title, existing: false };
  });
  if (!outcome) return { ok: false, error: 'The workbook is busy right now — try again in a minute.' };

  const program = bulkProgramForSession_(v.location, outcome.title);
  if (!program) return { ok: false, error: 'The session was saved but could not be read back — reopen this dialog.' };
  return { ok: true, existing: outcome.existing, program, dateKey: v.dateKey };
}

/** The Bulk program entry for one building × title, past-only or not. */
function bulkProgramForSession_(location, title) {
  const key = programTitleMatchKey(title);
  const choices = collectKnownProgramChoices(location, [], { sessionsOnly: true })
    .filter(c => programTitleMatchKey(c.title) === key);
  return groupBulkRegistrantPrograms_(choices, null, { keepPastOnly: true })[0] || null;
}
