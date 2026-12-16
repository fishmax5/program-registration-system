// ============================================================================
// 99zzr. WHY A ROSTER CHANGED  (the reason beside each line of a leader alert)
// ============================================================================
//
// THE PROBLEM. The roster-change alert (66) diffs two snapshots of a roster,
// and a snapshot knows WHO and HOW (a status letter and a party size) but never
// WHY. So every departure reads the same. On 2026-12-10 Rosie's alert for
// "T'ai Chi with Commitment (Winter)" said "Margaret Marian — Waitlisted →
// Cancelled" on five Tuesdays. That line was a misspelled DUPLICATE of
// Margaret Mariani that the office had just cleaned up; Marge herself was still
// on the list. Rosie and Caroline both read it as Marge dropping out and had to
// ask. The alert was right about the roster and wrong about the world.
//
// WHERE THE WHY ALREADY IS. The registration ledger (99k) records one entry
// per happening, with the KIND of happening (registered, cancelled, moved,
// merged, removed, superseded…) and the SOURCE, which is one value per call
// site — the form import, the cancel link in a calendar invite, the front
// desk, the change panel, the leader's own sheet. That is exactly the question
// a leader is asking. So this file does not record anything new at the places
// changes happen (they already do); it READS the ledger's recent tail and
// matches each alert line to the entry that explains it.
//
// THE RULES IT FOLLOWS.
//
//   1. NEVER GUESS. A line gets a reason only when the latest ledger entry
//      for that person on that session is of a kind that actually produces
//      that change (a "→ Cancelled" line needs a `cancelled` entry; a vanished
//      line needs `removed`, `merged`, `superseded` or a move away). Anything
//      else — no entry, an entry of the wrong kind, a `migration` source that
//      says nothing about a person — leaves the line exactly as it was. A
//      wrong reason is worse than none: it is the Marge email again, with
//      more confidence.
//
//   2. FIXED WORDS ONLY. A cancellation's Note is whatever staff typed, and
//      a program leader is often a volunteer outside the building. So no Note
//      text is ever copied into an email; the reason is one of the phrases
//      below. The Note is READ for one thing only — whether it says the row
//      was a duplicate — because that is the case that started this.
//
//   3. A DUPLICATE SAYS SO, however it was cleaned up. Three roads lead there
//      and all three now read as a duplicate rather than a dropout:
//        - Find Duplicates (85) — a `merged` entry. It now carries the name it
//          absorbed (Payload `absorbedName`), because the vanished line is
//          under THAT spelling and the entry is under the survivor's.
//        - Delete Row in the change panel (99a), Review & Edit's remove (99v),
//          the Remove sweep (83) — a `removed` entry: "an entry made in error".
//        - A plain cancellation whose reason mentions a duplicate (what
//          happened on Dec 10) — still a `cancelled` entry, but read as one.
//
//   4. CHEAP, AND ONLY WHEN THERE IS NEWS. The ledger is read only when some
//      leader's diff is non-empty, and then only its last
//      ROSTER_REASON_TAIL_ROWS rows with one ranged read, plus whatever this
//      execution has composed and not yet flushed (99k's buffer). Entries older
//      than ROSTER_REASON_LOOKBACK_DAYS are ignored: an alert reports what
//      moved since the last one, and a reason from a fortnight ago is about a
//      different change.
//
//   5. NEVER THROWS. This decorates an email that is worth sending without
//      it. Any failure leaves every line reason-less and the alert goes out.
//
// Numbered 99zzr for the usual reason — never renumber, and this landed last.
// Behavior plus self-contained constants; everything it reaches for (99k's
// readers and vocabulary, 66's keys, 07's dates, 46's program key) it reads at
// CALL time.
// ============================================================================

/** How far back a ledger entry may be and still explain a line. See rule 4. */
const ROSTER_REASON_LOOKBACK_DAYS = 14;

/** How many ledger rows, counted from the bottom, one alert pass reads. See rule 4. */
const ROSTER_REASON_TAIL_ROWS = 4000;

/**
 * A Note that says the row was a duplicate. Read, never copied (rule 2).
 * Deliberately narrow: "duplicate", "dupe", "double entry/sign-up/registration",
 * "signed up twice", "entered twice", "same person".
 */
const ROSTER_REASON_DUPLICATE_PATTERN =
  /\bduplicate|\bdupe\b|\bdouble[\s-]*(entry|sign[\s-]*up|registration)|\b(signed up|entered|registered) twice\b|\bsame person\b/i;

