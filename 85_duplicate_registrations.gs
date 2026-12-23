// ============================================================================
// 85. DUPLICATE REGISTRATIONS  (review them, then collapse them)
// ============================================================================
//
// ONE PERSON, ONE SESSION, TWO ROWS. It happens every week and never for one
// reason:
//
//   • somebody registers on the form and is then signed in at the door as a
//     walk-in, because the desk could not find them in the list;
//   • a form is submitted twice — the confirmation page did not load, so they
//     pressed the button again;
//   • a family member fills it in under a slightly different spelling, and
//     "Bob Smith" and "Bob (Robert) Smith" are two people to a workbook and
//     one person to everybody else;
//   • a club catch-up books a place the person had already booked by hand.
//
// The cost is not tidiness. Two rows are two seats against a capacity, two
// meals against a catering count, and two lines on the sign-in sheet with the
// marks split across them — so the desk ticks one, the kitchen counts the
// other, and the roster says the class is full when it is not.
//
// WHY THIS IS A REVIEW AND NOT A SWEEP. Two rows for one person on one session
// are USUALLY a duplicate and not always: a name common enough to be shared
// ("Mary Kelly") is two people, and a person who cancelled and signed up again
// is one person with two decisions. Nothing in this workbook can tell those
// apart, and quietly merging either is worse than leaving both. So this lists
// what it found, says what each group looks like, and merges only what
// somebody ticks. Section 79's Member_Roll dedupe folds duplicates on every
// write because a roll of PEOPLE has an answer that is safe by default; a
// registration is a record of something that happened, and it does not.
//
// WHAT COUNTS AS ONE PERSON, and it is deliberately generous — see
// duplicateRegistrationKey() for why a review can afford to be. The same
// SESSION (date + building + canonical title, not Event_ID: an appointment day
// is one calendar event per slot and a [Shared] program one per building, so a
// form row and a door row on one class carry two ids), the same kind of person
// (Person_Type, with a blank read as Registrant because that is what the door
// writes — a registrant and their guest are still two people who share a
// session and often a surname), and the same name once the spelling is worn
// down: case and spacing (normalizeNameKey), the correction map an earlier
// merge left behind (canonicalMemberName), the PARENTHETICAL — "Bob (Robert)
// Smith", 'Robert "Bob" Smith' and "Bob Smith" are one man, which is what
// parseMemberName() is for (section 77) — and then the accents, the
// punctuation, the suffix, "Smith, Bob", and the middle name or initial that
// one form asks for and another does not.
//
// WHAT IS LEFT ALONE. A CANCELLED or superseded row is never grouped with a
// live one. "They cancelled and then signed up again" is the history the
// cancellation writer (section 71) exists to keep, and folding the two
// together would erase the cancellation and keep the seat count right by
// accident.
//
// WHAT COLLAPSING DOES, exactly, and it is additive in every column — the same
// rule mergeMemberRollRows() follows, for the same reason: everything on
// either row was put there by somebody, and a merge that drops an answer is a
// merge nobody can undo.
//
//   • the marks (Attended, Lunch_Served, Contacted, Confirmed) are OR-ed — a
//     tick on either row is a tick;
//   • the meal counts take the MAXIMUM per column by default — the two rows
//     are usually two records of ONE person's meal, and adding them is how a
//     duplicate becomes a double order — but the dialog offers the other
//     answer, because the other case is real and costs a lunch: two people
//     entered under one spelling (a couple registered by telephone as
//     "Bob Bond"), where one meal is one meal too few. The choice is made per
//     press, on the whole batch, and it is stated in the summary;
//   • Party_Size takes the maximum, for the same reason;
//   • text columns keep what the surviving row has, and take the other row's
//     where the survivor's cell is empty; the two notes columns are JOINED
//     when they differ, because choosing between two typed sentences on
//     somebody's behalf is how a note about a wheelchair ramp disappears;
//   • the status is the most ACTIVE of the group (Active beats Waitlisted),
//     since the person is coming either way and a stale waitlist row must not
//     take the seat back off them.
//
// AND WHAT MAKES IT STICK. Dropping a row is not enough on its own where the
// two rows were spelled differently: the next import reads the response under
// the old spelling, finds no row with that key, and writes it straight back.
// So a merge across two spellings ALSO remembers the correction
// (rememberMemberNameCorrection, section 77) — which is what makes every
// future response arrive under the surviving name — and tombstones the dropped
// key (section 28). Where the two rows had the SAME key, neither is needed and
// neither is done: the import matches existing rows by that key and appends
// nothing, and a tombstone on it would suppress the row that was KEPT.
// ============================================================================

