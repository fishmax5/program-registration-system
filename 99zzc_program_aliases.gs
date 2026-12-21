// ============================================================================
// 99zzc. ONE PROGRAM, MORE THAN ONE TITLE  (Also_Known_As — November 2026)
// ============================================================================
//
// THE FAULT. A program's roster, its leaders, its waiting list and its roster
// page are all filed under leaderProgramKey(title, location) (`46`), and the
// title in that key is whatever the calendar event says. Two live titles for
// one program are two programs to everything downstream:
//
//   Medicare Counseling at Ashbridge ran as "Medicare Counseling (by appt.)"
//   on Nov 17 and "Medicare Counseling" on Dec 1. One rolling appointment form
//   took both sign-ups, and the leader got TWO registrant sheets.
//
//   "CANCELLED DUE TO ILLNESS:T'ai Chi 1 - Open to All" — a status word typed
//   into one date's title — made that date a program of its own.
//
// `22`'s rename detection cannot help with either, by design: it acts only when
// the old title has gone from every calendar, and here both are live. Nor can
// the key be the form: a monthly program gets a new form every month and one
// lunch form covers twenty menus (see ROSTER_KEYING_PROPOSAL in the project
// notes for the numbers).
//
// SO STAFF SAY IT, ONCE, WHERE THE PROGRAM ALREADY LIVES. Program_Settings has
// one row per program at a building; its Also_Known_As cell (staff-owned,
// carried across every redraw) lists the other titles that mean this program,
// comma-separated. canonicalProgramTitle() turns any of them into the row's
// Event, at the same building only — the privacy boundary stays one program at
// one location — and leaderProgramKey() files by that. Every one of its call
// sites (rosters, Program_Leaders, notifications, waiting list, roster pages,
// the month dashboard, the doctor) follows at once.
//
// A STATUS WORD is not part of the program's name either: "CANCELLED…: X",
// "CANCELED - illness: X", "Canceled X", "X [Canceled]" and "X - CANCELLED"
// all file as X with nobody typing an alias — either spelling, any case. Only
// when something is left after it. (Dec 2026: "Canceled Guided Meditation (Z)
// zoom", typed with no colon, became a program of its own with a Sign up
// button on the public schedule. The printed schedules (`99zzs`) already read
// it as cancelled; now everything else does too.)
//
// WHAT THIS DOES NOT TOUCH. Event_ID is still md5(calendar | title | date)
// (`07`): changing what a session's title means to the Event_ID would re-key
// its registrants and sweep them to triage, which is the opposite of the
// point. This is the PROGRAM layer only.
//
// WHERE ELSE IT REACHES (second change, November 2026). A session's title finds
// its Program_Settings row through programSettingsKey() — notifications, the
// month dashboard, room checks and Room_Management — and refreshProgramSettings
// (`40`) folds an alias's sessions into the program's row. Program_Questions
// aimed at the program reach a form that only carries the alias. The sync also
// SUGGESTS aliases in the office digest (never applies one): two titles on one
// form at one building, one the other plus a qualifier.
//
// NOT CLUBS. Club_Key is STORED on every standing-roster row and "never
// changes" (`41`), so a club key that followed an alias would orphan the
// members filed under the old title. Clubs stay keyed by their own title until
// a change rewrites the stored keys the way `22` does for a rename.
//
// AMBIGUITY IS REFUSED, NOT GUESSED. A title listed under two different
// programs at one building is ignored (and said once per execution), because
// filing somebody's sign-up under the wrong leader's roster is the one mistake
// here that would show a person's name to somebody it should not.
//
// LOAD ORDER. Behavior plus self-contained constants; HEADERS, SHEET_NAMES and
// the readers it uses are reached at call time. The memo is a `var` without an
// initializer so a call before this file has evaluated finds it undefined.
// ============================================================================

