// ============================================================================
// 4e. RENAMED PROGRAMS  (why a title change no longer costs you the roster)
// ============================================================================
//
// Event_ID is md5(calendarId | cleanTitle | dateKey). The title is IN the key,
// so renaming a program on the calendar re-keys every one of its sessions —
// and to the rest of this system that is indistinguishable from "twelve
// sessions were deleted and twelve unrelated ones appeared". What follows is
// four separate losses, only the first of which is loud:
//
//   1. triageDeletedSessions() sweeps the old rows and their registrants into
//      Deleted_Event_Triage. Visible, recoverable by hand.
//   2. The group key (`scope::title::span`) is orphaned, so the program's FORM
//      is only saved by recovering its ID from the registration link in the
//      calendar descriptions — which does not exist at all if Config's
//      Link_Display is set to Hide.
//   3. computeClubKey() is built from the title, so a renamed CLUB's standing
//      roster stops matching any session and silently stops booking anybody.
//   4. Program_Settings is keyed by Event + Location, so the staff's own
//      notes (Room_Or_Setup, Typical_Attendance, and every notification tick)
//      are orphaned and a blank row appears under the new name. Also silent.
//      That used to be TWO stores and two near-identical repairs; it is one
//      tab and one repair now — see renameProgramSettingRows().
//
// WHY NOT JUST RE-KEY EVENT_ID OFF SOMETHING STABLER. The obvious fix is to
// key off the calendar's own event UID instead of the title. It was rejected:
// the current hash is deliberately IDENTICAL across an event being deleted and
// re-created at the same title and date (see computeEventId()), staff here
// delete-and-recreate events regularly, and a UID would turn every one of
// those into exactly the triage sweep this section exists to prevent. It would
// also fix only (1) — the other three key off the title directly.
//
// SO THE RENAME IS DETECTED AND THE ROWS ARE MOVED. A rename is only
// distinguishable from "one program ended, another began" by evidence, and
// this insists on all four pieces before it touches anything:
//
//   a. The group is unknown — nothing on the sheet or in the form registry
//      already maps its key to a form.
//   b. It nonetheless resolves to an EXISTING form, either from the
//      registration link still sitting in its calendar descriptions, or from a
//      form-registry entry with the same scope and span under another title
//      (which is what covers Link_Display = Hide).
//   c. Every row of that form carries exactly ONE other title. Two titles
//      means several programs share the form — "Move Sessions to Another
//      Form…" does that — and which one was renamed is not answerable.
//   d. That other title is no longer live on any calendar we could read. If
//      it is, both names exist and this is a split, not a rename.
//
// Anything short of all four is left alone and behaves exactly as before. Two
// groups resolving to the SAME form disqualify each other, since at most one
// of them can be its rename.
//
// IT DOES NOT ASK FIRST, deliberately. This runs inside syncs that fire on a
// trigger with nobody watching, and a prompt that defaults to "no" when
// unattended would simply never fire — by the time a human ran a sync by hand,
// triage would already have happened. It is also strictly the LESS destructive
// branch: without it these rows are triaged; with it they are retitled. Every
// rename is logged and goes in the admin digest.
//
// PAST SESSIONS ARE RENAMED TOO. A form spans months, and renaming only the
// rows inside the sync window would leave the older dashboard rows pointing at
// Event_IDs their own registrant rows no longer carry — a broken join is worse
// than a history that reads under the program's current name.
// ============================================================================

/**
 * Finds programs that have been renamed on the calendar rather than replaced.
 *
 * Returns [{ formId, oldTitle, newTitle, idMap, rowCount }], where idMap is
 * { oldEventId: newEventId } across every session table row of that program.
 * Returns [] — the overwhelmingly common case — without writing anything.
 */
function detectRenamedPrograms(registrySheet, groups, existingState, eventsByCalendar, readStart) {
  // Where this run's calendar read began (the first of the month, `20`). Rows
  // dated before it are ones the calendar was not asked about. Optional so a
  // caller that passes four arguments gets the window the sync itself uses.
  if (!readStart || isNaN(new Date(readStart).getTime())) readStart = computeSyncDateRange().start;
  // CHEAPEST QUESTION FIRST. This runs on every sync, and the answer on almost
  // all of them is "nothing was renamed" — so the groups that could possibly
  // BE a rename are counted before a single sheet row is read. A sync where
  // every group is already known costs one filter over an in-memory array.
  const unknown = groups.filter(group =>
    !group.noRegistration && !existingState.groupFormMap[group.groupKey]);
  // A program with NO FORM ([No Registration]) has no thread to hold on to,
  // so it is asked a different question — see detectFormlessRenames_().
  const formless = formlessRenameBuckets_(groups, existingState);
  if (unknown.length === 0 && formless.length === 0) return [];

  const headers = HEADERS.All_Program_Sessions;
  const map = getIndexMap(headers);
  const rows = getSectionedRows(registrySheet, headers, 'Event_ID');
  if (rows.length === 0) return []; // a first import — nothing to rename FROM

  const liveTitles = collectLiveTitlesByCalendar(eventsByCalendar);
  if (Object.keys(liveTitles).length === 0) return []; // nothing readable — assume nothing

  // Form_ID -> { titles, rows }. The form is the thread a renamed program is
  // still holding on to: it survives the title change untouched.
  const byForm = {};
  rows.forEach(row => {
    const formId = String(row[map['Form_ID']] || '').trim();
    const title = String(row[map['Clean_Title']] || '').trim();
    if (!formId || !title) return;
    if (!byForm[formId]) byForm[formId] = { titles: new Set(), rows: [] };
    byForm[formId].titles.add(title);
    byForm[formId].rows.push(row);
  });

  const candidates = [];
  const seenForms = {};
  unknown.forEach(group => {
    // (b) Does it resolve to a form that already exists? (Conditions (a) —
    // unknown group, and a program with a form at all — are what `unknown`
    // already selected for.)
    const formId = resolveFormIdForUnknownGroup(group, existingState);
    if (!formId || !byForm[formId]) return;

    // (c) Exactly one other title on that form.
    let info = byForm[formId];
    // A BUNDLE FORM (99zzw) carries several programs' titles at once. The one
    // that is no longer on the calendar is the one that was renamed — if there
    // is exactly one — and only its rows move.
    if (info.titles.size !== 1 && isFormBundleForm_(formId)) {
      const gone = bundleFormRenameTitle_(info.titles,
        title => isTitleStillLive(liveTitles, info.rows.filter(r =>
          String(r[map['Clean_Title']] || '').trim() === title), map, title));
      if (!gone) return;
      info = { titles: new Set([gone]),
        rows: info.rows.filter(r => String(r[map['Clean_Title']] || '').trim() === gone) };
    }
    // A FORM WITH HISTORY UNDER ANOTHER NAME (Dec 2026). An appointment form
    // is one form for good (`94`), so it collects whatever its rows were ever
    // called: Gerry's Tuesday Tech Help form still carries September and
    // October rows titled plain "Computer Tech Support" from before the
    // leader's name went into the title. Those rows are history — every one
    // of them is dated before this run's calendar read began, so the calendar
    // can say nothing about them either way — and counting them made (c) see
    // two programs where there is one, which turned a plain rename into a
    // triage sweep of every booking. Set aside a title only when ALL its rows
    // are before the read AND it is not on the calendar now; whatever is left
    // must still be exactly one title, and only its rows move.
    if (info.titles.size !== 1 && !isFormBundleForm_(formId)) {
      info = setAsideHistoryTitles_(info, map, readStart,
        title => isTitleStillLive(liveTitles, info.rows.filter(r =>
          String(r[map['Clean_Title']] || '').trim() === title), map, title));
    }
    if (info.titles.size !== 1) return;
    const oldTitle = Array.from(info.titles)[0];
    if (normalizeNameKey(oldTitle) === normalizeNameKey(group.cleanTitle)) return;

    // (d) The old name must be gone from every calendar we could read.
    if (isTitleStillLive(liveTitles, info.rows, map, oldTitle)) {
      log(`"${group.cleanTitle}" resolves to the form of "${oldTitle}", but "${oldTitle}" is still on the ` +
        `calendar — treating them as two programs, not a rename.`);
      return;
    }

    seenForms[formId] = (seenForms[formId] || 0) + 1;
    candidates.push({ formId, oldTitle, newTitle: group.cleanTitle, groupKey: group.groupKey, rows: info.rows });
  });

  // Two new groups pointing at one form: at most one can be its rename, and
  // nothing here can say which. Both stand down.
  const renames = [];
  candidates.forEach(candidate => {
    if (seenForms[candidate.formId] > 1) {
      log(`⚠️ More than one new program resolves to form ${candidate.formId} — not treating any of them as a rename.`);
      return;
    }
    const idMap = buildRenameIdMap(candidate, map);
    if (!idMap) return;
    renames.push({
      formId: candidate.formId,
      oldTitle: candidate.oldTitle,
      newTitle: candidate.newTitle,
      // Carried so collectCalendarWork() can force this group through the
      // import even though the remap has left it with no new dates — that
      // pass is what renames the FORM. See collectCalendarWork().
      groupKey: candidate.groupKey,
      // The BUILDINGS this program runs in, which the ninth store needs and
      // no other one does: a registrant sheet is keyed on title AND location
      // (that pair is the privacy boundary — see the section header in `46`),
      // so a [Shared] program renamed once has two keys to move.
      locations: collectRenameLocations_(candidate.rows, map),
      idMap,
      rowCount: Object.keys(idMap).length
    });
  });
  return renames.concat(detectFormlessRenames_(rows, map, formless, liveTitles, readStart, existingState, renames));
}

