// ============================================================================
// 99zzo — THE "NHSC METRICS" FILE: A SEPARATE SPREADSHEET, REWRITTEN NIGHTLY
// ============================================================================
//
// WHY A SEPARATE FILE (December 2026). The Metrics tab (83) stacks five tables
// on one sheet under a banner, so no tool can read it as a table: Looker
// Studio wants ONE header row and rows under it, and so does anybody sorting
// a column. It also had counting problems that a second look at the live tab
// made plain:
//
//   • "December so far" counted sessions that had not happened yet.
//   • Participants were SUMMED across months (one person in three months is
//     three participants), so Ashbridge read 483 people where 312 came.
//   • A session where nobody took attendance counted everybody as a no-show.
//   • One program under two spellings was two rows.
//   • "Last 12 months" was labelled as if it covered a year; the workbook's
//     rows begin Sep 3, 2026.
//   • Measures nobody records (meals served, before the desk ticks them) read 0.
//
// So this file writes a separate spreadsheet, "NHSC Metrics", every night at
// METRICS_FILE_HOUR, with EIGHT tabs, each one frozen header row and nothing
// stacked under it:
//
//   Summary      — all time / this fiscal year / last 12 months / this month
//                  so far, per building and all buildings.
//   Monthly      — one row per month per building (+ All buildings), HELD
//                  sessions only, typed paper totals folded in.
//   Programs     — one row per program per building, aliases merged (99zzc).
//   Upcoming     — what is scheduled from today on, by month and building.
//   Sessions     — one row per held session (Looker's fact table).
//   Visits       — one row per registration at a held session, with a
//                  scrambled Person_ID and NO NAME (Looker's other fact table).
//   Manual_Entry — the one tab people type into: monthly totals from paper or
//                  CoPilot, so all-time can reach back before Sep 3, 2026.
//                  NEVER rewritten by this job, only read.
//   About        — what each tab holds and the counting rules.
//
// THE COUNTING RULES, each one a fix for a line above:
//
//   HELD = dated before today and not called off (99zzk's Status). Nothing in
//     the future is counted as having happened; it is on Upcoming.
//   UNIQUE PEOPLE are counted once per period, from the visits themselves —
//     never by adding up months.
//   ATTENDANCE is only asked of a session where somebody ticked Attended. The
//     rate is Attended / registrations AT THOSE SESSIONS, and how many sessions
//     that is sits beside it. A session nobody marked is not a room of no-shows.
//   "not tracked" stands where nothing was recorded (no meal ticked, no
//     volunteer hours logged, no attendance taken) — never a 0 that reads as
//     a fact.
//   PROGRAMS are filed under canonicalProgramTitle(): the status word taken
//     off and Also_Known_As applied, per building.
//
// LEAN ON PURPOSE. One read of each source tab, one setValues and one
// setNumberFormats per tab, once a night. No mail, no workbook writes, no
// lock: it only reads the workbook, as 83's capture does.
//
// The old Metrics tab and its monthly trigger are left exactly as they were.

/** The new file's name in Drive. */
const METRICS_FILE_NAME = 'NHSC Metrics';

/** Where the file's id is kept. Versioned like every key (see CLAUDE.md). */
const METRICS_FILE_ID_PROP_KEY = 'METRICS_FILE_ID_V1';

/**
 * The secret mixed into every Person_ID. Made once and kept, so a person keeps
 * the same id night after night (Looker can count them across months) while
 * nobody holding only the file can hash a name to find its row.
 */
const METRICS_FILE_SALT_PROP_KEY = 'METRICS_FILE_PERSON_SALT_V1';

/** The nightly trigger's handler and hour (2 AM, before the 3 AM checkpoint). */
const METRICS_FILE_HANDLER = 'writeMetricsFileNightly';
const METRICS_FILE_HOUR = 2;

/** The row that stands for the whole centre. */
const METRICS_FILE_ALL_BUILDINGS = 'All buildings';

/** What a measure nobody recorded reads as. Looker reads it as null. */
const METRICS_FILE_NOT_TRACKED = 'not tracked';

/** The program every lunch-only session is filed under (same word as 86's). */
const METRICS_FILE_LUNCH_PROGRAM = 'Lunch';

/** Tab names, in the order the file shows them. */
const METRICS_FILE_TABS = Object.freeze({
  SUMMARY: 'Summary',
  MONTHLY: 'Monthly',
  PROGRAMS: 'Programs',
  UPCOMING: 'Upcoming',
  SESSIONS: 'Sessions',
  VISITS: 'Visits',
  MANUAL: 'Manual_Entry',
  ABOUT: 'About'
});

