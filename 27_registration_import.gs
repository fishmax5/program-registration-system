// ============================================================================
// 5. REGISTRATION IMPORT & WAITLISTING  (syncRegistrations)
// ============================================================================

function getLastSyncTime() {
  const stored = PropertiesService.getScriptProperties().getProperty(LAST_SYNC_PROP_KEY);
  return stored ? new Date(stored) : new Date(0);
}

function setLastSyncTime(date) {
  PropertiesService.getScriptProperties().setProperty(LAST_SYNC_PROP_KEY, date.toISOString());
}

function syncRegistrations(e) {
  // The instant import's safety net (99zr): a submission queued with nothing
  // armed to import it is armed again, every hour, whether or not this hour
  // imports. One property read when the feature is off.
  if (e && e.triggerUid) kickInstantImportIfOwed_();
  if (!registrationSyncDueFromTrigger_(e)) return;
  if (!automationGateAllows('Sync Registrations')) return;
  recordHandlerRun('syncRegistrations');

  if (isBootstrapActive()) {
    // SAID WHERE SOMEBODY CAN SEE IT when a person is driving. This used to be
    // a log line and nothing else, so pressing "Sync Registrations" during a
    // stuck sweep looked exactly like a menu item that does nothing. See 99g.
    explainRefusal(`Nothing was imported: ${bootstrapBusyMessage()}`);
    return;
  }

  // THE NIGHTLY JOB'S BELT (99j): the 3am trigger runs the ledger checkpoint;
  // this runs it if that trigger is missing or failed. No CSV since Nov 25
  // 2026. All three never throw.
  ensureRegistrantSnapshotTrigger_();
  ensurePublicSnapshotTrigger_();
  retireRetiredSignInSheetState_(); // sign-in sheets retired Nov 2026; never throws (16)
  snapshotRegistrantsIfDue_();
  applySystemTabVisibilityIfDue_(); // once a day; never throws. See 99zp.

  // THE DOOR'S QUEUE GOES IN FIRST, before this run takes the lock and starts
  // rewriting the rows those marks land on. Queued marks are applied by row
  // match, not row number, so ordering is not a correctness question — but a
  // mark applied before the sync is one the sync's own reads can see, and one
  // the roster rebuild at the end of this function will carry. See
  // flushCheckInQueue().
  flushCheckInQueue({ waitMs: SYNC_LOCK_WAIT_MS });

  // ONE SLICE OF THE SYNC. The lock, the budget, the hand-off when the budget
  // is spent and the words at the end of it all live in
  // 98_registration_sync_slices.gs; what is left in this file is the IMPORT
  // itself, below. `openWindow` is what makes this the run that decides the
  // sync clock's next value — a hand-off carries the window this opened.
  const outcome = runRegistrationSyncSlice({ openWindow: true });

  // THE LISTS ARE REBUILT ONCE THE WINDOW IS DONE, not once per slice, and
  // outside the lock — see warmQuickMarkAfterSync_().
  if (outcome && outcome.finished) warmQuickMarkAfterSync_();
}

/**
 * THE HALF THAT CANNOT LOSE ANYTHING: every form's new responses, into rows,
 * onto the Registrants tab.
 *
 * Returns how many units of work this slice got through, which is what tells
 * the sliced-job runner whether the run stalled. Sets `plan.importDone` when
 * every form in the window has been read — and only then is the sync clock
 * advanced, because a window with unread forms in it is a window that has to
 * be read again. See the banner in 98_registration_sync_slices.gs.
 */
