// ============================================================================
// 9d. ROSTER-CHANGE ALERTS  (telling a program leader what moved)
// ============================================================================
//
// THE PROBLEM. A leader has a live sign-up sheet (section 9b) and it is always
// right, which is exactly why nobody opens it. Somebody cancels on Tuesday for
// Thursday's class and the sheet quietly stops listing them; the leader finds
// out by setting out one chair too many. The sheet answers "who is coming?"
// perfectly and cannot answer "what changed since I last looked?" at all —
// and that second question is the only one worth interrupting somebody for.
//
// So this pass diffs each program's roster against the last one it saw and
// mails the difference. Nothing else. A sync where nobody signed up and nobody
// cancelled sends no mail, which is the only way an alert like this stays
// worth reading.
//
// IT COSTS NO NEW TRIGGER, for the same reason section 9b does not: it rides
// the hourly registration sync, at the very end, on a settled picture.
//
// ------------------------------------------------------------------ THE DIFF
//
// The snapshot is a map per program of "who was on this roster, and how" —
// keyed by DATE AND NAME, valued by a status letter and a party size. Three
// things fall out of that shape, and all three are the reason for it:
//
//   1. A REMOVED PERSON IS STILL NAMED. The key is the name, so a leader is
//      told "Mary Ray cancelled" rather than "one registration disappeared".
//      A snapshot keyed by an opaque row id could not say who left.
//
//   2. AGEING OUT IS NOT LEAVING, and this is the failure the whole design is
//      arranged around. The roster only covers a window; every day, the
//      sessions that fall off the back of it stop being in the snapshot. Keyed
//      by date, a vanished entry can be checked against the window before it
//      is reported, so last month's class rolling out of range is silence
//      rather than "nine people dropped out".
//
//   3. IT STAYS SMALL. Names and dates compress to about thirty characters an
//      entry, and only programs with a leader who ASKED for alerts are tracked
//      at all — usually a handful, never the whole workbook.
//
// The one thing this shape gives up is telling two people with the same name
// in one class on one day apart. That merges two lines of an email into one.
// It is the right trade against every alternative that made removals anonymous.
//
// ------------------------------------------------------------ THE FIRST RUN
//
// A program with NO stored snapshot sends nothing, and records one. Every
// other reading of "no previous state" is wrong in the same expensive way: the
// first sync after this feature ships, or after a leader ticks the box, would
// mail them their entire roster as forty new registrations. A baseline is not
// news.
//
// ------------------------------------------------------ AND IF THE MAIL FAILS
//
// A leader's snapshot advances only once THEIR email is actually away. A send
// that fails leaves that leader's old snapshot in place, so the next run
// reports those changes again along with anything newer — late, but not lost.
// The alternative loses the one thing this feature exists to deliver, silently.
//
// THE SNAPSHOT IS PER LEADER AND NOT PER PROGRAM, and that is a repair rather
// than a preference. It was one snapshot per program, advanced only when
// NOBODY was still owed its changes — so a program with two leaders, one of
// whom could not be emailed, kept its old snapshot and sent the leader who
// COULD be emailed the identical diff again on the next sync. The file said so
// itself and called the cost "one duplicate email"; that reasoning holds only
// while the blocker clears within the hour. On 2026-09-11 one leader had
// "6 change(s) across Computer Tech Support" three times and another "7
// change(s) across Low Cost Wills" four times — the same count every time,
// which is what an un-advanced snapshot looks like from an inbox.
//
// ------------------------------------------------ AND NOT AGAIN UNTIL TOMORROW
//
// "Nothing went out, so try again on the next sync" is right about quiet hours
// and about the per-run cap, and catastrophic about the two holds that last a
// day: the mail quota, and a message notification test mode has diverted to
// the office. This pass ran hourly against both, rebuilding the same diff,
// re-spending a real message on the same rehearsal, and filing another
// held-back line every time — 25 for one leader on 2026-09-21, 29 on the day
// before. `76` now says WHICH hold it was (`retry`), and a day-long one stops
// this pass until the date changes. Nothing is lost by that: the snapshot is
// still un-advanced, so tomorrow's first sync says everything today's would.
// ============================================================================

/** Where the per-leader roster snapshots live. Chunked: see writeChunkedScriptProperty(). */
const LEADER_ALERT_STATE_PROP_KEY = 'PROGRAM_LEADER_ROSTER_STATE_V2';

/** The V1 blob — one roster per PROGRAM — read once and carried across. See readLegacyProgramLeaderNotifyState_(). */
const LEADER_ALERT_STATE_LEGACY_PROP_KEY = 'PROGRAM_LEADER_ROSTER_STATE_V1';

/** What these two passes call themselves to recordDayLongMailHold() (`76`). */
const LEADER_ALERT_MAIL_PASS = 'leaderRosterAlerts';
const LEADER_DIGEST_MAIL_PASS = 'leaderRosterDigests';
const LEADER_ALERT_STATE_CHUNK_CHARS = 8000;

/**
 * How many chunks the snapshot may occupy — about 320KB, against a 500KB
 * Script Properties budget shared with every other registry in this project.
 * Reaching it means something has gone wrong upstream (a window that stopped
 * bounding, a program with thousands of rows), and the store refusing an
 * oversized blob is better than it evicting somebody else's.
 */
const LEADER_ALERT_STATE_MAX_CHUNKS = 40;

/**
 * The window a roster change is worth an email about.
 *
 * FORWARD ONLY, unlike the sheet's own 14-day look-back. The sheet exists to
 * be marked up after the fact; an alert exists to change what somebody does
 * next, and nobody can act on a cancellation for a class that has already
 * happened. Today is included because a cancellation for this afternoon is the
 * single most useful message this feature sends.
 */
const LEADER_ALERT_BACK_DAYS = 0;
const LEADER_ALERT_FORWARD_DAYS = 60;

/**
 * The most alerts one run will send.
 *
 * MailApp allows 100 messages a day on a consumer account and 1500 on
 * Workspace, and this pass runs hourly. A quiet sync sends nothing at all, so
 * the realistic load is far below either — but "realistic" is not a guarantee,
 * and the day a bulk import touches every roster at once is the day this
 * would spend the whole quota in one execution and take the workbook's other
 * mail down with it. Whatever is skipped keeps its old snapshot and goes out
 * on the next pass.
 */
const LEADER_ALERT_MAX_EMAILS_PER_RUN = 25;

/**
 * The floor this pass will not dig the day's mail quota below — the `reserve`
 * sendRationedEmail() is given (section 9f).
 *
 * HALF THE CONSUMER ALLOWANCE, and deliberately not the same number as
 * REMINDER_QUOTA_RESERVE, because THIS PASS RUNS FIRST: the registration
 * import calls it and then, twenty lines later, calls the reminder pass in
 * the same execution off the same hundred messages. A roster alert says
 * something changed and is worth reading tomorrow if it has to wait; a
 * reminder names the time somebody is expected somewhere and is worth
 * nothing at all the day after. So the pass that goes first stops well short
 * and leaves the rest for the one that follows — whatever is held back here
 * keeps its old snapshot and goes out on the next sync.
 *
 * On a Workspace account (1500 a day) neither number is ever reached.
 */
const LEADER_ALERT_QUOTA_RESERVE = 50;

/** How many changed lines one program contributes before the email summarizes instead. */
const LEADER_ALERT_MAX_LINES_PER_PROGRAM = 40;

/** Program_Status, as one character. Anything else — including blank — reads as Active. */
const LEADER_ALERT_STATUS_CODES = { Active: 'A', Waitlisted: 'W', Cancelled: 'C' };

/** ...and back to the words a person reads. */
const LEADER_ALERT_STATUS_WORDS = { A: 'Active', W: 'Waitlisted', C: 'Cancelled' };