/** Every tab's one header row. */
const METRICS_FILE_HEADERS = Object.freeze({
  Summary: ['Period', 'Building', 'From', 'To', 'Data_From', 'Sessions_Held', 'Lunch_Days',
    'Programs_Run', 'Registrations', 'Unique_People', 'New_People', 'People_Counted_From',
    'Sessions_With_Attendance', 'Registered_At_Those_Sessions', 'Attended', 'Attendance_Rate',
    'Meals_Served', 'Volunteer_Hours'],
  Monthly: ['Month', 'Month_Label', 'Building', 'Sessions_Held', 'Lunch_Days', 'Programs_Run',
    'Registrations', 'Unique_People', 'New_People', 'Sessions_With_Attendance',
    'Registered_At_Those_Sessions', 'Attended', 'Attendance_Rate', 'Meals_Served',
    'Volunteer_Hours', 'Source'],
  Programs: ['Program', 'Building', 'Kind', 'Sessions_Held', 'First_Held', 'Last_Held',
    'Next_Session', 'Registrations', 'Unique_People', 'Sessions_With_Attendance',
    'Registered_At_Those_Sessions', 'Attended', 'Attendance_Rate', 'Titles_Merged'],
  Upcoming: ['Month', 'Month_Label', 'Building', 'Sessions_Scheduled', 'Lunch_Days',
    'Registrations_So_Far', 'Unique_People_So_Far', 'Waitlisted'],
  Sessions: ['Date', 'Month', 'Building', 'Program', 'Kind', 'Registered', 'Attendance_Taken',
    'Attended'],
  Visits: ['Date', 'Month', 'Building', 'Program', 'Kind', 'Person_ID', 'First_Visit',
    'Attendance_Taken', 'Attended'],
  Manual_Entry: ['Month', 'Building', 'Sessions_Held', 'Attended', 'Unique_People',
    'Meals_Served', 'Volunteer_Hours', 'Source', 'Notes'],
  About: ['Item', 'Details']
});

/** The Manual_Entry columns that stand in for a counted figure, when typed. */
const METRICS_FILE_TYPED_MEASURES = Object.freeze(['Sessions_Held', 'Attended', 'Unique_People',
  'Meals_Served', 'Volunteer_Hours']);

/** Columns added up across months and buildings (never the distinct counts). */
const METRICS_FILE_ADDITIVE = Object.freeze(['Sessions_Held', 'Lunch_Days', 'Registrations',
  'Sessions_With_Attendance', 'Registered_At_Those_Sessions', 'Attended', 'Meals_Served',
  'Volunteer_Hours']);

/** Number format per header name; anything not listed is left as General. */
const METRICS_FILE_FORMATS = Object.freeze({
  Month: 'mmm yyyy', Date: 'yyyy-mm-dd', From: 'yyyy-mm-dd', To: 'yyyy-mm-dd',
  Data_From: 'yyyy-mm-dd', People_Counted_From: 'yyyy-mm-dd', First_Held: 'yyyy-mm-dd',
  Last_Held: 'yyyy-mm-dd', Next_Session: 'yyyy-mm-dd', Attendance_Rate: '0%',
  Volunteer_Hours: '0.0'
});

// ----------------------------------------------------------------------------
// 99zzo-a. Reading the workbook into sessions and visits
// ----------------------------------------------------------------------------

/** 'YYYY-MM-DD' → a local-midnight Date. new Date('YYYY-MM-DD') would be UTC. */
function metricsFileDateOf_(dateKey) {
  const p = String(dateKey).split('-').map(Number);
  return new Date(p[0], p[1] - 1, p[2] || 1);
}

/** 'YYYY-MM' → the first of that month, as a Date (Looker's date dimension). */
function metricsFileMonthDate_(monthKey) {
  return metricsFileDateOf_(`${monthKey}-01`);
}

/** The program a title is filed under at a building, and whether it is lunch. */
function metricsFileProgramOf_(rawTitle, eventId, building, aliasIndex) {
  const raw = String(rawTitle || '').trim();
  if (isLunchOnlyEventId(eventId) || isLunchOnlyProgramTitle(raw)) {
    return { program: METRICS_FILE_LUNCH_PROGRAM, lunch: true, raw: raw };
  }
  const filed = canonicalProgramTitle(raw, building === METRICS_NO_BUILDING ? '' : building, aliasIndex);
  return { program: String(filed || '').trim() || '(no program name)', lunch: false, raw: raw };
}

/**
 * Pure: the workbook's rows as SESSIONS and VISITS.
 *
 * input: { sessionRows, sessionMap, registrantRows, registrantMap,
 *          volunteerVisits, aliasIndex }
 *
 * A session is keyed by Event_ID and date (a duplicate row of one session,
 * 99l, is one session). A registration whose session row has gone — archived,
 * triaged off — still makes its session from its own date, building and title,
 * because it happened.
 */