/** "CANCELLED DUE TO ILLNESS: X", "Canceled - weather: X", "CANCELLED:X" → X. */
const PROGRAM_STATUS_PREFIX_REGEX = /^\s*cancel{1,2}ed\b[^:]{0,60}:\s*/i;
/** "Canceled X", "CANCELLED - X" → X (tried only when the colon form did not match). */
const PROGRAM_STATUS_WORD_PREFIX_REGEX = /^\s*cancel{1,2}ed\b[\s:;,!.\-–—]*/i;
/** "X [Canceled]", "X [CANCELLED - snow]" → X, wherever the tag sits. */
const PROGRAM_STATUS_TAG_REGEX = /\s*\[\s*cancel{1,2}ed\b[^\]]{0,60}\]\s*/gi;
/** "X - CANCELLED", "X (Canceled)" → X. */
const PROGRAM_STATUS_SUFFIX_REGEX = /[\s:;,\-–—(]+cancel{1,2}ed[\s!.)]*$/i;

/** What separates two titles in one Also_Known_As cell. */
const PROGRAM_ALIAS_SEPARATOR_REGEX = /\s*[,;\n]\s*/;

// Per execution. See LOAD ORDER.
var __programAliasIndex;

/** Forgets the memo — after Program_Settings is rewritten, and between tests. */
function invalidateProgramAliasIndex() {
  __programAliasIndex = undefined;
}

function programAliasLookupKey_(title, location) {
  return `${normalizeNameKey(title)}|${normalizeNameKey(location)}`;
}

/**
 * Pure. Program_Settings rows (projected onto HEADERS.Program_Settings) →
 * { aliases: { 'alias|location': canonicalTitle }, ambiguous: ['alias|location'] }.
 */
function buildProgramAliasIndex(rows, headers) {
  const map = getIndexMap(headers || HEADERS.Program_Settings);
  const aliases = {};
  const ambiguous = {};
  if (map['Also_Known_As'] === undefined) return { aliases, ambiguous: [] };
  (rows || []).forEach(row => {
    const canonical = String(row[map['Event']] || '').trim();
    const location = String(row[map['Location']] || '').trim();
    const cell = String(row[map['Also_Known_As']] || '').trim();
    if (!canonical || !location || !cell) return;
    const canonicalKey = programAliasLookupKey_(canonical, location);
    cell.split(PROGRAM_ALIAS_SEPARATOR_REGEX).forEach(raw => {
      const alias = String(raw || '').trim();
      if (!alias) return;
      const key = programAliasLookupKey_(alias, location);
      if (key === canonicalKey) return;              // a row listing its own name
      if (ambiguous[key]) return;
      if (aliases[key] !== undefined && normalizeNameKey(aliases[key]) !== normalizeNameKey(canonical)) {
        ambiguous[key] = true;
        delete aliases[key];
        return;
      }
      aliases[key] = canonical;
    });
  });
  return { aliases, ambiguous: Object.keys(ambiguous) };
}

/**
 * Pure. An Also_Known_As cell with a renamed program's OLD title added, so a
 * date still carrying the old name, or a rename back, files under the same
 * program instead of splitting it again (ROSTER_KEYING_PROPOSAL, phase 2).
 * Unchanged when the old title is blank, is the new title, or is listed.
 */
function aliasCellWithRenamedTitle(cell, oldTitle, newTitle) {
  const text = String(cell || '').trim();
  const old = stripProgramStatusPrefix(String(oldTitle || '').trim());
  if (!old || normalizeNameKey(old) === normalizeNameKey(newTitle)) return text;
  const listed = text ? text.split(PROGRAM_ALIAS_SEPARATOR_REGEX).map(normalizeNameKey) : [];
  if (listed.indexOf(normalizeNameKey(old)) !== -1) return text;
  return text ? `${text}, ${old}` : old;
}

