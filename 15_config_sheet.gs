// ============================================================================
// 2b. CONFIG SHEET (Meal Buffers, Order Ahead, Catering Policy, Automation — see CONFIG_LAYOUT above)
// ============================================================================

function buildConfigSheet(ss) {
  let sheet = ss.getSheetByName(SHEET_NAMES.CONFIG);
  const isCurrentLayout = sheet && sheet.getRange(1, 1).getValue() === CONFIG_LAYOUT.MEAL_BUFFERS.title;

  if (sheet && !isCurrentLayout && sheet.getLastRow() > 0) {
    const backupName = `Config_OLD_${Utilities.formatDate(new Date(), TIMEZONE, 'yyyyMMdd_HHmmss')}`;
    sheet.setName(backupName);
    log(`⚠️ Existing Config tab used an older layout — renamed to "${backupName}". ` +
      `Lunch Menu rows now belong on the "${SHEET_NAMES.LUNCH_SCHEDULE}" tab (by date AND location), ` +
      `and Form Footer Notes are hardcoded in FORM_FOOTER_BY_LOCATION — please migrate anything you still need.`);
    sheet = null;
  }
  if (!sheet) sheet = ss.insertSheet(SHEET_NAMES.CONFIG);

  writeConfigStructure(sheet);
  styleConfigSheet(sheet);
  return sheet;
}

/** The rightmost column any Config section occupies. */
function configLastColumn() {
  return Math.max(...Object.values(CONFIG_LAYOUT).map(s => s.startCol + s.headers.length - 1));
}

function writeConfigStructure(sheet) {
  // BEFORE anything is written: a section past the grid's edge is not a
  // cosmetic problem, it is a throw. Every Config tab built before the Admin
  // Notification Emails table ends at column 25, a new sheet has 26, and the
  // table wants 27-32 — so the room is asked for first, on every rebuild,
  // rather than the whole tab failing to draw on the one that needs it.
  ensureSheetColumns(sheet, configLastColumn());

  Object.values(CONFIG_LAYOUT).forEach(section => {
    const span = section.headers.length;
    // Config's banners DO stay merged: unlike every other tab's, these sit
    // side by side across the row (one per settings block, each spanning only
    // its own columns), so the merge is what visually bounds each block — and
    // Config never freezes columns, so there is nothing for it to conflict
    // with. Left-aligned and on the shared scale, to match the other tabs.
    const bannerRange = sheet.getRange(1, section.startCol, 1, span);
    try { bannerRange.breakApart(); } catch (err) { /* not previously merged */ }
    bannerRange.merge()
      .setValue(section.title)
      .setFontSize(TYPO.BANNER.size)
      .setFontWeight(TYPO.BANNER.weight)
      .setFontColor(TYPO.BANNER.color)
      .setBackground(TYPO.BANNER.background)
      .setHorizontalAlignment('left')
      .setVerticalAlignment('middle')
      .setWrapStrategy(SpreadsheetApp.WrapStrategy.CLIP);

    sheet.getRange(CONFIG_HEADER_ROW, section.startCol, 1, span)
      .setValues([section.headers])
      .setFontSize(TYPO.COLUMN_HEADER.size)
      .setFontWeight(TYPO.COLUMN_HEADER.weight)
      .setBackground(TYPO.COLUMN_HEADER.background)
      .setFontColor(TYPO.COLUMN_HEADER.color);
  });
  freezeRowsSafely(sheet, CONFIG_HEADER_ROW);
}

function styleConfigSheet(sheet) {
  applyZebraStripingBanding(sheet, CONFIG_DATA_START_ROW);
  autosizeColumns(sheet, { force: true, minCols: configLastColumn() });

  const bufferSection = CONFIG_LAYOUT.MEAL_BUFFERS;
  const validationRows = MEAL_BUFFER_LOCATIONS.length * CATERED_LUNCH_TYPES.length; // exactly the fixed Location x Hot/Cold combos

  applyValueListValidationBounded(sheet, bufferSection.startCol, MEAL_BUFFER_LOCATIONS, CONFIG_DATA_START_ROW, validationRows);
  applyValueListValidationBounded(sheet, bufferSection.startCol + 1, CATERED_LUNCH_TYPES, CONFIG_DATA_START_ROW, validationRows);

  // One policy row per location, so the dropdowns are bounded the same way.
  const policySection = CONFIG_LAYOUT.CATERING_POLICY;
  const policyRows = Math.max(Object.keys(CALENDAR_MAP).length, 1);
  applyValueListValidationBounded(sheet, policySection.startCol, Object.values(CALENDAR_MAP), CONFIG_DATA_START_ROW, policyRows);
  applyValueListValidationBounded(sheet, policySection.startCol + 1, CATERING_POLICY_OPTIONS, CONFIG_DATA_START_ROW, policyRows);

  applyValueListValidationBounded(sheet, CONFIG_LAYOUT.LINK_DISPLAY.startCol,
    LINK_DISPLAY_OPTION_LIST, CONFIG_DATA_START_ROW, 1);
  applyValueListValidationBounded(sheet, CONFIG_LAYOUT.CALENDAR_INVITES.startCol,
    CALENDAR_INVITE_OPTION_LIST, CONFIG_DATA_START_ROW, 1);

  // Automation_Enabled is a two-value dropdown so the kill switch can never
  // be half-set by a typo — "no", "NO", "nope" and "off" are not the same
  // thing to isAutomationEnabled(), and only one of them stops anything.
  const automationSection = CONFIG_LAYOUT.AUTOMATION;
  applyValueListValidationBounded(sheet, automationSection.startCol, AUTOMATION_ENABLED_OPTIONS, CONFIG_DATA_START_ROW, 1);

  // The rolling horizon is a closed list for the same reason the two switches
  // around it are: this one cell decides what the whole public may sign up
  // for, and "3 mo" typed into it reads as no rolling horizon at all. Blank is
  // still allowed and still means "use the date beside me".
  applyValueListValidationBounded(sheet, CONFIG_LAYOUT.REGISTRATION_HORIZON.startCol + 1,
    REGISTRATION_HORIZON_MONTH_OPTIONS, CONFIG_DATA_START_ROW, 1);

  // Same two-value dropdown, same reason: "paused", "off" and "hold" are not
  // the same thing to isOutboundMailPaused(), and none of them stops anything.
  applyValueListValidationBounded(sheet, CONFIG_LAYOUT.OUTBOUND_MAIL.startCol,
    OUTBOUND_MAIL_PAUSE_OPTIONS, CONFIG_DATA_START_ROW, 1);
  applyValueListValidationBounded(sheet, CONFIG_LAYOUT.TEST_MAIL.startCol,
    NOTIFICATION_TEST_MODE_OPTIONS, CONFIG_DATA_START_ROW, 1);
  applyValueListValidationBounded(sheet, CONFIG_LAYOUT.SYSTEM_TABS.startCol,
    SYSTEM_TABS_HIDE_OPTIONS, CONFIG_DATA_START_ROW, 1);
  applyValueListValidationBounded(sheet, CONFIG_LAYOUT.SERIES_WEEK_LABELS.startCol,
    SERIES_WEEK_NUMBERING_OPTIONS, CONFIG_DATA_START_ROW, 1);

  // Who is copied on what: a tick box per category, bounded to the rows the
  // table actually has, so the columns below it stay clean.
  const adminSection = CONFIG_LAYOUT.ADMIN_NOTIFICATIONS;
  ADMIN_NOTIFICATION_CATEGORIES.forEach(category =>
    applyCheckboxValidationBounded(sheet, adminSection.startCol + category.offset,
      CONFIG_DATA_START_ROW, ADMIN_NOTIFICATION_MAX_ROWS));

  seedMealBufferRows(sheet);
  seedOrderAheadRow(sheet);
  seedAdminNotificationEmailsTable(sheet);
  // After the seed, so the notes above are on the cells the carried-across
  // addresses land in, and before anything reads them back.
  migrateLegacyAdminNotificationColumns(sheet);
  seedCateringPolicyRows(sheet);
  seedLinkDisplayRow(sheet);
  seedAutomationRow(sheet);
  seedCalendarInviteRow(sheet);
  seedRegistrationHorizonRow(sheet);
  seedMembershipFormRow(sheet);
  seedOutboundMailRow(sheet);
  seedSeriesDetectionRow(sheet);
  seedSyncBudgetRow(sheet);
  seedNotificationTestModeRow(sheet);
  seedSystemTabsRow(sheet);
  seedSeriesWeekLabelsRow(sheet);
  invalidateConfigCaches(); // the seeds above may have just written cells the caches were built from
}

/** Pre-fills the fixed Location x Hot/Cold combinations if they aren't already present. Never overwrites an existing combo's row. */
function seedMealBufferRows(sheet) {
  const section = CONFIG_LAYOUT.MEAL_BUFFERS;
  // Scanned across the sheet's full current height so an existing combo
  // sitting past this section's own data (because some OTHER section is
  // currently taller) is still found — see the startRow comment below for
  // why that same wide scan must NOT be used to decide where to append.
  const sheetLastRow = sheet.getLastRow();
  const existingCombos = new Set();
  if (sheetLastRow >= CONFIG_DATA_START_ROW) {
    const existing = sheet.getRange(CONFIG_DATA_START_ROW, section.startCol, sheetLastRow - CONFIG_DATA_START_ROW + 1, 2).getValues();
    existing.forEach(([loc, type]) => { if (loc && type) existingCombos.add(`${loc}|${type}`); });
  }

  const rowsToAdd = [];
  MEAL_BUFFER_LOCATIONS.forEach(loc => {
    CATERED_LUNCH_TYPES.forEach(type => {
      if (!existingCombos.has(`${loc}|${type}`)) {
        rowsToAdd.push([loc, type, DEFAULT_MEAL_BUFFERS.standardBufferAmount, DEFAULT_MEAL_BUFFERS.testerBufferAmount]);
      }
    });
  });
  if (rowsToAdd.length === 0) return;

  // Deliberately NOT sheet.getLastRow(): that's the tallest column on the
  // WHOLE sheet, not this section's own. Once any other Config section is
  // taller than this one, appending at sheetLastRow + 1 pushes these rows
  // down into that other section's column range instead of stacking under
  // this section's own existing rows. existingCombos.size IS this section's
  // own row count (it counts real Location+Type rows already present), so
  // it's what "the next empty row in THIS column" actually means.
  const startRow = CONFIG_DATA_START_ROW + existingCombos.size;
  sheet.getRange(startRow, section.startCol, rowsToAdd.length, section.headers.length).setValues(rowsToAdd);
  log(`Seeded ${rowsToAdd.length} Meal Buffer Amounts row(s) on "${SHEET_NAMES.CONFIG}".`);
}

/**
 * How long a bounded recurrence may be and still be read as a series.
 *
 * A NUMBER RATHER THAN A TICK BOX, because the two answers this setting has to
 * give are "twelve" and "none". Nought turns the recognition off altogether —
 * which is the honest way to say "we would rather type the tag ourselves" —
 * and any other number is where a centre draws the line between a course and a
 * standing class entered with an end date on it. See
 * 95_recurring_series_detection.gs for what the number is compared against.
 */
