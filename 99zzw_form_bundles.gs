// ============================================================================
// 99zzw. FORM BUNDLES — several programs, one sign-up form a month
// ============================================================================
//
// WHAT WAS ASKED (Max, Dec 2026): "we're starting to bundle all the art
// programs together … let's get all the art programs on one form." January
// had seven art dates at Ashbridge on five forms — Jane Shafter's Mondays and
// four one-off Friday workshops — and the same five people filled in four of
// them. "Move Sessions to Another Form" (47) can put one month together by
// hand. This does it every month, by itself.
//
// THE SETTING IS A TAB. `Form_Bundles`, one row per bundle:
//
//   Bundle          the name the form is called by ("Art Programs").
//   Location        the building, or blank for every building. A bundle is
//                   always ONE form per building per month — never one form
//                   for two buildings.
//   Title_Contains  comma-separated words. A program whose calendar title
//                   contains any of them, as whole words in any case, is in
//                   the bundle — which is what lets a one-off workshop with a
//                   title nobody has seen before land on the form the moment
//                   it is put on the calendar.
//   Active          blank or ticked = on. Untick to stop bundling; forms
//                   already made keep their dates.
//
// WHAT IT DOES NOT CHANGE. A program in a bundle is still its own program
// everywhere else: its own Event_IDs, its own rows, roster, leader, room,
// club roster and Program_Settings row. Only the FORM is shared — which is the
// whole of what "Move Sessions" did, done the same way, with its labels naming
// each date's program (formatSessionLabel()'s showTitle).
//
// NEVER BUNDLED: an appointment program (it books a time, not a date — 94), a
// [No Registration] program (there is no form), an [All Locations] program
// (its form already spans buildings) and lunch.
//
// TWO HALVES, because a date reaches a form two ways.
//
//   1. A NEW DATE (processBundledCalendarGroup_, called from
//      processCalendarGroup() in 24 before anything else would choose a form).
//      Its month's bundle form is found or made, the row is written onto it,
//      and the calendar event gets its link — so a new workshop never gets a
//      form of its own first. The ordinary path cannot be used for this: it
//      calls refreshFormForNewDates(), which retitles a form to ONE program and
//      rewrites its dates from that program's group alone, and on a shared form
//      that would wipe every other program's dates off it.
//
//   2. A DATE ALREADY ON THE SHEET (applyFormBundles, after the render in the
//      calendar sync). Any upcoming bundled row still naming another form —
//      the first run after a bundle is set up, a program whose title has just
//      started to match — is moved onto its month's form with the same
//      writeFormIdOntoSessions() 47 uses. Then every bundle form touched this
//      run (or in an earlier slice — the list is stored) has its dates, its
//      description and its sign-up options re-read from the rows.
//
// FINDING THE MONTH'S FORM. In order: the one this file recorded for that
// building, bundle and month; else ADOPTED — the form already holding the most
// of that month's bundled dates, provided every UPCOMING date on it is a
// bundled date of the same building and month (so a long series form is never
// adopted, and January's dates already put on Sketch Club's form by hand stay
// exactly where they are, link and all); else a new form, "<Bundle> — <Month>".
// An adopted form is retitled to that name once.
//
// NOTHING IS LOST IN THE MOVE. A form whose dates move away is no longer read
// by the hourly import (27 reads the forms the rows name). So a form is only
// moved off when it has NO responses newer than the last registration sync —
// otherwise its dates wait for the next run, after the import has read them.
// A form left with no rows at all is then closed, with a message pointing at
// the bundle form, so a link already in somebody's inbox says where to go
// instead of quietly taking a sign-up nobody will see.
//
// A BUNDLE'S CLUB (Max, Dec 2026: "let people become Art Club members to get
// auto signed up for art programs, and let them pick which days"). A bundle
// row with a Club_Name makes its forms offer "I want to sign up for all future
// Art Club meetings" and ask "which days?". Joining files ONE Club_Members row
// under the club's own key (computeClubKey(Club_Name, building)) with the days
// ticked in its Days cell, and books this month's bundled dates on those days.
// From then on the ordinary club catch-up (41) books that member onto every
// bundled date on their days — whatever each program is called that month —
// because every bundled session is also filed under its bundle's club key.
// Staff can add a member by typing a row (Club "Art Club", Location, Name,
// Days, Active); the key is worked out from Club and Location when it is blank.
// A program's own club (Jane Shafter's Mondays) keeps its own roster as it was.
//
// RENAMES. A rename (22) needs a form that carries one program's title. A
// bundle form carries several, so for a form this file made or adopted, 22
// asks bundleFormRenameTitle_() instead: the one title on it that is no longer
// on the calendar, if there is exactly one.
//
// Numbered after `99zzv` for the usual reason — never renumber. Behavior plus
// self-contained constants; its schema (`SHEET_NAMES.FORM_BUNDLES`,
// `HEADERS.Form_Bundles`) is in `03`, and everything it reaches for it reads at
// CALL time. `21`, `22` and `24` reach it through hoisted declarations.
// ============================================================================