// --- the stored snapshot -----------------------------------------------------

let __leaderAlertStateCache = null;

/**
 * { programs: { programKey: { at: iso, leaders: { email: { "dateKey|name": "A2" } } } } }
 *
 * ONE BASELINE PER LEADER PER PROGRAM — see THE SNAPSHOT IS PER LEADER in the
 * section header for the duplicate-email loop that shape exists to close.
 *
 * `at` is when an alert last went out for that program, and it is what the
 * Program_Leaders tab's Last_Notified column renders — kept here rather than
 * written onto the tab so that the tab stays a thing staff type into and this
 * stays the only writer of the state it reports.
 */
function readProgramLeaderNotifyState() {
  if (__leaderAlertStateCache) return __leaderAlertStateCache;
  const raw = readChunkedScriptProperty(LEADER_ALERT_STATE_PROP_KEY);
  let parsed = null;
  try {
    parsed = raw ? JSON.parse(raw) : null;
  } catch (err) {
    // Unreadable is treated as ABSENT, which makes every program look like a
    // first run: one quiet pass that re-baselines instead of one mail-out
    // claiming the whole roster just arrived.
    log(`⚠️ The program leader alert state could not be parsed (${err}) — starting a fresh baseline.`);
  }
  if (!parsed || !parsed.programs) parsed = readLegacyProgramLeaderNotifyState_();
  __leaderAlertStateCache = (parsed && parsed.programs) ? parsed : { programs: {} };
  return __leaderAlertStateCache;
}

/**
 * The V1 state — one roster per PROGRAM — lifted into the per-leader shape.
 *
 * A stored shape that changed takes a new key rather than a silent
 * reinterpretation of the old one, so the old blob is read once, converted,
 * and left where it is; the first V2 write is what supersedes it. A program's
 * one old roster becomes the `''` baseline, which leaderAlertBaselineFor()
 * hands to every leader of that program who has none of their own — so the
 * sync after this ships diffs against exactly what the sync before it
 * recorded, and nobody is mailed a roster they already have. Reading it as a
 * first run instead would mail every leader their whole roster as new
 * arrivals, which is THE FIRST RUN's failure wearing the migration's hat.
 */
function readLegacyProgramLeaderNotifyState_() {
  const raw = readChunkedScriptProperty(LEADER_ALERT_STATE_LEGACY_PROP_KEY);
  if (!raw) return null;
  let old = null;
  try {
    old = JSON.parse(raw);
  } catch (err) {
    log(`⚠️ The old program leader alert state could not be parsed (${err}) — starting a fresh baseline.`);
    return null;
  }
  if (!old || !old.programs) return null;
  const state = { programs: {} };
  Object.keys(old.programs).forEach(key => {
    const stored = old.programs[key] || {};
    if (!stored.roster) return;
    state.programs[key] = { at: stored.at || '', leaders: { '': stored.roster } };
  });
  log(`Carried ${Object.keys(state.programs).length} roster baseline(s) onto the per-leader state.`);
  return state;
}

/**
 * What this leader was last told about this program, or null for a first sight.
 *
 * The `''` entry is the shared baseline the V1 carry-over left behind: a
 * leader with no baseline of their own inherits it, which is what keeps the
 * upgrade quiet. Once every leader of a program has been told once, nothing
 * reads it again.
 */
function leaderAlertBaselineFor(stored, email) {
  if (!stored || !stored.leaders) return null;
  const own = stored.leaders[String(email || '').toLowerCase()];
  if (own) return own;
  return stored.leaders[''] || null;
}

/**
 * The one key in a stored baseline that is not a roster line: the last date
 * the window reached when this baseline was written. No `|` in it, so it can
 * never collide with a `dateKey|name` entry. See AGEING IN in the diff.
 */
const LEADER_ALERT_SEEN_THROUGH_KEY = '~seen_through';

/** True for a `dateKey|name` roster line, false for the bookkeeping key above. */
function isLeaderAlertEntryKey_(key) {
  return String(key || '').indexOf('|') !== -1;
}

/**
 * Records what this leader has now been told — and how far forward the window
 * reached when they were told it, so the next diff can tell a date that has
 * just come into range from people who have just signed up for it.
 */
function setLeaderAlertBaseline(state, key, email, roster, stamp) {
  const stored = state.programs[key] || { at: '', leaders: {} };
  if (!stored.leaders) stored.leaders = {};
  const baseline = Object.assign({}, roster || {});
  baseline[LEADER_ALERT_SEEN_THROUGH_KEY] = leaderAlertWindow().to;
  stored.leaders[String(email || '').toLowerCase()] = baseline;
  if (stamp) stored.at = stamp;
  state.programs[key] = stored;
}

/**
 * The one line both passes below open with: has this pass already stopped for
 * the day? Stopping BEFORE the rosters are built is deliberate — the expensive
 * half of either pass is the diff, and there is nothing it could do with it.
 */
function leaderMailHeldForToday(pass, what) {
  if (!dayLongMailHoldInEffect(pass)) return false;
  log(`\u23f8\ufe0f ${what}: held for the rest of today — see WHICH HOLD in 76_rationed_mailer.gs.`);
  return true;
}

/**
 * A hold that lasts the day, told to the office ONCE.
 *
 * Once, and not once per run, is the point: the digest carried twenty-five
 * identical held-back lines on 2026-09-21 because every hourly pass filed its
 * own. `who` is named because "which leader missed out?" is the only thing
 * anybody reading it can act on.
 */
function noteLeaderMailDayHold(pass, what, outcome, who) {
  if (!recordDayLongMailHold(pass)) return;
  const why = outcome.retry === 'diverted'
    ? 'notification test mode diverted a copy to the office, and a rehearsal repeated every hour ' +
      'is not a rehearsal — it is the day\'s mail allowance'
    : 'the day\'s email quota is spent';
  noteForAdmin(`${what} held until tomorrow`,
    `${what} stopped for the rest of today because ${why} (first affected: ${who || 'a program leader'}). ` +
    `Nothing is lost — nothing has been recorded as sent, so tomorrow's first sync says everything ` +
    `today's would have. Later syncs today will not try again, which is what stops this filling the digest.`);
}

function writeProgramLeaderNotifyState(state) {
  __leaderAlertStateCache = state;
  return writeChunkedScriptProperty(LEADER_ALERT_STATE_PROP_KEY, JSON.stringify(state),
    LEADER_ALERT_STATE_CHUNK_CHARS, LEADER_ALERT_STATE_MAX_CHUNKS);
}

/** One roster line's identity within its program: the date it is for, and who. See THE DIFF. */
function leaderAlertEntryKey(dateKey, name) {
  return `${dateKey}|${normalizeNameKey(name)}`;
}

/** Program_Status as the one character the snapshot stores. */
function leaderAlertStatusCode(status) {
  const text = String(status === null || status === undefined ? '' : status).trim();
  return LEADER_ALERT_STATUS_CODES[text] || 'A';
}

/**
 * One roster line's stored value: status code, then party size.
 *
 * The party size is in here because "Jane is now bringing three" is a change a
 * leader sets out chairs for, and a diff that only watched arrivals and
 * statuses would call that no change at all.
 */
function leaderAlertEntryValue(statusCode, partySize) {
  const size = Number(partySize);
  return `${statusCode}${size > 1 ? size : ''}`;
}

function leaderAlertValueParts(value) {
  const text = String(value || '');
  const size = Number(text.substring(1));
  return { code: text.substring(0, 1) || 'A', partySize: size > 1 ? size : 1 };
}


// --- building the current picture --------------------------------------------

/**
 * { programKey: { dateKey|name: value } } for the programs named, over the
 * alert window.
 *
 * Built from the rows the sync already has in hand — the same two tables
 * section 9b's push reads — so this costs no extra read of anything.
 *
 * Superseded rows are left out, exactly as they are left off the shared sheet:
 * a registration a later submission replaced is bookkeeping, and reporting one
 * as an arrival and its replacement as another would double every correction.
 */
