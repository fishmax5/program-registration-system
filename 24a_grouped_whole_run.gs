// ============================================================================
// 4f. A SERIES GETS ONE FORM FOR ITS WHOLE RUN  (24, 94, 21 — December 2026)
// ============================================================================
//
// The sync looks SYNC_LOOKAHEAD_DAYS ahead (rounded out to the end of that
// month) and every form used to stop at that line. For a [Grouped] series that
// meant a form for HALF a class: Monday T'ai Chi (Winter) runs January and
// February, and on December 1 its form offered only January. February's dates
// joined the same form a month later, but for that month somebody signing up
// for the winter session could not sign up for the winter session.
//
// THE RULE NOW: once the lookahead touches any date of a [Grouped] series, the
// form carries every date of that run. Two halves make it true:
//
//   1. THE READ (addGroupedRunsPastWindow_, called by buildGroupsForWindow in
//      21). The calendar is only read to the window's end, so for each grouped
//      program with a date near that end, its calendar is read on past it —
//      one search per program, filtered back to the exact title — and the
//      later dates join the same sessions list the window produced.
//   2. THE TRIM (wholeGroupedRunSessions_, called by trimGroupsToFormWindows in
//      94). Dates past the horizon are kept for a [Grouped] group while they
//      continue the run that the horizon touched: no gap longer than
//      GROUPED_RUN_GAP_DAYS between one date and the next. A later run with the
//      same title (the same course again in spring) is a new run, and waits
//      for the horizon as it always has.
//
// WHAT IS LEFT AS IT WAS, and why:
//   • [Regular] / [Monthly] programs are a form per calendar month by design,
//     and the horizon already ends on a month's last day, so a month's form is
//     never cut in half.
//   • A grouped run longer than GROUPED_RUN_MAX_WEEKS is a standing program
//     typed [Grouped], not a course — a year of dates on one page says nothing
//     useful — so it keeps growing month by month as before. Same ceiling the
//     week labels use (99zzj).
//   • Appointment programs have their own rolling window (94).
// ============================================================================

/** Longest break inside one run: past this, the next date starts a new run. */
const GROUPED_RUN_GAP_DAYS = 35;

/** A run longer than this (counted from its first date in the window) is not a course. */
const GROUPED_RUN_MAX_WEEKS = 26;

const GROUPED_RUN_DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Pure. The sessions a [Grouped] group's form keeps when `ordinaryEnd` is the
 * horizon: every date up to it, then every later date that continues the same
 * run. Returns just the dates up to the horizon when there are none of those,
 * or when the run would go past GROUPED_RUN_MAX_WEEKS.
 */
function wholeGroupedRunSessions_(sessions, ordinaryEnd) {
  const startOf = s => (s && s.event ? s.event.getStartTime() : null);
  const within = (sessions || []).filter(s => {
    const start = startOf(s);
    return !start || start <= ordinaryEnd;
  });
  const dated = within.map(startOf).filter(Boolean).map(d => d.getTime());
  if (!dated.length) return within;
  const first = Math.min.apply(null, dated);
  let last = Math.max.apply(null, dated);
  const later = (sessions || [])
    .filter(s => { const start = startOf(s); return start && start > ordinaryEnd; })
    .sort((a, b) => startOf(a) - startOf(b));
  const extra = [];
  for (let i = 0; i < later.length; i++) {
    const at = startOf(later[i]).getTime();
    if (at - last > GROUPED_RUN_GAP_DAYS * GROUPED_RUN_DAY_MS) break; // the run is over
    if (at - first > GROUPED_RUN_MAX_WEEKS * 7 * GROUPED_RUN_DAY_MS) return within; // a standing program
    extra.push(later[i]);
    last = at;
  }
  return within.concat(extra);
}

/** The one word a calendar search is asked for: the title's longest plain word. */
function groupedRunSearchWord_(title) {
  return String(title || '').split(/[^A-Za-z0-9]+/)
    .reduce((best, word) => (word.length > best.length ? word : best), '');
}

/**
 * Reads on past `readEnd` for every [Grouped] program with a date within
 * GROUPED_RUN_GAP_DAYS of it, and appends the dates it finds to
 * `parsedSessions` in the same shape buildGroupsForWindow() builds. Same
 * filters as the window read: no all-day events, no tentative titles, and the
 * exact clean title. Returns how many dates it added. Never throws: a calendar
 * that cannot be read past the window leaves its program as it was.
 */
function addGroupedRunsPastWindow_(parsedSessions, readEnd) {
  if (!parsedSessions || !parsedSessions.length || !readEnd) return 0;
  const seen = new Set();
  const seenKey = (calendarId, ev) => `${calendarId}|${ev.getId ? ev.getId() : ''}|${ev.getStartTime().getTime()}`;
  const programs = {};
  parsedSessions.forEach(p => {
    try {
      seen.add(seenKey(p.calendarId, p.event));
      if (!p.parsed || !p.parsed.isFixed || p.parsed.isAssistance) return;
      const key = `${p.calendarId}\u0000${p.parsed.cleanTitle}`;
      const start = p.event.getStartTime();
      if (!programs[key] || start > programs[key].last) {
        programs[key] = {
          calendarId: p.calendarId, locationName: p.locationName,
          cleanTitle: p.parsed.cleanTitle, last: start
        };
      }
    } catch (err) { /* one unreadable event is not the whole run */ }
  });

  const to = new Date(readEnd.getTime() + GROUPED_RUN_MAX_WEEKS * 7 * GROUPED_RUN_DAY_MS);
  let added = 0;
  Object.keys(programs).forEach(key => {
    const program = programs[key];
    if (readEnd - program.last > GROUPED_RUN_GAP_DAYS * GROUPED_RUN_DAY_MS) return;
    const word = groupedRunSearchWord_(program.cleanTitle);
    let events = [];
    try {
      const calendar = CalendarApp.getCalendarById(program.calendarId);
      if (!calendar) return;
      events = (word ? calendar.getEvents(readEnd, to, { search: word }) : calendar.getEvents(readEnd, to)) || [];
    } catch (err) {
      log(`⚠️ Could not read ${program.cleanTitle} past the sync window (${err}); its form keeps the window's dates.`);
      return;
    }
    events.forEach(ev => {
      try {
        if (ev.isAllDayEvent()) return;
        if (ev.getStartTime() <= readEnd) return; // the window already read it
        const parsed = parseEventTitle(ev.getTitle());
        if (!parsed || parsed.isTentative || parsed.cleanTitle !== program.cleanTitle) return;
        const k = seenKey(program.calendarId, ev);
        if (seen.has(k)) return;
        seen.add(k);
        assignEventSettings(parsed, resolveEventSettings(ev, parsed));
        parsedSessions.push({ event: ev, parsed, calendarId: program.calendarId, locationName: program.locationName });
        added++;
      } catch (err) { /* one unreadable event is not the whole run */ }
    });
  });
  if (added) log(`Read ${added} later date(s) of grouped series past the sync window, so each form covers its whole run.`);
  return added;
}
