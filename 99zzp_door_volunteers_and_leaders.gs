// ============================================================================
// 99zzp. VOLUNTEERS AT THE DOOR, AND LEADERS ON THE ROSTER
// ============================================================================
//
// Numbered after `99zzo` for the usual reason — never renumber, and this landed
// last. Safe at the end: its own `const`s stand alone (plain literals, nothing
// read from another file at load time), and everything it reaches for —
// `buildProgramLeaderIndex` / `leaderProgramKey` (65 / 46), `logVolunteerVisit`
// / `writeVolunteerHoursTab` / `readVolunteerVisits` (99e), the door's PIN and
// payload helpers (60), the cancelled-session checks (99zzk, 70) — it calls
// through hoisted function declarations at CALL time.
//
// THE PROBLEM. Caroline asked how volunteers should sign in. The only button at
// the door was "sign in for a program", so a class leader or a helper who
// tapped it was counted as ATTENDING — and MontCo's rule (John's words: "if you
// lead it, you're not attending it") is that they are not. Meanwhile their
// HOURS, the number the centre is actually credited for, were only recorded if
// somebody remembered to open the Volunteer Hours dialog afterwards.
//
// TWO ANSWERS, one for each kind of volunteer:
//
//   1. A DROP-IN VOLUNTEER (front desk, kitchen, garden, a helper in a class)
//      taps "I'm here to volunteer" on the sign-in tablet, picks what they are
//      helping with and roughly how long, and a row lands on Volunteer_Hours.
//      Nothing is written to All_Registrants, so they are never an attendee.
//      Departure is an ESTIMATE (arrival + the hours they chose) until they tap
//      their name under "Leaving?", which replaces it with the real time —
//      a volunteer who forgets to sign out still has a sensible row, and one
//      who remembers has an exact one.
//
//   2. A CLASS LEADER — anyone on Program_Leaders for that program and building
//      (65), confirmed rather than a Title_Match proposal — needs to do nothing.
//        - Their name shows as "Led by …" on the tablet's program tile and on
//          the staff check-in roster.
//        - A registrant row of theirs on their own class is left out of the
//          attendance and participant counts (43, 83, 99zzo).
//        - Their hours for each class they led are logged once a day, from the
//          session's own start and end, by the 'leader_hours' tail step (98).
//
// WHY THE AUTOMATIC HOURS CAN BE DELETED AND STAY DELETED. Program_Leaders
// says who USUALLY leads a class, not who led it last Tuesday. So every
// automatic row says so in its note, and the keys of every row this has ever
// written in the look-back window are remembered (LEADER_HOURS_PROP_KEY): a
// row somebody deleted because a substitute led that day is not put back by
// the next run. A visit already on the tab for that person, day and program —
// typed by staff, or signed in at the tablet — also stops the automatic one,
// so nobody is credited twice for one class.
// ============================================================================

/** Logged_By on a tablet sign-in, followed by the building in brackets. */
const DOOR_VOLUNTEER_LOGGED_BY_PREFIX = 'Sign-in tablet';

/**
 * The Staff_Notes of a tablet sign-in that has not signed out yet. It is also
 * how an open sign-in is FOUND again, so it is matched exactly: a note somebody
 * has edited on the tab is a row staff have taken over, and the tablet leaves it
 * alone.
 */
const DOOR_VOLUNTEER_OPEN_NOTE =
  'Signed in at the tablet. Departed is an estimate until they sign out.';
const DOOR_VOLUNTEER_CLOSED_NOTE = 'Signed in and out at the tablet.';

/** "About how long?" — whole hours, and the one the screen starts on. */
const DOOR_VOLUNTEER_HOUR_CHOICES = [1, 2, 3, 4, 5, 6];
const DOOR_VOLUNTEER_DEFAULT_HOURS = 2;

/** Clock times are rounded to this many minutes, so a row reads like a timesheet. */
const DOOR_VOLUNTEER_ROUND_MINUTES = 5;

