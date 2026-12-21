// =====================================================================// 3. MENU & TRIGGER HOOKS
// =====================================================================
/**
 * TWO MENUS, NOT ONE.
 *
 * Everyone gets the day-to-day items: the two syncs, the lunch-menu tools,
 * the sign-in sheet, the per-program tools (link across locations, move
 * sessions to another form, delete registrations) and Resize All Sheets.
 * These are open to anyone who can edit the workbook, on purpose — they are
 * the things a person running a program needs on the day, and the desk cannot
 * wait for an admin to come and press a button.
 *
 * TWO OF THEM DO REAL DAMAGE IF MIS-CLICKED, and are open anyway:
 * "🗑️ Delete Registrations…" removes registrant rows and can take the form
 * responses with them, and "📄 Move Sessions to Another Form…" moves live
 * sessions onto a different form. What protects those is not who is signed
 * in — it is the dialog: both name every session and every headcount they are
 * about to touch, and the delete path additionally requires a confirmation
 * word to be TYPED before it will run. That is the guard that has to be kept
 * correct now (see DELETE_REGISTRATIONS_CONFIRM_WORD), because it is the only
 * one left on that path.
 *
 * Accounts in AUTHORIZED_ADMIN_EMAILS additionally get an "🔧 Admin"
 * submenu holding the structural entries: trigger repair, the first-run
 * import, the two form rebuilds (in place, and destroy-and-replace), and the
 * READ-ONLY leftover-tab report. Those stay
 * gated — they restructure the workbook or rewrite every form at once, and
 * none of them is something a normal day needs.
 *
 * DELIBERATELY NOT IN ANY MENU:
 *   • mergeLegacyTabs()      — it deletes tabs after folding them in. There
 *                              is no undo, and no reason for it to be one
 *                              mis-click away on a menu that sits open all
 *                              day next to "Sync Cal".
 *   • initSheet()            — rebuilds every tab and all formatting.
 *   • initializeAndSyncAll()
 *   • cancelBootstrapCalendars(), restoreTriagedRegistrants(),
 *     confirmLargeTriage(), recheckAllRegistrationForms(),
 *     cleanupNeverPolicyForms()
 * All of them still exist, still work, and are still admin-gated; they're
 * run from the Apps Script editor by someone who went looking for them.
 *
 * A HIDDEN MENU IS NOT A PERMISSION. Anyone with edit access to the
 * spreadsheet can open the script editor and run any function in this file
 * by name — which is the reason the split was never a security boundary in
 * the first place, and part of why the day-to-day half is no longer gated:
 * it was stopping the desk from working while stopping nobody who meant harm.
 * requireAuthorizedAdmin() inside a gated ADMIN function is still the actual
 * gate, and it is what must be kept correct — but it now covers only the
 * irreversible and trigger-touching items (ADMIN_GATED_ACTIONS), so the
 * submenu is ATTACHED FOR EVERYONE. Hiding it never protected anything, and
 * hiding it from an account onOpen could not identify — a simple trigger
 * frequently cannot — was how a genuine admin ended up with no Admin menu at
 * all. The destructive items inside still refuse; the repairs no longer do.
 *
 * R4 (October 2026): THREE MENUS, CHOSEN BY ROLE. The one menu had grown to 99
 * items. It is now 🛎️ Desk (the serving day), 📋 Coordinator (the jobs done
 * by name) and 🔧 Admin (the old submenu, promoted), and MENU_ROLE_TABLE in
 * 99zma says who gets which. Admin is built for the admin list and for any
 * viewer onOpen cannot identify — the second half is what keeps the failure
 * described above from coming back. The read-only reports moved into the
 * Health panel (99zm). docs/transitions/R4_menus_health.md maps every item.
 */
function onOpen() {
  try {
    migrateLegacySheetNames(SpreadsheetApp.getActiveSpreadsheet());
  } catch (err) {
    log(`ℹ️ Could not check for legacy tab names on open (${err}).`);
  }
  const ui = SpreadsheetApp.getUi();
  // THE ROLE DECIDES THE MENUS (99zma). A viewer onOpen cannot identify is
  // `unknown`, which gets Admin too — see the R4 note in the banner above.
  const role = resolveMenuRole();
  buildAppMenu(ui, menuRoleSees(role, 'admin'), role);
  // A second, separate menu holding only the door's sign-in app (99zc).
  // Guarded so it can never cost anybody the main menu above.
  try {
    buildSignInAppMenu(ui);
  } catch (err) {
    log(`ℹ️ Could not add the Sign-In App menu (${err}).`);
  }
}

/**
 * Builds (or rebuilds) the workbook menu. `includeAdmin` decides whether the
 * structural submenu is attached.
 *
 * Split out from onOpen() so showAdminMenu() can re-run it — see below.
 */
/**
 * "Update Everything Now" — the calendar pass, then the registrations pass.
 *
 * WHY IT IS ONE MENU ITEM. Sync Cal and Sync Registrations are the two halves
 * of one machine: the first reads the calendars and makes sure every session
 * has a row and a form, the second reads the forms and makes sure every
 * response has a registrant. Which of the two you need depends on which half
 * of the machine is behind, and nobody outside this file should be expected
 * to work that out — the thing a person actually wants is for the workbook to
 * catch up with reality. So the default is both, in the order that makes the
 * second one see the first one's work.
 *
 * The pair is exactly what the hourly triggers already run, so this is not a
 * new combination of work — only a new way to ask for it.
 *
 * They stay available separately under "Settings & Fixes" for the times one
 * of them genuinely is what you want: a calendar sync writes to event
 * descriptions and takes the longer of the two, so re-importing responses
 * without it is a real thing to want.
 *
 * syncCalendars() asks its own "are you sure" (it edits calendar events, which
 * people can see), and answering NO stops here rather than going on to import
 * — a declined confirmation means "not now", not "skip that bit".
 */
/**
 * Refresh My Permissions — clears the CURRENT user's authorization for this
 * script, so the next thing they press asks for every permission afresh.
 *
 * Why it exists: Apps Script asks for permissions once, for the scopes the
 * code needed THEN. When the code later reaches for a new service (Drive's
 * advanced API, a Calendar read, sending mail), an account that authorized
 * an older version is refused with an error naming the call that failed, not
 * the missing grant — and nothing on the menu could make Google ask again.
 * `ScriptApp.invalidateAuth()` is that missing step.
 *
 * What it does NOT do: touch anybody else's grant, or the triggers. Triggers
 * run as whoever installed them; if that is the person pressing this, the
 * hourly runs fail until they re-authorize, which is why the alert says to
 * press something straight away. The alert is shown BEFORE the grant is
 * dropped, because after it the UI calls themselves may need authorization.
 */
function refreshMyPermissions() {
  const ui = SpreadsheetApp.getUi();
  const answer = ui.alert(
    'Refresh My Permissions',
    'This clears the permissions YOU have given this workbook\'s script, so ' +
    'Google asks for all of them again.\n\n' +
    'Afterwards, press any item on the menu (for example "Update Everything ' +
    'Now") and follow Google\'s prompts: choose your account, then Allow. If ' +
    'Google warns the app is unverified, choose Advanced \u2192 Go to the project.\n\n' +
    'Do this straight away: if your account owns the hourly triggers they ' +
    'will fail until you have allowed the permissions again.\n\nContinue?',
    ui.ButtonSet.YES_NO);
  if (answer !== ui.Button.YES) return;
  try {
    ScriptApp.invalidateAuth();
    log('refreshMyPermissions: authorization cleared for the current user.');
  } catch (e) {
    ui.alert('Refresh My Permissions',
      'Google would not clear the permissions: ' + (e && e.message ? e.message : e) +
      '\n\nYou can remove them by hand at myaccount.google.com/permissions ' +
      '(find this project, Remove access), then press any menu item to be asked again.',
      ui.ButtonSet.OK);
  }
}