function runRegistrationImportPhase(sync) {
  const plan = sync.plan;
  const ss = sync.ss;
  migrateLegacySheetNames(ss);
  const registrySheet = sync.registrySheet;
  const registrantsSheet = sync.registrantsSheet;

  const lastSync = new Date(plan.lastSync);
  const orderAheadDays = getOrderAheadDays();

  // One read of each tab up front; both registry-derived structures below
  // are built from the same rows rather than scanning the sheet twice.
  const sessionRows = sync.sessionRows();
  const registryIndex = buildRegistryIndex(registrySheet);
  const existingRows = getSectionedRows(registrantsSheet, HEADERS.All_Registrants, 'Event_ID');
  const protectedKeys = getProtectedRegistrantKeys(existingRows);
  const existingRowIndex = getExistingRegistrantIndex(existingRows);
  // What each session is already holding, so this run's waitlist decisions
  // start from the truth rather than from zero — see seedRegistryOccupancy().
  seedRegistryOccupancy(registryIndex, existingRows);
  // The sessions with no form, which the index leaves out — only the standing
  // lists read these. See buildFormlessSessionEntries().
  const formlessSessions = buildFormlessSessionEntries(registrySheet);
  seedRegistryOccupancy(formlessSessions, existingRows);

  // THE WORK LIST IS THE PLAN'S, not this execution's. A first slice writes it
  // down; a resume slice reads what is left of it. Recomputing it here would
  // be reading a session table that the previous slice's own writes have
  // already changed, which is how a form gets read twice and another not at
  // all.
  //
  // Less the forms whose programs ENDED a week or more ago (99ze): closed, and
  // read once more after closing, they cannot be holding a response — and
  // they were most of this list on a workbook that has run for a year.
  //
  // Less, too, the forms linked to the shared responses spreadsheet whose tab
  // has not grown since the last window (99zr) — a no-op unless that feature
  // is on, and never a skip of anything it cannot vouch for. An instant import
  // (`plan.eventImport`) arrives with its list already made: the forms its
  // submit trigger queued.
  if (!plan.pendingFormIds) {
    plan.pendingFormIds = withoutUnchangedSharedResponseForms_(
      withoutEndedForms(getDistinctFormIds(registrySheet), lastSync), plan);
    plan.formsRead = 0;
  }

  // A FORM MARKED FOR A FULL RE-IMPORT JOINS THE PLAN, on whichever slice is
  // running. The list above is deliberately the plan's and not this
  // execution's, for the reason just given — but a mark made while a plan is
  // already in flight must not have to wait for that plan to finish, and a
  // form no session row names is not in that list at all, which is exactly the
  // form a re-import is always needed for. So it is ADDED rather than
  // recomputed: the plan's own progress, and its count of what is left, are
  // untouched. See REGISTRATION_BACKFILL_PROP_KEY (99).
  //
  // ON THE PLAN, not on this slice, and read back here: a mark is cleared when
  // the WINDOW closes, which can be several slices after the slice that did
  // the reading. A per-execution list would be empty by then, and the mark
  // would never be cleared — the form would be re-read from the epoch on every
  // plan, forever. It is also what stops a form already read this plan being
  // added back to the list below on the next slice.
  const backfillsRead = plan.backfillsRead || (plan.backfillsRead = []);
  // An instant import reads only what was submitted to; the marks are the
  // periodic window's, because only it can clear them (it moves the clock).
  const backfillFormIds = plan.eventImport ? [] : pendingBackfillFormIds();
  const joiningNow = backfillFormIds.filter(id =>
    plan.pendingFormIds.indexOf(id) === -1 && backfillsRead.indexOf(id) === -1);
  if (joiningNow.length > 0) plan.pendingFormIds = plan.pendingFormIds.concat(joiningNow);
  if (backfillFormIds.length > 0) {
    log(`Registration sync: ${backfillFormIds.length} form(s) marked for re-import are read from the ` +
      `beginning, not from the sync clock.`);
  }

  const newRows = [];
  // Two things gathered across every response and written ONCE, below: club
  // joins, and the appointment requests nobody could book a time for (see
  // ASSISTANCE_NO_TIME_CHOICE). A tab rewrite per submission would be both
  // slow and, on a busy sync, a lot of re-reads of a tab being changed.
  const collectors = { clubJoins: [], assistanceRequests: [] };

  let formsThisSlice = 0;
  while (plan.pendingFormIds.length > 0) {
    // CHECKED BETWEEN FORMS, never inside one: a response half-imported is a
    // registrant row half-built, and there is no state that could resume from
    // the middle of one. A form is the smallest unit this can stop on.
    if (sync.outOfTime() && formsThisSlice > 0) break;
    const formId = plan.pendingFormIds[0];
    // THE WHOLE FORM IS INSIDE THE GUARD, not just the open.
    //
    // It used to be only FormApp.openById(), on the reasoning that opening is
    // where access is decided — but getResponses() and getItems() are separate
    // calls that reach the same file and can be refused on their own, and a
    // refusal there was an uncaught throw that ended the ENTIRE sync. One form
    // shared wrongly therefore stopped every OTHER form's registrations from
    // being imported, stopped the dashboards being rebuilt, and left
    // LAST_FORM_SYNC_TIME unadvanced so the next run did the same thing again.
    // A form that cannot be read is one form's problem; it must not be the
    // workbook's.
    // WHEN THIS FORM'S READ BEGAN, for the instant import (99zr): a queued
    // submission is only taken off its queue if it was queued before this.
    if (plan.readStartedAt) plan.readStartedAt[formId] = Date.now();
    try {
      const form = openFormCached(formId);
      // From the sync clock normally; from the beginning for a marked form.
      // See backfillSinceFor() for why a backfill reads everything rather than
      // guessing at a date.
      const responses = form.getResponses(backfillSinceFor(formId, lastSync));
      if (isFormMarkedForBackfill(formId) && backfillsRead.indexOf(formId) === -1) backfillsRead.push(formId);
      if (responses.length > 0) {
        const formIndex = getFormItemIndex(form); // ONE getItems() round trip for every response on this form
        responses.forEach(response => {
          const rowsForResponse = processFormResponse(formIndex, response, registryIndex, protectedKeys,
            existingRowIndex, orderAheadDays, collectors);
          newRows.push(...rowsForResponse.filter(Boolean));
        });
      }
    } catch (err) {
      log(`⚠️ Could not read form ${formId}: ${err}`);
      // No baseline is recorded for a form that was not read (99zr), so the
      // next window reads it again whatever its response tab says.
      plan.unreadFormIds = (plan.unreadFormIds || []).concat([formId]);
      // WHICH PROGRAMS HAVE JUST STOPPED IMPORTING, and whether this workbook's
      // own form registry disagrees with the Form_ID column that named this
      // form. Both notes below used to say the form ID and the error and
      // nothing else, which is a line nobody can act on and — when the cause
      // is a Form_ID left pointing at a form that has since been deleted —
      // the only trace an entire program's registrations leave as they stop
      // arriving. See describeUnimportedFormPointer() (99) for what it can
      // work out for free, and for why the fix is two steps rather than one.
      let impact = '';
      try {
        impact = describeUnimportedFormPointer(formId, sessionRows, getIndexMap(HEADERS.All_Program_Sessions));
      } catch (describeErr) {
        // Diagnostics must never be able to turn one unreadable form into a
        // failed sync. The bare note below is still sent.
        log(`ℹ️ Could not work out what form ${formId} affects (${describeErr}).`);
      }
      // A PERMISSION FAILURE IS REPAIRABLE, and the repair is worth trying
      // from here: this account may hold the file even though the call that
      // failed did not go through Drive. When it works, the next run imports
      // normally and nobody has to do anything. When it does not — because
      // this is the account that cannot reach the file — the admin digest
      // says which form and names the menu item that fixes it, run by the
      // account that owns it.
      if (isPermissionError(err)) {
        const opened = openUpFileToAnyoneWithLink(formId, `registration form ${formId}`);
        noteForAdmin('Forms that could not be read',
          `${describeFormLink(formId)} refused this account (${err}). ` +
          (opened.openedUp
            ? `Its sharing has just been opened to anyone with the link, so the next sync should import it.`
            : `Its sharing could NOT be changed from here. Sign in as the account that created it and run ` +
              `🔧 Admin ▸ 🔓 Open Up Form Sharing. Until then this form's registrations are not being imported.`) +
          (impact ? ` ${impact}` : ''));
      } else {
        noteForAdmin('Forms that could not be opened',
          `${describeFormLink(formId)} could not be opened — ${err}.` + (impact ? ` ${impact}` : ''));
      }
    }
    // OFF THE LIST WHETHER IT WAS READ OR REFUSED. A form this account cannot
    // open will refuse the next slice too, and leaving it at the head of the
    // list would be a window that can never close.
    plan.pendingFormIds.shift();
    plan.formsRead = (plan.formsRead || 0) + 1;
    formsThisSlice++;
  }

  const allFormsRead = plan.pendingFormIds.length === 0;

  flushPersistentRegistries(); // one write for every all-dates entry recorded above

  // The roster is updated BEFORE the catch-up below reads it, so somebody who
  // joined a club in this very sync is booked into its sessions on the same
  // run rather than waiting an hour for the next one.
  sync.step('updating the club roster', () => upsertClubMembers(collectors.clubJoins));

  // Guarded on its own: somebody asking for an appointment we cannot offer is
  // worth recording, and is never worth failing an import over.
  try {
    recordAssistanceRequests(collectors.assistanceRequests);
  } catch (err) {
    log(`⚠️ Could not file this run's appointment requests (${err}) — the registrations themselves are fine.`);
    noteForAdmin('Appointment requests needing a date',
      `${collectors.assistanceRequests.length} request(s) could not be written to ` +
      `"${SHEET_NAMES.ASSISTANCE_REQUESTS}": ${err}`);
  }

  // Deliberately AFTER the import loop above: bringing a form built on an
  // older template up to date replaces its questions, and a response that
  // hadn't been imported yet would lose its answers with them. WHICH IS ALSO
  // WHY THIS WAITS FOR EVERY FORM TO HAVE BEEN READ: a slice that ran out of
  // budget with forms still pending is holding un-imported responses on those
  // very forms, and rewriting one now is the way to lose them for good.
  //
  // FIRST THE REPAIRS, THEN THE REBUILDS. A form whose only problem is one a
  // migration can write in place is fixed here and stamped current, so the
  // rebuild pass below skips it entirely — and the five rebuilds an execution
  // can afford are left for the forms that genuinely need one. Ordering it the
  // other way round would rebuild a form this could have fixed with four
  // writes. See 68_form_state_migrations.gs for the standing rule.
  //
  // Both take this slice's deadline: they open forms one at a time and defer
  // the rest, which is exactly what a budget is for.
  //
  // NOT on an instant import (99zr): it read a handful of forms, and these
  // two passes are the scheduled sync's to run once the whole window is in.
  if (allFormsRead && !plan.eventImport) {
    sync.step('repairing forms in place', () =>
      runFormStateMigrations(registrySheet, sessionRows, { deadline: sync.deadline }));

    sync.step('bringing forms onto the current template', () =>
      migrateFormsToCurrentTemplate(registrySheet, sessionRows, { deadline: sync.deadline }));
  }

  // Catch up "sign up for all dates" registrants on Grouped-series forms
  // whose date list has grown since they originally registered.
  sync.step('catching up "every date" registrants', () =>
    applyAllDatesCatchup(registryIndex, protectedKeys, existingRowIndex, orderAheadDays, newRows));

  // ...and club members onto every upcoming session of their club, whichever
  // form now covers it. This is the step that makes a membership outlive the
  // form it was created on — see applyClubRosterCatchup().
  sync.step('catching up club members', () =>
    applyClubRosterCatchup(registryIndex, protectedKeys, existingRowIndex, orderAheadDays, newRows,
      formlessSessions));

  // BEFORE the tab is rewritten: a Dropped or Waitlisted tick the office made
  // on All_Registrants (the staff tick columns, 99zze) is a cancellation or a
  // waitlisting, and until it became one it was a column nothing read while
  // the seat stayed full. The leaders' own sheets are view-only lists since
  // Nov 2026 and nothing is read back from them. Guarded, because a bad row
  // must not be able to stop the registration import.
  try {
    // See applyLeaderDropsAsCancellations() for why it stamps these rows rather
    // than going through cancelRegistrantRows() — the tab is written below.
    applyLeaderDropsAsCancellations(existingRows);
    // ...and the tick beside it, which was a note for exactly as long. Two-way,
    // so a seat that comes free can be given back by unticking the box that
    // gave it up. AFTER the drops, on purpose: a row cancelled a line above is
    // refused here rather than being put in a queue it has left.
    applyLeaderWaitlistTicks(existingRows, sessionRows);
  } catch (err) {
    log(`⚠️ Could not apply this run's Dropped / Waitlisted ticks (${err}) — the registrations themselves are fine.`);
  }

  const combinedRegistrantRows = existingRows.concat(newRows);
  // BEFORE the write, so every consumer of these rows below — the Registrants
  // tab, the dashboards, the program leader sheets, the sign-in sheets — sees
  // the phone number and email the workbook already knows, not the blanks a
  // club catch-up or a door sign-in left. Fills blanks only; see
  // applyMemberRollContacts().
  sync.step('filling in known contact details', () => applyMemberRollContacts(combinedRegistrantRows));
  // THE ONE STEP WHOSE FAILURE STOPS THE CLOCK. Everything else here can be
  // skipped and picked up next hour; this is the write that puts the imported
  // registrations on the sheet, and if it does not land, advancing
  // LAST_FORM_SYNC_TIME would mean those responses are never read again.
  const registrantsWritten = sync.step('writing the Registrants tab', () => {
    // THE LEDGER FIRST, IN THE SAME STEP (§2: append first, then do what you
    // do now). buildRegistrantRow() composed an entry for every row this slice
    // built and handed them up through 99k's compose buffer; they reach the
    // ledger's own buffer HERE, beside the write of the rows they describe, so
    // that a slice which ran out of budget mid-loop records exactly the
    // registrations it wrote and no others.
    //
    // A composition that throws stops the write: `sync.step` records the
    // failure, the clock does not move, and the responses are read again next
    // hour. That is the bargain §2 asks for — better to re-read a form than to
    // take a registration that leaves no record.
    appendLedgerEntries(takeImportLedgerEntries());
    //
    // SKIPPED WHEN IT WOULD WRITE WHAT IS THERE (99zg) — which is most hours.
    // These rows were read off the tab this run, so anything changed since the
    // last render (a hand edit, a desk patch, an import) makes them hash
    // differently and the tab is drawn as before.
    renderRegistrantsSheet(false, combinedRegistrantRows, { skipIfUnchanged: true });
    return true;
  }) === true;
  if (registrantsWritten) sync.setRegistrantRows(combinedRegistrantRows);
  plan.registrantsWritten = registrantsWritten;

  // AFTER THE WRITE, and only once the whole window is in: a form is never
  // closed with a response on it this sync has not put on the tab. See 99ze
  // for the one further read a closed form is still owed.
  if (allFormsRead && registrantsWritten && !plan.eventImport) {
    sync.step('closing forms whose programs have ended', () =>
      closeEndedForms(sessionRows, { deadline: sync.deadline }));
  }

  plan.importedRows = (plan.importedRows || 0) + newRows.length;
  plan.problems = (plan.problems || []).concat(sync.problems.splice(0));

  // THE CLOCK MOVES ONLY WHEN THE WHOLE WINDOW IS IN. Not when some of the
  // forms were read, and not when the write did not land: either way the next
  // run has to read the same responses again, which is the whole point of a
  // sync clock.
  //
  // AN INSTANT IMPORT NEVER MOVES IT (99zr). It read some forms from the
  // current clock; the periodic window still reads them, so a response can be
  // read twice (a patch in place) and never skipped.
  if (plan.eventImport) {
    if (allFormsRead) plan.importDone = true;
  } else if (allFormsRead && registrantsWritten) {
    setLastSyncTime(new Date(plan.windowOpenedAt));
    // The response-tab row counts this window saw at its opening become the
    // baseline the next window compares against (99zr; a no-op when off).
    commitSharedResponseBaseline_(plan);
    // THE SAME CONDITION, and for the same reason: a re-import has landed on
    // the tab only when the whole window is in and the write went through, so
    // that is when the mark that asked for it stops being owed. Read off the
    // PLAN, because the slice that read the form may not be this one.
    clearBackfillMarks(plan.backfillsRead || []);
    plan.importDone = true;
  } else if (!allFormsRead) {
    log(`Registration sync: ${plan.formsRead} form(s) read, ${plan.pendingFormIds.length} to go — ` +
      `handing the rest to a follow-up run. The sync clock stays where it was.`);
  } else {
    // The rows did not land. There is nothing a follow-up run can do about
    // that which the next hourly one will not, so the window closes here and
    // the clock stays put.
    plan.importDone = true;
  }

  return formsThisSlice + 1;
}