function buildLeaderAlertRosters(sessionRows, registrantRows, programKeys) {
  const wanted = {};
  (programKeys || []).forEach(key => { wanted[key] = true; });
  const rosters = {};
  Object.keys(wanted).forEach(key => { rosters[key] = {}; });
  if (Object.keys(wanted).length === 0) return rosters;

  const sessionMap = getIndexMap(HEADERS.All_Program_Sessions);
  const window = leaderAlertWindow();

  // Event_ID -> the program it belongs to, and the date it is on. By ID rather
  // than by the Event text on a registrant row, for the same reason the push
  // does it: a renamed program's older registrant rows still carry the old
  // title, and the session table is what knows the current one.
  const sessionByEventId = {};
  (sessionRows || []).forEach(row => {
    const eventId = String(row[sessionMap['Event_ID']] || '').trim();
    const date = coerceDate(row[sessionMap['Event_Date']]);
    if (!eventId || !date) return;
    const dateKey = formatDateKey(date);
    if (dateKey < window.from || dateKey > window.to) return;
    const programKey = leaderProgramKey(row[sessionMap['Clean_Title']], row[sessionMap['Location']]);
    if (!wanted[programKey]) return;
    sessionByEventId[eventId] = { programKey, dateKey };
  });

  const map = getIndexMap(HEADERS.All_Registrants);
  (registrantRows || []).forEach(row => {
    const session = sessionByEventId[String(row[map['Event_ID']] || '').trim()];
    if (!session) return;
    const status = String(row[map['Program_Status']] || '').trim();
    if (status === 'Superseded') return;
    const name = String(row[map['Name']] || '').trim();
    if (!name) return;
    rosters[session.programKey][leaderAlertEntryKey(session.dateKey, name)] =
      leaderAlertEntryValue(leaderAlertStatusCode(status), row[map['Party_Size']]);
  });

  return rosters;
}

/** The date range an alert is worth sending about. See LEADER_ALERT_FORWARD_DAYS. */
function leaderAlertWindow() {
  const today = parseDateKey(formatDateKey(new Date()));
  return {
    from: formatDateKey(new Date(today.getTime() - LEADER_ALERT_BACK_DAYS * 86400000)),
    to: formatDateKey(new Date(today.getTime() + LEADER_ALERT_FORWARD_DAYS * 86400000))
  };
}


// --- the diff ----------------------------------------------------------------

/**
 * What moved between two rosters, as a list of changes ready to be written into
 * an email.
 *
 * Each change is { kind, dateKey, name, from, to, partySize, wasPartySize }
 * where kind is 'joined' | 'left' | 'status' | 'party'.
 *
 * A vanished entry whose date is OUTSIDE the window is dropped rather than
 * reported: it aged out of the roster, it did not leave it. This is the
 * failure the snapshot's key shape exists to make checkable — see THE DIFF in
 * the section header.
 *
 * AGEING IN IS NOT JOINING, and it is the same failure at the other end. Every
 * morning one more date comes into the 60-day window, and everybody already
 * on it is absent from yesterday's baseline. On 2026-12-11 Tue Feb 9 came into
 * range for T'ai Chi with Commitment and its leader was told "+ Margaret Marian
 * — signed up" about a duplicate the office had cancelled the day before (the
 * eighteen real names on that date were waitlisted, so the shared-waitlist
 * filter happened to hide them). So a new entry on a date past the baseline's
 * LEADER_ALERT_SEEN_THROUGH_KEY is part of the new baseline, not news. A
 * baseline written before that key existed has no such date and is diffed as
 * it always was; the next write gives it one.
 *
 * AND A CANCELLED LINE IS NOBODY ARRIVING OR LEAVING. A new entry that is
 * already Cancelled has no chair to set out, and a cancelled entry that
 * vanishes (the office deleting it) was already reported as cancelled when it
 * happened. Either one read as "+ X — signed up" or "- X — no longer on the
 * roster", which is the opposite of the truth in the first case.
 */
function diffLeaderAlertRosters(previous, current, window) {
  const changes = [];
  const before = previous || {};
  const after = current || {};

  const seenThrough = String(before[LEADER_ALERT_SEEN_THROUGH_KEY] || '');

  Object.keys(after).forEach(entryKey => {
    if (!isLeaderAlertEntryKey_(entryKey)) return;
    const now = leaderAlertValueParts(after[entryKey]);
    const name = entryKey.substring(entryKey.indexOf('|') + 1);
    const dateKey = entryKey.substring(0, entryKey.indexOf('|'));

    if (before[entryKey] === undefined) {
      // Came into the window, not onto the roster. See AGEING IN above.
      if (seenThrough && dateKey > seenThrough) return;
      // Arrived already cancelled: nobody to tell the leader about.
      if (now.code === 'C') return;
      changes.push({ kind: 'joined', dateKey, name, to: now.code, partySize: now.partySize });
      return;
    }
    const was = leaderAlertValueParts(before[entryKey]);
    if (was.code !== now.code) {
      changes.push({ kind: 'status', dateKey, name, from: was.code, to: now.code, partySize: now.partySize });
    } else if (was.partySize !== now.partySize) {
      changes.push({ kind: 'party', dateKey, name, to: now.code, partySize: now.partySize, wasPartySize: was.partySize });
    }
  });

  Object.keys(before).forEach(entryKey => {
    if (!isLeaderAlertEntryKey_(entryKey)) return;
    if (after[entryKey] !== undefined) return;
    const dateKey = entryKey.substring(0, entryKey.indexOf('|'));
    // Aged out of the window, not gone from the roster.
    if (dateKey < window.from || dateKey > window.to) return;
    const was = leaderAlertValueParts(before[entryKey]);
    // Already reported as cancelled when it happened. See above.
    if (was.code === 'C') return;
    changes.push({
      kind: 'left', dateKey,
      name: entryKey.substring(entryKey.indexOf('|') + 1),
      from: was.code, partySize: was.partySize
    });
  });

  // By date, then by what happened, then by name: a leader reads this class by
  // class, and within a class the arrivals and the departures are two different
  // things to do something about.
  const order = { joined: 0, left: 1, status: 2, party: 3 };
  changes.sort((a, b) =>
    a.dateKey.localeCompare(b.dateKey) ||
    (order[a.kind] - order[b.kind]) ||
    a.name.localeCompare(b.name));
  return changes;
}


// --- what the email says -----------------------------------------------------

/**
 * One change, as the line a person reads — with WHY on the end where the
 * ledger says (`change.reason`, set by attachLeaderAlertReasons(), 99zzr).
 * A line with no reason reads exactly as it always has.
 */
function describeLeaderAlertChange(change) {
  const line = describeLeaderAlertChangeWhat_(change);
  const reason = String((change && change.reason) || '').trim();
  return reason ? `${line} (${reason})` : line;
}

/** The what of one change, before any reason. */
function describeLeaderAlertChangeWhat_(change) {
  const party = change.partySize > 1 ? ` (party of ${change.partySize})` : '';
  const name = titleCaseLeaderAlertName(change.name);
  switch (change.kind) {
    case 'joined':
      return change.to === 'W'
        ? `+ ${name}${party} — signed up, on the waitlist`
        : `+ ${name}${party} — signed up`;
    case 'left':
      return `- ${name}${party} — no longer on the roster`;
    case 'status':
      return `~ ${name}${party} — ${LEADER_ALERT_STATUS_WORDS[change.from] || change.from} → ` +
        `${LEADER_ALERT_STATUS_WORDS[change.to] || change.to}`;
    case 'party':
      return `~ ${name} — party of ${change.wasPartySize} → party of ${change.partySize}`;
    default:
      return `~ ${name}`;
  }
}