/** How far back the review looks. Older than this is archive, not a duplicate to fix. */
const DUPLICATE_REGISTRATIONS_WINDOW_BACK_DAYS = 120;
/** And how far forward — wide enough to cover anything with a form open. */
const DUPLICATE_REGISTRATIONS_WINDOW_FORWARD_DAYS = 180;

/** Statuses that mean this row is not a live registration and never groups with one. */
const DUPLICATE_REGISTRATIONS_DEAD_STATUSES = ['Cancelled', 'Superseded'];

/** Program_Status values in order of how ACTIVE they are — the survivor takes the first one present. */
const DUPLICATE_REGISTRATIONS_STATUS_RANK = ['Active', 'Waitlisted', ''];

/**
 * What a merge does with the meals, and the only thing about a collapse the
 * person pressing it gets to choose.
 *
 * 'one'  — the highest count on any row in the group (the default, and right
 *          for the duplicate this file was written for: one person, twice).
 * 'add'  — the counts summed, for two PEOPLE who ended up under one spelling.
 *          Nobody's lunch is dropped; the seat count is still one row, which
 *          is why the summary says so out loud.
 */
const DUPLICATE_REGISTRATIONS_MEAL_MODES = ['one', 'add'];
const DUPLICATE_REGISTRATIONS_DEFAULT_MEAL_MODE = 'one';

/** Reads the dialog's answer, defaulting rather than throwing: an unknown mode is 'one'. */
function duplicateRegistrationMealMode(requested) {
  const want = String(requested || '').trim().toLowerCase();
  return DUPLICATE_REGISTRATIONS_MEAL_MODES.indexOf(want) !== -1
    ? want : DUPLICATE_REGISTRATIONS_DEFAULT_MEAL_MODE;
}

/** MENU ENTRY: show what looks like a duplicate, and collapse what is ticked. */
function showDuplicateRegistrationsDialog() {
  // Open to whoever can open the workbook (Dec 2026): the name is no longer on
  // ADMIN_GATED_ACTIONS (01), so this check passes for everyone. It stays at
  // the call site so re-gating is one line in 01, not an edit here.
  if (!requireAuthorizedAdmin('Collapse Duplicate Registrations')) return;
  if (isBootstrapActive()) {
    toastIfPossible(bootstrapBusyMessage());
    return;
  }
  const groups = findDuplicateRegistrationGroups();
  if (groups.length === 0) {
    toastIfPossible('No duplicate registrations found in the last few months.');
    return;
  }
  const html = HtmlService.createHtmlOutput(buildDuplicateRegistrationsHtml(groups))
    .setWidth(720)
    .setHeight(660);
  SpreadsheetApp.getUi().showModalDialog(html, 'Review Duplicate Registrations');
}