function syncEverythingNow() {
  // ONE SLICE HERE, THE REST BY TRIGGER. This used to run syncCalendars() and
  // then syncRegistrations() back to back in this one menu execution, each
  // with the trigger-sized 25-minute budget — inside the six minutes Apps
  // Script gives a person's click. On a busy workbook the calendar slice alone
  // outran that, and Caroline got "Exceeded maximum execution time" with the
  // registrations never started (Dec 2026).
  //
  // Now: the calendar slice runs here on the interactive budget
  // (getSyncSliceBudgetMsForThisRun, 15) and hands its remainder on by its own
  // trigger as it always could; the registration sync is not run here at all
  // but STARTED by a one-off trigger, in an execution with the room for it.
  // If the calendar is still being worked through when that fires, the
  // registration slice waits on the workbook lock and its watchdog retries —
  // the same as two scheduled syncs meeting.
  const before = getLastSyncTime();
  const outcome = syncCalendars();
  // syncCalendars() returns nothing when it was declined, paused or stood
  // down; the registration import is still safe and useful in all three
  // cases, and standing down is something it decides for itself.
  scheduleRegistrationSyncAfterMenu_();
  log(`syncEverythingNow: calendar slice done (finished: ${!!(outcome && outcome.finished)}); ` +
    `registration sync handed to a trigger (last import before this run: ${before}).`);
  tellEverythingContinuesInBackground_(outcome);
  return outcome;
}

/**
 * The alert that replaces the spinner. Said whether or not the calendar
 * finished here, because the registrations never do: they are always on the
 * trigger now, and somebody who closes the workbook needs to know that is fine.
 */
function tellEverythingContinuesInBackground_(outcome) {
  const ui = tryGetUi_();
  if (!ui) return;
  const calendarLine = outcome && outcome.finished
    ? 'The calendars have been read.'
    : 'The calendars are still being read — that carries on by itself.';
  try {
    ui.alert('Update started',
      `${calendarLine}\n\nThe registrations are being imported in the background, starting in ` +
      'about a minute. It can take a while on a busy day; you can close this workbook and keep ' +
      'working — nothing else needs pressing.',
      ui.ButtonSet.OK);
  } catch (err) {
    toastIfPossible('Update continues in the background — nothing else needs pressing.');
  }
}

function buildAppMenu(ui, includeAdmin, role) {
  // GROUPED BY THE JOB SOMEBODY CAME HERE TO DO, not by what the code does,
  // and now nested one level deeper where a submenu had itself grown too long
  // to scan.
  //
  // THE RULE THIS MENU IS BUILT ON: how often a thing is done decides how deep
  // it sits. The three items at the top are a serving day — they are what the
  // workbook is opened FOR, and they should never be behind anything. Below
  // them, one item that makes the workbook catch up with the world. Below
  // that, the jobs somebody does occasionally, by name. Behind Admin, the
  // things done once a year or once ever.
  //
  // WHAT MOVED, and why:
  //
  //   "Check-In Page" came UP to the top. It is the tablet at the front door —
  //   the other half of Quick Mark — and it was filed under Settings & Fixes
  //   with "Resize All Sheets", two clicks from the desk it belongs to.
  //
  //   "Sync Cal only" / "Sync Registrations only" came DOWN into Settings.
  //   They are the two halves of "Update Everything Now" for the times one of
  //   them is what you actually want, which is rare and diagnostic.
  //
  //   Programs & Forms had ten items at one altitude, mixing "what is wrong
  //   with my programs" with surgery nobody does twice a year. The surgical
  //   ones are now behind Appointments and Move & Merge, so the six that
  //   remain are the six worth reading.
  //
  //   Admin had twenty flat items and a doubled separator. It is now four
  //   named groups, with everything irreversible collected behind one clearly
  //   labelled door instead of sitting a slot away from a report.
  //
  //   Update Registrations in Bulk, Log Volunteer Hours and Build a Form Question
  //   came UP to the top, beside the serving-day three: each is pressed every
  //   week and was a submenu deep.
  //
  // Nothing was removed. Every function that was on this menu is still on it.
  //
  // EVERY ITEM NAMES menuFn_('action'), never the action itself: that is the
  // thin `menu_<action>` wrapper in 99r, which counts the click and then calls
  // the action. A new item needs its wrapper there, and
  //
  // THREE MENUS NOW, NOT ONE (R4). Which of them a viewer gets is the role
  // table in 99zma, MENU_ROLE_TABLE — not an `if` in here. `includeAdmin`
  // is kept for the callers that only know yes/no; `role`, when given, wins.
  // A role the table keeps Admin from gets the sign-in check item instead.
  // To add an item (the R6 console's "Open the Staff Console", say): add it
  // to the builder below that owns its job, add its wrapper in 99r, and
  // tests/menu_usage.test.js tells you if anything is left unreachable.
  const resolved = role || (includeAdmin ? MENU_ROLES.ADMIN : MENU_ROLES.STAFF);
  const builders = {
    buildDeskMenu_: buildDeskMenu_,
    buildCoordinatorMenu_: buildCoordinatorMenu_,
    buildAdminMenu_: buildAdminMenu_
  };
  menusForRole(resolved).forEach(row => {
    builders[row.builder](ui, row.title, resolved).addToUi();
  });
}

/** 🛎️ Desk — a serving day. Everyone. */
function buildDeskMenu_(ui, title) {
  return ui.createMenu(title)
    .addItem('\u26a1 Quick Mark Attendance / Lunch\u2026', menuFn_('showQuickMarkDialog'))
    // Quick Mark and four other desk jobs in one window that stays open (99zo).
    // Additive: every item below still opens its own dialog.
    .addItem('\ud83d\uddc2\ufe0f Open the Staff Console', menuFn_('openStaffConsole'))
    .addSeparator()
    // --- THE WEEKLY JOBS, promoted out of their submenus. Each of these was
    // one click too deep for how often it is pressed: a leader's list on the
    // first day of term, a volunteer at the desk, a question somebody wants on
    // next week's form. They still belong to the jobs their old submenus name
    // (see the comments there); they are up here because of how often, not
    // what. Menu Usage (Admin ▸ Reports, 99r) is how the next such move is
    // decided rather than guessed.
    // The list a leader hands over on the first day of term: one program,
    // a pasted list, matched against the roll and reviewed before anything is
    // written. Every write is Quick Mark's Register — see section 99q.
    .addItem('\ud83d\udccb Update Registrations in Bulk (paste, pick or CSV)\u2026', menuFn_('showBulkRegistrantsDialog'))
    // A volunteer is not a registrant — see 99e and the note under Rosters &
    // Sharing, where the tab itself still opens from.
    .addItem('\ud83e\udd1d Log Volunteer Hours\u2026', menuFn_('showVolunteerHoursDialog'))
    // An appointment that is never on the calendar — private counselling,
    // weekend help — recorded for the stats and published nowhere. See 99zi.
    .addItem('\ud83d\udd12 Log a Private Session\u2026', menuFn_('showPrivateSessionDialog'))
    // An event that is simply there every day and on no calendar — Jigsaw
    // Puzzles, Community Hour — offered first on Quick Mark and the sign-in app
    // so walk-ins can be signed in. See 99zv.
    .addItem('\u267e\ufe0f Add an Always-Open Event\u2026', menuFn_('showAddStandingEventDialog'))
    .addItem('\u267e\ufe0f Always-Open Events (edit the list)', menuFn_('showStandingEventsTab'))
    .addSeparator()
    // THE DOOR, from the desk's side: the sign-in app on the laptop. It also
    // keeps its own toolbar menu (99zc). The printed sign-in sheet that sat
    // here was retired on Nov 25 2026.
    .addItem('\ud83d\udeaa Open the Sign-In App', menuFn_('openSignInApp'))
    .addSeparator()
    // ONE ITEM, NOT TWO. "Sync Cal" and "Sync Registrations" are a distinction
    // between two halves of one machine, and nobody outside this file should
    // have to hold it: what a person wants is for the workbook to catch up
    // with the calendar and the forms. Both still exist on their own under
    // Settings & Fixes for the times one of them is what you actually want.
    .addItem('\ud83d\udd04 Update Everything Now', menuFn_('syncEverythingNow'))
    // DIRECTLY UNDER IT, because this is the item somebody reaches for about
    // the item above. Half the menu here begins by asking whether it is
    // allowed to run — automation paused, a background job in flight — and
    // every one of those refusals used to be a toast nobody saw, which reads
    // as "the menu does nothing and gives no error". Ungated and read-only, so
    // it answers on exactly the workbook where nothing else will. See 99g.
    .addItem('\u2753 Why did nothing happen?', menuFn_('reportWhyNothingHappened'));
}

/**
 * 📋 Coordinator — the jobs somebody does by name: lunch, rosters, programs
 * and forms, the door's setup, settings. Everyone, because none of it was
 * ever gated; the split is about finding things, not about permission.
 */