/**
 * The snapshot key holds a NORMALIZED name (lowercased, spacing collapsed) so
 * that a retyped name still matches its old entry. That is the right key and
 * the wrong thing to put in an email addressed to somebody who knows these
 * people by name, so it is cased back up on the way out.
 *
 * Deliberately simple: this is a display nicety over a key, not a name
 * formatter. "o'brien" comes out "O'brien", which is a small wrongness in a
 * line that also carries the date and what happened — and every rule that
 * fixes it breaks a different name.
 */
function titleCaseLeaderAlertName(name) {
  return String(name || '')
    .split(' ')
    .map(part => (part ? part.charAt(0).toUpperCase() + part.substring(1) : part))
    .join(' ');
}

/**
 * The body of one leader's email: their programs, each session that moved, and
 * what moved on it.
 *
 * `programs` is [{ title, location, changes, url }, ...].
 */
function buildLeaderAlertBody(leader, programs) {
  const lines = [];
  lines.push(leader.name ? `Hello ${leader.name},` : 'Hello,');
  lines.push('');
  lines.push('Here is what has changed on your roster since the last time this ran.');
  lines.push('');

  programs.forEach(program => {
    lines.push(`${program.title} — ${program.location}`);
    lines.push('');

    // Waitlisted people are not on the class list: they are named once, at the
    // foot, with no date, and a person leaving the waitlist is not worth a line.
    const waitlistNames = [];
    const dated = program.changes.filter(change => {
      if (change.to === 'W') {
        const name = titleCaseLeaderAlertName(change.name);
        if (waitlistNames.indexOf(name) === -1) waitlistNames.push(name);
        return false;
      }
      return !(change.kind === 'left' && change.from === 'W');
    });

    let shown = 0;
    let lastDateKey = '';
    dated.forEach(change => {
      if (shown >= LEADER_ALERT_MAX_LINES_PER_PROGRAM) return;
      if (change.dateKey !== lastDateKey) {
        lastDateKey = change.dateKey;
        const date = parseDateKey(change.dateKey);
        lines.push(`  ${date ? formatDateLabel(date) : change.dateKey}`);
      }
      lines.push(`    ${describeLeaderAlertChange(change)}`);
      shown++;
    });
    if (dated.length > shown) {
      // The full picture is one click away and always right; an email that
      // pages through two hundred changes is neither.
      lines.push(`    …and ${dated.length - shown} more change(s).`);
    }
    if (waitlistNames.length) {
      lines.push('');
      lines.push(`  Added to the waitlist: ${waitlistNames.join(', ')}`);
    }

    lines.push('');
    if (program.url) {
      lines.push(`  ${program.urlLabel || 'Your sign-up sheet'}: ${program.url}`);
      if (program.alsoUrl) lines.push(`  Also on the web: ${program.alsoUrl}`);
      lines.push('');
    }
  });

  lines.push('This is sent only when something actually changed, so a quiet week means a quiet inbox.');
  lines.push('To stop these, untick Notify_Roster_Changes on the Program_Leaders tab, or ask the office to.');
  return lines.join('\n');
}

/** The subject line: what moved, and where, without opening the mail. */
function buildLeaderAlertSubject(programs) {
  const total = programs.reduce((sum, p) => sum + p.changes.length, 0);
  const what = `${total} roster change${total === 1 ? '' : 's'}`;
  return programs.length === 1
    ? `${programs[0].title} (${programs[0].location}) — ${what}`
    : `${what} across ${programs.length} of your programs`;
}


// --- the pass itself ---------------------------------------------------------

/**
 * Mails every leader on the "At each registration" channel (see Notify_Timing,
 * 65_program_leaders.gs) whatever moved on their rosters, and records the new
 * baseline for the programs actually told about.
 *
 * A leader on the OTHER channel — "N days before each date" — is left alone
 * here entirely; sendProgramLeaderDaySnapshotDigests() below is their pass,
 * and a program on that channel never gets a snapshot started in
 * state.programs by this function, so switching a leader between the two
 * costs nothing more than the next sync noticing the change.
 *
 * Called at the end of syncRegistrationsInternal(), after the shared sheets
 * have been pushed, on a settled picture. Never throws: this is the last thing
 * a registration import does and it reaches outside the workbook, so a mail
 * problem must not be able to fail a run that imported every registration
 * correctly.
 *
 * Returns how many emails went out.
 */