/**
 * Who did it, by ledger Source, as the words after "by"/"at"/"on".
 * A source missing here (`migration`) explains nothing about a person, so a
 * line whose only entry is one of those keeps no reason (rule 1).
 */
const ROSTER_REASON_ACTORS = Object.freeze({
  'import': 'online',
  'all-dates': 'online',
  'cancel-page': 'self-link',
  'door': 'desk',
  'quick-mark': 'desk',
  'change-panel': 'office',
  'sheet-edit': 'office',
  'bulk-list': 'office',
  'dedupe': 'office',
  'remove-sweep': 'office',
  'delete-sessions': 'office',
  'restore-from-copy': 'office',
  'triage-move': 'office',
  'relocate': 'office',
  'member-merge': 'office',
  'club': 'club',
  'leader-sheet': 'leader',
  'leader-page': 'leader'
});


// --- reading the ledger's recent tail ---------------------------------------

/**
 * The ledger entries from the last ROSTER_REASON_LOOKBACK_DAYS, oldest first,
 * each with its position so ties sort in sheet order. Includes this
 * execution's unflushed buffer (99k), which is newer than anything on the tab.
 *
 * One read of the header and one ranged read of the tail — never
 * getDataRange() on a tab that only grows.
 */
function readRecentLedgerEntriesForReasons_(now) {
  const since = new Date((now || new Date()).getTime() - ROSTER_REASON_LOOKBACK_DAYS * 86400000);
  const out = [];
  const seen = {};
  const keep = entry => {
    if (!entry || !entry.kind) return;
    if (entry.entryId && seen[entry.entryId]) return;
    const at = entry.entryAt instanceof Date ? entry.entryAt : coerceDate(entry.entryAt);
    if (!at || at.getTime() < since.getTime()) return;
    if (entry.entryId) seen[entry.entryId] = true;
    out.push({ entry, at: at.getTime(), seq: out.length });
  };

  const sheet = registrationLedgerSheet(false);
  if (sheet) {
    const lastRow = sheet.getLastRow();
    const lastCol = sheet.getLastColumn();
    if (lastRow >= 2 && lastCol >= 1) {
      const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(cell => normalizeHeaderText(cell));
      const first = Math.max(2, lastRow - ROSTER_REASON_TAIL_ROWS + 1);
      const values = sheet.getRange(first, 1, lastRow - first + 1, lastCol).getValues();
      values.forEach(row => keep(ledgerRowToEntry(row, headers)));
    }
  }

  // Composed this execution and not yet on the tab. Same scope as 99k's `let`.
  const pending = (typeof __ledgerBuffer !== 'undefined' && Array.isArray(__ledgerBuffer)) ? __ledgerBuffer : [];
  pending.forEach(keep);

  out.sort((a, b) => (a.at - b.at) || (a.seq - b.seq));
  return out;
}


// --- matching entries to alert lines ----------------------------------------

/** eventId -> { programKey, dateKey, title, location } over every session row in hand. */
function rosterReasonSessionIndex_(sessionRows) {
  const map = getIndexMap(HEADERS.All_Program_Sessions);
  const out = {};
  (sessionRows || []).forEach(row => {
    const eventId = String(row[map['Event_ID']] || '').trim();
    const date = coerceDate(row[map['Event_Date']]);
    if (!eventId || !date) return;
    const title = String(row[map['Clean_Title']] || '').trim();
    const location = String(row[map['Location']] || '').trim();
    out[eventId] = { programKey: leaderProgramKey(title, location), dateKey: formatDateKey(date), title, location };
  });
  return out;
}

/**
 * The ledger tail, filed under the alert line each entry could explain:
 * `programKey|dateKey|nameKey` -> [{ entry, role, at, seq }], oldest first.
 *
 * ROLE says which side of the change the entry is about:
 *   self      the entry's own session and name (most kinds)
 *   from      a `moved` entry, filed under the session it LEFT (Payload.from)
 *   absorbed  a `merged` entry, filed under the spelling it swallowed
 *   renamed   a `corrected` entry that set Name, filed under the new spelling
 */
function indexLedgerEntriesForReasons_(items, sessions) {
  const index = {};
  const file = (eventId, name, item, role) => {
    const session = sessions[String(eventId || '').trim()];
    const nameKey = normalizeNameKey(name);
    if (!session || !nameKey) return;
    const key = `${session.programKey}|${session.dateKey}|${nameKey}`;
    (index[key] = index[key] || []).push({ entry: item.entry, at: item.at, seq: item.seq, role });
  };
  (items || []).forEach(item => {
    const e = item.entry;
    const payload = e.payload || {};
    file(e.eventId, e.name, item, 'self');
    if (e.kind === 'moved' && payload.from) file(payload.from, e.name, item, 'from');
    if (e.kind === 'merged' && payload.absorbedName) file(e.eventId, payload.absorbedName, item, 'absorbed');
    if (e.kind === 'corrected' && payload.Name &&
        normalizeNameKey(payload.Name) !== normalizeNameKey(e.name)) {
      file(e.eventId, payload.Name, item, 'renamed');
    }
  });
  return index;
}