function buildCoordinatorMenu_(ui, title, role) {
  const menu = ui.createMenu(title)
    // EVERY READ-ONLY CHECK, ONE SIDEBAR (99zm). Nothing runs until its own
    // button is pressed. Top of this menu because it is where "what is wrong"
    // is answered, for everyone — admins included.
    .addItem('\ud83e\ude7a Health Panel\u2026', menuFn_('showHealthPanel'))
    .addSeparator()
    .addSubMenu(ui.createMenu('\ud83c\udf71 Lunch')
      .addItem('Add Menu Items (paste/upload CSV)\u2026', menuFn_('showLunchMenuImportDialog'))
      // Directly under the item that WRITES the menu, because it is what you
      // press next: typing a menu changes nothing out in the world until the
      // forms are told about it.
      .addItem('Push Menu Changes to Forms', menuFn_('pushLunchMenuToForms'))
      .addSeparator()
      .addItem('Build / Refresh Lunch Sign-Up Forms', menuFn_('refreshLunchSignUpForms')))
    .addSubMenu(ui.createMenu('\ud83d\udc69\u200d\ud83c\udfeb Rosters & Sharing')
      // On this submenu rather than under Settings, because a standing need is
      // roster work: it is what somebody has to know to serve the person, and
      // it is edited by the same people who keep the rosters.
      .addItem('\ud83d\udd14 Regular Needs (standing notes)\u2026', menuFn_('openRegularNeedsTab'))
      // Where rooms are listed and assigned to programs, live (99zx).
      .addItem('\ud83d\udeaa Room Management', menuFn_('openRoomManagementTab'))
      // Beside the standing notes because it is the same tab's other half: who
      // the office knows, as against what it knows about them. The dedupe runs
      // on every write already (section 77) — this is the item for the
      // afternoon somebody has just pasted a list in and wants the number.
      .addItem('\ud83d\udc65 Add Members to the Roll (paste/upload)\u2026', menuFn_('showMemberRollImportDialog'))
      // CoPilot's Consumer Listing onto its own hidden tab, matched to the roll
      // (99zzw). Beside the roll's own import because it answers the same
      // question from the county database's side: who is this person.
      .addItem('\ud83d\udce5 Load a CoPilot Export (Excel)\u2026', menuFn_('showCoPilotImportDialog'))
      .addItem('Merge Duplicate Members Now', menuFn_('dedupeMemberRollNow'))
      // The by-hand half (99zzt): two records staff KNOW are one person — a
      // misspelling, a first name only, a guest who became a member. Never
      // automatic, because couples share a phone and an email here.
      .addItem('\ud83e\udde9 Merge Two Members\u2026', menuFn_('showMemberMergeDialog'))
      // The same job one tab over, and deliberately NOT the same shape: a
      // duplicate on the roll is a person listed twice and safe to fold, a
      // duplicate REGISTRATION is a record of something that happened, so this
      // one lists what it found and merges only what somebody ticks. See
      // section 85.
      .addItem('\ud83d\udd0e Review Duplicate Registrations\u2026', menuFn_('showDuplicateRegistrationsDialog'))
      // Every registrant row of one or more programs, guests included, editable
      // in place and removable in bulk — the ghost-guest cleanup. See 99v.
      .addItem('\ud83d\udcdd Review & Edit Registrations\u2026', menuFn_('showRegistrationReviewDialog'))
      .addSeparator()
      // THE OTHER PEOPLE IN THE BUILDING. A volunteer is not a registrant \u2014
      // they are working, not attending, and a good many of them are not at
      // either building \u2014 so their hours are a tab of their own. Filed here
      // because it is roster work: who was here and what they did. See 99e.
      .addItem('\ud83e\udd1d Open the Volunteer Hours Tab', menuFn_('openVolunteerHoursTab'))
      .addItem('\ud83d\udd12 Open the Private Sessions Tab', menuFn_('openPrivateSessionsTab'))
      // EMAIL GROUPS (99zzh): the request queue, a whole program approved at
      // once, and the push to Google — which also runs by itself at 1am.
      .addSubMenu(ui.createMenu('\u2709\ufe0f Email Groups')
        .addItem('Open Group Requests (and propose from rosters)', menuFn_('openGroupRequestsTab'))
        .addItem('Approve a Program\u2019s Requests\u2026', menuFn_('approveGroupRequestsForProgram'))
        .addItem('Apply Group Changes Now', menuFn_('applyGroupChanges'))
        // SHARED WAITLISTS (99zzq): one list across every session of a class,
        // kept in a group and mailed to its leader once a day at most.
        .addSeparator()
        .addItem('Set Up Shared Waitlists (Tuesday T\u2019ai Chi)', menuFn_('setUpSharedWaitlists'))
        .addItem('Send Me a Test Waitlist Email', menuFn_('sendSharedWaitlistTestEmail'))
        .addItem('Turn Leader Waitlist Emails On / Off\u2026', menuFn_('toggleSharedWaitlistEmails')))
      // THE ONE-ROW DELETE, beside the roll tools because it is the same job
      // at the other tab: a duplicate found while reading down a list. Mark
      // the rows on All_Registrants (Manual_Override → "Remove This Row"),
      // then press this. Section 83 says why marking and removing are two
      // steps. Its session-wide sibling stays behind Admin → Destructive.
      .addItem('\ud83d\uddd1\ufe0f Remove Marked Registrants\u2026', menuFn_('removeMarkedRegistrants'))
      // ITS OPPOSITE: registrations that went missing, read back out of an
      // older copy of this workbook, reviewed by cause and put back. Ungated
      // for the same reason as the item above \u2014 it lists every row by name
      // before anything is written, and it only ever adds. See 99p.
      .addItem('\u267b\ufe0f Restore Registrants from a Copy\u2026', menuFn_('showRestoreRegistrantsFromCopyDialog'))
      // The same, read out of Registration_Ledger instead of a version-history
      // copy \u2014 no copy to make and no minute to guess. See 99v.
      .addItem('\ud83d\udcd2 Restore Registrants from the Ledger\u2026', menuFn_('showRestoreRegistrantsFromLedgerDialog'))
      .addSeparator()
      // The three halves of one job, adjacent: hand a sheet out, keep it
      // current, and tell the leader what moved on it. The last two both ride
      // the hourly sync already — these are for when somebody does not want to
      // wait an hour.
      .addItem('Share a Program Registrant Sheet\u2026', menuFn_('showProgramLeaderSheetDialog'))
      .addItem('Refresh Program Registrant Sheets Now', menuFn_('refreshProgramLeaderSheetsNow'))
      .addItem('Send Roster Change Alerts Now', menuFn_('sendProgramLeaderRosterAlertsNow'))
      // The countdown-channel twin of the item above — see Notify_Timing on
      // Program_Leaders for which leaders are on which.
      .addItem('Send Roster Digests Now', menuFn_('sendProgramLeaderDayDigestsNow'))
      .addSeparator()
      .addItem('Personalized Assistance Schedule\u2026', menuFn_('showAssistanceScheduleDialog'))
      .addItem('Invite Registrants to Calendar Events\u2026', menuFn_('showCalendarInviteDialog'))
      // Beside the invitations because they are the two channels one
      // Program_Settings row governs, and this is the one that can
      // say "your appointment is at 2:15". See sections 9e and 9h.
      .addItem('Send Weekly Registrant Emails Now', menuFn_('sendWeeklyRegistrantEmailsNow')))
    .addSubMenu(ui.createMenu('\ud83d\udcdd Programs & Forms')
      // FIRST, because it is the one that says what is wrong before anything
      // else here is worth pressing. Everything below acts on one program;
      // this is how somebody finds out which. See section 14.
      .addItem('\ud83d\udd0d Review Programs, Then Update Once\u2026', menuFn_('showProgramReviewDialog'))
      .addSeparator()
      // WEEKLY, so it was at the top of the one menu; on Coordinator it sits
      // with the other form work, directly above the item that sends what it
      // writes. It WRITES a question (and says which forms it would reach
      // before it does); "Update Program Questions on Forms" sends whatever
      // the tab currently says.
      .addItem('\u2795 Build a Form Question\u2026', menuFn_('showQuestionBuilderDialog'))
      .addItem('Update Program Questions on Forms', menuFn_('pushProgramQuestionsToForms'))
      .addSeparator()
      // The single-form repair staff actually reach for: one form has gone
      // wrong, and rebuilding every form on the workbook to correct it is a
      // sweep nobody wants to wait for. Same repair, same kept link.
      .addItem('\ud83e\ude79 Update One Form (keeps its link)\u2026', menuFn_('showFixOneFormDialog'))
      // NAMED FOR WHAT IT DOES, not for the four columns it happens to read:
      // the ticks you made on the dashboard have not reached the calendar yet,
      // and this sends them.
      .addItem('Push Dashboard Ticks to the Calendar', menuFn_('applyProgramTagChangesToCalendar'))
      // THE PER-SESSION TICK, IN BULK. Waitlist_Only is the one box on the
      // session table that means something about a DATE rather than a
      // program, and setting it meant finding each row on a tab of several
      // hundred. This picks the program first — so a tick can only ever land
      // on that program's dates — then offers its upcoming dates with a date
      // range beside them. It queues the calendar tag exactly as an edit
      // does, and it unticks as well as ticks. See 99m.
      .addItem('\ud83d\udd34 Close Sessions to New Registrations\u2026', menuFn_('showBulkWaitlistOnlyDialog'))
      // A BUILDING CLOSES: tick dates and send them, registrants and all, to
      // the other building's calendar. See 99zy.
      .addItem('\ud83c\udfe2 Move Sessions to Another Building\u2026', menuFn_('showRelocateSessionsDialog'))
      // ITS AFTERMATH, when the move was made on the calendar by hand: the
      // sync read the dates as deleted and put their people on triage. This
      // puts them on the program their dates became. See 99zzd.
      .addItem('\ud83d\udce5 Put Triaged People on Their New Program\u2026', menuFn_('showTriageToProgramDialog'))
      // "[Week N of M]" on a grouped program's calendar titles: freeze or
      // recount, per program, and recount once. See 99zzj.
      .addItem('\ud83d\udd22 Series Week Numbers\u2026', menuFn_('showSeriesWeekNumbersDialog'))
      .addSeparator()
      // APPOINTMENTS ARE THEIR OWN SHAPE, and their three items only ever make
      // sense together — a [Personalized Assistance] program is booked by time
      // slot, and none of this applies to anything else on the workbook.
      .addSubMenu(ui.createMenu('\ud83d\uddd3\ufe0f Appointments')
        // First: the one that walks the appointment MONTHS — the unit a form
        // actually covers — and says whether the form somebody is about to
        // hand out offers every date in it and every time on every date.
        .addItem('Review Appointment Months\u2026', menuFn_('showAssistanceReviewDialog'))
        // Under it because it is the same job at the other altitude, and it
        // fixes the CALENDAR rather than the sheet: a day typed as one event
        // per appointment is not a form problem. See section 12.
        .addItem('\u23f1\ufe0f Merge Half-Hour Blocks\u2026', menuFn_('showTimeBlockDialog'))
        .addSeparator()
        .addItem('Rebuild Appointment Forms + Report\u2026', menuFn_('rebuildAssistanceFormsNow')))
      // THE TWO THAT MOVE SESSIONS BETWEEN FORMS. Rare, consequential, and
      // easy to press by mistake when they sit in a list of ordinary repairs.
      .addSubMenu(ui.createMenu('\ud83d\udd00 Move & Merge')
        .addItem('Link Program Across Locations\u2026', menuFn_('linkProgramAcrossLocations'))
        .addItem('Move Sessions to Another Form\u2026', menuFn_('showRepointSessionsDialog'))))
    .addSeparator()
    // The door's SETUP: the links and PIN, and the queue the tablets write
    // through. The two things pressed on the day — today's sheet and the app
    // itself — are on the Desk menu.
    .addSubMenu(ui.createMenu('\ud83d\udeaa Sign-In & Door')
      .addItem('\ud83d\udcf1 Door Pages (links & PIN)\u2026', menuFn_('showCheckInPageDialog'))
      // The public calendar pages as files on GitHub Pages (99zu): the repo,
      // the token, and the first publish. Off until somebody sets it up.
      .addItem('\ud83c\udf10 Public Pages on GitHub Pages\u2026', menuFn_('setUpPublicPagesPublishing'))
      // The monthly calendars and weekly flyers, built from the calendars and
      // published beside those pages (99zzs). Off until turned on here.
      .addItem('\ud83d\uddd3\ufe0f Printed Schedules on GitHub Pages\u2026', menuFn_('setUpPrintSchedules'))
      // One calendar for both sites, with site labels (99zzs). Off by default.
      .addItem('Single Calendar Mode (on/off)\u2026', menuFn_('toggleSingleCalendarMode'))
      .addItem('Printed Schedule Wording\u2026', menuFn_('setUpPrintWordingSheet'))
      .addItem('Calendar Notes\u2026', menuFn_('setUpPrintCalendarNotesSheet'))
      .addItem('Calendar Extra Pages\u2026', menuFn_('setUpPrintExtraPagesSheet'))
      .addItem('Rebuild Printed Schedules Now', menuFn_('rebuildPrintSchedulesNow'))
      // The check-in page queues its marks and a trigger writes them; this is
      // the "write them NOW" for somebody standing over the tab wondering
      // where this morning's ticks are. See flushCheckInQueue().
      .addItem('Write Queued Check-Ins Now', menuFn_('flushCheckInQueueNow')))
    .addSubMenu(ui.createMenu('\u2699\ufe0f Settings & Fixes')
      // FIRST, because it is what somebody reaches for when every other item
      // here answers "Authorization is required" or "you do not have
      // permission" — usually after the code gained a scope the account never
      // granted. See refreshMyPermissions().
      .addItem('\ud83d\udd11 Refresh My Permissions', menuFn_('refreshMyPermissions'))
      .addSeparator()
      // The two halves of "Update Everything Now", for the times one of them
      // is what you actually want. Diagnostic rather than daily, which is why
      // they are here and not at the top.
      .addItem('Sync Cal only', menuFn_('syncCalendars'))
      .addItem('Sync Registrations only', menuFn_('syncRegistrations'))
      .addSeparator()
      // The \u21bb link inside the Quick Mark dialog does the same thing. This is
      // for the other order \u2014 rebuild the lists first, THEN walk to the desk.
      .addItem('Rebuild Quick Mark Lists', menuFn_('rebuildQuickMarkListsNow'))
      // The month view is redrawn by every dashboard render; this is for
      // somebody who deleted the tab, or who wants it caught up without
      // waiting for the next sync. See 78_program_month_dashboard.gs.
      .addItem('Rebuild the Program Month View', menuFn_('renderProgramMonthSheetNow'))
      .addSeparator()
      // The Metrics tab writes itself on the 2nd of every month. This is for
      // the other order — somebody looking at the year-over-year block today
      // and wanting the month running counted in.
      .addItem('\ud83d\udcc8 Update Metrics Now', menuFn_('refreshMetricsTabNow'))
      // The separate NHSC Metrics file rewrites itself at 2am (99zzo). This
      // makes it the first time and says where it is, or catches it up now.
      .addItem('\ud83d\udcca Update the NHSC Metrics File Now', menuFn_('refreshMetricsFileNow'))
      // A copy of the registrants tab in Drive, right now, for somebody about
      // to do something they are not sure about. The nightly one runs at 3am
      // on its own; this is the other order. See 99b.
      .addItem('\ud83d\udcbe Save a Copy of the Registrants Tab', menuFn_('snapshotRegistrantsNow'))
      .addSeparator()
      .addItem('Show All Past Rows', menuFn_('showAllPastRows'))
      .addItem('Resize All Sheets', menuFn_('resizeAllSheets')));
  if (!menuRoleSees(role, 'admin')) {
    // The escape hatch. onOpen() runs as a SIMPLE trigger, which in some
    // execution contexts cannot resolve the signed-in account at all — and
    // getCurrentUserEmail() deliberately fails closed, so a genuine admin
    // can open the workbook and find no Admin submenu. Clicking a menu ITEM
    // always runs fully authorized, so this re-checks and rebuilds. A
    // non-admin who clicks it just gets told no.
    menu.addSeparator().addItem('\ud83d\udd27 Admin Tools (sign-in check)\u2026', menuFn_('showAdminMenu'));
  }
  return menu;
}