// sessionRows dropped: getSectionedRows() below is now the per-execution cache
// (08_execution_caches.gs), so a caller re-reading right after
// syncRegistrationsInternal()'s own top-of-run read gets the same array back
// for free — the hand-threaded parameter would only have duplicated it.
function getDistinctFormIds(registrySheet) {
  const headers = HEADERS.All_Program_Sessions;
  const rows = getSectionedRows(registrySheet, headers, 'Event_ID');
  const map = getIndexMap(headers);
  const values = rows.map(row => row[map['Form_ID']]);
  return Array.from(new Set(values.filter(Boolean)));
}

/**
 * Maps "Form_ID|Plain Session Label" -> { eventId, maxCapacity, eventDate,
 * location, cleanTitle }. The label is exactly what a grid row on that form
 * says once its meal/capacity hints are stripped (formatSessionLabel() /
 * stripMealHint()) — including the location on a cross-location form, which
 * is what keeps two sites' sessions on the same date resolving to two
 * different registry entries instead of one.
 */
function buildRegistryIndex(registrySheet) {
  const index = {};
  const headers = HEADERS.All_Program_Sessions;
  const rows = getSectionedRows(registrySheet, headers, 'Event_ID');
  const map = getIndexMap(headers);
  const labelOptionsByForm = buildLabelOptionsByForm(rows, map);
  const sharedFormIds = getSharedFormIdSet();
  const altLabels = {};
  rows.forEach(row => {
    const formId = row[map['Form_ID']];
    const eventDateRaw = row[map['Event_Date']];
    if (!formId || !eventDateRaw) return;
    const eventDate = coerceDate(eventDateRaw);
    if (!eventDate) return;
    const location = row[map['Location']] || '';
    const cleanTitle = row[map['Clean_Title']] || '';
    const opts = labelOptionsByForm[formId] || {};
    const label = formatSessionLabel(eventDate, location, opts.showLocation, cleanTitle, opts.showTitle);
    index[`${formId}|${label}`] = sessionRegistryEntry_(row, map, formId, eventDate, sharedFormIds);
    // THE OTHER SPELLING OF THIS SESSION'S LABEL — with the location if the
    // form's labels leave it off, without it if they carry it. Collected here
    // and resolved below.
    const altLabel = formatSessionLabel(eventDate, location, !opts.showLocation, cleanTitle, opts.showTitle);
    if (altLabel !== label) {
      const altKey = `${formId}|${altLabel}`;
      if (!altLabels[altKey]) altLabels[altKey] = new Set();
      altLabels[altKey].add(label);
    }
  });
  attachRegistryLabelAliases_(index, altLabels);
  return index;
}