/** Does this Note say the row was a duplicate? Read only — never shown (rule 2). */
function rosterReasonNoteSaysDuplicate_(note) {
  return ROSTER_REASON_DUPLICATE_PATTERN.test(String(note || ''));
}

/**
 * Is this candidate one that can bear on this kind of change at all?
 * Attendance marks and other corrections are `corrected` entries that say
 * nothing about a roster line, so they are skipped rather than allowed to be
 * "the latest entry" and hide the one that matters.
 */
function rosterReasonCandidateBears_(change, c) {
  const kind = c.entry.kind;
  const payload = c.entry.payload || {};
  if (change.kind === 'party') {
    if (c.role !== 'self') return false;
    if (kind === 'corrected') return payload.Party_Size !== undefined;
    return kind === 'registered' || kind === 'merged';
  }
  if (kind === 'corrected') {
    if (c.role === 'renamed') return true;
    // The OLD spelling's side of a rename: the line that vanished is the same
    // person, now under another name (a member merge, 99zzt). Without this the
    // leader reads it as a dropout, which is the Marge email again.
    return change.kind === 'left' && c.role === 'self' && !!payload.Name &&
      normalizeNameKey(payload.Name) !== normalizeNameKey(c.entry.name);
  }
  return true;
}

/** A short date for a reason ("Tue, Jan 12"). */
function rosterReasonDateLabel_(dateKey) {
  const date = dateKey ? parseDateKey(dateKey) : null;
  return date ? Utilities.formatDate(date, TIMEZONE, 'EEE, MMM d') : '';
}

/** Where a move went to or came from, said relative to the line's own program. */
function rosterReasonOtherSession_(otherEventId, sessions, programKey) {
  const other = sessions[String(otherEventId || '').trim()];
  if (!other) return '';
  const date = rosterReasonDateLabel_(other.dateKey);
  if (other.programKey === programKey) return date;
  return `${other.title}${other.location ? ` (${other.location})` : ''}${date ? `, ${date}` : ''}`;
}

/**
 * The words for one change, given the entry that explains it — or '' when the
 * entry does not explain THIS change (rule 1).
 */