// ============================================================================
// 4e-ii. A RENAMED PROGRAM WITH NO FORM  (Dec 2026)
// ============================================================================
//
// Everything above finds a rename through the program's FORM: the form
// survives a title change, so it is the thread from the old name to the new.
// A [No Registration] program has no form — Friday T'ai Chi is invitation
// only, its regulars booked by its standing list (`41`) — so it was never
// considered at all, and renaming one on the calendar was a triage sweep of
// every booking it had, with the standing list left under the old club key.
// Rosie asked for "Friday T'ai Chi (Winter)" to lose its season (Dec 25), and
// that was eighty bookings.
//
// WITHOUT A FORM, THE EVIDENCE IS THE DATES. A rename leaves every session
// where it was: the same calendar, the same days, the same start times, only
// the words changed. So a formless title is read as renamed to a new one when
// ALL of these hold, and otherwise nothing happens and it behaves as before:
//
//   a. The new title has no form either, and none of its dates on that
//      calendar from the start of this read are on the session table yet.
//   b. The old title's rows on that calendar have no form, and every one of
//      them from the start of this read sits on a date — at the same start
//      time — that the new title now holds. Past rows come along, as above.
//      A row ticked No_Registration counts as having no form even when its
//      Form_ID cell still names one: that is the form it had BEFORE the tag
//      took it down, closed and read by nobody. Friday T'ai Chi's winter rows
//      kept theirs (Dec 16, "form down"), and the first rename on Dec 25
//      triaged Jan 8's ten regulars because of it.
//   c. At least TWO such dates. One date is a one-off replaced by another
//      one-off (a book club moving to its next book), not a renamed series.
//   d. The old title is gone from every calendar we could read.
//   e. The old title is claimed by exactly one new title, and was not already
//      renamed through its form.
//
// Several old titles may go to ONE new title — "Friday T'ai Chi (Winter)" and
// "(Spring)" both becoming "Friday T'ai Chi with Rosie" — and each is its own
// rename onto the same name. renameClubRosterKeys() leaves a person alone
// rather than put them on the new roster twice.
// ============================================================================

/**
 * The formless groups worth asking about, bucketed per calendar and new title:
 * [{ calendarId, newTitle, sessions: [{ dateKey, minutes }] }]. Only a bucket
 * none of whose dates are on the session table yet — a program that already
 * has rows under its name is not new, and cannot be anybody's rename.
 */
function formlessRenameBuckets_(groups, existingState) {
  const eventIds = (existingState && existingState.eventIds) || new Set();
  const buckets = {};
  (groups || []).forEach(group => {
    if (!group.noRegistration) return;
    (group.sessions || []).forEach(session => {
      if (!session || !session.event || !session.calendarId) return;
      const start = session.event.getStartTime();
      const dateKey = formatDateKey(start);
      const key = `${session.calendarId}|${normalizeNameKey(group.cleanTitle)}`;
      if (!buckets[key]) {
        buckets[key] = { calendarId: session.calendarId, newTitle: group.cleanTitle, sessions: [], known: false };
      }
      if (eventIds.has(computeEventId(session.calendarId, group.cleanTitle, dateKey))) buckets[key].known = true;
      buckets[key].sessions.push({ dateKey, minutes: start.getHours() * 60 + start.getMinutes() });
    });
  });
  return Object.keys(buckets).map(key => buckets[key]).filter(bucket => !bucket.known && bucket.sessions.length > 0);
}

/** Minutes past midnight of a row's Event_Date, or null when it carries no time. */
function rowStartMinutes_(row, map) {
  const date = coerceDate(row[map['Event_Date']]);
  if (!date || isNaN(date.getTime())) return null;
  const minutes = date.getHours() * 60 + date.getMinutes();
  return minutes === 0 ? null : minutes;
}

/**
 * Renames found by DATES for programs with no form, in the shape the form
 * path returns. `formRenames` are the ones already found through a form, whose
 * old titles are not offered twice.
 */