/** Whose names the name box offers as you type: volunteers seen this recently. */
const DOOR_VOLUNTEER_RECENT_DAYS = 90;
const DOOR_VOLUNTEER_RECENT_MAX = 60;

/**
 * The jobs offered beside today's programs. A subset of VOLUNTEER_ROLES (99e),
 * spelled the same way — the test pins that — and plain literals here so this
 * file reads nothing from another at load time.
 */
const DOOR_VOLUNTEER_JOBS = [
  'Front Desk', 'Kitchen / Lunch', 'Office / Admin', 'Maintenance / Garden', 'Other'
];
const DOOR_VOLUNTEER_HELPER_ROLE = 'Program Helper';
const PROGRAM_LEADER_ROLE = 'Program Leader';

/** The automatic leader rows: who logged them, and what they say. */
const LEADER_HOURS_LOGGED_BY = 'Automatic (Program_Leaders)';
const LEADER_HOURS_NOTE =
  'Logged automatically: listed on Program_Leaders for this class. ' +
  'Delete this row if they did not lead it that day; it will not come back.';

/** How many days back the daily step looks for classes that have finished. */
const LEADER_HOURS_LOOKBACK_DAYS = 7;

/** Every automatic row written in the look-back window, so a deleted one stays deleted. */
const LEADER_HOURS_PROP_KEY = 'LEADER_HOURS_LOGGED_V1';

/** The tail step's id (98) and its once-a-day marker (99zg). */
const LEADER_HOURS_STEP_ID = 'leader_hours';

// ---------------------------------------------------------------------------
// 99zzp-a. Who leads what
// ---------------------------------------------------------------------------

/**
 * The confirmed leaders of one program at one building, from Program_Leaders.
 * A Title_Match PROPOSAL (`matched`) is left out: nobody has said yet that the
 * guess is right, and a guess should not take somebody out of an attendance
 * count or credit them with hours.
 */
function confirmedProgramLeaders(title, location) {
  let index;
  try { index = buildProgramLeaderIndex(); } catch (err) { return []; }
  const entries = (index && index[leaderProgramKey(title, location)]) || [];
  return entries.filter(entry => entry && entry.name && !entry.matched);
}

/** Their names, once each, as typed on Program_Leaders. */
function programLeaderNamesFor(title, location) {
  const seen = {};
  const names = [];
  confirmedProgramLeaders(title, location).forEach(entry => {
    const key = normalizeNameKey(entry.name);
    if (!key || seen[key]) return;
    seen[key] = true;
    names.push(entry.name);
  });
  return names;
}

/**
 * The index folded into the one shape every reader here wants:
 * program key -> { names: [as typed], keys: { nameKey: true } }.
 * `nameKeyOf` is how a name becomes a key — the live caller passes one that
 * applies the roll's spelling corrections (77), so "Rosie Presman" on a
 * registration is still Rosie Pressman the leader.
 */
function programLeaderLookup_(index, nameKeyOf) {
  const lookup = {};
  Object.keys(index || {}).forEach(key => {
    (index[key] || []).forEach(entry => {
      if (!entry || !entry.name || entry.matched) return;
      const nameKey = nameKeyOf(entry.name);
      if (!nameKey) return;
      const slot = lookup[key] || (lookup[key] = { names: [], keys: {} });
      if (slot.keys[nameKey]) return;
      slot.keys[nameKey] = true;
      slot.names.push(entry.name);
    });
  });
  return lookup;
}

/** The live lookup, or an empty one when the tab cannot be read. */
function liveProgramLeaderLookup_() {
  let index = {};
  try { index = buildProgramLeaderIndex() || {}; } catch (err) { index = {}; }
  if (!Object.keys(index).length) return {};
  let corrections = {};
  try { corrections = readMemberNameCorrections() || {}; } catch (err) { corrections = {}; }
  return programLeaderLookup_(index, name => normalizeNameKey(canonicalMemberName(name, corrections)));
}