function notifyProgramLeadersOfRosterChanges(sessionRows, registrantRows) {
  // Keep only the programs each leader wants the DIFF pass for — a leader
  // whose only program is on the day-count channel has nothing for this
  // function to do, and a leader with a foot in both channels is filtered
  // down to just the "each registration" half here.
  const leaders = getProgramLeadersWantingAlerts()
    .map(leader => Object.assign({}, leader,
      { programs: leader.programs.filter(p => !p.timing || p.timing.mode === 'each_change') }))
    .filter(leader => leader.programs.length > 0);
  if (leaders.length === 0) return 0;
  if (leaderMailHeldForToday(LEADER_ALERT_MAIL_PASS, 'Roster alerts')) return 0;

  const state = readProgramLeaderNotifyState();
  const programKeys = [];
  leaders.forEach(leader => leader.programs.forEach(program => {
    if (programKeys.indexOf(program.key) === -1) programKeys.push(program.key);
  }));

  const rosters = buildLeaderAlertRosters(sessionRows, registrantRows, programKeys);
  const window = leaderAlertWindow();
  const registry = getProgramLeaderSheetRegistry();
  const stamp = new Date().toISOString();
  const diffKeyFor = (program, leader) => `${program.key}\u0000${leader.email.toLowerCase()}`;

  // ONE DIFF PER LEADER PER PROGRAM, against that leader's own baseline. A
  // program with two leaders is diffed twice and they may legitimately differ
  // — one of them was told an hour ago and the other has been unreachable
  // since Tuesday — which is exactly the difference the old per-program
  // snapshot could not hold, and the reason it re-sent.
  const diffs = {};
  let baselined = 0;
  leaders.forEach(leader => leader.programs.forEach(program => {
    const diffKey = diffKeyFor(program, leader);
    if (diffs[diffKey] !== undefined) return;
    const baseline = leaderAlertBaselineFor(state.programs[program.key], leader.email);
    if (!baseline) {
      // FIRST SIGHT OF THIS PROGRAM FOR THIS LEADER. Record it and say nothing
      // — see THE FIRST RUN. Written immediately rather than with the sends
      // below, because there is no email whose success it should wait on.
      setLeaderAlertBaseline(state, program.key, leader.email, rosters[program.key] || {}, '');
      diffs[diffKey] = [];
      baselined++;
      return;
    }
    diffs[diffKey] = diffLeaderAlertRosters(baseline, rosters[program.key] || {}, window);
  }));

  // WHY each line changed, from the registration ledger (99zzr): a duplicate
  // cleaned up by the office must not read as somebody dropping out. Reads the
  // ledger only when there is something to explain, and never throws — a line
  // the ledger cannot explain keeps the words it always had.
  attachLeaderAlertReasons(diffs, sessionRows);

  // A program on a SHARED waitlist whose digest is on (99zzq) has its waitlist
  // told once a day in a list of its own, so its waitlist lines are left out
  // here — the leader would otherwise hear about every one of them twice. A
  // program left with nothing else to say is not mailed at all.
  const sharedWaitlistKeys = sharedWaitlistDigestProgramKeys_(sessionRows);

  let sent = 0;
  let paused = 0;
  let stoppedForToday = false;
  const skipped = [];

  leaders.forEach(leader => {
    if (stoppedForToday) return;
    const programs = [];
    leader.programs.forEach(program => {
      let changes = diffs[diffKeyFor(program, leader)];
      if (!changes || changes.length === 0) return;
      if (sharedWaitlistKeys[program.key]) changes = changes.filter(c => !isSharedWaitlistChange_(c));
      if (changes.length === 0) return;
      // The registry's spelling wins where there IS a shared sheet — that is
      // the title the leader sees on the file the email links to, and the two
      // disagreeing would read as two different classes.
      const entry = registry[program.key] || {};
      // The program's sign-up sheet — the one roster since the web roster
      // page (99zn) was retired.
      const link = leaderSheetEmailLink_(entry);
      programs.push({
        key: program.key,
        title: entry.title || program.title,
        location: entry.location || program.location,
        url: link.url,
        urlLabel: link.label,
        alsoUrl: link.alsoUrl,
        changes
      });
    });
    if (programs.length === 0) return;

    if (sent >= LEADER_ALERT_MAX_EMAILS_PER_RUN) {
      // The per-run cap, unlike the two day-long holds, clears in an hour:
      // this leader's baselines stay put and the next sync picks them up.
      skipped.push(leader.email);
      return;
    }

    // The quota, the send itself and the refused-address rule are section
    // 9f's — this pass decides only WHO is written to, what the message says,
    // and how much of a scarce quota it may spend (`reserve`).
    //
    // NO OFFICE BCC any more: a busy afternoon put a copy of every leader's
    // alert in the office inbox, and the office now reads one line per alert
    // in the 10am digest instead (see 88_office_daily_digest.gs), spooled
    // below once the leader's copy is away. A send costs one message rather
    // than one plus the office table, which is the whole of why this pass's
    // reserve buys more alerts than it used to.
    const outcome = sendRationedEmail({
      to: leader.email,
      subject: buildLeaderAlertSubject(programs),
      body: buildLeaderAlertBody(leader, programs),
      reserve: LEADER_ALERT_QUOTA_RESERVE
    });

    if (outcome.status === 'sent') {
      sent++;
      programs.forEach(program => {
        setLeaderAlertBaseline(state, program.key, leader.email, rosters[program.key] || {}, stamp);
      });
      const changeCount = programs.reduce((sum, p) => sum + p.changes.length, 0);
      log(`Roster alert sent to ${leader.email} — ${programs.length} program(s), ` +
        `${changeCount} change(s).`);
      // One line for tomorrow morning, in place of the copy the office used to
      // be BCC'd on. The programs are named because "which class?" is the first
      // thing anybody reading it asks.
      spoolOfficeNote('Roster change alerts sent to leaders',
        `${leader.email} — ${changeCount} change(s) across ` +
        `${programs.map(p => p.title).join(', ')}`);
      return;
    }

    // PAUSED COUNTS AS TOLD, which is the entire reason the pause exists.
    // This pass reports the DIFF against a stored snapshot, so a change left
    // un-advanced is a change reported again next hour — and the run somebody
    // paused the mail for is exactly the run that produces a hundred of them.
    // Advancing the snapshot without sending is what makes "not while I am
    // working" mean the churn is gone rather than merely late.
    if (outcome.status === 'paused') {
      paused++;
      programs.forEach(program => {
        setLeaderAlertBaseline(state, program.key, leader.email, rosters[program.key] || {}, stamp);
      });
      return;
    }

    // Nothing went out, whatever the reason: this leader's baselines stay put,
    // so these changes are reported to them again rather than lost.
    if (outcome.status === 'held') {
      skipped.push(leader.email);
      // ...but WHEN "again" is depends on which hold this was. Quiet hours and
      // the per-run cap clear by the next pass; the day's quota and a diverted
      // rehearsal do not, and retrying those hourly is the loop this branch
      // exists to break. See AND NOT AGAIN UNTIL TOMORROW.
      if (mailHoldLastsAllDay(outcome)) {
        stoppedForToday = true;
        noteLeaderMailDayHold(LEADER_ALERT_MAIL_PASS, 'Roster alerts', outcome, leader.email);
      }
      return;
    }
    log(`⚠️ Could not send the roster alert to ${leader.email} (${outcome.error}).`);
    if (outcome.status === 'failed') {
      // Told to the admin because an address that bounces off MailApp will keep
      // bouncing until somebody corrects the row. Only on the refusal itself:
      // a message suppressed because that address was already refused this run
      // has been reported once already, and twice is noise.
      noteForAdmin('Roster alerts that could not be sent',
        `${leader.email} could not be emailed (${outcome.error}). The changes are not lost — they will be ` +
        `reported again on the next sync. Check the address on the ${SHEET_NAMES.PROGRAM_LEADERS} tab.`);
    }
  });

  // A leader whose diff came back EMPTY is re-baselined too, and has to be:
  // their roster is unchanged by definition, but writing it retires the V1
  // carry-over, keeps the stored snapshot in the current shape, and stops a
  // program that never changes from looking stale for ever.
  leaders.forEach(leader => leader.programs.forEach(program => {
    const changes = diffs[diffKeyFor(program, leader)];
    if (!changes || changes.length > 0) return;
    setLeaderAlertBaseline(state, program.key, leader.email, rosters[program.key] || {}, '');
  }));

  // Programs nobody is watching any more would otherwise sit in the state for
  // ever, growing it by a roster apiece. Dropped here rather than on the read,
  // so a leader unticking the box for an afternoon and ticking it back gets a
  // clean baseline instead of a diff against a stale one.
  Object.keys(state.programs).forEach(key => {
    if (programKeys.indexOf(key) === -1) delete state.programs[key];
  });

  // ...and the same for a leader who is no longer on a program somebody else
  // still leads: a reassignment or a corrected address would otherwise keep a
  // roster apiece for ever.
  const watching = {};
  leaders.forEach(leader => leader.programs.forEach(program => {
    if (!watching[program.key]) watching[program.key] = {};
    watching[program.key][leader.email.toLowerCase()] = true;
  }));
  Object.keys(state.programs).forEach(key => {
    const stored = state.programs[key];
    if (!stored || !stored.leaders || !watching[key]) return;
    Object.keys(stored.leaders).forEach(email => {
      if (!watching[key][email]) delete stored.leaders[email];
    });
  });

  writeProgramLeaderNotifyState(state);

  if (baselined > 0) {
    log(`Roster alerts: recorded a first baseline for ${baselined} leader/program pair(s) — nothing sent for those.`);
  }
  if (skipped.length > 0) {
    log(`⚠️ Roster alerts: ${skipped.length} leader(s) not emailed this run.`);
    // Only for a hold that clears by the next pass. A day-long one has told
    // the office once already, through noteLeaderMailDayHold(), and repeating
    // that every hour is the flood this pass was the biggest contributor to.
    if (!stoppedForToday) {
      noteForAdmin('Roster alerts held back',
        `${skipped.length} leader(s) were not emailed this run because the per-run cap or quiet hours ` +
        `were reached: ${skipped.join(', ')}. Their changes were NOT discarded — they go out on the ` +
        `next sync.`);
    }
  }
  if (paused > 0) {
    log(`\u23f8\ufe0f Roster alerts: ${paused} leader(s) not emailed \u2014 mail to members and leaders is ` +
      `paused, and their changes were dropped rather than held.`);
  }
  return sent;
}