function seedSeriesDetectionRow(sheet) {
  const section = CONFIG_LAYOUT.SERIES_DETECTION;
  const cell = sheet.getRange(CONFIG_DATA_START_ROW, section.startCol);
  if (cell.getValue() !== '') return;
  cell.setValue(DEFAULT_GROUP_SERIES_UP_TO);
  cell.setNote(
    'A calendar event that repeats and ENDS \u2014 "ends after N times", or an end date \u2014 is read as a '
    + 'series and put on ONE registration form, instead of a fresh form each month.\n\n'
    + 'This is the longest run that counts. A recurrence longer than this is a standing program and keeps '
    + 'its monthly forms.\n\n'
    + 'Set it to 0 to turn the recognition off and tag series by hand.\n\n'
    + 'A [Grouped] or [Regular] typed into an event description always wins over this.');
  log(`Seeded ${CONFIG_LAYOUT.SERIES_DETECTION.title} (${DEFAULT_GROUP_SERIES_UP_TO}) on "${SHEET_NAMES.CONFIG}".`);
}

/**
 * HOW LONG ONE SLICE OF A SYNC MAY WORK FOR, in minutes.
 *
 * Apps Script kills an execution at a fixed ceiling with no warning, no
 * exception and no `finally` — six minutes on a consumer account, thirty on
 * Google Workspace — and this workbook cannot ask which one it is running
 * under. So it is stated here, and the registration sync stops a few minutes
 * short of it and hands the rest to a follow-up trigger
 * (98_registration_sync_slices.gs) instead of being cut off mid-write.
 *
 * The default leaves five minutes of headroom under the thirty-minute ceiling.
 * A workbook on a consumer account should say 4.
 */
function seedSyncBudgetRow(sheet) {
  const section = CONFIG_LAYOUT.SYNC_BUDGET;
  const cell = sheet.getRange(CONFIG_DATA_START_ROW, section.startCol);
  if (cell.getValue() !== '') return;
  cell.setValue(DEFAULT_SYNC_BUDGET_MINUTES);
  cell.setNote(
    'How long one run of the registration sync may work before it stops cleanly and hands the rest to a '
    + 'follow-up run a minute later. Nothing is skipped — the follow-up picks up exactly where this one '
    + 'stopped, and keeps going until the whole sync is done.\n\n'
    + 'Set it a few minutes BELOW whatever Google allows this account per run: 30 minutes on a Google '
    + 'Workspace account (so 25 here, the default), 6 minutes on an ordinary gmail.com one (so 4).\n\n'
    + 'Too high and a run is killed part-way instead of stopping tidily. Too low and an ordinary sync is '
    + 'split across more runs than it needs.');
  log(`Seeded ${CONFIG_LAYOUT.SYNC_BUDGET.title} (${DEFAULT_SYNC_BUDGET_MINUTES} minutes) on "${SHEET_NAMES.CONFIG}".`);
}

/**
 * The Config cell above as milliseconds, memoized for the execution.
 *
 * Falls back to DEFAULT_SYNC_BUDGET_MINUTES whenever the cell is blank, is not
 * a number, or is outside the range a budget can sensibly take — a zero or a
 * negative would mean "stop before starting", and an hour is past every
 * ceiling Apps Script has.
 */
function getSyncSliceBudgetMs() {
  if (__syncBudgetMinutesCache !== null) return __syncBudgetMinutesCache * 60 * 1000;
  let minutes = DEFAULT_SYNC_BUDGET_MINUTES;
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss ? ss.getSheetByName(SHEET_NAMES.CONFIG) : null;
    if (sheet) {
      const val = sheet.getRange(CONFIG_DATA_START_ROW, CONFIG_LAYOUT.SYNC_BUDGET.startCol).getValue();
      const num = Number(val);
      if (val !== '' && val !== null && !isNaN(num) &&
          num >= MIN_SYNC_BUDGET_MINUTES && num <= MAX_SYNC_BUDGET_MINUTES) {
        minutes = num;
      }
    }
  } catch (err) {
    // No spreadsheet, or no authorization to read one. The default is the answer.
  }
  __syncBudgetMinutesCache = minutes;
  return minutes * 60 * 1000;
}

/**
 * HOW LONG A SLICE MAY WORK IN THIS EXECUTION — the Config budget above, cut
 * to INTERACTIVE_SYNC_BUDGET_MINUTES when a PERSON started the run.
 *
 * Config's Sync_Minutes_Per_Run (25 by default) is sized for a TRIGGER, which
 * on Workspace may run thirty minutes. A run started from the menu is a user
 * execution, and Apps Script stops those at SIX — with "Exceeded maximum
 * execution time" on the person's screen and no `finally`. So every menu press
 * of a sync was a 25-minute slice in a 6-minute box: the budget never ran out
 * before the ceiling did, the hand-off that exists for exactly this never
 * fired, and the work after the kill silently did not happen (Caroline, Dec
 * 2026, on Update Everything Now). A press now works a few minutes and hands
 * the rest to a trigger, which has the room.
 *
 * "A person started it" is read as "there is a spreadsheet UI": getUi() throws
 * in every trigger and web-app execution. A false positive (an installable
 * edit trigger) only costs an earlier hand-off, never a kill.
 */
function getSyncSliceBudgetMsForThisRun() {
  const configured = getSyncSliceBudgetMs();
  if (!tryGetUi_()) return configured;
  return Math.min(configured, INTERACTIVE_SYNC_BUDGET_MINUTES * 60 * 1000);
}

function seedOrderAheadRow(sheet) {
  const section = CONFIG_LAYOUT.ORDER_AHEAD;
  const cell = sheet.getRange(CONFIG_DATA_START_ROW, section.startCol);
  if (cell.getValue() === '') {
    cell.setValue(DEFAULT_ORDER_AHEAD_DAYS);
    log(`Seeded default Order Ahead Time (${DEFAULT_ORDER_AHEAD_DAYS} days) on "${SHEET_NAMES.CONFIG}".`);
  }
}

/**
 * Writes one policy row per CALENDAR_MAP location, seeded from
 * DEFAULT_CATERING_POLICY_BY_LOCATION. Never overwrites a location that
 * already has a row — this is a setting staff own once it exists.
 */
function seedCateringPolicyRows(sheet) {
  const section = CONFIG_LAYOUT.CATERING_POLICY;
  const sheetLastRow = sheet.getLastRow(); // see seedMealBufferRows() for why this is scan-only, never append-math
  const existing = new Set();
  if (sheetLastRow >= CONFIG_DATA_START_ROW) {
    sheet.getRange(CONFIG_DATA_START_ROW, section.startCol, sheetLastRow - CONFIG_DATA_START_ROW + 1, 1)
      .getValues()
      .forEach(([loc]) => { const v = String(loc || '').trim(); if (v) existing.add(v); });
  }

  const rowsToAdd = Object.values(CALENDAR_MAP)
    .filter(loc => !existing.has(loc))
    .map(loc => [loc, DEFAULT_CATERING_POLICY_BY_LOCATION[loc] || FALLBACK_CATERING_POLICY]);
  if (rowsToAdd.length === 0) return;

  // existing.size IS this section's own row count so far — NOT
  // sheet.getLastRow(), which by the time this runs (fourth of four Config
  // seeds) reflects whichever section is tallest and would append these
  // rows into that section's row range instead of this one's. This is what
  // put "Lunch Service by Location" at rows 7-9 instead of 3-5 the first
  // time this ran, once Meal Buffer Amounts had already filled rows 3-6.
  const startRow = CONFIG_DATA_START_ROW + existing.size;
  sheet.getRange(startRow, section.startCol, rowsToAdd.length, section.headers.length).setValues(rowsToAdd);
  sheet.getRange(startRow, section.startCol + 1, rowsToAdd.length, 1).setNote(
    'Always = lunch unless a date is marked Not Serving.\n'
    + 'By exception = only dates with a Hot/Cold row on Lunch_Schedule.\n'
    + 'Never = no lunch at all; hidden from the lunch dashboard and not asked about on forms.');
  log(`Seeded ${rowsToAdd.length} Lunch Service by Location row(s) on "${SHEET_NAMES.CONFIG}".`);
}

/**
 * Annotates the Admin Notification Emails table and leaves every row BLANK on
 * purpose — an address nobody typed is an address nobody asked to hear from,
 * and guessing one (the current user's, say) would start mailing someone who
 * never asked for it. The notes are rewritten on every rebuild: they are the
 * whole explanation of what the four ticks do, and a rebuild is exactly when
 * somebody is most likely to be reading them.
 */
function seedAdminNotificationEmailsTable(sheet) {
  const section = CONFIG_LAYOUT.ADMIN_NOTIFICATIONS;
  sheet.getRange(CONFIG_DATA_START_ROW, section.startCol, ADMIN_NOTIFICATION_MAX_ROWS, 1).setNote(
    `Up to ${ADMIN_NOTIFICATION_MAX_ROWS} people in the office, one per row. Leave a row blank to skip `
    + 'it; an empty table means this system copies nobody.\n\n'
    + `Everyone here gets one email a day, at ${OFFICE_DIGEST_HOUR}:00, covering everything the workbook `
    + 'did the day before — ticked or not. The tick boxes beside each address are what STILL arrives as '
    + 'it happens; read their notes.\n\n'
    + 'Every address here is also made an editor of the program registrant sheets and forms this system '
    + 'shares out of the workbook, ticked or not — that is file access, not mail.');

  // WHAT THE TICKS MEAN SINCE THE DAILY DIGEST (see 88_office_daily_digest.gs).
  // Office mail is one message a day to EVERY address in this table, ticked or
  // not, so four of these five no longer route anything. They are kept rather
  // than removed because they still record who used to be copied on what, and
  // a column quietly deleted from a live Config tab is a question nobody can
  // answer afterwards. The notes say so plainly — a checkbox that does nothing
  // and does not admit it is worse than no checkbox at all.
  const digestNote = 'This is now part of the one office digest sent at '
    + OFFICE_DIGEST_HOUR + ':00 each morning, covering the previous day — and that goes to EVERY '
    + 'address in this table, ticked or not. The tick no longer decides who is copied; it is kept so '
    + 'the record of who used to be survives.\n\n';
  const noteByHeader = {
    Sync_Digest: 'WHAT STILL ARRIVES IMMEDIATELY: a fault somebody at the desk may need to act on '
      + 'within the hour — a Quick Mark that would not save, a door sign-in that did not complete. '
      + 'Everything else the sync notices (waitlisted registrants, forms that failed to open, triaged '
      + 'deleted events) waits for the ' + OFFICE_DIGEST_HOUR + ':00 digest.\n\n'
      + 'If nobody here is ticked, those urgent faults go to everyone in the table instead: a fault '
      + 'report is the one message an unticked box must not be able to silence.',
    Leader_Roster_Alerts: digestNote
      + 'One line per alert: which leader was written to, about which program, and how many changes.',
    Registrant_Reminders: digestNote
      + 'One line per reminder: who was reminded, about which session, and which reminder it was. The '
      + 'member is written to alone — no office address is on their copy.',
    Calendar_Invite_Guest: digestNote
      + 'One line per session whose guest list changed: who was invited, who came off, and that Google '
      + 'sent each of them the invitation itself. This person is NOT put on the events — that is what '
      + 'this used to do, and Admin \u25b8 Repair \u25b8 "Remove Office Guests from Calendar Events" '
      + 'takes them back off the ones they are still on.',
    Appointment_Requests: digestNote
      + 'One line per person filed onto the "' + SHEET_NAMES.ASSISTANCE_REQUESTS + '" tab: they asked '
      + 'for a personalized-assistance appointment and none of the times offered worked.'
  };
  ADMIN_NOTIFICATION_CATEGORIES.forEach(category => {
    sheet.getRange(CONFIG_DATA_START_ROW, section.startCol + category.offset, ADMIN_NOTIFICATION_MAX_ROWS, 1)
      .setNote(noteByHeader[category.header]);
  });
}