/** Where the bundle forms and the not-yet-refreshed list are kept. */
const FORM_BUNDLE_REGISTRY_PROP_KEY = 'FORM_BUNDLE_REGISTRY_V1';

/** The rows a brand-new Form_Bundles tab starts with — what was asked for. */
const FORM_BUNDLE_SEED_ROWS = [
  ['Art Programs', 'Ashbridge',
    'Art Workshop, Art Inspiration, Art in Nature, Sketch Club, Watercolor, Zentangle', 'Art Club', true,
    'Every art program at Ashbridge in a month shares one sign-up form. Art Club members are signed up ' +
    'for them automatically on the days they pick.']
];

/** The weekday choices on a bundle club's "which days?" question, Monday = 1. */
const FORM_BUNDLE_DAY_CHOICES = ['Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays'];

/** What a closed form says once its dates have moved onto a bundle form. */
const FORM_BUNDLE_CLOSED_MESSAGE_PREFIX = 'This sign-up has moved. Please sign up here instead: ';

let __formBundleRulesCache = null;
let __formBundleRegistryCache = null;

function invalidateFormBundleCaches_() {
  __formBundleRulesCache = null;
  __formBundleRegistryCache = null;
}

// --- the rules ---------------------------------------------------------------

/** Lower case, one space, no surrounding space. */
function formBundleNorm_(value) {
  return String(value === null || value === undefined ? '' : value).trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * Pure. `rows` in HEADERS.Form_Bundles order -> [{ name, location, words[] }],
 * Active ones only, rows with no name or no words skipped.
 */
function parseFormBundleRules_(rows, headers) {
  const map = getIndexMap(headers || HEADERS.Form_Bundles);
  const rules = [];
  (rows || []).forEach(row => {
    const name = String(row[map['Bundle']] || '').trim();
    const words = String(row[map['Title_Contains']] || '').split(',')
      .map(formBundleNorm_).filter(Boolean);
    if (!name || words.length === 0) return;
    const active = row[map['Active']];
    if (active === false || /^(false|no|off)$/i.test(String(active === undefined ? '' : active).trim())) return;
    rules.push({ name, location: String(row[map['Location']] || '').trim(), words,
      clubName: map['Club_Name'] === undefined ? '' : String(row[map['Club_Name']] || '').trim() });
  });
  return rules;
}

/** Pure. Does `title` contain `word` as whole words (any case, any spacing)? */
function formBundleWordMatches_(title, word) {
  const t = formBundleNorm_(title);
  const w = formBundleNorm_(word);
  if (!t || !w) return false;
  const escaped = w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^a-z0-9])${escaped}($|[^a-z0-9])`).test(t);
}

/**
 * Pure. The first rule (top to bottom) whose building fits and whose words
 * match, or null. `rules` defaults to the tab's.
 */
function formBundleFor(title, location, rules) {
  const list = rules || readFormBundleRules_();
  const loc = formBundleNorm_(location);
  for (let i = 0; i < list.length; i++) {
    const rule = list[i];
    if (rule.location && formBundleNorm_(rule.location) !== loc) continue;
    if (rule.words.some(word => formBundleWordMatches_(title, word))) return rule;
  }
  return null;
}

/** The tab's rules, read once per execution. Never throws; a missing tab is no bundles. */
function readFormBundleRules_() {
  if (__formBundleRulesCache) return __formBundleRulesCache;
  let rules = [];
  try {
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_NAMES.FORM_BUNDLES);
    if (sheet) rules = parseFormBundleRules_(readSimpleTable(sheet, HEADERS.Form_Bundles), HEADERS.Form_Bundles);
  } catch (err) {
    log(`ℹ️ Could not read "${SHEET_NAMES.FORM_BUNDLES}" (${err}) — no programs are bundled this run.`);
  }
  __formBundleRulesCache = rules;
  return rules;
}

/**
 * Draws the tab, with the seed rows, if it is not there. Returns the sheet.
 * Leaves a tab that already has a header alone.
 */
function ensureFormBundlesTab_(ss) {
  const book = ss || SpreadsheetApp.getActiveSpreadsheet();
  const existingSheet = book.getSheetByName(SHEET_NAMES.FORM_BUNDLES);
  if (existingSheet) return existingSheet;
  const sheet = getOrCreateSheet(book, SHEET_NAMES.FORM_BUNDLES);
  const headers = HEADERS.Form_Bundles;
  ensureSheetColumns(sheet, headers.length);
  writeSectionBanner(sheet, MEMORY_TAB_BANNER_ROW, headers.length,
    '🧺 Form Bundles — programs that share one sign-up form a month', {
      note: 'Every program whose title contains one of the Title_Contains words (comma-separated, whole ' +
        'words, any case) goes on ONE sign-up form per building per month, each date labelled with its ' +
        'program. Location blank = every building, each with its own form. Untick Active to stop; forms ' +
        'already made keep their dates. Club_Name (optional): the form offers to join that club, and ' +
        'members are signed up for every bundled program on the days they tick (Days on Club_Members). ' +
        'Appointment, no-registration and all-locations programs are never bundled.'
    });
  writeSectionHeader(sheet, MEMORY_TAB_HEADER_ROW, headers.length, headers);
  if (FORM_BUNDLE_SEED_ROWS.length > 0) {
    sheet.getRange(MEMORY_TAB_DATA_ROW, 1, FORM_BUNDLE_SEED_ROWS.length, headers.length)
      .setValues(FORM_BUNDLE_SEED_ROWS.map(row => row.slice(0, headers.length)));
  }
  try {
    const activeCol = headers.indexOf('Active') + 1;
    sheet.getRange(MEMORY_TAB_DATA_ROW, activeCol, Math.max(1, sheet.getMaxRows() - MEMORY_TAB_HEADER_ROW), 1)
      .insertCheckboxes();
    if (FORM_BUNDLE_SEED_ROWS.length > 0) {
      sheet.getRange(MEMORY_TAB_DATA_ROW, activeCol, FORM_BUNDLE_SEED_ROWS.length, 1)
        .setValues(FORM_BUNDLE_SEED_ROWS.map(row => [row[headers.indexOf('Active')] !== false]));
    }
  } catch (err) {
    log(`ℹ️ Could not put check boxes on ${SHEET_NAMES.FORM_BUNDLES} (${err}).`);
  }
  freezeRowsSafely(sheet, MEMORY_TAB_HEADER_ROW);
  invalidateFormBundleCaches_();
  log(`Drew the "${SHEET_NAMES.FORM_BUNDLES}" tab with ${FORM_BUNDLE_SEED_ROWS.length} bundle(s).`);
  return sheet;
}

// --- the registry -------------------------------------------------------------

/** { forms: { key: formId }, dirty: [formId] }. Read once per execution. */
function getFormBundleRegistry_() {
  if (__formBundleRegistryCache) return __formBundleRegistryCache;
  let parsed = null;
  try {
    const raw = readDocumentStoreProperty(FORM_BUNDLE_REGISTRY_PROP_KEY);
    parsed = raw ? JSON.parse(raw) : null;
  } catch (err) {
    log(`⚠️ Could not read the form bundle registry (${err}) — starting it afresh.`);
  }
  __formBundleRegistryCache = {
    forms: (parsed && parsed.forms) || {},
    dirty: (parsed && Array.isArray(parsed.dirty)) ? parsed.dirty : []
  };
  return __formBundleRegistryCache;
}

/** Written at once: a bundle form nothing records is a second form next run. */
function saveFormBundleRegistry_() {
  if (!__formBundleRegistryCache) return;
  writeDocumentStoreProperty(FORM_BUNDLE_REGISTRY_PROP_KEY, JSON.stringify(__formBundleRegistryCache));
}

/** Pure. The registry key for one building's bundle in one month. */
function formBundleKey_(calendarId, bundleName, monthLabel) {
  return `${String(calendarId || '').trim()}::${formBundleNorm_(bundleName)}::${String(monthLabel || '').trim()}`;
}

/** True for a form this file made or adopted. */
function isFormBundleForm_(formId) {
  const id = String(formId || '').trim();
  if (!id) return false;
  const forms = getFormBundleRegistry_().forms;
  return Object.keys(forms).some(key => forms[key] === id);
}

function markFormBundleDirty_(formId) {
  const registry = getFormBundleRegistry_();
  if (formId && registry.dirty.indexOf(formId) === -1) registry.dirty.push(formId);
}

/** The form's title for one month: "Art Programs — January 2027". */
function formBundleFormTitle_(bundleName, monthLabel) {
  return `${bundleName} — ${monthLabel}`;
}

// --- which rows and groups are in a bundle -------------------------------------

/**
 * The bundle a calendar group belongs to, or null. Never for an appointment,
 * no-registration, all-locations or lunch group, or one spanning two calendars.
 */
function formBundleForGroup_(group, rules) {
  if (!group || group.noRegistration || group.isAssistance || group.isShared || group.isLunchOnly) return null;
  if (!group.calendarId) return null;
  const list = rules || readFormBundleRules_();
  if (list.length === 0) return null;
  const location = (group.locations && group.locations[0]) ||
    ((group.sessions && group.sessions[0] && group.sessions[0].locationName) || '');
  return formBundleFor(group.cleanTitle, location, list);
}

/**
 * Pure. Every UPCOMING session row in a bundle, as
 * { key, bundle, calendarId, monthLabel, formId, eventId, date, title, row }.
 * Rows with no form (no registration, an outside link) are left out: there is
 * no form for them to move off.
 */
function bundledSessionRows_(rows, map, rules, todayKey) {
  const out = [];
  (rows || []).forEach(row => {
    const date = coerceDate(row[map['Event_Date']]);
    if (!date || formatDateKey(date) < todayKey) return;
    const formId = String(row[map['Form_ID']] || '').trim();
    const eventId = String(row[map['Event_ID']] || '').trim();
    const calendarId = String(row[map['Calendar_Source']] || '').trim();
    const title = String(row[map['Clean_Title']] || '').trim();
    if (!formId || !eventId || !calendarId || !title) return;
    if (isLunchOnlyEventId(eventId)) return;
    if (map['Personalized_Assistance'] !== undefined && isAssistanceColumnValue(row[map['Personalized_Assistance']])) return;
    if (map['No_Registration'] !== undefined && isNoRegistrationColumnValue(row[map['No_Registration']])) return;
    if (getSharedFormIdSet().has(formId)) return;
    const bundle = formBundleFor(title, row[map['Location']], rules);
    if (!bundle) return;
    const monthLabel = getMonthLabel(date);
    out.push({ key: formBundleKey_(calendarId, bundle.name, monthLabel), bundle, calendarId, monthLabel,
      formId, eventId, date, title, row });
  });
  return out;
}

/**
 * Pure. The form to ADOPT as one building-month's bundle form: the form
 * holding the most of `bucket`'s rows (earliest date breaks a tie), and only if
 * every UPCOMING row naming it is in `bucketKeys` — a form also carrying some
 * other program, building or month is never taken over. '' when none fits.
 */
function chooseAdoptableBundleForm_(bucket, upcomingRowsByForm, bucketKeys) {
  const counts = {};
  const firstDate = {};
  bucket.forEach(entry => {
    counts[entry.formId] = (counts[entry.formId] || 0) + 1;
    if (!firstDate[entry.formId] || entry.date < firstDate[entry.formId]) firstDate[entry.formId] = entry.date;
  });
  const candidates = Object.keys(counts).filter(formId =>
    (upcomingRowsByForm[formId] || []).every(eventId => bucketKeys.has(eventId)));
  candidates.sort((a, b) => (counts[b] - counts[a]) || (firstDate[a] - firstDate[b]));
  return candidates[0] || '';
}

// --- finding or making a month's form ----------------------------------------------

/** True when the form opens and is not in the trash. */
function formBundleFormIsUsable_(formId) {
  if (!formId) return false;
  try {
    openFormCached(formId);
    try { if (DriveApp.getFileById(formId).isTrashed()) return false; } catch (err) { /* sharing: the form opened */ }
    return true;
  } catch (err) {
    return false;
  }
}

/** Renames an adopted form (and its Drive file) to the bundle's name. Never throws. */
function retitleFormBundleForm_(formId, title) {
  try {
    const form = openFormCached(formId);
    if (form.getTitle() !== title) form.setTitle(title);
    try { DriveApp.getFileById(formId).setName(title); } catch (err) { /* the form's own title is what people read */ }
  } catch (err) {
    log(`ℹ️ Could not retitle bundle form ${formId} to "${title}" (${err}).`);
  }
}

/**
 * The bundle form for one building-month — recorded, adopted from the rows, or
 * made — or '' when none could be made. `makeSpec` builds the spec for a new
 * form (createFormFromSpec, 47) from whatever the caller holds.
 */
function resolveFormBundleForm_(key, bundle, monthLabel, adoptFrom, makeSpec) {
  const registry = getFormBundleRegistry_();
  const recorded = registry.forms[key];
  if (recorded && formBundleFormIsUsable_(recorded)) return { formId: recorded, created: false };

  const title = formBundleFormTitle_(bundle.name, monthLabel);
  const adopted = adoptFrom ? adoptFrom() : '';
  if (adopted && formBundleFormIsUsable_(adopted)) {
    registry.forms[key] = adopted;
    markFormBundleDirty_(adopted);
    saveFormBundleRegistry_();
    retitleFormBundleForm_(adopted, title);
    log(`Bundle "${bundle.name}", ${monthLabel}: adopted ${describeFormLink(adopted)} — it already held ` +
      `this month's dates, so the link in circulation keeps working.`);
    return { formId: adopted, created: false };
  }

  const spec = makeSpec();
  if (!spec || !spec.sessions || spec.sessions.length === 0) return { formId: '', created: false };
  const created = createFormFromSpec(spec, title, 'bundle form');
  if (!created) return { formId: '', created: false };
  registry.forms[key] = created.formId;
  markFormBundleDirty_(created.formId);
  saveFormBundleRegistry_();
  log(`Bundle "${bundle.name}", ${monthLabel}: made ${describeFormLink(created.formId)}.`);
  noteForAdmin('Form bundles', `Made one sign-up form for "${bundle.name}" in ${monthLabel}: ` +
    `${describeFormLink(created.formId)}.`);
  return { formId: created.formId, created: true };
}

