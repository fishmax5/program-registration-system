/**
 * WHAT THE DIALOG ACTUALLY CALLS. The stored index if there is one, a freshly
 * built one if there isn't.
 *
 * The build is the expensive part — it reads five tabs — and it is the same
 * answer for every person who opens the dialog in the next few hours. At a
 * sign-in desk the dialog is opened, closed and reopened all morning, and
 * paying for that read every time is what made "just load the three locations"
 * a twenty-second wait. Now the first open of a shift pays it and every one
 * after that is a cache read.
 */
function getQuickMarkIndex() {
  // Cache, then tab, then build — cheapest first. See
  // QUICK_MARK_INDEX_SHEET_NAME for why the tab is worth having as well as the
  // cache: a cache miss is normal and a rebuild is the thing with a queue
  // behind it.
  const cached = readCachedQuickMarkIndex();
  if (cached) return cached;
  const stored = readSheetQuickMarkIndex();
  if (stored) {
    // Put it back in the cache on the way past, so the NEXT open is the fast
    // read rather than this one again.
    writeCachedQuickMarkIndex(stored);
    return stored;
  }
  return refreshQuickMarkIndex();
}

/**
 * Menu entry: rebuild the stored lists now, so the next dialog open is both
 * instant AND current. Same work the ↻ link inside the dialog does.
 */
function rebuildQuickMarkListsNow() {
  const started = new Date();
  const index = refreshQuickMarkIndex();
  warmCheckInStore(); // the door reads its own store — rebuild both or neither
  const seconds = ((new Date() - started) / 1000).toFixed(1);
  const message = `Quick Mark lists rebuilt: ${index.sessions.length} session(s), ` +
    `${index.members.length} name(s) — took ${seconds}s, and the dialog will now open instantly ✅`;
  log(`rebuildQuickMarkListsNow: ${message}`);
  toastIfPossible(message);
}

/**
 * The "show older sessions" button: the same lists reaching back
 * QUICK_MARK_OLDER_PAST_DAYS. Built on request and NEVER stored, so the shared
 * copy every other open reads stays small enough to ship inside the dialog.
 */
function getQuickMarkIndexWithOlder() {
  return buildQuickMarkIndex({ pastDays: QUICK_MARK_OLDER_PAST_DAYS });
}

/** Builds the index, stores it, and hands it back. The ↻ link, and the warmer. */
function refreshQuickMarkIndex() {
  const index = buildQuickMarkIndex();
  writeCachedQuickMarkIndex(index);
  writeSheetQuickMarkIndex(index);
  return index;
}

/**
 * Rebuilds the stored index off the hot path, so the desk never waits for it.
 *
 * Called at the end of a registrations sync — the moment the lists have just
 * changed and nobody is looking at the dialog. Never allowed to throw: a
 * warmer that breaks a sync would be worse than a cold cache, which costs one
 * slow dialog open and nothing else.
 */
function warmQuickMarkIndexCache() {
  try {
    refreshQuickMarkIndex();
    log('warmQuickMarkIndexCache: Quick Mark lists rebuilt and stored — the next dialog opens instantly.');
  } catch (err) {
    log(`ℹ️ Could not pre-build the Quick Mark lists (${err}) — the dialog will build them when it opens.`);
  }
  // The door's rosters, warmed at the same moment and for the same reason —
  // the registrant rows have just changed and nobody is standing at the desk.
  // Its own try/catch lives inside it; a failure here costs one slow roster
  // load and nothing else. See section 16c.
  warmCheckInStore();
}

/**
 * REBUILDS THE LISTS ONLY IF THERE ARE NONE STORED — the other half of the
 * bargain warmQuickMarkIndexCache() makes.
 *
 * The warm above runs at the end of a registrations sync, which is hourly. In
 * between, everything that adds a name or a session to the lists drops them
 * (invalidateQuickMarkIndexCache) — a desk registration, a walk-in, a form
 * import — and from that moment until the next sync there is nothing stored
 * for showQuickMarkDialog() to inline. The dialog then opens on "Loading the
 * sessions…" and the desk waits out a five-tab build with somebody standing
 * there, which is the one wait this whole cache exists to remove.
 *
 * So it is rebuilt on the five-minute pass the door's queue already runs on
 * (flushCheckInQueueTrigger), where nobody is waiting for it. Cheap when there
 * is nothing to do — a cache read, and a tab read behind it — which is the
 * normal case, and the reason this can afford to run that often.
 */
function warmQuickMarkIndexIfCold() {
  try {
    if (readCachedQuickMarkIndex() || readSheetQuickMarkIndex()) return;
    refreshQuickMarkIndex();
    log('warmQuickMarkIndexIfCold: the Quick Mark lists were cold and have been rebuilt.');
  } catch (err) {
    log(`ℹ️ Could not pre-build the Quick Mark lists on the five-minute pass (${err}).`);
  }
}

/**
 * Drops the stored index. Called by everything that can add a NAME or a
 * SESSION to the lists — a walk-in, a desk registration, a registrations
 * import — so nobody is ever offered a dropdown that has just gone wrong.
 *
 * NOT called by an ordinary attendance or lunch tick: those change a cell on a
 * row that is already in the index, and rebuilding five tabs to record that
 * nothing about the lists changed is the cost this cache exists to avoid.
 */
function invalidateQuickMarkIndexCache() {
  // The door's rosters go with them: they are built from the same rows, by the
  // same events, and a stored roster missing a name somebody just registered
  // is the same bug one screen over. See section 16c.
  clearCheckInStore();
  // The durable copy first, and unconditionally: a workbook with no script
  // cache at all still has the tab, and returning early on a missing cache is
  // how the stale-tab bug survived its own invalidation.
  clearSheetQuickMarkIndex();
  const cache = tryGetScriptCache();
  if (!cache) return;
  try {
    const manifest = cache.get(QUICK_MARK_CACHE_KEY);
    cache.remove(QUICK_MARK_CACHE_KEY);
    const count = manifest ? (JSON.parse(manifest).chunks || 0) : 0;
    const keys = [];
    for (let i = 0; i < count; i++) keys.push(`${QUICK_MARK_CACHE_KEY}_${i}`);
    if (keys.length > 0) cache.removeAll(keys);
  } catch (err) { /* a cache is an optimization; never let it decide anything */ }
}

/**
 * Empties the hidden index tab, leaving the tab itself in place — the next
 * refresh rewrites it, and a missing tab and an empty one are read the same
 * way (readSheetQuickMarkIndex() returns null for both).
 */
function clearSheetQuickMarkIndex() {
  try {
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(QUICK_MARK_INDEX_SHEET_NAME);
    if (!sheet) return;
    if (sheet.getLastRow() >= QUICK_MARK_INDEX_FIRST_ROW) {
      sheet.getRange(QUICK_MARK_INDEX_FIRST_ROW, 1,
        sheet.getLastRow() - QUICK_MARK_INDEX_FIRST_ROW + 1, 1).clearContent();
    }
  } catch (err) {
    log(`ℹ️ Could not clear the stored Quick Mark lists on ${QUICK_MARK_INDEX_SHEET_NAME} (${err}).`);
  }
}

/**
 * Is a stored index one THIS version of the script can serve? See
 * QUICK_MARK_INDEX_SCHEMA. A copy with no stamp at all predates the stamp and
 * is therefore certainly stale.
 */
function isCurrentQuickMarkIndex(index) {
  return !!index && index.schema === QUICK_MARK_INDEX_SCHEMA && Array.isArray(index.sessions);
}

/** The stored index, or null for a miss, an unreadable entry, or no cache at all. */
function readCachedQuickMarkIndex() {
  const cache = tryGetScriptCache();
  if (!cache) return null;
  try {
    const manifest = cache.get(QUICK_MARK_CACHE_KEY);
    if (!manifest) return null;
    const { chunks } = JSON.parse(manifest);
    if (!chunks || chunks < 1) return null;
    const keys = [];
    for (let i = 0; i < chunks; i++) keys.push(`${QUICK_MARK_CACHE_KEY}_${i}`);
    const parts = cache.getAll(keys);
    let packed = '';
    for (let i = 0; i < chunks; i++) {
      // A chunk can expire on its own, and half an index is not an index.
      if (parts[keys[i]] === undefined || parts[keys[i]] === null) return null;
      packed += parts[keys[i]];
    }
    const index = JSON.parse(unpackCachedText(packed));
    if (!isCurrentQuickMarkIndex(index)) return null;
    index.fromCache = true;
    return index;
  } catch (err) {
    log(`ℹ️ Could not read the stored Quick Mark lists (${err}) — rebuilding them.`);
    return null;
  }
}

/** Stores `index`, silently doing nothing if it is too big or the cache is unavailable. */
function writeCachedQuickMarkIndex(index) {
  const cache = tryGetScriptCache();
  if (!cache) return;
  try {
    const packed = packCachedText(JSON.stringify(index));
    const chunks = Math.ceil(packed.length / QUICK_MARK_CACHE_CHUNK_CHARS);
    if (chunks > QUICK_MARK_CACHE_MAX_CHUNKS) {
      log(`ℹ️ The Quick Mark lists are too large to store (${packed.length} chars) — ` +
        `the dialog will rebuild them each time it opens.`);
      return;
    }
    const values = {};
    for (let i = 0; i < chunks; i++) {
      values[`${QUICK_MARK_CACHE_KEY}_${i}`] =
        packed.substring(i * QUICK_MARK_CACHE_CHUNK_CHARS, (i + 1) * QUICK_MARK_CACHE_CHUNK_CHARS);
    }
    cache.putAll(values, QUICK_MARK_CACHE_SECONDS);
    // The manifest LAST, so a reader can never find a manifest pointing at
    // chunks that aren't written yet.
    cache.put(QUICK_MARK_CACHE_KEY, JSON.stringify({ chunks }), QUICK_MARK_CACHE_SECONDS);
  } catch (err) {
    log(`ℹ️ Could not store the Quick Mark lists (${err}) — the dialog will rebuild them when it opens.`);
  }
}

/**
 * The hidden tab the built index is kept on.
 *
 * WHY A TAB AND NOT JUST THE CACHE. CacheService is faster but it is a cache:
 * it expires after six hours, it is dropped when the script is redeployed, and
 * it is emptied by things nobody at a sign-in desk can see or predict. Every
 * one of those turns the first Quick Mark of a shift back into the twenty-
 * second wait this work exists to remove — and the first Quick Mark of a shift
 * is the one with a queue behind it.
 *
 * A tab is a durable copy of exactly the same JSON: one getValues() of one
 * small hidden tab, slower than the cache and a hundred times faster than
 * rebuilding from five big ones. So the order is cache, then tab, then build.
 */
const QUICK_MARK_INDEX_SHEET_NAME = 'Quick_Mark_Index';

/**
 * A cell holds 50,000 characters, so the packed index is written down column A
 * in chunks well inside that. Row 1 is a human-readable banner — somebody who
 * unhides this tab should find out what it is without asking.
 */
const QUICK_MARK_INDEX_CHUNK_CHARS = 40000;
const QUICK_MARK_INDEX_FIRST_ROW = 3;

/** The stored index from the tab, or null when there isn't a usable one. */
function readSheetQuickMarkIndex() {
  try {
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(QUICK_MARK_INDEX_SHEET_NAME);
    if (!sheet) return null;
    const lastRow = sheet.getLastRow();
    if (lastRow < QUICK_MARK_INDEX_FIRST_ROW) return null;
    const packed = sheet
      .getRange(QUICK_MARK_INDEX_FIRST_ROW, 1, lastRow - QUICK_MARK_INDEX_FIRST_ROW + 1, 1)
      .getValues()
      .map(row => String(row[0] || ''))
      .join('');
    if (!packed) return null;
    const index = JSON.parse(unpackCachedText(packed));
    if (!isCurrentQuickMarkIndex(index)) {
      log(`ℹ️ The stored Quick Mark lists on ${QUICK_MARK_INDEX_SHEET_NAME} were built by an older ` +
        `version of this script (schema ${index && index.schema ? index.schema : 'none'}, ` +
        `now ${QUICK_MARK_INDEX_SCHEMA}) — rebuilding them.`);
      return null;
    }
    index.fromSheet = true;
    return index;
  } catch (err) {
    log(`ℹ️ Could not read the stored Quick Mark lists from ${QUICK_MARK_INDEX_SHEET_NAME} (${err}) — rebuilding.`);
    return null;
  }
}

/** Writes `index` onto the hidden tab, creating it if this workbook hasn't got one. */
function writeSheetQuickMarkIndex(index) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    let sheet = ss.getSheetByName(QUICK_MARK_INDEX_SHEET_NAME);
    if (!sheet) {
      const wasActive = ss.getActiveSheet();
      sheet = ss.insertSheet(QUICK_MARK_INDEX_SHEET_NAME, ss.getNumSheets());
      try { if (wasActive) ss.setActiveSheet(wasActive); } catch (err) { /* nothing to go back to */ }
    }
    const packed = packCachedText(JSON.stringify(index));
    const chunks = [];
    for (let i = 0; i < packed.length; i += QUICK_MARK_INDEX_CHUNK_CHARS) {
      chunks.push([packed.substring(i, i + QUICK_MARK_INDEX_CHUNK_CHARS)]);
    }

    // ONE write, blanks padded over whatever the last index held — never a
    // clear() followed by the chunks, which a killed run left as an empty tab
    // (and a stale-but-whole index is worth more than none). See 99u.
    sheet.clearFormats();
    writeTabValuesBeforeRender_(sheet, [
      { row: 1, values: [[
        `⚙️ Quick Mark's lists, pre-built so the dialog opens without a wait. Do not edit — ` +
        `it is rewritten by every registrations sync. Built ${index.builtAt}.`]] },
      { row: 2, values: [[
        `${index.sessions.length} session(s), ${index.members.length} name(s), ` +
        `${(index.needs || []).length} regular need(s).`]] },
      { row: QUICK_MARK_INDEX_FIRST_ROW, values: chunks }
    ]);
    // Hidden LAST, and never fatal: a lone or active tab cannot be hidden, and
    // a visible machine tab is untidy rather than broken.
    try { sheet.hideSheet(); } catch (err) { /* fine */ }
  } catch (err) {
    log(`ℹ️ Could not store the Quick Mark lists on ${QUICK_MARK_INDEX_SHEET_NAME} (${err}).`);
  }
}

/**
 * Gzip + base64, because the index is mostly repeated names and dates and
 * compresses to roughly a tenth of its size — which is the difference between
 * a handful of cache chunks and more than the cache will hold.
 */
function packCachedText(text) {
  return Utilities.base64Encode(Utilities.gzip(Utilities.newBlob(text)).getBytes());
}

function unpackCachedText(packed) {
  const blob = Utilities.newBlob(Utilities.base64Decode(packed), 'application/x-gzip', 'cached.gz');
  return Utilities.ungzip(blob).getDataAsString();
}

/**
 * EVERYTHING THE DIALOG NEEDS, IN ONE PASS: the sessions at every location,
 * the people registered for each one, and the rest of Member_Roll.
 *
 * It used to fetch each list as you got to it — one server round trip when you
 * picked a location, another when you picked a session, and each of those
 * re-reading whole tabs (the registrants tab twice over, the program
 * dashboard, Program_Settings, Lunch_Schedule, Member_Roll). At a sign-in desk
 * that is a wait between every single selection, thirty times in a row, and it
 * is what made the tool "too slow to be useful".
 *
 * So the reads happen ONCE, and every narrowing after that is done in the
 * browser with no server call at all. Only pressing Mark talks to the sheet.
 *
 * THE DIALOG DOES NOT CALL THIS — it calls getQuickMarkIndex(), which serves
 * the stored copy. Building it still means reading five tabs, and even at one
 * read per tab that is seconds, not nothing. Call this directly only to
 * rebuild deliberately.
 *
 * WHAT IT COSTS is a snapshot: someone registering online mid-shift is not in
 * the lists until they are reloaded (the ↻ button, or reopening the dialog).
 * That is a fair trade — marking is still checked against the live sheet, so a
 * stale list can only mean a name is missing from a dropdown, never a mark
 * landing on the wrong row — and a walk-in covers the case anyway.
 */