/** 🔧 Admin — once a year or once ever. Built per MENU_ROLE_TABLE (99zma). */
function buildAdminMenu_(ui, title) {
  return ui.createMenu(title)
      // THE FOUR THAT ARE SAFE TO PRESS, at the top of the submenu. Each one
      // repairs something in place and none of them can lose data.
      .addItem('\ud83e\uddf1 Rebuild Layout (no calendar sync)', menuFn_('rebuildLayoutFromSheet'))
      .addItem('\ud83d\udd17 Rewrite Event Links (fix duplicates)', menuFn_('rewriteEventRegistrationLinks'))
      // THE ANSWER TO "REGISTRATIONS STOPPED ARRIVING FROM ONE FORM". Run as
      // the account that made the forms \u2014 see openUpAllFormSharing().
      .addItem('\ud83d\udd13 Open Up Form Sharing', menuFn_('openUpAllFormSharing'))
      // THE SAME REPAIR, OVER EVERY FILE THIS SYSTEM MAKES \u2014 registrant sheets,
      // sign-in documents, form images and the folders they sit in, not just
      // the forms. It carries ITSELF on across as many runs as it needs, so
      // there is nothing to press twice; see openUpAllGeneratedFileSharing()
      // (`89`).
      .addItem('\ud83d\udd13 Open Up ALL File Sharing', menuFn_('openUpAllGeneratedFileSharing'))
      // THE ONE THAT ANSWERS "WHY ISN'T THIS TAG WORKING". Every other item
      // here does something; this one only looks \u2014 at a calendar event, with
      // the sync's own parser \u2014 and says which brackets it read, which it
      // ignored, and whether the dashboard agrees. See section 4c-bis.
      .addItem('\ud83c\udff7\ufe0f Read an Event\'s Tags\u2026', menuFn_('showEventTagInspectorDialog'))
      // THE WEEKEND, ON PURPOSE. A Saturday on a program calendar is as often
      // a rental or a placeholder as a program, so this lists the Sat/Sun
      // dates that are not loaded yet and loads only the ones somebody ticks.
      // It adds dates; it changes nothing about what the sync does. See 80.
      .addItem('\ud83d\uddd3\ufe0f Load Weekend Events\u2026', menuFn_('showWeekendEventLoaderDialog'))
      .addSeparator()
      // EVERYTHING ABOUT A LINK THAT LOOKS WRONG, BEHIND ONE ITEM. There were
      // four here \u2014 check the tab against itself, check the calendar against
      // the tab, repair the links, recover the forms \u2014 and each answered a
      // real question while none of them answered "what is wrong with my
      // links", which is the only question anybody arrives with. They also had
      // to be run in the right ORDER, and nothing said so. The Doctor runs
      // every check in one pass and lists what it found in the order to fix it,
      // each finding carrying its own button. The four functions are still
      // here and still work from the Apps Script editor; they are just no
      // longer four things to choose between. See section 6f-vi.
      .addItem('\ud83e\ude7a Form & Link Doctor\u2026', menuFn_('showFormLinkDoctorDialog'))
      .addItem('\ud83e\udea6 Review Unopenable Forms\u2026', menuFn_('showUnopenableFormsDialog')) // 99s
      // THE DOCTOR'S FIRST FINDING, AS ITS OWN ITEM. The Doctor is a dialog
      // with several checks in it; this is the one repair people are sent to by
      // name — by the appointment-form notes (99), by the report beside it, and
      // by anybody whose Form_ID column has come apart from its link. It has
      // always existed and was reachable only from inside the dialog or the
      // Apps Script editor, which is no use to somebody being told to press it.
      // Reads no calendar, rebuilds no form, and says what it will do first.
      .addItem('\ud83d\udd17 Repair Dashboard Links (no calendar read)', menuFn_('repairDashboardLinks'))
      // THE CASE THE REPAIR ABOVE MUST NOT DECIDE. It assumes Form_ID is the
      // truth and the links drifted — right when a column slid, and exactly
      // wrong when a program is holding two near-identical forms and the
      // registrations are on the one the links open. Which is which is a fact
      // about response counts, not about the spreadsheet, so this one asks.
      .addItem('\ud83d\udd00 Sessions Split Across Two Forms\u2026', menuFn_('showForkedFormsDialog'))
      // NOT under "Destructive": it moves no link and rebuilds nothing — it
      // writes only the specific repairs a live form needs to match the
      // current template (FORM_STATE_MIGRATIONS). It is the thing to reach for
      // BEFORE "Rebuild Forms In Place", not after. The handler is still
      // called repairFormRoutingNow() because the first such repair was the
      // page routing; renaming it would strand the trigger that resumes it.
      .addItem('\ud83e\udded Fix Forms In Place (no rebuild)', menuFn_('repairFormRoutingNow'))
      // Registrations on the tab in minutes rather than hours, and the yearly
      // rollover of the spreadsheet it listens on. Off until turned on (99zr).
      .addItem('\u26a1 Instant Registration Import\u2026', menuFn_('showInstantImportSetup'))
      .addItem('\u26a1 Start a New Responses Spreadsheet\u2026', menuFn_('startNewResponsesSpreadsheet'))
      // BESIDE THE DOCTOR, because it is the other half of the same repair.
      // The Doctor puts a session row's Form_ID back on the form its link
      // opens; this reads what that form collected while the two disagreed,
      // which the ordinary sync never will — it reads from the sync clock, and
      // those responses are behind it. Adds only what is missing; see 99.
      .addItem('\u267b\ufe0f Re-import a Form\'s Responses\u2026', menuFn_('showReimportFormDialog'))
      .addSeparator()
      // THE ONE-TIME JOBS, BEHIND ONE DOOR. Each of these is pressed once on a
      // workbook upgraded from an older version and never again — they catch
      // the workbook up on something it did before the code knew better — and
      // three of them sitting between the everyday repairs made the Admin
      // submenu read as a list of things to do rather than a list of things to
      // reach for. Nothing was removed and nothing changed about what they do;
      // they are simply no longer in the way. Each is safe to press twice.
      .addSubMenu(ui.createMenu('\ud83e\uddf0 One-Time Jobs')
        // Draws the email-group tabs, seeds Art / Exercise / Movies, and
        // approves everybody currently registered for a ticked program (99zzh).
        .addItem('\u2709\ufe0f Set Up Email Groups', menuFn_('setUpEmailGroups'))
        // The same kind of job one tab over: every folder lookup used to create
        // at My Drive ROOT, so a year of forms, leader sheets and sign-in
        // documents can be sitting loose there. This files them under the
        // folder the workbook lives in, and buries what only the code reads
        // (forms, snapshots, archives, templates) in its System subfolder.
        // It moves files; it changes no link and deletes nothing. See 82/82b.
        .addItem('\ud83d\uddc2\ufe0f Organize Generated Files', menuFn_('organizeGeneratedFiles'))
        .addItem('\ud83d\udcc1 Choose System Home Folder\u2026', menuFn_('chooseSystemHomeFolder'))
        .addItem('\ud83d\udce7 Install Membership Application Alert', menuFn_('installMembershipApplicationAlert'))
        // Its other half (99zt-b): every application already on the form, onto
        // Member_Roll. New ones go on by themselves as they are submitted.
        .addItem('\ud83d\udc65 Add Online Applications to the Roll', menuFn_('addPastMembershipApplicationsToRoll'))
        // For a workbook upgraded from the version that put the office on every
        // event's guest list: it takes those addresses back off the upcoming
        // events (the office is mailed a digest instead now — see section 5b).
        // A run that hits its cap says so.
        // Members' addresses are on these events as guests; Google shows every
        // guest the whole list unless told not to. New invitations hide it
        // themselves; this does the events invited before that (section 5b-iii).
        .addItem('\ud83d\ude48 Hide Guest Lists on Calendar Events', menuFn_('hideAllCalendarGuestLists'))
        .addItem('\ud83d\udc65 Remove Office Guests from Calendar Events', menuFn_('removeAdminGuestsFromCalendarEvents'))
        // Everything on the Registrants tab predates the registration ledger
        // (99k), so until this has been run the ledger's own check (99p) says
        // "not in the fold" about the whole workbook and can say nothing
        // useful. It records one entry per row, writes a hidden internal id
        // back onto each, changes nothing anybody reads, and is safe to run
        // twice. See 99o.
        .addItem('\ud83d\udcd2 Back-fill the Registration Ledger', menuFn_('backfillLedgerFromTab'))
        .addSeparator()
        // THE FIRST RUN, which is the one-time job by definition. It was filed
        // under "Setup & Reports" beside two read-only reports, which is how a
        // full import came to sit one slot from something that only measures.
        .addItem('\ud83c\udfc1 Import Everything (First Run)', menuFn_(BOOTSTRAP_ENTRY_NAME)))
      // ARRANGEMENTS SOMEBODY MAKES BY HAND that the next rebuild would
      // otherwise undo. They belong together because that is the one thing
      // they have in common. See section 2a-ii.
      .addSubMenu(ui.createMenu('\ud83c\udfa8 Appearance')
        .addItem('\ud83d\udccf Column Widths\u2026', menuFn_('showColumnWidthDialog'))
        .addItem('\ud83d\uddc2\ufe0f Save This Tab Order', menuFn_('saveCurrentTabOrder'))
        .addItem('Reset to the Built-In Tab Order', menuFn_('clearSavedTabOrder'))
        // The back room (99zp): shows the machine-owned tabs for two hours, or hides them now.
        .addItem('\ud83d\uddc4\ufe0f Show / Hide System Tabs', menuFn_('toggleSystemTabVisibility')))
      .addSubMenu(ui.createMenu('\u23f0 Triggers')
        // Trigger Status moved into the Health panel (99zm) with the other
        // read-only checks; the four below all WRITE.
        .addItem('Check Triggers', menuFn_('writeTriggers'))
        // THE ESCAPE HATCH, OUT OF THE EDITOR. A multi-execution job whose run
        // was killed part-way leaves its state in flight, and everything gated
        // behind it declines for good — including the hourly syncs, if the job
        // was one that paused them. Standing it down was cancelBootstrapCalendars()
        // or cancelFormRebuildSweep() in the Apps Script editor, which is not
        // something a front desk can do. See 99g.
        .addItem('\ud83e\uddf9 Clear a Stuck Background Job', menuFn_('clearStuckBackgroundJobs'))
        .addSeparator()
        .addItem('Take Over Trigger Ownership', menuFn_('takeOverTriggerOwnership'))
        .addItem('Release My Triggers', menuFn_('releaseMyTriggers')))
      // THE READ-ONLY REPORTS MOVED INTO THE HEALTH PANEL (99zm), every one
      // of them, each run on demand from its own button — fifteen alerts in a
      // submenu became fifteen sections of one sidebar. What stays here is
      // what WRITES: the digest SENDS, the reset forgets. The panel is listed
      // first so somebody who still looks for "Reports" here finds them; it is
      // the one item deliberately on two menus (Coordinator has it too).
      .addSubMenu(ui.createMenu('\ud83d\udcc4 Reports')
        .addItem('\ud83e\ude7a Health Panel (every read-only report)\u2026', menuFn_('showHealthPanel'))
        .addSeparator()
        // Sends, so not read-only. It sends what is waiting NOW, including
        // today so far, and does not disturb tomorrow's 10am send.
        .addItem('\ud83d\udce8 Send the Office Digest Now', menuFn_('sendOfficeDigestNow'))
        // The report itself is Health ▸ Menu Usage (99r). The reset asks first.
        .addItem('Reset Menu Usage Counts\u2026', menuFn_('resetMenuUsage')))
      .addSeparator()
      // EVERYTHING IRREVERSIBLE, BEHIND ONE DOOR THAT SAYS SO. These used to
      // sit interleaved with the repairs above \u2014 "Delete Registrations" was
      // one slot from "Rewrite Event Links", and the two form rebuilds were
      // adjacent with only their wording to tell the safe one from the one
      // that reissues every link in the building.
      .addSubMenu(ui.createMenu('\u26a0\ufe0f Destructive \u2014 read the prompt')
        // Directly above its destructive twin on purpose: this is the one to
        // pick once links are out in the world, and the pairing is the only
        // place the difference between them is visible at a glance.
        .addItem('\ud83e\ude79 Rebuild Forms In Place (keeps links)\u2026', menuFn_('rebuildAllFormsInPlace'))
        .addItem('\ud83d\udca3 Destroy & Rebuild Forms\u2026', menuFn_('destroyAndRebuildAllForms'))
        .addSeparator()
        .addItem('\ud83d\uddd1\ufe0f Delete Registrations\u2026', menuFn_('showDeleteRegistrationsDialog'))
        // Takes every session row off a calendar this workbook no longer
        // reads. Registrants go to Triage rather than being deleted and no
        // form is touched, but a whole location can leave the table in one
        // press \u2014 which is what puts it here. Read the report first. See 84.
        .addItem('\ud83e\uddf9 Remove Leftover Calendar Rows\u2026', menuFn_('removeOrphanedSessionRows'))
        // Gentler than the item above and here for the company it keeps: it
        // removes rows only where another row already carries the same
        // Event_ID, merges what each held onto the one that stays, and moves
        // nobody to Triage — the surviving row keeps the Event_ID every
        // registration is attached to. See 99l.
        .addItem('\ud83e\uddf9 Remove Duplicate Session Rows\u2026', menuFn_('removeDuplicateSessionRows'))
        // Removes only ledger entries that provably change nothing (the replay
        // is checked identical with and without them) and archives them to
        // Drive first. Asks first. See 99za.
        .addItem('\ud83e\uddf9 Compact the Registration Ledger\u2026', menuFn_('compactRegistrationLedger'))
        .addSeparator()
        // THE UNDO FOR THE WHOLE INVITATION CHANNEL. Its sibling in One-Time
        // Jobs takes the OFFICE off; this takes everybody off, which is why it
        // is behind this door instead. It asks first and it is re-runnable.
        // See section 5d.
        .addItem('\ud83d\udcc5 Remove ALL Calendar Invitations\u2026', menuFn_('removeAllCalendarInvitesFromEvents'))
        .addItem('\u21a9\ufe0f Start the Invitation Removal Over', menuFn_('resetRemoveAllCalendarInvitesSweep')));
}