/** { formId, publishedUrl, editUrl } for writeEventRegistryRows() — throws if the form won't open. */
function formBundleFormInfo_(formId) {
  const form = openFormCached(formId);
  return { formId, publishedUrl: buildRegistrationUrl(form), editUrl: form.getEditUrl() };
}

/** The upcoming rows on the sheet now, by form: { formId: [eventId] }. */
function upcomingEventIdsByForm_(rows, map, todayKey) {
  const byForm = {};
  (rows || []).forEach(row => {
    const date = coerceDate(row[map['Event_Date']]);
    if (!date || formatDateKey(date) < todayKey) return;
    const formId = String(row[map['Form_ID']] || '').trim();
    const eventId = String(row[map['Event_ID']] || '').trim();
    if (!formId || !eventId) return;
    (byForm[formId] = byForm[formId] || []).push(eventId);
  });
  return byForm;
}

// --- half 1: a new date ---------------------------------------------------------

/**
 * processCalendarGroup()'s path for a group in a bundle (see 24). Writes the
 * group's NEW dates onto their month's bundle form and puts its link on their
 * events. The form's dates are re-read from the rows by applyFormBundles() at
 * the end of the sync — the form is marked dirty here so that happens even if
 * this slice runs out of time first.
 */
function processBundledCalendarGroup_(registrySheet, item, existingState, bundle) {
  const group = item.group;
  const byMonth = {};
  const months = [];
  item.newSessions.forEach(s => {
    const month = getMonthLabel(s.event.getStartTime());
    if (!byMonth[month]) { byMonth[month] = []; months.push(month); }
    byMonth[month].push(s);
  });

  const headers = HEADERS.All_Program_Sessions;
  const map = getIndexMap(headers);
  const todayKey = formatDateKey(new Date());
  let formCreated = false;
  let eventsAdded = 0;

  months.forEach(month => {
    const sessions = byMonth[month];
    const sub = Object.assign({}, group, { sessions, events: sessions.map(s => s.event) });
    const key = formBundleKey_(group.calendarId, bundle.name, month);
    const resolved = resolveFormBundleForm_(key, bundle, month,
      () => {
        const rows = getSectionedRows(registrySheet, headers, 'Event_ID');
        const rules = readFormBundleRules_();
        const bucket = bundledSessionRows_(rows, map, rules, todayKey).filter(e => e.key === key);
        if (bucket.length === 0) return '';
        return chooseAdoptableBundleForm_(bucket, upcomingEventIdsByForm_(rows, map, todayKey),
          new Set(bucket.map(e => e.eventId)));
      },
      () => ({
        sessions: sessions.map(s => ({ date: s.event.getStartTime(), location: s.locationName, title: group.cleanTitle })),
        locations: distinctLocations(sessions.map(s => s.locationName)),
        showLocation: false,
        showTitle: true,
        isFixed: true,
        isClub: !!bundle.clubName || !!group.isClub,
        programTitle: bundle.clubName || ''
      }));

    if (!resolved.formId) {
      log(`⚠️ ${describeGroup(sub)} is in the "${bundle.name}" bundle, but no form could be found or made for ` +
        `${month} — its dates were left for the next sync.`);
      noteForAdmin('Form bundles', `${group.cleanTitle} (${month}) is in the "${bundle.name}" bundle, but no ` +
        `form could be made for it this run. Its dates go on the sheet at the next sync.`);
      return;
    }

    let formInfo;
    try {
      formInfo = formBundleFormInfo_(resolved.formId);
    } catch (err) {
      handleUnreachableGroupForm(registrySheet, sub, sessions, existingState, resolved.formId, err);
      eventsAdded += sessions.length;
      return;
    }
    writeEventRegistryRows(registrySheet, sub, formInfo);
    backInjectCalendarDescriptions(sub, formInfo);
    markFormBundleDirty_(formInfo.formId);
    saveFormBundleRegistry_();
    sessions.forEach(s => existingState.eventIds.add(
      computeEventId(s.calendarId, group.cleanTitle, formatDateKey(s.event.getStartTime()))));
    if (resolved.created) formCreated = true;
    eventsAdded += sessions.length;
    log(`Bundle "${bundle.name}": ${sessions.length} new date(s) of ${describeGroup(sub)} went onto ` +
      `${describeFormLink(formInfo.formId)}.`);
  });

  return { formCreated, eventsAdded };
}