function buildQuickMarkIndex(options) {
  const pastDays = (options && options.pastDays) || QUICK_MARK_PAST_DAYS;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(SHEET_NAMES.REGISTRANT_DASH);
  const headers = HEADERS.All_Registrants;
  const map = getIndexMap(headers);
  // The VALUES reader, not the formula-preserving one: nothing here is going
  // back onto a sheet, and one read of the tab instead of three is most of why
  // this now finishes in a second rather than twenty. See
  // readAllSectionedRowValues().
  const registrantRows = sheet ? getSectionedRowValues(sheet, headers, 'Event_ID') : [];

  const sessions = [];
  /** "location \0 title \0 dateKey" -> the bucket of names for that session. */
  const byLookup = {};
  /**
   * sessionKey -> { names, keys, times, statuses }, four parallel arrays.
   *
   * `keys` are normalized, so the browser can subtract this session's people
   * from the roll. `times` is each person's BOOKED SLOT on an appointment
   * session ('' on an ordinary one) — see the appointment note in namesFor():
   * a list of bare names is unusable at a Personalized Assistance desk, where
   * the whole shape of the morning is who is at 10:30 and who is at 11:00,
   * and where the same person can legitimately hold two slots.
   *
   * `statuses` is that row's Program_Status, and it is what makes the change
   * panel honest: "put them back on" is offered to a cancelled row and to
   * nobody else, "cancel" is not offered to a row that is already cancelled,
   * and the name list can say "(waiting list)" beside a name rather than
   * leaving a desk to find out by pressing a button. Read from the same rows
   * the names come off, so there is no second pass and nothing to keep in step.
   */
  const namesBySession = {};
  // Signing sessions and their buckets, filled with the PARENT program's people
  // after every real row is in (99zzn).
  const signingBuckets = [];

  // Which appointment times are already gone, for the assistance sessions
  // below. Read once from the same rows: the free slots on twelve sessions are
  // twelve subtractions from one map, not twelve reads.
  const bookedTimes = readBookedAppointmentTimes(registrantRows);

  orderQuickMarkChoices(collectKnownProgramChoices('', registrantRows), pastDays).forEach(choice => {
    const sessionKey = `${choice.location}${QUICK_MARK_SESSION_KEY_SEPARATOR}${choice.label}`;
    if (namesBySession[sessionKey]) return;
    const bucket = { names: [], keys: [], times: [], statuses: [] };
    namesBySession[sessionKey] = bucket;
    byLookup[`${choice.location}\u0000${quickMarkTitleKey(choice.title)}\u0000${choice.dateKey}`] = bucket;
    sessions.push({
      value: choice.label, label: choice.label, group: choice.group, location: choice.location,
      // The two facts a REGULAR NEED is matched against. Parsing them back out
      // of the label in the browser works until a program's own name
      // contains the separator — see parseQuickMarkProgramChoice(), which is
      // the whole reason that function is careful.
      title: choice.title, dateKey: choice.dateKey,
      // Whether a booking on this session needs a TIME, and which times are
      // left. The two are separate facts because a fully-booked appointment
      // session has no free times and is still an appointment session — the
      // dialog has to say "every slot has gone" rather than quietly letting a
      // desk book somebody into no slot at all.
      byAppointment: !!(choice.appointment && choice.dateKey),
      times: freeAppointmentTimesForChoice(choice, bookedTimes),
      // Signing one in needs no "add a new row?" question (99zzn).
      signing: !!(choice.signing && choice.dateKey)
    });
    if (choice.signing && choice.dateKey) signingBuckets.push({ choice, bucket });
  });

  registrantRows.forEach(row => {
    const rowName = String(row[map['Name']] || '').trim();
    if (!rowName) return;
    // A superseded row is the same person's earlier submission — never a
    // second name in the dropdown. The tab no longer keeps them (see
    // dropSupersededRegistrantRows()); this covers a list built mid-sync,
    // before the render that drops them has run.
    if (isSupersededRegistrantRow(row, map)) return;
    const location = String(row[map['Location']] || '').trim();
    const title = String(row[map['Event']] || '').trim();
    const d = coerceDate(row[map['Event_Date']]);
    const dateKey = d ? formatDateKey(d) : '';
    const nameKey = normalizeNameKey(rowName);
    // The booked slot, as the START label the row is matched on elsewhere
    // (appointmentStartLabelOf()). Blank on every ordinary session, which is
    // what the dialog keys "does this list show times?" off.
    const slot = map['Event_Time'] === undefined ? '' : appointmentStartLabelOf(row[map['Event_Time']]);
    // A blank Program_Status is read as Active, the same way every other reader
    // in this project reads it — a row written before the column existed holds
    // a place, it does not hold nothing.
    const status = String(row[map['Program_Status']] || '').trim() || 'Active';

    // This row belongs to its own session, and also to the dateless "program
    // only" entry for the same program — the fallback choice a desk picks
    // when it doesn't matter which date. Same rule the per-session read used.
    // Matched on the canonical title, so a lunch row whose dish was retyped
    // still finds its session — see quickMarkTitleKey().
    const titleKey = quickMarkTitleKey(title);
    const lookups = dateKey
      ? [`${location}\u0000${titleKey}\u0000${dateKey}`, `${location}\u0000${titleKey}\u0000`]
      : [`${location}\u0000${titleKey}\u0000`];
    lookups.forEach(lookup => {
      const bucket = byLookup[lookup];
      if (!bucket) return;
      // DEDUPED ON NAME AND SLOT TOGETHER, not on name alone. One person with
      // two rows for the same session is a duplicate registration on an
      // ordinary program — and two genuine appointments on a Personalized
      // Assistance one, which the desk has to be able to tell apart and mark
      // separately. Name alone hid the second one entirely.
      if (bucket.keys.some((k, i) => k === nameKey && bucket.times[i] === slot)) return;
      if (bucket.names.length >= QUICK_MARK_MAX_DROPDOWN_ITEMS) return;
      bucket.names.push(rowName);
      bucket.keys.push(nameKey);
      bucket.times.push(slot);
      bucket.statuses.push(status);
    });
  });

  // THE PARENT PROGRAM'S PEOPLE under each signing session (99zzn), marked
  // SIGNING_EXPECTED_STATUS: they have no row on the signing session yet, and
  // marking one writes it. A second pass, so a real row on the signing session
  // always wins the name. A cancelled parent booking is not an expected client.
  if (signingBuckets.length) {
    const signingFrom = new Date();
    signingFrom.setMonth(signingFrom.getMonth() - SIGNING_PARENT_LOOKBACK_MONTHS);
    const signingFromKey = formatDateKey(signingFrom);
    registrantRows.forEach(row => {
      const rowName = String(row[map['Name']] || '').trim();
      if (!rowName || isSupersededRegistrantRow(row, map)) return;
      const status = String(row[map['Program_Status']] || '').trim().toLowerCase();
      if (status === 'cancelled') return;
      const d = coerceDate(row[map['Event_Date']]);
      if (!d || formatDateKey(d) < signingFromKey) return;
      const location = String(row[map['Location']] || '').trim();
      const title = String(row[map['Event']] || '').trim();
      signingBuckets.forEach(({ choice, bucket }) => {
        if (choice.location !== location || !isSigningParentTitle(title, choice.title)) return;
        const nameKey = normalizeNameKey(rowName);
        if (bucket.keys.indexOf(nameKey) !== -1) return;
        if (bucket.names.length >= QUICK_MARK_MAX_DROPDOWN_ITEMS) return;
        bucket.names.push(rowName);
        bucket.keys.push(nameKey);
        bucket.times.push('');
        bucket.statuses.push(SIGNING_EXPECTED_STATUS);
      });
    });
  }

  // The roll is sent once for the whole dialog rather than per session: it is
  // the same list every time, and repeating it under each session is what
  // would actually make this payload large.
  const members = [];
  const seen = {};
  // The households travel with the roll, for the same reason the roll itself
  // does: the dialog has to be able to say "and Ray Smith" the instant a name
  // is picked, and there are as many of these as there are couples.
  const households = readHouseholdIndex();
  collectKnownMembers().sort((a, b) => a.localeCompare(b)).forEach(name => {
    const key = normalizeNameKey(name);
    if (seen[key]) return;
    seen[key] = true;
    const found = households.byKey[key];
    members.push({
      name, key,
      // (There used to be a `search` string of every spelling here. Nothing in
      // this dialog reads it — the door app builds its own from
      // memberSearchNames() — and it was the biggest part of the roll's weight
      // in a page that has to stay under QUICK_MARK_INLINE_INDEX_MAX_CHARS.)
      // The REST of their household, never themselves.
      household: found ? found.members.filter(m => m.key !== key) : []
    });
  });

  // The standing needs travel with the lists, for the same reason the roll
  // does: the dialog has to be able to say "🔔 no milk" the instant a name is
  // picked, and a server call at that moment is a wait in the middle of the
  // one interaction this tool exists to make fast. There are tens of these,
  // not thousands.
  const needs = readRegularNeedRows().filter(need => need.active !== false).map(needForDialog);

  return {
    // Stamped here, checked by both readers — see QUICK_MARK_INDEX_SCHEMA.
    schema: QUICK_MARK_INDEX_SCHEMA,
    sessions, namesBySession, members, needs,
    builtAt: Utilities.formatDate(new Date(), TIMEZONE, 'h:mm a')
  };
}

/**
 * The appointment times a desk can still book on one Quick Mark session:
 * [{ value: '10:30 AM', label: '10:30 AM – 11:00 AM' }], earliest first.
 *
 * Empty for every session that is not [Personalized Assistance], which is what
 * the dialog keys its time dropdown off — and empty for a past one, since an
 * appointment nobody can keep is not a booking to offer.
 *
 * THE SAME SLOTS THE FORM OFFERS, from the same two functions
 * (buildAppointmentSlots() minus readBookedAppointmentTimes()), so a desk and
 * the public are never offered the same chair. `value` is the START label
 * because that is what a registrant row's Event_Time is matched on
 * (appointmentStartLabelOf()); the range is what a person reads.
 */
function freeAppointmentTimesForChoice(choice, bookedTimes) {
  const appointment = choice && choice.appointment;
  if (!appointment || !choice.dateKey) return [];
  if (choice.dateKey < formatDateKey(new Date())) return [];
  const start = coerceDate(appointment.start);
  if (!start) return [];
  const taken = (bookedTimes && bookedTimes[appointment.eventId]) || new Set();
  return buildAppointmentSlots(start, appointment.end, resolveSlotMinutes(appointment))
    .filter(slot => !taken.has(slot.startLabel))
    .map(slot => ({ value: slot.startLabel, label: slot.rangeLabel }));
}

/**
 * The session choices in the order a desk reads them: upcoming soonest-first,
 * then past most-recent-first, then the dateless "program only" fallbacks —
 * the same order every date-bearing tab in this workbook is sorted in, so "the
 * next one" and "the one that just happened" are both at the top.
 *
 * The cap is applied PER LOCATION, because that is the list a person actually
 * sees: one location's sessions, narrowed from the whole workbook's.
 */
function orderQuickMarkChoices(choices, pastDays) {
  const todayKey = formatDateKey(new Date());
  // Only RECENT past sessions travel with the dialog. A year of finished
  // sessions with their rosters is most of the index, and the index has to fit
  // inside the dialog's own page (QUICK_MARK_INLINE_INDEX_MAX_CHARS, `36`) —
  // over it the page fetches its lists, which is the wait this cut removes.
  // The dateless "program only" entry still reaches anybody older.
  const pastCutoffKey = formatDateKey(new Date(Date.now() - (pastDays || QUICK_MARK_PAST_DAYS) * 86400000));
  const upcoming = [];
  const past = [];
  const undated = [];
  const always = [];
  choices.forEach(choice => {
    if (!choice.dateKey && choice.standingEvent) always.push(choice);
    else if (!choice.dateKey) undated.push(choice);
    else if (choice.dateKey >= todayKey) upcoming.push(choice);
    else if (choice.dateKey >= pastCutoffKey) past.push(choice);
  });
  upcoming.sort((a, b) => (a.dateKey < b.dateKey ? -1 : (a.dateKey > b.dateKey ? 1 : a.label.localeCompare(b.label))));
  past.sort((a, b) => (a.dateKey > b.dateKey ? -1 : (a.dateKey < b.dateKey ? 1 : a.label.localeCompare(b.label))));
  undated.sort((a, b) => a.label.localeCompare(b.label));
  always.sort((a, b) => a.label.localeCompare(b.label));

  const perLocation = {};
  const out = [];
  const push = (list, group) => list.forEach(choice => {
    const used = perLocation[choice.location] || 0;
    if (used >= QUICK_MARK_MAX_DROPDOWN_ITEMS) return;
    perLocation[choice.location] = used + 1;
    out.push({
      label: choice.label, title: choice.title, dateKey: choice.dateKey,
      location: choice.location, appointment: choice.appointment || null, group
    });
  });
  push(always, STANDING_EVENT_CHOICE_GROUP);
  push(upcoming, 'Upcoming');
  push(past, 'Past');
  push(undated, 'Any date (program only)');
  return out;
}

/**
 * What the Quick Mark session list offers at `location` (or everywhere,
 * if `location` is blank), NEAREST TO TODAY FIRST.
 *
 * ONE ENTRY PER SESSION, NOT PER PROGRAM, and each one carries its date:
 *
 *     Chair Yoga · Wed, Sep 16
 *     Chair Yoga · Wed, Sep 23
 *     Lunch @ Narberth — Chx Parm · Wed, Sep 16
 *
 * The list used to hold bare program names, which left the panel guessing
 * which session a tick meant — it picked the nearest one and said so in the
 * status line, which is fine for "mark Marion in, she's standing here" and
 * wrong for everything else: correcting last Thursday, or marking somebody off
 * for a session two weeks out, was simply not expressible. Naming the date
 * makes the common case identical (today's session sorts first) and the
 * uncommon one possible.
 *
 * A dateless entry is still emitted per program, as the last resort for a
 * program whose sessions have aged off the dashboard entirely — picking it
 * falls back to the old nearest-session behavior.
 *
 * LUNCH ONLY entries exist because a meal is served on days with no
 * programming at all (a drop-in lunch, a holiday meal), and someone eating one
 * has to be recordable. They resolve to a synthetic session — see
 * makeLunchOnlyEventId() — which the lunch dashboard counts like any other.
 *
 * Sources, unioned: the session table (authoritative, past and future),
 * Program_Settings (so an aged-off program is still offered), the registrant
 * rows (anything hand-added), and Lunch_Schedule (the lunch-only days).
 */