/**
 * Menu entry: put the Regular_Needs tab in front, building it first if this
 * workbook predates it.
 *
 * A tab is the right editor for these — there are tens of them, they are
 * edited in batches, and a dialog listing every standing need in the building
 * would be a worse spreadsheet. Quick Mark's own need form is for the other
 * case: one need, about the person standing at the desk right now.
 */
function openRegularNeedsTab() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_NAMES.REGULAR_NEEDS);
  if (!sheet || sheet.getLastRow() < MEMORY_TAB_HEADER_ROW) {
    renderRegularNeedsSheet(sheet ? null : []);
    sheet = ss.getSheetByName(SHEET_NAMES.REGULAR_NEEDS);
  }
  if (!sheet) return;
  ss.setActiveSheet(sheet);
  toastIfPossible('🔔 Regular Needs — one row per standing fact. Quick Mark reads it as names are picked.');
}

// APP_MENU_NAME, and the three menu names it now stands for, live with the
// role table in 99zma.

/**
 * "🔧 Admin Tools (sign-in check)…" — on Coordinator for a viewer the role
 * table (99zma) keeps Admin from. onOpen() is a SIMPLE trigger and often
 * cannot see the account; a menu CLICK always runs fully authorized, so this
 * resolves the role again and, for an admin (or an account that still cannot
 * be identified — never hide repair tools from the one person who can run
 * them), rebuilds every menu WITH Admin. Google replaces a menu of the same
 * name, so nothing is doubled; the rebuild lasts until the next reload.
 *
 * Anybody else is told who the admins are and where the reports and the
 * Form & Link Doctor are for them: the Health panel.
 */
