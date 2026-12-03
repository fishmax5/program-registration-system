// =============================================================================
// 99zzo — [Join: Title] : tie an event to an existing program or series
// =============================================================================
//
// WHY. A program's identity is its calendar plus its clean title
// (computeEventId, the group key). An extra date typed under a slightly
// different name ("Chair Yoga – make-up class"), or a date that runs on
// ANOTHER calendar (the Zoom calendar for a Narberth series), was therefore a
// separate program: its own form, its own roster, its own week numbers.
//
// THE TAG. Put it in the event TITLE or its DESCRIPTION:
//   [Join: Chair Yoga]              -> the program "Chair Yoga" on THIS calendar
//   [Join: Chair Yoga @ Narberth]   -> the program "Chair Yoga" on Narberth's
//                                      calendar, from any calendar (e.g. Zoom)
// The title is matched the loose way titles always are (eventTitleMatchKey:
// case, spacing, punctuation, w/ = with), and the spelling already on the
// session table wins, so the event lands on the program's existing Event_IDs.
// A title bracket beats a description bracket.
//
// WHAT IT CHANGES. Only the event's clean title, and — with "@ Building" — the
// SCOPE of its group: the event is grouped with the target building's program
// and goes on that program's form. Its own Event_ID and Calendar_Source stay
// on its own calendar (sessions carry their calendarId, as [Shared] ones do),
// so the row still says it is the Zoom date and triage still finds it.
// For a [Grouped] series the joined date also takes the series' grouping
// (inheritJoinedGrouping_), so it goes on the series' form and is counted in
// its run rather than getting a month form of its own.
//
// What it does NOT do: anything when the event is already the program
// (harmless), or guess when "@ Building" names no calendar (logged, ignored).
// An event that carried another title before the tag was added keeps its old
// rows until the next sync triages them; 📥 Put Triaged People on Their New
// Program (99zzd) moves their people across.
// =============================================================================

const JOIN_TAG = 'Join';
/** A whole bracket's contents: "Join: Title" or "Join: Title @ Building". */
const JOIN_BRACKET_REGEX = /^\s*Join\s*:\s*(.+?)\s*$/i;
/** For RECOGNIZED_TAG_PATTERNS: consumes the rest of the bracket. */
const JOIN_WORDS_REGEX = /\bJoin\s*:.*/i;

/**
 * Reads the first [Join: …] bracket out of a title or description.
 * Returns null, or { title, location, calendarId } — calendarId null when no
 * building was named (or it names no calendar, which is logged).
 */
function parseJoinBracket(text) {
  const raw = String(text || '');
  const scan = new RegExp(BRACKET_GROUP_REGEX.source, 'g');
  let match;
  while ((match = scan.exec(raw)) !== null) {
    const content = normalizeBracketContent(match[1] || '');
    const join = JOIN_BRACKET_REGEX.exec(content);
    if (!join) continue;
    let title = join[1];
    let location = '';
    let calendarId = null;
    const at = title.lastIndexOf('@');
    if (at > 0) {
      location = title.substring(at + 1).trim();
      title = title.substring(0, at).trim();
      calendarId = calendarIdForLocationName_(location);
      if (!calendarId) {
        log(`⚠️ [${JOIN_TAG}: … @ ${location}] — no calendar is called "${location}" ` +
          `(known: ${Object.keys(CALENDAR_MAP).map(id => CALENDAR_MAP[id]).join(', ')}). Joining on this calendar instead.`);
      }
    }
    if (!title) continue;
    return { title, location, calendarId };
  }
  return null;
}

function calendarIdForLocationName_(name) {
  const wanted = String(name || '').trim().toLowerCase();
  if (!wanted) return null;
  const ids = Object.keys(CALENDAR_MAP);
  for (let i = 0; i < ids.length; i++) {
    if (String(CALENDAR_MAP[ids[i]]).toLowerCase() === wanted) return ids[i];
  }
  return null;
}

/** parseEventTitle() for a CalendarApp event, so a [Join] in the description counts. */
function parseCalendarEventTitle(ev) {
  if (!ev) return null;
  let description = '';
  try { description = typeof ev.getDescription === 'function' ? (ev.getDescription() || '') : ''; }
  catch (err) { description = ''; }
  return parseEventTitle(ev.getTitle(), description);
}

/**
 * A joined date takes its target program's GROUPING: a [Grouped] series is
 * one form, and a joined date whose own description says nothing would
 * otherwise get a month form beside it. Read from the program's other dates in
 * this batch, else from the session table's Type_Tag. An explicit [Regular] on
 * the joined event itself is still obeyed (its explicitGrouping).
 */
function inheritJoinedGrouping_(parsedSessions) {
  const joined = parsedSessions.filter(s => s.parsed && s.parsed.joinTitle);
  if (joined.length === 0) return;
  const scopeOf = s => (s.parsed.joinCalendarId || s.calendarId);
  const grouped = new Set();
  parsedSessions.forEach(s => {
    if (s.parsed && !s.parsed.joinTitle && s.parsed.isFixed) grouped.add(`${s.calendarId}::${s.parsed.cleanTitle}`);
  });
  let tableGrouped = null;
  joined.forEach(s => {
    if (s.parsed.isFixed || s.parsed.joinExplicitRegular) return;
    const key = `${scopeOf(s)}::${s.parsed.cleanTitle}`;
    if (!grouped.has(key)) {
      if (!tableGrouped) tableGrouped = readGroupedProgramsFromTable_();
      if (!tableGrouped.has(key)) return;
    }
    s.parsed.isFixed = true;
  });
}

function readGroupedProgramsFromTable_() {
  const out = new Set();
  try {
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_NAMES.PROGRAM_DASHBOARD);
    if (!sheet) return out;
    const headers = HEADERS.All_Program_Sessions;
    const map = getIndexMap(headers);
    getSectionedRows(sheet, headers, 'Event_ID').forEach(row => {
      if (!isGroupedTypeTag(row[map['Type_Tag']])) return;
      out.add(`${String(row[map['Calendar_Source']] || '')}::${String(row[map['Clean_Title']] || '').trim()}`);
    });
  } catch (err) {
    log(`Could not read Type_Tag for joined events (${err}) — they keep their own grouping.`);
  }
  return out;
}