/** The index for this execution, read off Program_Settings once. Never throws. */
function programAliasIndex_() {
  if (__programAliasIndex) return __programAliasIndex;
  let index = { aliases: {}, ambiguous: [] };
  try {
    // THE SAME READ the notification policy makes (`70`), memoized there and
    // forgotten with this one, so the aliases cost the sync no round trip.
    const byKey = readNotificationPolicyRows();
    const rows = Object.keys(byKey).map(k => byKey[k]);
    if (rows.length) {
      index = buildProgramAliasIndex(rows, HEADERS.Program_Settings);
      if (index.ambiguous.length) {
        log(`⚠️ ${SHEET_NAMES.PROGRAM_SETTINGS}: ${index.ambiguous.length} title(s) are listed in ` +
          `Also_Known_As under two different programs at one building, so they are ignored: ` +
          index.ambiguous.map(k => `"${k.split('|')[0]}"`).join(', ') + '.');
      }
    }
  } catch (err) {
    try { console.log(`Program aliases: could not read ${SHEET_NAMES.PROGRAM_SETTINGS} (${err}); none applied.`); } catch (e) { /* none */ }
  }
  __programAliasIndex = index;
  return index;
}

/**
 * "CANCELLED DUE TO ILLNESS:T'ai Chi 1", "Canceled T'ai Chi 1",
 * "T'ai Chi 1 [Canceled]" and "T'ai Chi 1 - CANCELLED" → "T'ai Chi 1".
 * Anything else unchanged, and so is a title that is nothing BUT the word.
 */
function stripProgramStatusPrefix(title) {
  const text = String(title === null || title === undefined ? '' : title).trim();
  let stripped = text.replace(PROGRAM_STATUS_TAG_REGEX, ' ').replace(/\s+/g, ' ').trim();
  stripped = PROGRAM_STATUS_PREFIX_REGEX.test(stripped)
    ? stripped.replace(PROGRAM_STATUS_PREFIX_REGEX, '')
    : stripped.replace(PROGRAM_STATUS_WORD_PREFIX_REGEX, '');
  stripped = stripped.replace(PROGRAM_STATUS_SUFFIX_REGEX, '').trim();
  return stripped || text;
}

/** True when a title carries a cancellation word in any of the shapes above. */
function isCancelledProgramTitle(title) {
  const text = String(title === null || title === undefined ? '' : title).trim();
  return !!text && stripProgramStatusPrefix(text) !== text;
}

/**
 * The title a program is FILED under at this building: the status word and
 * any "topic: …" ending taken off, then Also_Known_As applied. Pure apart from the memoized index, which
 * `index` overrides (tests, and callers holding one already).
 */
function canonicalProgramTitle(title, location, index) {
  // The status word, then a "topic: …" ending (stripProgramTopicSuffix, `02`):
  // neither is part of which program this is.
  const text = stripProgramTopicSuffix(stripProgramStatusPrefix(title));
  if (!text) return text;
  const idx = index || programAliasIndex_();
  const target = idx.aliases[programAliasLookupKey_(text, location)];
  return target !== undefined ? target : text;
}

/** True when this title is filed under another program's name — an alias or a status prefix. */
function programTitleIsFiledElsewhere(title, location, index) {
  const text = String(title === null || title === undefined ? '' : title).trim();
  if (!text) return false;
  return normalizeNameKey(canonicalProgramTitle(text, location, index)) !== normalizeNameKey(text);
}

/**
 * The key a SESSION's title finds its Program_Settings row by: the title it is
 * filed under, then the same fold as notificationProgramKey(). Use this for a
 * calendar or session title; a Program_Settings row's own Event is already the
 * program's name and keys with notificationProgramKey() directly.
 */
function programSettingsKey(title, location, index) {
  return notificationProgramKey(canonicalProgramTitle(title, location, index), location);
}

/**
 * Every title the given titles are filed under at any of the given buildings,
 * plus the titles themselves — for a matcher that knows a form's titles and
 * buildings but not which title runs where (Program_Questions, `53`).
 */