function detectFormlessRenames_(rows, map, buckets, liveTitles, readStart, existingState, formRenames) {
  if (!buckets || buckets.length === 0) return [];
  const startMs = readStart ? new Date(readStart).getTime() : NaN;
  if (!isFinite(startMs)) return [];
  const titleOf = row => String(row[map['Clean_Title']] || '').trim();
  const sourceOf = row => String(row[map['Calendar_Source']] || '').trim();
  const formOf = row => String(row[map['Form_ID']] || '').trim();
  // A form that a [No Registration] tag took down is not a form any more.
  const hasLiveForm = row => !!formOf(row) &&
    !(map['No_Registration'] !== undefined && isNoRegistrationColumnValue(row[map['No_Registration']]));
  const inRead = row => {
    const date = coerceDate(row[map['Event_Date']]);
    // No readable date counts as recent, so it has to be covered too.
    return !date || isNaN(date.getTime()) || date.getTime() >= startMs;
  };
  const alreadyRenamed = new Set((formRenames || []).map(r => normalizeNameKey(r.oldTitle)));
  const eventIds = (existingState && existingState.eventIds) || new Set();

  // calendar|oldTitleKey -> { oldTitle, rows }
  const byOld = {};
  rows.forEach(row => {
    const title = titleOf(row);
    const source = sourceOf(row);
    if (!title || !source) return;
    const key = `${source}|${normalizeNameKey(title)}`;
    if (!byOld[key]) byOld[key] = { calendarId: source, oldTitle: title, rows: [] };
    byOld[key].rows.push(row);
  });

  const candidates = [];
  const claims = {};
  buckets.forEach(bucket => {
    const newKey = normalizeNameKey(bucket.newTitle);
    const minutesByDate = {};
    bucket.sessions.forEach(s => {
      if (!minutesByDate[s.dateKey]) minutesByDate[s.dateKey] = new Set();
      minutesByDate[s.dateKey].add(s.minutes);
    });
    Object.keys(byOld).forEach(key => {
      const info = byOld[key];
      if (info.calendarId !== bucket.calendarId) return;
      const oldKey = normalizeNameKey(info.oldTitle);
      if (oldKey === newKey || alreadyRenamed.has(oldKey)) return;
      // (b) no form anywhere on the old title's rows.
      if (info.rows.some(hasLiveForm)) return;
      const current = info.rows.filter(inRead);
      // (c) a series, not a one-off.
      if (current.length < 2) return;
      // (b) every current row is on one of the new title's dates and times.
      const covered = current.every(row => {
        const date = coerceDate(row[map['Event_Date']]);
        if (!date || isNaN(date.getTime())) return false;
        const times = minutesByDate[formatDateKey(date)];
        if (!times) return false;
        const minutes = rowStartMinutes_(row, map);
        return minutes === null || times.has(minutes);
      });
      if (!covered) return;
      // (d) gone from the calendar.
      if (isTitleStillLive(liveTitles, info.rows, map, info.oldTitle)) {
        log(`"${bucket.newTitle}" holds the dates of "${info.oldTitle}", but "${info.oldTitle}" is still on ` +
          `the calendar — treating them as two programs, not a rename.`);
        return;
      }
      claims[key] = (claims[key] || 0) + 1;
      candidates.push({ key, oldTitle: info.oldTitle, newTitle: bucket.newTitle, rows: info.rows });
    });
  });

  const renames = [];
  candidates.forEach(candidate => {
    // (e) one old title, one new one.
    if (claims[candidate.key] > 1) {
      log(`⚠️ More than one new program holds the dates of "${candidate.oldTitle}" — not treating any of ` +
        `them as its rename.`);
      return;
    }
    const idMap = buildRenameIdMap(candidate, map);
    if (!idMap) return;
    // (a) a new Event_ID already on the table would be two rows for one session.
    const clash = Object.keys(idMap).some(oldId => eventIds.has(idMap[oldId]) && idMap[oldId] !== oldId);
    if (clash) {
      log(`⚠️ Renaming "${candidate.oldTitle}" to "${candidate.newTitle}" would land on sessions already on ` +
        `the table — leaving it alone.`);
      return;
    }
    renames.push({
      formId: '',
      oldTitle: candidate.oldTitle,
      newTitle: candidate.newTitle,
      // No form to retitle, so nothing to force through the import.
      groupKey: '',
      locations: collectRenameLocations_(candidate.rows, map),
      idMap,
      rowCount: Object.keys(idMap).length,
      formless: true
    });
  });
  return renames;
}

/**
 * Pure. { titles, rows } of one form → the same with every HISTORY title set
 * aside: a title all of whose rows are dated before `readStart` and that
 * `isLive(title)` says is not on the calendar now. A row with no readable date
 * counts as recent, so a title is only set aside on evidence. Returns `info`
 * itself when nothing is set aside, so the caller's (c) sees what it always did.
 */
function setAsideHistoryTitles_(info, map, readStart, isLive) {
  const startMs = readStart ? new Date(readStart).getTime() : NaN;
  if (!info || !isFinite(startMs)) return info;
  const titleOf = row => String(row[map['Clean_Title']] || '').trim();
  const history = Array.from(info.titles).filter(title => {
    const rows = info.rows.filter(row => titleOf(row) === title);
    if (rows.length === 0) return false;
    const allBefore = rows.every(row => {
      const date = coerceDate(row[map['Event_Date']]);
      return !!date && !isNaN(date.getTime()) && date.getTime() < startMs;
    });
    return allBefore && !isLive(title);
  });
  if (history.length === 0) return info;
  const kept = new Set(Array.from(info.titles).filter(title => history.indexOf(title) === -1));
  return { titles: kept, rows: info.rows.filter(row => kept.has(titleOf(row))) };
}

/** { calendarId: Set(cleanTitle) } for every calendar that could actually be read this run. */
function collectLiveTitlesByCalendar(eventsByCalendar) {
  const live = {};
  Object.keys(CALENDAR_MAP).forEach(calendarId => {
    const events = eventsByCalendar[calendarId];
    if (!events) return; // unreadable — deliberately absent, not empty
    const titles = new Set();
    events.forEach(ev => {
      if (ev.isAllDayEvent()) return;
      const parsed = parseEventTitle(ev.getTitle());
      if (parsed) titles.add(normalizeNameKey(parsed.cleanTitle));
    });
    live[calendarId] = titles;
  });
  return live;
}

/** True if `oldTitle` still appears on any calendar these rows came from. */
function isTitleStillLive(liveTitles, rows, map, oldTitle) {
  const wanted = normalizeNameKey(oldTitle);
  const sources = new Set(rows.map(row => String(row[map['Calendar_Source']] || '').trim()).filter(Boolean));
  for (const source of sources) {
    const titles = liveTitles[source];
    // An unreadable calendar is not evidence of absence — the safest reading
    // is "it might still be there", which stands the rename down.
    if (!titles) return true;
    if (titles.has(wanted)) return true;
  }
  return false;
}

/**
 * The form an unknown group belongs to, if it already has one.
 *
 * TWO INDEPENDENT SOURCES, because each covers a case the other misses:
 *   - the registration link still in the calendar event descriptions, which is
 *     the same recovery processCalendarGroup() relies on. Strongest evidence
 *     there is, and absent entirely when Config's Link_Display is Hide;
 *   - a form-registry entry with the same SCOPE and SPAN but a different
 *     title. `scope` is the calendar (or ALL_LOCATIONS) and `span` is FIXED or
 *     the month, so a match means "the same calendar's form, for the same
 *     stretch of time, under some other name" — exactly a rename, and it needs
 *     no description at all. Ambiguity (two such entries) returns nothing.
 */
function resolveFormIdForUnknownGroup(group, existingState) {
  const fromEvents = recoverFormIdFromGroupEvents(group);
  if (fromEvents) return fromEvents;

  const parts = splitGroupKey(group.groupKey);
  if (!parts) return '';
  const matches = [];
  Object.keys(existingState.groupFormMap).forEach(key => {
    const other = splitGroupKey(key);
    if (!other) return;
    if (other.scope !== parts.scope || other.span !== parts.span) return;
    if (normalizeNameKey(other.title) === normalizeNameKey(parts.title)) return;
    const formId = existingState.groupFormMap[key];
    if (formId && matches.indexOf(formId) === -1) matches.push(formId);
  });
  return matches.length === 1 ? matches[0] : '';
}