function collectKnownProgramChoices(location, registrantRows, options) {
  // `sessionsOnly` is for a caller that keeps only DATED, non-lunch,
  // non-appointment sessions (Update Registrations in Bulk, `99q`): the session
  // table is the one source of those, so the Program_Settings, Registrants and
  // Lunch_Schedule reads — the Registrants tab being the biggest on the
  // workbook — would be paid for and then thrown away.
  const sessionsOnly = !!(options && options.sessionsOnly);
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const todayKey = formatDateKey(new Date());
  const todayMidnight = parseDateKey(todayKey);
  const choices = {};

  const note = (title, loc, date, options) => {
    const name = String(title || '').trim();
    if (!name) return;
    const rowLocation = String(loc || '').trim();
    if (location && rowLocation !== location) return;
    const d = coerceDate(date);
    const dateKey = d ? formatDateKey(d) : '';
    const label = d ? `${name}${LOCATION_LABEL_SEPARATOR}${formatDateLabel(d)}` : name;
    // Keyed by LOCATION AND LABEL, not label alone. The label is
    // "title · date" with no location in it, so two locations running the same
    // program on the same day collapse into one entry — invisible while this
    // was only ever called with a location to filter by, and wrong the moment
    // buildQuickMarkIndex() asks for every location at once.
    const key = `${rowLocation}${QUICK_MARK_SESSION_KEY_SEPARATOR}${label}`;
    if (choices[key]) return;
    choices[key] = {
      label,
      title: name,
      dateKey,
      location: rowLocation,
      lunchOnly: !!(options && options.lunchOnly),
      // An ALWAYS-OPEN event (99zv): undated by design, and resolved to today at
      // the moment of the mark rather than to the nearest session.
      standingEvent: !!(options && options.standingEvent),
      // A [Signing] drop-in date of another program (99zzn).
      signing: !!(options && options.signing),
      // A past session made by hand (99zzm) — no calendar event behind it.
      manual: !!(options && options.manual),
      // { eventId, end, slotMinutes } for a [Personalized Assistance] session,
      // null for every other one. It is what lets the dialog offer the free
      // APPOINTMENT TIMES on that session — a desk booking one of these has to
      // name a slot, exactly as the form makes the public name one, or the row
      // it writes takes no time out of the provider's afternoon. Only the
      // session table carries the three facts, which is why it is read here
      // and not re-derived later.
      // `start` is the row's own Event_Date, clock time included — the slots
      // are cut forward from it, and a date key alone would put every
      // appointment at midnight.
      appointment: (options && options.appointment)
        ? Object.assign({ start: d }, options.appointment)
        : null,
      // Undated entries sort last; a real session sorts by how far off it is.
      distance: d ? Math.abs(d - todayMidnight) : Infinity,
      future: d ? dateKey >= todayKey : false
    };
  };

  try {
    const dash = ss.getSheetByName(SHEET_NAMES.PROGRAM_DASHBOARD);
    if (dash) {
      const headers = HEADERS.All_Program_Sessions;
      const map = getIndexMap(headers);
      getSectionedRowValues(dash, headers, 'Event_ID').forEach(row => {
        const isAssistance = map['Personalized_Assistance'] !== undefined &&
          isAssistanceColumnValue(row[map['Personalized_Assistance']]);
        note(row[map['Clean_Title']], row[map['Location']], row[map['Event_Date']], {
          signing: map['No_Registration'] !== undefined &&
            isSigningSession(row[map['Clean_Title']], row[map['No_Registration']]),
          manual: isManualSessionEventId(row[map['Event_ID']]),
          appointment: isAssistance ? {
            eventId: String(row[map['Event_ID']] || '').trim(),
            end: map['Event_End'] === undefined ? null : coerceDate(row[map['Event_End']]),
            slotMinutes: map['Slot_Minutes'] === undefined ? 0 : (Number(row[map['Slot_Minutes']]) || 0)
          } : null
        });
      });
    }
  } catch (err) {
    log(`ℹ️ Quick Mark could not read the program dashboard for its program list (${err}).`);
  }

  if (sessionsOnly) {
    return Object.keys(choices).map(k => choices[k]);
  }

  // ALWAYS-OPEN EVENTS FIRST, so their undated entry carries the flag: `note`
  // keeps whichever entry for a title/building it saw first, and the
  // Program_Settings pass below would otherwise claim it.
  try {
    standingEventsAt(location).forEach(ev => {
      note(ev.title, ev.location, '', { standingEvent: true });
    });
  } catch (err) {
    log(`ℹ️ Quick Mark could not read the always-open events (${err}).`);
  }

  try {
    const options = ss.getSheetByName(SHEET_NAMES.PROGRAM_SETTINGS);
    if (options) {
      const headers = HEADERS.Program_Settings;
      const map = getIndexMap(headers);
      readSimpleTableValues(options, headers).forEach(row => {
        // The dateless fallback entry for every program this workbook has
        // ever run, whether or not its sessions are still on the dashboard.
        note(row[map['Event']], row[map['Location']], '');
      });
    }
  } catch (err) {
    log(`ℹ️ Quick Mark could not read ${SHEET_NAMES.PROGRAM_SETTINGS} for its program list (${err}).`);
  }

  const lrMap = getIndexMap(HEADERS.All_Registrants);
  (registrantRows || []).forEach(row => {
    // One dated entry per day somebody signed in at an always-open event would
    // fill the per-location cap with Past entries and push real sessions out.
    // The undated entry (above) is how they are reached.
    if (isStandingEventId(row[lrMap['Event_ID']])) return;
    note(row[lrMap['Event']], row[lrMap['Location']], row[lrMap['Event_Date']]);
  });

  try {
    const menu = ss.getSheetByName(SHEET_NAMES.LUNCH_SCHEDULE);
    if (menu) {
      const map = getIndexMap(HEADERS.Lunch_Schedule);
      readLunchScheduleRows(menu).forEach(row => {
        const type = String(row[map['Type']] || '').trim();
        if (CATERED_LUNCH_TYPES.indexOf(type) === -1) return; // nothing is being served
        const menuDate = coerceDate(row[map['Event_Date']]);
        note(lunchOnlyRowTitle(row[map['Location']], menuDate ? formatDateKey(menuDate) : ''),
          row[map['Location']], row[map['Event_Date']], { lunchOnly: true });
      });
    }
  } catch (err) {
    log(`ℹ️ Quick Mark could not read ${SHEET_NAMES.LUNCH_SCHEDULE} for its lunch-only options (${err}).`);
  }

  return Object.keys(choices)
    .map(k => choices[k])
    .sort((a, b) => {
      if (a.distance !== b.distance) return a.distance - b.distance;
      if (a.future !== b.future) return a.future ? -1 : 1; // a tie goes to the upcoming one
      return a.label.localeCompare(b.label);
    });
}

/**
 * What a meal with no programming behind it is CALLED, wherever a program name
 * is expected: the session table, the Registrants tab's Event column, the Quick
 * Mark dropdown, the printed sign-in sheet.
 *
 * "🥡 Lunch Only (no program)" — what this used to say — was written from the
 * inside out. It names the row by what it ISN'T, which is only meaningful to
 * somebody who already knows the row is generated; to everybody else it is a
 * tab announcing that nothing is on. And thirty of them in a month all read
 * identically, so the one thing a person actually wants from the row — which
 * lunch, where — was the one thing the name did not say.
 *
 * So a lunch is named the way a program is: `Lunch @ Narberth — Chx Parm`.
 * Two forms of it, because the two are used for different things:
 *
 *   lunchOnlyProgramLabel(location)          "Lunch @ Narberth"
 *     Constant per location, so it can name a FORM that covers a whole month
 *     of dates and a group of sessions that share one.
 *
 *   lunchOnlyRowTitle(location, dateKey)     "Lunch @ Narberth — Chx Parm"
 *     Per date, because the dish is the fact a person reads the row for.
 *     Falls back to the plain label when no menu row names a dish.
 *
 * The dish is NOT part of any identity. Every join in this file keys on
 * Event_ID (makeLunchOnlyEventId()), and a title that changes when somebody
 * retypes a menu must never be able to strand a registration — see
 * isLunchOnlyProgramTitle(), which is how a title is recognized rather than
 * compared.
 */
const LUNCH_ONLY_LABEL_PREFIX = 'Lunch @ ';

/** What the label read before it named the location and the dish. Still recognized, never written. */
const LEGACY_LUNCH_ONLY_PROGRAM_LABEL = '🥡 Lunch Only (no program)';

/** "Lunch @ Narberth" — the name of the lunch program at one location. */
function lunchOnlyProgramLabel(location) {
  const loc = String(location || '').trim();
  return loc ? `${LUNCH_ONLY_LABEL_PREFIX}${loc}` : 'Lunch';
}

/**
 * "Lunch @ Narberth — Chx Parm" — one dated lunch row's own name.
 *
 * The dish is read off Lunch_Schedule at render time and is decoration only;
 * a row whose menu has not been typed yet is simply "Lunch @ Narberth", and
 * gains its dish on the next render without anything downstream noticing.
 */
function lunchOnlyRowTitle(location, dateKey) {
  const base = lunchOnlyProgramLabel(location);
  if (!dateKey) return base;
  const meal = getMealInfoForDate(parseDateKey(dateKey), location);
  const dish = meal ? String(meal.shorthand || meal.description || '').trim() : '';
  return dish ? `${base}${MEAL_HINT_SEPARATOR}${dish}` : base;
}

/**
 * Is `title` the name of a lunch-only session? Matched by SHAPE, not equality:
 * the dish is part of the name and changes when a menu is retyped, and the old
 * "🥡 Lunch Only (no program)" is still sitting in registrant rows and
 * Program_Settings entries written before the rename.
 */
function isLunchOnlyProgramTitle(title) {
  const text = String(title || '').trim();
  if (!text) return false;
  return text === LEGACY_LUNCH_ONLY_PROGRAM_LABEL || text.indexOf(LUNCH_ONLY_LABEL_PREFIX) === 0;
}

/**
 * The title a lunch row is MATCHED on, as opposed to the one it displays.
 *
 * The display name now carries the dish, and a dish is the one part of it that
 * changes: somebody retypes Tuesday's menu and the session row is renamed on
 * the next render — while the registrant rows written under the old name keep
 * it, because registrations are not rebuilt. Matching on the displayed string
 * would then hide those people from the desk and, worse, drop them into the
 * walk-in path, which would add a SECOND row for somebody who is already
 * registered.
 *
 * So every lunch title collapses to one key for matching purposes. Identity
 * still ultimately rests on Event_ID; this is what keeps the dropdown honest
 * in between.
 */
const LUNCH_ONLY_TITLE_MATCH_KEY = '\u0000lunch';

function quickMarkTitleKey(title) {
  return isLunchOnlyProgramTitle(title) ? LUNCH_ONLY_TITLE_MATCH_KEY : String(title || '').trim();
}

/**
 * Whether two titles name one program for the purpose of finding a person's
 * existing row. The exact key first; failing that, the project's spelling-
 * tolerant key (programTitleMatchKey, 53), because the door app now hands the
 * calendar's spelling of a program to a write about a row that still carries
 * the spelling the form wrote ("Jig-Saw" vs "Jigsaw") — an exact-only match
 * there would add a SECOND row for somebody already registered.
 */
function quickMarkTitlesMatch_(a, b) {
  if (quickMarkTitleKey(a) === quickMarkTitleKey(b)) return true;
  if (isLunchOnlyProgramTitle(a) || isLunchOnlyProgramTitle(b)) return false;
  const ka = programTitleMatchKey(a);
  return !!ka && ka === programTitleMatchKey(b);
}

/**
 * Event_ID prefix for a lunch-only row. Deliberately NOT a computeEventId()
 * hash: there is no calendar event to key one off, and the prefix is what lets
 * buildDashboardRollup() recognize the row as legitimately session-less rather
 * than as an orphan pointing at a deleted event.
 */
const LUNCH_ONLY_EVENT_ID_PREFIX = 'LUNCHONLY:';

function makeLunchOnlyEventId(dateKey, location) {
  return `${LUNCH_ONLY_EVENT_ID_PREFIX}${dateKey}|${String(location || '').trim()}`;
}

function isLunchOnlyEventId(eventId) {
  return String(eventId || '').indexOf(LUNCH_ONLY_EVENT_ID_PREFIX) === 0;
}

/**
 * Splits a Quick Mark program choice back into { title, dateKey, lunchOnly }.
 *
 * Parsed from the RIGHT and validated as a date, so a program whose own name
 * contains the separator ("Coffee · Chat") still resolves correctly: the split
 * is only taken when what follows it actually parses as a date label.
 */
function parseQuickMarkProgramChoice(value) {
  const raw = String(value || '').trim();
  if (!raw) return { title: '', dateKey: '', lunchOnly: false };
  const idx = raw.lastIndexOf(LOCATION_LABEL_SEPARATOR);
  let title = raw;
  let dateKey = '';
  if (idx > 0) {
    const tail = raw.substring(idx + LOCATION_LABEL_SEPARATOR.length).trim();
    const parsed = coerceDate(tail);
    if (parsed) {
      title = raw.substring(0, idx).trim();
      dateKey = formatDateKey(parsed);
    }
  }
  return { title, dateKey, lunchOnly: isLunchOnlyProgramTitle(title) };
}

/**
 * Every ACTIVE name on Member_Roll, memoized for the execution.
 *
 * WHY A MEMO. `readSimpleTableValues()` is a whole-tab `getValues()` every
 * call — it does not go through `readSheetGrid()`'s per-execution cache (96) —
 * and five callers want this same list: Quick Mark's index build, the door's
 * name list (`74`, through its own memo), the volunteer dialog (`99e`), the
 * private-session dialog (`99zi`) and the staff console building several of
 * those pages in ONE execution (`99zo`'s batched prefetch), which is what made
 * the repeat read worth removing: a console prefetch read the roll twice to
 * answer the same question twice.
 *
 * Cleared by the two things that change the roll inside an execution —
 * `writeMemberRollTab()` (`79`) and `applyMemberNameCorrection()` (`77`) — the
 * same pair `invalidateWalkInMembersMemo()` is cleared from, and for the same
 * reason: a list of names is a list of SPELLINGS, and a correction made this
 * execution must not be answered with the old one.
 */
let knownMembersMemo = null;

function invalidateKnownMembersMemo() {
  knownMembersMemo = null;
}

function collectKnownMembers() {
  if (knownMembersMemo) return knownMembersMemo;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  try {
    const sheet = ss.getSheetByName(SHEET_NAMES.MEMBER_ROLL);
    if (!sheet) return [];
    const headers = HEADERS.Member_Roll;
    const map = getIndexMap(headers);
    knownMembersMemo = readSimpleTableValues(sheet, headers)
      // A retired member is still ON the roll — that is the point of retiring
      // rather than deleting them — but they are not somebody the desk is
      // offered when it starts typing a name. See memberRollIsRetired().
      .filter(row => !memberRollIsRetired(row, map))
      .map(row => String(row[map['Name']] || '').trim())
      .filter(Boolean);
    return knownMembersMemo;
  } catch (err) {
    log(`ℹ️ Quick Mark could not read Member_Roll for its name list (${err}).`);
    return [];
  }
}
/**
 * A dropdown built from a list this long stops being a dropdown. Cap it — the
 * ordering above guarantees the cut falls on the least relevant end.
 */
const QUICK_MARK_MAX_DROPDOWN_ITEMS = 400;

/** How far back Quick Mark's session list reaches (see orderQuickMarkChoices). */
const QUICK_MARK_PAST_DAYS = 20;

/** What "show older sessions" reaches back to. Built on request, never stored. */
const QUICK_MARK_OLDER_PAST_DAYS = 730;

/**
 * Called from the dialog. Applies one mark to the real registrant row, and
 * says in plain words what it did.
 *
 * WHAT THE TWO TICKS MEAN, in one place:
 *   Attended            they were here. Lunch_Served untouched.
 *   Lunch               they got a meal. Attended is CLEARED — a lunch tick on
 *                       its own is the take-out case, and is also how somebody
 *                       wrongly marked present gets corrected.
 *   Attended + Lunch    here, and fed. Both set.
 *
 * Matches on Location + Event + Name. A name legitimately appears on several
 * rows — the same person registered for several dates of the same program — so
 * a session chosen WITH a date means that session and no other; only the
 * dateless "program only" choice falls back to marking the nearest session,
 * and the message says which date it landed on either way.
 *
 * Returns { ok, message, namesChanged } for the dialog to render. Never
 * throws for an ordinary miss: "nobody by that name is registered" is an
 * answer, not a failure.
 */
function applyQuickMarkFromDialog(args) {
  // UNDER THE LOCK, all of it. This reads the tab to find the row, then writes
  // to that row NUMBER — so a render landing in between (a sync, a rebuild
  // slice, another desk) would send the tick to whichever row had moved into
  // that position. The window is small and the consequence is silent: somebody
  // else marked present.
  //
  // A short wait, and an honest answer when it expires: the person at the desk
  // can press the button again in a moment, which is a far better outcome than
  // either a hang or a mark on the wrong row.
  //
  // BEHIND A SYNC, NOT BESIDE IT. When the dialog is not waiting for this
  // answer (`optimistic`) and a sync is holding the workbook, the mark is
  // queued straight away rather than after DESK_LOCK_WAIT_MS of trying, and
  // written by the sync itself as each slice lets go (flushDeskWritesAfterSync,
  // 99b). The desk already saw it land; see deferQuickMarkBehindSync_().
  const deferred = deferQuickMarkBehindSync_('quickMark', args, false);
  if (deferred) return deferred;
  const busy = {
    ok: false,
    busy: true,
    message: '⏳ The workbook is mid-update — nothing was marked. Press the button again in a moment.'
  };
  const result = withScriptLock(DESK_LOCK_WAIT_MS, () => applyQuickMarkLocked(args), busy);
  if (result === busy) {
    const queued = deferQuickMarkBehindSync_('quickMark', args, true);
    if (queued) return queued;
  }
  reportOptimisticQuickMarkFailure(args, result);
  return result;
}

/**
 * A MARK THAT WAITS FOR THE SYNC INSTEAD OF COMPETING WITH IT.
 *
 * Quick Mark is optimistic: the dialog draws the mark as done and moves on
 * before the server answers. So a mark made while a sync holds the workbook
 * has nobody waiting on it — and fighting that sync for the lock buys
 * nothing but a refusal, a struck-through line on the desk's log that says
 * "nothing was marked", and the mark queued anyway. Now it is queued FIRST
 * (99b's queue, the one the refusal path already used) and the answer says
 * so: saved, and written when the sync lets go. The sync flushes the queue at
 * the end of every slice, so "after the sync" means minutes, not the next
 * two-minute retry tick.
 *
 * `force` queues without checking the lease — for the lock wait that timed
 * out with no lease visible (a raw script lock held by something older).
 * Returns the queued answer, or null when the caller should write now: not
 * optimistic (somebody IS waiting), the workbook is free, or the queue could
 * not be written (then the ordinary refusal and its mail are the right path).
 */
function deferQuickMarkBehindSync_(kind, args, force) {
  if (!args || !args.optimistic) return null;
  if (!force && !workbookHeldElsewhere()) return null;
  if (!queueOptimisticRetry(kind, args, 'Queued behind a sync that was holding the workbook.')) return null;
  const name = String(args.name || '').trim();
  return {
    ok: true,
    queued: true,
    message: `⏳ Saved${name ? ` for ${name}` : ''} — a sync is running, so it goes onto the sheet the ` +
      `moment the sync lets go.`
  };
}

/**
 * A QUICK MARK THE DESK WAS ALREADY TOLD HAD WORKED, AND WHICH THEN DID NOT.
 *
 * The dialog marks optimistically — it draws the mark as done and clears for
 * the next person in the queue rather than holding still through the lock wait
 * and the write (see submit()). Which means a refusal — the lock timed out,
 * the appointment slot went in between, there is no lunch on that date — has
 * nobody looking at it by the time it exists. So it is told to the office
 * instead, the same way the door app reports a sign-in that did not land. The
 * dialog also strikes its own log line through if it is still open; this is
 * the half that survives it being closed.
 *
 * Does nothing unless the caller said `optimistic` — a mark made from anywhere
 * that IS waiting for the answer reports it by returning it, as it always has.
 * needsConfirm is not a failure either: it is the walk-in question, asked
 * because the dialog's copy of the lists disagreed with the sheet, and the
 * dialog asks it and sends the mark again.
 *
 * Never allowed to throw: the mark has already failed, and a mailer that fails
 * on top of it must not turn an answer the dialog can still show into an
 * exception it cannot.
 */