/**
 * ONE SESSION ROW AS THE IMPORT SEES IT — the entry buildRegistryIndex() files
 * under "Form_ID|label", and the same entry buildFormlessSessionEntries()
 * returns for a session that has no form. Built in one place so the two can
 * never disagree about what a session is (its program key above all, which is
 * what a standing list is matched against).
 */
function sessionRegistryEntry_(row, map, formId, eventDate, sharedFormIds) {
  const location = row[map['Location']] || '';
  const cleanTitle = row[map['Clean_Title']] || '';
  const isClub = isClubColumnValue(row[map['Club']]);
  return {
    formId,
    eventId: row[map['Event_ID']],
    maxCapacity: Number(row[map['Max_Capacity']]) || 0,
    // "This session takes nobody else, whatever the number beside it says."
    // Read per SESSION, like the capacity it overrides — see
    // WAITLIST_ONLY_TAG and processFormResponse(). Absent on a workbook still
    // on the old layout, which reads as false: the column is the only place
    // this is ever stated, so a missing one states nothing.
    waitlistOnly: map['Waitlist_Only'] !== undefined &&
      isWaitlistOnlyColumnValue(row[map['Waitlist_Only']]),
    eventDate,
    // What the session's clock time reads as on the registrant rows built
    // from this entry — see formatTimeRange().
    eventTime: formatTimeRange(eventDate, map['Event_End'] === undefined ? '' : row[map['Event_End']]),
    // The three facts an APPOINTMENT booking needs and a date booking never
    // asks for: where the session ends (so its slots can be re-derived), how
    // long one slot is, and whether the program limits repeat visits. All
    // three are '' / 0 on every ordinary session — see ASSISTANCE_TAG.
    eventEnd: map['Event_End'] === undefined ? null : coerceDate(row[map['Event_End']]),
    slotMinutes: map['Slot_Minutes'] === undefined ? 0 : (Number(row[map['Slot_Minutes']]) || 0),
    maxPerMonth: map['Max_Per_Month'] === undefined ? 0 : (Number(row[map['Max_Per_Month']]) || 0),
    isAssistance: map['Personalized_Assistance'] !== undefined &&
      isAssistanceColumnValue(row[map['Personalized_Assistance']]),
    location,
    cleanTitle,
    isClub,
    // A club's roster is keyed by the PROGRAM, which is why this is computed
    // per session rather than per form — see computeClubKey().
    clubKey: isClub ? computeClubKey(cleanTitle, location, sharedFormIds.has(formId)) : '',
    // THE SAME KEY, COMPUTED FOR EVERY SESSION. A standing place on a
    // program is a Club_Members row, and staff can now add one from the
    // desk to a program that carries no [Club] tag at all (see
    // addStandingListMember()) — a Zoom class whose regulars have never
    // filled in a form is the case this was asked for. So the roster is
    // matched against this, and `isClub` goes on meaning only what it ever
    // meant: whether the public FORM offers to join.
    programKey: computeClubKey(cleanTitle, location, sharedFormIds.has(formId))
  };
}