/**
 * Is this All_Registrants row a leader on their own class? By NAME only, on
 * purpose: a couple often share one email address, and matching on it would
 * take the spouse who comes to the class out of its attendance as well.
 */
function isProgramLeaderRegistrantRow_(lookup, row, map, nameKeyOf) {
  const title = String(row[map['Event']] || '').trim();
  const location = String(row[map['Location']] || '').trim();
  if (!title || !location) return false;
  const slot = lookup[leaderProgramKey(title, location)];
  if (!slot) return false;
  const nameKey = nameKeyOf(row[map['Name']]);
  return !!(nameKey && slot.keys[nameKey]);
}

/**
 * A ready-made test for the counting loops (43, 83, 99zzo): `(row, map) =>
 * boolean`. Built once per caller from one read of Program_Leaders; with no
 * leaders at all it is a function that always says no, so a workbook without
 * the tab counts exactly as it always did.
 */
function programLeaderRowTester() {
  const lookup = liveProgramLeaderLookup_();
  if (!Object.keys(lookup).length) return () => false;
  let corrections = {};
  try { corrections = readMemberNameCorrections() || {}; } catch (err) { corrections = {}; }
  const nameKeyOf = name => normalizeNameKey(canonicalMemberName(name, corrections));
  return (row, map) => isProgramLeaderRegistrantRow_(lookup, row, map, nameKeyOf);
}

// ---------------------------------------------------------------------------
// 99zzp-b. The tablet: "I'm here to volunteer"
// ---------------------------------------------------------------------------

/** Minutes past midnight, rounded to the nearest DOOR_VOLUNTEER_ROUND_MINUTES. */
function roundVolunteerMinutes_(minutes) {
  const step = DOOR_VOLUNTEER_ROUND_MINUTES;
  return Math.min(Math.round(minutes / step) * step, 24 * 60 - step);
}