function collectMetricsFileFacts(input, now) {
  const todayKey = formatDateKey(now);
  const sMap = input.sessionMap;
  const rMap = input.registrantMap;
  const sessions = {};

  const sessionFor = (eventId, dateKey, building, filed) => {
    const id = String(eventId || '').trim();
    const key = id ? `${id}|${dateKey}` : `${dateKey}|${building}|${filed.program.toLowerCase()}`;
    let session = sessions[key];
    if (!session) {
      session = sessions[key] = {
        key: key, dateKey: dateKey, monthKey: dateKey.slice(0, 7), building: building,
        program: filed.program, lunch: filed.lunch, cancelled: false, fromTable: false,
        held: false, registered: 0, attended: 0, waitlisted: 0, titles: {}
      };
    }
    if (filed.raw) session.titles[filed.raw] = true;
    return session;
  };

  (input.sessionRows || []).forEach(row => {
    const when = coerceDate(row[sMap['Event_Date']]);
    if (!when) return;
    const dateKey = formatDateKey(when);
    const building = metricsLocationOf_(row, sMap);
    const eventId = row[sMap['Event_ID']];
    const filed = metricsFileProgramOf_(row[sMap['Clean_Title']], eventId, building, input.aliasIndex);
    const cancelled = sMap['Status'] !== undefined && isCancelledSessionStatus(row[sMap['Status']]);
    const session = sessionFor(eventId, dateKey, building, filed);
    // Two rows for one session: called off only if every row says so.
    session.cancelled = session.fromTable ? (session.cancelled && cancelled) : cancelled;
    session.fromTable = true;
  });

  const registrations = [];
  const meals = [];
  // A leader on their own class is not attending it (99zzp): their row is
  // neither a registration nor an attendee here, though a meal is still a meal.
  const isLeaderRow = input.isLeaderRow || (() => false);
  (input.registrantRows || []).forEach(row => {
    const status = String(row[rMap['Program_Status']] || '').trim();
    if (status !== 'Active' && status !== 'Waitlisted') return;
    const when = coerceDate(row[rMap['Event_Date']]);
    if (!when) return;
    const dateKey = formatDateKey(when);
    const building = metricsLocationOf_(row, rMap);
    const eventId = row[rMap['Event_ID']];
    const filed = metricsFileProgramOf_(row[rMap['Event']], eventId, building, input.aliasIndex);
    const session = sessionFor(eventId, dateKey, building, filed);
    if (status === 'Waitlisted') { session.waitlisted++; return; }
    if (isLeaderRow(row, rMap)) {
      if (dateKey < todayKey && isTruthyCheckbox(row[rMap['Lunch_Served']])) {
        meals.push({ dateKey: dateKey, monthKey: dateKey.slice(0, 7), building: building });
      }
      return;
    }
    registrations.push({
      session: session,
      person: normalizeNameKey(row[rMap['Name']]),
      attended: isTruthyCheckbox(row[rMap['Attended']])
    });
    if (dateKey < todayKey && isTruthyCheckbox(row[rMap['Lunch_Served']])) {
      meals.push({ dateKey: dateKey, monthKey: dateKey.slice(0, 7), building: building });
    }
  });

  const list = Object.keys(sessions).map(key => sessions[key]);

  // A cancelled session's registrations never happened, held or not.
  const live = registrations.filter(reg => !reg.session.cancelled);
  live.forEach(reg => {
    reg.session.registered++;
    if (reg.attended) reg.session.attended++;
  });
  // Held: past, not called off, and either on the session table or somebody
  // was signed up. A date known only from a waiting-list row is not a session
  // anybody can say ran.
  list.forEach(session => {
    session.held = session.dateKey < todayKey && !session.cancelled &&
      (session.fromTable || session.registered > 0);
  });

  const visits = live.filter(reg => reg.session.held).map(reg => ({
    dateKey: reg.session.dateKey, monthKey: reg.session.monthKey, building: reg.session.building,
    program: reg.session.program, lunch: reg.session.lunch, person: reg.person,
    attended: reg.attended, session: reg.session, first: false
  }));
  // A person's FIRST visit is their earliest held registration anywhere: that
  // is what makes them new in the month it falls in.
  visits.sort((a, b) => (a.dateKey < b.dateKey ? -1 : (a.dateKey > b.dateKey ? 1 : 0)));
  const seen = {};
  visits.forEach(visit => {
    if (!visit.person || seen[visit.person]) return;
    seen[visit.person] = true;
    visit.first = true;
  });

  const volunteers = (input.volunteerVisits || [])
    .filter(v => v && v.dateKey && v.dateKey < todayKey)
    .map(v => ({ dateKey: v.dateKey, monthKey: v.dateKey.slice(0, 7),
      building: String(v.location || '').trim() || METRICS_NO_BUILDING, hours: Number(v.hours) || 0 }));

  return {
    todayKey: todayKey,
    sessions: list,
    upcomingRegistrations: live.filter(reg => !reg.session.held && reg.session.dateKey >= todayKey),
    visits: visits,
    meals: meals,
    volunteers: volunteers
  };
}

/**
 * Pure: Manual_Entry's grid (header row first) as typed rows. A row needs a
 * month it can read; a blank building is filed under METRICS_NO_BUILDING; a
 * cell that is not a number is not typed.
 */
function parseMetricsManualEntries(grid) {
  if (!grid || grid.length < 2) return [];
  const head = grid[0].map(cell => String(cell || '').trim());
  const col = name => head.indexOf(name);
  const monthCol = col('Month');
  if (monthCol < 0) return [];
  const out = [];
  grid.slice(1).forEach(row => {
    const monthKey = metricsFileMonthKeyOf_(row[monthCol]);
    if (!monthKey) return;
    const values = {};
    METRICS_FILE_TYPED_MEASURES.forEach(name => {
      const i = col(name);
      if (i < 0) return;
      const cell = row[i];
      if (cell === '' || cell === null || cell === undefined) return;
      const n = Number(cell);
      if (isFinite(n)) values[name] = n;
    });
    if (Object.keys(values).length === 0) return;
    const b = col('Building');
    out.push({
      monthKey: monthKey,
      building: (b >= 0 && String(row[b] || '').trim()) || METRICS_NO_BUILDING,
      values: values
    });
  });
  return out;
}

/** A typed month (a Date, '2026-08', 'Aug 2026', …) as 'YYYY-MM', or ''. */
function metricsFileMonthKeyOf_(cell) {
  if (cell === '' || cell === null || cell === undefined) return '';
  if (Object.prototype.toString.call(cell) === '[object Date]') {
    return isNaN(cell.getTime()) ? '' : formatMonthKey(cell);
  }
  const text = String(cell).trim();
  const m = text.match(/^(\d{4})-(\d{1,2})(?:-\d{1,2})?$/);
  if (m) {
    const month = Number(m[2]);
    return month >= 1 && month <= 12 ? `${m[1]}-${String(month).padStart(2, '0')}` : '';
  }
  const parsed = coerceDate(text);
  return parsed ? formatMonthKey(parsed) : '';
}