/**
 * The identity a duplicate is judged on: one session, one person, one kind of
 * person. Returns '' for a row that cannot be judged at all.
 *
 * DELIBERATELY LOOSER THAN AN EXACT MATCH ON THREE CELLS, because this is a
 * REVIEW: a group somebody unticks costs a glance, and a duplicate this never
 * offers costs a seat, a meal and a split set of marks that nobody finds. The
 * first version keyed on Event_ID, the raw Person_Type and the normalized
 * spelling, and missed the three duplicates that actually turn up:
 *
 *   • THE SESSION, not the calendar event. A person who registered on the form
 *     and was then signed in at the door is two rows on one class — and often
 *     two Event_IDs, because an appointment day is typed as one event per slot
 *     and a [Shared] program as one per building. Judged on date + location +
 *     canonical title (duplicateRegistrationSessionKey), those two rows are
 *     one session again. Event_ID is still the fallback for a row that has no
 *     date to be placed by.
 *   • A BLANK Person_Type is a registrant. The door writes rows that leave it
 *     empty; the import fills it in. A guest still never groups with the
 *     person who brought them.
 *   • THE SPELLING, further than the nickname. duplicateRegistrationNameKey()
 *     also takes the accents off, drops the punctuation and the suffix, reads
 *     "Smith, Bob" as "Bob Smith", and keys on the FIRST and LAST name only —
 *     so a middle name or an initial typed on one row and not the other is one
 *     person, not two.
 */
function duplicateRegistrationKey(row, map) {
  const sessionKey = duplicateRegistrationSessionKey(row, map);
  const nameKey = duplicateRegistrationNameKey(row[map['Name']]);
  if (!sessionKey || !nameKey) return '';
  return `${sessionKey}|${nameKey}|${duplicateRegistrationPersonType(row[map['Person_Type']])}`;
}

/**
 * Which SESSION a row belongs to, for grouping purposes: the date, the
 * building and the canonical program title, which is the unit a person thinks
 * in and the unit a capacity is set on. Falls back to the Event_ID where the
 * row carries no date — better a narrow key than none.
 *
 * quickMarkTitleKey() rather than the raw title, for the reason the desk's
 * index uses it: a lunch-only row whose dish was retyped is still the same
 * sitting.
 */
function duplicateRegistrationSessionKey(row, map) {
  const date = coerceDate(row[map['Event_Date']]);
  const title = quickMarkTitleKey(row[map['Event']]);
  if (date && title) {
    const location = String(row[map['Location']] || '').trim().toLowerCase();
    return `s:${formatDateKey(date)}|${location}|${title.toLowerCase()}`;
  }
  return String(row[map['Event_ID']] || '').trim();
}

/** A blank Person_Type is a registrant — the door leaves it empty, the import fills it in. */
function duplicateRegistrationPersonType(value) {
  const type = normalizeNameKey(value);
  return type || 'registrant';
}

/** Suffixes that are a courtesy and never a difference between two people. */
const DUPLICATE_REGISTRATIONS_NAME_SUFFIXES = ['jr', 'sr', 'ii', 'iii', 'iv', 'md', 'phd', 'esq'];

/**
 * The spelling reduced to the person: canonicalMemberName() first (so a
 * correction somebody already made is applied), parseMemberName() second (so
 * the parenthetical or the quoted nickname is lifted off), then the wear a
 * name picks up between one keyboard and another.
 *
 * FIRST AND LAST ONLY. "Robert J. Smith", "Robert James Smith" and "Robert
 * Smith" are one man on a roster of a few hundred people, and the middle name
 * is exactly the part one form asks for and another does not. It is also the
 * one loosening here that can put two people in a group — a family with a
 * shared first and last name and different middle ones — which is why the
 * dialog lists every spelling it found and merges nothing on its own.
 */
