/**
 * One color per location, used BOTH for the Location cell itself and (on
 * Master_Lunch_Dashboard) for the whole row band — see
 * buildLocationColorRules() / buildLocationRowTintRules().
 */
defineLazyGlobal_('LOCATION_COLOR_MAP', () => ({
  // THE TINT LAYER (see PALETTE): the same three hues these have always been,
  // so nobody has to relearn which building is which — but paled off, because
  // at their old strength they were indistinguishable from the status colors
  // sitting in the next column. A location is context, not a signal.
  'Narberth': PALETTE.LOC_PEACH,
  'Ashbridge': PALETTE.LOC_GREEN,
  'Zoom': PALETTE.LOC_LILAC
}));

const SHEET_NAMES = {
  CONFIG: 'Config',
  // The per-session table. It was called 'Master_Program_Dashboard', then
  // briefly 'Program_Sessions' — it was never a dashboard in the sense the
  // lunch one is: it is the session ledger every other tab is derived from,
  // and the month tab is what a person reads when they want a summary.
  // LEGACY_SHEET_RENAMES carries an existing workbook's tab across in place,
  // rows and formatting intact.
  //
  // Its HEADERS key was renamed with it, unlike the usual practice here
  // (LEADER_SHEET_REGISTRY_PROP_KEY is still spelled
  // 'INSTRUCTOR_SHEET_REGISTRY_V1'): HEADERS is indexed by SHEET NAME in
  // 13_lunch_only_signup_form.gs and 14_saved_column_widths.gs, and the
  // month tab has now taken the name 'Master_Program_Dashboard' — so a
  // HEADERS key left on the old spelling would hand the month tab the
  // session table's columns.
  PROGRAM_DASHBOARD: 'All_Program_Sessions',
  // ONE ROW PER PROGRAM — one title, at the building(s) it runs in, for as
  // long as it runs. DERIVED, top to bottom, from the session table:
  // nothing is stored here that is not already on a session row, which is
  // what makes deleting this tab a cosmetic act rather than a data loss.
  // See 78_program_month_dashboard.gs. It carries the name the session
  // ledger gave up: 'Master_Program_Dashboard' is what everybody already
  // calls the front page, and the month view is what the front page now is.
  PROGRAM_MONTH: 'Master_Program_Dashboard',
  REGISTRANT_DASH: 'All_Registrants',
  LUNCH_DASHBOARD: 'Master_Lunch_Dashboard',
  LUNCH_ROSTER: 'All_Lunch_Registrants',
  LUNCH_SCHEDULE: 'Lunch_Schedule',
  TRIAGE: 'Deleted_Event_Triage',
  MEMBER_ROLL: 'Member_Roll',
  // The member merge's receipt (99zzt): one row per merge, per undo and per
  // "not the same person". A back-room tab (99zp) — the dialog reads it out.
  MEMBER_MERGES: 'Member_Merges',
  // WHAT COPILOT KNOWS ABOUT EACH PERSON (99zzw): one row per consumer from the
  // county database's Consumer Listing export, with the Member_Roll name each
  // one matched. Demographics and household income live here and nowhere else
  // in the workbook, so the tab is created hidden. Rewritten whole by each load.
  COPILOT_CONSUMERS: 'CoPilot_Consumers',
  // EVERYTHING STANDING THAT IS TRUE OF A PROGRAM, on one row.
  //
  // This was two tabs — Program_Options ("the big room, and about twelve
  // people come") and Registrant_Notifications ("invite them, and write the
  // morning of"). They had the SAME GRAIN (one row per Clean_Title x
  // Location), the SAME KEY, the same recomputed left half, and they were
  // refreshed from the same session rows in the same pass. Two tabs answering
  // one question about one program is two tabs to find, two rows to keep in
  // step through a rename, and two places for the same program to be missing
  // from. See section 6c / 9h and LEGACY_SHEET_RENAMES below: an existing
  // workbook's Program_Options tab is carried across in place and the
  // notification tab's ticks are migrated onto it.
  PROGRAM_SETTINGS: 'Program_Settings',
  // Who leads what, where to write to them, and whether they want to hear
  // about it when their roster moves — see section 9c. Separate from
  // Program_Settings because a leader is a PERSON who may lead three programs
  // at two sites, and an address column on a program row could only ever
  // answer that question in one direction. This is the tab the NO WILDCARDS
  // privacy rule lives on, and it is why the merge above stopped where it did.
  PROGRAM_LEADERS: 'Program_Leaders',
  CLUB_MEMBERS: 'Club_Members',
  // The two tabs behind [Personalized Assistance] and the per-program extra
  // questions — see ASSISTANCE_TAG and section 6g.
  PROGRAM_QUESTIONS: 'Program_Questions',
  ASSISTANCE_REQUESTS: 'Assistance_Requests',
  // The standing facts about a person that a sign-in desk would otherwise
  // have to already know — see section 6e.
  REGULAR_NEEDS: 'Regular_Needs',
  // One row per calendar month, written once and then left alone — see
  // 83_monthly_metrics.gs. It is the only tab in this workbook that is a
  // RECORD rather than a projection of the current data: the registrant rows
  // a month was counted from are eventually archived, and a stored row is
  // what still answers "how did last September compare to the one before".
  METRICS: 'Metrics',
  // One row per volunteer VISIT — who came, when, for how long, and whether it
  // was for a program or from their own kitchen table. A visit is not a
  // registration (a volunteer is working, not attending) and the hours are
  // reported on annually, which is why it is a tab of its own rather than a
  // Person_Type on All_Registrants. See 99e_volunteer_hours.gs.
  VOLUNTEER_HOURS: 'Volunteer_Hours',
  // Appointments that are deliberately NOT on any calendar — private
  // counselling, weekend help — counted for the stats and published nowhere.
  // One row per person helped per session. See 99zi_private_sessions.gs.
  PRIVATE_SESSIONS: 'Private_Sessions',
  // Addresses that asked not to receive the weekly registrant email — by the
  // link in its footer or by replying to the office. One row per address,
  // staff-editable: delete a row to put somebody back. See
  // 99zzf_weekly_email_opt_out.gs.
  WEEKLY_EMAIL_OPT_OUTS: 'Weekly_Email_Opt_Outs',
  // One row per Google Group this workbook keeps — a class group per ticked
  // program (Program_Settings' Email_Group) and the interest lists. Staff may
  // rename a group or untick Active before it is created. See 99zzh.
  EMAIL_GROUPS: 'Email_Groups',
  // The queue: one row per person per group, and the only thing Apply Group
  // Changes reads. Approve to add; Removed to take off. See 99zzh.
  GROUP_REQUESTS: 'Group_Requests',
  // One row per person on a SHARED waitlist — one list across every session
  // of a class (the Tuesday T'ai Chi waiting list), kept in a Google Group and
  // mailed to the class leader as a daily digest. See 99zzq.
  SHARED_WAITLIST: 'Shared_Waitlist',
  // The append-only record of what happened to every registration — one row
  // per EVENT (registered, cancelled, moved, corrected), never edited, never
  // removed. All_Registrants is one row per person per session MUTATED IN
  // PLACE, so "Joan cancelled" is the absence of a word she used to have and
  // there is no second copy of any of it; this tab is that second copy, and
  // the thing a lost row can be recovered from. See 99k_registration_ledger.gs.
  REGISTRATION_LEDGER: 'Registration_Ledger',
  // A waiting list for a PROGRAM, not for a date — "ring me when there is room
  // in Chair Yoga", said by somebody with no particular Tuesday in mind. It is
  // a tab of its own rather than Waitlisted rows on All_Registrants because
  // every row there hangs off one session's Event_ID, and writing one per
  // upcoming date would put a dozen invented registrations into the counts,
  // the ledger and the leader alerts. Staff-owned: Quick Mark appends, nothing
  // rewrites it. See 99z_program_waitlist.gs.
  PROGRAM_WAITLIST: 'Program_Waitlist',
  // Events that are ALWAYS OPEN and never on a calendar — Jigsaw Puzzles,
  // Community Hour. Staff-owned: one row per event per building. They are
  // offered first on Quick Mark and the sign-in app every day they are open, and
  // a walk-in is recorded against that day. See 99zv_standing_events.gs.
  STANDING_EVENTS: 'Standing_Events',
  // Programs that share ONE sign-up form per building per month — "every art
  // program in January on one form". Staff-owned: one row per bundle, the
  // title words that put a program in it. See 99zzw_form_bundles.gs.
  FORM_BUNDLES: 'Form_Bundles',
  // The registration ledger's fold, written down nightly with the ledger row
  // it covers through, so a fold reads only the rows after it. A derived
  // cache: deleting it sends every reader back to the full fold and loses
  // nothing. Hidden; machine-written. See 99zq_ledger_checkpoint.gs.
  LEDGER_CHECKPOINT: 'Ledger_Checkpoint',
  // Where rooms are said: the master list, the program → room assignments and
  // the keyword rules, four tables side by side. Staff-owned; its Room column
  // is Program_Settings' Room_Or_Setup written through, not a second store.
  // See 99zx_room_management.gs.
  ROOM_MANAGEMENT: 'Room_Management',
  // Every log() line, buffered and appended in batches, newest RUN_LOG_MAX_ROWS
  // kept, so a run can be read without the Apps Script editor or a clasp
  // login. Nothing reads it back. Hidden; machine-written. See 99zzb_run_log.gs.
  RUN_LOG: 'Run_Log'
};

const LEGACY_ACTIVE_PROGRAMS_SHEET_NAME = 'Active_Programs';

/**
 * The two tab names Program_Settings replaces, spelled out for the migrations
 * that still have to LOOK at them.
 *
 * Program_Options is renamed in place by LEGACY_SHEET_RENAMES, so the name is
 * only needed by the one-time readers that run BEFORE the first merged write
 * (readLegacyInstructorEmails, readLegacyNotifyModeRows) and may therefore
 * meet the tab under either name — see programSettingsSheetForLegacyRead().
 *
 * Registrant_Notifications is NOT renamed: a workbook that has both would
 * otherwise lose one of them. Its staff ticks are copied onto the merged tab
 * once (migrateRegistrantNotificationTicks) and the tab is then marked
 * retired, so nothing is thrown away by a migration nobody watched run.
 */