/**
 * What the two retired cells stand for in the table that replaced them, as
 * table rows: [Email, Sync_Digest, Leader_Roster_Alerts, Registrant_Reminders,
 * Calendar_Invite_Guest, Appointment_Requests].
 *
 * The categories each old cell is ticked for are exactly what it used to do,
 * so nothing that was going out stops going out and nothing new starts:
 *   Admin_Notification_Email -> Sync_Digest
 *   Archive_Copy_Email       -> Leader alerts + Registrant reminders +
 *                               Calendar invite guest
 * Appointment_Requests is ticked for NOBODY: it is a category neither old cell
 * ever stood for, and an upgrade must not start mailing somebody something
 * they were never getting. Whoever wants it ticks it.
 *
 * ONE ADDRESS IN BOTH CELLS IS ONE ROW with every old tick on it, never two rows —
 * a duplicate would BCC the same person twice off the same daily quota.
 *
 * Shared by the migration that WRITES these rows and by the reader that falls
 * back to them on a workbook nobody has rebuilt yet, so the two cannot come to
 * different conclusions about who used to be copied on what.
 */
function legacyAdminNotificationRowValues(adminEmail, archiveEmail) {
  const admin = String(adminEmail || '').trim();
  const archive = String(archiveEmail || '').trim();
  const sameAddress = !!admin && !!archive && admin.toLowerCase() === archive.toLowerCase();

  const rows = [];
  if (admin) rows.push([admin, true, sameAddress, sameAddress, sameAddress, false]);
  if (archive && !sameAddress) rows.push([archive, false, true, true, true, false]);
  return rows;
}

/** The two retired cells as they stand right now, or ['', ''] if the columns have been cleared. */
function readLegacyAdminNotificationCells(sheet) {
  const stillThere = [RETIRED_ADMIN_NOTIFICATION_COL, RETIRED_ARCHIVE_COPY_COL].filter(old =>
    String(sheet.getRange(1, old.col).getValue() || '').trim() === old.title);
  if (stillThere.length === 0) return { stillThere, adminEmail: '', archiveEmail: '' };
  return {
    stillThere,
    adminEmail: String(sheet.getRange(CONFIG_DATA_START_ROW, RETIRED_ADMIN_NOTIFICATION_COL.col).getValue() || '').trim(),
    archiveEmail: String(sheet.getRange(CONFIG_DATA_START_ROW, RETIRED_ARCHIVE_COPY_COL.col).getValue() || '').trim()
  };
}

/**
 * Carries the two retired single-address cells — Admin_Notification_Email and
 * Archive_Copy_Email — into the table that replaced them, then clears them.
 *
 * WHY IT IS SAFE TO RUN EVERY TIME. It does nothing at all unless the banner
 * above one of those columns still reads what it read when this system wrote
 * it, so a workbook already migrated (or one where somebody has since put
 * something of their own in column 8 or 23) is left alone. And it never writes
 * over a table somebody has already filled in: the carried-across rows land
 * only while every Email cell is still empty.
 *
 * IT IS NOT THE ONLY THING THAT CARRIES THEM, and deliberately so. This runs
 * from buildConfigSheet(), which is an admin menu item somebody has to choose;
 * a workbook can run for months of hourly syncs without one. So the READER
 * falls back to the same two cells until this has run (see
 * getAdminNotificationRows()), and the day somebody does rebuild the tab, the
 * fallback stops being reached because the values are now in the table.
 */
function migrateLegacyAdminNotificationColumns(sheet) {
  const { stillThere, adminEmail, archiveEmail } = readLegacyAdminNotificationCells(sheet);
  if (stillThere.length === 0) return;

  const section = CONFIG_LAYOUT.ADMIN_NOTIFICATIONS;
  const tableIsEmpty = sheet
    .getRange(CONFIG_DATA_START_ROW, section.startCol, ADMIN_NOTIFICATION_MAX_ROWS, 1)
    .getValues().every(([cell]) => String(cell || '').trim() === '');

  if (tableIsEmpty) {
    const rows = legacyAdminNotificationRowValues(adminEmail, archiveEmail);
    if (rows.length > 0) {
      sheet.getRange(CONFIG_DATA_START_ROW, section.startCol, rows.length, section.headers.length)
        .setValues(rows);
      log(`Carried ${rows.length} retired Config address(es) into "${section.title}" on "${SHEET_NAMES.CONFIG}".`);
    }
  } else if (adminEmail || archiveEmail) {
    log(`ℹ️ "${section.title}" is already filled in — the retired Admin Notification / Archive Copy `
      + 'cells were cleared without being carried across.');
  }

  // Cleared rather than left sitting there: a stale address under a stale
  // banner reads as a live setting, and once the values are in the table
  // nothing reads these cells again. The format goes with the content —
  // otherwise the banner's colour is left behind as a block of paint over an
  // empty column.
  stillThere.forEach(old => {
    const height = Math.max(sheet.getLastRow(), CONFIG_DATA_START_ROW);
    const range = sheet.getRange(1, old.col, height, 1);
    try { range.breakApart(); } catch (err) { /* the banner may not be merged */ }
    range.clearContent().clearNote().clearDataValidations().clearFormat();
  });
  log(`Retired the "${stillThere.map(o => o.title).join('" and "')}" Config column(s).`);
}

/**
 * Seeds the membership application's form id, and says in the cell note what
 * the cell is for and what an empty one means. Only ever written into an EMPTY
 * cell — a workbook pointed at a different application, or deliberately
 * cleared, is left as staff left it.
 *
 * WHAT THIS CELL IS FOR NOW. The door app used to draw the application's own
 * questions on the tablet and submit them back through the Forms API; it does
 * not any more (see recordMembershipHandoff(), 72_door_app.gs, for why). The
 * id is read for ONE thing: putting the form's link into the office note a
 * walk-in's "not a member yet" files, so whoever follows up has the thing to
 * send. Nothing opens the form, so no access to it is needed by anybody.
 */
function seedMembershipFormRow(sheet) {
  const section = CONFIG_LAYOUT.MEMBERSHIP_FORM;
  const cell = sheet.getRange(CONFIG_DATA_START_ROW, section.startCol);
  if (String(cell.getValue() || '').trim() === '') {
    cell.setValue(DEFAULT_MEMBERSHIP_FORM_ID);
    log(`Seeded the default Membership Application form id on "${SHEET_NAMES.CONFIG}".`);
  }
  cell.setNote('The membership application to send somebody who signs in at the door and says they '
    + 'are not a member yet.\n\n'
    + 'Paste either the form id or its whole edit URL. The door does NOT show this form to anybody: '
    + 'it files a note for the office naming the person, how to reach them, and this link.\n\n'
    + 'Leave blank and the note is filed without a link — the person is still recorded for the office '
    + 'to follow up.\n\n'
    + 'Nothing opens the form, so the account this script runs as needs no access to it.');
}

/**
 * Seeds "No" and says, in the note, exactly what pausing does and does not
 * reach — because the one thing a kill switch must never be is ambiguous
 * about its own scope.
 */
/**
 * The rehearsal switch's own cell and the note that keeps it from being read as
 * the pause beside it. See the banner over NOTIFICATION_TEST_MODE_OPTIONS (04).
 */
function seedNotificationTestModeRow(sheet) {
  const section = CONFIG_LAYOUT.TEST_MAIL;
  const cell = sheet.getRange(CONFIG_DATA_START_ROW, section.startCol);
  if (String(cell.getValue() || '').trim() === '') {
    cell.setValue(NOTIFICATION_TEST_MODE_OPTIONS[0]); // 'No'
  }
  cell.setNote('Set to "Yes" to REHEARSE. Nothing reaches a member, a program leader or a guest: every '
    + 'message that would leave the office is sent to the addresses on '
    + `${CONFIG_LAYOUT.ADMIN_NOTIFICATIONS.title} instead, with the real To, Cc, Bcc, subject and `
    + 'what sent it printed at the top, and the message itself underneath exactly as it would have '
    + 'been read.\n\n'
    + 'It also holds back CALENDAR INVITATIONS, which the pause does not — Google emails a guest the '
    + 'moment they are added to an event. You get one line per invitation that was held instead.\n\n'
    + 'NOTHING IS CONSUMED. Unlike '
    + `${CONFIG_LAYOUT.OUTBOUND_MAIL.title}, a diverted message is still owed: turn this back to "No" `
    + 'and the real one goes out on the next pass. That is what makes it a test.\n\n'
    + 'Because nothing is consumed, the same messages divert again every hour — so it is CAPPED per run '
    + 'and the office is told how many more there were. Turn it off when you have read what you came for. '
    + 'Anything other than "Yes" (including blank) means mail goes where it is addressed.');
}

function seedOutboundMailRow(sheet) {
  const section = CONFIG_LAYOUT.OUTBOUND_MAIL;
  const cell = sheet.getRange(CONFIG_DATA_START_ROW, section.startCol);
  if (String(cell.getValue() || '').trim() === '') {
    cell.setValue(OUTBOUND_MAIL_PAUSE_OPTIONS[0]); // 'No'
  }
  cell.setNote('Set to "Yes" while you are repairing things, and nothing this workbook sends leaves the '
    + 'office: no roster alerts or day-before digests to program leaders, no reminders to registrants.\n\n'
    + 'Set it back to "No" when you are done. Anything other than "Yes" (including blank) means mail is on.\n\n'
    + 'HELD MESSAGES ARE DROPPED, NOT SAVED UP. That is the point: a rebuild or a re-import that puts rows '
    + 'back can otherwise email a leader about a dozen registrations that never changed. Nothing arrives '
    + 'late when you switch it back on.\n\n'
    + 'It does NOT stop calendar invitations — Google sends those itself when a guest is added to an event. '
    + `Use ${CONFIG_LAYOUT.CALENDAR_INVITES.title} for those.\n\n`
    + 'It does NOT stop the office being told what happened here: the sync digest and error mail still '
    + 'arrive, and they say how many messages were held.\n\n'
    + `If what you want is to SEE what would go out, use ${CONFIG_LAYOUT.TEST_MAIL.title} instead: that `
    + 'one sends every message to the office with its real address and subject on it, and nothing is '
    + 'dropped.');
}