// ----------------------------------------------------------------------------
// 99zzo-b. Counting
// ----------------------------------------------------------------------------

/**
 * Pure: the counted figures over a slice of the facts. Every argument is
 * already filtered to the slice (a period, a building, a month).
 */
function measureMetricsFileSlice_(sessions, visits, meals, volunteers) {
  const programs = {};
  const people = {};
  const newPeople = {};
  let held = 0;
  let lunchDays = 0;
  let taken = 0;
  let registeredAtTaken = 0;
  let attended = 0;
  sessions.forEach(session => {
    if (session.lunch) lunchDays++;
    else { held++; programs[session.program] = true; }
    if (session.attended > 0) {
      taken++;
      registeredAtTaken += session.registered;
      attended += session.attended;
    }
  });
  visits.forEach(visit => {
    if (!visit.person) return;
    people[visit.person] = true;
    if (visit.first) newPeople[visit.person] = true;
  });
  const hours = volunteers.reduce((sum, v) => sum + v.hours, 0);
  const firstKey = [sessions.map(s => s.dateKey), visits.map(v => v.dateKey),
    meals.map(m => m.dateKey), volunteers.map(v => v.dateKey)]
    .reduce((all, keys) => all.concat(keys), []).sort()[0] || '';
  const firstVisit = visits.map(v => v.dateKey).sort()[0] || '';
  return {
    anything: sessions.length + visits.length + meals.length + volunteers.length > 0,
    firstKey: firstKey,
    firstVisitKey: firstVisit,
    Sessions_Held: held,
    Lunch_Days: lunchDays,
    Programs_Run: Object.keys(programs).length,
    Registrations: visits.length,
    Unique_People: Object.keys(people).length,
    New_People: Object.keys(newPeople).length,
    Sessions_With_Attendance: taken,
    Registered_At_Those_Sessions: registeredAtTaken,
    Attended: attended,
    Attendance_Rate: taken > 0 && registeredAtTaken > 0
      ? Math.round((attended / registeredAtTaken) * 1000) / 1000 : METRICS_FILE_NOT_TRACKED,
    Meals_Served: meals.length > 0 ? meals.length : METRICS_FILE_NOT_TRACKED,
    Volunteer_Hours: volunteers.length > 0 ? Math.round(hours * 100) / 100 : METRICS_FILE_NOT_TRACKED
  };
}

/** Adds the numbers in `values`; METRICS_FILE_NOT_TRACKED when none is a number. */
function metricsFileSum_(values) {
  const numbers = values.filter(v => typeof v === 'number' && isFinite(v));
  if (numbers.length === 0) return METRICS_FILE_NOT_TRACKED;
  return Math.round(numbers.reduce((a, b) => a + b, 0) * 100) / 100;
}

/** Filters every fact list by one predicate over (dateKey, building). */
function metricsFileSlice_(facts, keep) {
  return {
    sessions: facts.sessions.filter(s => s.held && keep(s.dateKey, s.building)),
    visits: facts.visits.filter(v => keep(v.dateKey, v.building)),
    meals: facts.meals.filter(m => keep(m.dateKey, m.building)),
    volunteers: facts.volunteers.filter(v => keep(v.dateKey, v.building))
  };
}

function measureMetricsFile_(facts, keep) {
  const s = metricsFileSlice_(facts, keep);
  return measureMetricsFileSlice_(s.sessions, s.visits, s.meals, s.volunteers);
}

/**
 * Pure: the Monthly tab's rows as objects, newest month first, All buildings
 * first within a month.
 *
 * A building-month with nothing counted reads "not tracked" for every counted
 * measure rather than zeros; a typed Manual_Entry figure stands in for the
 * counted one (typed beats counted, so a partial September can be completed
 * from paper). The All buildings row adds the building rows up for any measure
 * typed anywhere that month, and otherwise is the centre counted whole — which
 * is what keeps a person who came to both buildings one person.
 */
function buildMetricsFileMonthly(facts, manualRows) {
  const months = {};
  const note = (monthKey, building) => {
    (months[monthKey] = months[monthKey] || {})[building] = true;
  };
  facts.sessions.forEach(s => { if (s.held) note(s.monthKey, s.building); });
  facts.visits.forEach(v => note(v.monthKey, v.building));
  facts.meals.forEach(m => note(m.monthKey, m.building));
  facts.volunteers.forEach(v => note(v.monthKey, v.building));
  const typed = {};
  (manualRows || []).forEach(entry => {
    note(entry.monthKey, entry.building);
    const key = `${entry.monthKey}|${entry.building}`;
    typed[key] = Object.assign(typed[key] || {}, entry.values);
  });

  const counted = (measured, header) => (measured.anything ? measured[header] : METRICS_FILE_NOT_TRACKED);
  const rows = [];
  Object.keys(months).sort().reverse().forEach(monthKey => {
    const buildings = Object.keys(months[monthKey]).sort();
    const buildingRows = buildings.map(building => {
      const measured = measureMetricsFile_(facts, (d, b) => d.slice(0, 7) === monthKey && b === building);
      const row = { Month: monthKey, Building: building };
      METRICS_FILE_HEADERS.Monthly.slice(3, -1).forEach(h => { row[h] = counted(measured, h); });
      const typedHere = typed[`${monthKey}|${building}`] || {};
      Object.keys(typedHere).forEach(h => { row[h] = typedHere[h]; });
      row.__typed = Object.keys(typedHere);
      row.Source = measured.anything
        ? (row.__typed.length ? 'workbook + typed' : 'workbook') : 'typed';
      return row;
    });

    const whole = measureMetricsFile_(facts, d => d.slice(0, 7) === monthKey);
    const all = { Month: monthKey, Building: METRICS_FILE_ALL_BUILDINGS };
    METRICS_FILE_HEADERS.Monthly.slice(3, -1).forEach(h => { all[h] = counted(whole, h); });
    const typedAnywhere = {};
    buildingRows.forEach(r => r.__typed.forEach(h => { typedAnywhere[h] = true; }));
    Object.keys(typedAnywhere).forEach(h => {
      all[h] = metricsFileSum_(buildingRows.map(r => r[h]));
    });
    const sources = {};
    buildingRows.forEach(r => { sources[r.Source] = true; });
    all.Source = sources['workbook + typed'] || (sources.workbook && sources.typed)
      ? 'workbook + typed' : (sources.typed ? 'typed' : 'workbook');
    rows.push(all);
    buildingRows.forEach(r => { delete r.__typed; rows.push(r); });
  });
  return rows;
}

