// ============================================================================
// 99zzs. A SESSION ROW'S TITLE, PUT BACK FROM ITS OWN Event_ID
// ============================================================================
//
// THE PROBLEM. On 2026-12-14 the door app refused to sign Sandi Lange in to
// Bingocise ("Couldn't find any session of "Bingocise" at Ashbridge"), on a day
// Bingocise was plainly on the calendar, on the sign-in screen and on
// All_Registrants. On All_Program_Sessions the Dec 14 Bingocise row read
// "Line Dancing w/ IBX", and the Line Dancing row under it read nothing at all:
// the two Clean_Title cells had moved up one row. Every other cell on both rows
// was right — the Event_IDs, the forms, the Type_Tag, the counts.
//
// Nothing that draws the tab wrote that: the title column is written from the
// same rows, in the same order, as the rest of each row (43, 99zzg). But the
// tab is also a place people type and paste, and a render READS the tab back as
// its input, so a title knocked out of place by hand is kept, faithfully, by
// every render after it. The calendar sync does not put it back either: it
// looks a session up by Event_ID, finds the row there, and calls it up to date.
//
// And Clean_Title is the column the desk and the door look a program up by
// (findNearestSessionForProgram, 38). A registered person is matched by their
// row and never noticed; a WALK-IN goes looking for the session by its title,
// and there was no session of that title on that day.
//
// WHY THE TITLE CAN BE PUT BACK WITHOUT GUESSING. An Event_ID is
// computeEventId(Calendar_Source, Clean_Title, dateKey) and nothing else (see
// 26 and readSessionRowIdentity, 32), so the row carries a fingerprint of its
// own true title. A title that does not hash to the row's id is wrong; a title
// that does, from among the titles already on that calendar's rows, is the
// right one. On the live workbook every other row (694 of 696) passed that
// check, so it is quiet on a healthy tab.
//
// THE RULES.
//
//   1. Only a row that fails its own check is touched, and only with a title
//      that passes it. Exactly one candidate must pass, or the row is left as
//      it is and named in the log — the same refusal to guess as 32.
//   2. Lunch-only rows are skipped: their ids are not calendar digests.
//   3. Done in memory, before the session table is drawn, so the next render
//      writes the right title and nothing else on the tab changes.
//   4. Said out loud: one ⚠️ line per restored row, so the office can see the
//      tab had been edited and by how much.

/** Whether `title` is the program this session row's Event_ID was made from. */
function sessionRowIsProgram_(row, map, title) {
  const eventId = String(row[map['Event_ID']] || '').trim();
  const source = String(row[map['Calendar_Source']] || '').trim();
  const name = String(title || '').trim();
  if (!eventId || !source || !name || isLunchOnlyEventId(eventId)) return false;
  const date = coerceDate(row[map['Event_Date']]);
  if (!date) return false;
  return computeEventId(source, name, formatDateKey(date)) === eventId;
}

/**
 * Puts back every Clean_Title that does not match its row's Event_ID, where
 * exactly one title already on that calendar does. Mutates `rows`.
 *
 * Returns { restored: [{dateKey, location, from, to}], unresolved: [same, to ''] }.
 */
function restoreSessionTitlesFromEventIds_(rows, map) {
  const titlesBySource = {};
  rows.forEach(row => {
    const source = String(row[map['Calendar_Source']] || '').trim();
    const title = String(row[map['Clean_Title']] || '').trim();
    if (!source || !title) return;
    (titlesBySource[source] = titlesBySource[source] || new Set()).add(title);
  });

  const restored = [];
  const unresolved = [];
  rows.forEach(row => {
    const eventId = String(row[map['Event_ID']] || '').trim();
    const source = String(row[map['Calendar_Source']] || '').trim();
    if (!eventId || !source || isLunchOnlyEventId(eventId)) return;
    const date = coerceDate(row[map['Event_Date']]);
    if (!date) return;
    const title = String(row[map['Clean_Title']] || '').trim();
    if (sessionRowIsProgram_(row, map, title)) return;

    const dateKey = formatDateKey(date);
    const hits = Array.from(titlesBySource[source] || [])
      .filter(candidate => candidate !== title && computeEventId(source, candidate, dateKey) === eventId);
    const entry = { dateKey, location: String(row[map['Location']] || '').trim(), from: title, to: '' };
    if (hits.length !== 1) { unresolved.push(entry); return; }
    row[map['Clean_Title']] = hits[0];
    entry.to = hits[0];
    restored.push(entry);
  });
  return { restored, unresolved };
}

/** The log lines for one pass: a ⚠️ line per row, nothing when the tab is healthy. */
function describeRestoredSessionTitles_(result) {
  const quote = text => (text ? `"${text}"` : 'a blank title');
  const lines = result.restored.map(r =>
    `⚠️ Session table: the ${r.dateKey} ${r.location} row said ${quote(r.from)} but is ` +
    `"${r.to}" (its Event_ID says so) — title put back. Someone may have moved or typed over the ` +
    `Clean_Title cell; check the rows next to it.`);
  result.unresolved.forEach(r => lines.push(
    `⚠️ Session table: the ${r.dateKey} ${r.location} row's title ${quote(r.from)} does not match ` +
    `its Event_ID, and no program on that calendar does — left as it is. Walk-ins to it may be refused.`));
  return lines;
}