/** Seeds "Show link" and explains the trade-off in the cell note. */
function seedLinkDisplayRow(sheet) {
  const section = CONFIG_LAYOUT.LINK_DISPLAY;
  const cell = sheet.getRange(CONFIG_DATA_START_ROW, section.startCol);
  if (String(cell.getValue() || '').trim() === '') {
    cell.setValue(DEFAULT_LINK_DISPLAY);
    log(`Seeded default Registration Link display ("${DEFAULT_LINK_DISPLAY}") on "${SHEET_NAMES.CONFIG}".`);
  }
  cell.setNote(
    'Show link = every upcoming event description carries a "📝 Register for ..." link at the top.\n'
    + 'Hide link = no registration link in event descriptions at all.\n\n'
    + 'Changing this does not rewrite existing events on its own — run '
    + '"🔗 Rewrite Event Links" from the Admin menu to apply it to what is already out there.');
}

/**
 * Seeds "Invite registrants" and explains, in the cell note, exactly what
 * turning it on causes Google to send.
 */
function seedCalendarInviteRow(sheet) {
  const section = CONFIG_LAYOUT.CALENDAR_INVITES;
  const cell = sheet.getRange(CONFIG_DATA_START_ROW, section.startCol);
  if (String(cell.getValue() || '').trim() === '') {
    cell.setValue(DEFAULT_CALENDAR_INVITE);
    log(`Seeded default Calendar Invitations setting ("${DEFAULT_CALENDAR_INVITE}") on "${SHEET_NAMES.CONFIG}".`);
  }
  cell.setNote(
    'Invite registrants = anyone who gives an email address on a registration form is added as a GUEST '
    + 'to that session\'s Google Calendar event, so it appears in their own calendar with Google\'s reminders.\n\n'
    + 'Google emails an invitation when someone is added and a cancellation when they are removed — this '
    + 'setting sends real mail to real people. Only UPCOMING sessions are ever touched, and someone whose '
    + 'registration is cancelled is taken back off the guest list.\n\n'
    + 'Do not invite = the calendar events are left exactly as they are.');
}

/**
 * Seeds the ROLLING half, and never the date.
 *
 * A workbook that has typed a date, or deliberately cleared one, is left
 * exactly as it is: Months_Ahead is seeded only when BOTH cells are empty,
 * which is a Config tab nobody has ever answered this question on. Seeding a
 * DATE here would silently take sessions out of registration on a workbook
 * whose owner never asked for a horizon at all — which is why this function
 * seeded nothing before — and seeding the rolling cell over a typed date
 * would quietly overrule an answer somebody gave on purpose.
 *
 * Both notes are written every time. They are the whole explanation of what
 * the pair does, and a Config rebuild is exactly when somebody is reading it.
 */
function seedRegistrationHorizonRow(sheet) {
  const section = CONFIG_LAYOUT.REGISTRATION_HORIZON;
  const cell = sheet.getRange(CONFIG_DATA_START_ROW, section.startCol);
  const monthsCell = sheet.getRange(CONFIG_DATA_START_ROW, section.startCol + 1);
  cell.setNumberFormat(DATE_DISPLAY_FORMAT);

  const dateBlank = String(cell.getValue() || '').trim() === '';
  const monthsBlank = String(monthsCell.getValue() || '').trim() === '';
  if (dateBlank && monthsBlank) {
    monthsCell.setValue(describeRegistrationHorizonMonths(DEFAULT_REGISTRATION_HORIZON_MONTHS));
    log(`Seeded ${section.title} to ${DEFAULT_REGISTRATION_HORIZON_MONTHS} months ahead on "${SHEET_NAMES.CONFIG}".`);
  }

  cell.setNote(
    'Registration is open through this date.\n\n'
    + 'While Months_Ahead (the cell to the right) is set, this one is a DISPLAY of what that currently '
    + 'works out to, rewritten on every calendar sync. Typing a date here turns the rolling horizon off '
    + 'and pins the horizon to what you typed. Clearing BOTH cells opens every session.\n\n'
    + 'Sessions on or before this date behave normally. Sessions AFTER it are not open yet:\n'
    + '  • their calendar events say "' + REGISTRATION_NOT_OPEN_LINE + '" instead of carrying a register link;\n'
    + '  • a form whose remaining sessions are all past this date stops accepting responses, and '
    + 'anyone opening its link is told registration is not yet open.\n\n'
    + 'Nothing is deleted and nothing is permanent — the rows, forms and events are all still built ahead '
    + 'of time. Move this date forward (or clear it) and the next sync puts the links back and re-opens '
    + 'the forms. Use "🔗 Rewrite Event Links" from the Admin menu to apply a change to existing '
    + 'events straight away.');

  monthsCell.setNote(
    'How far ahead registration is open, counted from TODAY and worked out again on every read — so the '
    + 'horizon never goes stale. The default is ' + DEFAULT_REGISTRATION_HORIZON_MONTHS + ' months.\n\n'
    + 'TO OPEN ONE MORE MONTH: pick the next number up this list. The date to the left moves to the end '
    + 'of that month on the next sync, and every form and calendar event follows it.\n\n'
    + 'It always means the END of the month it lands on, not today plus that many months — so it moves '
    + 'once a month rather than every morning.\n\n'
    + 'Leave BLANK to stop rolling and use whatever date is typed to the left instead (blank there too '
    + 'means every session is open).');
}

/** How a month count reads in the dropdown, a note or a toast. */
function describeRegistrationHorizonMonths(months) {
  const n = Math.max(1, Math.floor(Number(months) || 0));
  return `${n} ${n === 1 ? 'month' : 'months'}`;
}

/**
 * The current Calendar Invitations setting. Unlike the link switch this fails
 * CLOSED on anything unrecognized: the cost of wrongly not inviting is that
 * someone has to check the workbook, and the cost of wrongly inviting is mail
 * sent to members on the strength of a typo.
 */
function getCalendarInviteMode() {
  if (__calendarInviteModeCache !== null) return __calendarInviteModeCache;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss ? ss.getSheetByName(SHEET_NAMES.CONFIG) : null;
  let mode = DEFAULT_CALENDAR_INVITE;
  if (sheet) {
    const raw = String(sheet.getRange(CONFIG_DATA_START_ROW, CONFIG_LAYOUT.CALENDAR_INVITES.startCol).getValue() || '').trim();
    if (raw) {
      const match = CALENDAR_INVITE_OPTION_LIST.filter(o => o.toLowerCase() === raw.toLowerCase())[0];
      mode = match || CALENDAR_INVITE_OPTIONS.NONE;
      if (!match) {
        log(`⚠️ Config's Invite_Registrants reads "${raw}", which isn't one of ` +
          `${CALENDAR_INVITE_OPTION_LIST.join(' / ')} — not inviting anyone until that is fixed.`);
      }
    }
  }
  __calendarInviteModeCache = mode;
  return mode;
}

/**
 * Always false (December 2026). Program calendars are public and embedded on
 * the website, and a guest on one of their events is a member's name and
 * address on a public page, so NOTHING in this workbook adds a guest to a
 * calendar event any more, whatever Config's Invite_Registrants cell or a
 * program's Add_Guest_To_Calendar tick says. Registrants hear about their
 * sessions from the weekly email (70) instead. See the banner on 33.
 */
function shouldInviteRegistrants() {
  return false;
}

/**
 * The current Registration Link setting. Anything unrecognized reads as
 * "Show link": a typo in this cell must not silently strip the registration
 * link off every event in the calendar.
 */
function getLinkDisplayMode() {
  if (__linkDisplayCache !== null) return __linkDisplayCache;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss ? ss.getSheetByName(SHEET_NAMES.CONFIG) : null;
  let mode = DEFAULT_LINK_DISPLAY;
  if (sheet) {
    const raw = String(sheet.getRange(CONFIG_DATA_START_ROW, CONFIG_LAYOUT.LINK_DISPLAY.startCol).getValue() || '').trim();
    const match = LINK_DISPLAY_OPTION_LIST.filter(o => o.toLowerCase() === raw.toLowerCase())[0];
    if (match) mode = match;
    else if (raw) log(`⚠️ Config's Link_Display reads "${raw}", which isn't one of ${LINK_DISPLAY_OPTION_LIST.join(' / ')} — using "${DEFAULT_LINK_DISPLAY}".`);
  }
  __linkDisplayCache = mode;
  return mode;
}

/** True when registration links belong in calendar event descriptions. */
function shouldShowLinkInDescription() {
  return getLinkDisplayMode() !== LINK_DISPLAY_OPTIONS.HIDE;
}

/**
 * The Registration Open Through date as a 'yyyy-MM-dd' key, or '' when there
 * is no horizon at all. See REGISTRATION_NOT_OPEN_TEXT for what it means.
 *
 * TWO CELLS, ONE ANSWER, and the rolling one is asked first: Months_Ahead set
 * means the horizon is the end of the month that many months from today, and
 * the date cell beside it is only a display of that (see
 * refreshRegistrationHorizonDisplay()). Months_Ahead blank falls back to the
 * typed date, which is how this setting worked before the rolling half
 * existed and is what a workbook holding a date somebody meant keeps doing.
 *
 * FAILS OPEN, loudly, on both halves: a cell that isn't a date — or a
 * Months_Ahead that isn't a month count — reads as "no horizon" and logs why.
 * One typo must never be able to close every form in the workbook.
 */
function getRegistrationHorizonKey() {
  if (__registrationHorizonCache !== null) return __registrationHorizonCache.key;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss ? ss.getSheetByName(SHEET_NAMES.CONFIG) : null;
  let key = '';
  let months = null;
  if (sheet) {
    months = readRegistrationHorizonMonths(sheet);
    if (months) {
      key = formatDateKey(rollingRegistrationHorizonDate(months));
    } else {
      const raw = sheet.getRange(CONFIG_DATA_START_ROW, CONFIG_LAYOUT.REGISTRATION_HORIZON.startCol).getValue();
      if (raw !== '' && raw !== null && raw !== undefined) {
        const parsed = coerceRegistrationHorizonDate(raw);
        if (parsed) key = formatDateKey(parsed);
        else {
          log(`⚠️ Config's Registration_Open_Through reads "${raw}", which isn't a usable date — ` +
            'treating it as no horizon, so every session stays open for registration.');
        }
      }
    }
  }
  __registrationHorizonCache = { key, months };
  return key;
}

/**
 * The Months_Ahead cell read off an open Config sheet, or null when it is
 * blank (or unusable, which is logged and treated as blank — see the banner
 * over getRegistrationHorizonKey() for why that is the safe direction).
 */
function readRegistrationHorizonMonths(sheet) {
  const raw = sheet.getRange(CONFIG_DATA_START_ROW, CONFIG_LAYOUT.REGISTRATION_HORIZON.startCol + 1).getValue();
  if (raw === '' || raw === null || raw === undefined) return null;
  const months = parseRegistrationHorizonMonths(raw);
  if (!months) {
    log(`⚠️ Config's Months_Ahead reads "${raw}", which isn't a number of months — ` +
      `using the Registration_Open_Through date instead. Pick one of ${REGISTRATION_HORIZON_MONTH_OPTIONS.join(' / ')}.`);
  }
  return months;
}

