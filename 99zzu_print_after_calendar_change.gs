// ============================================================================
// 99zzu — PRINTED SCHEDULES AFTER A CALENDAR EDIT (December 2026)
// ============================================================================
//
// THE ASK. Max, Dec 18: "rebuild after each relevant cal change". On Dec 15 the
// printed schedules (99zzs) stopped rebuilding hourly because that was far too
// often; since then they rebuilt only at the end of a calendar sync, once each
// morning, and from Rebuild Printed Schedules Now. A calendar edit that the
// sync does not care about — "No Glee Club" typed on a date, a closure, a
// tentative "*" — therefore waited until the next morning, even though it is
// exactly the kind of line a printed calendar shows.
//
// WHEN AN EDIT COUNTS. onCalendarChange (19) already fetches the events that
// changed. An edit the sync reacts to runs a full sync, and that sync rebuilds
// the printed schedules when it finishes, so nothing is queued here for it.
// Every other changed event counts when ANY of these hold
// (printChangeTouchesPrint_):
//   * its date (start, end, or the original date of a moved recurring date)
//     falls in the days a build reads (printBuildWindow_, 99zzs: a week before
//     this month through the 8th of the month after next);
//   * it is one of the events the last build read, so it may have been moved
//     OFF a printed month (the last build's event ids are kept as short hashes,
//     PRINT_SCHEDULES_EVENT_IDS_V1);
//   * it was deleted and the API gave no date, so nobody can say.
// An edit that only changes a description (including the registration-link
// writes this script makes itself) also counts here — the API does not say
// what changed. That is fine: the build compares what it reads with what the
// last build was drawn from (PRINT_SCHEDULES_INPUT_V1) and draws nothing when
// they match, so such an edit costs one read of the three calendars.
//
// HOW OFTEN. A counted edit is queued (PRINT_SCHEDULES_CHANGE_PENDING_V1) and
// one one-off trigger is armed. The rebuild runs when the calendars have been
// quiet for PRINT_CHANGE_QUIET_MS (5 minutes), or PRINT_CHANGE_MAX_WAIT_MS
// (15 minutes) after the first queued edit if somebody keeps editing — and
// never sooner than PRINT_CHANGE_MIN_GAP_MS (15 minutes) after the last
// drawn build. So one edit shows up about five minutes later, a burst of edits
// makes one rebuild, and the most it can draw is four times an hour while
// somebody edits nonstop. A sync, the morning build or Rebuild Now that runs
// in the meantime answers the queue, and the trigger then finds nothing to do.
//
// WHAT IT DOES NOT DO. It is off unless the printed schedules and the public
// pages are both set up. It honours the automation pause (the queued edit is
// then dropped; the morning build catches up). It waits while a sync holds the
// workbook, and gives up after PRINT_CHANGE_GIVE_UP_MS. It never throws into
// onCalendarChange. It publishes with the snapshot already built (99y), so the
// public pages files are only pushed if they changed anyway.
// ============================================================================

const PRINT_CHANGE_PENDING_PROP_KEY = 'PRINT_SCHEDULES_CHANGE_PENDING_V1';
const PRINT_CHANGE_HANDLER = 'rebuildPrintSchedulesAfterCalendarChange';
/** Calendars quiet this long after the last counted edit: rebuild. */
const PRINT_CHANGE_QUIET_MS = 5 * 60 * 1000;
/** Somebody still editing: rebuild anyway this long after the first queued edit. */
const PRINT_CHANGE_MAX_WAIT_MS = 15 * 60 * 1000;
/** Never draw again sooner than this after the last drawn build (any kind). */
const PRINT_CHANGE_MIN_GAP_MS = 15 * 60 * 1000;
/** A queue still waiting this long (a workbook held all along) is dropped. */
const PRINT_CHANGE_GIVE_UP_MS = 2 * 60 * 60 * 1000;
/** Apps Script's one-off triggers are minute-grained; ask for no less. */
const PRINT_CHANGE_MIN_TRIGGER_MS = 60 * 1000;
/** Script Properties holds 9KB a value; the id list stays well under. */
const PRINT_EVENT_IDS_MAX_CHARS = 8000;