function showAdminMenu() {
  const role = resolveMenuRole();
  if (!menuRoleSees(role, 'admin')) {
    const message = `The ${ADMIN_MENU_NAME} menu is for: ${menuAdminEmails_().join(', ') || '(nobody listed)'}. ` +
      `You are signed in as ${menuViewerEmail_()}.\n\n` +
      `Every read-only report, the Form & Link Doctor and "Clear a Stuck Background Job" are on ` +
      `${COORDINATOR_MENU_NAME} \u25b8 Health Panel for everyone. An address added to Config's ` +
      `Admin Notification Emails table sees the Admin menu from its next reload.`;
    log(`showAdminMenu: ${message}`);
    const ui = tryGetUi_();
    if (ui) ui.alert('Admin Tools', message, ui.ButtonSet.OK);
    else toastIfPossible(message);
    return;
  }
  buildAppMenu(SpreadsheetApp.getUi(), true, role);
  toastIfPossible(`The "${ADMIN_MENU_NAME}" menu is on the toolbar now \u2705`);
}

/**
 * Full setup from nothing. The calendar half runs as a sliced bootstrap
 * rather than a single syncCalendars(), because on a real calendar the first
 * import is far too much work for one execution — see section 4b.
 * bootstrapCalendars() returns as soon as its first slice is done and
 * finishes itself in the background, restoring every trigger (including the
 * hourly registration sync, which then imports any existing responses).
 */
function initializeAndSyncAll() {
  // Checked here too, not just inside initSheet()/bootstrapCalendars(): both
  // of those would otherwise fire their OWN rejection back to back, and the
  // log line after them ("setup done...") would run regardless and lie.
  if (!requireAuthorizedAdmin('Initialize + Sync Everything')) return;
  initSheet();
  bootstrapCalendars();
  log('initializeAndSyncAll: setup done; the calendar import continues in the background.');
}