// --- half 2: dates already on the sheet --------------------------------------------

/** How many responses a form has taken since the registration sync last read it. */
function formBundleUnreadResponses_(formId) {
  try {
    const since = getLastSyncTime();
    const form = openFormCached(formId);
    return since ? form.getResponses(since).length : form.getResponses().length;
  } catch (err) {
    return -1; // unknown — treated as "do not move off it yet"
  }
}

/** Closes a form nothing names any more, pointing at where it went. Never throws. */
function closeFormMovedToBundle_(oldFormId, bundleFormId) {
  try {
    const form = openFormCached(oldFormId);
    let url = '';
    try { url = buildRegistrationUrl(openFormCached(bundleFormId)); } catch (err) { /* message without a link */ }
    form.setCustomClosedFormMessage(url ? `${FORM_BUNDLE_CLOSED_MESSAGE_PREFIX}${url}` :
      'This sign-up has moved. Please call the office to sign up.');
    form.setAcceptingResponses(false);
    log(`Closed ${describeFormLink(oldFormId)} — its dates are on bundle form ${describeFormLink(bundleFormId)} now.`);
    return true;
  } catch (err) {
    log(`ℹ️ Could not close ${describeFormLink(oldFormId)} after moving its dates (${err}).`);
    return false;
  }
}