const LEGACY_PROGRAM_OPTIONS_SHEET_NAME = 'Program_Options';
const LEGACY_REGISTRANT_NOTIFICATIONS_SHEET_NAME = 'Registrant_Notifications';
const RETIRED_SHEET_NAME_SUFFIX = ' (retired)';

/**
 * Tabs this workbook used to call something else -> what they are called now.
 *
 * A tab rename is not cosmetic to a workbook that already holds data: the code
 * asks for a sheet BY NAME, and a workbook whose registrant history sits on a
 * tab nobody asks for any more would answer "no rows" — quietly, and on every
 * path at once. getOrCreateSheet() therefore renames the old tab in place
 * BEFORE it would create an empty new one, which keeps the data, its
 * formatting, and every reference to it intact.
 *
 * Only ever applied when the new name is absent: a workbook that somehow has
 * both is left exactly as it is rather than having one of them clobbered.
 */
// ORDER MATTERS HERE, which it never used to, and a value may now be a LIST.
//
// A tab that has been renamed twice is still sitting under whichever of its
// names its workbook stopped at, so the entry names them newest-first and the
// first one actually present wins:
//
//   Lunch_and_Event_Registrants -> Registrant_Dash -> All_Registrants
//   Master_Program_Dashboard -> Program_Sessions -> All_Program_Sessions
//
// A list rather than a chain of one-hop entries because the destination is
// what the "only when the new name is absent" rule is checked against: an
// already-migrated workbook HAS All_Program_Sessions, so the whole entry is
// skipped — and it has to be, because 'Master_Program_Dashboard' is no longer
// a name nobody is using. It is the MONTH tab now (SHEET_NAMES.PROGRAM_MONTH),
// which is also why that entry is written last: the month tab inherits the
// name only once the session ledger has finished vacating it.
const LEGACY_SHEET_RENAMES = {
  'All_Registrants': ['Registrant_Dash', 'Lunch_and_Event_Registrants'],
  'All_Lunch_Registrants': 'Lunch_Roster',
  // Renamed September 2026. The session ledger, under the two names it carried
  // while it was called a dashboard. A workbook that somehow holds BOTH is
  // left alone by the rule above — which is the case that matters here,
  // because Program_Sessions is a name somebody could plausibly have given a
  // tab of their own.
  'All_Program_Sessions': ['Program_Sessions', 'Master_Program_Dashboard'],
  'Master_Program_Dashboard': 'Program_Month',
  // Renamed September 2026, when Program_Options and Registrant_Notifications
  // became one tab. Program_Options is the one carried across IN PLACE,
  // because it is the older of the two and holds the column nothing can
  // regenerate (Room_Or_Setup, Typical_Attendance, years of Staff_Notes):
  // renaming it keeps the rows, the formatting and every reference to it.
  // The notification tab's ticks are copied onto it afterwards by a migration
  // rather than by a rename — two tabs cannot both become one tab by being
  // renamed, and the ticks are what "an unticked box means off" is standing on.
  'Program_Settings': LEGACY_PROGRAM_OPTIONS_SHEET_NAME
};
/**
 * Column layouts. Every date-bearing sheet now leads with Event_Date (its
 * cell background carries the month tint that used to live in a separate
 * Month column). All_Program_Sessions's session table no longer has a
 * Manual_Override column at all; the other date-bearing tabs keep it as
 * the second column.
 */