/**
 * Ensures the triggers this project depends on exist, WITH NO DUPLICATES —
 *  - Two time-driven triggers (daily calendar sync, hourly registration sync)
 *  - One calendar-update trigger per calendar in CALENDAR_MAP, so an edit
 *    made directly on a calendar kicks off onCalendarChange() (which now
 *    does a cheap incremental check before deciding whether a full
 *    syncCalendars() is actually warranted — see section 3b).
 *
 * A FULL RESET, not an add-if-missing: every trigger for a handler this
 * project manages is deleted first, then exactly the intended set is
 * created. See resetTriggersForHandler(). This is what makes it safe to
 * press "Check Triggers" as often as you like — it can never leave two
 * copies of the same trigger both firing, however many were sitting there
 * before, and whatever left them there.
 *
 * THE ONE THING THIS CANNOT FIX: Apps Script installable triggers are
 * private to the Google account that created them — ScriptApp.getProjectTriggers()
 * only ever returns the triggers the CURRENTLY RUNNING account can see, never
 * another account's. If two different people have each run "Check Triggers"
 * / initSheet() / Import Everything on this project from their own Google
 * logins, each created their OWN calendar-edit triggers, invisible to each
 * other — so both fire on every calendar edit, independently, forever,
 * and no run of this function (from either account) can see or remove the
 * other's copies. That is what actually caused the extra calendar triggers
 * this comment is here because of.
 *   FIX: only ever run setup/trigger functions (this one, initSheet(),
 *   bootstrapCalendars(), the "Check Triggers"/"Import Everything" menu
 *   items) from ONE Google account — ideally whichever one owns the
 *   spreadsheet. To find and remove another account's leftover triggers,
 *   open the Apps Script editor's Triggers page (clock icon in the left
 *   sidebar) — unlike the API, that page lists every trigger on the
 *   project regardless of which account created it, with a "Created by"
 *   column, and anyone with edit access can delete from there.
 *
 * DECLINES while a bootstrap import is in flight, because that import
 * deliberately took these triggers down (see pauseAutomationForBootstrap()).
 * This is the guard that matters: the pause is only as good as the places
 * that can undo it, and "Check Triggers" — pressed by someone watching a long
 * import and wondering why nothing is scheduled — is exactly the reflex that
 * would put a hundred queued calendar edits back in play mid-run. Only
 * finishBootstrap() passes force, restoring everything when the import is
 * genuinely done.
 */
function writeTriggers(force, takingOwnership) {
  if (!requireAuthorizedAdmin('Check Triggers')) return;
  if (!force && isBootstrapActive()) {
    const message = `Triggers stay paused until the large-setup import or forms-rebuild sweep finishes — it restores them itself.`;
    log(`writeTriggers: ${message}`);
    toastIfPossible(message);
    return;
  }
  // `force` is only ever passed by finishBootstrap()/cancelBootstrapCalendars(),
  // which are RESTORING triggers they themselves removed. Those must never be
  // blocked by the ownership check: refusing there would leave the project
  // with no automation at all, which is a far worse failure than a duplicate
  // set, and it would happen precisely when someone is least likely to notice.
  // bootstrapCalendars() carries the ownership check instead, so a non-owner
  // cannot get into that state to begin with.
  if (!force && !takingOwnership && !requireTriggerOwnership()) return;

  let removed = 0;
  removed += resetTriggersForHandler('syncCalendars', () =>
    ScriptApp.newTrigger('syncCalendars').timeBased().everyDays(1).atHour(5).create());
  // RETIRED JOBS: their triggers are removed, never recreated (the 6am
  // sign-in sheet job, Nov 25 2026). See retireRetiredSignInSheetState_().
  removed += deleteRetiredTriggers_();
  // Fires hourly but IMPORTS every REGISTRATION_SYNC_EVERY_HOURS — see
  // registrationSyncDueFromTrigger_() in 27. everyHours() takes 1, 2, 4, 6, 8
  // or 12 and nothing else, so three hours cannot be a trigger of its own.
  removed += resetTriggersForHandler('syncRegistrations', () =>
    ScriptApp.newTrigger('syncRegistrations').timeBased().everyHours(1).create());
  // THE DOOR'S QUEUE, drained every five minutes. Check-in marks are written
  // to a queue rather than to the sheet so that a tap at the desk never waits
  // for the workbook (section 16c); this is what carries them across. Five
  // minutes rather than one because nothing reads attendance in real time, and
  // the desk's own roster loads flush it sooner anyway.
  removed += resetTriggersForHandler('flushCheckInQueueTrigger', () =>
    ScriptApp.newTrigger('flushCheckInQueueTrigger').timeBased().everyMinutes(5).create());
  // THE MONTH JUST ENDED, WRITTEN DOWN. Metrics is the one tab that is a
  // record rather than a projection (see 83_monthly_metrics.gs): a month has
  // to be counted while its rows are still in the workbook, because a
  // year-over-year comparison outlives them. The 2nd rather than the 1st so a
  // registration marked the morning after a month-end session is already in;
  // 4am for the same reason every other nightly job runs then.
  removed += resetTriggersForHandler('captureMonthlyMetricsTrigger', () =>
    ScriptApp.newTrigger('captureMonthlyMetricsTrigger')
      .timeBased().onMonthDay(2).atHour(4).create());
  // THE NHSC METRICS FILE, rewritten nightly at 2am (99zzo): a separate
  // spreadsheet, one header row per tab, for people and for Looker Studio.
  // Only reads the workbook. Before the 3am checkpoint, after the evening's
  // desk marks are in.
  removed += resetTriggersForHandler(METRICS_FILE_HANDLER, () =>
    ScriptApp.newTrigger(METRICS_FILE_HANDLER)
      .timeBased().everyDays(1).atHour(METRICS_FILE_HOUR).create());
  // ONE EMAIL A DAY FOR THE OFFICE, at OFFICE_DIGEST_HOUR. Everything the
  // workbook would have mailed the office is spooled as it happens and sent
  // here in one message covering YESTERDAY — a closed day, so an entry written
  // at 09:59 is never split across two digests (see 88_office_daily_digest.gs).
  // Ten rather than the small hours because it is read at a desk, in the
  // morning, by somebody who is about to act on it.
  removed += resetTriggersForHandler('sendOfficeDailyDigest', () =>
    ScriptApp.newTrigger('sendOfficeDailyDigest')
      .timeBased().everyDays(1).atHour(OFFICE_DIGEST_HOUR).create());
  // THE NIGHTLY LEDGER CHECKPOINT (99zq), plus ageing out the old registrant
  // CSVs. The handler is still called snapshotRegistrantsDaily because that is
  // the installed trigger's name, but since Nov 25 2026 it writes no CSV: the
  // ledger (99k) is the history. 3am, ahead of every other nightly job.
  removed += resetTriggersForHandler('snapshotRegistrantsDaily', () =>
    ScriptApp.newTrigger('snapshotRegistrantsDaily')
      .timeBased().everyDays(1).atHour(3).create());
  // EMAIL GROUPS, ONCE A DAY and never hourly (99zzh): a Google Group is mail
  // people receive, and a membership that flickered with every sync would be
  // worse than one a day late. Does nothing until Set Up Email Groups has run.
  removed += resetTriggersForHandler(EMAIL_GROUPS_DAILY_HANDLER, () =>
    ScriptApp.newTrigger(EMAIL_GROUPS_DAILY_HANDLER)
      .timeBased().everyDays(1).atHour(EMAIL_GROUPS_DAILY_HOUR).create());
  // THE PUBLIC PAGES' SNAPSHOT, built ahead of anybody asking (99y). The two
  // embedded pages on the website read what this stores rather than the
  // session tab, which is what makes them open instantly. Read-only.
  removed += resetTriggersForHandler(PUBLIC_SNAPSHOT_TRIGGER_HANDLER, createPublicSnapshotTrigger_);
  // The one trigger here that is not a schedule. An installable onEdit is the
  // only execution in this project that sees a cell edit AND is allowed to
  // write to a calendar, which is what makes ticking Club / No_Registration a
  // one-step action instead of a tick plus two menu items — see
  // onProgramFlagEditInstallable(). Without it everything still works; it just
  // waits for the next sync.
  removed += resetTriggersForHandler('onProgramFlagEditInstallable', () =>
    ScriptApp.newTrigger('onProgramFlagEditInstallable')
      .forSpreadsheet(SpreadsheetApp.getActiveSpreadsheet()).onEdit().create());

  // Built here, while there is authorization to spare, so the simple onEdit
  // that needs it never has to create a tab mid-edit.
  getPendingFlagSheet(true);

  // THE INSTANT IMPORT'S SUBMIT TRIGGER, only while that switch is on (99zr).
  removed += writeSharedResponseTriggerIfOn_();

  const calendarResult = writeCalendarChangeTriggers(true); // the bootstrap check above already ran
  removed += calendarResult.removed;

  // Claimed only after the rebuild actually succeeded, so the recorded owner
  // is always an account that demonstrably holds a live set.
  claimTriggerOwnership(getCurrentUserEmail());

  const message = removed > 0
    ? `Triggers rebuilt ✅ (cleared ${removed} duplicate/stale one(s) under this account — see the log if more keep appearing)`
    : `All triggers verified — 1 daily calendar sync, 1 hourly (imports every ${REGISTRATION_SYNC_EVERY_HOURS} hours), 1 monthly metrics, 1 nightly Metrics file, 1 check-in flush, ` +
      `${calendarResult.created} calendar-edit ✅`;
  toastIfPossible(message); // also called from a trigger run, where there's no UI
  log(`writeTriggers complete: ${message}`);
}