/**
 * "3 months", "3", 3 -> 3. Anything else -> null.
 *
 * A LEADING number and nothing clever: the dropdown writes "3 months", a
 * workbook upgraded from a hand-typed cell may hold the bare number 3, and
 * both mean the same thing. A date object stringifies without a leading digit
 * and so reads as null, which is what stops a date pasted into the wrong cell
 * being read as sixty months of open registration.
 */
function parseRegistrationHorizonMonths(raw) {
  if (raw === '' || raw === null || raw === undefined) return null;
  const match = String(raw).trim().match(/^(\d{1,3})\b/);
  if (!match) return null;
  const months = Number(match[1]);
  if (!(months >= 1) || months > REGISTRATION_HORIZON_MAX_MONTHS) return null;
  return months;
}

/** The current Months_Ahead setting, or null when the horizon is a typed date. */
function getRegistrationHorizonMonths() {
  getRegistrationHorizonKey(); // fills the cache, which is where both halves live
  return __registrationHorizonCache ? __registrationHorizonCache.months : null;
}

/**
 * The END of the month `months` months from `today` — the whole of the
 * rolling rule. See DEFAULT_REGISTRATION_HORIZON_MONTHS for why it rounds
 * rather than counting days.
 */
function rollingRegistrationHorizonDate(months, today) {
  const base = coerceDate(today) || new Date();
  const n = Math.max(1, Math.floor(Number(months) || 0));
  return new Date(base.getFullYear(), base.getMonth() + n + 1, 0, 0, 0, 0);
}

/**
 * Writes the rolling horizon's resolved date into the date cell beside it, so
 * a person reading Config sees a date rather than having to do the arithmetic
 * — and so every dialog, note and log that already prints that cell keeps
 * working.
 *
 * ONLY WHEN IT MOVED, and only while Months_Ahead is set: the value changes
 * once a month, and a write on every sync is a revision on the tab and a
 * cache to invalidate for nothing. Nothing downstream reads the cell while
 * the rolling half is set — getRegistrationHorizonKey() computes it — so a
 * failure here costs a stale display and not a wrong horizon, which is why
 * the caller can safely swallow it.
 */
function refreshRegistrationHorizonDisplay() {
  const months = getRegistrationHorizonMonths();
  if (!months) return null;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss ? ss.getSheetByName(SHEET_NAMES.CONFIG) : null;
  if (!sheet) return null;

  const resolved = rollingRegistrationHorizonDate(months);
  const cell = sheet.getRange(CONFIG_DATA_START_ROW, CONFIG_LAYOUT.REGISTRATION_HORIZON.startCol);
  const shown = coerceRegistrationHorizonDate(cell.getValue());
  if (shown && formatDateKey(shown) === formatDateKey(resolved)) return resolved;

  cell.setValue(resolved).setNumberFormat(DATE_DISPLAY_FORMAT);
  log(`Registration horizon is ${describeRegistrationHorizonMonths(months)} ahead — ` +
    `Config now shows ${formatDateLabel(resolved)}.`);
  return resolved;
}

/**
 * A cell value read as a horizon date, or null.
 *
 * Stricter than coerceDate() on purpose, because of one specific way of
 * getting this wrong: typing a bare year. A cell formatted as a date that
 * receives `2026` holds the number 2026, which Sheets reads back as day 2026
 * of the epoch — 18 July 1905. That is a perfectly valid Date, it is silently
 * in the past, and a horizon in the past closes EVERY form in the workbook.
 * So a horizon has to land in a plausible century to count as one at all;
 * anything else reads as no horizon, which is the harmless direction.
 */
const REGISTRATION_HORIZON_MIN_YEAR = 2000;
const REGISTRATION_HORIZON_MAX_YEAR = 2100;

function coerceRegistrationHorizonDate(raw) {
  const parsed = coerceDate(raw);
  if (!parsed) return null;
  const year = parsed.getFullYear();
  if (year < REGISTRATION_HORIZON_MIN_YEAR || year > REGISTRATION_HORIZON_MAX_YEAR) return null;
  return parsed;
}

/** True when a horizon is set at all. */
function hasRegistrationHorizon() {
  return getRegistrationHorizonKey() !== '';
}

/** The horizon as a Date (midnight local), or null when there is none. */
function getRegistrationHorizonDate() {
  const key = getRegistrationHorizonKey();
  return key ? parseDateKey(key) : null;
}

/** How the horizon reads in a dialog, a toast or a log line. */
function describeRegistrationHorizon() {
  const date = getRegistrationHorizonDate();
  return date ? formatDateLabel(date) : 'no horizon (every session open)';
}

/**
 * True when this session date sits past the horizon — i.e. registration for
 * it is not open yet. Compared as date KEYS so a session at 6pm on the
 * horizon date is still open: the horizon means the end of that day.
 */
function isBeyondRegistrationHorizon(date) {
  const horizonKey = getRegistrationHorizonKey();
  if (!horizonKey) return false;
  const d = coerceDate(date);
  return !!d && formatDateKey(d) > horizonKey;
}

/**
 * True when this event should carry the "not yet open" notice instead of a
 * registration link.
 *
 * Past sessions are deliberately excluded even when a horizon has been set
 * BEHIND today (a legitimate way to say "nothing is open right now"): a
 * session that has already happened is a record, and rewriting its
 * description to advertise that sign-ups have not opened would be false.
 */
function shouldMarkNotYetOpen(date) {
  const d = coerceDate(date);
  if (!d) return false;
  if (formatDateKey(d) < formatDateKey(new Date())) return false;
  return isBeyondRegistrationHorizon(d);
}

/**
 * Seeds Automation_Enabled to "Yes" and annotates all three cells.
 *
 * NEVER overwrites an existing value — a rebuild of the Config tab must not
 * silently switch automation back on underneath someone who paused it on
 * purpose, which is exactly the moment they are most likely to be running
 * setup functions. Trigger_Owner is likewise left alone; only a successful
 * writeTriggers() writes that (see claimTriggerOwnership()).
 */
function seedAutomationRow(sheet) {
  const section = CONFIG_LAYOUT.AUTOMATION;
  const enabledCell = sheet.getRange(CONFIG_DATA_START_ROW, section.startCol);
  if (String(enabledCell.getValue() || '').trim() === '') {
    enabledCell.setValue(AUTOMATION_ENABLED_OPTIONS[0]); // 'Yes'
  }
  enabledCell.setNote('Master switch for the calendar sync, registration sync, and calendar-edit handlers. '
    + 'Set to "No" to stop all of them — including triggers created by a DIFFERENT Google account, '
    + 'which is the only way to stop those without opening the Apps Script editor. '
    + 'Anything other than "No" (including blank) means enabled.');

  sheet.getRange(CONFIG_DATA_START_ROW, section.startCol + 1).setNote(
    'The one account that holds this project\'s triggers. Written automatically when that account runs '
    + 'Admin → Check Triggers. Other admins are blocked from rebuilding triggers so a second, invisible '
    + 'set can never be created — use Admin → Take Over Trigger Ownership to move it deliberately.');

  sheet.getRange(CONFIG_DATA_START_ROW, section.startCol + 2).setNote(
    'When the owner above last rebuilt the triggers.');

  invalidateConfigCaches();
}

/**
 * Looks up the static Standard_Buffer/Tester_Buffer amounts configured for
 * one location + lunch type (Hot/Cold) in Config's "Meal Buffer Amounts"
 * section. Falls back to DEFAULT_MEAL_BUFFERS if no matching row exists
 * (which is always the case for "Not Serving," by design).
 */
function getMealBufferConfigForLocation(locationName, lunchType) {
  const index = getMealBufferIndex();
  const hit = index[`${locationName}|${String(lunchType).trim()}`];
  if (hit) return Object.assign({}, hit);

  log(`No Meal Buffer Amounts row found for "${locationName}" / "${lunchType}" yet — using defaults (Standard: ${DEFAULT_MEAL_BUFFERS.standardBufferAmount}, Tester: ${DEFAULT_MEAL_BUFFERS.testerBufferAmount}).`);
  return Object.assign({}, DEFAULT_MEAL_BUFFERS);
}

/**
 * Reads Config's "Meal Buffer Amounts" section ONCE per execution into
 * { 'Location|Type': {standardBufferAmount, testerBufferAmount} }. Was a
 * full Config read per call, and updateMasterLunchDashboard() calls it once
 * per rollup row.
 */
function getMealBufferIndex() {
  if (__mealBufferIndexCache) return __mealBufferIndexCache;
  const index = {};
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss ? ss.getSheetByName(SHEET_NAMES.CONFIG) : null;
  const lastRow = sheet ? sheet.getLastRow() : 0;
  if (sheet && lastRow >= CONFIG_DATA_START_ROW) {
    const section = CONFIG_LAYOUT.MEAL_BUFFERS;
    const numRows = lastRow - CONFIG_DATA_START_ROW + 1;
    const data = sheet.getRange(CONFIG_DATA_START_ROW, section.startCol, numRows, section.headers.length).getValues();
    data.forEach(([loc, type, standardAmt, testerAmt]) => {
      const key = `${String(loc).trim()}|${String(type).trim()}`;
      if (index[key] !== undefined) return; // first matching row wins, as the old top-down scan did
      index[key] = {
        standardBufferAmount: (standardAmt !== '' && !isNaN(standardAmt)) ? Number(standardAmt) : DEFAULT_MEAL_BUFFERS.standardBufferAmount,
        testerBufferAmount: (testerAmt !== '' && !isNaN(testerAmt)) ? Number(testerAmt) : DEFAULT_MEAL_BUFFERS.testerBufferAmount
      };
    });
  }
  __mealBufferIndexCache = index;
  return index;
}

/**
 * Reads Config's "Lunch Service by Location" section ONCE per execution
 * into { Location: policy }. Anything not listed — or listed with an
 * unrecognized value — falls back to FALLBACK_CATERING_POLICY.
 */
function getCateringPolicyIndex() {
  if (__cateringPolicyIndexCache) return __cateringPolicyIndexCache;
  const index = {};
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss ? ss.getSheetByName(SHEET_NAMES.CONFIG) : null;
  const lastRow = sheet ? sheet.getLastRow() : 0;
  if (sheet && lastRow >= CONFIG_DATA_START_ROW) {
    const section = CONFIG_LAYOUT.CATERING_POLICY;
    const numRows = lastRow - CONFIG_DATA_START_ROW + 1;
    const data = sheet.getRange(CONFIG_DATA_START_ROW, section.startCol, numRows, section.headers.length).getValues();
    data.forEach(([loc, policy]) => {
      const location = String(loc || '').trim();
      const value = String(policy || '').trim();
      if (!location || index[location] !== undefined) return;
      if (CATERING_POLICY_OPTIONS.indexOf(value) === -1) return;
      index[location] = value;
    });
  }
  __cateringPolicyIndexCache = index;
  return index;
}

/** A location's standing lunch posture — see CATERING_POLICIES. */
function getCateringPolicyForLocation(locationName) {
  const key = String(locationName || '').trim();
  const configured = getCateringPolicyIndex()[key];
  if (configured) return configured;
  return DEFAULT_CATERING_POLICY_BY_LOCATION[key] || FALLBACK_CATERING_POLICY;
}