/** Minutes past midnight as the "h:mm" an <input type=time> would send. */
function volunteerMinutesClock_(minutes) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h}:${m < 10 ? '0' : ''}${m}`;
}

/** Logged_By for a sign-in at this building's tablet. */
function doorVolunteerLoggedBy_(location) {
  return `${DOOR_VOLUNTEER_LOGGED_BY_PREFIX} (${location})`;
}

/**
 * Today's tablet sign-ins at this building that have not signed out:
 * [{ id, name, what, arrived }]. Pure over the raw rows, so the test can hand
 * it a tab.
 */
function openDoorVolunteerSignIns_(rawRows, map, location, dateKey) {
  const loggedBy = doorVolunteerLoggedBy_(location);
  const out = [];
  (rawRows || []).forEach(row => {
    const date = coerceDate(row[map['Date']]);
    if (!date || formatDateKey(date) !== dateKey) return;
    if (String(row[map['Logged_By']] || '').trim() !== loggedBy) return;
    if (String(row[map['Staff_Notes']] || '').trim() !== DOOR_VOLUNTEER_OPEN_NOTE) return;
    const id = String(row[map['Entry_ID']] || '').trim();
    const name = String(row[map['Name']] || '').trim();
    if (!id || !name) return;
    out.push({
      id,
      name,
      what: String(row[map['Program']] || '').trim() || String(row[map['Role']] || '').trim(),
      arrived: formatVolunteerClockTime(row[map['Arrived']])
    });
  });
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

/** Names of everyone who volunteered in the last DOOR_VOLUNTEER_RECENT_DAYS, A to Z. */
function recentVolunteerNames_(visits, todayKey) {
  const today = parseDateKey(todayKey);
  const from = new Date(today.getFullYear(), today.getMonth(), today.getDate() - DOOR_VOLUNTEER_RECENT_DAYS);
  const fromKey = formatDateKey(from);
  const byKey = {};
  (visits || []).forEach(visit => {
    if (visit.dateKey < fromKey || visit.dateKey > todayKey) return;
    if (!visit.nameKey || byKey[visit.nameKey]) return;
    byKey[visit.nameKey] = visit.name;
  });
  return Object.keys(byKey).map(key => byKey[key])
    .sort((a, b) => a.localeCompare(b))
    .slice(0, DOOR_VOLUNTEER_RECENT_MAX);
}

/**
 * Shared by the three door calls: the PIN, the building, and TODAY. A tablet
 * set up for another day (staff checking next week's list) can look but not
 * log — hours are a record of what happened, and nothing has happened yet on a
 * day that is not today.
 */
function doorVolunteerContext_(payload) {
  const args = parseCheckInPayload(payload);
  if (!checkInPinAccepted(args.pin)) return { refusal: checkInPinRefusal() };
  const location = matchCheckInLocation(args.location);
  if (!location) return { refusal: { ok: false, message: 'Choose a location in setup first.' } };
  const todayKey = formatDateKey(new Date());
  const dateKey = String(args.dateKey || '').trim() || todayKey;
  if (dateKey !== todayKey) {
    return { refusal: { ok: false, message: 'Volunteer sign-in only works on today\'s date. Ask a staff member to set this tablet to today.' } };
  }
  return { args, location, todayKey };
}

/**
 * DOOR ENDPOINT: what the volunteer screen needs that the day read does not
 * already carry — the names to offer as they type, who is signed in and has
 * not left, and the choices. Leaders are already on DAY.programs (74).
 */
function doorVolunteerDay(payload) {
  const ctx = doorVolunteerContext_(payload);
  if (ctx.refusal) return ctx.refusal;
  try {
    const map = getIndexMap(HEADERS.Volunteer_Hours);
    const raw = readVolunteerHourRawRows();
    const visits = raw.map(row => parseVolunteerHourRow(row, map)).filter(Boolean);
    return {
      ok: true,
      recent: recentVolunteerNames_(visits, ctx.todayKey),
      open: openDoorVolunteerSignIns_(raw, map, ctx.location, ctx.todayKey),
      jobs: DOOR_VOLUNTEER_JOBS.slice(),
      hours: DOOR_VOLUNTEER_HOUR_CHOICES.slice(),
      defaultHours: DOOR_VOLUNTEER_DEFAULT_HOURS
    };
  } catch (err) {
    log(`doorVolunteerDay failed: ${err}`);
    return { ok: false, message: `Could not read the volunteer list (${err}).` };
  }
}

/**
 * The row a tablet sign-in writes, worked out without touching the sheet.
 * `what` is either one of today's programs (role Program Helper, Program set)
 * or one of DOOR_VOLUNTEER_JOBS (the role itself, Program blank).
 */
function planDoorVolunteerSignIn_(input) {
  const name = String(input.name || '').trim().replace(/\s+/g, ' ');
  if (!name) return { error: 'Type your name first.' };
  const what = String(input.what || '').trim();
  if (!what) return { error: 'Tap what you are helping with first.' };
  const programs = (input.programs || []).map(p => String(p || '').trim()).filter(Boolean);
  const isProgram = programs.indexOf(what) !== -1;
  if (!isProgram && DOOR_VOLUNTEER_JOBS.indexOf(what) === -1) {
    return { error: 'Tap what you are helping with first.' };
  }
  let hours = Number(input.hours);
  if (DOOR_VOLUNTEER_HOUR_CHOICES.indexOf(hours) === -1) hours = DOOR_VOLUNTEER_DEFAULT_HOURS;
  const now = input.now;
  const arrivedMin = roundVolunteerMinutes_(now.getHours() * 60 + now.getMinutes());
  const departedMin = roundVolunteerMinutes_(Math.min(arrivedMin + hours * 60, 24 * 60 - 1));
  return {
    name,
    role: isProgram ? DOOR_VOLUNTEER_HELPER_ROLE : what,
    program: isProgram ? what : '',
    arrived: volunteerMinutesClock_(arrivedMin),
    departed: volunteerMinutesClock_(departedMin),
    hours
  };
}

/**
 * DOOR ENDPOINT: one volunteer signs in. Writes one Volunteer_Hours row and
 * nothing else — no registration, so no attendance. Somebody who is already
 * signed in and has not left is told so rather than given a second row (a
 * double tap, or the same person coming back to the screen).
 */
function doorVolunteerSignIn(payload) {
  const ctx = doorVolunteerContext_(payload);
  if (ctx.refusal) return ctx.refusal;
  const args = ctx.args;
  let programs = [];
  try {
    const day = readWalkInDay(ctx.location, ctx.todayKey);
    programs = (day.programs || []).map(p => p.title);
  } catch (err) {
    log(`doorVolunteerSignIn: could not read today's programs (${err}).`);
  }
  const plan = planDoorVolunteerSignIn_({
    name: args.name, what: args.what, hours: args.hours, programs, now: new Date()
  });
  if (plan.error) return { ok: false, message: plan.error };

  try {
    const map = getIndexMap(HEADERS.Volunteer_Hours);
    const already = openDoorVolunteerSignIns_(readVolunteerHourRawRows(), map, ctx.location, ctx.todayKey)
      .filter(open => normalizeNameKey(open.name) === normalizeNameKey(plan.name))[0];
    if (already) {
      return { ok: true, name: plan.name, already: true,
        message: `${plan.name} is already signed in as a volunteer today (since ${already.arrived}).` };
    }
  } catch (err) {
    log(`doorVolunteerSignIn: could not check for an open sign-in (${err}).`);
  }

  const message = logVolunteerVisit({
    name: plan.name,
    date: ctx.todayKey,
    role: plan.role,
    program: plan.program,
    location: ctx.location,
    arrived: plan.arrived,
    departed: plan.departed,
    loggedBy: doorVolunteerLoggedBy_(ctx.location),
    notes: DOOR_VOLUNTEER_OPEN_NOTE
  });
  if (/^⚠️/.test(message)) return { ok: false, message: message.replace(/^⚠️\s*/, '') };
  return { ok: true, name: plan.name, message };
}