defineLazyGlobal_('HEADERS', () => ({
  // The per-session table inside All_Program_Sessions (section C).
  //
  // The KEY still spells the old tab name. That is deliberate: a schema key is
  // read by code, a tab name by people, and the tab was renamed for the
  // people. Renaming the key too would rewrite ~170 call sites to buy nothing
  // and would silently mismatch any workbook mid-upgrade. Same reasoning as
  // LEADER_SHEET_REGISTRY_PROP_KEY still being spelled
  // 'INSTRUCTOR_SHEET_REGISTRY_V1'.
  //
  // Active_Count sits directly beside Status — "how many signed up" and "is it
  // full" is the pair anyone reads first. On an APPOINTMENT session it counts
  // SLOTS TAKEN rather than heads, because that is the unit its Max_Capacity
  // is written in and Remaining_Seats is the subtraction of the two: a couple
  // seeing the provider together is one appointment, and counting them as two
  // closed a session with a free time still on its form. See
  // occupancyForSession(). The three CAPACITY columns
  // (Max_Capacity / Waitlist_Count / Remaining_Seats) trail at the end of the
  // VISIBLE run instead, ahead of the hidden plumbing block: most programs
  // here are uncapped, so all three read "" / "🟢 Unlimited" on most rows, and
  // three columns of nothing sitting between the count and the status pushed
  // the form links off the screen to say it.
  //
  // Hidden columns (PROGRAM_DASHBOARD_HIDDEN_COLUMNS) stay last. They don't
  // have to be — applyColumnVisibility() hides by NAME, not position — but
  // keeping them there means the visible table is a contiguous block, which
  // is what makes "the end of the row" mean anything.
  //
  // Club and No_Registration sit immediately after Type_Tag because the three
  // together are what decide how a program behaves: Type_Tag says which
  // sessions share a form, Club says whether signing up once keeps you signed
  // up (see CLUB_TAG), and No_Registration says whether there is a form at all
  // (see NO_REGISTRATION_TAG).
  //
  // All three are calendar-derived AND editable here. The two flags are real
  // checkboxes: ticking one asks, then writes its tag into the program's
  // calendar event descriptions, which is what makes the tick stick instead of
  // being wiped by the next render (see handleProgramDashboardEdit()).
  //
  // Event_Time reads as a RANGE ("10:00 AM – 11:30 AM"), which needs an end
  // time to exist somewhere. Event_Date has only ever carried the START, so
  // Event_End is stored alongside the other machine columns at the end of the
  // row and hidden: nobody reads a raw datetime, but Event_Time and the
  // registrant rows are both built from it. A row written before this column
  // existed simply has none, and Event_Time falls back to the start time
  // alone rather than inventing an end.
  //
  // Personalized_Assistance is the third flag, beside the other two and for
  // the same reason: it is what decides how the program is registered for at
  // all (by a time, not by a date — see ASSISTANCE_TAG). Slot_Minutes rides
  // with the hidden machine columns because it is an input to the slot
  // arithmetic rather than something staff read: it is how the form layer
  // rebuilds a session's appointment times without going back to the calendar.
  // Registrant_Sheet_Link points at the one file this system produces OUTSIDE
  // the workbook — a program's view-only roster sheet, for programs with a
  // leader. DERIVED: every render recomputes it from the registry and
  // overwrites the cell (69). Sign_In_Sheet_Link is RETIRED (Nov 2026):
  // written blank and hidden, kept only so appends stay aligned.
  //
  // Waitlist_Only is the fourth tick and the odd one out: the other three
  // describe a PROGRAM and are the same on every one of its dates, while this
  // one describes THIS DATE and nothing else (see WAITLIST_ONLY_TAG). It sits
  // with the capacity columns rather than with the flags for exactly that
  // reason — it is the answer to "can this session still take anybody",
  // alongside the three numbers that usually answer it — and ticking it sends
  // every further registration for that one session to the waitlist however
  // much room Max_Capacity says is left, including when there is no cap at all.
  //
  // THE FRONT FOUR (Nov 2026, 99zzg): after the date, a one-letter building
  // (`Loc` — A / N / Z, in the building's tint), the title (linked to the
  // program's roster), how many are registered, and the room. `Location` and
  // `Registrant_Sheet_Link` are still here and still what every reader reads —
  // moved to the hidden end, because the letter and the title's link now say
  // what they said. `Room` is the date's EFFECTIVE room (Room_Override, else
  // the program's usual room); picking one from its dropdown writes
  // Room_Override (handleSessionRoomEdit_). Readers project by NAME, so the
  // order is free to change; `26`'s append writes by the tab's own names.
  All_Program_Sessions: [
    'Event_Date', 'Loc', 'Clean_Title', 'Active_Count', 'Room',
    'Event_Time', 'Type_Tag', 'Club', 'No_Registration',
    'Personalized_Assistance',
    'Status', 'Waitlist_Only', 'Form_Response_Link', 'Edit_Form_Link',
    'Sign_In_Sheet_Link',
    'Max_Capacity', 'Waitlist_Count', 'Remaining_Seats',
    'Form_ID', 'Calendar_Synced?', 'Event_ID', 'Calendar_Source', 'Event_End', 'Slot_Minutes',
    'Max_Per_Month',
    // The calendar event's description, cleaned of our links and tags — what
    // the top of the form says (99t). LAST and hidden, for the same reason as
    // Program_Questions' Description_Placement: existing rows read it as blank
    // until the sync's reconcile pass fills it in.
    'Event_Description',
    // A room for THIS DATE only, typed by staff when a session moves rooms at
    // the last minute (99zw). LAST, for the same reason Event_Description is:
    // existing rows read it as blank, and the next render writes it out. The
    // only column on this table that no calendar read regenerates, which is
    // why the sync leaves it alone: the render writes back every column of the
    // rows it read, and new rows are only ever appended. Never written to the
    // calendar event's Location.
    'Room_Override',
    // Hidden plumbing since the front columns (99zzg) — see the note above.
    'Location', 'Registrant_Sheet_Link'
  ],
  /**
   * Master_Program_Dashboard — ONE ROW PER PROGRAM (see SHEET_NAMES.PROGRAM_MONTH).
   *
   * It was one row per program-MONTH, which was the right grain for the tab's
   * first question — buildEventGroups() makes one FORM per program per month,
   * so that is the unit a capacity and a set of links belong to. It is the
   * wrong grain for the question people actually bring to a front page:
   * "what do we run, and who runs it?" A weekly class was twelve rows a year,
   * eleven of which differed from the first only in which twelve dates they
   * summed.
   *
   * A PROGRAM IS ITS TITLE AND THE BUILDING(S) IT RUNS IN, and the row's
   * identity says exactly that. Form_ID is still what resolves the one case a
   * (title, location) key gets wrong — a [Shared] program has ONE form across
   * two buildings and is ONE thing to run, so it is one row with Location
   * reading "Narberth + Ashbridge" — but the form is no longer the key
   * itself, because a Regular program takes a NEW form every month and
   * keying on it is how the month got into the grain in the first place.
   *
   * THE ROW LEADS WITH WHAT THE PROGRAM IS — Location, then Program. It led
   * with Next_Date, for the same reason Event_Date leads every other
   * date-bearing tab, and that reason does not transfer: those tabs are one
   * row per DATE and are sorted and split by it, so the date IS the row's
   * place in the list. Here it is one row per PROGRAM, and a date in the lead
   * column made the tab read as a date-sorted list of sessions — the very
   * thing this tab exists to collapse. The identity columns lead it now, and
   * the programs are ordered by name (partitionRunningPrograms, 78).
   *
   * NEXT_DATE IS STILL A REAL DATE and still carries the month tint; it has
   * simply moved to where its question is asked. It sits with Schedule,
   * because "when does it next run" is the same question as "when does it
   * run" — immediately BEFORE it rather than after, so Schedule keeps
   * Sessions (its drill-through to the dates) next to it. It is BLANK for a
   * program that is not currently running, which is the whole of what the
   * Running / Not currently running split is decided on. Last_Date is when it
   * last ran (or last will), and is the column that answers "when did this
   * stop" now that neither section is ordered by it.
   *
   * EIGHTEEN COLUMNS A PERSON READS, and three behind them (Room, hidden
   * until somebody keeps rooms, and the two keys). It was nineteen at
   * twelve times the row count. The rule describeProgramMonthSchedule() was
   * written under became the rule for the whole tab: THE FACT GOES IN THE
   * CELL AND THE FOLLOW-UP QUESTION GOES IN A CELL NOTE.
   *
   *   Schedule  the cadence, the times, the span and the count — "Weekly ·
   *             Tue 9:30 AM – 11:30 AM · Sep 2026 – Jun 2027 · 38 sessions".
   *             The per-month breakdown, and any week the run skips, are in
   *             the note. Sessions drills through to the session table, which
   *             is where a month of dates belongs.
   *   Notify    the six notification tick boxes on Program_Settings, as one
   *             phrase — "Cal · 7d · AM". READ-ONLY, and read fresh on every
   *             render off the one memoized read of that tab the invitation
   *             and reminder passes already make. Nothing is stored: the
   *             ticks are the answer, this is a window onto them, and the
   *             place to change one is the tab that owns it.
   *   Room      Program_Settings' Room_Or_Setup, same read, same rule.
   *   Seats     Registered + Max_Capacity + Fill + Waitlist, summed over THIS
   *             MONTH AND NEXT — not over the program's whole life. At this
   *             grain a lifetime total would be a number that only ever goes
   *             up, says nothing about whether there is room next Tuesday, and
   *             would read as a capacity somebody could book against. The
   *             window is stated in the column note, and the Sessions
   *             drill-through is where history lives.
   *   Register_Link, Edit_Form_Link
   *             the session rows' Form_Response_Link and Edit_Form_Link, ONE
   *             LINK PER CELL, each a =HYPERLINK() with a short word on it
   *             ("Register", "Edit form"; Sign_In_Link went with the sign-in
   *             sheets, Nov 2026) — the CURRENT ones, off
   *             the program's most recent session, because a Regular program
   *             has a form per month and the one worth handing out is this
   *             month's. They were one 'Links' cell of rich text with a live
   *             link per word; four small targets in one cell is four chances
   *             to open the wrong thing, so the fact-in-the-cell rule now gives
   *             each link a cell of its own (PROGRAM_MONTH_LINK_PARTS, 78).
   *             No alias carries 'Links' across: nothing reads this tab, and
   *             the next render redraws it whole.
   *
   * THE THREE PROGRAM FLAGS LIVE HERE — Club, No_Registration and
   * Personalized_Assistance, as real tick boxes on the row of the thing they
   * describe. They were on the session table, where they were ticked onto
   * EVERY row of a program because they are facts about the program and not
   * about a date: twelve identical checkboxes, eleven of which existed only so
   * that the twelfth could not disagree with them. This is the row that IS the
   * program, so it is the row that carries them; the session table keeps the
   * columns as hidden plumbing (PROGRAM_DASHBOARD_HIDDEN_COLUMNS), because
   * they are still where the answer is stored and where the calendar sync
   * reconciles it.
   *
   * They are WINDOWS, like Leader, and for the same reason: ticking one writes
   * through to every session row of that program and queues the tag onto the
   * calendar (handleProgramMonthFlagEdit in 18), and the next render reads the
   * answer back off the session rows. Nothing is stored here.
   *
   * LEADER IS NOT STORAGE. It is the one column on this tab that a person may
   * TYPE into, and what they type is written straight onto Program_Leaders —
   * the tab that actually shares a roster and sends the mail. Nothing here is
   * ever read back as the answer to "who leads this": the next render reads it
   * off Program_Leaders again. Two records disagreeing about who may read a
   * roster is found out the day somebody is emailed a class they do not teach,
   * so there is only ever one. Leader_Source used to sit beside it saying
   * 'typed' or 'matched'; a yellow wash and a cell note say the interesting
   * half on their own.
   *
   * Form_ID trails at the end with Group_Key, hidden like the session table's
   * plumbing block (PROGRAM_MONTH_HIDDEN_COLUMNS): Form_ID is the program's
   * current form, and Group_Key is the row's own identity — both are for
   * reading in the formula bar when something has gone wrong, not for
   * scanning.
   */
  //
  // THE FRONT (Nov 2026, 99zzg): Loc (A / N / Z), Program — linked to the
  // roster, which is why there is no Roster_Link column any more — then the
  // next date, how many are registered for it, and the room. Location stays,
  // hidden, because the Leader edit (18) and the coverage line read it.
  Master_Program_Dashboard: [
    'Loc', 'Program', 'Next_Date', 'Next_Registered', 'Room', 'Leader', 'Type_Tag',
    'Club', 'No_Registration', 'Personalized_Assistance',
    'Schedule', 'Sessions', 'Seats', 'Notify',
    'Register_Link', 'Edit_Form_Link', 'Status', 'Last_Date',
    'Location', 'Form_ID', 'Group_Key'
  ],
  // Order_Ahead_Flag is computed once, at import time, and never recomputed
  // afterward — a registration's notice period is a fact about when it
  // happened, not something that should drift if Config changes later.
  // Event_Date leads the row, the same as every other date-bearing tab (it
  // is what these tabs are sorted and split by, and it carries the month
  // tint), with Location and Event right behind it so staff never have to
  // scroll to see which program a registrant belongs to. Party_ID (the Form
  // response ID) sits at the very end — it's an internal grouping key, not
  // something staff read first; Party_Size (the headcount on that
  // submission) stays up front near the person since it IS worth reading at
  // a glance.
  // Attended and Lunch_Served are the two DAY-OF columns: they're what staff
  // tick on the day, and they sit immediately after Name so marking a row is
  // one glance and one click, with no horizontal scrolling.
  //
  // MEALS_ORDERED is HOW MANY MEALS THIS PERSON IS DOWN FOR, and it is the
  // planned counterpart of the consumed counts behind it. One row used to mean
  // exactly one meal — buildDashboardRollup() counted PEOPLE and the kitchen
  // ordered one per head — which cannot express the standing orders the desk
  // actually takes: Joan orders four meals every lunch day, all of them hers,
  // and the Ginsburgs collect three between two people. The only way to say
  // that was to invent guests ("Extra Meal 1", "Extra Meal 2"), which puts
  // people who do not exist on the roster, the sign-in sheet and the party
  // count.
  //
  // BLANK MEANS ONE — the rule the workbook has always followed silently, so
  // turning this column on moves no number in any existing workbook. A number
  // typed here is how many meals that registrant is ordering, and it is what
  // Master_Lunch_Dashboard's Registered_Count adds up (see
  // readRegistrantMealsOrdered() and countLunchMeals()).
  //
  // It is a count of MEALS, never of people: Party_Size still says how many
  // human beings arrived together, All_Lunch_Registrants still lists one row per
  // person, and four meals for Joan is one name with a 4 beside it.
  //
  // To order NO meal, set Lunch_Status to "No Lunch" — that is the column that
  // says whether this registrant eats at all, and a 0 here would be a second,
  // quieter way to say the same thing (readRegistrantMealsOrdered() therefore
  // floors a lunch-needing row at one).
  //
  // THE FOUR MEAL COUNTS behind them (plus Meals_In_Fridge) are what let ONE
  // PERSON account for SEVERAL DIFFERENT MEALS on the same day, which is what
  // actually happens at the counter: Joe eats the day-1 hot meal in the dining
  // room and carries out two subs on his way home. The previous shape could
  // not say that — it had one Dine_In_Count, one Subs_Count and a single
  // Meals_In_Fridge CHECKBOX that flipped BOTH counts to takeaway together, so
  // every meal on a row had to be the same kind. Splitting dined-in from
  // taken-out per meal type makes the mixed case expressible, and keeps it
  // attached to the person who took them rather than only to the day's total:
  //
  //   Day1_Dined_In    day-1 meals eaten here
  //   Day1_Taken_Out   day-1 meals carried out
  //   Subs_Dined_In    subs eaten here
  //   Subs_Taken_Out   subs carried out
  //   Meals_In_Fridge  meals of theirs left in the fridge to collect later
  //
  // MEAL_SOURCE — WHICH lunch those counts were portions of. The five counts
  // say how many and in what manner; none of them says what the food WAS.
  // That was never a question the workbook could ask, because the answer was
  // assumed: a meal counted on a row dated D at location L is a portion of
  // whatever Lunch_Schedule lists for D x L. The join is a shared date key and
  // nothing else.
  //
  // Leftovers break that assumption, and they break it in both directions at
  // once. Serve Wednesday's chicken on Thursday and Wednesday reads as twelve
  // meals wasted while Thursday reads as takeaway demand on a day nothing was
  // ordered — one real batch, reported as two wrong numbers.
  //
  // So: Meal_Source holds the Meal_ID of the batch this row's meals came out
  // of, and BLANK MEANS "today's" — which is exactly the rule the workbook has
  // always followed silently. Every row in every existing workbook is blank,
  // so turning this column on moves no number anywhere; it only gives staff a
  // way to say the one thing they previously could not.
  //
  // buildDashboardRollup() sends the counts to the named batch's date and
  // location instead of the row's own, so a carried-over meal lands on the
  // batch that actually produced it (and shows up in that row's Carried_Over).
  //
  // One source per row is the deliberate limit: a row that ate today's meal
  // AND carried out yesterday's can only name one of them. Recording several
  // different batches per person per day needs a row per handover, which is a
  // ledger, not a column — see MEAL_IDENTITY_DESIGN.md.
  //
  // buildDashboardRollup() tallies the four straight into
  // Master_Lunch_Dashboard's Day_1_In-Person / Day_1_Takeaway /
  // Subs_In-Person / Subs_Takeaway columns (and Meals_In_Fridge into In_Fridge)
  // the same way Lunch_Served rolls into Served_Confirmed. Everything the form
  // supplied (Lunch_Type, Party_Size, Form_Source...) follows behind them, and
  // the internal keys trail at the end.
  //
  // Phone and Email come off the form itself (Email is the respondent address
  // Forms collects). Email is what inviteRegistrantsToCalendarEvents() adds as
  // a calendar guest; Phone is what the printed sign-in sheet needs and what
  // staff ring when a program moves.
  // Registrant_Sheet_Link is the same derived link the session table carries
  // (69). Sign_In_Sheet_Link is RETIRED (Nov 2026, the sign-in sheets were
  // cut): written blank and hidden, and kept in place only because rows are
  // appended to this tab in HEADERS order and a column taken out of the
  // middle would misalign every append onto a tab drawn before the change.
  All_Registrants: [
    'Event_Date', 'Location', 'Event', 'Event_Time', 'Name', 'Attended', 'Lunch_Served',
    'Meals_Ordered',
    'Day1_Dined_In', 'Day1_Taken_Out', 'Subs_Dined_In', 'Subs_Taken_Out', 'Meals_In_Fridge',
    'Meal_Source',
    'Phone', 'Email',
    'Person_Type', 'Lunch_Type', 'Lunch_Status', 'Program_Status', 'Earlier_Appointment',
    'Contacted', 'Confirmed', 'Waitlisted', 'Dropped', 'Leader_Notes',
    'Primary_Registrant', 'Party_Size', 'Order_Ahead_Flag', 'Admin_Notes', 'Form_Answers',
    'Registrant_Sheet_Link', 'Sign_In_Sheet_Link',
    'Manual_Override', 'Form_Source', 'Event_ID', 'Party_ID',
    // THE LEDGER'S FOLD KEY, ON THE ROW (99k, §1.4's first resolution path).
    // Written by the one-time backfill (99o) and by any writer that has to
    // mint an id for a row the ledger has never heard of; read by every phase
    // 2 writer, so a desk mark answers "which registration is this" off the
    // row it is already holding instead of folding the whole ledger.
    //
    // ADDED AT THE END, which is what makes it safe on a live tab: a canonical
    // column the sheet does not have yet projects to -1 and reads back blank
    // (buildHeaderProjectionFromRow, 34), and the next render writes the
    // header and the column. Hidden like every other internal key — see
    // REGISTRANT_HIDDEN_COLUMNS (39).
    'Registration_ID'
  ],
  // Registered_Count (what the forms say) and Served_Confirmed (what was
  // actually ticked off on the Registrants tab) sit side by side on purpose —
  // planned versus real is the comparison this tab exists to support.
  //
  // Registered_Count counts MEALS and Served_Confirmed counts PEOPLE, and the
  // difference is deliberate rather than an oversight. What the kitchen orders
  // is meals, and one person can be down for four of them (Meals_Ordered on
  // All_Registrants) — so a day where Joan orders four and nobody else eats
  // reads 4 registered. What a tick on Lunch_Served records is that a PERSON
  // was handed their food; how much of it they took is the four consumption
  // counts beside it, which is the honest place for that number. All_Lunch_Registrants
  // shows both per person, which is where the two are reconciled by eye.
  //
  // The consumption columns are no longer hand-typed here (see
  // LUNCH_DASHBOARD_MANUAL_COLUMNS): they're tallied by buildDashboardRollup()
  // from the five per-person meal counts on All_Registrants, the
  // same way Served_Confirmed is tallied from Lunch_Served.
  // updateMasterLunchDashboard() only overwrites a cell when the tally is
  // greater than zero, so a value typed here before that wiring existed is
  // left alone until the Registrants tab actually reports something for that
  // date+location.
  //
  // The two BUFFER columns now trail at the very end, behind even the
  // consumption/reconciliation block. They are READ-ONLY: every render re-reads
  // them from Config's "Meal Buffer Amounts" section for that row's location
  // and Hot/Cold type (see updateMasterLunchDashboard()), so the number here
  // and the number in Config can no longer disagree — which is what "they all
  // read 0" was a symptom of, since the old code only ever wrote them at
  // row-creation time and wrote 0 whenever the date had no registrations yet.
  // Change a buffer in Config, not here. Total_to_Order's formula still
  // references them by cell (writeMasterLunchDashboardSheet() builds the A1
  // refs from this array), so their position is free to move.
  //
  // In_Fridge sits with the other consumption tallies: it is what the
  // Registrants tab's Meals_In_Fridge counts add up to for that date+location.
  //
  // Carried_Over is how many of the meals on THIS row were eaten on a
  // different day from the one the row is dated — portions of this batch that
  // went out later, attributed here because this is the row with the
  // Actual_Ordered to reconcile them against (see Meal_Source on
  // All_Registrants). It is always a subset of the consumption
  // columns beside it, never an addition to them: it explains part of those
  // numbers rather than adding to the total. A row reading 40 ordered, 14
  // takeaway, 8 carried over means eight of that fourteen left the building
  // on a later day.
  // Sign_In_Sheet_Link used to trail here; it went with the sign-in sheets
  // (Nov 2026). Dropping a trailing column is safe for the reason the
  // buffers' position is free — the formulas build their A1 refs from this array.
  Master_Lunch_Dashboard: [
    'Event_Date', 'Location', 'Lunch_Type', 'Meal_Shorthand',
    'Registered_Count', 'Served_Confirmed', 'Total_to_Order', 'Actual_Ordered',
    'Day_1_In-Person', 'Day_1_Takeaway', 'Subs_In-Person', 'Subs_Takeaway', 'In_Fridge',
    'Carried_Over',
    'Total_Consumed', 'Thrown_Away', 'Discrepancy', 'Manual_Override',
    'Standard_Buffer', 'Tester_Buffer'
  ],
  /**
   * All_Lunch_Registrants - WHO is eating, one row per PERSON per date+location.
   *
   * Master_Lunch_Dashboard answers "how many lunches do we order"; it is a
   * count and nothing but a count. This tab answers the other half of the same
   * question - "which people are those" - which is what the desk needs to hand
   * the meals out against, and what gets typed into CoPilot afterwards.
   * All_Registrants has the names but it is every registration for every
   * program, so finding the day's eaters in it means reading past the eleven
   * people who signed up for Chair Yoga and never asked for food.
   *
   * DERIVED AND REBUILT ON EVERY SYNC, never hand-edited: every row here comes
   * from buildDashboardRollup(), the same pass that produces the number on the
   * dashboard, so the names and the count can never disagree. To add somebody
   * at the desk, use Quick Mark - which writes a real registrant row, which
   * shows up here on the next render.
   *
   * Requests_Merged is the column that makes the count auditable: 2 means this
   * person asked for lunch on three different program forms for this one day
   * and is being ordered ONE meal. That de-duplication used to be done by hand
   * every morning; the column is what shows it happened.
   *
   * Meals is the other half of that audit, and the reason the dashboard's
   * Registered_Count can be larger than the number of rows here: it is how
   * many meals this ONE PERSON is down for (Meals_Ordered on All_Registrants).
   * Joan is one row reading 4, not four rows — which is what the desk needs to
   * see when it hands the meals over, and what stops "Extra Meal 1" and "Extra
   * Meal 2" being typed into the guest boxes as though they were people.
   */
  All_Lunch_Registrants: [
    'Event_Date', 'Location', 'Name', 'Lunch_Type', 'Meals', 'Lunch_Served',
    'Registered', 'Requests_Merged', 'Programs', 'Phone', 'Source'
  ],
  // Now one row per Event_Date PER LOCATION. Type includes "Not Serving"
  // (see CATERED_LUNCH_TYPES vs LUNCH_TYPE_OPTIONS below).
  // Meal_ID names the BATCH — the food itself, as distinct from the day it is
  // handed over. Everything else on this tab describes a date; this is the one
  // column that describes a thing that can outlive its date, which is what
  // makes "we served yesterday's chicken today" recordable at all (see
  // Meal_Source on All_Registrants).
  //
  // DERIVED, never typed: deriveMealId() computes it from the row's own date,
  // location and type, and renderLunchScheduleSheet() re-stamps every row on
  // every render. That is deliberate — this tab is cleared and rebuilt
  // constantly, and an ID that had to be preserved across those rebuilds would
  // be one more thing to lose. It also means an existing workbook needs no
  // migration: the first render fills the whole column in.
  //
  // Last on the row because nobody reads it — it is a join key that happens to
  // be visible, and the menu is what staff come to this tab for.
  Lunch_Schedule: ['Event_Date', 'Location', 'Type', 'Meal_Description', 'Meal_Shorthand', 'Meal_ID'],
  // A superset of All_Registrants' own array (same columns, same
  // order) plus 4 triage-only columns — moveRegistrantsToTriage() copies by
  // HEADER NAME, so keeping this a true prefix-plus-extra of the Registrants
  // array is what keeps every registrant column (Location/Event included)
  // landing in triage rows automatically, with no per-column wiring.
  Deleted_Event_Triage: [
    'Event_Date', 'Location', 'Event', 'Event_Time', 'Name', 'Attended', 'Lunch_Served',
    'Meals_Ordered',
    'Day1_Dined_In', 'Day1_Taken_Out', 'Subs_Dined_In', 'Subs_Taken_Out', 'Meals_In_Fridge',
    'Meal_Source',
    'Phone', 'Email',
    'Person_Type', 'Lunch_Type', 'Lunch_Status', 'Program_Status', 'Earlier_Appointment',
    'Contacted', 'Confirmed', 'Waitlisted', 'Dropped', 'Leader_Notes',
    'Primary_Registrant', 'Party_Size', 'Order_Ahead_Flag', 'Admin_Notes', 'Form_Answers',
    'Manual_Override', 'Form_Source', 'Event_ID', 'Party_ID',
    'Deleted_Event_Title', 'Deleted_Event_Location', 'Flagged_Date', 'Triage_Notes'
  ],
  /**
   * Member_Roll — one row per unique PERSON ever seen on a form, with columns
   * the system maintains and columns only staff write. The point is that a
   * name typed into a registration form once becomes a known member with
   * standing notes attached, instead of a string that has to be re-learned
   * every time.
   *
   * Times_Seen/First_Seen/Last_Seen/Locations are RECOMPUTED from the
   * registrant history on every refresh; Usual_Guests, Dietary_Notes,
   * Contact and Staff_Notes are never touched once written — see
   * MEMBER_ROLL_STAFF_COLUMNS.
   *
   * There used to be a Usual_Lunch column here — the meal this person had
   * ordered most often. It was removed: a member's dietary needs are what
   * staff actually act on, and those live in Dietary_Notes, while the meal
   * for a given session is on the row that session made. A "usually gets the
   * hot lunch" cell was read as a standing instruction it never was. The
   * column simply disappears on the next refresh: writeMemoryTab() rewrites
   * the tab whole, and readSimpleTable() projects by header NAME, so a roll
   * still carrying the old column loses it without losing a staff note.
   */
  //
  // Phone/Email are RECOMPUTED (the most recent non-blank one this person gave
  // on a form), which is why they sit on the left with the other derived
  // columns. Contact stays a staff column: it is where a note like "reach her
  // daughter Ann first" belongs, and that is not something a form can supply.
  //
  // Display_Name / Nickname / Household_ID / Household / Household_Override —
  // see 77_households_and_names.gs, which owns all four.
  //
  // Name stays the JOIN KEY and is the string every other tab carries: it is
  // what normalizeNameKey() is taken of, what a form response arrives under,
  // and what All_Registrants, Club_Members and Regular_Needs match on. So a
  // spelling correction is not a matter of retyping it — Display_Name is
  // where staff write the right one, and applyMemberNameCorrection() is what
  // carries it out to every tab and remembers it for the responses still to
  // come. Nickname is what parseMemberName() lifted out of a parenthetical or
  // a quoted middle ("Bob (Robert)", 'Robert "Bob" Smith'), so the door and
  // Quick Mark can find a person under the name they are actually called.
  //
  // Household_ID and Household are RECOMPUTED from shared contact details
  // every refresh; Household_Override is the staff's answer when that guess
  // is wrong — see householdOverrideIntent().
  //
  // FIRST_NAME / LAST_NAME are the same person's name as a PERSON rather than
  // as a string: a roll that sorts by surname, addresses by first name, and
  // hands to a mail merge. They are SPLIT from Display_Name or Name
  // (splitPersonName, section 79) wherever they are blank, and are the staff's
  // once written — but they are never composed BACK onto Name, because
  // renaming somebody is Display_Name's job and doing it here as well would
  // rename them on this tab alone. See backfillMemberNameParts().
  //
  // STATUS / RETIRED_DATE retire somebody without losing them: the row keeps
  // every note it has ever carried and simply stops being offered — sorted
  // below the retired divider on this tab, absent from the door's search box
  // and Quick Mark's directory. A member roll is a history, so nothing on it
  // is ever deleted to mean "they stopped coming".
  //
  // MERGED_FROM is the dedupe's receipt: every other spelling this row has
  // absorbed, kept so that a merge can be read back and argued with rather
  // than being a silent disappearance.
  Member_Roll: [
    'Name', 'Display_Name', 'First_Name', 'Last_Name', 'Nickname', 'Phone', 'Email',
    'Times_Seen', 'First_Seen', 'Last_Seen', 'Locations',
    'Household_ID', 'Household', 'Usual_Guests', 'Dietary_Notes', 'Contact',
    'Household_Override', 'Staff_Notes', 'Status', 'Retired_Date', 'Merged_From'
  ],
  /**
   * Club_Members — the standing roster of every club (see CLUB_TAG). One row
   * per person per club.
   *
   * Active is the whole point of the tab, and the only column staff normally
   * touch: tick it and applyClubRosterCatchup() books that person into every
   * session of the club from now on; untick it and they stop being booked,
   * with their already-created UPCOMING rows offered up for cancellation on
   * the spot (see handleClubMembersEdit()). "Sign up once, forever" needs an
   * undo, and this is it.
   *
   * Club_Key is the machine key (computeClubKey()) — hidden, and the thing
   * that keeps a Regular club's roster attached across a new form every month.
   */
  /**
   * CoPilot_Consumers — one row per person in the last CoPilot Consumer Listing
   * export loaded (99zzw). The first five columns are the answer to "who is
   * this on our roll"; the rest are CoPilot's own fields, kept as CoPilot wrote
   * them (Household_Income especially: its spellings are a decade of staff
   * habits and are sorted into groups later, not guessed at on the way in).
   */
  CoPilot_Consumers: [
    'Last_Name', 'First_Name', 'Aka_Name', 'Roll_Name', 'Roll_Match',
    'Card_ID', 'Client_ID', 'Is_Active', 'Member', 'Deceased', 'Deceased_Date',
    'Last_Service', 'Date_Registered', 'Birthdate', 'Gender_Identity', 'Race', 'Ethnicity',
    'Marital_Status', 'Lives_Alone', 'Veteran', 'Household_Size', 'Household_Income',
    'In_Poverty', 'Address', 'City', 'State', 'Zip_Code', 'Phone', 'Email', 'Loaded_On'
  ],
  /**
   * Member_Merges — the member merge's receipt (99zzt). One row per merge staff
   * confirmed, and one per pair they said are NOT the same person, so the
   * review list stops offering it. Undo_Data is what an undo needs to put
   * things back (JSON); Undone_On is stamped when somebody does.
   */
  Member_Merges: [
    'Merge_ID', 'When', 'By', 'Action', 'Kept', 'Absorbed', 'Reason', 'Moved', 'Undo_Data', 'Undone_On'
  ],
  Club_Members: [
    'Club', 'Location', 'Name', 'Person_Type', 'Primary_Registrant',
    'Phone', 'Email', 'Lunch', 'Joined_On', 'Active', 'Source', 'Staff_Notes', 'Club_Key',
    // Which weekdays this member is booked on ("Mon, Wed"); blank = every day
    // the club meets. Appended last so a tab already holding rows reads it
    // blank. See parseClubMemberDays() (99zzw).
    'Days'
  ],
  /**
   * Regular_Needs — one row per standing fact about a person, plus when it
   * applies. See section 6e for what the columns mean and why the recurrence
   * is spread across four of them rather than crammed into one.
   *
   * Name leads, because that is what somebody scans this tab for. Everything
   * from Frequency rightwards is the WHEN, and every one of those columns is
   * allowed to be blank — a bare "Jane Smith / No milk" is a complete row.
   */
  Regular_Needs: [
    'Name', 'Need', 'Kind', 'Quantity', 'Location', 'Program',
    'Frequency', 'Weekdays', 'Interval', 'Dates', 'Starts', 'Ends',
    'Active', 'Auto_Note', 'Last_Applied', 'Added_By', 'Added_On', 'Staff_Notes', 'Need_ID'
  ],
  /**
   * Program_Settings — ONE ROW PER PROGRAM (Clean_Title x Location), and
   * everything standing that is true of it.
   *
   * The usual memory-tab split: the left columns are recomputed every refresh
   * so a row can be found and read in context, and everything from
   * Typical_Attendance rightwards is the staff's own (see
   * PROGRAM_SETTINGS_STAFF_COLUMNS). The right half is now two half-tabs'
   * worth of answers, in the order somebody actually asks them — how the
   * program RUNS first, then what it SENDS.
   *
   * WHY THE TWO TABS BECAME ONE. Program_Options and Registrant_Notifications
   * had the same grain, the same key, the same recomputed left half, and were
   * written from the same session rows in the same pass of refreshMemoryTabs().
   * Everything that made them two tabs was the order they were built in. What
   * it cost was real: a program had to be found twice, a rename had to move
   * two rows (22 and 9h each carried their own copy of that code), and a
   * program present on one tab and missing from the other was a state nothing
   * reported.
   *
   * COLUMN ORDER (October 2026) follows the questions in the order they are
   * asked: which program, how it runs, what it sends, then the notes. Every
   * reader here projects by header NAME (readSimpleTable), so a workbook whose
   * tab is still in the old order reads correctly until the next refresh
   * redraws it.
   *
   * NEW-EVENT DEFAULTS. Under each kind's heading is a '--- ⚙️ New-event
   * defaults' row carrying the same notification boxes as a program row. It
   * is not a program (every reader skips it like a heading); it is what a
   * program of that kind is BORN with when it first reaches this tab.
   * Seeded once — changing a default never touches a program that exists.
   * See programSettingsDefaultsRow() in 40.
   *
   * HOW THE PROGRAM RUNS:
   *   Typical_Attendance  what usually turns up.
   *   Usual_Capacity      the cap to suggest, seeded from a consistent calendar.
   *   Room_Or_Setup       the room, the chairs, the projector.
   *
   * WHAT IT SENDS THE PEOPLE ON IT — the channels are NOT exclusive, which is
   * the whole reason these are tick boxes and not one dropdown:
   *
   *   Add_Guest_To_Calendar
   *                      ADD EACH REGISTRANT AS A GUEST on the real calendar
   *                      event, so Google's own reminders and any change to
   *                      the event reach them without this workbook doing
   *                      anything further. It does NOT decide whether the
   *                      event is on the calendar — the event is the
   *                      calendar's, and this system never puts it there or
   *                      takes it away. Unticked means the session still runs,
   *                      still shows on the calendar, and the people signed up
   *                      for it simply are not on its guest list. The column
   *                      was called Add_To_Calendar, which read as though
   *                      unticking it would hide the program; it is carried
   *                      across by LEGACY_HEADER_ALIASES.
   *   Week_Before        an email 7 days before the session.
   *   Day_Before         an email 1 day before.
   *   Morning_Of         an email on the day itself.
   *   Other_Reminders    any other day counts, comma-separated ("14, 3"). Adds
   *                      to the three boxes; it does not replace them.
   *   Confirm_On_Booking a confirmation the moment somebody registers. This is
   *                      where an appointment's own time is stated — a
   *                      calendar event has ONE description shared by every
   *                      guest, so "your appointment is at 2:15" can only be
   *                      said in an email.
   *
   * A NEW ROW IS BORN WITH EVERY BOX CLEAR (defaultNotificationPolicy,
   * September 2026 — it used to be born ticked the way its kind was notified). Unticked has to mean OFF for a
   * tick box to be honest, so "nobody has decided yet" cannot also be blank —
   * the refresh decides on the program's behalf when it first writes the row,
   * and from then on the boxes say exactly what happens.
   *
   * ONE Staff_Notes, at the end, where it has always been. The two tabs each
   * had one; the merge joins them rather than picking a winner.
   *
   * Instructor_Email USED TO LIVE HERE (on Program_Options) and no longer
   * does. It answered "who leads this program" and nothing else, which is the
   * wrong half of the question the moment you want to write to a person rather
   * than to a program: one address column on a program row cannot say that
   * Jane leads three of these, cannot carry whether Jane wants to be emailed,
   * and gives a leader who moves sites three cells to find. Program_Leaders
   * holds it now, one row per leader-and-program, and
   * migrateProgramLeaderAddresses() carries the old column's values across
   * before this layout drops it.
   *
   * Notify_Mode and Reminder_Days USED TO LIVE HERE TOO, and went the same
   * way for the same reason: one dropdown and one day list could not say that
   * a program invites its people AND writes a week out AND writes again the
   * morning of. The six columns above are the answer now, and
   * readLegacyNotifyModeRows() carries the two old cells across before this
   * layout drops them.
   */
  Program_Settings: [
    // WHICH PROGRAM, and what the calendar says about it (recomputed) — except
    // Also_Known_As, which is staff-owned: other calendar titles that mean this
    // program at this building, comma-separated, so its sessions share one
    // roster, one set of leaders and one waiting list (99zzc).
    'Event', 'Location', 'Also_Known_As', 'Type_Tag', 'Next_Date', 'Last_Date', 'Sessions_Tracked',
    // HOW IT RUNS. (Roster_Delivery sat here until the web roster page, 99zn,
    // was retired in Nov 2026; every row was blank. The next redraw drops the
    // column, and every reader projects by name.)
    'Usual_Capacity', 'Typical_Attendance', 'Room_Or_Setup',
    // WHAT IT SENDS. The one place a person decides who is told, in the order
    // it happens: the guest list, the moment of booking, then the reminders.
    'Add_Guest_To_Calendar', 'Confirm_On_Booking',
    'Week_Before', 'Day_Before', 'Morning_Of', 'Other_Reminders',
    'Staff_Notes',
    // A class email group for this program (99zzh) — staff-owned. Appended
    // last, so a tab already holding data reads it blank until the next
    // redraw writes it out.
    'Email_Group'
  ],
  /**
   * Program_Leaders — WHO LEADS WHAT, and how they hear about it.
   *
   * One row per leader-and-program-at-a-location, which is the normalized
   * shape and the only one that answers the question in both directions: a
   * leader's programs are their rows, and a program's leaders are the rows
   * naming it. A leader with three classes has three rows, sorted together
   * because the tab sorts by name.
   *
   * NO WILDCARDS, deliberately. A blank Program meaning "everything at this
   * site" would be a convenient row to type and a quiet way to hand somebody
   * every roster in a building. The privacy boundary for a shared sheet is
   * one program at one location (see section 9b) and this tab is held to
   * exactly the same grain, so the two can never disagree about who may read
   * what.
   *
   * Notify_Roster_Changes is still the on/off switch — blank or unticked
   * means this leader hears nothing from section 9d, whatever Notify_Timing
   * says. Notify_Timing is the NEW question, asked only once that switch is
   * on: "At each registration" (the default, and everything this tab did
   * before the column existed) rides the diff pass in 66, mid-hour, whenever
   * something on the roster actually moves. "N days before each date" instead
   * gets one countdown digest per session, listing who is on it as of that
   * morning — see 66's DAY-BEFORE ROSTER DIGESTS section. A leader with
   * several classes can pick differently per row.
   *
   * Title_Match is how a program finds its leader instead of the other way
   * round: comma-separated phrases ("yoga, chair yoga") meaning "a program
   * whose title contains this is mine". A new calendar event nobody has typed
   * a row for is PROPOSED to the matching leader — a real, concrete
   * title|location row written onto this tab with the notification tick clear
   * and a note saying which phrase found it. It is a suggestion, never an
   * authority: a phrase shares nothing and sends nothing, because
   * buildProgramLeaderIndex() still reads concrete rows only, and a phrase
   * never overrides a row somebody typed. See 65's TITLE MATCHING section.
   *
   * Staff own everything except Sheet_Link and Last_Notified, which are the
   * tab reporting back: whether that program's shared sheet exists yet, and
   * when this leader was last actually told something (either channel).
   */
  Program_Leaders: [
    'Leader_Name', 'Email', 'Program', 'Location', 'Title_Match',
    'Notify_Roster_Changes', 'Notify_Timing', 'Sheet_Link', 'Last_Notified', 'Staff_Notes'
  ],
  /**
   * Program_Questions — THE TAB THAT MAKES A FORM ASK SOMETHING EXTRA.
   *
   * Every registration form is built from one template, which is what keeps
   * the parser honest: it knows every question by title. The cost of that was
   * that a program needing to ask something of its own — a zip code, whether
   * you are a member, which document you need drawn up — had nowhere to put
   * it. Typing the question straight onto the live form worked until the next
   * template migration rebuilt that form from scratch and silently deleted it,
   * along with a month of answers.
   *
   * So extra questions live HERE, as rows, and are re-applied to the form on
   * every sync and after every rebuild. They are additive by construction:
   *
   *   - a question may never take a title the template already uses
   *     (RESERVED_QUESTION_TITLES) — that is the one way an added question
   *     could change what an existing answer means, so it is refused with a
   *     note rather than applied;
   *   - the answers are recorded in ONE column, Form_Answers, as
   *     "Question: answer" pairs. Adding a question therefore never changes
   *     the shape of All_Registrants, so nothing downstream — counts, lunch
   *     rollups, instructor sheets — has to learn about it;
   *   - a question is added to BOTH branch pages of the form, so it is asked
   *     whichever way somebody signs up, and read back by title exactly like
   *     every template question (getResponseValueByTitle() already handles a
   *     title appearing on several pages);
   *   - deleting the row, or unticking Active, takes the question off the form
   *     on the next sync. Answers already collected stay on the rows they were
   *     collected onto.
   *
   *   Program     the program's name as the calendar spells it. Blank or "*"
   *               means every form in the workbook.
   *   Location    blank means every location; otherwise only forms covering it.
   *   Match_Keywords
   *               the OTHER way to aim a row, and the one that survives a
   *               program being renamed: a word (or several, one per line or
   *               separated by "|" or ",") matched as text against the
   *               program titles the form covers, its locations, and its
   *               calendar type tags. "wills" reaches "Low-Cost Wills" and
   *               "Wills & Estates Clinic" without either being typed out;
   *               "zoom" reaches every online session. Any one keyword
   *               matching is enough. Blank means "do not narrow by keyword",
   *               so a row that names neither a program nor a keyword still
   *               reaches every form as it always did.
   *   Question    the question text, and its identity. Renaming it is adding a
   *               new question and retiring the old one.
   *   Type        Short answer / Paragraph / Dropdown / Checkboxes /
   *               Multiple choice / Date / Time / Scale, or one of the four
   *               that ask nothing — Notice, Image, Header image, Form
   *               description.
   *   Choices     one per line (or separated by "|"), for the three choice
   *               types; the picture's Drive link for an Image; the range and
   *               end labels for a Scale ("1-5 | Not at all | Very much").
   *               Ignored by the text types.
   *   Sort        the order they appear in. Ties fall back to the row order.
   */
  Program_Questions: [
    'Program', 'Location', 'Match_Keywords', 'Question', 'Type', 'Choices', 'Help_Text',
    'Required', 'Sort', 'Active',
    // LAST, so a tab already holding rows reads back aligned (a column the
    // sheet does not have yet projects to blank — Below, the old behavior).
    // Where a "Form description" row goes relative to the calendar event's own
    // text at the top of the form: Above / Below (default) / Replace (99t).
    'Description_Placement'
  ],
  /**
   * Assistance_Requests — people who want a personalized-assistance
   * appointment that no calendar date can currently offer them.
   *
   * A Medicare counselor comes in when there is demand; the demand exists
   * months before the date does. Before this tab the only way to record that
   * was to invent a calendar event to register them against, which puts a
   * fictional appointment in front of a real person. A request is not a
   * booking, so it is kept somewhere that is not the booking table, and
   * Status is what staff move it through by hand.
   */
  Assistance_Requests: [
    'Received', 'Program', 'Location', 'Name', 'Phone', 'Email', 'Answers',
    'Status', 'Scheduled_For', 'Staff_Notes', 'Request_ID'
  ],
  /**
   * Metrics — ONE ROW PER MONTH, AND WHY IT IS STORED RATHER THAN COMPUTED.
   *
   * Every other number in this workbook is derived on demand from the rows
   * that are still on the tabs. That is right for "how full is next week" and
   * wrong for a year-over-year comparison, because the rows a year-old month
   * was counted from are exactly the rows that get archived (see
   * collapseOldPastMonths) or deleted. A comparison whose baseline quietly
   * empties out is worse than no comparison: it reports a collapse that only
   * happened to the storage.
   *
   * So a month is COUNTED once and then WRITTEN DOWN, and the year-over-year
   * block on this tab reads these rows rather than the registrant tab. A month
   * still present in the data can be recounted at any time (the menu item does
   * exactly that, and the monthly trigger recounts the month just ended); a
   * month whose rows are gone keeps the numbers it was captured with.
   *
   * Month is the key — 'YYYY-MM', sortable as text — and Month_Label is the
   * same month spelled for a human. Captured_On says when the row was last
   * counted, which is what tells a reader whether a thin-looking month is a
   * quiet month or one captured mid-way through.
   *
   * Notes is the one staff-owned column: it is carried across every recount,
   * so "closed for renovations" typed against March 2026 survives the row
   * being recounted.
   *
   * The two rate columns hold FRACTIONS (0.63) formatted as percentages, the
   * same as every other percentage cell in this workbook. Anything reading
   * them back for a comparison wants percentage POINTS — see
   * metricsRateToPoints().
   */
  Metrics: [
    'Month', 'Month_Label',
    'Sessions', 'Programs', 'Locations', 'Club_Sessions', 'Assistance_Sessions',
    'Drop_In_Sessions', 'Lunch_Sessions',
    'Registrations', 'Avg_Per_Session', 'Participants', 'New_People', 'Guests',
    'Waitlisted', 'Cancellations',
    'Attended', 'Attendance_Rate', 'Seats_Filled_Rate', 'Empty_Seats',
    'Meals_Ordered', 'Meals_Served', 'Meals_Consumed', 'Lunch_Only_Signups',
    'Captured_On', 'Notes',
    // The volunteer side of the same month, counted off Volunteer_Hours
    // (99e). Stored like everything else here, so a year whose visit rows have
    // been tidied away still reports the hours that were worked.
    'Volunteers', 'Volunteer_Visits', 'Volunteer_Hours',
    // What the KITCHEN was actually asked for, summed off Actual_Ordered on
    // Master_Lunch_Dashboard — the number an invoice is checked against.
    // Meals_Ordered above is what registrants asked for, which is a different
    // question. Kitchen_Order_Days is how many date x building rows carry a
    // typed number, so a month with gaps reads as incomplete rather than low;
    // Kitchen_Ordered_By_Location splits the total per building, because the
    // caterer invoices each one. Appended last: a column the stored tab does
    // not have yet reads back blank (34) and the next capture writes it out.
    'Kitchen_Ordered', 'Kitchen_Order_Days', 'Kitchen_Ordered_By_Location',
    // The private sessions of the same month (99zi): sessions and people once
    // each, hours per session. Appended last for the reason the kitchen
    // columns were.
    'Private_Sessions', 'Private_Session_People', 'Private_Session_Hours',
    // Loyalty, the roll, demand and program mix — appended last for the same
    // reason. Returning_Rate is a FRACTION like the two rate columns above;
    // Lapsing_People and the three Roll_ columns are counts of people (see 83
    // for what each one means and what it cannot know).
    'Returning_Rate', 'Visits_Per_Person', 'Lapsing_People',
    'Roll_Size', 'Roll_Added', 'Roll_Retired',
    'Sessions_Full', 'Sessions_Under_Half', 'No_Shows', 'Waitlist_Share',
    'Club_Registrations', 'Assistance_Registrations',
    // The same month counted once per BUILDING, as one JSON object keyed by
    // building name ({"Ashbridge":{"Sessions":12,...},...}). One column rather
    // than one per building per number because the buildings are whatever
    // Location says, not a list this file may assume, and a third building
    // must not need a schema change. Hidden on the tab; the summary tables and
    // the by-site block under the history read it. A month stored before this
    // column existed has none until it is recounted.
    'By_Site'
  ],
  /**
   * Volunteer_Hours — ONE ROW PER VISIT, which is the grain the year-end
   * report needs: the same person leading the same class every Tuesday is
   * thirty-six rows and thirty-six sets of hours, not one row somebody keeps
   * adding to.
   *
   * Arrived/Departed are times of day and Hours is worked out from them
   * (volunteerVisitHours); a volunteer who worked from home and reports "two
   * hours on the telephone" types Hours and leaves the times blank, which is
   * the whole reason Hours is a column rather than a formula.
   *
   * Program and Location are both allowed to be blank: a Mah Jongg leader
   * ringing round from home on a Thursday is affiliated with a program and at
   * no building, and somebody covering the front desk is at a building and on
   * no program.
   */
  Volunteer_Hours: [
    'Date', 'Name', 'Role', 'Program', 'Location',
    'Arrived', 'Departed', 'Hours',
    'Logged_By', 'Logged_On', 'Staff_Notes', 'Entry_ID'
  ],
  /**
   * Private_Sessions — ONE ROW PER PERSON HELPED PER SESSION, for the
   * appointments that are never on a calendar (99zi). Rows of one session
   * share a Session_ID, so sessions and people are each counted once.
   */
  Private_Sessions: [
    'Date', 'Program', 'Helper', 'Attendee', 'Location',
    'Start', 'End', 'Hours',
    'Logged_By', 'Logged_On', 'Staff_Notes', 'Session_ID', 'Entry_ID'
  ],
  /**
   * Registration_Ledger — ONE ROW PER EVENT, appended and never touched again.
   *
   * Not a projection of anything and not rendered by a sectioned writer: this
   * tab is never sorted, never cleared and never rewritten, because the one
   * property it has that All_Registrants does not is that nothing in this
   * project is capable of shortening it.
   *
   * ENTRY_AT IS NOT OCCURRED_AT. Entry_At is when the append happened, which
   * is always knowable; Occurred_At is when the thing being recorded actually
   * happened, which often is not — a leader's tick is read back hours later
   * and a form response was submitted before any sync saw it. Blank means "the
   * same as Entry_At" rather than "unknown", so a reader never has to decide
   * which of the two a blank meant.
   *
   * REGISTRATION_ID IS THE FOLD KEY, and it is not Party_ID: a party is a
   * household submitting together (four rows, one id) and it is blank on
   * everything this system writes outside the form import. Party_ID stays
   * beside it because the import still needs it to tell "the same response
   * came round again" from "they registered again".
   *
   * PAYLOAD carries the fields this entry SETS and no others — never a whole
   * row. A whole row per entry would make every entry a fresh assertion of
   * every field, and a stale field would then silently undo a change made
   * between the read and the append, which is the class of fault this tab
   * exists to remove.
   */
  Registration_Ledger: [
    'Entry_ID', 'Entry_At', 'Occurred_At', 'Kind', 'Registration_ID',
    'Event_ID', 'Name', 'Person_Type', 'Party_ID',
    'Source', 'Actor', 'Payload', 'Note'
  ],
  // One row per log() line (99zzb). Run_ID is the first 8 characters of the
  // execution's id, so the lines of one run sort together; Run is the workbook
  // lock's label when the line was logged under it, blank otherwise.
  Run_Log: ['Logged_At', 'Run_ID', 'Run', 'Level', 'Message'],
  // One row per person per PROGRAM (title × building) waiting for any date of
  // it. Status 'Waiting' (or blank) is on the list; 'Placed' and 'Removed' are
  // kept as the record rather than deleted. See 99z_program_waitlist.gs.
  Program_Waitlist: [
    'Program', 'Location', 'Name', 'Phone', 'Email', 'Party_Size',
    'Status', 'Added_On', 'Added_By', 'Notes'
  ],
  // One row per ALWAYS-OPEN event per building. Days_Open blank = every day the
  // building is open; otherwise "Mon-Fri", "Tue, Thu". Active blank = on.
  // See 99zv_standing_events.gs.
  Standing_Events: [
    'Event', 'Location', 'Days_Open', 'Time_Note', 'Active', 'Notes'
  ],
  // One row per BUNDLE (99zzw). Location blank = every building, each with its
  // own form. Title_Contains: comma-separated words; a program whose title
  // contains any of them (whole words, any case) joins. Active blank = on.
  // Club_Name: blank = no club; "Art Club" = the bundle form offers to join it,
  // and members are booked onto every bundled date on the Days they chose.
  Form_Bundles: [
    'Bundle', 'Location', 'Title_Contains', 'Club_Name', 'Active', 'Notes'
  ],
  /** Weekly_Email_Opt_Outs — one row per ADDRESS, never per person (99zzf). */
  Weekly_Email_Opt_Outs: [
    'Email', 'Opted_Out_On', 'Source', 'Notes'
  ],
  /** Email_Groups — one row per Google Group (99zzh). Scope_Key is what the code matches on. */
  Email_Groups: [
    'Group_Email', 'Name', 'Kind', 'Scope_Key', 'Active', 'Created_On', 'Notes',
    // The group's page on groups.google.com, written once the group exists
    // (99zzh). Appended last, so a tab that already has rows reads it blank.
    'Group_Link'
  ],
  /**
   * Group_Requests — one row per person per group (99zzh). In_Group is written
   * by the apply job only; Request_ID is how it finds the row again.
   */
  Group_Requests: [
    'Name', 'Email', 'Group', 'Source', 'Status', 'Approved_By',
    'Approve', 'Requested_On', 'Applied_On', 'In_Group', 'Notes', 'Request_ID'
  ],
  /**
   * Shared_Waitlist — one row per person per shared waitlist (99zzq), in the
   * order they joined. Status is On list or Removed (staff only); Emailed_On is
   * written when the leader's digest that first named them went out.
   */
  Shared_Waitlist: [
    'Waitlist', 'Name', 'Email', 'Phone', 'Program', 'First_Date', 'Joined_On',
    'Status', 'Emailed_On', 'Notes', 'Entry_ID'
  ]
}));