/**
 * findExistingFormIdFromEvents() for a group, memoized for the execution.
 *
 * That function opens each candidate form to prove it is real, so it is a
 * Forms API call per group — and both this section AND processCalendarGroup()
 * ask the same question about the same groups on the same run. On a re-import
 * of a calendar whose events already carry links, that doubled every recovery
 * call in the sync. The memo is per-execution and the descriptions it reads
 * are not changed by anything running between the two calls.
 */
let __recoveredFormIdByGroupKey = {};

function invalidateRecoveredFormIds() {
  __recoveredFormIdByGroupKey = {};
}

function recoverFormIdFromGroupEvents(group) {
  const key = group.groupKey;
  if (Object.prototype.hasOwnProperty.call(__recoveredFormIdByGroupKey, key)) {
    return __recoveredFormIdByGroupKey[key];
  }
  const found = findExistingFormIdFromEvents(group.events) || '';
  __recoveredFormIdByGroupKey[key] = found;
  return found;
}

/**
 * Splits `scope::title::span` back apart. Taken from the OUTSIDE in — first
 * separator and last separator — so a program whose own name contains "::"
 * still yields the right scope and span.
 */
function splitGroupKey(groupKey) {
  const key = String(groupKey || '');
  const first = key.indexOf('::');
  const last = key.lastIndexOf('::');
  if (first < 0 || last <= first) return null;
  return {
    scope: key.substring(0, first),
    title: key.substring(first + 2, last),
    span: key.substring(last + 2)
  };
}

/**
 * The distinct buildings a renamed program's rows name, in the order they are
 * met. Read off the rows the candidate already holds rather than the group,
 * because the rows are what the OLD name's records were filed under and those
 * are the ones being moved.
 */
function collectRenameLocations_(rows, map) {
  const out = [];
  const seen = {};
  (rows || []).forEach(row => {
    const location = String(row[map['Location']] || '').trim();
    if (!location) return;
    const key = normalizeNameKey(location);
    if (seen[key]) return;
    seen[key] = true;
    out.push(location);
  });
  return out;
}

/**
 * { oldEventId: newEventId } for every row of a renamed program.
 *
 * Keyed off each row's OWN stored Event_ID rather than a recomputed one, so a
 * row whose ID was written by some earlier path still maps. Returns null if
 * the rename would collide two sessions onto one ID, which nothing downstream
 * could tell apart afterwards.
 */
function buildRenameIdMap(candidate, map) {
  const idMap = {};
  const taken = new Set();
  for (const row of candidate.rows) {
    const oldId = String(row[map['Event_ID']] || '').trim();
    const source = String(row[map['Calendar_Source']] || '').trim();
    const date = coerceDate(row[map['Event_Date']]);
    if (!oldId || !source || !date) continue;
    const newId = computeEventId(source, candidate.newTitle, formatDateKey(date));
    if (taken.has(newId) && idMap[oldId] !== newId) {
      log(`⚠️ Renaming "${candidate.oldTitle}" to "${candidate.newTitle}" would give two sessions the same ` +
        `Event_ID — leaving it alone.`);
      return null;
    }
    taken.add(newId);
    idMap[oldId] = newId;
  }
  return Object.keys(idMap).length > 0 ? idMap : null;
}

/**
 * Moves every trace of a renamed program onto its new name.
 *
 * TEN STORES, and missing any one of them is its own quiet bug:
 *   the session table (Event_ID + Clean_Title), the registrant rows and the
 *   triage rows (both join on Event_ID and display the title), the calendar
 *   invite ledger and the deletion tombstones (both keyed by Event_ID), the
 *   club roster (keyed by a hash of the title), Program_Settings and
 *   Program_Leaders (both keyed by title + location, and holding the staff's
 *   own notes and ticks), Program_Questions (keyed by title, and the only one
 *   of the ten whose rows are AIMED at a program rather than owned by it —
 *   miss it and the question stops appearing on the form while the row sits
 *   on the tab ticked Active) — and the program registrant SHEET REGISTRY,
 *   which was missed for exactly as long as it took somebody to look.
 *
 * THAT LAST ONE IS THE QUIETEST FAULT THIS FUNCTION HAS PRODUCED, because
 * missing it reports NOTHING. The registry keeps the old key and the old
 * stored title while the session table carries the new Clean_Title, so
 * pushProgramLeaderSheets() iterates a key `buildLeaderSheetRowsByProgram()`
 * no longer produces, writes an empty roster over a real one, and stamps the
 * banner — and countStrandedRegistrantRows_() compares the rows against that
 * same stale `entry.title`, finds none, and files no note. A program leader is
 * then holding a live link to a sheet that will say "Nobody has signed up yet"
 * for as long as the program runs, and every screen in this workbook agrees
 * that everything is fine. Four of them were found on one real workbook
 * ("Glee Club" beside "Glee Club Rehearsal", "Healthy Exercise (H)" beside
 * "Healthy Exercise(H)" — one space), by a report that had to be written first.
 */
function applyProgramRenames(registrySheet, renames) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const combined = {};
  renames.forEach(rename => Object.keys(rename.idMap).forEach(oldId => {
    combined[oldId] = rename.idMap[oldId];
  }));

  renameSessionTableRows(registrySheet, renames);
  renameRegistrantRows(ss, renames, combined);
  renameTriageRows(ss, renames, combined);
  renameInviteLedgerKeys(combined);
  renameTombstoneKeys(combined);
  renameClubRosterKeys(ss, renames);
  renameProgramSettingRows(ss, renames);
  renameProgramLeaderRows(ss, renames);
  renameProgramQuestionRows(ss, renames);
  renameLeaderSheetRegistryKeys(renames);

  renames.forEach(rename => {
    const message = `"${rename.oldTitle}" was renamed to "${rename.newTitle}" on the calendar — moved ` +
      `${rename.rowCount} session(s), their registrants, and their club/staff records onto the new name ` +
      `instead of triaging them.`;
    log(message);
    noteForAdmin('Programs renamed on the calendar', message);
  });
}

/**
 * THE NINTH STORE: the program registrant sheet registry, re-keyed onto the
 * new name — the KEY it is filed under and the `title` it carries, which are
 * two facts and both of them are read.
 *
 * The key is what `pushProgramLeaderSheets()` iterates and looks up in
 * `buildLeaderSheetRowsByProgram()`; the stored title is what
 * `describeStrandedRegistrantRows_()` matches registrant rows against and what
 * every line the office reads names the program by. Moving one without the
 * other trades a silent empty sheet for a confusing report.
 *
 * NOTHING IS MERGED AND NOTHING IS DELETED. A sheet already registered under
 * the new name is somebody's real roster in somebody's Drive: overwriting its
 * entry would strand that file with nothing naming it, which is the one state
 * in this project that no report can see and no sweep can repair — the file is
 * not in any registry, so `89`'s sharing sweep, `82`'s filing sweep and `99h`'s
 * doctor all stop being about it at once. So a collision leaves BOTH entries
 * exactly as they are and says so; `findDuplicateLeaderSheetPrograms_()` in
 * `99h` is what then reports the pair, and a person decides which file the
 * leader is actually holding.
 *
 * Flushed here rather than left to the caller's flush: renames are applied
 * partway through the group loop (`21`), and the sliced calendar sync (`90`)
 * may be killed at its ceiling before reaching it — which would leave the
 * session table renamed and this registry not, silently, which is the whole
 * fault being fixed.
 */