function programTitlesWithCanonical(titles, locations, index) {
  const out = [];
  const seen = {};
  const add = t => {
    const text = String(t || '').trim();
    const k = normalizeNameKey(text);
    if (!text || seen[k]) return;
    seen[k] = true;
    out.push(text);
  };
  const locs = (locations || []).length ? locations : [''];
  (titles || []).forEach(title => {
    add(title);
    locs.forEach(location => add(canonicalProgramTitle(title, location, index)));
  });
  return out;
}

// --- suggestions ------------------------------------------------------------

/** The office digest heading the suggestions are filed under. */
const PROGRAM_ALIAS_SUGGESTION_CATEGORY = 'Titles that may be one program';

/**
 * Pure. Session rows (HEADERS.All_Program_Sessions) → [{ location, program,
 * alias, formId }]: two titles that are still DIFFERENT after the status word
 * and the existing aliases, on ONE upcoming form at ONE building, where one
 * title is the other plus something ("Medicare Counseling (by appt.)",
 * "Computer Tech Support with <leader>"). The shorter is offered as the
 * program, the longer as its alias.
 *
 * WHY SO NARROW. A shared form alone is not enough: Advanced Mah Jongg and Mah
 * Jongg Free Play share one on purpose, and a suggestion repeated every day
 * that staff have already said no to is a line they learn to skip. Lunch forms
 * cover a whole menu and are left out entirely.
 */
function findProgramAliasCandidates(sessionRows, index, todayKey) {
  const map = getIndexMap(HEADERS.All_Program_Sessions);
  const groups = {};
  (sessionRows || []).forEach(row => {
    const formId = String(row[map['Form_ID']] || '').trim();
    const location = String(row[map['Location']] || '').trim();
    const raw = String(row[map['Clean_Title']] || '').trim();
    if (!formId || !location || !raw) return;
    if (isLunchOnlyEventId(row[map['Event_ID']]) || isLunchOnlyProgramTitle(raw)) return;
    const d = coerceDate(row[map['Event_Date']]);
    if (!d || (todayKey && formatDateKey(d) < todayKey)) return;
    const title = canonicalProgramTitle(raw, location, index);
    const gk = `${formId}|${normalizeNameKey(location)}`;
    const g = groups[gk] = groups[gk] || { formId, location, titles: {} };
    g.titles[normalizeNameKey(title)] = title;
  });
  const out = [];
  const said = {};
  Object.keys(groups).forEach(gk => {
    const g = groups[gk];
    const titles = Object.keys(g.titles).map(k => g.titles[k])
      .sort((a, b) => a.length - b.length || a.localeCompare(b));
    titles.forEach((program, i) => {
      const pk = programTitleMatchKey(program);
      if (!pk) return;
      titles.slice(i + 1).forEach(alias => {
        const ak = programTitleMatchKey(alias);
        if (!ak || ak === pk || ak.indexOf(pk) !== 0) return;
        const key = `${normalizeNameKey(alias)}|${normalizeNameKey(g.location)}`;
        if (said[key]) return;
        said[key] = true;
        out.push({ location: g.location, program, alias, formId: g.formId });
      });
    });
  });
  return out.sort((a, b) => a.location.localeCompare(b.location) || a.program.localeCompare(b.program));
}

/** Files each candidate as one office digest line. Never throws; returns the count. */
function reportProgramAliasCandidates(sessionRows, index, todayKey) {
  try {
    const found = findProgramAliasCandidates(sessionRows, index, todayKey);
    found.forEach(c => noteForAdmin(PROGRAM_ALIAS_SUGGESTION_CATEGORY,
      `"${c.alias}" at ${c.location} uses the same form as "${c.program}". If they are one program, ` +
      `add "${c.alias}" to Also_Known_As on the "${c.program}" row of ${SHEET_NAMES.PROGRAM_SETTINGS} ` +
      `so they share one roster.`));
    return found.length;
  } catch (err) {
    try { console.log(`Program alias suggestions skipped (${err}).`); } catch (e) { /* none */ }
    return 0;
  }
}