/**
 * DOOR ENDPOINT: a volunteer leaving taps their name. The estimated departure
 * becomes the real one (rounded, and never at or before the arrival), the note
 * says they signed out, and the tab is rewritten under the desk lock like every
 * other write to it.
 */
function doorVolunteerSignOut(payload) {
  const ctx = doorVolunteerContext_(payload);
  if (ctx.refusal) return ctx.refusal;
  const id = String(ctx.args.id || '').trim();
  if (!id) return { ok: false, message: 'Tap your name under "Leaving?" first.' };
  const headers = HEADERS.Volunteer_Hours;
  const map = getIndexMap(headers);
  const now = new Date();
  const result = withScriptLock(DESK_LOCK_WAIT_MS, () => {
    const rows = readVolunteerHourRawRows();
    const open = openDoorVolunteerSignIns_(rows, map, ctx.location, ctx.todayKey)
      .filter(entry => entry.id === id)[0];
    if (!open) return { ok: false, message: 'That sign-in was already closed. Nothing changed.' };
    const row = rows.filter(r => String(r[map['Entry_ID']] || '').trim() === id)[0];
    const arrivedMin = parseVolunteerClockTime(row[map['Arrived']]);
    let leftMin = roundVolunteerMinutes_(now.getHours() * 60 + now.getMinutes());
    if (arrivedMin !== null && leftMin <= arrivedMin) {
      leftMin = Math.min(arrivedMin + DOOR_VOLUNTEER_ROUND_MINUTES, 24 * 60 - 1);
    }
    row[map['Departed']] = formatVolunteerClockTime(volunteerMinutesClock_(leftMin));
    row[map['Hours']] = '';
    row[map['Staff_Notes']] = DOOR_VOLUNTEER_CLOSED_NOTE;
    writeVolunteerHoursTab(rows);
    const hours = volunteerVisitHours(row[map['Arrived']], row[map['Departed']], '');
    return { ok: true, name: open.name, message: `Thank you, ${open.name}: ${hours} hour(s) recorded.` };
  }, null);
  if (!result) return { ok: false, message: 'The workbook is busy. Try again in a moment.' };
  return result;
}