function reportOptimisticQuickMarkFailure(args, result) {
  if (!args || !args.optimistic || !result || result.ok || result.needsConfirm) return;
  try {
    const name = String(args.name || '(no name)').trim();
    const where = [String(args.session || '').trim(), String(args.location || '').trim()]
      .filter(Boolean).join(' · ');
    log(`⚠️ Quick Mark did not save for "${name}"${where ? ` (${where})` : ''}: ${result.message}`);

    // TRY IT AGAIN BEFORE TELLING ANYBODY. Almost every refusal here is the
    // workbook being mid-sync — a mark that would go through two minutes
    // later — and mailing a person about one is asking them to redo something
    // the script can simply do itself. Queued and retried by 97; the mail
    // below is what happens when those retries are spent, or when the queue
    // could not be written at all, because a mark that is neither written nor
    // queued nor reported is a mark that never happened.
    //
    // WHO PRESSED IT is captured NOW, in the desk user's own execution: the
    // retries run hours later as the trigger owner, where getActiveUser() is
    // blank, and the failure notice below is addressed to that person.
    const submitter = getActiveUserEmail();
    if (submitter) args = Object.assign({}, args, { submittedBy: submitter });
    if (queueOptimisticRetry(args.household ? 'quickMarkHousehold' : 'quickMark', args, result.message)) return;

    // URGENT, not the daily digest: the desk has already moved on and the
    // person in front of them is unmarked. See notifyAdminUrgent() (15).
    notifyAdminUrgent(`Quick Mark did not save: ${name}`,
      'A mark made at the desk was shown as done and then refused, so whoever made it has ' +
      'probably moved on to the next person.\n\n' +
      `Name: ${name}\n` +
      `Session: ${where || '(none chosen)'}\n` +
      `Ticked: ${describeQuickMark(!!args.attended, !!args.lunch, !!args.signup, !!args.register, !!args.waitlist)}\n` +
      (args.appointmentTime ? `Appointment: ${args.appointmentTime}\n` : '') +
      `\nWhat the workbook said:\n${result.message}\n\n` +
      'Nothing was written. Check the row, and mark it again from Quick Mark if it is still needed.\n\n' +
      'Replies to this message go to Caroline.',
      // To the person who made the mark and Caroline, not the office table.
      { to: [submitter || MAIL_REPLY_TO] });
  } catch (err) {
    log(`ℹ️ Could not report a failed Quick Mark (${err}).`);
  }
}

/** The household press's lock-busy answer, compared by identity. */
const HOUSEHOLD_BUSY_ = Object.freeze({
  ok: false,
  busy: true,
  message: '⏳ The workbook is mid-update — nothing was marked. Press the button again in a moment.'
});

/**
 * THE WHOLE HOUSEHOLD, ONE PRESS — the same mark, applied to this person and
 * to everybody Member_Roll says arrives with them (77_households_and_names.gs).
 *
 * The couple who come to Tuesday lunch together are two rows and have always
 * been two trips through this dialog: find her, mark her, clear the name, find
 * him, mark him. This is that, done once.
 *
 * ONE LOCK FOR THE WHOLE PARTY rather than one per person, because the reason
 * applyQuickMarkFromDialog() takes it in the first place — a render moving the
 * rows between reading and writing — is exactly as true between the second
 * person and the third. Each mark is otherwise its own ordinary mark: same row
 * matching, same wording, its own answer back, and a miss on one ("nobody by
 * that name is registered for this session") leaves the others alone.
 *
 * The appointment fields are deliberately NOT carried across: a booked slot is
 * one chair at one time, and giving a spouse the same one would double-book
 * it. A household that both hold appointments is two marks, as it should be.
 */
function applyQuickMarkForHousehold(args) {
  const base = args || {};
  const names = [String(base.name || '').trim()].filter(Boolean);
  householdCompanionsOf(base.name).forEach(m => {
    if (names.indexOf(m.name) === -1) names.push(m.name);
  });
  if (names.length < 2) {
    return applyQuickMarkFromDialog(base); // a household of one is just a person
  }

  // Behind a sync, like a single mark — see deferQuickMarkBehindSync_().
  const deferred = deferQuickMarkBehindSync_('quickMarkHousehold', base, false);
  if (deferred) return deferred;

  const result = withScriptLock(DESK_LOCK_WAIT_MS, () => {
    const messages = [];
    let ok = false;
    let namesChanged = false;
    let addedName = '';
    let addedNameKey = '';
    names.forEach((name, i) => {
      const one = Object.assign({}, base, { name });
      if (i > 0) {
        one.appointmentTime = '';
        one.bookedTime = '';
        one.moveTime = false;
        one.earlierAppointment = false;
      }
      const res = applyQuickMarkLocked(one) || {};
      messages.push(res.message || `${name}: nothing came back.`);
      if (res.ok) ok = true;
      if (res.namesChanged) {
        namesChanged = true;
        addedName = res.addedName || addedName;
        addedNameKey = res.addedNameKey || addedNameKey;
      }
    });
    return {
      ok,
      message: `👪 ${messages.join('  ·  ')}`,
      // The dialog rebuilds its list off these; a party that added more than
      // one walk-in row still only needs it told once, and it re-reads the
      // session either way (see sessionChanged()).
      namesChanged, addedName, addedNameKey
    };
  }, HOUSEHOLD_BUSY_);
  if (result === HOUSEHOLD_BUSY_) {
    const queued = deferQuickMarkBehindSync_('quickMarkHousehold', base, true);
    if (queued) return queued;
  }
  // The household path holds the lock itself and calls applyQuickMarkLocked()
  // directly, so it never passes through the report above. Same desk, same
  // optimistic hand-back, same office to tell — and `household` is what tells
  // the retry queue (97) to re-apply it to the whole party rather than to the
  // one name the press started from.
  reportOptimisticQuickMarkFailure(Object.assign({}, base, { household: true }), result);
  return result;
}