/** An 8-hex FNV-1a hash of one event id. Pure; a collision only costs one extra check. */
function printEventIdHash_(id) {
  let h = 0x811c9dc5;
  const s = String(id || '');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return ('0000000' + h.toString(16)).slice(-8);
}

/** The ids as one stored string: unique short hashes, comma-joined, capped. Pure. */
function printEventIdHashes_(ids) {
  const seen = {};
  const out = [];
  (ids || []).forEach(id => {
    if (!id) return;
    const h = printEventIdHash_(id);
    if (seen[h]) return;
    seen[h] = true;
    out.push(h);
  });
  let text = out.join(',');
  if (text.length > PRINT_EVENT_IDS_MAX_CHARS) text = text.slice(0, text.lastIndexOf(',', PRINT_EVENT_IDS_MAX_CHARS));
  return text;
}

/**
 * Does any changed event (Calendar API shape: status, iCalUID, start/end with
 * date or dateTime, originalStartTime) touch a printed calendar? `win` is
 * printBuildWindow_'s {from, to} (to exclusive), `idHashes` the last build's
 * stored hashes, `dayKeyOf(iso)` turns a dateTime into a local yyyy-MM-dd.
 * Pure.
 */
function printChangeTouchesPrint_(changedEvents, win, idHashes, dayKeyOf) {
  const known = {};
  String(idHashes || '').split(',').forEach(h => { if (h) known[h] = true; });
  const dayOf = t => (!t ? '' : t.date ? String(t.date) : t.dateTime ? dayKeyOf(t.dateTime) : '');
  const inWindow = (from, toExcl) => from < win.to && toExcl > win.from;
  return (changedEvents || []).some(ev => {
    if (!ev) return false;
    if (ev.iCalUID && known[printEventIdHash_(ev.iCalUID)]) return true;
    const start = dayOf(ev.start);
    const original = dayOf(ev.originalStartTime);
    if (!start && !original) return ev.status === 'cancelled'; // deleted with no date given
    if (original && original >= win.from && original < win.to) return true;
    if (!start) return false;
    // An all-day event's end date is the day after its last; a timed one is its start day.
    const endExcl = ev.start && ev.start.date && ev.end && ev.end.date ? String(ev.end.date) : `${start}~`;
    return inWindow(start, endExcl);
  });
}

/**
 * How long to wait before rebuilding, 0 when it is time. `pending` is
 * {firstAt, lastAt}, `lastBuiltAt` the last drawn build (0 if none). Pure.
 */
function printChangeWaitMs_(pending, lastBuiltAt, now) {
  const quietLeft = Number(pending.lastAt || 0) + PRINT_CHANGE_QUIET_MS - now;
  const maxLeft = Number(pending.firstAt || 0) + PRINT_CHANGE_MAX_WAIT_MS - now;
  const settle = Math.max(0, Math.min(quietLeft, maxLeft));
  const gapLeft = lastBuiltAt > 0 ? lastBuiltAt + PRINT_CHANGE_MIN_GAP_MS - now : 0;
  return Math.max(settle, gapLeft, 0);
}

/** The queued edits, or null. */
function readPrintChangePending_(props) {
  try {
    const raw = props.getProperty(PRINT_CHANGE_PENDING_PROP_KEY);
    const p = raw ? JSON.parse(raw) : null;
    return p && p.lastAt ? p : null;
  } catch (err) {
    return null;
  }
}

/** Clears the queue if every edit in it came before `startedAt` (a build that read after them answers them). */
function clearPrintChangeIfAnswered_(props, startedAt) {
  const pending = readPrintChangePending_(props);
  if (pending && Number(pending.lastAt) <= startedAt) props.deleteProperty(PRINT_CHANGE_PENDING_PROP_KEY);
}

/** Are the printed schedules on and is there somewhere to publish them? */
function printChangeFeatureOn_() {
  return !!(readPrintSchedulesSettings_().enabled && readPublicPagesSettings_());
}

function printChangeLastBuiltAt_(props) {
  return Number(props.getProperty(PRINT_SCHEDULES_BUILT_PROP_KEY) || 0);
}