function duplicateRegistrationNameKey(rawName) {
  const raw = String(rawName || '').trim();
  if (!raw) return '';
  const parsed = parseMemberName(canonicalMemberName(raw));
  let text = String(parsed.name || raw);
  // Accents off, so Núñez and Nunez are one surname.
  if (text.normalize) text = text.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  // "Smith, Bob" is how a roll exports and how nobody types a form.
  const comma = text.indexOf(',');
  if (comma > 0) text = `${text.slice(comma + 1)} ${text.slice(0, comma)}`;
  // The apostrophe is DELETED and the rest turned into a space: O'Brien is one
  // surname and splitting it would key this person on "Brien".
  const parts = normalizeNameKey(text.replace(/['’`]/g, '').replace(/[.\-]/g, ' '))
    .split(' ')
    .filter(part => part && DUPLICATE_REGISTRATIONS_NAME_SUFFIXES.indexOf(part) === -1);
  if (parts.length === 0) return '';
  if (parts.length === 1) return parts[0];
  return `${parts[0]} ${parts[parts.length - 1]}`;
}

/**
 * The key the IMPORT matches an existing row on (section 28), which is a
 * different and stricter thing than the key this file groups duplicates by.
 * Used to decide whether a dropped row needs a tombstone.
 */
function registrantImportKey(row, map) {
  return registrantTombstoneKey(row[map['Event_ID']], row[map['Name']], row[map['Person_Type']]);
}

/** True for a row whose registration has already ended — see the banner. */
function isDeadRegistrationRow(row, map) {
  const status = String(row[map['Program_Status']] || '').trim();
  return DUPLICATE_REGISTRATIONS_DEAD_STATUSES.indexOf(status) !== -1;
}

/**
 * Every group of two or more live rows inside the window that name the same
 * person on the same session.
 *
 * Returns [{ key, label, detail, count, spellings }], newest session first —
 * the shape the dialog draws and the shape collapseDuplicateRegistrationGroups()
 * is handed back.
 */
function findDuplicateRegistrationGroups() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(SHEET_NAMES.REGISTRANT_DASH);
  if (!sheet) return [];

  const headers = HEADERS.All_Registrants;
  const map = getIndexMap(headers);
  const backKey = formatDateKey(new Date(Date.now() - DUPLICATE_REGISTRATIONS_WINDOW_BACK_DAYS * 86400000));
  const forwardKey = formatDateKey(new Date(Date.now() + DUPLICATE_REGISTRATIONS_WINDOW_FORWARD_DAYS * 86400000));

  const byKey = {};
  getSectionedRows(sheet, headers, 'Event_ID').forEach(row => {
    if (isDeadRegistrationRow(row, map)) return;
    const key = duplicateRegistrationKey(row, map);
    if (!key) return;
    const date = coerceDate(row[map['Event_Date']]);
    if (!date) return;
    const dateKey = formatDateKey(date);
    if (dateKey < backKey || dateKey > forwardKey) return;
    if (!byKey[key]) byKey[key] = { key, dateKey, date, rows: [], spellings: [] };
    byKey[key].rows.push(row);
    const spelling = String(row[map['Name']] || '').trim();
    if (spelling && byKey[key].spellings.indexOf(spelling) === -1) byKey[key].spellings.push(spelling);
  });

  return Object.keys(byKey)
    .map(k => byKey[k])
    .filter(group => group.rows.length > 1)
    .sort((a, b) => (a.dateKey < b.dateKey ? 1 : (a.dateKey > b.dateKey ? -1 : 0)))
    .map(group => {
      const first = group.rows[0];
      const name = group.spellings.join('  /  ');
      return {
        key: group.key,
        count: group.rows.length,
        // BOTH SPELLINGS IN THE LABEL, where there are two: it is the one
        // thing that tells somebody at a glance whether this is a duplicate or
        // two people who happen to share a name.
        label: `${name} — ${formatDateLabel(group.date)} · ` +
          `${String(first[map['Event']] || '').trim() || '(untitled)'} ` +
          `(${String(first[map['Location']] || '').trim()}) — ${group.rows.length} rows`,
        detail: describeDuplicateRegistrationGroup(group.rows, map)
      };
    });
}

/** One line per row in a group, so somebody can see what would be folded together. */
function describeDuplicateRegistrationGroup(rows, map) {
  return rows.map(row => {
    const bits = [];
    const source = String(row[map['Form_Source']] || '').trim();
    bits.push(source ? source.replace(/^=HYPERLINK\(.*?,\s*"?|"?\)$/g, '') : 'typed in');
    const status = String(row[map['Program_Status']] || '').trim();
    if (status) bits.push(status);
    if (isTruthyCheckbox(row[map['Attended']])) bits.push('marked attended');
    const meals = Number(row[map['Meals_Ordered']]) || 0;
    if (meals > 0) bits.push(`${meals} meal(s)`);
    const notes = String(row[map['Admin_Notes']] || '').trim();
    if (notes) bits.push('has notes');
    return `${String(row[map['Name']] || '').trim()} — ${bits.join(' · ')}`;
  });
}

/**
 * Which row of a group survives: the one with the most to lose.
 *
 * A row that came from a FORM RESPONSE first (it has a Party_ID, so it is the
 * one the import will go on updating), then whichever row has the most cells
 * filled in. The merge is additive either way, so this decides whose Name
 * spelling and whose Event_ID row the group keeps, not which answers survive.
 */
function pickSurvivingRegistrantRow(rows, map) {
  let best = rows[0];
  let bestScore = -1;
  rows.forEach(row => {
    const filled = row.filter(cell => String(cell === null || cell === undefined ? '' : cell).trim() !== '').length;
    const score = (String(row[map['Party_ID']] || '').trim() ? 1000 : 0) + filled;
    if (score > bestScore) { best = row; bestScore = score; }
  });
  return best;
}

/** Joins two typed notes rather than picking one. Identical notes are one note. */
function joinRegistrantNotes(kept, absorbed) {
  const a = String(kept || '').trim();
  const b = String(absorbed || '').trim();
  if (!b || a === b) return a;
  return a ? `${a}\n${b}` : b;
}

/**
 * Folds `absorbed` into `kept` in place, by the rules in this file's banner.
 * Additive in every column.
 */
function mergeRegistrantRow(kept, absorbed, map, mealMode) {
  const mode = duplicateRegistrationMealMode(mealMode);
  REGISTRANT_DAYOF_COLUMNS.concat(LEADER_FLAG_COLUMNS).forEach(h => {
    if (map[h] === undefined) return;
    if (isTruthyCheckbox(absorbed[map[h]])) kept[map[h]] = true;
  });
  // The meals, and PARTY_SIZE WITH THEM under 'add': if the two rows were two
  // people, the row that stays is a party of both of them, and a party size
  // that still says one is the same lost person in a different column.
  REGISTRANT_MEAL_COUNT_COLUMNS.concat(['Meals_Ordered', 'Party_Size']).forEach(h => {
    if (map[h] === undefined) return;
    const mine = Number(kept[map[h]]) || 0;
    const theirs = Number(absorbed[map[h]]) || 0;
    if (mode === 'add') {
      if (mine || theirs) kept[map[h]] = mine + theirs;
    } else if (theirs > mine) {
      kept[map[h]] = theirs;
    }
  });
  ['Admin_Notes', 'Leader_Notes'].forEach(h => {
    if (map[h] === undefined) return;
    kept[map[h]] = joinRegistrantNotes(kept[map[h]], absorbed[map[h]]);
  });
  // THE MOST ACTIVE STATUS IN THE GROUP. A person with one Active row and one
  // Waitlisted row has a seat; keeping the waitlist row's word for it would
  // take it away on a merge nobody asked to be a demotion.
  ['Program_Status', 'Lunch_Status'].forEach(h => {
    if (map[h] === undefined) return;
    const mine = DUPLICATE_REGISTRATIONS_STATUS_RANK.indexOf(String(kept[map[h]] || '').trim());
    const theirs = DUPLICATE_REGISTRATIONS_STATUS_RANK.indexOf(String(absorbed[map[h]] || '').trim());
    if (theirs !== -1 && (mine === -1 || theirs < mine)) kept[map[h]] = absorbed[map[h]];
  });
  // Everything else: keep what the survivor has, take the other row's where
  // the survivor's cell is empty. A blank is not an answer, so filling it in
  // from the row about to go is never a loss.
  Object.keys(map).forEach(h => {
    if (map[h] === undefined) return;
    if (String(kept[map[h]] === null || kept[map[h]] === undefined ? '' : kept[map[h]]).trim() !== '') return;
    kept[map[h]] = absorbed[map[h]];
  });
}

/**
 * Called from the dialog. Collapses each ticked group into one row.
 *
 * UNDER THE SYNC LOCK, for the reason deleteRegistrationsForSections() takes
 * it: this reads the whole tab, folds rows together and writes it back, and a
 * sync running alongside would write its own copy over the result — restoring
 * every row this just merged away.
 *
 * Returns a human-readable summary for the dialog to show.
 */
function collapseDuplicateRegistrationGroups(groupKeys, mealMode) {
  // No admin check (Dec 2026): anyone who can open the workbook may fold what
  // they ticked. Re-gate by adding the action back to ADMIN_GATED_ACTIONS (01)
  // and asking isAdminGatedAction() here before isAuthorizedAdmin().
  if (isAdminGatedAction('Collapse Duplicate Registrations') && !isAuthorizedAdmin()) {
    return '⚠️ Collapsing duplicate registrations is an admin action — ask an admin to run it.';
  }
  const wanted = new Set((groupKeys || []).map(k => String(k || '').trim()).filter(Boolean));
  if (wanted.size === 0) return '⚠️ No duplicates were selected.';

  const lock = workbookLock();
  if (!lock.tryLock(SYNC_LOCK_WAIT_MS)) {
    return '⚠️ A sync is running right now — try again in a moment.';
  }
  try {
    return collapseDuplicateRegistrationGroupsInternal(wanted, duplicateRegistrationMealMode(mealMode));
  } finally {
    lock.releaseLock();
  }
}

function collapseDuplicateRegistrationGroupsInternal(wanted, mealMode) {
  const mode = duplicateRegistrationMealMode(mealMode);
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(SHEET_NAMES.REGISTRANT_DASH);
  if (!sheet) return '⚠️ There is no registrants tab yet.';

  const headers = HEADERS.All_Registrants;
  const map = getIndexMap(headers);
  const allRows = getSectionedRows(sheet, headers, 'Event_ID');

  // Group again from the sheet as it stands rather than trusting what the
  // dialog was drawn from: the rows may have moved since it opened, and a key
  // that no longer names two rows is simply nothing to do.
  const groups = {};
  allRows.forEach(row => {
    if (isDeadRegistrationRow(row, map)) return;
    const key = duplicateRegistrationKey(row, map);
    if (!key || !wanted.has(key)) return;
    if (!groups[key]) groups[key] = [];
    groups[key].push(row);
  });

  const dropped = [];
  const droppedNeedingTombstone = [];
  const renames = [];
  let collapsed = 0;
  Object.keys(groups).forEach(key => {
    const rows = groups[key];
    if (rows.length < 2) return;
    const kept = pickSurvivingRegistrantRow(rows, map);
    const keptName = String(kept[map['Name']] || '').trim();
    // THE SURVIVOR'S ID BEFORE ANYTHING IS FOLDED INTO IT.
    // ledgerIdForRegistrantRow() resolves on Event_ID | name | Person_Type, and
    // mergeRegistrantRow() fills the survivor's blanks from the row it absorbs
    // — including, on a group spanning two Event_IDs, that row's. Asked after
    // the merge it could resolve the absorbed registration and hand the merge
    // the id it is about to declare dead.
    const keptId = ledgerIdForRegistrantRow(kept, map);
    rows.forEach(row => {
      if (row === kept) return;
      const absorbedId = ledgerIdForRegistrantRow(row, map);
      const absorbedName = String(row[map['Name']] || '').trim();
      mergeRegistrantRow(kept, row, map, mode);
      // THE ARITHMETIC IS THE ENTRY'S, not something the replay works out
      // later (§2, row 7). By the time anybody folds this the two rows cannot
      // be seen separately, so the merge's own answer — the meal mode applied,
      // the marks OR-ed, the most active status kept — is written down here
      // and the fold assigns it rather than re-deriving a number the desk was
      // never shown.
      appendLedgerEntry(makeLedgerEntry({
        kind: LEDGER_KINDS.MERGED,
        source: LEDGER_SOURCES.DEDUPE,
        registrationId: keptId,
        eventId: kept[map['Event_ID']],
        name: kept[map['Name']],
        personType: kept[map['Person_Type']],
        partyId: map['Party_ID'] === undefined ? '' : kept[map['Party_ID']],
        // `absorbedName` is the spelling that disappears from the roster, so
        // a leader's alert can say that line was a duplicate (99zzr) rather
        // than a dropout: the entry itself is filed under the survivor's name.
        payload: Object.assign({ absorbed: absorbedId, absorbedName: absorbedName },
          ledgerPayloadFromRow(kept, map)),
        note: `Collapsed with ${String(row[map['Name']] || '').trim() || 'a duplicate row'} — ` +
          `meals ${mode === 'add' ? 'added together' : 'taken as the larger of the two'}.`
      }));
      dropped.push(row);
      const goneName = String(row[map['Name']] || '').trim();
      // ONLY WHERE THE IMPORT WOULD WRITE THE ROW BACK — judged on the key the
      // import itself matches on (Event_ID | spelling | Person_Type), not on
      // the looser key this file groups by. Same import key as the row that
      // stayed: nothing re-creates it, and a tombstone on that key would
      // suppress the row that was KEPT. A different one — a second spelling,
      // and now also a second Event_ID, since a group can span two calendar
      // events for one session — is a row the next sync brings straight back.
      if (registrantImportKey(row, map) !== registrantImportKey(kept, map)) {
        droppedNeedingTombstone.push(row);
      }
      // The rename is the durable half, and it is about SPELLING alone: two
      // rows spelled the same on two Event_IDs need no correction remembered.
      if (goneName && normalizeNameKey(goneName) !== normalizeNameKey(keptName)) {
        renames.push({ absorbed: goneName, kept: keptName });
      }
    });
    collapsed++;
  });

  if (dropped.length === 0) {
    return '⚠️ Nothing to collapse — those rows are no longer duplicates.';
  }

  const keepRows = allRows.filter(row => dropped.indexOf(row) === -1);

  // Before the write, like the deletion path: a row removed on purpose that is
  // not remembered comes straight back on the next import.
  if (droppedNeedingTombstone.length > 0) recordRegistrantTombstones(droppedNeedingTombstone, map);
  // And the durable half of the same problem: from here on, a response under
  // the absorbed spelling arrives as the name that was kept. Same reasoning as
  // writeMemberRollTab() (section 79).
  renames.forEach(r => rememberMemberNameCorrection(r.absorbed, r.kept));

  renderRegistrantsSheet(false, keepRows);
  try {
    const registrySheet = ss.getSheetByName(SHEET_NAMES.PROGRAM_DASHBOARD);
    if (registrySheet) recomputeEventRegistryCounts(registrySheet, sheet, keepRows);
    updateMasterLunchDashboard(keepRows);
  } catch (err) {
    log(`⚠️ Collapsed ${dropped.length} duplicate row(s), but could not recalculate the counts (${err}).`);
    return `Collapsed ${dropped.length} duplicate row(s) — but the seat and meal counts could not be ` +
      `recalculated (${err}). Run Update Everything Now to bring them back in line.`;
  }

  const message = `Collapsed ${collapsed} duplicate registration(s), removing ${dropped.length} extra row(s). ` +
    `Every mark, meal and note from the removed rows was kept on the row that stayed. ` +
    (mode === 'add'
      ? `Meals were ADDED TOGETHER, so the row that stayed orders for everybody who was merged into it — ` +
        `check the name on it still describes who is coming.`
      : `Meals took the highest count on any row, not the total.`) +
    (renames.length > 0
      ? ` ${renames.length} row(s) were spelled differently — those spellings now file under the name that ` +
        `was kept, so the next sync will not write them back.`
      : '');
  log(`collapseDuplicateRegistrationGroups: ${message}`);
  return message;
}

/** The dialog's markup. Inline, so this project stays a single .gs file. */
function buildDuplicateRegistrationsHtml(groups) {
  const groupTags = groups.map(g =>
    `<div class="group">
       <label class="row"><input type="checkbox" name="group" value="${escapeHtmlForDialog(g.key)}" checked>
       <b>${escapeHtmlForDialog(g.label)}</b></label>
       <ul>${g.detail.map(d => `<li>${escapeHtmlForDialog(d)}</li>`).join('')}</ul>
     </div>`).join('\n');

  return `
<style>
  body { font-family: Arial, Helvetica, sans-serif; font-size: 13px; color: #222; margin: 12px; }
  h3 { margin: 0 0 6px 0; font-size: 15px; }
  p.hint { color: #666; margin: 0 0 10px 0; line-height: 1.4; }
  #groups { border: 1px solid #ccc; border-radius: 4px; padding: 8px; height: 340px; overflow-y: auto; }
  .group { padding: 6px 0; border-bottom: 1px solid #eee; }
  .group ul { margin: 4px 0 0 24px; padding: 0; color: #555; }
  label.row { display: block; padding: 2px 0; }
  button { background: #1A73E8; color: #fff; border: 0; border-radius: 4px; padding: 8px 16px;
           font-size: 13px; cursor: pointer; margin-top: 14px; }
  button.plain { background: #5F6368; margin-left: 8px; }
  button[disabled] { background: #9aa0a6; cursor: default; }
  fieldset#meals { margin-top: 12px; border: 1px solid #ccc; border-radius: 4px; padding: 8px 10px; }
  fieldset#meals legend { font-weight: bold; padding: 0 4px; }
  fieldset#meals label.row { color: #444; line-height: 1.4; padding: 3px 0; }
  #status { margin-top: 12px; min-height: 18px; font-weight: bold; line-height: 1.5; }
  .ok { color: #188038; } .err { color: #C5221F; }
</style>
<h3>Duplicate registrations</h3>
<p class="hint">
  Each group below is <b>one person on one session with more than one row</b> — usually somebody who
  registered on the form and was then signed in at the door, or a form submitted twice. Collapsing a group
  keeps <b>one</b> row and moves every mark, meal count and note onto it; meals take the highest number
  on any row in the group, never the total.
</p>
<p class="hint">
  Untick anything that is really two people with the same name. Cancelled rows are never listed:
  somebody who cancelled and signed up again has two rows on purpose.
</p>
<div id="groups">${groupTags}</div>

<fieldset id="meals">
  <legend>What should happen to the meals?</legend>
  <label class="row"><input type="radio" name="meal" value="one" checked>
    <b>One person, one meal</b> — keep the highest count on any row. The usual answer: these rows are
    one person who answered the lunch question twice.</label>
  <label class="row"><input type="radio" name="meal" value="add">
    <b>Merge the names but add the meals up</b> — for two people entered under one spelling
    (a couple registered over the telephone). Nobody's lunch is dropped; the party size adds too.</label>
</fieldset>

<button id="go" onclick="submit()">Collapse the ticked groups</button>
<button class="plain" onclick="none()">Untick all</button>
<div id="status"></div>
<script>
  function none() {
    [].slice.call(document.querySelectorAll('input[name=group]')).forEach(function (el) { el.checked = false; });
  }
  function submit() {
    var picked = [].slice.call(document.querySelectorAll('input[name=group]:checked')).map(function (el) { return el.value; });
    if (picked.length === 0) { say('Tick at least one group first.', 'err'); return; }
    document.getElementById('go').disabled = true;
    say('Working… this can take a moment.', '');
    google.script.run
      .withSuccessHandler(function (msg) {
        document.getElementById('go').disabled = false;
        say(msg, msg.indexOf('\\u26a0') === 0 ? 'err' : 'ok');
      })
      .withFailureHandler(function (err) {
        document.getElementById('go').disabled = false;
        say('Failed: ' + err.message, 'err');
      })
      .collapseDuplicateRegistrationGroups(picked, mealMode());
  }
  function mealMode() {
    var el = document.querySelector('input[name=meal]:checked');
    return el ? el.value : 'one';
  }
  function say(msg, cls) {
    var el = document.getElementById('status');
    el.textContent = msg;
    el.className = cls;
  }
</script>`;
}