/** The body of applyQuickMarkFromDialog(), which holds the lock for it. */
function applyQuickMarkLocked(args) {
  args = args || {};
  const location = String(args.location || '').trim();
  const name = String(args.name || '').trim();
  const attended = !!args.attended;
  const lunch = !!args.lunch;
  // SIGN UP is the third thing a desk does with a lunch, and until now the
  // only one it could not do here. "Lunch" writes Lunch_Served, which means
  // the meal has already been handed over; there was no way to say "Mrs
  // Kaplan came in on Monday and wants a lunch a week Thursday" without
  // asserting she had already eaten it — which lands a served meal on a future
  // date and makes Served_Confirmed disagree with reality on both days.
  // This records the DEMAND instead: Lunch_Status = Needed, nothing served.
  const signup = !!args.signup && !lunch;
  // REGISTER is the fourth thing a desk does, and the one Caroline could not
  // do here at all: put somebody on a session they have not signed up for.
  // People ring up, or stop at the desk on their way out of one appointment to
  // make the next — and until now the only answer was "let me open the form
  // and fill it in as you". It marks nothing: a registration says where
  // somebody is expected, and Attended is a separate fact recorded on the day.
  const register = !!args.register;
  // ADD TO WAITLIST is the fifth thing a desk does, and the one it has never
  // been able to say at all: "we are full, put her down and we will ring her".
  // Until now the only way to record it was to register the person — which
  // takes a seat that is not there, tells the kitchen to cook, and leaves the
  // session reading one over its cap — or to write it on a piece of paper,
  // which is what actually happened. It is a status change and not a mark, so
  // it goes through the one writer in 71_cancellation.gs rather than setting
  // Program_Status here: four cells, not one.
  const waitlist = !!args.waitlist;
  // HOW MANY MEALS, on both sides of the counter. A sign-up carries the size
  // of the ORDER (Joan's four), and a served tick carries what was actually
  // handed over and where it went — eaten here, carried out, left in the
  // fridge. They are different facts about different columns, which is why the
  // desk is asked for them separately and why neither is inferred from the
  // other: ordering four and eating one is an ordinary Tuesday.
  const mealsOrdered = quickMarkCount(args.mealsOrdered);
  const ateHere = quickMarkCount(args.ateHere);
  const tookHome = quickMarkCount(args.tookHome);
  const inFridge = quickMarkCount(args.inFridge);
  // A standing place — every future session of this program, not just this
  // one. It is the Club_Members list, which is exactly this promise already
  // (see CLUB_TAG); the only thing that has changed is that a desk can add
  // somebody to it, for any program, without waiting for them to tick a box
  // on a form they have never once filled in.
  // Never on an appointment program — see applyClubRosterCatchup(), which
  // would otherwise book one person into every slot the program ever runs.
  // Refused below, once the session is known, rather than silently dropped.
  const standing = register && !!args.standing;
  // WHICH KIND OF STANDING PLACE. A place on every future session of a
  // program and a lunch on every one of those dates are two different
  // promises, and the desk was previously only able to make the first: the
  // Club_Members row went in with no Lunch value at all, so
  // applyClubRosterCatchup() booked every future session as "No Lunch" — the
  // program carried forward and the meal did not. This is the second
  // promise, said out loud, for the many people who come to a class they never
  // miss and stay for the lunch every time.
  const standingLunch = standing && !!args.standingLunch;
  const appointmentTime = String(args.appointmentTime || '').trim();
  // WHICH ROW, when the name does not say. On a Personalized Assistance
  // session one person can hold two slots, and the dialog sends back the slot
  // the picked entry came from so the mark lands on that row rather than on
  // whichever of the two sorts first. Blank everywhere else, which matches
  // every row and so changes nothing.
  const bookedTime = appointmentStartLabelOf(args.bookedTime);
  // WHICH DOOR THIS MARK CAME THROUGH, for the ledger and for nothing else.
  // The desk dialog sends nothing and means itself; the door app (74) sends
  // LEDGER_SOURCES.DOOR, because "where did this come from" is a column to be
  // read rather than a thing to infer from what else a row says — and because
  // the door is where the absence of a second copy is worst: there is no form
  // response behind the row, so 99d's audit cannot reconstruct it.
  //
  // It rides in `args`, which is what 99b's retry queue stores VERBATIM, so a
  // mark refused mid-sync and re-applied twenty minutes later is still
  // recorded as the door's.
  const ledgerSource = String(args.ledgerSource || '').trim() || LEDGER_SOURCES.QUICK_MARK;
  // "She rang to move to 11:30" — a rebooking, which is neither an attendance
  // mark nor a registration and had no way to be expressed here at all.
  const moveTime = !!args.moveTime && !!bookedTime && !!appointmentTime &&
    appointmentTime !== bookedTime;
  // Only ever asked beside an appointment time, because that is the only kind
  // of booking there is anything earlier to move somebody into.
  const earlierAppointment = (appointmentTime && args.earlierAppointment)
    ? EARLIER_APPOINTMENT_VALUES.YES : '';
  const selection = parseQuickMarkProgramChoice(args.session);

  if (!name) return { ok: false, message: '⚠️ Pick a name first — nothing was marked.' };
  if (!attended && !lunch && !signup && !register && !waitlist) {
    return { ok: false, message: '⚠️ Tick Attended, Lunch, Sign up for lunch, Register them, or Add to waitlist.' };
  }
  // WAITLISTING IS NOT A MARK, and every one of these says the opposite of it.
  // Attended is "they were here", Lunch and Sign up both order a meal — and a
  // waitlisted row carries Lunch_Status = 'Waitlisted' precisely so the
  // kitchen does not cook for somebody without a seat. Refused rather than
  // silently resolved: a desk that ticked both meant one of them, and only the
  // person standing there knows which.
  if (waitlist && (attended || lunch || signup)) {
    return {
      ok: false,
      message: '⚠️ Add to waitlist cannot be ticked with Attended, Lunch, or Sign up for lunch — ' +
        'somebody on the waitlist has no seat and no meal ordered. Nothing was changed.'
    };
  }
  if (waitlist && standing) {
    return {
      ok: false,
      message: '⚠️ A standing place is a seat at every future session, which is the opposite of a ' +
        'waitlist. Untick one of them and mark again.'
    };
  }

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(SHEET_NAMES.REGISTRANT_DASH);
  if (!sheet) return { ok: false, message: '⚠️ There is no registrants tab yet — run Sync Registrations once.' };

  const headers = HEADERS.All_Registrants;
  const map = getIndexMap(headers);
  const numCols = headers.length;
  const zones = getSectionZones(sheet, 'Event_ID');
  const nameKey = normalizeNameKey(name);
  const todayKey = formatDateKey(new Date());
  const candidates = [];

  // AN ALWAYS-OPEN EVENT IS TODAY'S, never "the nearest session" (99zv): it has
  // no sessions, so the nearest row is last Thursday's sign-in. Pinning the date
  // here is what makes the row search below find today's row and nobody else's.
  const standingEvent = findStandingEvent(selection.title, location);
  if (standingEvent) {
    if (!selection.dateKey) selection.dateKey = todayKey;
    selection.standingEvent = standingEvent;
  }

  // THE GRID getSectionZones() HAS JUST READ, not a second and third read of
  // the same rows. Finding the zones already fetched the whole tab (96); each
  // zone used to be fetched again on top of it, which on a year of
  // registrations was two more reads of the whole tab per mark — and, in a
  // bulk registration, per person per DATE. The row found here is also what
  // the marks below are computed from, so nothing reads it a third time.
  const grid = readSheetGrid(sheet, false);
  zones.forEach(zone => {
    const count = zone.dataEnd - zone.dataStart + 1;
    if (count < 1) return;
    const values = grid
      ? grid.values.slice(zone.dataStart - 1, zone.dataEnd)
      : sheet.getRange(zone.dataStart, 1, count, numCols).getValues();
    values.forEach((row, i) => {
      if (normalizeNameKey(row[map['Name']]) !== nameKey) return;
      if (location && String(row[map['Location']] || '').trim() !== location) return;
      if (selection.title && !quickMarkTitlesMatch_(row[map['Event']], selection.title)) return;
      const d = coerceDate(row[map['Event_Date']]);
      // A dated choice means THAT session and no other — the whole reason the
      // session list names dates. Only an undated choice falls back to the
      // nearest-session guess below.
      if (selection.dateKey && (!d || formatDateKey(d) !== selection.dateKey)) return;
      const rowSlot = map['Event_Time'] === undefined ? '' : appointmentStartLabelOf(row[map['Event_Time']]);
      // A slot named by the dialog means THAT row and no other — the same rule
      // a dated choice follows one line up, one level finer.
      if (bookedTime && rowSlot !== bookedTime) return;
      candidates.push({
        sheetRow: zone.dataStart + i, date: d, dateKey: d ? formatDateKey(d) : '', slot: rowSlot,
        values: row
      });
    });
  });

  if (candidates.length === 0) {
    // Nobody registered under that name for that session. Since the lists
    // offer every known member and not just the registered ones, this is the
    // walk-in case rather than a dead end.
    return addQuickMarkWalkIn(sheet, {
      name, selection, location, attended, lunch, signup, register, waitlist, standing, standingLunch,
      appointmentTime, earlierAppointment, mealsOrdered, ateHere, tookHome, inFridge, ledgerSource,
      // HOW TO REACH SOMEBODY THE WORKBOOK IS MEETING FOR THE FIRST TIME. The
      // dialog has never had these to send — a desk registering a walk-in
      // types the name and nothing else — but the door page asks a new member
      // for an email precisely so the office can follow up, and a row written
      // without it would throw that away the moment it was collected.
      phone: String(args.phone || '').trim(),
      email: String(args.email || '').trim(),
      // Blank on every existing caller, so the row reads 'Attendee' / 'Self'
      // exactly as it always has. Only the check-in page's guest registrations
      // send them.
      personType: args.personType, primaryRegistrant: args.primaryRegistrant,
      confirmed: !!args.confirmWalkIn
    });
  }

  // Today, else the soonest future date, else the most recent past one.
  candidates.sort((a, b) => {
    const rank = c => (c.dateKey === todayKey ? 0 : (c.dateKey > todayKey ? 1 : 2));
    if (rank(a) !== rank(b)) return rank(a) - rank(b);
    if (rank(a) === 2) return (b.date || 0) - (a.date || 0); // past: newest first
    return (a.date || 0) - (b.date || 0);                    // future: soonest first
  });
  const target = candidates[0];

  if (map['Attended'] === undefined || map['Lunch_Served'] === undefined) {
    return { ok: false, message: '⚠️ This tab has no Attended/Lunch_Served columns yet — run Sync Registrations once.' };
  }

  // A lunch sign-up is REFUSED BEFORE ANYTHING IS WRITTEN when there is no
  // meal on that date to sign up for. Checked here rather than beside the
  // write below so a rejected sign-up leaves the row untouched instead of
  // half-marked — "Attended + Sign up for lunch" must not record the
  // attendance and then bail out of the half the person actually came in for.
  const signupSession = signup
    ? {
      date: target.date,
      location: location || String(target.values[map['Location']] || '').trim()
    }
    : null;
  if (signup && (!signupSession.date || !isLunchOfferedOn(signupSession.date, signupSession.location))) {
    return {
      ok: false,
      message: `⚠️ No lunch is scheduled at ${signupSession.location || 'that location'} on ` +
        `${signupSession.date ? formatDateLabel(signupSession.date) : 'that date'} — add a Hot or Cold row on ` +
        `${SHEET_NAMES.LUNCH_SCHEDULE} first, or nothing would be ordered for them. Nothing was marked.`
    };
  }

  // THE MOVE GOES FIRST, and is refused before anything else is written when
  // the slot has gone: half a move — marked attended, still down for the old
  // time — is worse than no move, because the row then disagrees with both the
  // desk and the person standing at it.
  let movedNote = '';
  if (moveTime) {
    const clash = appointmentSlotTaken(sheet, map, target, appointmentTime, target.sheetRow);
    if (clash) {
      return {
        ok: false,
        message: `⚠️ ${appointmentTime} is already booked${clash === true ? '' : ` (${clash})`} — ` +
          `${name} is still down for ${bookedTime}. Nothing was changed.`
      };
    }
    const slots = appointmentSlotsForRow(sheet, map, target);
    const moved = slots.filter(slot => slot.startLabel === appointmentTime)[0];
    // A `corrected` entry and deliberately NOT a `moved` one. `moved` is the
    // same registration on a different SESSION — Event_ID is its destination
    // and the fold clears the marks, because attended is a fact about a day
    // (§3.1). This is the same session at a different hour of it: the Event_ID
    // does not change, nobody's attendance stops being true, and recording it
    // as a move would have the replay wipe a tick the desk had just made.
    if (map['Event_Time'] !== undefined) {
      // Text first, THEN the value: a single "11:30 AM" written into a cell
      // Sheets may interpret comes back as a 1899 time value. See
      // stampTextColumns().
      sheet.getRange(target.sheetRow, map['Event_Time'] + 1)
        .setNumberFormat('@')
        .setValue(moved ? moved.rangeLabel : appointmentTime);
      appendQuickMarkCorrection_(sheet, map, target, ledgerSource, ['Event_Time'],
        `The appointment moved from ${bookedTime} to ${appointmentTime}.`);
    }
    movedNote = ` Moved from ${bookedTime} to ${appointmentTime}.`;
  }

  // AFTER THE MOVE AND BEFORE EVERYTHING ELSE, which is the only place it can
  // go: this reads the whole row and writes the whole row back (the stamp is
  // four cells that have to agree, and stampRegistrantRowWaitlisted() is the
  // one writer of them), so a read taken before the move would put the old
  // appointment time back. Nothing below this runs — a waitlisting is the
  // whole of what the button did.
  if (waitlist) {
    const rowValues = sheet.getRange(target.sheetRow, 1, 1, numCols).getValues()[0];
    const waitlistStampOpts = {
      source: WAITLIST_SOURCES.DESK,
      by: getCurrentUserEmail() || '',
      reason: String(args.reason || '')
    };
    // Composed before the four cells are stamped and buffered only once they
    // have been — the rule every status writer in phase 2 follows, and the
    // reason is here in miniature: the stamper refuses a row that is already
    // waitlisted or already cancelled, and an entry for a change that did not
    // happen would take a seat back twice in the replay.
    const waitlistEntry = ledgerEntryForStatusChange_(rowValues, map, LEDGER_KINDS.WAITLISTED,
      waitlistStampOpts, { source: ledgerSource });
    if (!stampRegistrantRowWaitlisted(rowValues, map, waitlistStampOpts)) {
      const why = String(rowValues[map['Program_Status']] || '').trim();
      return {
        ok: false,
        message: `⚠️ ${name} is already ${why ? why.toLowerCase() : 'not on the list'} for ` +
          `${selection.title || 'that program'} on ${target.date ? formatDateLabel(target.date) : 'that date'} — ` +
          `nothing was changed.`
      };
    }
    appendLedgerEntry(waitlistEntry);
    sheet.getRange(target.sheetRow, 1, 1, numCols).setValues([rowValues]);
    invalidateSectionedRowsCache(sheet);
    // The seat and the meal go back NOW, not at the next hourly sync — a desk
    // waitlists somebody because the room is full, and the number it is full
    // against is the one on the dashboard in front of them.
    try {
      const settled = getSectionedRows(sheet, headers, 'Event_ID');
      const registrySheet = ss.getSheetByName(SHEET_NAMES.PROGRAM_DASHBOARD);
      if (registrySheet) recomputeEventRegistryCounts(registrySheet, sheet, settled);
      updateMasterLunchDashboard(settled);
    } catch (err) {
      log(`⚠️ Waitlisted ${name}, but could not recalculate the counts (${err}) — the hourly sync will.`);
    }
    const waitlisted = `✅ ${name} moved to the waitlist for ${selection.title || 'that program'} — ` +
      `${target.date ? formatDateLabel(target.date) : 'that date'}. Their seat and their lunch have gone ` +
      `back.${movedNote}`;
    toastIfPossible(waitlisted);
    log(`applyQuickMarkFromDialog: ${waitlisted}`);
    return Object.assign({ ok: true, message: waitlisted, namesChanged: false }, moveResultFor(moveTime, {
      bookedTime: appointmentTime, freedTime: bookedTime, name
    }));
  }

  // WHICH COLUMNS THIS MARK TOUCHED, collected as the cells are written and
  // read back once at the end. A Payload states the fields an entry SETS
  // (§1.5), and the desk's meal counts are ADDED to whatever the row already
  // held — so what has to go on the record is the number the row ends up
  // carrying, not the number somebody typed. Reading it back is also the only
  // answer that cannot drift from what actually landed.
  // EVERY CELL THIS MARK SETS, decided first and written together. It used to
  // be a setValue() per cell with a getValue() before each count and before
  // the override — up to a dozen round trips for one tick box — when the row
  // was already in hand from the search above. Now the new values are worked
  // out against that row and land as one write per run of adjacent columns
  // (writeRegistrantRowPatch_), which for the commonest press, Attended, is two.
  const current = target.values || [];
  const patch = {};
  if (attended) patch['Attended'] = true;
  // Signing an existing registration up for lunch changes only the two lunch
  // columns. Attended is deliberately left exactly as it is: whether they were
  // here is a separate fact from whether they want feeding, and a sign-up made
  // days ahead knows nothing about it either way.
  if (signup) {
    if (map['Lunch_Status'] !== undefined) patch['Lunch_Status'] = 'Needed';
    if (map['Lunch_Type'] !== undefined) patch['Lunch_Type'] = resolveWalkInLunchType(signupSession);
    // Only ever WRITTEN UP, never down to a blank: one is the default the
    // dialog sends when nobody touched the box, and a desk signing somebody up
    // for the meal they already have four of must not quietly cancel three.
    if (map['Meals_Ordered'] !== undefined && mealsOrdered > 1) patch['Meals_Ordered'] = mealsOrdered;
  }
  let mealCountsWritten = false;
  if (lunch) {
    patch['Lunch_Served'] = true;
    // Lunch without Attended is the take-out case, and saying so has to be
    // able to UNDO an earlier mistaken attendance mark — otherwise the one
    // correction staff actually need is the one thing they cannot make here.
    if (!attended) patch['Attended'] = false;
    // The counts are ADDED to whatever the row already holds, not set over it.
    // A person comes back for a second meal an hour later, and the desk marks
    // the second handover the same way it marked the first; overwriting would
    // make the later, smaller number erase the earlier one.
    mealCountsWritten = addQuickMarkMealCountsToPatch_(patch, map, current, { ateHere, tookHome, inFridge });
  }

  // Hand-marking is a manual edit — say so, the same as any other.
  if (map['Manual_Override'] !== undefined) {
    const override = String(current[map['Manual_Override']] || '').trim();
    if (override === 'Auto-Synced' || override === '') patch['Manual_Override'] = 'Manually Edited';
  }
  writeRegistrantRowPatch_(sheet, map, target.sheetRow, patch);
  // The ledger's list, in the order it has always been built in: the columns
  // this press set, with the three meal counts named together whenever any of
  // them moved.
  const touched = ['Attended', 'Lunch_Status', 'Lunch_Type', 'Meals_Ordered', 'Lunch_Served']
    .filter(header => Object.prototype.hasOwnProperty.call(patch, header))
    .concat(mealCountsWritten ? ['Day1_Dined_In', 'Day1_Taken_Out', 'Meals_In_Fridge'] : [])
    .concat(patch['Manual_Override'] !== undefined ? ['Manual_Override'] : []);
  // Everything above wrote cells on the Registrants tab. Drop the cached read
  // of it before anything below looks at the roster again.
  invalidateSectionedRowsCache(sheet);
  // AND THE SECOND COPY OF WHAT WAS JUST MARKED. One entry per press, carrying
  // the columns that moved and no others — a household press (see
  // applyQuickMarkForHousehold) is several people and therefore several
  // entries, because a household is a convenience at the desk and not one
  // registration. The row it records is the one just written — the row found
  // above with this press's values laid over it — rather than a read of it
  // back off the tab.
  const markedRow = current.slice();
  Object.keys(patch).forEach(header => { markedRow[map[header]] = patch[header]; });
  appendQuickMarkCorrection_(sheet, map, target, ledgerSource, touched,
    `Marked at the desk: ${describeQuickMark(attended, lunch, signup)}.`, current.length ? markedRow : null);

  // ALREADY REGISTERED. A tick on Register for somebody who has a row for this
  // session is not an error and not a second registration — it is somebody at
  // the desk who could not tell from the dropdown that the name was already
  // there. Say so, and still honour the standing tick beside it: "put her on
  // this one, and every one after it" is a perfectly ordinary thing to ask on
  // a day she happens to be booked for already.
  const standingNote = standing
    ? addStandingListMember({ title: selection.title, location, date: target.date }, name,
      { standingLunch })
    : '';
  // "She rang back to say she'd take an earlier slot after all" — recorded on
  // the row she already has, which is the whole use of a second call.
  let earlierNote = '';
  if (earlierAppointment && map['Earlier_Appointment'] !== undefined) {
    sheet.getRange(target.sheetRow, map['Earlier_Appointment'] + 1).setValue(earlierAppointment);
    invalidateSectionedRowsCache(sheet);
    appendQuickMarkCorrection_(sheet, map, target, ledgerSource, ['Earlier_Appointment'],
      'To be called if an earlier appointment opens up.');
    earlierNote = ' Marked to be called if an earlier appointment opens up.';
  }
  const moveResult = moveResultFor(moveTime, { bookedTime: appointmentTime, freedTime: bookedTime, name });

  if (register && !attended && !lunch && !signup && !moveTime) {
    // A row that is Waitlisted or Cancelled is NOT a registration. Saying
    // "already registered" here told the bulk list (99q) that somebody held a
    // seat when they held none, so they were left off the roster with a line
    // that read like a success. Say what the row actually is, and flag it so
    // callers can report it apart from a genuine "already on".
    const rowStatus = String(current[map['Program_Status']] || '').trim();
    if (rowStatus === 'Waitlisted' || rowStatus === 'Cancelled') {
      const whenLabel = target.date ? formatDateLabel(target.date) : 'that date';
      const notRegistered = rowStatus === 'Waitlisted'
        ? `⚠️ ${name} is on the WAITING LIST for ${selection.title || 'that program'} on ${whenLabel} — ` +
          `not registered, so no seat was given. Use Change this registration ▸ Put them back on to promote them.`
        : `⚠️ ${name} has a CANCELLED booking for ${selection.title || 'that program'} on ${whenLabel} — ` +
          `not registered. Use Change this registration ▸ Put them back on.`;
      toastIfPossible(notRegistered);
      return { ok: true, message: notRegistered, namesChanged: false, notRegistered: rowStatus };
    }
    const already = `✅ ${name} is already registered for ${selection.title || 'that program'} on ` +
      `${target.date ? formatDateLabel(target.date) : 'that date'} — nothing to add.` +
      `${earlierNote}${standingNote}`;
    toastIfPossible(already);
    return { ok: true, message: already, namesChanged: false };
  }

  // A move ON ITS OWN, with nothing ticked beside it. Said in its own words
  // rather than through describeQuickMark(), which has no vocabulary for it.
  if (moveTime && !attended && !lunch && !signup) {
    const moveOnly = `✅ ${name} — ${bookedTime} → ${appointmentTime}, ` +
      `${target.date ? formatDateLabel(target.date) : 'that date'}.${earlierNote}${standingNote}`;
    toastIfPossible(moveOnly);
    log(`applyQuickMarkFromDialog: ${moveOnly}`);
    return Object.assign({ ok: true, message: moveOnly, namesChanged: false }, moveResult);
  }

  const dateLabel = target.date ? formatDateLabel(target.date) : 'an undated session';
  const extra = candidates.length > 1 ? ` (${candidates.length} sessions matched — marked the nearest)` : '';
  const what = describeQuickMark(attended, lunch, signup);
  // The standing facts about this person land on the row they were marked on,
  // so the roster and the kitchen list carry them without anybody re-typing —
  // see stampRegularNeedsOnRow().
  const needsNote = stampRegularNeedsOnRow(sheet, map, target.sheetRow, regularNeedsFor(readRegularNeedRows(), {
    name, location, title: selection.title, date: target.date
  }));
  // A SIGN-UP CHANGES THE ORDER, so the dashboard is rebuilt straight away —
  // the same rule Lunch_Status edits on the tab itself follow, and for the
  // same reason. Lunch_Served ticks deliberately do NOT (see
  // recalculateCateringCounts()), because they happen dozens of times an hour
  // at a desk and don't move the number anybody orders against. A sign-up is
  // the opposite on both counts: rare, and it is the number.
  if (signup) recalculateCateringCounts(sheet, map, target.sheetRow, 1);

  const message = `✅ ${name} — ${what}, ${dateLabel}${extra}.${movedNote}${needsNote}${earlierNote}${standingNote}`;
  toastIfPossible(message);
  log(`applyQuickMarkFromDialog: ${message}`);
  return Object.assign({ ok: true, message, namesChanged: false }, moveResult);
}

/**
 * What the dialog needs to keep its own copy of the slot list honest without
 * re-fetching it between two people in a queue: the slot now taken, the slot
 * now free, and which row moved. Empty when nothing moved, so a caller can
 * spread it into any result unconditionally.
 */
function moveResultFor(moved, args) {
  if (!moved) return {};
  return {
    movedTime: true,
    bookedTime: args.bookedTime,
    freedTime: args.freedTime,
    addedNameKey: normalizeNameKey(args.name)
  };
}

/**
 * Is `startLabel` already held by somebody else on the session `target` sits
 * on? Returns false, or the name holding it (true when the row has no name).
 *
 * Read straight off the tab rather than out of the Quick Mark index: the index
 * is a snapshot, and double-booking a chair is exactly the mistake a snapshot
 * would let through — two desks moving two people onto the same 11:30 in the
 * same minute. Under the same lock as the write it guards.
 */
function appointmentSlotTaken(sheet, map, target, startLabel, ignoreRow) {
  const wanted = appointmentStartLabelOf(startLabel);
  if (!wanted || !target.dateKey) return false;
  const eventId = String(sheet.getRange(target.sheetRow, map['Event_ID'] + 1).getValue() || '').trim();
  if (!eventId) return false;
  let held = false;
  getSectionZones(sheet, 'Event_ID').forEach(zone => {
    if (held) return;
    const count = zone.dataEnd - zone.dataStart + 1;
    if (count < 1) return;
    const values = sheet.getRange(zone.dataStart, 1, count, Math.max(sheet.getLastColumn(), 1)).getValues();
    values.forEach((row, i) => {
      if (held || zone.dataStart + i === ignoreRow) return;
      if (String(row[map['Event_ID']] || '').trim() !== eventId) return;
      // A cancelled row has released its slot — the whole reason staff cancel
      // one is so somebody else can have that time.
      const status = String(row[map['Program_Status']] || '').trim();
      if (status === 'Cancelled' || status === 'Superseded') return;
      if (appointmentStartLabelOf(row[map['Event_Time']]) !== wanted) return;
      held = String(row[map['Name']] || '').trim() || true;
    });
  });
  return held;
}

/**
 * The slots on the session a registrant row belongs to, so a moved
 * appointment can be written as the RANGE staff read ("11:30 AM – 12:00 PM")
 * rather than as a bare start time.
 *
 * Empty when the session table has nothing to say, and the caller then writes
 * the start label on its own — a move recorded roughly is better than a move
 * refused over its formatting.
 */