// ---------------------------------------------------------------------------
// 99zzp-c. Leader hours, once a day
// ---------------------------------------------------------------------------

/**
 * WHICH ROWS TO ADD, worked out from the session table without touching any
 * sheet. Input:
 *   sessionRows, sessionMap — All_Program_Sessions
 *   lookup — programLeaderLookup_() (program key -> { names, keys })
 *   nameKeyOf — name -> key, the same one the lookup was built with
 *   visits — readVolunteerVisits(), for "already on the tab"
 *   logged — { key: true } from LEADER_HOURS_PROP_KEY
 *   todayKey, lookbackDays
 * Returns { rows: [{ dateKey, name, program, location, arrived, departed, key }],
 *           windowFromKey }.
 *
 * Only sessions that are OVER (before today), not cancelled, with a start and
 * an end on the same day. The session's own times are the hours: that is when
 * the leader was in the room, and it is what staff would have typed.
 */
function planProgramLeaderHourRows(input) {
  const map = input.sessionMap;
  const lookup = input.lookup || {};
  const nameKeyOf = input.nameKeyOf || (name => normalizeNameKey(name));
  const logged = input.logged || {};
  const today = parseDateKey(input.todayKey);
  const lookback = input.lookbackDays || LEADER_HOURS_LOOKBACK_DAYS;
  const windowFromKey = formatDateKey(
    new Date(today.getFullYear(), today.getMonth(), today.getDate() - lookback));

  // What is already on the tab: person + day + program (by match key). A row
  // staff typed, a tablet sign-in for the class, or last run's automatic row.
  const onTab = {};
  (input.visits || []).forEach(visit => {
    if (visit.dateKey < windowFromKey) return;
    onTab[`${visit.dateKey}|${visit.nameKey}|${programTitleMatchKey(visit.program)}`] = true;
  });

  const rows = [];
  const planned = {};
  (input.sessionRows || []).forEach(row => {
    const eventId = String(row[map['Event_ID']] || '').trim();
    const title = String(row[map['Clean_Title']] || '').trim();
    const location = String(row[map['Location']] || '').trim();
    if (!eventId || !title || !location) return;
    if (isLunchOnlyProgramTitle(title) || isCancelledSessionTitle_(title)) return;
    if (map['Status'] !== undefined && isCancelledSessionStatus(row[map['Status']])) return;
    const start = coerceDate(row[map['Event_Date']]);
    const end = map['Event_End'] === undefined ? null : coerceDate(row[map['Event_End']]);
    if (!start || !end) return;
    const dateKey = formatDateKey(start);
    if (dateKey < windowFromKey || dateKey >= input.todayKey) return;
    if (formatDateKey(end) !== dateKey || end.getTime() <= start.getTime()) return;

    const slot = lookup[leaderProgramKey(title, location)];
    if (!slot) return;
    const programKey = programTitleMatchKey(title);
    slot.names.forEach(name => {
      const nameKey = nameKeyOf(name);
      if (!nameKey) return;
      const key = `${dateKey}|${eventId}|${nameKey}`;
      if (logged[key] || planned[key]) return;
      if (onTab[`${dateKey}|${nameKey}|${programKey}`]) return;
      planned[key] = true;
      // One class, one row, even where the session table holds the same
      // session twice under two Event_IDs.
      onTab[`${dateKey}|${nameKey}|${programKey}`] = true;
      rows.push({
        dateKey, name, program: title, location,
        arrived: formatVolunteerClockTime(start),
        departed: formatVolunteerClockTime(end),
        key
      });
    });
  });
  return { rows, windowFromKey };
}

/**
 * THE DAILY STEP. Adds the leader rows planned above, remembers their keys,
 * and forgets keys that have fallen out of the window (so the property never
 * grows). Returns how many rows it added. Runs at most once a day; the first
 * run on a workbook looks back LEADER_HOURS_LOOKBACK_DAYS, so the past week's
 * classes are filled in once and only once.
 */