/**
 * THE SYNC'S END-OF-RUN PASS (called from syncCalendarsInternal(), 21, after the
 * render). Moves upcoming bundled dates still on another form onto their
 * month's bundle form, refreshes every bundle form whose dates changed, puts
 * the new link on the calendar events, and closes forms left with nothing on
 * them. Returns { moved, refreshed, closed, waiting }. Never throws.
 */
function applyFormBundles(registrySheet) {
  const result = { moved: 0, refreshed: 0, closed: 0, waiting: 0 };
  try {
    ensureFormBundlesTab_();
  } catch (err) {
    log(`ℹ️ Could not draw the "${SHEET_NAMES.FORM_BUNDLES}" tab (${err}).`);
  }
  const rules = readFormBundleRules_();
  const registry = getFormBundleRegistry_();
  if (rules.length === 0 && registry.dirty.length === 0) return result;

  try {
    const headers = HEADERS.All_Program_Sessions;
    const map = getIndexMap(headers);
    const todayKey = formatDateKey(new Date());
    let rows = getSectionedRows(registrySheet, headers, 'Event_ID');
    const entries = bundledSessionRows_(rows, map, rules, todayKey);
    const byForm = upcomingEventIdsByForm_(rows, map, todayKey);

    const buckets = {};
    entries.forEach(e => { (buckets[e.key] = buckets[e.key] || []).push(e); });

    const movedOff = {}; // old formId -> bundle formId
    Object.keys(buckets).forEach(key => {
      const bucket = buckets[key];
      const first = bucket[0];
      const bucketIds = new Set(bucket.map(e => e.eventId));
      const resolved = resolveFormBundleForm_(key, first.bundle, first.monthLabel,
        () => chooseAdoptableBundleForm_(bucket, byForm, bucketIds),
        () => {
          const sessions = bucket.map(e => ({ date: e.date, location: String(e.row[map['Location']] || '').trim(),
            title: e.title })).sort((a, b) => a.date - b.date);
          return {
            sessions,
            locations: distinctLocations(sessions.map(s => s.location)),
            showLocation: false,
            showTitle: true,
            isFixed: true,
            isClub: !!first.bundle.clubName || bucket.some(e => isClubColumnValue(e.row[map['Club']])),
            programTitle: first.bundle.clubName || ''
          };
        });
      const target = resolved.formId;
      if (!target) return;

      const strays = bucket.filter(e => e.formId !== target);
      if (strays.length === 0) return;

      const wanted = new Set();
      const blocked = new Set();
      dedupePreservingOrder(strays.map(e => e.formId)).forEach(oldFormId => {
        const unread = formBundleUnreadResponses_(oldFormId);
        if (unread !== 0) {
          blocked.add(oldFormId);
          log(`Bundle "${first.bundle.name}", ${first.monthLabel}: ${describeFormLink(oldFormId)} ` +
            (unread < 0 ? 'could not be checked for new responses' : `has ${unread} response(s) the registration sync has not read yet`) +
            ' — its dates move onto the bundle form at the next sync.');
        }
      });
      strays.forEach(e => {
        if (blocked.has(e.formId)) { result.waiting++; return; }
        wanted.add(e.eventId);
        movedOff[e.formId] = target;
      });
      if (wanted.size === 0) return;

      const moved = writeFormIdOntoSessions(registrySheet, wanted, target);
      result.moved += moved;
      if (moved > 0) {
        markFormBundleDirty_(target);
        log(`Bundle "${first.bundle.name}", ${first.monthLabel}: moved ${moved} date(s) onto ${describeFormLink(target)}.`);
      }
    });
    saveFormBundleRegistry_();

    // Every bundle form whose dates changed — this run or a slice before it.
    if (registry.dirty.length > 0 || result.moved > 0) {
      SpreadsheetApp.flush();
      invalidateSectionedRowsCache(registrySheet);
      rows = getSectionedRows(registrySheet, headers, 'Event_ID');
      registry.dirty.slice().forEach(formId => {
        const outcome = refreshOneFormDateLabels(formId, rows, map, 'bundle dates changed');
        reapplySignUpOptionsForForm(formId, rows, map);
        if (!outcome.failed) {
          result.refreshed++;
          registry.dirty = registry.dirty.filter(id => id !== formId);
        }
      });
      saveFormBundleRegistry_();
    }

    if (result.moved > 0) {
      rewriteEventRegistrationLinksInternal(registrySheet, shouldShowLinkInDescription());
      // A form nothing names any more is no longer read: close it, pointing on.
      const stillNamed = new Set(rows.map(row => String(row[map['Form_ID']] || '').trim()).filter(Boolean));
      Object.keys(movedOff).forEach(oldFormId => {
        if (stillNamed.has(oldFormId)) return;
        if (closeFormMovedToBundle_(oldFormId, movedOff[oldFormId])) result.closed++;
      });
      noteForAdmin('Form bundles', `Moved ${result.moved} date(s) onto their month's bundle form` +
        (result.closed ? ` and closed ${result.closed} form(s) left with nothing on them` : '') + '.');
    }
    if (result.waiting > 0) {
      noteForAdmin('Form bundles', `${result.waiting} date(s) wait to join their bundle form until the ` +
        `registration sync has read the new responses on the form they are on now.`);
    }
  } catch (err) {
    log(`⚠️ Form bundles: ${err} — the rest of the calendar sync is unaffected.`);
    noteForAdmin('Form bundles', `The bundle pass stopped part-way (${err}). Nothing is lost; it runs again ` +
      'at the next calendar sync.');
  }
  return result;
}