// ============================================================================
// 9d-ii. DAY-BEFORE ROSTER DIGESTS (telling a leader who is coming, ahead of the date)
// ============================================================================
//
// THE OTHER HALF OF Notify_Timing (see 65_program_leaders.gs). A leader whose
// row still reads "At each registration" gets the diff pass above, mid-hour,
// the moment something on the roster moves. A leader who picked "N days
// before each date" instead does not want to watch an inbox for changes —
// they want, once, a plain answer to "who is coming to Thursday's class" a
// few days ahead of it, so they can set out chairs and go. This is a
// SNAPSHOT, not a diff: it says who is on the roster that morning, not what
// changed to get there.
//
// ONE EMAIL PER LEADER PER RUN, covering every session of theirs that is due
// — but each session is judged against ITS OWN date and ITS OWN leader's day
// count, never merged across programs the way the diff pass merges CHANGES.
// "3 days before Tuesday's class" and "3 days before Thursday's class" are
// two different mornings; a leader who happens to have both due in the same
// hourly run gets one email naming both, not two.
//
// A LEDGER, THE SAME SHAPE OF IDEA AS THE REGISTRANT REMINDERS BESIDE IT
// (section 9e), but keyed by SESSION AND LEADER rather than by event and
// day-offset: there is only one countdown per leader-program row, so there is
// nothing to distinguish beyond "has this leader already had this session's
// digest". Once sent, an hourly re-run must not send it again just because
// today is still within the window — see pruneLeaderDigestLedger() for why
// it does not simply grow forever instead.
// ============================================================================

/** Where the digest ledger lives. Chunked: see writeChunkedScriptProperty(). */
const LEADER_DIGEST_LEDGER_PROP_KEY = 'PROGRAM_LEADER_DIGEST_SENT_V1';
const LEADER_DIGEST_LEDGER_CHUNK_CHARS = 8000;
const LEADER_DIGEST_LEDGER_MAX_CHUNKS = 40;

/** The most digest emails one run will send. Same reasoning as LEADER_ALERT_MAX_EMAILS_PER_RUN beside it. */
const LEADER_DIGEST_MAX_EMAILS_PER_RUN = 25;

/**
 * The floor this pass will not dig the day's mail quota below.
 *
 * BETWEEN THE TWO RESERVES EITHER SIDE OF IT, on purpose, because all three
 * passes spend from the same hundred-message allowance in ONE execution, in
 * this order: the diff alerts above (reserve 50), this pass (reserve 25),
 * then the registrant reminders in section 9e (reserve 10). Whatever this
 * pass cannot afford keeps its ledger entry unwritten and is sent on the next
 * sync, exactly like its neighbors either side.
 */
const LEADER_DIGEST_QUOTA_RESERVE = 25;

let __leaderDigestLedgerCache = null;
let __leaderDigestLedgerDirty = false;

/** { eventId: { emailLowercased: true } } — who has already had THIS session's digest. */
function getLeaderDigestLedger() {
  if (__leaderDigestLedgerCache) return __leaderDigestLedgerCache;
  const raw = readChunkedScriptProperty(LEADER_DIGEST_LEDGER_PROP_KEY);
  let parsed = null;
  try {
    parsed = raw ? JSON.parse(raw) : null;
  } catch (err) {
    // Unreadable is treated as EMPTY — a duplicate digest is a mild
    // annoyance, and the alternative direction is a leader never told at all.
    log(`⚠️ The program leader digest ledger could not be parsed (${err}) — starting fresh.`);
  }
  __leaderDigestLedgerCache = parsed && typeof parsed === 'object' ? parsed : {};
  return __leaderDigestLedgerCache;
}

function saveLeaderDigestLedger() {
  if (!__leaderDigestLedgerDirty || !__leaderDigestLedgerCache) return;
  writeChunkedScriptProperty(LEADER_DIGEST_LEDGER_PROP_KEY, JSON.stringify(__leaderDigestLedgerCache),
    LEADER_DIGEST_LEDGER_CHUNK_CHARS, LEADER_DIGEST_LEDGER_MAX_CHUNKS);
  __leaderDigestLedgerDirty = false;
}

/**
 * Drops ledger entries for sessions that have happened or that the calendar
 * no longer mentions — the same reasoning, and nearly the same code, as
 * pruneRegistrantReminderLedger() beside it. Without it the ledger grows by
 * one entry per session forever, against a Script Properties budget shared
 * with every other registry in this project.
 */
function pruneLeaderDigestLedger(liveEventDateKeys, todayKey) {
  const ledger = getLeaderDigestLedger();
  Object.keys(ledger).forEach(eventId => {
    const dateKey = liveEventDateKeys[eventId];
    if (dateKey && dateKey >= todayKey) return;
    delete ledger[eventId];
    __leaderDigestLedgerDirty = true;
  });
}

/**
 * One roster line, as the digest states it: the time when the session has
 * slots, the name (a whole party on one line — see foldLeaderDigestParties),
 * "couple" for two and "party of N" above that, and whether it is the waitlist.
 */
function describeLeaderDigestPerson(person) {
  const size = Number(person.partySize) || 1;
  const party = size === 2 ? ' (couple)' : size > 2 ? ` (party of ${size})` : '';
  const time = person.time ? `${person.time} — ` : '';
  return `${time}${person.name}${party}${person.waitlisted ? ' — waitlisted' : ''}`;
}

/**
 * One line per PARTY, ordered by appointment time then name. The roster email
 * listed "John Pavloff (party of 2)" and "Mrs. Pavloff (party of 2)" as two
 * lines, which a leader reads as four people — the same fold the shared sheet
 * makes (foldLeaderSheetParties_, `46`), on Event_ID + Party_ID + status.
 * People: { name, partySize, waitlisted, time?, partyId?, primary? }.
 */
function foldLeaderDigestParties(people) {
  const groups = {};
  const out = [];
  (people || []).forEach(p => {
    if (!p.partyId) { out.push(Object.assign({}, p)); return; }
    const key = `${p.partyId}|${p.waitlisted ? 'W' : 'A'}`;
    if (!groups[key]) { groups[key] = []; out.push(groups[key]); }
    groups[key].push(p);
  });
  const isHead = p => {
    const primary = normalizeNameKey(p.primary);
    return !primary || primary === 'self' || primary === normalizeNameKey(p.name);
  };
  const lines = out.map(item => {
    if (!Array.isArray(item)) return item;
    const members = item.slice();
    const headIdx = members.findIndex(isHead);
    if (headIdx > 0) members.unshift(members.splice(headIdx, 1)[0]);
    return Object.assign({}, members[0], {
      name: leaderPartyNames(members.map(m => m.name)),
      partySize: Math.max(members.length, ...members.map(m => Number(m.partySize) || 1))
    });
  });
  return lines.sort((a, b) => compareLeaderTimeLabels(a.time, b.time) ||
    normalizeNameKey(a.name).localeCompare(normalizeNameKey(b.name)));
}

/** The body of one leader's digest: each due session, and who is on it right now. */
function buildLeaderDigestBody(leader, sessions) {
  const lines = [];
  lines.push(leader.name ? `Hello ${leader.name},` : 'Hello,');
  lines.push('');
  lines.push(sessions.length === 1
    ? 'Here is who is on your roster ahead of your upcoming session.'
    : 'Here is who is on your roster ahead of your upcoming sessions.');
  lines.push('');

  // Waitlisted people are listed once at the foot, outside the dates.
  const waitlistByProgram = {};
  sessions.forEach(session => {
    const roster = session.roster.filter(person => !person.waitlisted);
    session.roster.filter(person => person.waitlisted).forEach(person => {
      const key = `${session.title} — ${session.location}`;
      const names = waitlistByProgram[key] || (waitlistByProgram[key] = []);
      if (names.indexOf(person.name) === -1) names.push(person.name);
    });
    lines.push(`${session.title} — ${session.location} — ${formatDateLabel(session.date)}`);
    if (roster.length === 0) {
      lines.push('  Nobody is registered yet.');
    } else {
      let shown = 0;
      roster.forEach(person => {
        if (shown >= LEADER_ALERT_MAX_LINES_PER_PROGRAM) return;
        lines.push(`  ${describeLeaderDigestPerson(person)}`);
        shown++;
      });
      if (roster.length > shown) {
        lines.push(`  …and ${roster.length - shown} more.`);
      }
    }
    lines.push('');
    if (session.url) {
      lines.push(`  ${session.urlLabel || 'Your sign-up sheet'}: ${session.url}`);
      if (session.alsoUrl) lines.push(`  Also on the web: ${session.alsoUrl}`);
      lines.push('');
    }
  });

  Object.keys(waitlistByProgram).forEach(key => {
    lines.push(`Waitlist — ${key}: ${waitlistByProgram[key].join(', ')}`);
  });
  if (Object.keys(waitlistByProgram).length) lines.push('');

  lines.push('This lists who is registered as of right now — later changes are not reported here.');
  lines.push('To change when or whether you hear from us, edit Notify_Timing and Notify_Roster_Changes ' +
    `on the ${SHEET_NAMES.PROGRAM_LEADERS} tab.`);
  return lines.join('\n');
}