/** The four Summary periods, each { label, fromKey, toKey } ('YYYY-MM-DD'). */
function metricsFilePeriods_(now) {
  const yesterdayKey = formatDateKey(shiftDate(now, -1));
  return [
    { label: 'All time', fromKey: '', toKey: yesterdayKey },
    { label: 'This fiscal year (from July 1)', fromKey: metricsFiscalYearStartKey_(now), toKey: yesterdayKey },
    { label: 'Last 12 months', fromKey: formatDateKey(new Date(now.getFullYear(), now.getMonth() - 11, 1)),
      toKey: yesterdayKey },
    { label: 'This month so far', fromKey: formatDateKey(new Date(now.getFullYear(), now.getMonth(), 1)),
      toKey: yesterdayKey }
  ];
}

/**
 * Pure: the Summary tab's rows as objects.
 *
 * Added-up measures come off the Monthly building rows, so typed months count
 * in them. Unique and new people, programs run and the attendance rate are
 * counted from the visits themselves — a person is one person per period,
 * however many months they came — so they cover only what the workbook holds:
 * People_Counted_From says from when. Data_From is the first day the period
 * actually has anything for, which is what "Last 12 months" was missing.
 */
function buildMetricsFileSummary(facts, monthlyRows, manualRows, now) {
  const buildings = {};
  monthlyRows.forEach(r => { if (r.Building !== METRICS_FILE_ALL_BUILDINGS) buildings[r.Building] = true; });
  const groups = [METRICS_FILE_ALL_BUILDINGS].concat(Object.keys(buildings).sort());
  const rows = [];
  metricsFilePeriods_(now).forEach(period => {
    const fromMonth = period.fromKey.slice(0, 7);
    const toMonth = period.toKey.slice(0, 7);
    const inPeriod = d => d >= period.fromKey && d <= period.toKey;
    const monthInPeriod = m => m >= fromMonth && m <= toMonth;
    groups.forEach(group => {
      const all = group === METRICS_FILE_ALL_BUILDINGS;
      const measured = measureMetricsFile_(facts, (d, b) => inPeriod(d) && (all || b === group));
      const monthly = monthlyRows.filter(r => r.Building !== METRICS_FILE_ALL_BUILDINGS &&
        monthInPeriod(r.Month) && (all || r.Building === group));
      const typedMonths = (manualRows || []).filter(e => monthInPeriod(e.monthKey) &&
        (all || e.building === group)).map(e => `${e.monthKey}-01`);
      const dataFrom = [measured.firstKey].concat(typedMonths).filter(Boolean).sort()[0] || '';
      const row = {
        Period: period.label,
        Building: group,
        From: period.fromKey ? metricsFileDateOf_(period.fromKey) : (dataFrom ? metricsFileDateOf_(dataFrom) : ''),
        To: metricsFileDateOf_(period.toKey),
        Data_From: dataFrom ? metricsFileDateOf_(dataFrom) : ''
      };
      METRICS_FILE_ADDITIVE.forEach(h => { row[h] = metricsFileSum_(monthly.map(r => r[h])); });
      // Counted, never added: nothing typed can be told apart by person.
      row.Programs_Run = measured.Programs_Run;
      row.Unique_People = measured.Unique_People;
      row.New_People = measured.New_People;
      row.People_Counted_From = measured.firstVisitKey ? metricsFileDateOf_(measured.firstVisitKey) : '';
      row.Attendance_Rate = measured.Attendance_Rate;
      rows.push(row);
    });
  });
  return rows;
}