function logProgramLeaderHours(sessionRows, options) {
  const opts = options || {};
  if (!opts.force && !dailyStepDue_(LEADER_HOURS_STEP_ID)) return 0;
  const lookup = liveProgramLeaderLookup_();
  if (!Object.keys(lookup).length) { recordDailyStepRun_(LEADER_HOURS_STEP_ID); return 0; }

  let corrections = {};
  try { corrections = readMemberNameCorrections() || {}; } catch (err) { corrections = {}; }
  const nameKeyOf = name => normalizeNameKey(canonicalMemberName(name, corrections));
  const todayKey = formatDateKey(new Date());
  const headers = HEADERS.Volunteer_Hours;
  const map = getIndexMap(headers);

  const added = withScriptLock(DESK_LOCK_WAIT_MS, () => {
    const rawRows = readVolunteerHourRawRows();
    const visits = rawRows.map(row => parseVolunteerHourRow(row, map)).filter(Boolean);
    const logged = readJsonProperty_(LEADER_HOURS_PROP_KEY);
    const plan = planProgramLeaderHourRows({
      sessionRows: sessionRows || [],
      sessionMap: getIndexMap(HEADERS.All_Program_Sessions),
      lookup, nameKeyOf, visits, logged, todayKey,
      lookbackDays: LEADER_HOURS_LOOKBACK_DAYS
    });

    const keep = {};
    Object.keys(logged).forEach(key => { if (key.slice(0, 10) >= plan.windowFromKey) keep[key] = true; });
    plan.rows.forEach(entry => {
      const row = new Array(headers.length).fill('');
      row[map['Date']] = parseDateKey(entry.dateKey);
      row[map['Name']] = entry.name;
      row[map['Role']] = PROGRAM_LEADER_ROLE;
      row[map['Program']] = entry.program;
      row[map['Location']] = entry.location;
      row[map['Arrived']] = entry.arrived;
      row[map['Departed']] = entry.departed;
      row[map['Logged_By']] = LEADER_HOURS_LOGGED_BY;
      row[map['Logged_On']] = new Date();
      row[map['Staff_Notes']] = LEADER_HOURS_NOTE;
      rawRows.push(row);
      keep[entry.key] = true;
    });
    if (plan.rows.length) writeVolunteerHoursTab(rawRows);
    writeJsonProperty_(LEADER_HOURS_PROP_KEY, keep);
    return plan.rows.length;
  }, null);

  if (added === null) {
    log('ℹ️ Leader hours: the workbook was busy, so this waits for the next run.');
    return 0;
  }
  recordDailyStepRun_(LEADER_HOURS_STEP_ID);
  if (added) log(`Leader hours: added ${added} automatic row(s) to ${SHEET_NAMES.VOLUNTEER_HOURS}.`);
  return added;
}

// ---------------------------------------------------------------------------
// 99zzp-d. The staff check-in roster (60 / 61)
// ---------------------------------------------------------------------------

/**
 * The leaders of the session the check-in page has open, and `leader: true`
 * on any roster row that is one of them. Returns the names (possibly empty).
 * The page shows "Led by …" over the list and a Leader tag on the row, and
 * leaves that row out of "X of Y checked in" — the same rule as the counts.
 */
function markCheckInRosterLeaders(location, sessionValue, rows) {
  let title = '';
  try { title = (parseQuickMarkProgramChoice(sessionValue) || {}).title || ''; } catch (err) { title = ''; }
  if (!title || !location) return [];
  const names = programLeaderNamesFor(title, location);
  if (!names.length) return [];
  let corrections = {};
  try { corrections = readMemberNameCorrections() || {}; } catch (err) { corrections = {}; }
  const nameKeyOf = name => normalizeNameKey(canonicalMemberName(name, corrections));
  const keys = {};
  names.forEach(name => { keys[nameKeyOf(name)] = true; });
  (rows || []).forEach(row => {
    if (row && keys[nameKeyOf(row.name)]) row.leader = true;
  });
  return names;
}