function appointmentSlotsForRow(sheet, map, target) {
  try {
    const eventId = String(sheet.getRange(target.sheetRow, map['Event_ID'] + 1).getValue() || '').trim();
    if (!eventId) return [];
    const dash = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_NAMES.PROGRAM_DASHBOARD);
    if (!dash) return [];
    const headers = HEADERS.All_Program_Sessions;
    const dashMap = getIndexMap(headers);
    const session = getSectionedRowValues(dash, headers, 'Event_ID')
      .filter(row => String(row[dashMap['Event_ID']] || '').trim() === eventId)[0];
    if (!session) return [];
    return buildAppointmentSlots(
      coerceDate(session[dashMap['Event_Date']]),
      dashMap['Event_End'] === undefined ? null : coerceDate(session[dashMap['Event_End']]),
      resolveSlotMinutes({ slotMinutes: Number(session[dashMap['Slot_Minutes']]) || 0 }));
  } catch (err) {
    log(`ℹ️ Could not read the slots for a moved appointment (${err}) — wrote the start time on its own.`);
    return [];
  }
}

/** One meal count off the dialog: a whole number, 0 for anything unreadable, capped like the field. */
function quickMarkCount(value) {
  const amount = Math.floor(Number(value) || 0);
  if (!(amount > 0)) return 0;
  return Math.min(amount, QUICK_MARK_MAX_MEAL_COUNT);
}

/**
 * Adds the desk's meal counts onto a registrant row — day-1 dined in, day-1
 * taken out, and meals left in the fridge.
 *
 * ADDED, NOT SET, for the reason the caller gives: a second handover later in
 * the same service is marked exactly like the first, and setting would make it
 * replace rather than extend. It also means a desk that ticks Lunch twice by
 * accident over-counts by one meal rather than silently losing three — the
 * safe direction, and a visible one, since the number is right there on the
 * row to correct.
 *
 * Nothing is written for a zero. A tick with all three boxes left alone still
 * means what it always meant: served, and the count comes off the paper sheet
 * later.
 */
/**
 * ONE `corrected` ENTRY FOR THE COLUMNS A MARK JUST MOVED.
 *
 * `columns` names them; the values are READ BACK off the row rather than taken
 * from what the caller meant to write, which is the only version that cannot
 * drift from what landed — the meal counts in particular are added to whatever
 * the row already held, so the number the desk typed is not the number the
 * registration now carries.
 *
 * Nothing touched is nothing recorded: an entry that sets no fields says
 * somebody pressed something and not what it did (ledgerEntryForCorrection_).
 *
 * One read of one row, inside the desk lock this whole function holds. No new
 * lock is taken here or anywhere else the ledger is appended to — LockService
 * locks are not reentrant and 99b's banner is on exactly that failure.
 */
function appendQuickMarkCorrection_(sheet, map, target, source, columns, note, knownRow) {
  const wanted = (columns || []).filter((h, i, all) => map[h] !== undefined && all.indexOf(h) === i);
  if (!wanted.length) return 0;
  let row = knownRow || null;
  if (!row) try {
    row = sheet.getRange(target.sheetRow, 1, 1, HEADERS.All_Registrants.length).getValues()[0];
  } catch (err) {
    log(`⚠️ Quick Mark: could not read the row back to record it in the ledger (${err}).`);
    return 0;
  }
  const payload = {};
  wanted.forEach(header => { payload[header] = ledgerCellValue_(row[map[header]]); });
  const entry = ledgerEntryForCorrection_(row, map, payload, { source: source, note: note || '' });
  return entry ? appendLedgerEntry(entry) : 0;
}

function addQuickMarkMealCounts(sheet, map, sheetRow, counts) {
  const columns = [
    { header: 'Day1_Dined_In', amount: counts.ateHere },
    { header: 'Day1_Taken_Out', amount: counts.tookHome },
    { header: 'Meals_In_Fridge', amount: counts.inFridge }
  ];
  let written = 0;
  columns.forEach(entry => {
    if (!(entry.amount > 0) || map[entry.header] === undefined) return;
    const cell = sheet.getRange(sheetRow, map[entry.header] + 1);
    // A legacy TICKED fridge checkbox is not a count of one — same rule
    // readRegistrantMealCounts() applies, and the same reason: the old column
    // meant something else entirely and must not be added to.
    const current = cell.getValue();
    const existing = isLegacyFridgeCheckbox(current) ? 0 : (Number(current) || 0);
    cell.setValue(existing + entry.amount);
    invalidateSectionedRowsCache(sheet);
    written += entry.amount;
  });
  return written;
}

/**
 * addQuickMarkMealCounts(), against a row already in hand instead of the
 * sheet: the same three columns, the same legacy-checkbox rule, the counts
 * ADDED to what `current` holds — but staged into `patch` for one write
 * rather than read and written a cell at a time. True when any count moved.
 */
function addQuickMarkMealCountsToPatch_(patch, map, current, counts) {
  let written = false;
  [
    { header: 'Day1_Dined_In', amount: counts.ateHere },
    { header: 'Day1_Taken_Out', amount: counts.tookHome },
    { header: 'Meals_In_Fridge', amount: counts.inFridge }
  ].forEach(entry => {
    if (!(entry.amount > 0) || map[entry.header] === undefined) return;
    const was = current[map[entry.header]];
    const existing = isLegacyFridgeCheckbox(was) ? 0 : (Number(was) || 0);
    patch[entry.header] = existing + entry.amount;
    written = true;
  });
  return written;
}

/**
 * Writes { header: value } onto one registrant row as ONE setValues() per run
 * of adjacent columns — Attended and Lunch_Served sit side by side, so the
 * commonest press is a single call — never touching a column the patch does
 * not name, because the columns between (the two link cells, Form_Source)
 * carry formulas a value write would flatten into dead text.
 *
 * A run that is refused falls back to its cells one at a time, which is what
 * this replaced: an old value in the same run that a strict dropdown would
 * reject is not a reason to lose the tick beside it.
 */
function writeRegistrantRowPatch_(sheet, map, sheetRow, patch) {
  const cols = Object.keys(patch || {})
    .filter(header => map[header] !== undefined)
    .map(header => ({ col: map[header] + 1, value: patch[header] }))
    .sort((a, b) => a.col - b.col);
  const runs = [];
  cols.forEach(cell => {
    const last = runs[runs.length - 1];
    if (last && last[last.length - 1].col === cell.col - 1) last.push(cell);
    else runs.push([cell]);
  });
  runs.forEach(run => {
    try {
      sheet.getRange(sheetRow, run[0].col, 1, run.length).setValues([run.map(cell => cell.value)]);
    } catch (err) {
      run.forEach(cell => sheet.getRange(sheetRow, cell.col).setValue(cell.value));
    }
  });
  return runs.length;
}

/**
 * One phrasing for what a Quick Mark did, used in the toast, the log, the
 * walk-in confirmation and the row's own Admin_Notes — so the desk reads the
 * same words in all four places.
 *
 * `signup` and `lunch` are mutually exclusive by the time they get here (see
 * applyQuickMarkFromDialog()): one is a meal expected, the other a meal
 * already handed over.
 */
function describeQuickMark(attended, lunch, signup, register, waitlist) {
  // FIRST, because it is the one state that contradicts every line below it
  // rather than adding to them — and by the time this is called the
  // combinations that would have made it ambiguous have already been refused.
  if (waitlist) return 'added to the waitlist';
  if (attended && lunch) return 'attended + lunch';
  if (attended && signup) return 'attended + signed up for lunch';
  if (lunch) return 'lunch (collected, not attending)';
  if (signup) return 'signed up for lunch (not served yet)';
  if (attended) return 'attended';
  // Register on its own: on the list, nothing marked. Last, because every
  // combination above says something more specific about the same row.
  if (register) return 'registered (nothing marked yet)';
  return 'attended';
}

/**
 * The walk-in path: someone is standing there, they are not on the list for
 * this session, and marking them has to be possible without a form submission.
 *
 * Creates a "Manually Added" registrant row against the chosen session (or,
 * for a dateless choice, the nearest one — today first, then the next
 * upcoming, then the most recent past) and marks it. Manually Added is a
 * protected state: see getProtectedRegistrantKeys(), which is what stops the
 * next registration sync from overwriting or removing the row.
 *
 * Asks first. It writes a person into the record and, if the row is for a
 * lunch-serving date, into the catering count — small, but not something to do
 * because a button was clicked by accident.
 */