/** Pure: one row per program per building, held figures plus the next date. */
function buildMetricsFilePrograms(facts) {
  const programs = {};
  const keyOf = s => `${s.building}|${s.program}`;
  facts.sessions.forEach(s => {
    if (s.cancelled) return;
    const entry = programs[keyOf(s)] || (programs[keyOf(s)] = {
      program: s.program, building: s.building, lunch: s.lunch, held: [], next: '', titles: {}
    });
    Object.keys(s.titles).forEach(t => { entry.titles[t] = true; });
    if (s.held) entry.held.push(s);
    else if (s.dateKey >= facts.todayKey && (!entry.next || s.dateKey < entry.next)) entry.next = s.dateKey;
  });
  const visitsBy = {};
  facts.visits.forEach(v => { (visitsBy[`${v.building}|${v.program}`] = visitsBy[`${v.building}|${v.program}`] || []).push(v); });
  return Object.keys(programs).sort((a, b) => {
    const x = programs[a];
    const y = programs[b];
    return x.building.localeCompare(y.building) || x.program.localeCompare(y.program);
  }).map(key => {
    const entry = programs[key];
    const measured = measureMetricsFileSlice_(entry.held, visitsBy[key] || [], [], []);
    const dates = entry.held.map(s => s.dateKey).sort();
    const merged = Object.keys(entry.titles).filter(t => normalizeNameKey(t) !== normalizeNameKey(entry.program)).sort();
    return {
      Program: entry.program,
      Building: entry.building,
      Kind: entry.lunch ? 'Lunch' : 'Program',
      Sessions_Held: entry.lunch ? measured.Lunch_Days : measured.Sessions_Held,
      First_Held: dates.length ? metricsFileDateOf_(dates[0]) : '',
      Last_Held: dates.length ? metricsFileDateOf_(dates[dates.length - 1]) : '',
      Next_Session: entry.next ? metricsFileDateOf_(entry.next) : '',
      Registrations: measured.Registrations,
      Unique_People: measured.Unique_People,
      Sessions_With_Attendance: measured.Sessions_With_Attendance,
      Registered_At_Those_Sessions: measured.Registered_At_Those_Sessions,
      Attended: measured.Attended,
      Attendance_Rate: measured.Attendance_Rate,
      Titles_Merged: merged.join('; ')
    };
  });
}

/** Pure: what is scheduled from today on, per month per building (+ All). */
function buildMetricsFileUpcoming(facts) {
  const cells = {};
  const cell = (monthKey, building) => {
    const key = `${monthKey}|${building}`;
    return cells[key] || (cells[key] = { monthKey: monthKey, building: building,
      sessions: 0, lunch: 0, registrations: 0, people: {}, waitlisted: 0 });
  };
  facts.sessions.forEach(s => {
    if (s.cancelled || s.dateKey < facts.todayKey) return;
    [s.building, METRICS_FILE_ALL_BUILDINGS].forEach(b => {
      const c = cell(s.monthKey, b);
      if (s.lunch) c.lunch++; else c.sessions++;
      c.waitlisted += s.waitlisted;
    });
  });
  facts.upcomingRegistrations.forEach(reg => {
    [reg.session.building, METRICS_FILE_ALL_BUILDINGS].forEach(b => {
      const c = cell(reg.session.monthKey, b);
      c.registrations++;
      if (reg.person) c.people[reg.person] = true;
    });
  });
  return Object.keys(cells).map(k => cells[k]).sort((a, b) =>
    a.monthKey.localeCompare(b.monthKey) ||
    (a.building === METRICS_FILE_ALL_BUILDINGS ? -1 : (b.building === METRICS_FILE_ALL_BUILDINGS ? 1 : 0)) ||
    a.building.localeCompare(b.building)
  ).map(c => ({
    Month: c.monthKey, Building: c.building, Sessions_Scheduled: c.sessions, Lunch_Days: c.lunch,
    Registrations_So_Far: c.registrations, Unique_People_So_Far: Object.keys(c.people).length,
    Waitlisted: c.waitlisted
  }));
}

/**
 * Pure: every tab's rows as arrays in header order. `personIdOf` turns a
 * name key into the scrambled id; the file never sees a name.
 */
function buildMetricsFileTables(facts, manualRows, now, personIdOf) {
  const monthly = buildMetricsFileMonthly(facts, manualRows);
  const label = monthKey => metricsMonthLabel(monthKey);
  const toArrays = (name, objects, extra) => objects.map(o => {
    const full = Object.assign({}, o, extra ? extra(o) : {});
    return METRICS_FILE_HEADERS[name].map(h => (full[h] === undefined || full[h] === null ? '' : full[h]));
  });
  const monthCells = o => ({ Month: metricsFileMonthDate_(o.Month), Month_Label: label(o.Month) });
  const held = facts.sessions.filter(s => s.held)
    .sort((a, b) => a.dateKey.localeCompare(b.dateKey) || a.building.localeCompare(b.building) ||
      a.program.localeCompare(b.program));
  const ids = {};
  const idOf = person => (person ? (ids[person] || (ids[person] = personIdOf(person))) : '');

  return {
    Summary: toArrays('Summary', buildMetricsFileSummary(facts, monthly, manualRows, now)),
    Monthly: toArrays('Monthly', monthly, monthCells),
    Programs: toArrays('Programs', buildMetricsFilePrograms(facts)),
    Upcoming: toArrays('Upcoming', buildMetricsFileUpcoming(facts), monthCells),
    Sessions: held.map(s => [metricsFileDateOf_(s.dateKey), metricsFileMonthDate_(s.monthKey), s.building,
      s.program, s.lunch ? 'Lunch' : 'Program', s.registered, s.attended > 0 ? 1 : 0,
      s.attended > 0 ? s.attended : '']),
    Visits: facts.visits.map(v => [metricsFileDateOf_(v.dateKey), metricsFileMonthDate_(v.monthKey),
      v.building, v.program, v.lunch ? 'Lunch' : 'Program', idOf(v.person), v.first ? 1 : 0,
      v.session.attended > 0 ? 1 : 0, v.session.attended > 0 ? (v.attended ? 1 : 0) : '']),
    About: metricsFileAboutRows_(now)
  };
}