/**
 * THE SESSIONS buildRegistryIndex() LEAVES OUT: the ones with no Form_ID.
 *
 * The index is keyed by form, because it exists to match a form's responses
 * back to a session, and a session nobody can register for has no responses
 * to match. That was right for the index and wrong for the one other thing
 * that read it: applyClubRosterCatchup() (41) took its list of sessions from
 * the index too, so a standing list on a [No Registration] program booked
 * nobody into any date written after the tag went on. The rows written
 * BEFORE the tag keep their Form_ID (updateRegistrationLinkCells, 23) and so
 * kept working, which is why it went unnoticed: an invitation-only class that
 * took its form down in December stayed booked through February and then
 * went quiet from March, when the sync first wrote dates with no form.
 *
 * Returned as a plain list, NOT merged into the index, because a dozen callers
 * walk Object.keys(registryIndex) as "the sessions on this form", and a
 * form-less session filed under "|label" would be counted on a form it is not
 * on. One entry per Event_ID, past sessions included (the catch-up skips those
 * itself, as it does for the index's).
 */
function buildFormlessSessionEntries(registrySheet) {
  const headers = HEADERS.All_Program_Sessions;
  const rows = getSectionedRows(registrySheet, headers, 'Event_ID');
  const map = getIndexMap(headers);
  const sharedFormIds = getSharedFormIdSet();
  const seen = new Set();
  const entries = [];
  rows.forEach(row => {
    if (String(row[map['Form_ID']] || '').trim()) return;
    const eventId = String(row[map['Event_ID']] || '').trim();
    if (!eventId || seen.has(eventId)) return;
    const eventDate = coerceDate(row[map['Event_Date']]);
    if (!eventDate) return;
    seen.add(eventId);
    entries.push(sessionRegistryEntry_(row, map, '', eventDate, sharedFormIds));
  });
  return entries;
}