function addQuickMarkWalkIn(sheet, args) {
  const { name, selection, location, attended, lunch, signup, register, waitlist, standing, standingLunch } = args;
  // The desk unless the door said otherwise — see applyQuickMarkLocked().
  const ledgerSource = String(args.ledgerSource || '').trim() || LEDGER_SOURCES.QUICK_MARK;
  const appointmentTime = String(args.appointmentTime || '').trim();
  const earlierAppointment = String(args.earlierAppointment || '').trim();
  const program = selection ? selection.title : '';

  if (!program) {
    return { ok: false, message: `⚠️ "${name}" has no registration yet. Pick a session and mark again to add them as a walk-in.` };
  }

  // A real session of the same title on that date wins; the synthetic one is
  // only for an always-open event with nothing on the calendar (99zv).
  const session = selection.lunchOnly
    ? buildLunchOnlySession(selection.dateKey, location)
    : (findNearestSessionForProgram(program, location, selection.dateKey) ||
      (selection.standingEvent
        ? buildStandingEventSession(selection.standingEvent, selection.dateKey, location) : null));
  if (!session) {
    const when = selection.dateKey ? ` on ${formatDateLabel(parseDateKey(selection.dateKey))}` : '';
    return {
      ok: false,
      message: `⚠️ Couldn't find any session of "${program}"${location ? ` at ${location}` : ''}${when} ` +
        `to add "${name}" to. Run Sync Cal if the program is new.`
    };
  }

  const lunchOffered = isLunchOfferedOn(session.date, session.location);
  const dateLabel = formatDateLabel(session.date);
  const what = describeQuickMark(attended, lunch, signup, register, waitlist);

  // AN APPOINTMENT IS A CHAIR AT A TIME, not a place in a room (see
  // ASSISTANCE_TAG), so a desk booking one has to name the slot exactly as the
  // public form makes a registrant name it — and the slot has to still be
  // free, checked HERE under the lock rather than trusted from the dialog's
  // snapshot. Two people in one chair is the failure this whole tag exists to
  // prevent, and the desk is now a second way to cause it.
  let slot = null;
  if (session.isStandingEvent && standing) {
    return {
      ok: false,
      message: `⚠️ ${program} is open every day and has no sessions, so there is no standing place to ` +
        'make for it — just sign them in each time. Untick "every future session" and mark again.'
    };
  }
  if (session.isStandingEvent && waitlist) {
    return {
      ok: false,
      message: `⚠️ ${program} has no capacity, so there is no waitlist to add "${name}" to.`
    };
  }
  if (session.isAssistance && standing) {
    return {
      ok: false,
      message: `⚠️ "${program}" is booked by appointment, so nobody can be put on a standing list for it — ` +
        `each appointment is booked one at a time. Untick "every future session" and mark again.`
    };
  }
  // AN APPOINTMENT HAS NO WAITLIST TO JOIN. A place on one is a chair at a
  // named time, and a row holding one IS the booking — writing a waitlisted
  // row against a slot would take the slot out of the form's list for
  // somebody who does not have it. The office keeps an appointment waiting
  // list the way it always has: Earlier_Appointment on a booking they do hold.
  if (session.isAssistance && waitlist) {
    return {
      ok: false,
      message: `⚠️ "${program}" is booked by appointment, so there is no waitlist to add "${name}" to — ` +
        `each time is booked one at a time. Book them a free slot instead, and tick "call if an earlier ` +
        `one opens up".`
    };
  }
  // A SESSION THAT HAS ALREADY HAPPENED NEEDS NO CHAIR. The slot rule exists to
  // stop two people sharing a time that is still to come; for a past date the
  // desk is recording who WAS there, and "every time is taken" or "nobody wrote
  // down the time" must not stop that. A blank time is accepted and the row
  // takes the session's own span, which readBookedAppointmentTimes() cannot
  // read as a booked slot, so nothing is taken from anyone.
  const pastAppointment = session.isAssistance && !!session.date &&
    formatDateKey(session.date) < formatDateKey(new Date());
  if (session.isAssistance && !(pastAppointment && !appointmentTime)) {
    const taken = readBookedAppointmentTimes(getSectionedRows(sheet, HEADERS.All_Registrants, 'Event_ID'));
    const free = buildAppointmentSlots(session.date, session.end, resolveSlotMinutes(session))
      .filter(s => !(taken[session.eventId] || new Set()).has(s.startLabel));
    if (!appointmentTime) {
      return {
        ok: false,
        message: free.length
          ? `⚠️ "${program}" is booked by appointment — pick a time as well (${free.length} free on ${dateLabel}).`
          : `⚠️ Every appointment for "${program}" on ${dateLabel} is taken. Nothing was added.`
      };
    }
    slot = free.filter(s => s.startLabel === appointmentTime)[0] || null;
    if (!slot) {
      return {
        ok: false,
        message: `⚠️ The ${appointmentTime} appointment on ${dateLabel} has just been taken — reload the ` +
          `lists (↻) and pick another time. Nothing was added.`
      };
    }
  }

  // A sign-up for a date with no meal on it is the one case worth refusing
  // outright rather than warning about. The row would carry Lunch_Status =
  // Needed, the dashboard would raise "lunch needed with no menu set", and the
  // person at the desk would walk away believing a meal was booked. Whoever is
  // standing there can be told now, while it can still be fixed.
  if (signup && !lunchOffered) {
    return {
      ok: false,
      message: `⚠️ No lunch is scheduled at ${session.location} on ${dateLabel}, so "${name}" can't be ` +
        `signed up for one. Add a Hot or Cold row for that date on ${SHEET_NAMES.LUNCH_SCHEDULE} first.`
    };
  }

  // THE CONFIRMATION IS THE DIALOG'S, not a ui.alert(). Apps Script will not
  // put an alert up while a modal dialog is already open, so asking from here
  // — which is exactly where this runs, inside a google.script.run call from
  // Quick Mark — is a question nobody ever sees. Instead the first call
  // returns the question and the dialog asks it, then calls back with
  // confirmed:true. Same guard, somewhere it can actually be answered.
  // An always-open event has no registration to be missing, so nobody is asked
  // whether to "add a new row": signing in IS the whole of it (99zv).
  // Nor at a [Signing] session (99zzn): nobody registers for one.
  if (!args.confirmed && !session.isStandingEvent && !session.isSigning) {
    return {
      ok: false,
      needsConfirm: true,
      message: `"${name}" has no registration for ${program}.`,
      question: `"${name}" has no registration for ${program}.\n\n` +
        `Add a new row for ${program} — ${dateLabel}${slot ? ` at ${slot.rangeLabel}` : ''} ` +
        `(${session.location}), marked ${what} and flagged "Manually Added"?` +
        (standing ? `\n\nThey will also be kept on the list for every future ${program}` +
          (standingLunch ? ', with a lunch on each of those dates.' : '.') : '') +
        (lunch && !lunchOffered ? '\n\nNote: no lunch is scheduled for that date, so no meal will be counted.' : '')
    };
  }

  const headers = HEADERS.All_Registrants;
  const map = getIndexMap(headers);
  const row = new Array(headers.length).fill('');
  row[map['Event_Date']] = session.date;
  // The SLOT's own times on an appointment booking, the session's span on
  // everything else. The registrant row's Event_Time IS the appointment: it is
  // what the provider's list is built from, and what stops the form offering
  // that time to the next person (readBookedAppointmentTimes()).
  row[map['Event_Time']] = slot ? slot.rangeLabel : (session.eventTime || '');
  row[map['Location']] = session.location;
  row[map['Event']] = session.title;
  row[map['Name']] = name;
  // A walk-in takes its marks from the same two ticks an existing row does:
  // Lunch on its own feeds somebody without recording them as present, which
  // is how a take-out pickup can add a person to the record for the first time.
  row[map['Attended']] = attended;
  row[map['Lunch_Served']] = lunch;
  // Whatever the desk was given. Blank on every call that has none, which is
  // exactly what the column held before — never a placeholder, since an empty
  // Email is read as "we have no address" all over this file and a "-" is not.
  if (map['Phone'] !== undefined && args.phone) row[map['Phone']] = String(args.phone).trim();
  if (map['Email'] !== undefined && args.email) row[map['Email']] = String(args.email).trim();
  // USUALLY 'Attendee'. A registration typed at the desk for somebody's GUEST
  // carries 'Guest' and the member's name instead, which is the same shape a
  // form response produces (buildResponsePeople()) — and what keeps the guest
  // folded under the member on the door list rather than printed as a stranger
  // of their own (nestCheckInGuests()).
  const personType = String(args.personType || '').trim() || 'Attendee';
  row[map['Person_Type']] = personType;
  // Wants a meal, whether it has been handed over yet (lunch) or not (signup):
  // both are Lunch_Status = Needed, and Lunch_Served above is the only thing
  // that separates them.
  const wantsLunch = (lunch || signup) && lunchOffered;
  row[map['Lunch_Type']] = wantsLunch ? resolveWalkInLunchType(session) : 'No Lunch';
  row[map['Lunch_Status']] = wantsLunch ? 'Needed' : 'No Lunch';
  // HOW MANY MEALS this new row is for, and what became of them. The order
  // side is the number the desk typed; the consumption side is only written
  // when the desk actually counted something out, so a plain Lunch tick still
  // means what it always meant. Both go on at row-creation time rather than
  // through addQuickMarkMealCounts(), since there is nothing here to add to.
  const walkInMeals = quickMarkCount(args.mealsOrdered);
  writeMealsOrdered(row, map, wantsLunch ? walkInMeals : 0);
  [['Day1_Dined_In', args.ateHere], ['Day1_Taken_Out', args.tookHome],
    ['Meals_In_Fridge', args.inFridge]].forEach(pair => {
    const amount = quickMarkCount(pair[1]);
    if (amount > 0 && map[pair[0]] !== undefined) row[map[pair[0]]] = amount;
  });
  // WAITLISTED FROM BIRTH, when that is what the desk asked for. Written here
  // rather than stamped afterwards because there is nothing to stamp yet: the
  // four cells a waitlisting sets (see stampRegistrantRowWaitlisted()) are four
  // cells this row is being given for the first time, and Lunch_Status /
  // Lunch_Type above are corrected in the same breath — nobody on a waitlist
  // has a meal on order.
  row[map['Program_Status']] = waitlist ? 'Waitlisted' : 'Active';
  if (waitlist) {
    row[map['Lunch_Status']] = 'Waitlisted';
    writeMealsOrdered(row, map, 0);
  }
  // "Ring me if something opens up sooner" — the fact staff used to keep in a
  // note. See EARLIER_APPOINTMENT_CHOICES.
  if (map['Earlier_Appointment'] !== undefined && earlierAppointment) {
    row[map['Earlier_Appointment']] = earlierAppointment;
  }
  row[map['Primary_Registrant']] = String(args.primaryRegistrant || '').trim() || 'Self';
  row[map['Party_Size']] = 1;
  const how = waitlist ? 'Added to the waitlist at the desk'
    : (signup ? 'Lunch sign-up'
      : (lunch && !attended ? 'Take-out walk-in'
        : (register && !attended ? (slot ? 'Appointment booked at the desk' : 'Registered at the desk') : 'Walk-in')));
  // The standing facts about this person, on the row from the moment it
  // exists — a walk-in is exactly the case where nobody has had a chance to
  // read them off anything else. See stampRegularNeedsOnRow(), which does the
  // same for a row that already existed; here the cell is being written for
  // the first time, so it is one string rather than an edit.
  const walkInNeeds = regularNeedsFor(readRegularNeedRowsForAdd_(), {
    name, location: session.location, title: session.title, date: session.date
  }).filter(need => need.autoNote !== false);
  row[map['Admin_Notes']] = [
    `${how} added at the desk on ${formatDateLabel(new Date())}.`,
    ...walkInNeeds.map(need => `🔔 ${describeRegularNeed(need)}`)
  ].join(' · ');
  row[map['Manual_Override']] = 'Manually Added';
  row[map['Form_Source']] = waitlist
    ? 'Front desk waitlist (no form)'
    : (register && !attended && !lunch)
    ? 'Front desk registration (no form)'
    : (signup ? 'Front desk sign-up (no form)' : 'Walk-in (no form)');
  row[map['Event_ID']] = session.eventId;

  // Somebody standing at the desk outranks a past deletion of the same person
  // on the same session — lift the tombstone rather than leave the next sync
  // arguing with the row just typed in. See section 5c.
  // ALREADY ADDED IN THIS BATCH. A bulk registration's rows are not on the tab
  // until the batch closes, so the search at the top of applyQuickMarkLocked()
  // cannot find a row this batch has already made — without this, a list that
  // names somebody twice would put them on the session twice.
  const batchKey = `${session.eventId}|${normalizeNameKey(name)}|${personType}`;
  if (__registrantAddBatch && __registrantAddBatch.keys[batchKey]) {
    return {
      ok: true, namesChanged: false,
      message: `✅ ${name} is already registered for ${program} on ${dateLabel} — nothing to add.`
    };
  }

  clearRegistrantTombstones(registrantTombstoneKey(session.eventId, name, personType));

  // THE LEDGER FIRST, THEN THE TAB (§2). A walk-in is where the absence of a
  // second copy is worst: there is no form response behind this row, so if it
  // is lost in a render 99d's audit cannot reconstruct it and nothing else in
  // this project even knows it existed. An append that throws therefore means
  // the row is not written — the desk is refused, which is the right outcome
  // when the alternative is a registration nothing can recover.
  //
  // TWO ENTRIES WHEN THE DESK WAITLISTED THEM, for the reason the import's
  // are two (composeImportLedgerEntries_, 29): the fold's `registered` creates
  // an Active registration by construction, so "we put her down" and "there
  // was no seat" are recorded as the two facts they are.
  const walkInEntries = [makeLedgerEntry({
    kind: LEDGER_KINDS.REGISTERED,
    source: ledgerSource,
    eventId: row[map['Event_ID']],
    name: row[map['Name']],
    personType: row[map['Person_Type']],
    payload: ledgerPayloadFromRow(row, map),
    note: `${how} — no form response behind this row.`
  })];
  if (waitlist) {
    walkInEntries.push(makeLedgerEntry({
      kind: LEDGER_KINDS.WAITLISTED,
      source: ledgerSource,
      registrationId: walkInEntries[0].registrationId,
      eventId: row[map['Event_ID']],
      name: row[map['Name']],
      personType: row[map['Person_Type']],
      note: 'Added straight onto the waitlist at the desk — no seat and no meal.'
    }));
  }
  appendLedgerEntries(walkInEntries);

  // ONE NEW ROW IS ONE INSERTED ROW, not a redraw of the whole tab — see
  // addRegistrantRowsToTab_(), which also rebuilds the lunch dashboard for a
  // sign-up (same rule as the existing-row path above: a meal that now has to
  // be ordered). Inside a batch (a bulk registration, withRegistrantAddBatch_)
  // the row waits for the batch to close and goes in with the others.
  if (__registrantAddBatch) {
    __registrantAddBatch.sheet = sheet;
    __registrantAddBatch.rows.push(row);
    __registrantAddBatch.keys[batchKey] = true;
    if (signup) __registrantAddBatch.signup = true;
  } else {
    addRegistrantRowsToTab_(sheet, [row], { signup });
  }

  const standingNote = standing ? addStandingListMember(session, name, { standingLunch }) : '';
  const message = (waitlist
    ? `✅ ${name} added to the waitlist for ${program} — ${dateLabel}, ${session.location}. ` +
      `They hold no seat and no meal is ordered; staff take them off the waitlist on the Registrants tab ` +
      `when one comes free.`
    : (signup
      ? `✅ ${name} signed up for lunch on ${dateLabel} (${program}, ${session.location}) — new row added.`
      : (register && !attended && !lunch
        ? `✅ ${name} registered for ${program} — ${dateLabel}${slot ? ` at ${slot.rangeLabel}` : ''}, ${session.location}.` +
          (earlierAppointment ? ' They will be called if an earlier appointment opens up.' : '')
        : `✅ ${name} added as a walk-in on ${program} — ${dateLabel}, ${what}.`))) + standingNote +
    (walkInNeeds.length ? ` Noted: ${walkInNeeds.map(describeRegularNeed).join('; ')}.` : '');
  toastIfPossible(message);
  log(`addQuickMarkWalkIn: ${message}`);
  // A row that did not exist a moment ago is a name the stored lists do not
  // have. The open dialog patches its own copy (namesChanged, below), and the
  // STORED copy is now patched the same way (patchStoredQuickMarkIndex_)
  // rather than dropped — dropping it made the next dialog to open, this
  // person's or the next volunteer's, wait the twenty seconds a rebuild costs.
  // It is still dropped when the patch cannot be made (a session the stored
  // copy has never heard of, or nothing stored at all). Inside a batch, once,
  // when the batch closes.
  if (!__registrantAddBatch) noteRegistrantRowsAdded_([row]);
  // The name list for this session has a new entry on it now. The normalized
  // key travels with it so the dialog can add the name to the list it is
  // already holding, under the same identity rule this file uses everywhere,
  // instead of re-fetching the list or guessing at the rule in browser JS.
  return {
    ok: true, message, namesChanged: true, addedName: name, addedNameKey: normalizeNameKey(name),
    // So the dialog can take the slot out of its own list without re-fetching
    // it — the next person in the queue must not be offered the chair that was
    // just filled.
    bookedTime: slot ? slot.startLabel : ''
  };
}

// ----------------------------------------------------------------------------
// ADDING A ROW WITHOUT REDRAWING THE TAB
// ----------------------------------------------------------------------------
//
// A walk-in, a desk registration and every date of a bulk registration each
// used to end in renderRegistrantsSheet(): read the whole tab, add one row,
// rewrite and reformat all of it. On a year of registrations that is a read
// of forty-odd thousand cells and seventy to a hundred and eighty round trips
// (tools/render_bench.js) — to add ONE row. A bulk list of twenty people on
// eight dates was a hundred and sixty of them, which is what made it slow.
//
// So a new row is INSERTED where the render would have put it — the Upcoming
// section is sorted by date, and the row goes after the last row on or before
// its date — takes its formatting and dropdowns from the row beside it, and
// costs about five calls. What it does not get until the next full render (the
// hourly sync) is cosmetic: its zebra stripe and month tint are its
// neighbour's, and its two generated-file link cells are blank.
//
// It declines, and the caller redraws exactly as before, whenever the shape is
// not the ordinary one: a row dated before today (the Past section, where old
// months are hidden), an empty Upcoming section (no row to take a format
// from), a program with no block on the tab yet (only a full render can write
// the heading a block opens with — see 99zs), a header row that is not
// HEADERS.All_Registrants in order, or more rows at once than
// REGISTRANT_INSERT_MAX_ROWS.

/** Past this many rows in one go, one redraw is cheaper than the inserts. */
const REGISTRANT_INSERT_MAX_ROWS = 40;

/**
 * The open batch, or null. See withRegistrantAddBatch_(). A plain `let`,
 * null at load, so file order cannot matter.
 */
let __registrantAddBatch = null;

/**
 * Runs `fn` with new registrant rows HELD rather than written, then writes all
 * of them at once — for a caller adding many rows in one execution (a bulk
 * registration: one person on eight dates is eight rows and should be one
 * write, not eight). Nested calls join the outer batch. The rows are written
 * in a `finally`, because every one of them already has its ledger entry
 * buffered; a batch that threw half way still puts on the tab the rows it
 * had made, exactly as the one-at-a-time version would have.
 */
function withRegistrantAddBatch_(fn) {
  if (__registrantAddBatch) return fn();
  __registrantAddBatch = { sheet: null, rows: [], keys: {}, signup: false, needs: null };
  let batch;
  try {
    return fn();
  } finally {
    batch = __registrantAddBatch;
    __registrantAddBatch = null;
    if (batch && batch.rows.length && batch.sheet) {
      addRegistrantRowsToTab_(batch.sheet, batch.rows, { signup: batch.signup });
      noteRegistrantRowsAdded_(batch.rows);
    }
  }
}

/** Regular_Needs, read once per batch instead of once per row. */
function readRegularNeedRowsForAdd_() {
  const batch = __registrantAddBatch;
  if (!batch) return readRegularNeedRows();
  if (!batch.needs) batch.needs = readRegularNeedRows();
  return batch.needs;
}

/**
 * Puts `rows` (HEADERS.All_Registrants order) on the Registrants tab: inserted
 * in place where it can (insertRegistrantRowsInPlace_), the whole tab redrawn
 * for whatever could not be. `opts.signup` rebuilds the lunch dashboard after,
 * because a sign-up is a meal somebody now has to order.
 */
function addRegistrantRowsToTab_(sheet, rows, opts) {
  opts = opts || {};
  const landed = insertRegistrantRowsInPlace_(sheet, rows);
  const rest = rows.filter(row => landed.indexOf(row) === -1);
  let existing = null;
  if (rest.length) {
    existing = getSectionedRows(sheet, HEADERS.All_Registrants, 'Event_ID');
    rest.forEach(row => existing.push(row));
    renderRegistrantsSheet(false, existing);
  }
  if (opts.signup) {
    updateMasterLunchDashboard(existing || getSectionedRows(sheet, HEADERS.All_Registrants, 'Event_ID'));
  }
}

/**
 * Inserts `rows` into the Upcoming section in date order. Returns the rows
 * that are now on the tab — all of them, or none when the shape is not one
 * this handles (see the banner above), or the ones that landed before
 * something failed. Never throws: the caller redraws the rest.
 *
 * ONE ROW DATED BEFORE TODAY DECLINES THE WHOLE SET: that row needs a redraw
 * anyway, and the others ride in it rather than being inserted first and
 * rewritten a moment later.
 */