function rosterReasonWords_(change, c, sessions, programKey) {
  const e = c.entry;
  const actor = ROSTER_REASON_ACTORS[e.source];
  const payload = e.payload || {};
  const duplicateNote = rosterReasonNoteSaysDuplicate_(e.note);

  if (change.kind === 'joined') {
    if (c.role === 'renamed') return 'name spelling corrected by the office';
    if (c.role !== 'self') return '';
    if (e.kind === 'moved') {
      if (e.source === 'relocate') return 'moved here when the class changed buildings';
      const from = rosterReasonOtherSession_(payload.from, sessions, programKey);
      return from ? `moved here from ${from}` : 'moved here from another date';
    }
    if (e.kind !== 'registered' && e.kind !== 'waitlisted') return '';
    switch (actor) {
      case 'online': return 'signed up online';
      case 'desk': return 'added at the front desk';
      case 'office': return e.source === 'restore-from-copy' ? 'put back by the office' : 'added by the office';
      case 'club': return 'added to the club list';
      case 'leader': return 'added on the leader sign-up sheet';
      default: return '';
    }
  }

  if (change.kind === 'left') {
    if (c.role === 'absorbed') {
      const kept = titleCaseLeaderAlertName(normalizeNameKey(e.name));
      return kept ? `duplicate of ${kept}'s sign-up, merged by the office; not a cancellation`
        : 'duplicate sign-up merged by the office; not a cancellation';
    }
    if (c.role === 'from') {
      if (e.source === 'relocate') return 'moved with the class to another building';
      const to = rosterReasonOtherSession_(e.eventId, sessions, programKey);
      return to ? `moved to ${to}` : 'moved to another date';
    }
    if (c.role !== 'self') return '';
    if (e.kind === 'corrected' && payload.Name) {
      const now = titleCaseLeaderAlertName(normalizeNameKey(payload.Name));
      return now ? `same person, now listed as ${now}; not a cancellation`
        : 'same person, name spelling corrected by the office; not a cancellation';
    }
    if (e.kind === 'superseded') return 'replaced by a newer sign-up from the same person';
    if (e.kind !== 'removed') return '';
    if (duplicateNote) return 'duplicate sign-up removed by the office; not a cancellation';
    if (e.source === 'delete-sessions') return "the office cleared this session's sign-ups";
    if (e.source === 'triage-move') return 'a leftover copy cleared by the office';
    return actor === 'office' ? 'removed by the office as an entry made in error; not a cancellation' : '';
  }

  if (change.kind === 'status') {
    if (c.role !== 'self') return '';
    if (change.to === 'C') {
      if (e.kind !== 'cancelled') return '';
      if (duplicateNote) return 'duplicate sign-up removed by the office; not a real cancellation';
      switch (actor) {
        case 'self-link': return 'cancelled by the registrant with their own cancel link';
        case 'desk': return 'cancelled at the front desk';
        case 'office': return 'cancelled by the office';
        case 'club': return 'taken off the club list by the office';
        case 'leader': return 'cancelled on the leader sign-up sheet';
        default: return '';
      }
    }
    if (change.to === 'A') {
      if (e.kind === 'registered' && actor === 'online') return 'signed up again online';
      if (e.kind !== 'reactivated') return '';
      const what = change.from === 'W' ? 'given a place off the waitlist' : 'put back on after a cancellation';
      switch (actor) {
        case 'desk': return `${what} at the front desk`;
        case 'office': return `${what} by the office`;
        case 'leader': return `${what} on the leader sign-up sheet`;
        case 'online': return change.from === 'C' ? 'signed up again online' : '';
        default: return '';
      }
    }
    if (change.to === 'W') {
      if (e.kind === 'registered' && actor === 'online') return 'signed up again online';
      if (e.kind !== 'waitlisted') return '';
      switch (actor) {
        case 'online': return 'signed up again online';
        case 'desk': return 'put on the waitlist at the front desk';
        case 'office': return 'put on the waitlist by the office';
        case 'leader': return 'put on the waitlist on the leader sign-up sheet';
        default: return '';
      }
    }
    return '';
  }

  if (change.kind === 'party') {
    if (e.kind === 'registered' || (e.kind === 'corrected' && actor === 'online')) {
      return actor === 'online' ? 'updated on a newer online sign-up' : '';
    }
    if (e.kind === 'merged') return 'two sign-ups for the same person combined by the office';
    if (e.kind !== 'corrected') return '';
    switch (actor) {
      case 'desk': return 'changed at the front desk';
      case 'office': return 'changed by the office';
      case 'leader': return 'changed on the leader sign-up sheet';
      default: return '';
    }
  }
  return '';
}

/**
 * The reason for one alert line, or '' when nothing in the ledger says.
 * Takes the LATEST entry that bears on this kind of change and asks whether it
 * explains it; an older entry is never reached for (rule 1).
 */
function rosterReasonForChange_(change, programKey, index, sessions) {
  const key = `${programKey}|${change.dateKey}|${normalizeNameKey(change.name)}`;
  const candidates = (index[key] || []).filter(c => rosterReasonCandidateBears_(change, c));
  if (!candidates.length) return '';
  candidates.sort((a, b) => (a.at - b.at) || (a.seq - b.seq));
  return rosterReasonWords_(change, candidates[candidates.length - 1], sessions, programKey);
}


// --- the one call 66 makes --------------------------------------------------

/**
 * Sets `reason` on every change in `diffs` that the ledger explains.
 *
 * `diffs` is 66's { "programKey\u0000email": [change, ...] }. Changes are
 * shared objects, so a program diffed for two leaders is explained once.
 * Reads the ledger only when there is at least one change. Never throws
 * (rule 5). Returns how many lines got a reason.
 */
function attachLeaderAlertReasons(diffs, sessionRows) {
  try {
    const keys = Object.keys(diffs || {}).filter(k => (diffs[k] || []).length > 0);
    if (!keys.length) return 0;
    const sessions = rosterReasonSessionIndex_(sessionRows);
    const index = indexLedgerEntriesForReasons_(readRecentLedgerEntriesForReasons_(new Date()), sessions);
    let explained = 0;
    keys.forEach(k => {
      const programKey = k.split('\u0000')[0];
      diffs[k].forEach(change => {
        if (change.reason !== undefined) return;
        change.reason = rosterReasonForChange_(change, programKey, index, sessions);
        if (change.reason) explained++;
      });
    });
    return explained;
  } catch (err) {
    log(`⚠️ Roster alerts: could not work out reasons (${err}) — sending without them.`);
    return 0;
  }
}