/**
 * Should this date+location be OFFERED lunch — on the form, and seeded onto
 * the lunch dashboard? Policy sets the default; an explicit Lunch_Schedule
 * row can always override in either direction.
 */
function isLunchOfferedOn(date, locationName) {
  const policy = getCateringPolicyForLocation(locationName);
  if (policy === CATERING_POLICIES.NEVER) return false;

  const meal = getMealInfoForDate(date, locationName);
  if (meal && meal.type === 'Not Serving') return false;
  if (policy === CATERING_POLICIES.BY_EXCEPTION) {
    // Nothing assumed: a real catered menu row has to exist for this date.
    return !!meal && CATERED_LUNCH_TYPES.indexOf(meal.type) !== -1;
  }
  return true; // ALWAYS
}

/**
 * Is lunch RULED OUT for this date+location — as opposed to merely not
 * scheduled yet?
 *
 * The two answers isLunchOfferedOn() collapses into one, separated. It says
 * false both for "the kitchen is closed that day" and for "nobody has typed
 * the menu yet", which is the right question when deciding whether to OFFER
 * lunch on a form — you cannot promise a meal that has not been planned — and
 * the wrong one when deciding whether to RECORD a person's request. A request
 * on a date nobody has got to yet is the demand that makes somebody go and
 * plan it (see buildDashboardRollup()'s "lunch needed with no menu set").
 *
 * Only two things rule it out: a location that serves no food at all, and a
 * day whose menu row reads "Not Serving". Both have an author.
 */
function lunchIsRuledOutOn(date, locationName) {
  if (getCateringPolicyForLocation(locationName) === CATERING_POLICIES.NEVER) return true;
  return isExplicitlyNotServing(date, locationName);
}

/**
 * Is there a Lunch_Schedule row for this date+location that explicitly says
 * "Not Serving"?
 *
 * THE DISTINCTION THIS EXISTS TO DRAW, and it is the whole point of the
 * Not-Serving handling: a date with NO menu row is a GAP — somebody hasn't
 * got to it yet — and a gap must never suppress a lunch a real person is
 * signed up for. A date whose row READS "Not Serving" is a DECISION. It has
 * an author, and the answer to "but three people signed up" is not to quietly
 * cater it anyway; it is to tell somebody those three people need telling.
 *
 * Everywhere the catering pipeline says "demand always wins", it means over a
 * gap. This is what it does not win over.
 *
 * Location-specific on purpose: getMealInfoForDate() with a location matches
 * only that location's row, so Narberth closing its kitchen says nothing
 * about Ashbridge on the same day.
 */
function isExplicitlyNotServing(date, locationName) {
  if (!date || !locationName) return false;
  const meal = getMealInfoForDate(date, locationName);
  return !!meal && String(meal.type || '').trim() === 'Not Serving';
}

/**
 * Everyone still expecting to eat at `location` on `dateKey` — Active
 * registrations with Lunch_Status "Needed". Returns [{name, event}].
 *
 * Reads the registrant rows' own Event_Date/Location rather than joining
 * through Event_ID and the session table, so it works from a plain
 * spreadsheet read and is safe to call from an onEdit (see onEdit()).
 */
function findRegistrantsExpectingLunch(dateKey, location, registrantRows) {
  const headers = HEADERS.All_Registrants;
  const map = getIndexMap(headers);

  let rows = registrantRows;
  if (!rows) {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss ? ss.getSheetByName(SHEET_NAMES.REGISTRANT_DASH) : null;
    if (!sheet) return [];
    try {
      rows = getSectionedRows(sheet, headers, 'Event_ID');
    } catch (err) {
      log(`ℹ️ Could not read the registrants tab to check for lunch sign-ups (${err}).`);
      return [];
    }
  }

  const wantedLocation = String(location || '').trim();
  const found = [];
  rows.forEach(row => {
    if (String(row[map['Program_Status']] || '').trim() !== 'Active') return;
    if (String(row[map['Lunch_Status']] || '').trim() !== 'Needed') return;
    const d = coerceDate(row[map['Event_Date']]);
    if (!d || formatDateKey(d) !== dateKey) return;
    if (wantedLocation && String(row[map['Location']] || '').trim() !== wantedLocation) return;
    found.push({
      name: String(row[map['Name']] || '').trim() || '(unnamed)',
      event: String(row[map['Event']] || '').trim()
    });
  });
  return found;
}

/** "Marion Webb, Ada Cole and 3 more" — a name list short enough for a toast. */
function describePeopleList(people, max) {
  const limit = max || 4;
  const names = people.map(p => p.name);
  if (names.length <= limit) return names.join(', ');
  return `${names.slice(0, limit).join(', ')} and ${names.length - limit} more`;
}

/**
 * Called the moment a date+location is marked "Not Serving" by hand or by
 * paste. Says, right there, whether anyone was counting on that meal.
 *
 * TOAST ONLY — no email. This runs on the onEdit path, where MailApp is
 * unavailable (see onEdit()); the same finding is raised as a real admin
 * notification by buildDashboardRollup() on the next sync, which is where the
 * durable record belongs. The toast is for the person who just typed it, who
 * is the one who can still ring those people.
 *
 * Past dates are skipped: there is nothing left to act on.
 */
function warnAboutNotServingSignups(pairs, registrantRows) {
  const result = checkNotServingSignups(pairs, registrantRows);
  if (result.total === 0) return 0;

  const first = result.affected[0];
  const more = result.affected.length > 1 ? ` (+${result.affected.length - 1} other date(s))` : '';
  toastIfPossible(
    `⚠️ ${result.total} person(s) had signed up for lunch on a date now marked "Not Serving" — ` +
    `${formatDateLabel(first.date)} at ${first.location}: ${describePeopleList(first.people)}${more}. ` +
    `They will drop off the lunch dashboard; they still need telling.`);
  return result.total;
}

/**
 * The query behind the warning, with no side effects beyond a log line, so
 * callers that report through something other than a toast (the CSV dialog)
 * can use the same answer.
 *
 * Returns { total, affected: [{date, location, people}] }. Past dates are
 * excluded — there is nothing left to act on.
 */
function checkNotServingSignups(pairs, registrantRows) {
  const todayKey = formatDateKey(new Date());
  const affected = [];
  let total = 0;

  (pairs || []).forEach(p => {
    if (!p.date || !p.location) return;
    const dateKey = formatDateKey(p.date);
    if (dateKey < todayKey) return;
    if (!isExplicitlyNotServing(p.date, p.location)) return;
    const people = findRegistrantsExpectingLunch(dateKey, p.location, registrantRows);
    if (people.length === 0) return;
    affected.push({ date: p.date, location: p.location, people });
    total += people.length;
  });

  if (total > 0) {
    log(`Not Serving: ${total} lunch sign-up(s) affected across ${affected.length} date(s).`);
  }
  return { total, affected };
}

function getOrderAheadDays() {
  if (__orderAheadDaysCache !== null) return __orderAheadDaysCache;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss ? ss.getSheetByName(SHEET_NAMES.CONFIG) : null;
  let days = DEFAULT_ORDER_AHEAD_DAYS;
  if (sheet) {
    const section = CONFIG_LAYOUT.ORDER_AHEAD;
    const val = sheet.getRange(CONFIG_DATA_START_ROW, section.startCol).getValue();
    const num = Number(val);
    if (val !== '' && !isNaN(num) && num > 0) days = num;
  }
  __orderAheadDaysCache = days;
  return days;
}

/**
 * The longest bounded recurrence that is still read as a series, from Config.
 *
 * Falls back to DEFAULT_GROUP_SERIES_UP_TO whenever the cell is blank or is
 * not a number — a typo must not silently turn the recognition off, because
 * "off" here is a decision somebody makes by typing 0. Nought IS honoured.
 */
function getGroupSeriesUpTo() {
  if (__groupSeriesUpToCache !== null) return __groupSeriesUpToCache;
  let max = DEFAULT_GROUP_SERIES_UP_TO;
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss ? ss.getSheetByName(SHEET_NAMES.CONFIG) : null;
    if (sheet) {
      const val = sheet.getRange(CONFIG_DATA_START_ROW, CONFIG_LAYOUT.SERIES_DETECTION.startCol).getValue();
      const num = Number(val);
      if (val !== '' && val !== null && !isNaN(num) && num >= 0) max = Math.floor(num);
    }
  } catch (err) {
    // No spreadsheet, or no authorization to read one — the same state a
    // simple onEdit trigger runs in. The default is the answer.
  }
  __groupSeriesUpToCache = max;
  return max;
}

/**
 * One row of the table — [Email, then a cell per category] — onto `rows`, if
 * it names an address. The one place a table row becomes a row object, so the
 * live table and the retired cells behind it are read to the same shape.
 */
function pushAdminNotificationRow(rows, cells) {
  const email = String(cells[0] || '').trim();
  if (email.indexOf('@') <= 0) return;
  const row = { email };
  ADMIN_NOTIFICATION_CATEGORIES.forEach(category => {
    // A checkbox reads back as a boolean; anything else left in the cell
    // (a stray "yes", a string from a paste) is not a tick.
    row[category.key] = cells[category.offset] === true;
  });
  rows.push(row);
}

/**
 * Config's "📧 Admin Notification Emails" table, read ONCE per execution as
 * [{ email, syncDigest, leaderRosterAlerts, registrantReminders,
 * calendarInviteGuest }] — one entry per row that names an address.
 *
 * A row whose Email cell is blank, or holds something with no "@" in it, is
 * skipped rather than repaired: a half-typed address is not somebody to mail,
 * and a category ticked against nobody is not a category to send.
 *
 * A TABLE THAT IS NOT THERE YET FALLS BACK TO THE TWO RETIRED CELLS. Those
 * columns are only carried across and cleared by buildConfigSheet(), which is
 * an admin menu item somebody has to choose — and between deploying this and
 * choosing it, a workbook runs its hourly syncs as usual. Reading the old
 * cells for as long as they are still there is what keeps the office copied on
 * what it was already copied on, rather than notifications stopping silently
 * on an upgrade nobody thought was a change. Read-only: the cells are carried
 * across for good by the rebuild, never from under a trigger.
 *
 * FAILS TO EMPTY, quietly. No spreadsheet in this context, a Config tab
 * mid-rebuild, a table nobody has filled in — all read as "copy nobody",
 * which is the safe direction and exactly what a blank cell always meant
 * here. A failure must never mail an address nobody could confirm.
 */