// --- renames on a bundle form (22) ---------------------------------------------------

/**
 * Pure. The one title among `titles` that is no longer live, or '' when there
 * is not exactly one. `isLive(title)` answers for one title.
 */
function bundleFormRenameTitle_(titles, isLive) {
  const gone = Array.from(titles || []).filter(title => !isLive(title));
  return gone.length === 1 ? gone[0] : '';
}

// --- the bundle's club ---------------------------------------------------------------

/**
 * Pure. "Mon, Wed", "Mondays and Thursdays", "tues/thurs" -> Set of weekday
 * numbers (Sunday = 0). Blank, or nothing recognisable, -> null, meaning every
 * day — a typo must never turn into "no days".
 */
function parseClubMemberDays(text) {
  const raw = Array.isArray(text) ? text.join(',') : String(text === null || text === undefined ? '' : text);
  const words = raw.toLowerCase().split(/[^a-z]+/).filter(Boolean);
  const table = [
    [0, /^sun/], [1, /^mon/], [2, /^tue/], [3, /^wed/], [4, /^thu/], [5, /^fri/], [6, /^sat/]
  ];
  const set = new Set();
  words.forEach(word => {
    if (word === 'and' || word === 'every' || word === 'day' || word === 'days') return;
    table.forEach(([day, re]) => { if (re.test(word)) set.add(day); });
  });
  return set.size > 0 ? set : null;
}