/**
 * Volunteer_Hours is staff-owned: every column is editable, including the rows
 * the sign-in tablet and the daily leader-hours step add (99zzp), which are
 * ordinary rows once written. Entry_ID is the exception and it is hidden.
 */
const VOLUNTEER_HOURS_STAFF_COLUMNS = [
  'Date', 'Name', 'Role', 'Program', 'Location',
  'Arrived', 'Departed', 'Hours', 'Staff_Notes'
];

/** Private_Sessions is entirely staff-authored; the two ids are hidden. */
const PRIVATE_SESSIONS_STAFF_COLUMNS = [
  'Date', 'Program', 'Helper', 'Attendee', 'Location', 'Start', 'End', 'Hours', 'Staff_Notes'
];

/** Assistance_Requests columns the importer must never overwrite — the staff's own follow-up. */
const ASSISTANCE_REQUEST_STAFF_COLUMNS = ['Status', 'Scheduled_For', 'Staff_Notes'];

/** Program_Questions columns staff type into — which is all of them. */
const PROGRAM_QUESTIONS_STAFF_COLUMNS = [
  'Program', 'Location', 'Match_Keywords', 'Question', 'Type', 'Choices', 'Help_Text',
  'Required', 'Sort', 'Active', 'Description_Placement'
];

/** The one column on Metrics a person types into. Carried across every recount. */
const METRICS_STAFF_COLUMNS = ['Notes'];