function getAdminNotificationRows() {
  if (__adminNotificationRowsCache !== null) return __adminNotificationRowsCache;
  const rows = [];
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss ? ss.getSheetByName(SHEET_NAMES.CONFIG) : null;
    if (sheet) {
      const section = CONFIG_LAYOUT.ADMIN_NOTIFICATIONS;
      // The table's columns only exist once buildConfigSheet() has widened the
      // tab for them (see ensureSheetColumns) — reading past the grid's edge
      // throws, and a workbook that has not been rebuilt yet is precisely the
      // one the fallback below is for.
      if (sheet.getMaxColumns() >= section.startCol + section.headers.length - 1) {
        sheet
          .getRange(CONFIG_DATA_START_ROW, section.startCol, ADMIN_NOTIFICATION_MAX_ROWS, section.headers.length)
          .getValues()
          .forEach(cells => pushAdminNotificationRow(rows, cells));
      }

      if (rows.length === 0) {
        const legacy = readLegacyAdminNotificationCells(sheet);
        legacyAdminNotificationRowValues(legacy.adminEmail, legacy.archiveEmail)
          .forEach(cells => pushAdminNotificationRow(rows, cells));
        if (rows.length > 0) {
          log(`ℹ️ Reading the retired Admin Notification / Archive Copy cells — "${section.title}" `
            + 'is empty. Run Admin ▸ Rebuild Layout to carry them onto the table for good.');
        }
      }
    }
  } catch (err) {
    log(`⚠️ Could not read the Admin Notification Emails table from Config (${err}) — nobody was copied.`);
  }
  __adminNotificationRowsCache = rows;
  return rows;
}

/**
 * The addresses ticked for one category — 'syncDigest', 'leaderRosterAlerts',
 * 'registrantReminders' or 'calendarInviteGuest' (see
 * ADMIN_NOTIFICATION_CATEGORIES). Lowercased and deduped: every caller either
 * mails them or compares them against a guest list, and both want one entry
 * per person. An empty array means copy nobody, which is what an untouched
 * table, an unreadable one, and a category nobody ticked all come back as.
 */
function adminEmailsForCategory(categoryKey) {
  return dedupePreservingOrder(getAdminNotificationRows()
    .filter(row => row[categoryKey])
    .map(row => row.email.toLowerCase()));
}

/**
 * Every address in the table, ticked or not. For the one thing that is not
 * mail: editor access on the registrant sheets and forms this system shares out of
 * the workbook — see ADMIN_NOTIFICATION_CATEGORIES for why that is not a
 * category of its own.
 */
function getAllAdminNotificationEmails() {
  return dedupePreservingOrder(getAdminNotificationRows().map(row => row.email.toLowerCase()));
}

/**
 * The membership application's form id, or '' when the cell is blank, holds
 * something that is not an id, or cannot be read at all.
 *
 * '' is a complete answer everywhere it is used: the office's note is filed
 * without a link to the application. Reading fails the same way for the same
 * reason getAdminNotificationRows() does — a Config tab mid-rebuild must not
 * be able to point the office at a form nobody chose.
 */
function getMembershipFormId() {
  if (__membershipFormIdCache !== null) return __membershipFormIdCache;
  let id = '';
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss ? ss.getSheetByName(SHEET_NAMES.CONFIG) : null;
    if (sheet) {
      const section = CONFIG_LAYOUT.MEMBERSHIP_FORM;
      id = parseFormIdFromConfigValue(
        sheet.getRange(CONFIG_DATA_START_ROW, section.startCol).getValue());
    }
  } catch (err) {
    log(`\u26a0\ufe0f Could not read the Membership Application form id from Config (${err}) — the office's note will carry no link.`);
    id = '';
  }
  __membershipFormIdCache = id;
  return id;
}

/**
 * Reads one cell of Config's Automation section, or '' if anything at all
 * gets in the way (no spreadsheet in this context, tab missing, tab
 * mid-rebuild). Never throws — every caller here treats '' as "not set",
 * and the whole point of the kill switch is that it cannot be tripped by
 * an unrelated failure.
 */
function readAutomationConfigCell(offset) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss ? ss.getSheetByName(SHEET_NAMES.CONFIG) : null;
    if (!sheet) return '';
    const section = CONFIG_LAYOUT.AUTOMATION;
    return String(sheet.getRange(CONFIG_DATA_START_ROW, section.startCol + offset).getValue() || '').trim();
  } catch (err) {
    log(`⚠️ Could not read the Automation section of Config (${err}).`);
    return '';
  }
}

/**
 * Is automation allowed to do work right now?
 *
 * Read by every managed handler as its first act, INCLUDING handlers fired
 * by triggers belonging to an account that cannot see this one. That is the
 * entire value: Script-level state is shared even though triggers are not,
 * so this is the only lever that reaches a trigger you have no ability to
 * delete.
 *
 * Cached twice over — once per execution, and once across executions via
 * CacheService (see AUTOMATION_FLAG_CACHE_SECONDS) — so a burst of
 * onCalendarChange firings costs one spreadsheet read between them all
 * rather than one apiece.
 *
 * Only the literal "No" disables. See DEFAULT_AUTOMATION_ENABLED for why
 * this fails open.
 */
function isAutomationEnabled() {
  if (__automationEnabledCache !== null) return __automationEnabledCache;

  const cache = tryGetScriptCache();
  if (cache) {
    try {
      const cached = cache.get(AUTOMATION_FLAG_CACHE_KEY);
      if (cached === 'yes' || cached === 'no') {
        __automationEnabledCache = cached === 'yes';
        return __automationEnabledCache;
      }
    } catch (err) { /* cache is an optimization; never let it decide anything */ }
  }

  const raw = readAutomationConfigCell(0);
  // Anything that isn't a deliberate "No" leaves automation on.
  const enabled = raw === '' ? DEFAULT_AUTOMATION_ENABLED : raw.toLowerCase() !== 'no';
  if (cache) {
    try { cache.put(AUTOMATION_FLAG_CACHE_KEY, enabled ? 'yes' : 'no', AUTOMATION_FLAG_CACHE_SECONDS); } catch (err) { /* non-fatal */ }
  }
  __automationEnabledCache = enabled;
  return enabled;
}

/**
 * CacheService is unavailable in some execution contexts (notably a simple
 * trigger running without authorization), and asking for it there throws.
 * Returns null instead so callers can just skip the cache.
 */
function tryGetScriptCache() {
  try {
    return CacheService.getScriptCache();
  } catch (err) {
    return null;
  }
}

function clearAutomationFlagCache() {
  const cache = tryGetScriptCache();
  if (!cache) return;
  try { cache.remove(AUTOMATION_FLAG_CACHE_KEY); } catch (err) { /* non-fatal */ }
}

/**
 * Is mail to people OUTSIDE the office held right now?
 *
 * Read by sendRationedEmail() and nowhere else, so there is exactly one place
 * this can be got wrong — see the banner over OUTBOUND_MAIL_PAUSE_OPTIONS for
 * what it does and does not cover. Cached the same two ways the automation
 * flag is: a sync asks once per message, and a spreadsheet read apiece would
 * cost more than the mail does.
 *
 * Only the literal "Yes" pauses. See DEFAULT_OUTBOUND_MAIL_PAUSED for why this
 * fails open.
 */
function isOutboundMailPaused() {
  if (__outboundMailPausedCache !== null) return __outboundMailPausedCache;

  const cache = tryGetScriptCache();
  if (cache) {
    try {
      const cached = cache.get(OUTBOUND_MAIL_PAUSE_CACHE_KEY);
      if (cached === 'yes' || cached === 'no') {
        __outboundMailPausedCache = cached === 'yes';
        return __outboundMailPausedCache;
      }
    } catch (err) { /* cache is an optimization; never let it decide anything */ }
  }

  let raw = '';
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss ? ss.getSheetByName(SHEET_NAMES.CONFIG) : null;
    if (sheet) {
      raw = String(sheet.getRange(CONFIG_DATA_START_ROW,
        CONFIG_LAYOUT.OUTBOUND_MAIL.startCol).getValue() || '').trim();
    }
  } catch (err) {
    log(`\u26a0\ufe0f Could not read the ${CONFIG_LAYOUT.OUTBOUND_MAIL.title} section of Config (${err}) \u2014 mail is not paused.`);
  }

  const paused = raw === '' ? DEFAULT_OUTBOUND_MAIL_PAUSED : raw.toLowerCase() === 'yes';
  if (cache) {
    try { cache.put(OUTBOUND_MAIL_PAUSE_CACHE_KEY, paused ? 'yes' : 'no', OUTBOUND_MAIL_PAUSE_CACHE_SECONDS); } catch (err) { /* non-fatal */ }
  }
  __outboundMailPausedCache = paused;
  return paused;
}

function clearOutboundMailPauseCache() {
  const cache = tryGetScriptCache();
  if (!cache) return;
  try { cache.remove(OUTBOUND_MAIL_PAUSE_CACHE_KEY); } catch (err) { /* non-fatal */ }
}

/**
 * Is every message that would leave the organization being DIVERTED to the
 * office instead — the rehearsal switch rather than the pause?
 *
 * Read by `sendRationedEmail()` (76) and by the calendar-invite pass (33), and
 * nowhere else, so there are exactly two places this can be got wrong and both
 * are named in the banner over NOTIFICATION_TEST_MODE_OPTIONS (04). Cached the
 * two ways the pause is, for the same reason.
 *
 * Only the literal "Yes" diverts. See DEFAULT_NOTIFICATION_TEST_MODE for why
 * this fails open: a Config tab that is missing or mid-rebuild must never be
 * able to redirect a member's reminder into the office's inbox unasked.
 */
function isNotificationTestMode() {
  if (__notificationTestModeCache !== null) return __notificationTestModeCache;

  const cache = tryGetScriptCache();
  if (cache) {
    try {
      const cached = cache.get(NOTIFICATION_TEST_MODE_CACHE_KEY);
      if (cached === 'yes' || cached === 'no') {
        __notificationTestModeCache = cached === 'yes';
        return __notificationTestModeCache;
      }
    } catch (err) { /* cache is an optimization; never let it decide anything */ }
  }

  let raw = '';
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss ? ss.getSheetByName(SHEET_NAMES.CONFIG) : null;
    if (sheet) {
      raw = String(sheet.getRange(CONFIG_DATA_START_ROW,
        CONFIG_LAYOUT.TEST_MAIL.startCol).getValue() || '').trim();
    }
  } catch (err) {
    log(`\u26a0\ufe0f Could not read the ${CONFIG_LAYOUT.TEST_MAIL.title} section of Config (${err}) ` +
      `\u2014 mail goes where it is addressed.`);
  }

  const testing = raw === '' ? DEFAULT_NOTIFICATION_TEST_MODE : raw.toLowerCase() === 'yes';
  if (cache) {
    try {
      cache.put(NOTIFICATION_TEST_MODE_CACHE_KEY, testing ? 'yes' : 'no',
        NOTIFICATION_TEST_MODE_CACHE_SECONDS);
    } catch (err) { /* non-fatal */ }
  }
  __notificationTestModeCache = testing;
  return testing;
}

function clearNotificationTestModeCache() {
  const cache = tryGetScriptCache();
  if (!cache) return;
  try { cache.remove(NOTIFICATION_TEST_MODE_CACHE_KEY); } catch (err) { /* non-fatal */ }
}

/**
 * The gate itself. Call as the first line of a managed handler and return
 * immediately if it comes back false.
 *
 * `quiet` suppresses the toast for the hot path (onCalendarChange, which can
 * fire hundreds of times while a paused calendar is being edited); the log
 * line is always written, because "why did nothing happen?" has to be
 * answerable afterwards.
 */