/**
 * A grid row labelled the OTHER way round still finds its session — when only
 * one session could be meant.
 *
 * A form's labels name a location or they do not, and the two sides that
 * decide it have disagreed: a program moved to another building (99zy) leaves
 * a form whose rows span two buildings (so this index expects "· Building")
 * while a refresh from the calendar had written labels without it, or the
 * reverse. Responses to the labels actually on the form then matched nothing
 * and were dropped with no warning. formShowsLocationForGroup() (09) makes the
 * two sides agree from now on; this is what reads the responses already
 * submitted against the other spelling.
 *
 * An alias is kept only when it names exactly ONE session and is not itself
 * a real label — "Tue 9/16" on a form with sessions at two buildings that day
 * is genuinely ambiguous and stays unresolved. Stored NON-ENUMERABLE, because
 * a dozen callers walk Object.keys(registryIndex) as "the sessions on this
 * form", and an alias there would be a session counted twice.
 */
function attachRegistryLabelAliases_(index, altLabels) {
  const aliases = {};
  Object.keys(altLabels || {}).forEach(altKey => {
    if (index[altKey]) return;
    const targets = Array.from(altLabels[altKey]);
    if (targets.length === 1) aliases[altKey] = targets[0];
  });
  Object.defineProperty(index, '__labelAliases', { value: aliases, enumerable: false });
}