/** The weekday a session falls on, Sunday = 0, in the script's time zone. */
function clubSessionWeekday_(date) {
  const d = coerceDate(date);
  return d ? d.getDay() : -1;
}

/**
 * A Club_Members row's key: the one it carries, or — for a row somebody typed
 * by hand, with no hidden key — the one its Club and Location make.
 */
function clubMemberRowKey_(row, map) {
  const stored = String(row[map['Club_Key']] || '').trim();
  if (stored) return stored;
  const club = String(row[map['Club']] || '').trim();
  if (!club) return '';
  const location = String(row[map['Location']] || '').trim();
  return computeClubKey(club, location, location === SHARED_LOCATION_TAG);
}

/** The bundle-club key a session is ALSO filed under, or '' when its bundle has no club. */
function formBundleClubKeyForSession_(title, location) {
  const rules = readFormBundleRules_();
  if (rules.length === 0) return '';
  const bundle = formBundleFor(title, location, rules);
  if (!bundle || !bundle.clubName) return '';
  return computeClubKey(bundle.clubName, location, false);
}

/**
 * The club a bundle form offers, or null: { bundleName, clubName, clubKey,
 * location }. Found from the registry (which form is which bundle's) and the
 * tab (whether that bundle has a club now).
 */
function formBundleClubForForm_(formId) {
  const id = String(formId || '').trim();
  if (!id) return null;
  let forms;
  try { forms = getFormBundleRegistry_().forms; } catch (err) { return null; }
  const key = Object.keys(forms).find(k => forms[k] === id);
  if (!key) return null;
  const parts = key.split('::');
  const calendarId = parts[0];
  const bundleNorm = parts[1];
  const rule = readFormBundleRules_().find(r => formBundleNorm_(r.name) === bundleNorm);
  if (!rule || !rule.clubName) return null;
  const location = rule.location || (typeof CALENDAR_MAP === 'object' && CALENDAR_MAP[calendarId]) || '';
  return { bundleName: rule.name, clubName: rule.clubName, clubKey: computeClubKey(rule.clubName, location, false),
    location };
}