function automationGateAllows(actionLabel, quiet) {
  if (isAutomationEnabled()) return true;
  const message = `⏸️ Automation is paused — "${actionLabel}" did nothing. ` +
    `Set Automation_Enabled back to "Yes" on the Config tab (${CONFIG_LAYOUT.AUTOMATION.title}) to resume.`;
  log(message);
  // AN ALERT WHERE THERE IS SOMEBODY TO READ ONE, the toast where there is not
  // (every trigger run). A toast lands in the corner of a sheet showing
  // Google's own "Running script…" banner and is gone before anybody looks up
  // — which is how a paused workbook came to look like a broken menu. See 99g.
  if (!quiet) explainRefusal(message);
  return false;
}

/**
 * The account recorded in Config as holding this project's triggers, or ''
 * when nobody has claimed them yet (in which case writeTriggers() lets the
 * first admin through and records them).
 */
function getTriggerOwner() {
  if (__triggerOwnerCache !== null) return __triggerOwnerCache;
  __triggerOwnerCache = readAutomationConfigCell(1).toLowerCase();
  return __triggerOwnerCache;
}

/**
 * Is the account running right now the recorded trigger owner?
 *
 * An UNCLAIMED project answers false — deliberately. "Nobody has claimed
 * these" is not permission to create them from whichever account happened to
 * click a menu item; it just means "Check Triggers" hasn't been run yet, and
 * that is the one path allowed to make the first claim.
 */
function isTriggerOwnerAccount() {
  const owner = getTriggerOwner();
  if (!owner) return false;
  const me = getCurrentUserEmail();
  return !!me && me === owner;
}

/** When the recorded owner last rebuilt the triggers — display only, '' if never. */
function getTriggersVerifiedAt() {
  return readAutomationConfigCell(2);
}

/**
 * Records `email` as the trigger owner and stamps the verification time.
 * Called by writeTriggers() after a successful rebuild, so the claim always
 * reflects an account that genuinely holds a live set rather than an
 * intention someone typed in.
 */
function claimTriggerOwnership(email) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss ? ss.getSheetByName(SHEET_NAMES.CONFIG) : null;
    if (!sheet) return;
    const section = CONFIG_LAYOUT.AUTOMATION;
    sheet.getRange(CONFIG_DATA_START_ROW, section.startCol + 1).setValue(email);
    sheet.getRange(CONFIG_DATA_START_ROW, section.startCol + 2)
      .setValue(Utilities.formatDate(new Date(), TIMEZONE, 'yyyy-MM-dd HH:mm'));
    __triggerOwnerCache = null;
  } catch (err) {
    // Not fatal: the triggers themselves were built successfully, and a
    // missing claim only costs the next admin a confirmation prompt.
    log(`⚠️ Triggers were rebuilt but the ownership claim could not be written to Config (${err}).`);
  }
}

/**
 * ONE OFFICE NOTE, HELD FOR THE MORNING DIGEST.
 *
 * This used to send a message there and then, to everyone ticked for
 * Sync_Digest, once per sync. Twenty-four syncs a day, each with its own
 * subject line, is how the office stopped reading any of them — so what it
 * says is now SPOOLED (see 88_office_daily_digest.gs) and goes out at 10am
 * with everything else the workbook did, to everyone on the table.
 *
 * The signature is unchanged, and so is the promise: it never throws — a
 * failed notification must not take down the sync that triggered it — and it
 * returns whether the office will hear about this.
 *
 * WHAT STILL GOES AT ONCE is notifyAdminUrgent() below, and only its two
 * callers. Everything reaching this one is something the office READS.
 */
function notifyAdmin(subject, body) {
  const heading = String(subject === null || subject === undefined ? '' : subject).trim();
  const line = String(body === null || body === undefined ? '' : body).trim();
  return spoolOfficeNote(heading || 'Notes', line || heading);
}

/**
 * THE MESSAGE THAT CANNOT WAIT UNTIL TEN TOMORROW.
 *
 * The behavior notifyAdmin() used to have, kept for the handful of faults a
 * desk may need to act on within the hour: a Quick Mark that would not save
 * (38) and a door sign-in that did not complete (72). Two callers, and a
 * third is a decision — anything the office merely needs to KNOW belongs in
 * the daily digest, which is the whole reason it exists.
 *
 * ONE MESSAGE, however many people are on it: the recipients go out as a
 * single comma-separated list, so a table with four names spends one message
 * rather than four. They see each other, which is right for an internal
 * report about the workbook.
 *
 * Sent to everyone ticked for Sync_Digest, FALLING BACK to every address on
 * the table when nobody is ticked. A fault report is the one message that must
 * not be silenced by an unticked box: the ticks say who wants the routine
 * traffic, and after the digest there is no routine traffic left for them to
 * say anything about.
 *
 * DELIBERATELY NOT RATIONED. Every send to somebody outside the office goes
 * through sendRationedEmail() (section 9f) and stops short of a floor; this
 * one is the floor's reason for existing. It is one message saying something
 * went wrong — quite possibly that mail is over quota — and holding back the
 * message that reports the shortage is exactly backwards.
 */
function notifyAdminUrgent(subject, body, options) {
  // QUIET HOURS (section 9g) reach even this one — nobody is at the desk at
  // 2am to act on it. It is FILED for the 10am digest rather than held, since
  // this path has no ledger and no next pass to retry it with.
  if (quietHoursHoldsUrgentMail()) {
    log(`\ud83c\udf19 Quiet hours \u2014 "${subject}" was filed for the office digest instead of sent.`);
    spoolOfficeNote('Urgent notices raised outside office hours',
      `${subject}: ${body}`);
    return false;
  }
  // `options.to` names the people THIS fault is about (the desk user whose mark
  // was lost) instead of the office table. The admin account is unmonitored,
  // so a fault is addressed to a person; Caroline is always on it.
  const named = options && Array.isArray(options.to) ? options.to : [];
  const ticked = adminEmailsForCategory('syncDigest');
  let emails = ticked.length > 0 ? ticked : getAllAdminNotificationEmails();
  if (named.length > 0) {
    emails = named.concat([MAIL_REPLY_TO])
      .map(a => String(a || '').trim().toLowerCase())
      .filter((a, i, all) => a && isPlausibleEmail(a) && all.indexOf(a) === i);
  }
  if (emails.length === 0) return false;
  const to = emails.join(',');
  try {
    MailApp.sendEmail({ to, subject, body, replyTo: MAIL_REPLY_TO, name: MAIL_SENDER_NAME });
    log(`Sent urgent admin notification to ${emails.join(', ')}: ${subject}`);
    return true;
  } catch (err) {
    log(`⚠️ Could not send admin notification to "${emails.join(', ')}" (${err}).`);
    return false;
  }
}

/**
 * A note filed under ONE category's name rather than the sync digest's.
 *
 * Spooled for the daily digest like everything else, and — since the digest
 * goes to the whole table — the category is now a HEADING rather than an
 * address list: `categoryKey` names the section the office reads it under.
 * A category nobody ticked no longer means "send nothing", because there is
 * no separate send for a tick to govern; the digest is one message and this
 * is a paragraph in it.
 */
function notifyAdminCategory(categoryKey, subject, body) {
  return spoolOfficeNote(subject || categoryKey, body);
}

/**
 * Per-run collector for things an admin should hear about. Sections are
 * only included in the digest if something was actually added to them, and
 * NO email is sent at all when the whole thing is empty — a quiet sync
 * stays quiet, which is the only way a notification like this stays worth
 * reading.
 */
let __adminDigest = null;

function noteForAdmin(category, message) {
  if (!__adminDigest) __adminDigest = {};
  if (!__adminDigest[category]) __adminDigest[category] = [];
  __adminDigest[category].push(message);
}

/**
 * NOTES THAT ARE FILED ONCE A DAY (Nov 2026). These are re-stated by every
 * sync for as long as the thing they describe is true — a lunch date with no
 * menu, a cancelled lunch somebody signed up for — so the same line was
 * spooled four times a day and printed as "4×". The first filing of the day
 * is the one the office needs; a repeat of the identical line that day is now
 * dropped rather than counted. A line that CHANGES (another name, a new date)
 * is new, and is filed as ever.
 */
const ADMIN_DIGEST_ONCE_A_DAY_CATEGORIES = [
  'Lunch needed with no menu set',
  '⚠️ Lunch cancelled with people signed up',
  'Waitlisted registrants'
];

/**
 * Notes that are FOLDED before they are filed: one line per group rather than
 * one per item. `render(items)` builds the line at flush time from every item
 * noted under `groupKey` this run. The waitlist is the case it exists for: a
 * form re-read for one full weekly class filed 306 lines in two minutes on
 * Nov 18 (34 people × 9 Wednesdays), each saying the same thing.
 */
let __adminDigestGroups = null;

function noteForAdminGrouped(category, groupKey, item, render) {
  if (!__adminDigestGroups) __adminDigestGroups = {};
  const byKey = __adminDigestGroups[category] || (__adminDigestGroups[category] = {});
  const group = byKey[groupKey] || (byKey[groupKey] = { items: [], render: render });
  group.items.push(item);
}

/** Turns every folded group into its one line on the ordinary collector. */
function renderAdminDigestGroups_() {
  const groups = __adminDigestGroups;
  __adminDigestGroups = null;
  if (!groups) return;
  Object.keys(groups).forEach(category => {
    Object.keys(groups[category]).forEach(key => {
      const group = groups[category][key];
      let line = '';
      try { line = group.render(group.items); } catch (err) { line = ''; }
      if (line) noteForAdmin(category, line);
    });
  });
}

/**
 * Files the accumulated notes for the office and resets the collector.
 *
 * ONE SPOOL ENTRY PER NOTE, not one per run. The daily digest coalesces
 * identical notes into a line with a count (see 88_office_daily_digest.gs), so
 * an hourly sync that cannot open the same form all day reads as one line
 * saying it happened twenty-four times — which it could not do if this handed
 * it one pre-formatted blob per run. `context` is carried on the heading, so
 * "Calendar sync" and "Form re-check" failing the same way stay two lines.
 */
function flushAdminDigest(context) {
  renderAdminDigestGroups_();
  const digest = __adminDigest;
  __adminDigest = null;
  if (!digest) return false;

  const categories = Object.keys(digest).filter(c => digest[c].length > 0);
  if (categories.length === 0) return false;

  let spooled = 0;
  categories.forEach(category => {
    const options = ADMIN_DIGEST_ONCE_A_DAY_CATEGORIES.indexOf(category) !== -1 ? { oncePerDay: true } : undefined;
    digest[category].forEach(message => {
      if (spoolOfficeNote(`${category} (${context})`, message, options)) spooled++;
    });
  });
  return spooled > 0;
}

function computeOrderAheadFlag(eventDate, submittedAt, orderAheadDays) {
  if (!eventDate || !submittedAt || !orderAheadDays) return '';
  const msPerDay = 24 * 60 * 60 * 1000;
  const daysNotice = Math.floor((eventDate - submittedAt) / msPerDay);
  if (daysNotice < 0) return '⚠️ Registered after the event date';
  if (daysNotice < orderAheadDays) return `⚠️ Only ${daysNotice}d notice (need ${orderAheadDays}d)`;
  return '';
}