/** The About tab: one row per tab, then the rules. */
function metricsFileAboutRows_(now) {
  return [
    ['Last updated', Utilities.formatDate(now, TIMEZONE, 'yyyy-MM-dd HH:mm')],
    ['Summary', 'All time, this fiscal year (from July 1), the last 12 months and this month so far, ' +
      'per building and for all buildings. "To" is yesterday: nothing today or later is counted as held.'],
    ['Monthly', 'One row per month per building, plus an All buildings row. Held sessions only. ' +
      'Source says whether a row was counted from the workbook, typed on Manual_Entry, or both.'],
    ['Programs', 'One row per program per building, every date the workbook still holds. Titles listed in ' +
      'Also_Known_As on Program_Settings are merged; Titles_Merged lists the spellings folded in.'],
    ['Upcoming', 'Sessions from today on, by month and building, with sign-ups so far.'],
    ['Sessions', 'One row per held session. Attendance_Taken is 1 when anybody was ticked Attended.'],
    ['Visits', 'One row per registration at a held session. Person_ID is a scrambled id, the same for a ' +
      'person every night; no names are in this file. First_Visit is 1 on a person\'s first held visit.'],
    ['Manual_Entry', 'The one tab to type into: monthly totals from paper or CoPilot, one row per month ' +
      'per building (Month like 2026-08). A typed number replaces the counted one for that month and ' +
      'building. The nightly update never changes this tab.'],
    ['Unique people', 'Counted once per period from the visits, never added up across months. Typed months ' +
      'have no names, so People_Counted_From says where the count starts.'],
    ['Attendance rate', 'Attended divided by registrations at the sessions where attendance was taken. ' +
      'Sessions nobody marked are left out, not counted as no-shows.'],
    ['not tracked', 'Nothing was recorded (no meals ticked, no volunteer hours, no attendance taken). ' +
      'Not the same as zero. Looker Studio reads it as blank.'],
    ['Rows that go', 'Counts come from the rows still in the workbook. A month whose registrant rows are ' +
      'archived drops out unless it is typed on Manual_Entry.']
  ];
}

// ----------------------------------------------------------------------------
// 99zzo-c. The file
// ----------------------------------------------------------------------------

/** The scrambled id for a name key: a salted SHA-256, first 6 bytes in hex. */
function metricsFilePersonId_(nameKey, salt) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, `${salt}|${nameKey}`,
    Utilities.Charset.UTF_8);
  let hex = '';
  for (let i = 0; i < 6; i++) {
    const b = ((Number(bytes[i]) % 256) + 256) % 256;
    hex += (b < 16 ? '0' : '') + b.toString(16);
  }
  return `P-${hex}`;
}

/** The salt, made once. */
function metricsFileSalt_() {
  const props = PropertiesService.getScriptProperties();
  let salt = props.getProperty(METRICS_FILE_SALT_PROP_KEY);
  if (!salt) {
    salt = Utilities.getUuid();
    props.setProperty(METRICS_FILE_SALT_PROP_KEY, salt);
  }
  return salt;
}

/**
 * The file, opened — or made, the first time. A stored id that will not open
 * is NOT silently replaced unless the file is in the trash: Manual_Entry holds
 * typed numbers nobody else has, and a second file would hide them.
 */
function openOrCreateMetricsFile_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty(METRICS_FILE_ID_PROP_KEY);
  if (id) {
    let trashed = false;
    try { trashed = DriveApp.getFileById(id).isTrashed(); } catch (err) { trashed = false; }
    if (!trashed) {
      try {
        return { ss: SpreadsheetApp.openById(id), created: false };
      } catch (err) {
        throw new Error(`The ${METRICS_FILE_NAME} file (${id}) could not be opened (${err}). ` +
          `Nothing was written. If it was deleted on purpose, empty it from the trash and run this again.`);
      }
    }
    log(`ℹ️ ${METRICS_FILE_NAME}: the stored file is in the trash — making a new one.`);
  }
  const ss = SpreadsheetApp.create(METRICS_FILE_NAME);
  try { ss.setSpreadsheetTimeZone(TIMEZONE); } catch (err) { /* the default is close enough */ }
  try {
    const root = getSystemRootFolder();
    if (root) moveDriveFileInto(DriveApp.getFileById(ss.getId()), root, `the ${METRICS_FILE_NAME} file`);
  } catch (err) {
    log(`ℹ️ ${METRICS_FILE_NAME} was made but could not be filed (${err}).`);
  }
  props.setProperty(METRICS_FILE_ID_PROP_KEY, ss.getId());
  log(`Created ${METRICS_FILE_NAME}: ${ss.getUrl()}`);
  return { ss: ss, created: true };
}

/** A tab, made if missing, with its header row frozen. */
function metricsFileSheet_(ss, name) {
  let sheet = ss.getSheetByName(name);
  if (sheet) return { sheet: sheet, fresh: false };
  sheet = ss.insertSheet(name, ss.getSheets().length);
  return { sheet: sheet, fresh: true };
}

/**
 * Writes one tab: the header and rows in ONE setValues, padded with blanks
 * over whatever the tab held before (no clear() first — 99u), then the number
 * formats in ONE setNumberFormats.
 */