/** "Chair Yoga (Narberth) — Thu, Mar 5 — 12 on the roster" / "3 upcoming sessions on your roster". */
function buildLeaderDigestSubject(sessions) {
  if (sessions.length === 1) {
    const session = sessions[0];
    const coming = session.roster.filter(person => !person.waitlisted);
    const count = coming.length;
    const people = coming.reduce((n, p) => n + (Number(p.partySize) || 1), 0);
    // "5 bookings (7 people)" when a couple is on it: Heather counts the
    // appointments, and seven of something against five slots is what
    // looked like a double booking.
    const tail = people > count
      ? `${count} ${count === 1 ? 'booking' : 'bookings'} (${people} people)`
      : `${count} ${count === 1 ? 'person' : 'people'} on the roster`;
    return `${session.title} (${session.location}) — ${formatDateLabel(session.date)} — ${tail}`;
  }
  return `${sessions.length} upcoming sessions on your roster`;
}

/**
 * Mails every leader on the "N days before each date" channel a snapshot of
 * who is on each of their due sessions, and records that they have had it.
 *
 * Called at the end of syncRegistrationsInternal(), after the diff pass above
 * — see LEADER_DIGEST_QUOTA_RESERVE for why the order matters — on the same
 * settled picture. Never throws, for the same reason its neighbors do not:
 * this reaches outside the workbook and must not be able to fail a run that
 * already imported every registration correctly.
 *
 * Returns how many emails went out.
 */
function sendProgramLeaderDaySnapshotDigests(sessionRows, registrantRows) {
  // Keep only the programs each leader wants a COUNTDOWN for. A leader on the
  // "each registration" channel — or with no notify tick at all — has nothing
  // for this function to do.
  const leaders = getProgramLeadersWantingAlerts()
    .map(leader => Object.assign({}, leader,
      { programs: leader.programs.filter(p => p.timing &&
        (p.timing.mode === 'days_before' || p.timing.mode === 'weekday')) }))
    .filter(leader => leader.programs.length > 0);
  if (leaders.length > 0 && leaderMailHeldForToday(LEADER_DIGEST_MAIL_PASS, 'Roster digests')) return 0;

  const sessionMap = getIndexMap(HEADERS.All_Program_Sessions);
  const todayKey = formatDateKey(new Date());

  // Live dates for EVERY session, not just the ones somebody is watching —
  // pruning needs to know a ledgered session's date whether or not it is
  // still inside anybody's current window.
  const liveEventDateKeys = {};
  (sessionRows || []).forEach(row => {
    const eventId = String(row[sessionMap['Event_ID']] || '').trim();
    const date = coerceDate(row[sessionMap['Event_Date']]);
    if (!eventId || !date) return;
    liveEventDateKeys[eventId] = formatDateKey(date);
  });

  if (leaders.length === 0) {
    pruneLeaderDigestLedger(liveEventDateKeys, todayKey);
    saveLeaderDigestLedger();
    return 0;
  }

  // The widest day count anybody asked for, per program — bounds the session
  // scan below to a handful of dates instead of the whole calendar, the same
  // way the reminder pass bounds itself with REMINDER_FORWARD_DAYS.
  const programMaxDays = {};
  leaders.forEach(leader => leader.programs.forEach(program => {
    programMaxDays[program.key] = Math.max(
      programMaxDays[program.key] || 0, leaderNotifyTimingMaxDays(program.timing));
  }));

  const sessionsByProgram = {};
  (sessionRows || []).forEach(row => {
    const eventId = String(row[sessionMap['Event_ID']] || '').trim();
    const date = coerceDate(row[sessionMap['Event_Date']]);
    if (!eventId || !date) return;
    const dateKey = liveEventDateKeys[eventId];
    if (dateKey < todayKey) return; // a session that already happened is never "before" any more
    const programKey = leaderProgramKey(row[sessionMap['Clean_Title']], row[sessionMap['Location']]);
    const maxDays = programMaxDays[programKey];
    if (maxDays === undefined) return;
    const daysAway = Math.round(
      (parseDateKey(dateKey).getTime() - parseDateKey(todayKey).getTime()) / 86400000);
    if (daysAway > maxDays) return; // outside even the longest countdown asked for on this program
    if (!sessionsByProgram[programKey]) sessionsByProgram[programKey] = [];
    sessionsByProgram[programKey].push({ eventId, date, dateKey, daysAway });
  });

  if (Object.keys(sessionsByProgram).length === 0) {
    pruneLeaderDigestLedger(liveEventDateKeys, todayKey);
    saveLeaderDigestLedger();
    return 0;
  }

  // Who is actually on each candidate session, read off the registrant rows
  // ONCE rather than once per session — the same shape of saving
  // buildLeaderAlertRosters() makes for the diff pass.
  const wantedEventIds = {};
  Object.keys(sessionsByProgram).forEach(key =>
    sessionsByProgram[key].forEach(s => { wantedEventIds[s.eventId] = true; }));

  const regMap = getIndexMap(HEADERS.All_Registrants);
  const rosterByEvent = {};
  (registrantRows || []).forEach(row => {
    const eventId = String(row[regMap['Event_ID']] || '').trim();
    if (!wantedEventIds[eventId]) return;
    const status = String(row[regMap['Program_Status']] || '').trim();
    // A snapshot of who is COMING, not who used to be on the list — the same
    // exclusion buildLeaderSheetRowsByProgram() applies to the shared sheet.
    if (status === 'Superseded' || status === 'Cancelled') return;
    const name = String(row[regMap['Name']] || '').trim();
    if (!name) return;
    if (!rosterByEvent[eventId]) rosterByEvent[eventId] = [];
    rosterByEvent[eventId].push({
      name, partySize: Number(row[regMap['Party_Size']]) || 1, waitlisted: status === 'Waitlisted',
      time: eventTimeLabelOf(row[regMap['Event_Time']]),
      partyId: String(row[regMap['Party_ID']] || '').trim(),
      primary: regMap['Primary_Registrant'] === undefined ? '' : String(row[regMap['Primary_Registrant']] || '').trim()
    });
  });
  Object.keys(rosterByEvent).forEach(eventId => {
    rosterByEvent[eventId] = foldLeaderDigestParties(rosterByEvent[eventId]);
  });

  const ledger = getLeaderDigestLedger();
  const registry = getProgramLeaderSheetRegistry();

  let sent = 0;
  let paused = 0;
  let stoppedForToday = false;
  const skipped = [];

  leaders.forEach(leader => {
    if (stoppedForToday) return;
    const sessions = [];
    leader.programs.forEach(program => {
      (sessionsByProgram[program.key] || []).forEach(s => {
        // This LEADER's own countdown, not the widest one asked for on the
        // program — a program with two leaders on "7 days before" and
        // "2 days before" tells each of them on their own morning.
        // A weekday row works its count out from THIS session's own date, so
        // the same "Thursday before" answer is 5 days ahead of a Tuesday class
        // and 7 ahead of a Thursday one. See leaderNotifyTimingDaysBefore().
        const dueDays = leaderNotifyTimingDaysBefore(program.timing, s.date);
        if (dueDays <= 0 || s.daysAway > dueDays) return;
        const sentFor = ledger[s.eventId] || {};
        if (sentFor[leader.email.toLowerCase()]) return;
        const entry = registry[program.key] || {};
        const link = leaderSheetEmailLink_(entry);
        sessions.push({
          eventId: s.eventId, date: s.date, dateKey: s.dateKey,
          title: entry.title || program.title, location: entry.location || program.location,
          url: link.url, urlLabel: link.label, alsoUrl: link.alsoUrl,
          roster: rosterByEvent[s.eventId] || []
        });
      });
    });
    if (sessions.length === 0) return;
    sessions.sort((a, b) => a.dateKey.localeCompare(b.dateKey));

    if (sent >= LEADER_DIGEST_MAX_EMAILS_PER_RUN) {
      skipped.push(leader.email);
      return;
    }

    // The quota, the archive BCC, the send itself and the refused-address
    // rule are section 9f's — this pass decides only who is due, what the
    // message says, and how much of a scarce quota it may spend (`reserve`).
    const outcome = sendRationedEmail({
      to: leader.email,
      subject: buildLeaderDigestSubject(sessions),
      body: buildLeaderDigestBody(leader, sessions),
      reserve: LEADER_DIGEST_QUOTA_RESERVE
    });

    const recordDigest = () => sessions.forEach(s => {
      if (!ledger[s.eventId]) ledger[s.eventId] = {};
      ledger[s.eventId][leader.email.toLowerCase()] = true;
      __leaderDigestLedgerDirty = true;
    });

    if (outcome.status === 'sent') {
      sent++;
      recordDigest();
      log(`Roster digest sent to ${leader.email} — ${sessions.length} upcoming session(s).`);
      spoolOfficeNote('Roster digests sent to leaders',
        `${leader.email} — ${sessions.length} upcoming session(s): ` +
        `${sessions.map(x => `${x.title} ${formatDateLabel(x.date)}`).join('; ')}`);
      return;
    }

    // Recorded without being sent, like the alerts above: a digest is "the day
    // before this session", and a paused one is not owed later — by the time
    // the pause lifts, the day it was about may well have happened.
    if (outcome.status === 'paused') {
      paused++;
      recordDigest();
      return;
    }

    // NOT recorded, whatever the reason: the next sync tries again rather
    // than the leader simply never hearing about this session.
    if (outcome.status === 'held') {
      skipped.push(leader.email);
      // ...and if the hold lasts the day — the quota, or a rehearsal test mode
      // has already shown the office — stop rather than filing twenty-one more
      // held-back lines, as this pass did on 2026-09-21. The ledger is still
      // unwritten either way, so the digest goes out tomorrow.
      if (mailHoldLastsAllDay(outcome)) {
        stoppedForToday = true;
        noteLeaderMailDayHold(LEADER_DIGEST_MAIL_PASS, 'Roster digests', outcome, leader.email);
      }
      return;
    }
    log(`⚠️ Could not send the roster digest to ${leader.email} (${outcome.error}).`);
    if (outcome.status === 'failed') {
      noteForAdmin('Roster digests that could not be sent',
        `${leader.email} could not be emailed (${outcome.error}). The digest is not lost — it will be ` +
        `tried again on the next sync. Check the address on the ${SHEET_NAMES.PROGRAM_LEADERS} tab.`);
    }
  });

  pruneLeaderDigestLedger(liveEventDateKeys, todayKey);
  saveLeaderDigestLedger();

  if (skipped.length > 0) {
    log(`⚠️ Roster digests: ${skipped.length} leader(s) not emailed this run.`);
    // As above: a day-long hold has told the office once already.
    if (!stoppedForToday) {
      noteForAdmin('Roster digests held back',
        `${skipped.length} leader(s) were not sent their roster digest this run because the per-run cap ` +
        `or quiet hours were reached: ${skipped.join(', ')}. Not discarded — they go out on the next sync.`);
    }
  }
  if (paused > 0) {
    log(`\u23f8\ufe0f Roster digests: ${paused} leader(s) not emailed \u2014 mail to members and leaders is paused.`);
  }
  return sent;
}