/** What a request's Status can say. New until somebody looks at it. */
const ASSISTANCE_REQUEST_STATUSES = ['New', 'Contacted', 'Scheduled', 'Closed'];

/**
 * Member_Roll columns the refresh must never overwrite — the staff's own
 * knowledge.
 *
 * First_Name/Last_Name are on this list because a person's name is the one
 * thing on the roll that a form cannot be trusted about: "BOB SMITH JR" typed
 * into a phone at 8am is not a reason to undo the office's reading of who that
 * is. The split is derived ONCE, from whatever spelling the row already had,
 * and after that it is the staff's (see backfillMemberNameParts).
 *
 * Status/Retired_Date are here for the same reason in the other direction:
 * nothing this workbook syncs knows that somebody has stopped coming, and a
 * refresh that could clear a retirement would un-retire the whole roll on its
 * next run.
 */
const MEMBER_ROLL_STAFF_COLUMNS = ['Display_Name', 'First_Name', 'Last_Name', 'Usual_Guests',
  'Dietary_Notes', 'Contact', 'Household_Override', 'Staff_Notes', 'Status', 'Retired_Date'];
/**
 * Program_Settings columns the refresh must never overwrite — the two
 * half-tabs' worth of staff answers this tab was merged out of, in one list.
 *
 * Every one of them, because the right half of this tab exists to be filled
 * in: the three standing facts about how the program runs, and the six that
 * say what it sends the people on it.
 */