function renameLeaderSheetRegistryKeys(renames) {
  const registry = getProgramLeaderSheetRegistry();
  let moved = 0;

  (renames || []).forEach(rename => {
    (rename.locations || []).forEach(location => {
      const oldKey = leaderProgramKey(rename.oldTitle, location);
      const newKey = leaderProgramKey(rename.newTitle, location);
      // A rename that normalizes to the same key is a spelling the key does
      // not see (case, spacing) — the stored title is still worth correcting,
      // since that is the name the office reads.
      const entry = registry[oldKey];
      if (!entry) return;
      if (oldKey === newKey) {
        if (entry.title !== rename.newTitle) {
          entry.title = rename.newTitle;
          saveProgramLeaderSheetRegistryEntry(oldKey, entry);
          moved++;
        }
        return;
      }
      if (registry[newKey]) {
        log(`⚠️ "${rename.newTitle}" (${location}) already has a program registrant sheet, so the entry ` +
          `for "${rename.oldTitle}" was left alone rather than overwriting it. Two sheets now name one ` +
          `program — 🩺 Health Panel ▸ Why is a roster sheet empty? reports the pair.`);
        noteForAdmin('Programs renamed on the calendar',
          `"${rename.oldTitle}" (${location}) was renamed to "${rename.newTitle}", which ALREADY has a ` +
          `program registrant sheet of its own. Both sheets have been left exactly as they are — one of ` +
          `them is the link your program leader is holding and nothing here can tell which. ` +
          `Run 🩺 Health Panel ▸ Why is a roster sheet empty? to see both, then share the right one.`);
        return;
      }
      entry.title = rename.newTitle;
      entry.location = location;
      saveProgramLeaderSheetRegistryEntry(newKey, entry);
      removeProgramLeaderSheetRegistryEntry(oldKey);
      moved++;
    });
  });

  if (moved > 0) {
    flushPersistentRegistries();
    log(`Renamed program(s): moved ${moved} program registrant sheet registry entr(ies) onto the new name.`);
  }
}

/** The session table itself: new Event_ID and new Clean_Title, written in place. */
function renameSessionTableRows(registrySheet, renames) {
  const headers = HEADERS.All_Program_Sessions;
  const titleByOldId = {};
  const idMap = {};
  renames.forEach(rename => Object.keys(rename.idMap).forEach(oldId => {
    idMap[oldId] = rename.idMap[oldId];
    titleByOldId[oldId] = rename.newTitle;
  }));

  // Written cell-range by cell-range rather than by re-rendering the tab:
  // this runs mid-import, and renderProgramDashboard() would trigger a triage
  // sweep against a session table that is halfway through being corrected.
  getSectionZones(registrySheet, 'Event_ID').forEach(zone => {
    const count = zone.dataEnd - zone.dataStart + 1;
    if (count < 1) return;
    // COLUMN POSITIONS COME FROM THE SHEET, not from the headers array. Rows
    // read through readAllSectionedRows() are re-projected into canonical
    // order (see buildHeaderProjection()), but a direct cell write has no such
    // help — and on a workbook whose header row is still an older layout,
    // canonical positions would put the new Event_IDs in the wrong columns.
    const live = getLiveHeaderMap(registrySheet, zone.headerRow, headers);
    if (live['Event_ID'] === undefined || live['Clean_Title'] === undefined) return;
    const idRange = registrySheet.getRange(zone.dataStart, live['Event_ID'] + 1, count, 1);
    const titleRange = registrySheet.getRange(zone.dataStart, live['Clean_Title'] + 1, count, 1);
    const ids = idRange.getValues();
    const titles = titleRange.getValues();
    let touched = false;
    ids.forEach((cell, i) => {
      const oldId = String(cell[0] || '').trim();
      if (!idMap[oldId]) return;
      titles[i][0] = titleByOldId[oldId];
      ids[i][0] = idMap[oldId];
      touched = true;
    });
    if (!touched) return;
    idRange.setValues(ids);
    titleRange.setValues(titles);
    invalidateSectionedRowsCache(registrySheet);
    invalidateEventTimeIndex(); // those Event_IDs are the index's keys
  });
}

/** Registrant rows: the Event_ID they join on, and the Event name they display. */
function renameRegistrantRows(ss, renames, idMap) {
  const sheet = ss.getSheetByName(SHEET_NAMES.REGISTRANT_DASH);
  if (!sheet) return;
  const headers = HEADERS.All_Registrants;
  const map = getIndexMap(headers);
  const rows = getSectionedRows(sheet, headers, 'Event_ID');
  const titleByOldId = buildTitleByOldId(renames);

  let changed = 0;
  rows.forEach(row => {
    const oldId = String(row[map['Event_ID']] || '').trim();
    if (!idMap[oldId]) return;
    // The id is resolved BEFORE Event_ID moves: it is looked up by the old
    // key, and a row the ledger has never heard of is minted under it. A
    // `corrected`, not a `moved` — the fold clears a row's marks when a `moved`
    // changes its session, and a renamed program is the same day.
    try {
      const entry = ledgerEntryForCorrection_(row, map,
        { Event_ID: idMap[oldId], Event: titleByOldId[oldId] },
        { source: LEDGER_SOURCES.MIGRATION, eventId: idMap[oldId],
          note: `The program was renamed to "${titleByOldId[oldId]}".` });
      if (entry) appendLedgerEntry(entry);
    } catch (err) {
      log(`⚠️ A renamed registration could not be recorded in the ledger (${err}).`);
    }
    row[map['Event_ID']] = idMap[oldId];
    row[map['Event']] = titleByOldId[oldId];
    changed++;
  });
  if (changed > 0) {
    renderRegistrantsSheet(false, rows);
    log(`Renamed program(s): moved ${changed} registrant row(s) onto the new name.`);
  }
}

/** Triage rows carry the same two fields, plus their own copy of the deleted title. */
function renameTriageRows(ss, renames, idMap) {
  const sheet = ss.getSheetByName(SHEET_NAMES.TRIAGE);
  if (!sheet) return;
  const headers = HEADERS.Deleted_Event_Triage;
  const map = getIndexMap(headers);
  const rows = getSectionedRows(sheet, headers, 'Event_ID');
  const titleByOldId = buildTitleByOldId(renames);

  let changed = 0;
  rows.forEach(row => {
    const oldId = String(row[map['Event_ID']] || '').trim();
    if (!idMap[oldId]) return;
    row[map['Event_ID']] = idMap[oldId];
    row[map['Event']] = titleByOldId[oldId];
    if (map['Deleted_Event_Title'] !== undefined) row[map['Deleted_Event_Title']] = titleByOldId[oldId];
    changed++;
  });
  if (changed > 0) {
    renderTriageSheet(false, rows);
    log(`Renamed program(s): moved ${changed} triaged row(s) onto the new name.`);
  }
}