function armPrintChangeRun_(delayMs) {
  armSlicedJobResume(PRINT_CHANGE_HANDLER, Math.max(PRINT_CHANGE_MIN_TRIGGER_MS, Math.round(delayMs)));
}

/**
 * Called by 19 for a delta the sync ignored. Queues a rebuild when an edit
 * touches a printed calendar, and arms the one trigger if none is waiting.
 * Returns whether it queued. Never throws.
 */
function queuePrintRebuildForCalendarChanges_(calendarId, changedEvents) {
  try {
    if (!changedEvents || !changedEvents.length) return false;
    if (!printChangeFeatureOn_()) return false;
    const props = PropertiesService.getScriptProperties();
    const today = Utilities.formatDate(new Date(), TIMEZONE, 'yyyy-MM-dd');
    const touches = printChangeTouchesPrint_(changedEvents, printBuildWindow_(today),
      props.getProperty(PRINT_SCHEDULES_EVENT_IDS_PROP_KEY) || '',
      iso => Utilities.formatDate(new Date(iso), TIMEZONE, 'yyyy-MM-dd'));
    const where = CALENDAR_MAP[calendarId] || calendarId;
    if (!touches) {
      log(`Printed schedules: the edit on "${where}" is outside the printed months — no rebuild.`);
      return false;
    }
    const now = Date.now();
    const before = readPrintChangePending_(props);
    const pending = { firstAt: before ? before.firstAt : now, lastAt: now };
    props.setProperty(PRINT_CHANGE_PENDING_PROP_KEY, JSON.stringify(pending));
    const armed = ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === PRINT_CHANGE_HANDLER);
    if (!armed) armPrintChangeRun_(printChangeWaitMs_(pending, printChangeLastBuiltAt_(props), now));
    log(`Printed schedules: an edit on "${where}" touches a printed calendar — rebuild queued.`);
    return true;
  } catch (err) {
    log(`Printed schedules: could not queue a rebuild after a calendar edit (${String(err).slice(0, 160)}).`);
    return false;
  }
}

/**
 * THE TRIGGER (one-off, armed above). Waits out a burst of edits, then
 * publishes with printAfterChange, which draws only if the printed input
 * moved. Never throws.
 */
function rebuildPrintSchedulesAfterCalendarChange() {
  deleteSlicedJobResumeTriggers(PRINT_CHANGE_HANDLER);
  try {
    const props = PropertiesService.getScriptProperties();
    const pending = readPrintChangePending_(props);
    if (!pending) return; // a sync, the morning build or Rebuild Now got there first
    const now = Date.now();
    const drop = why => {
      props.deleteProperty(PRINT_CHANGE_PENDING_PROP_KEY);
      log(`Printed schedules: queued calendar edits dropped (${why}); the morning build catches up.`);
    };
    if (!automationGateAllows('Printed schedules after a calendar edit', true)) { drop('automation is paused'); return; }
    if (!printChangeFeatureOn_()) { drop('printed schedules or public pages are off'); return; }
    if (now - Number(pending.firstAt || now) > PRINT_CHANGE_GIVE_UP_MS) { drop('waited too long for the workbook'); return; }
    const wait = printChangeWaitMs_(pending, printChangeLastBuiltAt_(props), now);
    if (wait > 0) { armPrintChangeRun_(wait); return; }
    if (isBootstrapActive() || workbookHeldElsewhere()) {
      // A sync rebuilds them itself when it finishes; check back after it.
      armPrintChangeRun_(PRINT_CHANGE_QUIET_MS);
      return;
    }
    const result = publishPublicPagesToGitHub_(getScheduleSnapshot_(false), { printAfterChange: true });
    // A build that failed to read leaves the queue; don't loop on it.
    clearPrintChangeIfAnswered_(props, now);
    const printed = (result.pushed || []).filter(f => f.indexOf(`${PRINT_SCHEDULES_FOLDER}/`) === 0).length;
    log(`Printed schedules after a calendar edit: ${result.ok ? `${printed} file(s) pushed` : `not published (${result.reason || ((result.failed || [])[0] || {}).error || 'unknown'})`}.`);
  } catch (err) {
    log(`Printed schedules after a calendar edit failed (${String(err).slice(0, 160)}).`);
  }
}