/**
 * Blocks trigger creation from any account except the recorded owner.
 *
 * THIS IS THE CAUSE FIX for the duplicate-trigger problem, one level below
 * the admin gate. AUTHORIZED_ADMIN_EMAILS holds more than one account by
 * design — but two admins are exactly enough to reproduce the bug, because
 * each one's "Check Triggers" click builds a set the other cannot see or
 * delete. resetTriggersForHandler() cleans up duplicates WITHIN an account;
 * nothing can clean up across accounts. So the only real fix is to stop the
 * second set from being created at all.
 *
 * Passes when no owner is recorded yet (first run claims it), and when the
 * current account IS the owner. Otherwise refuses and names the owner —
 * the point being that someone who cannot see the triggers at least learns
 * who to ask, which a bare "triggers already exist" boolean could not tell
 * them.
 */
function requireTriggerOwnership() {
  const owner = getTriggerOwner();
  if (!owner) return true; // unclaimed — whoever rebuilds first becomes the owner
  const me = getCurrentUserEmail();
  if (me && me === owner) return true;

  const verifiedAt = getTriggersVerifiedAt();
  const when = verifiedAt ? ` (last rebuilt ${verifiedAt})` : '';
  const message = `⛔ This project's triggers are owned by ${owner}${when}. ` +
    `Rebuilding them from ${me || 'an unidentified account'} would create a SECOND set that neither account ` +
    `can see or delete — which is the exact problem this check exists to prevent. ` +
    `Ask ${owner} to run it, or use Admin → Take Over Trigger Ownership if that account is gone.`;
  log(message);
  toastIfPossible(message);
  return false;
}

/**
 * Deliberately moves trigger ownership to the current account.
 *
 * The honest part of this, and why it prompts rather than just doing it:
 * this CANNOT delete the previous owner's triggers. Nothing can, from here.
 * All it does is build this account's set and update the claim — so on its
 * own it makes the duplicate problem WORSE, not better, unless the previous
 * owner's set is genuinely gone (account deleted, triggers already removed)
 * or is cleaned up by hand afterwards.
 *
 * So the prompt says exactly that, and the success message ends with the
 * manual step rather than implying the job is finished.
 */
function takeOverTriggerOwnership() {
  if (!requireAuthorizedAdmin('Take Over Trigger Ownership')) return;

  const owner = getTriggerOwner();
  const me = getCurrentUserEmail();
  if (owner && me && owner === me) {
    toastIfPossible(`You already own this project's triggers (${me}) — use "Check Triggers" to rebuild them.`);
    return;
  }

  const detail = owner
    ? `Triggers are currently owned by ${owner}.\n\n` +
      `IMPORTANT: this cannot delete ${owner}'s triggers — Apps Script does not allow one account to remove ` +
      `another's, which is the whole reason duplicates are possible. Taking over builds YOUR set and records ` +
      `you as the owner. If ${owner}'s triggers still exist, BOTH sets will fire until someone deletes theirs ` +
      `from the Apps Script editor's Triggers page (clock icon → "Created by" column).\n\n` +
      `Only do this if ${owner} is gone or has already removed theirs.`
    : `No owner is recorded yet. This will build the triggers under ${me || 'this account'} and record it as the owner.`;

  if (!confirmConsequentialAction('Take over trigger ownership?', detail, false)) return;

  writeTriggers(false, true);
  const followUp = owner
    ? `Ownership moved to ${me} ✅ — now check the Apps Script editor's Triggers page and delete anything still listed under ${owner}.`
    : `Trigger ownership recorded as ${me} ✅`;
  toastIfPossible(followUp);
  log(followUp);
}

/**
 * The one useful thing a NON-owner account can do about triggers it holds:
 * remove its own. Ungated beyond the admin check on purpose — telling a
 * second admin "you have a duplicate set" while denying them the ability to
 * clear it would leave them stuck waiting on the owner for a mess only they
 * can clean up.
 */
function releaseMyTriggers() {
  if (!requireAuthorizedAdmin('Release My Triggers')) return;

  const me = getCurrentUserEmail();
  const mine = ScriptApp.getProjectTriggers()
    .filter(t => EXPECTED_TRIGGER_HANDLERS.indexOf(t.getHandlerFunction()) !== -1);

  if (mine.length === 0) {
    toastIfPossible(`No managed triggers exist under ${me || 'this account'} — nothing to release.`);
    return;
  }

  const owner = getTriggerOwner();
  const ownerWarning = owner && me && owner === me
    ? `\n\nNOTE: you are the RECORDED OWNER. Releasing leaves this project with no scheduled syncing at all ` +
      `until someone runs "Check Triggers" again.`
    : '';

  if (!confirmConsequentialAction('Release your triggers?',
    `This deletes the ${mine.length} managed trigger(s) created by ${me || 'this account'}. ` +
    `Triggers belonging to other accounts are unaffected — this cannot see or touch those.${ownerWarning}`, false)) {
    return;
  }

  mine.forEach(t => ScriptApp.deleteTrigger(t));
  clearHandlerAttributionForCurrentUser();
  const message = `Released ${mine.length} trigger(s) held by ${me} ✅`;
  log(message);
  toastIfPossible(message);
}




// ---------------------------------------------------------------------------
// RETIRED JOBS (Nov 25 2026).
//
// The printed / live-Doc sign-in sheets were retired ("kill sign in sheets all
// together"). Their 6am trigger is still installed on the live workbook, and a
// trigger whose handler no longer exists fails every morning and mails the
// owner about it. So the handler stays as a stub that removes its own trigger,
// writeTriggers() deletes it, and the hourly sync deletes it too — whichever
// runs first. The old registry property goes in the same pass.
// ---------------------------------------------------------------------------

/** Deletes every trigger this account holds for a RETIRED_TRIGGER_HANDLERS handler. Returns the count. Never throws. */
function deleteRetiredTriggers_() {
  let removed = 0;
  try {
    ScriptApp.getProjectTriggers()
      .filter(t => RETIRED_TRIGGER_HANDLERS.indexOf(t.getHandlerFunction()) !== -1)
      .forEach(t => { ScriptApp.deleteTrigger(t); removed++; });
    if (removed > 0) log(`Removed ${removed} trigger(s) for retired jobs (${RETIRED_TRIGGER_HANDLERS.join(', ')}).`);
  } catch (err) {
    log(`ℹ️ Could not remove the retired jobs' triggers (${err}).`);
  }
  return removed;
}

/** The hourly sync's sweep: retired triggers and the sign-in registry property. Never throws. */
function retireRetiredSignInSheetState_() {
  deleteRetiredTriggers_();
  try {
    const props = PropertiesService.getScriptProperties();
    if (props.getProperty(RETIRED_SIGN_IN_SHEET_REGISTRY_PROP_KEY) !== null) {
      props.deleteProperty(RETIRED_SIGN_IN_SHEET_REGISTRY_PROP_KEY);
      log('Cleared the retired sign-in sheet registry.');
    }
  } catch (err) { /* the next sync tries again */ }
}

/** The retired 6am job's handler, kept so its leftover trigger removes itself instead of failing. */
function autoCreateTodaysSignInSheets() {
  retireRetiredSignInSheetState_();
}