/** { oldEventId: newTitle } across every rename in one pass. */
function buildTitleByOldId(renames) {
  const out = {};
  renames.forEach(rename => Object.keys(rename.idMap).forEach(oldId => { out[oldId] = rename.newTitle; }));
  return out;
}

/**
 * The invite ledger is keyed by Event_ID, and it is what stops Google emailing
 * everybody a second invitation. Left un-remapped, every renamed session would
 * read as "nobody has been invited yet".
 */
function renameInviteLedgerKeys(idMap) {
  const ledger = getCalendarInviteLedger();
  let moved = 0;
  Object.keys(idMap).forEach(oldId => {
    if (!ledger[oldId]) return;
    const newId = idMap[oldId];
    // Union, not overwrite: a new ID that somehow already has entries keeps
    // them. Sending one invitation too few is worse than one too many.
    const merged = new Set((ledger[newId] || []).concat(ledger[oldId]));
    ledger[newId] = Array.from(merged);
    delete ledger[oldId];
    moved++;
  });
  if (moved > 0) {
    __calendarInviteLedgerDirty = true;
    saveCalendarInviteLedger();
    log(`Renamed program(s): moved ${moved} calendar-invite ledger entr(ies) onto the new Event_IDs.`);
  }
}

/**
 * Tombstones are keyed `Event_ID|name|Person_Type` (section 5c). A rename that
 * left them behind would quietly resurrect every registration somebody had
 * deliberately deleted.
 */
function renameTombstoneKeys(idMap) {
  const store = getRegistrantTombstones();
  let moved = 0;
  Object.keys(store).forEach(key => {
    const sep = key.indexOf('|');
    if (sep < 0) return;
    const oldId = key.substring(0, sep);
    if (!idMap[oldId]) return;
    const newKey = `${idMap[oldId]}${key.substring(sep)}`;
    if (!store[newKey]) store[newKey] = store[key];
    delete store[key];
    moved++;
  });
  if (moved > 0) {
    __tombstoneDirty = true;
    saveRegistrantTombstones();
    log(`Renamed program(s): moved ${moved} deletion tombstone(s) onto the new Event_IDs.`);
  }
}

/**
 * THE SILENT ONE. Club_Key is computeClubKey(title, location) — so a renamed
 * club's standing roster matches no session, and applyClubRosterCatchup()
 * stops booking every one of its members with nothing said anywhere.
 *
 * Both spellings of the key are rewritten: a club may be per-location or
 * shared ([All Locations]), and which one this roster used is not recorded on
 * the row, so both candidates are tried against what is actually stored.
 */
function renameClubRosterKeys(ss, renames) {
  const sheet = ss.getSheetByName(SHEET_NAMES.CLUB_MEMBERS);
  if (!sheet) return;
  const map = getIndexMap(HEADERS.Club_Members);
  const rows = readClubMemberRows(sheet);
  if (rows.length === 0) return;

  // A PERSON IS ON A ROSTER ONCE. Two seasons renamed onto one name (4e-ii)
  // would otherwise put every regular on the new roster twice; the second row
  // is left where it was, under a key no session matches any more.
  const memberKey = (clubKey, row) =>
    `${clubKey}|${normalizeNameKey(row[map['Name']])}|${String(row[map['Person_Type']] || '').trim().toLowerCase()}`;
  const onRoster = new Set(rows.map(row => memberKey(String(row[map['Club_Key']] || '').trim(), row)));

  let changed = 0;
  let skipped = 0;
  rows.forEach(row => {
    const stored = String(row[map['Club_Key']] || '').trim();
    if (!stored) return;
    const location = String(row[map['Location']] || '').trim();
    for (const rename of renames) {
      // isShared decides whether the key is scoped to the location or to
      // ALL_LOCATIONS, and the row does not record which it was — so the row's
      // OWN stored key is the test. Whichever spelling matches is the one that
      // built it.
      for (const isShared of [false, true]) {
        if (computeClubKey(rename.oldTitle, location, isShared) !== stored) continue;
        const newKey = computeClubKey(rename.newTitle, location, isShared);
        if (onRoster.has(memberKey(newKey, row))) { skipped++; return; }
        onRoster.add(memberKey(newKey, row));
        row[map['Club_Key']] = newKey;
        row[map['Club']] = rename.newTitle;
        changed++;
        return;
      }
    }
  });
  if (skipped > 0) {
    log(`Renamed program(s): ${skipped} club roster row(s) left under the old name — that person is already ` +
      `on the new roster.`);
  }
  if (changed > 0) {
    renderClubMembersSheet(rows);
    log(`Renamed program(s): moved ${changed} club roster row(s) onto the new club key.`);
  }
}

/**
 * How Program_Settings is written, in one place — refreshProgramSettings() is
 * not the only thing that rewrites the tab (see renameProgramSettingRows()),
 * and a second copy of these options is a second chance for the tab to come
 * back missing its banner, its date formats or its tinted columns.
 */
function programSettingsTabOptions() {
  return {
    banner: '📋 Program Settings',
    bannerNote: 'Every program this workbook has ever run: how it runs, and what it sends the ' +
      'people signed up for it. Grouped by what KIND of program it is, under grey headings ' +
      'that are not rows. The green row under each heading sets what NEW programs of that kind ' +
      'are born with (existing programs are never changed by it). Tick as many channels as ' +
      'apply — they add up, and an unticked box means that message is not sent.',
    staffColumns: PROGRAM_SETTINGS_STAFF_COLUMNS,
    dateColumns: ['Next_Date', 'Last_Date'],
    numberColumns: ['Sessions_Tracked'],
    // Event AND Location: a program is a pair, and both stay in view while the
    // notification boxes far to the right are being ticked.
    freezeColumns: 2
  };
}

/**
 * THE OTHER SILENT ONE. Program_Settings is keyed by Event + Location and
 * holds columns nothing else can regenerate — Room_Or_Setup,
 * Typical_Attendance, the staff's own notes, and every notification tick.
 * Without this the answers stay stranded under the old name, and the program
 * reappears with a row seeded from its kind's default: quietly notified the
 * way a stranger would be, in the big room nobody booked.
 *
 * ONE REPAIR, where there were two. Program_Options and
 * Registrant_Notifications each had their own copy of this function, differing
 * in the tab they opened and in nothing else. A rename that moved one and not
 * the other left the two halves of a program's settings under two names.
 */