function insertRegistrantRowsInPlace_(sheet, rows) {
  const landed = [];
  if (!sheet || !rows || !rows.length || rows.length > REGISTRANT_INSERT_MAX_ROWS) return landed;
  const headers = HEADERS.All_Registrants;
  const numCols = headers.length;
  const dateIdx = headers.indexOf('Event_Date');
  const todayKey = formatDateKey(new Date());

  const incoming = rows.map(row => ({ row, date: coerceDate(row[dateIdx]) }));
  if (incoming.some(item => !item.date || formatDateKey(item.date) < todayKey)) return landed;

  let zone, grid;
  try {
    zone = getSectionZones(sheet, 'Event_ID')[0];
    grid = readSheetGrid(sheet, false);
  } catch (err) {
    return landed;
  }
  if (!zone || !grid || zone.dataEnd < zone.dataStart) return landed;
  const headerLine = grid.values[zone.headerRow - 1] || [];
  if (!headers.every((header, i) => normalizeHeaderText(headerLine[i]) === header)) return landed;

  // WHERE EACH ROW GOES, AGAINST THE TAB AS IT STANDS — and since the tab is
  // grouped by program (99zs), that is inside its own program's block rather
  // than anywhere its date happens to fall. A row inserted by date alone would
  // land under another program's heading, which is not a cosmetic difference
  // the next render tidies: it is the row saying one thing and the heading over
  // it saying another, to anybody reading the tab in between.
  //
  // So the block is found first, by the same Location + Event key the grouping
  // draws, and the row goes after the last row in THAT block dated on or
  // before it. A program with no rows on the tab yet has no block and no
  // heading, and the only thing that can write a heading is a full render — so
  // that row declines here and the caller redraws, exactly as a past-dated row
  // or an empty section does.
  const map = getIndexMap(headers);
  const lines = grid.values.slice(zone.dataStart - 1, zone.dataEnd);
  const blocks = {};
  lines.forEach((line, i) => {
    if (isSectionedDividerValue(line[0])) return;
    const d = coerceDate(line[dateIdx]);
    if (!d) return;
    const key = registrantProgramGroupKey(line, map);
    (blocks[key] = blocks[key] || []).push({ row: zone.dataStart + i, date: d });
  });

  const groups = {};
  for (const item of incoming) {
    const block = blocks[registrantProgramGroupKey(item.row, map)];
    if (!block || block.length === 0) return landed;
    let after = null;
    block.forEach(entry => { if (entry.date.getTime() <= item.date.getTime()) after = entry.row; });
    const at = after === null ? block[0].row : after + 1;
    const group = groups[at] = groups[at] || { rows: [], top: after === null };
    group.rows.push(item);
  }
  // Bottom up, so an insert never moves a position still to be used.
  const positions = Object.keys(groups).map(Number).sort((a, b) => b - a);
  const textCol = headers.indexOf('Event_Time') + 1;

  positions.forEach(at => {
    const group = groups[at].rows.sort((a, b) => a.date - b.date);
    const top = groups[at].top;
    const n = group.length;
    const first = at;
    let inserted = false;
    try {
      // Only the neighbour the format is copied from differs; the row the new
      // rows occupy is `first` either way.
      if (top) sheet.insertRowsBefore(first, n);
      else sheet.insertRowsAfter(first - 1, n);
      inserted = true;
      const target = sheet.getRange(first, 1, n, numCols);
      // Nothing inherited from the neighbour may refuse the values: the render
      // writes values before validations for the same reason.
      target.clearDataValidations();
      // Text BEFORE the value, or "10:00 AM" becomes a time dated 1899 — see
      // stampTextColumns().
      if (textCol > 0) sheet.getRange(first, textCol, n, 1).setNumberFormat('@');
      // And the tick boxes NOT text, before the value, or a row inserted under
      // a text-formatted neighbour writes its unticked boxes as the word
      // "false" (99zze). The values themselves go out as booleans.
      const checkboxCols = registrantCheckboxColumns_();
      stampCheckboxColumns_(sheet, headers, checkboxCols, first, n);
      coerceCheckboxColumns_(group.map(item => item.row), headers, checkboxCols);
      target.setValues(group.map(item => item.row));
    } catch (err) {
      log(`ℹ️ Could not insert ${n} registrant row(s) in place (${err}) — redrawing the tab instead.`);
      if (inserted) {
        try { sheet.deleteRows(first, n); } catch (e) { /* blank rows; the redraw drops them */ }
      }
      invalidateSectionedRowsCache(sheet);
      return;
    }
    group.forEach(item => landed.push(item.row));
    // The look of the row beside it — number formats, colours, the dropdowns
    // and tick boxes. Cosmetic from here on: a failure leaves a correct row
    // that the next render dresses properly.
    try {
      // The row BELOW when these went in at the top of a block, because the row
      // above is then the program's heading band (99zs) and copying that would
      // dress a registrant as a heading.
      const source = top ? first + n : first - 1;
      sheet.getRange(source, 1, 1, numCols)
        .copyTo(sheet.getRange(first, 1, n, numCols), SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
      // The neighbour's format may be the stale Plain text this tab carried
      // before 99zze; the next single-cell tick written here would then land
      // as a word. Put the tick-box columns back.
      stampCheckboxColumns_(sheet, headers, registrantCheckboxColumns_(), first, n);
      setDataRowHeights(sheet, first, n);
    } catch (err) {
      log(`ℹ️ Inserted ${n} registrant row(s) but could not copy the formatting beside them (${err}).`);
    }
  });
  invalidateSectionedRowsCache(sheet);
  return landed;
}

/**
 * The stored Quick Mark lists, told about rows just added — patched when
 * possible, dropped when not — and the door's rosters dropped as they always
 * were (they rebuild on their own, from the same rows).
 */
function noteRegistrantRowsAdded_(rows) {
  let patched = false;
  try {
    patched = patchStoredQuickMarkIndex_(rows);
  } catch (err) {
    log(`ℹ️ Could not patch the stored Quick Mark lists (${err}) — dropping them instead.`);
  }
  if (patched) clearCheckInStore();
  else invalidateQuickMarkIndexCache();
}

/**
 * Adds `rows` to the STORED Quick Mark index (cache and hidden tab) the way
 * buildQuickMarkIndex() would have: each name into its session's bucket (and
 * the program's undated bucket), a booked appointment time off the free list,
 * a new name onto the member list. True when every row found its session;
 * false — change nothing — when there is no stored index or a row names a
 * session the stored copy does not have, and the caller drops it instead.
 */
function patchStoredQuickMarkIndex_(rows) {
  const index = readCachedQuickMarkIndex() || readSheetQuickMarkIndex();
  if (!index || !index.namesBySession || !Array.isArray(index.members)) return false;
  delete index.fromCache;
  delete index.fromSheet;
  const map = getIndexMap(HEADERS.All_Registrants);
  const sep = QUICK_MARK_SESSION_KEY_SEPARATOR;

  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    const name = String(row[map['Name']] || '').trim();
    if (!name) continue;
    const location = String(row[map['Location']] || '').trim();
    const titleKey = quickMarkTitleKey(row[map['Event']]);
    const d = coerceDate(row[map['Event_Date']]);
    const dateKey = d ? formatDateKey(d) : '';
    const nameKey = normalizeNameKey(name);
    const slot = map['Event_Time'] === undefined ? '' : appointmentStartLabelOf(row[map['Event_Time']]);
    const status = String(row[map['Program_Status']] || '').trim() || 'Active';

    const sessions = index.sessions.filter(s => s.location === location &&
      quickMarkTitleKey(s.title) === titleKey && (s.dateKey === dateKey || !s.dateKey));
    if (!sessions.some(s => s.dateKey === dateKey)) return false;
    sessions.forEach(s => {
      const bucket = index.namesBySession[`${s.location}${sep}${s.value}`];
      if (bucket && !bucket.keys.some((k, i) => k === nameKey && bucket.times[i] === slot) &&
        bucket.names.length < QUICK_MARK_MAX_DROPDOWN_ITEMS) {
        bucket.names.push(name);
        bucket.keys.push(nameKey);
        bucket.times.push(slot);
        bucket.statuses.push(status);
      }
      if (slot && Array.isArray(s.times)) s.times = s.times.filter(t => t.value !== slot);
    });

    if (!index.members.some(m => m.key === nameKey)) {
      const member = {
        name, key: nameKey,
        search: memberSearchNames(name, '').join(' ').toLowerCase(),
        household: []
      };
      const at = index.members.findIndex(m => m.name.localeCompare(name) > 0);
      if (at === -1) index.members.push(member);
      else index.members.splice(at, 0, member);
    }
  }
  writeCachedQuickMarkIndex(index);
  writeSheetQuickMarkIndex(index);
  return true;
}

/**
 * Puts one person on a program's STANDING LIST from the desk, and says in
 * one short clause what happened — appended to whatever message the mark
 * itself produced, because it is a rider on that action rather than an action
 * of its own.
 *
 * WHY THIS EXISTS. Plenty of people have come to the same class every week
 * since 2015 and have never filled in a registration form in their lives; the
 * instructors who email them need the list to be right anyway. The form's club
 * option (see CLUB_TAG) already promises exactly this — "sign up once and stay
 * on the list" — so the answer is not a second mechanism but the same one,
 * reachable by staff: a Club_Members row, which applyClubRosterCatchup() books
 * into every future session of the program, and which staff take somebody
 * off by unticking Active.
 *
 * IT DOES NOT NEED THE PROGRAM TO BE TAGGED [Club]. That tag decides whether
 * the public FORM offers to join; a standing place added at the desk is a
 * decision staff have already made, and refusing it because a calendar
 * description lacks a word would leave the Zoom classes — the whole reason
 * this was asked for — unable to have one.
 *
 * WITH OR WITHOUT A LUNCH — options.standingLunch, which is the desk's answer
 * to "a place every time, or a place and a meal every time?". It is written to
 * the roster row's own Lunch column, which is where the fact belongs: staff
 * can see it, change it on the tab, and applyClubRosterCatchup() reads it back
 * on every booking it makes. Nothing here books a meal directly.
 *
 * Failure is reported, never thrown: the registration this rides on has
 * already been written, and losing it to a roster problem would be a much
 * worse outcome than a message saying the standing part did not take.
 */
function addStandingListMember(session, name, options) {
  const wantsLunch = !!(options && options.standingLunch);
  // Both are in CLUB_LUNCH_OPTIONS, which is the Lunch column's own validation
  // list — a value outside it would be written and then flagged as invalid on
  // the tab the moment somebody looked at it.
  const lunchType = wantsLunch ? 'Yes - Lunch' : 'No Lunch';
  try {
    const title = String((session && session.title) || '').trim();
    const location = String((session && session.location) || '').trim();
    if (!title) return ' (no program name, so no standing place was added)';

    // An [All Locations] program's roster is one list, not one per room, so
    // the key has to be scoped the same way the form's own club joins scope it
    // — which is decided by the form the sessions share.
    let formId = String((session && session.formId) || '').trim();
    if (!formId) {
      const found = findNearestSessionForProgram(title, location, '');
      // The walk-in path refuses this before it gets here; this is the other
      // caller, where the person already had a registration and the program
      // was never looked up. Same rule, same reason — see
      // applyClubRosterCatchup().
      if (found && found.isAssistance) {
        return ` (${title} is booked by appointment, so there is no standing list for it.)`;
      }
      formId = found ? found.formId : '';
    }
    const clubKey = computeClubKey(title, location, formId ? getSharedFormIdSet().has(formId) : false);
    if (!clubKey) return ' (no standing place was added)';

    const result = upsertClubMembers([{
      clubKey,
      club: title,
      location,
      name,
      personType: 'Attendee',
      primaryRegistrant: 'Self',
      lunchType,
      // SAID AT THE DESK, JUST NOW, by somebody with the person in front of
      // them — so it outranks whatever the row already said, which a form
      // re-submission deliberately does not. See upsertClubMembers().
      lunchTypeFromDesk: true,
      source: 'Added at the front desk'
    }]);
    const meals = wantsLunch ? ', with a lunch each time' : '';
    if (result.added > 0) return ` They are now on the standing list for every future ${title}${meals}.`;
    if (result.reactivated > 0) return ` They are back on the standing list for every future ${title}${meals}.`;
    if (result.lunchChanged > 0) {
      return wantsLunch
        ? ` They were already on the standing list for ${title}, and will now get a lunch each time.`
        : ` They were already on the standing list for ${title}; their standing lunch has been taken off.`;
    }
    return ` They were already on the standing list for ${title}${meals}.`;
  } catch (err) {
    log(`addStandingListMember: could not add "${name}" to a standing list (${err}).`);
    return ` (their registration is saved, but the standing list could not be updated — ${err})`;
  }
}

/**
 * The synthetic "session" a lunch-only walk-in is recorded against: a real
 * date and location, no calendar event, and an Event_ID that says so (see
 * makeLunchOnlyEventId()). Everything downstream keys off date+location
 * anyway, so the meal is counted exactly like a program-day meal.
 */
function buildLunchOnlySession(dateKey, location) {
  const key = dateKey || formatDateKey(new Date());
  const loc = String(location || '').trim();
  if (!loc) return null; // a meal has to belong to a kitchen
  const date = parseDateKey(key);
  return {
    date,
    dateKey: key,
    location: loc,
    title: lunchOnlyRowTitle(loc, key),
    eventId: makeLunchOnlyEventId(key, loc),
    // No calendar event behind it, so no clock time to show.
    eventTime: '',
    lunchType: ''
  };
}

/**
 * A session of `program`: the one on `wantedDateKey` when the Quick Mark
 * choice named a date, else the one nearest to today (today, else the soonest
 * upcoming, else the most recent past). Read from the session table, which is
 * the only place an Event_ID (the key every registrant row is joined on)
 * can come from.
 */
function findNearestSessionForProgram(program, location, wantedDateKey) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const dash = ss.getSheetByName(SHEET_NAMES.PROGRAM_DASHBOARD);
  if (!dash) return null;

  const headers = HEADERS.All_Program_Sessions;
  const map = getIndexMap(headers);
  const todayKey = formatDateKey(new Date());
  const wanted = normalizeNameKey(program);

  const matches = [];
  getSectionedRows(dash, headers, 'Event_ID').forEach(row => {
    const byTitle = normalizeNameKey(row[map['Clean_Title']]) === wanted;
    // A row whose Clean_Title was knocked out of place by hand still carries
    // its program in its Event_ID (99zzs). A row of another name is checked
    // only on the wanted date, so a walk-in costs a digest per row that day and
    // per row of this program, not one per row on the tab.
    if (!byTitle && !wantedDateKey) return;
    const rowLocation = String(row[map['Location']] || '').trim();
    if (location && rowLocation !== location) return;
    const date = coerceDate(row[map['Event_Date']]);
    if (!date) return;
    if (wantedDateKey && formatDateKey(date) !== wantedDateKey) return;
    // `verified`: the row's own Event_ID agrees it is this program. A title
    // typed onto the wrong row still matches by name, so on the same day the
    // row the id vouches for wins.
    const verified = sessionRowIsProgram_(row, map, program);
    if (!byTitle && !verified) return;
    const title = byTitle ? String(row[map['Clean_Title']] || '').trim() : String(program || '').trim();
    matches.push({
      verified,
      date,
      dateKey: formatDateKey(date),
      location: rowLocation,
      title,
      eventId: String(row[map['Event_ID']] || '').trim(),
      eventTime: formatTimeRange(date, map['Event_End'] === undefined ? '' : row[map['Event_End']]),
      // The four facts a DESK booking needs beyond a walk-in's: where the
      // session ends and how long one slot is (to cut its appointments),
      // whether it is booked by appointment at all, and which form covers it
      // — the last because a standing place is filed under a key that is
      // scoped differently for an [All Locations] program (computeClubKey()).
      end: map['Event_End'] === undefined ? null : coerceDate(row[map['Event_End']]),
      slotMinutes: map['Slot_Minutes'] === undefined ? 0 : (Number(row[map['Slot_Minutes']]) || 0),
      isAssistance: map['Personalized_Assistance'] !== undefined &&
        isAssistanceColumnValue(row[map['Personalized_Assistance']]),
      // A [Signing] drop-in (99zzn): no walk-in question, like an always-open event.
      isSigning: map['No_Registration'] !== undefined &&
        isSigningSession(title, row[map['No_Registration']]),
      formId: String(row[map['Form_ID']] || '').trim(),
      lunchType: ''
    });
  });
  if (matches.length === 0) return null;

  matches.sort((a, b) => {
    if (a.dateKey === b.dateKey && a.verified !== b.verified) return a.verified ? -1 : 1;
    const rank = c => (c.dateKey === todayKey ? 0 : (c.dateKey > todayKey ? 1 : 2));
    if (rank(a) !== rank(b)) return rank(a) - rank(b);
    if (rank(a) === 2) return b.date - a.date; // past: newest first
    return a.date - b.date;                    // future: soonest first
  });
  return matches[0];
}

/**
 * A session's time as staff say it out loud: "10:00 AM – 11:30 AM".
 *
 * Falls back to the start time alone when there is no end — a row written
 * before Event_End existed, or a calendar event with no duration. Returns ''
 * for no start at all, so a blank cell stays blank rather than becoming a
 * confident-looking wrong answer.
 */
function formatTimeRange(start, end) {
  const from = coerceDate(start);
  if (!from) return '';
  const label = formatTimeLabel(from);
  const to = clockTimeOnDayOf(coerceDate(end), from);
  if (!to || to <= from) return label;
  return `${label} – ${formatTimeLabel(to)}`;
}

/**
 * An end time that is a CLOCK TIME rather than a moment — 30 Dec 1899, 11:30 —
 * moved onto the day its session actually runs. Anything else is handed back
 * untouched.
 *
 * A cell holding only a time is how Sheets stores one, so an Event_End that has
 * been retyped by a person (or coerced from text) reads back dated to the 1899
 * epoch. Compared against a real session start it is always EARLIER, so the
 * range collapsed to the start alone — "10:00 AM" — which is precisely the
 * lone time-like string Sheets then ate back into another 1899 value. Reading
 * it as the clock time it plainly is keeps the range, and keeps the column
 * showing a time range rather than a date.
 */
function clockTimeOnDayOf(time, day) {
  if (!time || !day || time.getFullYear() >= 1900) return time;
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(),
    time.getHours(), time.getMinutes(), time.getSeconds());
}

/**
 * One clock time, the way this workbook writes clock times everywhere:
 * "10:00 AM". Returns '' for anything that is not a date, so a blank stays
 * blank rather than becoming "Invalid Date".
 *
 * One implementation because there were three, spelled identically and free to
 * drift: the range above, the appointment slot labels, and the time-block
 * merge all say the same thing to the same person on the same screen.
 */
function formatTimeLabel(value) {
  const date = coerceDate(value);
  return date ? Utilities.formatDate(date, TIMEZONE, 'h:mm a') : '';
}

/**
 * An Event_Time cell as the words it is meant to hold — "10:00 AM",
 * "10:00 AM – 11:30 AM" — whatever shape the cell has ended up in.
 *
 * WHY A DATE EVER COMES BACK OUT OF THIS COLUMN. Event_Time is written as
 * text, but a session with no end time (or one whose stored end is not after
 * its start) writes the START ALONE — "10:00 AM" — and Sheets coerces a cell
 * that merely LOOKS like a time into a real time value, whose date part is the
 * epoch Sheets counts from: 30 Dec 1899. The cell then reads back as a Date,
 * and under a date number format it SHOWS as "12/30/1899" beside a perfectly
 * correct Event_Date. It is the same coercion setEventTimeFormulas() exists to
 * dodge on the session table, arriving on the registrant rows by the one route
 * that tab has: a single time with no range around it.
 *
 * Both halves of that are fixed at the source — the column is stamped as plain
 * text before the rows are written (see writeUpcomingPastSections()) — but
 * every workbook that has been running since before this has cells already
 * coerced, and everything that READS a time (the appointment slot match, the
 * provider list, the instructor sheet) has to keep working on those. Turning
 * the Date back into its label is all that takes, and it is what heals the
 * cell: the next render writes the label back as text.
 */
function eventTimeLabelOf(value) {
  // Duck-typed rather than `instanceof Date`: a value that came out of a cell
  // is a date if it behaves like one, and the identity check is the sort of
  // thing that quietly stops being true across a realm boundary.
  if (value && typeof value.getMonth === 'function') return formatTimeLabel(value);
  return String(value === null || value === undefined ? '' : value).trim();
}

/** Hot/Cold for a walk-in's meal, taken from that day's menu; 'Hot' if the menu says nothing. */
function resolveWalkInLunchType(session) {
  const info = getMealInfoForDate(session.date, session.location);
  const type = info ? String(info.type || '').trim() : '';
  return (type === 'Hot' || type === 'Cold') ? type : 'Hot';
}