/**
 * Normalizes a name for IDENTITY purposes only (dedup / manual-edit
 * protection / the "sign up for all dates" registry) — "Jane Smith" and
 * "jane smith " are the same person. Display values (the Name column
 * itself) always keep the original, as-typed casing/spacing.
 *
 * INTERNAL runs of whitespace collapse too, which is not fussiness: these
 * names are typed by the public into a form and by staff into Quick Mark, and
 * "Jane  Smith" with a stray second space is the single most common way one
 * person becomes two. Two rows on Member_Roll, Times_Seen split across them,
 * a club membership that doesn't match the registration, and a Quick Mark
 * dropdown offering the same person twice — all from a keystroke nobody can
 * see. A tab or a newline pasted mid-name does the same thing, so \s+ rather
 * than just the space.
 */
function normalizeNameKey(name) {
  return String(name || '').trim().replace(/\s+/g, ' ').toLowerCase();
}



// ---------------------------------------------------------------------------
// Every three hours, not every hour
// ---------------------------------------------------------------------------

/**
 * EVERY THREE HOURS (October 2026). A sync that imports nobody still opens
 * forms, reads tabs and holds the workbook, and the desk felt it: Quick Mark
 * and the Registrants tab were "in the middle of an update" for a good part of
 * every hour. A registration taking up to three hours to reach the tab is fine
 * for sessions booked days ahead; anybody who needs it sooner presses
 * "Sync Registrations only", which is never held back.
 *
 * The trigger still fires hourly, because `everyHours()` accepts 1, 2, 4, 6, 8
 * or 12 and nothing between — and keeping it hourly is also what lets an
 * installed trigger pick this up with no migration. A trigger run passes an
 * event object; a menu press and the four internal callers do not.
 */