const PROGRAM_SETTINGS_STAFF_COLUMNS = ['Typical_Attendance', 'Usual_Capacity', 'Room_Or_Setup',
  'Add_Guest_To_Calendar', 'Week_Before', 'Day_Before', 'Morning_Of',
  'Other_Reminders', 'Confirm_On_Booking', 'Staff_Notes', 'Also_Known_As', 'Email_Group'];

/**
 * Program_Leaders columns the staff own — which is nearly all of them.
 *
 * The tab is a form somebody fills in, not a table the sync derives: nothing
 * in this workbook knows who leads a class, and nothing ever will. The two
 * columns NOT listed here (Sheet_Link, Last_Notified) are the refresh
 * reporting back, and refreshProgramLeadersTab() is careful to be the only
 * thing that ever writes them.
 */
const PROGRAM_LEADERS_STAFF_COLUMNS = ['Leader_Name', 'Email', 'Program', 'Location',
  'Title_Match', 'Notify_Roster_Changes', 'Notify_Timing', 'Staff_Notes'];

/**
 * Club_Members columns the roster refresh must never overwrite — the staff's
 * own decisions about who is on the list and what they eat. Everything else on
 * the row (contact details, which club, when they joined) is refreshed from
 * the person's most recent registration.
 */
const CLUB_MEMBERS_STAFF_COLUMNS = ['Lunch', 'Active', 'Staff_Notes', 'Days'];