function renameProgramSettingRows(ss, renames) {
  const sheet = ss.getSheetByName(SHEET_NAMES.PROGRAM_SETTINGS);
  if (!sheet) return;
  const headers = HEADERS.Program_Settings;
  const map = getIndexMap(headers);
  const rows = readSimpleTable(sheet, headers);
  if (rows.length === 0) return;
  // The new-event defaults rows are skipped by that read, like headings, and a
  // rename redraws the tab without headings — carry them across so a rename
  // cannot cost anybody their defaults. refreshProgramSettings() puts them back
  // under their kinds.
  const defaultsRows = programSettingsDefaultsRowsFrom_(sheet, headers);

  const titleMap = {};
  renames.forEach(rename => { titleMap[normalizeNameKey(rename.oldTitle)] = rename.newTitle; });

  const identityOf = row => notificationProgramKey(row[map['Event']], row[map['Location']]);

  const renamed = [];
  const untouched = [];
  rows.forEach(row => {
    const replacement = titleMap[normalizeNameKey(row[map['Event']])];
    if (replacement) {
      // The old title stays on as an alias (99zzc), so a date still carrying
      // it, or a rename back, files under this program instead of splitting it.
      if (map['Also_Known_As'] !== undefined) {
        row[map['Also_Known_As']] = aliasCellWithRenamedTitle(
          row[map['Also_Known_As']], row[map['Event']], replacement);
      }
      row[map['Event']] = replacement;
      renamed.push(row);
    } else {
      untouched.push(row);
    }
  });
  if (renamed.length === 0) return;

  // A row may already exist under the NEW name at the same location — a blank
  // one written by an earlier sync that saw the renamed program before this
  // pass existed. The carried-over row holds the actual notes, so it wins:
  // renamed rows claim their identity first and a later duplicate is dropped.
  const kept = [];
  const claimed = new Set();
  renamed.concat(untouched).forEach(row => {
    const identity = identityOf(row);
    if (claimed.has(identity)) return;
    claimed.add(identity);
    kept.push(row);
  });

  // WITHOUT THE KIND HEADINGS, deliberately: a rename knows nothing about
  // which sessions a program now has, and guessing a heading from a row's
  // stale Type_Tag would file it under a kind it may no longer be. The rows
  // are all here and all correct; refreshProgramSettings() draws the groupings
  // back on the next sync. See groupProgramSettingsRows() (section 6c).
  writeMemoryTab(sheet, headers, defaultsRows.concat(kept), programSettingsTabOptions());
  // The tab section 9e reads its policies off has just been rewritten, and
  // so has every alias.
  invalidateNotificationPolicyCache();
  invalidateProgramAliasIndex();
  log(`Renamed program(s): moved ${renamed.length} ${SHEET_NAMES.PROGRAM_SETTINGS} row(s) onto ` +
    `the new name` +
    (kept.length < rows.length ? `, dropping ${rows.length - kept.length} blank duplicate(s)` : '') + '.');
}


/**
 * THE ONE THAT IS AIMED RATHER THAN OWNED. Program_Questions rows are matched
 * to a form by TITLE (questionsForFormContext, section 6g-ii), so a renamed
 * program leaves every question written for it pointing at a name nothing
 * answers to: the question stops appearing on the form, the row still sits on
 * the tab ticked Active, and nothing anywhere says the two have come apart.
 * This is the same repair applyMemberNameCorrection() makes for a person's
 * spelling in section 77 — the rename is carried onto the rows, rather than
 * discovered weeks later by somebody wondering where their waiver went.
 *
 * MATCHED ON THE WORN-DOWN KEY (programTitleMatchKey), because a row typed by
 * hand is exactly the row most likely to be a spelling apart from the
 * calendar's, and it is the one this has to move. "*" and blank are every
 * program and are never touched.
 *
 * The rewrite goes through renderProgramQuestionsSheet(), which is the tab's
 * own writer — it drops the specs cache and re-offers the dropdowns, both of
 * which are stale the moment these rows move.
 */
function renameProgramQuestionRows(ss, renames) {
  const sheet = ss.getSheetByName(SHEET_NAMES.PROGRAM_QUESTIONS);
  if (!sheet) return;
  const headers = HEADERS.Program_Questions;
  const map = getIndexMap(headers);
  if (map['Program'] === undefined) return;
  const rows = readProgramQuestionRows(sheet);
  if (rows.length === 0) return;

  const titleByKey = {};
  renames.forEach(rename => {
    const key = programTitleMatchKey(rename.oldTitle);
    if (key) titleByKey[key] = rename.newTitle;
  });

  let changed = 0;
  rows.forEach(row => {
    const replacement = titleByKey[programTitleMatchKey(row[map['Program']])];
    if (!replacement || String(row[map['Program']] || '').trim() === replacement) return;
    row[map['Program']] = replacement;
    changed++;
  });
  if (changed === 0) return;

  renderProgramQuestionsSheet(rows);
  log(`Renamed program(s): moved ${changed} ${SHEET_NAMES.PROGRAM_QUESTIONS} row(s) onto the new name.`);
}


/**
 * Brings the session table's flag checkboxes (Club, No_Registration) into line
 * with what the calendar currently says, for every program seen in this sync's
 * window.
 *
 * Needed because writeEventRegistryRows() only ever writes NEW rows: adding
 * [Club] to a program whose twelve dates are already imported would otherwise
 * change nothing until its thirteenth date appeared. Only programs actually
 * present in `groups` are touched, so a program outside the sync window keeps
 * whatever it has.
 *
 * This is also the half of "live" that runs the other way round. A tick on the
 * sheet is pushed to the calendar by handleProgramFlagEdit(); this pulls the
 * calendar's answer back onto every row of the program, so the two can never
 * sit disagreeing for longer than one sync.
 *
 * Returns how many cells changed.
 */