const REGISTRATION_SYNC_EVERY_HOURS = 3;

/** When the last TRIGGER-started sync began, in ms. Versioned like every stored value. */
const REGISTRATION_SYNC_LAST_TIMED_PROP_KEY = 'REGISTRATION_SYNC_LAST_TIMED_V1';

/**
 * Ten minutes of slack, because an hourly trigger drifts by minutes within its
 * hour: without it a run at 12:58 after one at 10:02 would wait for 13:58.
 */
const REGISTRATION_SYNC_INTERVAL_SLACK_MS = 10 * 60 * 1000;

/**
 * Should this call import? Always for a call that is not a timed trigger.
 * For a timed one, only once the interval is up — and it claims the slot as
 * it answers yes, so the next two hourly firings stand down. Never throws:
 * a property that cannot be read means run, which is what the hourly
 * schedule always did.
 */
function registrationSyncDueFromTrigger_(e, nowMs) {
  if (!e || !e.triggerUid) return true;
  const now = nowMs || Date.now();
  try {
    const props = PropertiesService.getScriptProperties();
    const last = Number(props.getProperty(REGISTRATION_SYNC_LAST_TIMED_PROP_KEY)) || 0;
    const interval = REGISTRATION_SYNC_EVERY_HOURS * 3600 * 1000 - REGISTRATION_SYNC_INTERVAL_SLACK_MS;
    if (last && now - last < interval && now >= last) return false;
    props.setProperty(REGISTRATION_SYNC_LAST_TIMED_PROP_KEY, String(now));
    return true;
  } catch (err) {
    return true;
  }
}