/** What a Club_Members row's Lunch cell can say. Mirrors the form's own yes/no, not the Hot/Cold a day resolves to. */
const CLUB_LUNCH_OPTIONS = ['Yes - Lunch', 'No Lunch'];

/**
 * THE FIVE "LEADER" COLUMNS on All_Registrants. The names are historical: they
 * were the program leader's on the shared roster, merged back every hour,
 * until Nov 2026 made that roster a view-only list. The office ticks them on
 * All_Registrants now, and Dropped / Waitlisted still act (`71`). This one
 * array drives their checkbox formatting and the yellow wash.
 *
 * Waitlisted is deliberately SEPARATE from Program_Status's own "Waitlisted"
 * value: Program_Status is what the system decided from Max_Capacity, and this
 * is what somebody decided about a person they have actually spoken to.
 */
const LEADER_OWNED_COLUMNS = ['Contacted', 'Confirmed', 'Waitlisted', 'Dropped', 'Leader_Notes'];

/** The first four of those are real checkboxes; Leader_Notes is free text. */
const LEADER_FLAG_COLUMNS = ['Contacted', 'Confirmed', 'Waitlisted', 'Dropped'];

/** Day-of columns on Registrants that staff tick by hand. TRUE/FALSE checkboxes. */
const REGISTRANT_DAYOF_COLUMNS = ['Attended', 'Lunch_Served'];