function reconcileProgramFlagColumns(registrySheet, groups) {
  if (!groups || groups.length === 0) return 0;

  // ONE READ OF THE TAB FOR THE WHOLE PASS — see loadSessionGrid() (96). This
  // used to locate the header rows (a read of the whole grid) and then read
  // three columns per zone PER FLAG, which on three flags and two zones is
  // eighteen round trips to answer one question. The columns come out of the
  // shared grid now, and the ticks go back in one write per zone below.
  const model = loadSessionGrid(registrySheet);
  if (!model) return 0;
  const sheetMap = model.map; // 1-based
  if (!sheetMap['Calendar_Source'] || !sheetMap['Clean_Title']) return 0;

  let changed = 0;
  // Per PROGRAM and per DIRECTION, so the log can say what happened rather
  // than how many cells it took. "37 flag cell(s) updated" is the line this
  // used to write, and it is the same line whether the sync has just delivered
  // somebody's tick to twelve dates or just wiped [Personalized Assistance]
  // off every program in the building. Those are opposite events.
  const ticked = {};
  const unticked = {};
  const note = (bucket, column, title) => {
    const list = bucket[column] = bucket[column] || [];
    if (list.indexOf(title) === -1) list.push(title);
  };

  PROGRAM_FLAG_COLUMNS.forEach(flag => {
    if (!sheetMap[flag.column]) return; // a workbook still on the old layout

    // Programs whose tick has not reached the calendar yet are LEFT ALONE.
    // Without this the calendar — which has not been told about the tick —
    // would win, and the box would untick itself between the click and the
    // write. That is the whole bug the pending queue exists to close.
    const pendingKeys = pendingProgramKeysFor(flag.column);

    // Keyed per calendar + title, matching how a session row identifies itself.
    const expected = {};
    groups.forEach(group => {
      const value = !!group[flag.groupKey];
      group.sessions.forEach(session => {
        expected[`${session.calendarId}|${group.cleanTitle}`] = value;
      });
    });

    model.zones.forEach(zone => {
      const sources = sessionGridColumn(model, zone, 'Calendar_Source');
      const titles = sessionGridColumn(model, zone, 'Clean_Title');
      const current = sessionGridColumn(model, zone, flag.column);
      if (!sources || !titles || !current) return;

      let touched = false;
      for (let r = 0; r < zone.count; r++) {
        const key = `${String(sources[r] || '').trim()}|${String(titles[r] || '').trim()}`;
        if (!Object.prototype.hasOwnProperty.call(expected, key)) continue;
        if (pendingKeys.has(key)) continue; // waiting to be written TO the calendar
        const want = expected[key];
        // Compared through isFlagColumnValue(), so a row still carrying the
        // word "Club" from an older version counts as already ticked in
        // MEANING — but not in TYPE, hence the second test: it is rewritten as
        // a real boolean so the checkbox renders, once, and never again.
        if (isFlagColumnValue(current[r], flag.regex) === want && typeof current[r] === 'boolean') continue;
        // Only a real change of ANSWER is worth reporting; rewriting the word
        // "Club" as a boolean is the same answer in a different type, and
        // saying so once per program per sync would drown the lines that
        // matter.
        if (isFlagColumnValue(current[r], flag.regex) !== want) {
          note(want ? ticked : unticked, flag.column, String(titles[r] || '').trim());
        }
        current[r] = want;
        touched = true;
        changed++;
      }
      if (touched) markSessionGridColumn(model, zone, flag.column);
    });
  });
  // Outside a withSessionGrid() scope this is the write; inside one the sync
  // owns it and this is a no-op. Either way the pass has said what it changed.
  flushSessionGrid(model);

  Object.keys(ticked).forEach(column => log(
    `Ticked ${column} on the session table for: ${ticked[column].join(', ')} — the calendar says so.`));
  // UNTICKING IS THE LOUD ONE. It is how this feature fails, and it is
  // indistinguishable from "nobody ever ticked it" by the time anyone looks.
  // The line says which programs, and what would put the tick back, because
  // the sync is not wrong to do this — the calendar IS the source of truth,
  // and the interesting question is always why the calendar stopped saying it.
  Object.keys(unticked).forEach(column => {
    const flag = getProgramFlagByColumn(column);
    log(`⚠️ Cleared ${column} on the session table for: ${unticked[column].join(', ')}. ` +
      `No calendar event of those programs reads as [${flag ? flag.tag : column}] any more, and the ` +
      `calendar is the source of truth. If the tag IS typed on the event, this script is not reading ` +
      `it — check the exact bracket with 🔧 Admin ▸ Read an Event's Tags…. To put it back, tick the ` +
      `box and let it reach the calendar (Programs & Forms ▸ Push Dashboard Ticks to the Calendar).`);
  });
  if (changed > 0 && Object.keys(ticked).length === 0 && Object.keys(unticked).length === 0) {
    log(`Rewrote ${changed} flag cell(s) as real checkboxes — same answers, tidier types.`);
  }
  return changed;
}

/**
 * THE SAME RECONCILE, ONE DATE AT A TIME — for SESSION_FLAG_COLUMNS
 * (Waitlist_Only; see WAITLIST_ONLY_TAG).
 *
 * It exists for the reason the program version does: writeEventRegistryRows()
 * only writes NEW rows, so a program whose dates are all already on the sheet
 * never has its cells rewritten, and a tag typed straight into a calendar
 * description — or a tick this workbook queued and delivered an hour ago —
 * would otherwise never reach the column.
 *
 * WHAT IS DIFFERENT, and it is the whole reason this is not a fourth entry in
 * PROGRAM_FLAG_COLUMNS: the expectation is keyed by calendar + title + DATE,
 * and it is read off the SESSION rather than off the group. Keyed the program
 * way, September's tick would be written onto every date of the program and
 * every date of it would then untick together — which is precisely the
 * behaviour this column exists to avoid.
 *
 * A row whose date this run saw no calendar event for is LEFT ALONE rather than
 * unticked: the sync window is finite, past dates fall out of it, and "the
 * calendar did not mention it" is not the same statement as "the calendar says
 * no".
 *
 * Returns how many cells changed.
 */
function reconcileSessionFlagColumns(registrySheet, groups) {
  if (!groups || groups.length === 0) return 0;

  // The same one read the program reconcile above works from — inside the
  // sync's withSessionGrid() scope this is literally the same model, so the
  // two passes share a fetch as well as a tab.
  const model = loadSessionGrid(registrySheet);
  if (!model) return 0;
  const sheetMap = model.map; // 1-based
  if (!sheetMap['Calendar_Source'] || !sheetMap['Clean_Title'] || !sheetMap['Event_Date']) return 0;

  let changed = 0;
  SESSION_FLAG_COLUMNS.forEach(flag => {
    if (!sheetMap[flag.column]) return; // a workbook still on the old layout

    // Sessions whose tick has not reached the calendar yet are left alone —
    // same rule as the program reconcile, keyed by date like everything here.
    const pendingKeys = pendingSessionKeysFor(flag.column);

    const expected = {};
    groups.forEach(group => {
      group.sessions.forEach(session => {
        const date = coerceDate(session.event.getStartTime());
        if (!date) return;
        const key = `${session.calendarId}|${group.cleanTitle}|${formatDateKey(date)}`;
        // OR, not overwrite: a program that meets twice on one date is one row
        // (computeEventId() is keyed by date), and either event carrying the
        // tag closes the day.
        expected[key] = !!expected[key] || !!session[flag.groupKey];
      });
    });
    if (Object.keys(expected).length === 0) return;

    const closed = [];
    const opened = [];
    model.zones.forEach(zone => {
      const sources = sessionGridColumn(model, zone, 'Calendar_Source');
      const titles = sessionGridColumn(model, zone, 'Clean_Title');
      const dates = sessionGridColumn(model, zone, 'Event_Date');
      const current = sessionGridColumn(model, zone, flag.column);
      if (!sources || !titles || !dates || !current) return;

      let touched = false;
      for (let r = 0; r < zone.count; r++) {
        const date = coerceDate(dates[r]);
        if (!date) continue;
        const title = String(titles[r] || '').trim();
        const key = `${String(sources[r] || '').trim()}|${title}|${formatDateKey(date)}`;
        if (!Object.prototype.hasOwnProperty.call(expected, key)) continue;
        if (pendingKeys.has(key)) continue; // waiting to be written TO the calendar
        const want = expected[key];
        if (isFlagColumnValue(current[r], flag.regex) === want && typeof current[r] === 'boolean') continue;
        if (isFlagColumnValue(current[r], flag.regex) !== want) {
          (want ? closed : opened).push(`${title} ${formatDateLabel(date)}`);
        }
        current[r] = want;
        touched = true;
        changed++;
      }
      if (touched) markSessionGridColumn(model, zone, flag.column);
    });

    if (closed.length > 0) {
      log(`Ticked ${flag.column} on ${closed.length} session row(s) — the calendar says so: ` +
        `${dedupePreservingOrder(closed).slice(0, 10).join(', ')}.`);
    }
    if (opened.length > 0) {
      log(`Cleared ${flag.column} on ${dedupePreservingOrder(opened).slice(0, 10).join(', ')} — ` +
        `no [${flag.tag}] on those calendar events any more, and the calendar is the source of truth. ` +
        `To put it back, tick the box and let it reach the calendar.`);
    }
  });
  // A no-op inside the sync's scope, which owns the write — see (96).
  flushSessionGrid(model);
  return changed;
}