function writeMetricsFileTab_(ss, name, rows) {
  const headers = METRICS_FILE_HEADERS[name];
  const got = metricsFileSheet_(ss, name);
  const sheet = got.sheet;
  const width = headers.length;
  const height = rows.length + 1;
  const outRows = Math.max(height, sheet.getLastRow());
  const outCols = Math.max(width, sheet.getLastColumn());
  if (sheet.getMaxRows() < outRows) sheet.insertRowsAfter(sheet.getMaxRows(), outRows - sheet.getMaxRows());
  if (sheet.getMaxColumns() < outCols) {
    sheet.insertColumnsAfter(sheet.getMaxColumns(), outCols - sheet.getMaxColumns());
  }
  const blank = () => new Array(outCols).fill('');
  const grid = [headers.concat(new Array(outCols - width).fill(''))]
    .concat(rows.map(r => r.concat(new Array(outCols - width).fill(''))));
  while (grid.length < outRows) grid.push(blank());
  sheet.getRange(1, 1, outRows, outCols).setValues(grid);

  if (rows.length > 0) {
    const formats = headers.map(h => METRICS_FILE_FORMATS[h] || 'General');
    sheet.getRange(2, 1, rows.length, width).setNumberFormats(rows.map(() => formats));
  }
  if (got.fresh) {
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, width).setFontWeight('bold');
  }
}

/** Manual_Entry: made with its header if missing, otherwise only read. */
function readMetricsManualEntryTab_(ss) {
  const got = metricsFileSheet_(ss, METRICS_FILE_TABS.MANUAL);
  if (got.fresh || got.sheet.getLastRow() === 0) {
    const headers = METRICS_FILE_HEADERS.Manual_Entry;
    got.sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
    got.sheet.setFrozenRows(1);
    return [];
  }
  return parseMetricsManualEntries(got.sheet.getDataRange().getValues());
}

/**
 * Reads the workbook, writes the file. Returns { url, created, counts }.
 * `options.now` pins the calendar (tests).
 */
function writeMetricsFile(options) {
  options = options || {};
  const now = options.now || new Date();
  const workbook = SpreadsheetApp.getActiveSpreadsheet();
  const sessionSheet = workbook.getSheetByName(SHEET_NAMES.PROGRAM_DASHBOARD);
  const registrantSheet = workbook.getSheetByName(SHEET_NAMES.REGISTRANT_DASH);
  let volunteerVisits = [];
  try { volunteerVisits = readVolunteerVisits(); } catch (err) {
    log(`ℹ️ ${METRICS_FILE_NAME}: could not read volunteer hours (${err}) — they read "not tracked".`);
  }
  const facts = collectMetricsFileFacts({
    sessionRows: sessionSheet
      ? readAllSectionedRowValues(sessionSheet, HEADERS.All_Program_Sessions, 'Event_ID') : [],
    sessionMap: getIndexMap(HEADERS.All_Program_Sessions),
    registrantRows: registrantSheet
      ? readAllSectionedRowValues(registrantSheet, HEADERS.All_Registrants, 'Event_ID') : [],
    registrantMap: getIndexMap(HEADERS.All_Registrants),
    isLeaderRow: programLeaderRowTester(),
    volunteerVisits: volunteerVisits
  }, now);

  const opened = openOrCreateMetricsFile_();
  const ss = opened.ss;
  const manualRows = readMetricsManualEntryTab_(ss);
  const salt = metricsFileSalt_();
  const tables = buildMetricsFileTables(facts, manualRows, now, key => metricsFilePersonId_(key, salt));

  [METRICS_FILE_TABS.SUMMARY, METRICS_FILE_TABS.MONTHLY, METRICS_FILE_TABS.PROGRAMS,
    METRICS_FILE_TABS.UPCOMING, METRICS_FILE_TABS.SESSIONS, METRICS_FILE_TABS.VISITS]
    .forEach(name => writeMetricsFileTab_(ss, name, tables[name]));
  writeMetricsFileTab_(ss, METRICS_FILE_TABS.ABOUT, tables.About);

  if (opened.created) {
    // The blank first tab a new spreadsheet comes with.
    ss.getSheets().forEach(sheet => {
      const name = sheet.getName();
      if (!METRICS_FILE_HEADERS[name] && sheet.getLastRow() === 0 && ss.getSheets().length > 1) {
        ss.deleteSheet(sheet);
      }
    });
    const summary = ss.getSheetByName(METRICS_FILE_TABS.SUMMARY);
    if (summary) { ss.setActiveSheet(summary); ss.moveActiveSheet(1); }
  }

  const counts = { sessions: tables.Sessions.length, visits: tables.Visits.length,
    months: tables.Monthly.length, typed: manualRows.length };
  log(`${METRICS_FILE_NAME} updated: ${counts.sessions} held session(s), ${counts.visits} visit(s), ` +
    `${counts.months} month row(s), ${counts.typed} typed row(s).`);
  return { url: ss.getUrl(), created: opened.created, counts: counts };
}

/** TRIGGER (nightly, METRICS_FILE_HOUR). */
function writeMetricsFileNightly() {
  try {
    return writeMetricsFile();
  } catch (err) {
    log(`⚠️ ${METRICS_FILE_NAME} was not updated tonight: ${err}`);
    throw err;
  } finally {
    try { flushRunLog(); } catch (err) { /* console already has every line */ }
  }
}

/** MENU (Settings & Fixes): write it now and say where it is. */
function refreshMetricsFileNow() {
  const result = writeMetricsFile();
  const message = `${METRICS_FILE_NAME} ${result.created ? 'created' : 'updated'}: ` +
    `${result.counts.sessions} held sessions, ${result.counts.visits} visits.\n\n${result.url}`;
  const ui = tryGetUi_();
  if (ui) ui.alert(METRICS_FILE_NAME, message, ui.ButtonSet.OK);
  else toastIfPossible(message);
  return result;
}