// --- the menu ----------------------------------------------------------------

/**
 * MENU ENTRY: run the alert pass now rather than waiting for the next sync.
 *
 * Reads the two tables fresh, because whoever pressed this did so having just
 * changed something and expects it counted. The alert pass itself is the same
 * one the sync runs — there is no second implementation to drift.
 */
function sendProgramLeaderRosterAlertsNow() {
  const leaders = getProgramLeadersWantingAlerts();
  if (leaders.length === 0) {
    toastIfPossible(`Nobody has asked for roster alerts — tick Notify_Roster_Changes on ` +
      `${SHEET_NAMES.PROGRAM_LEADERS}.`);
    return;
  }

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sessionRows = getSectionedRows(
    getOrCreateSheet(ss, SHEET_NAMES.PROGRAM_DASHBOARD), HEADERS.All_Program_Sessions, 'Event_ID');
  const registrantRows = getSectionedRows(
    getOrCreateSheet(ss, SHEET_NAMES.REGISTRANT_DASH), HEADERS.All_Registrants, 'Event_ID');

  let sent = 0;
  try {
    sent = notifyProgramLeadersOfRosterChanges(sessionRows, registrantRows);
  } catch (err) {
    log(`⚠️ Could not send the roster alerts (${err}).`);
    toastIfPossible(`Could not send the roster alerts ⚠️ — ${err}`);
    return;
  }
  flushAdminDigest('Roster alerts');

  toastIfPossible(sent > 0
    ? `Roster alerts sent ✅ — ${sent} email(s).`
    : 'Nothing has changed since the last check — no alerts sent.');
}

/**
 * MENU ENTRY: run the day-before digest pass now rather than waiting for the
 * next sync — the countdown-channel twin of sendProgramLeaderRosterAlertsNow()
 * above. Same reasoning throughout: read both tables fresh, and run the exact
 * pass the hourly sync runs so there is no second implementation to drift.
 */
function sendProgramLeaderDayDigestsNow() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sessionRows = getSectionedRows(
    getOrCreateSheet(ss, SHEET_NAMES.PROGRAM_DASHBOARD), HEADERS.All_Program_Sessions, 'Event_ID');
  const registrantRows = getSectionedRows(
    getOrCreateSheet(ss, SHEET_NAMES.REGISTRANT_DASH), HEADERS.All_Registrants, 'Event_ID');

  let sent = 0;
  try {
    sent = sendProgramLeaderDaySnapshotDigests(sessionRows, registrantRows);
  } catch (err) {
    log(`⚠️ Could not send the roster digests (${err}).`);
    toastIfPossible(`Could not send the roster digests ⚠️ — ${err}`);
    return;
  }
  flushAdminDigest('Roster digests');

  toastIfPossible(sent > 0
    ? `Roster digests sent ✅ — ${sent} email(s).`
    : `Nobody is due a digest right now — set Notify_Timing to a day count on ${SHEET_NAMES.PROGRAM_LEADERS}.`);
}


/**
 * The roster link a leader email carries: the program's sign-up sheet. Kept
 * in the {url, label, alsoUrl} shape the mail builders already read, from
 * when a program could also have a web roster page (99zn, retired Nov 2026);
 * alsoUrl is always blank now. No sheet yet gives an empty url, which the
 * builders already handle by leaving the link out.
 */
function leaderSheetEmailLink_(entry) {
  const url = entry && entry.fileId ? `https://docs.google.com/spreadsheets/d/${entry.fileId}/edit` : '';
  return { url, label: 'Your sign-up sheet', alsoUrl: '' };
}