/** buildFormSessionContext()'s last step (09): a bundle club form is a club form for that club. */
function applyFormBundleClubToContext_(context) {
  if (!context || !context.bundleClub) return context;
  context.isClub = true;
  context.isFixed = true;
  context.programTitle = context.bundleClub.clubName;
  return context;
}

/** The "which days?" question's title for one club. */
function formBundleDaysQuestionTitle_(clubName) {
  return `${clubName}: which days should we sign you up for?`;
}

/**
 * The questions a bundle club form asks on top of the Program_Questions tab
 * (53's questionsForFormContext() adds these): just the days.
 */
function formBundleQuestionSpecs_(context) {
  const club = context && context.bundleClub;
  if (!club) return [];
  const title = formBundleDaysQuestionTitle_(club.clubName);
  return [{
    program: '', location: '', keywords: [], title, kind: 'CHECKBOX',
    choices: FORM_BUNDLE_DAY_CHOICES.slice(), imageFileId: '', scale: null,
    help: `Only if you are joining the ${club.clubName}. We will sign you up for every program on the days ` +
      `you tick, every month. Tick none for every day.`,
    placement: '', required: false, key: `bundle-club|${formBundleNorm_(club.clubName)}`,
    sort: Number.MAX_SAFE_INTEGER, builtIn: true
  }];
}

/** The days a joiner ticked: { text, set } — set null for every day. */
function readFormBundleDaysAnswer_(formIndex, response, club) {
  let value = '';
  try { value = getResponseValueByTitle(formIndex, response, formBundleDaysQuestionTitle_(club.clubName)); }
  catch (err) { value = ''; }
  const text = Array.isArray(value) ? value.filter(Boolean).join(', ') : String(value || '').trim();
  return { text, set: parseClubMemberDays(text) };
}