/**
 * Day-of NUMBER columns on Registrants — how many meals of each kind THIS
 * PERSON accounted for. All five are independent: one row can carry a dined-in
 * day-1 meal and two taken-out subs at once, which is the case the old single
 * "was this takeaway?" checkbox could not express (see
 * HEADERS.All_Registrants).
 */
const REGISTRANT_MEAL_COUNT_COLUMNS = [
  'Day1_Dined_In', 'Day1_Taken_Out', 'Subs_Dined_In', 'Subs_Taken_Out', 'Meals_In_Fridge'
];

/**
 * Which Master_Lunch_Dashboard tally each per-registrant meal count feeds.
 * One list, so the rollup, the printed sign-in sheet and the dashboard's
 * numeric formatting can never drift apart on what counts as what.
 */
/**
 * Every whole-number meal quantity on a registrant row: what they ORDERED,
 * then what they actually took. One list because they get the same treatment
 * on the sheet — integer validation, no free text, centred — and because a
 * column that is a count of meals should look like one wherever it appears.
 */
const REGISTRANT_MEAL_QUANTITY_COLUMNS = ['Meals_Ordered'].concat(REGISTRANT_MEAL_COUNT_COLUMNS);

const MEAL_COUNT_TO_DASHBOARD_COLUMN = {
  Day1_Dined_In: 'Day_1_In-Person',
  Day1_Taken_Out: 'Day_1_Takeaway',
  Subs_Dined_In: 'Subs_In-Person',
  Subs_Taken_Out: 'Subs_Takeaway',
  Meals_In_Fridge: 'In_Fridge'
};

/**
 * Header names this workbook USED to use, and what they are now. Consulted by
 * buildHeaderProjection() when a canonical column is nowhere on the sheet, so
 * a workbook written by an earlier version keeps its values through the first
 * render on the new layout instead of silently reading blank.
 *
 * Dine_In_Count/Subs_Count meant "in-person unless the Meals_In_Fridge
 * checkbox was ticked", so they map to the DINED-IN halves of the new split —
 * the reading that is right for every row where that box was clear, which is
 * nearly all of them. buildDashboardRollup() handles the ticked ones (see
 * isLegacyFridgeCheckbox()).
 */
const LEGACY_HEADER_ALIASES = {
  Day1_Dined_In: ['Dine_In_Count'],
  Subs_Dined_In: ['Subs_Count'],
  // "Instructor" became "program leader" everywhere the workbook says it, and
  // this is the one rename that would otherwise cost data: the column holds
  // notes typed by a person about a person, which nothing can regenerate. The
  // alias means a workbook rendered by the old version reads its notes into
  // the new column on the first render rather than showing an empty one.
  Leader_Notes: ['Instructor_Notes'],
  // The shared per-program roster stopped being "the leader's sheet" when the
  // desk, the office and the leader all turned out to read it — see 46's
  // banner. This column is DERIVED, rewritten from the registry on every
  // render, so the alias buys nothing but a first render that still shows the
  // link instead of a blank while the old header is on the sheet.
  Registrant_Sheet_Link: ['Leader_Sheet_Link'],
  // "Add_To_Calendar" was read by more than one person as "put this program ON
  // the calendar" — i.e. as though unticking it would make the session
  // disappear. It never meant that: the event belongs to the calendar and this
  // workbook neither creates nor removes it. What the tick governs is the
  // GUEST LIST, and the column says so now. The alias is what stops a rename
  // costing every decision already ticked on Program_Settings.
  Add_Guest_To_Calendar: ['Add_To_Calendar']
};

/** Headers for the small "Today at Each Location" section (A) inside All_Program_Sessions. */
const TODAY_AT_LOCATIONS_HEADERS = ['Location', 'Programs Today', 'Sessions Today', 'Registered Today'];

/** Headers for Master_Lunch_Dashboard's "Today's Lunch Needs" block — its own short list. */
const TODAY_LUNCH_HEADERS = ['Location', 'Lunch_Type', 'Meal_Shorthand', 'Registered_Count', 'Served_Confirmed', 'Total_to_Order'];

/** Zero-based { header: index } map for a plain headers array (not a sheet). */
function getIndexMap(headersArray) {
  const map = {};
  headersArray.forEach((h, i) => { map[h] = i; });
  return map;
}

