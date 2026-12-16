// ============================================================================
// 99zzt. TWO RECORDS, ONE PERSON  (the by-hand member merge, and its undo)
// ============================================================================
//
// THE PROBLEM (Caroline, 2026-12-16). The roll has people on it twice, and the
// automatic fold (section 79) cannot catch them, because it only folds
// spellings that are the SAME once case and spacing are ignored. What the
// office actually sees is:
//
//   • a misspelling ("Marge Mariani" / "Margaret Marian")
//   • a first or last name only ("Dolores" / "Dolores Finch")
//   • somebody first entered as another member's guest, then on their own
//
// Those count as two people in the statistics, and the door app finds only
// one of them. And they cannot be merged on a shared phone or email either:
// couples and siblings here share both. So the decision is a person's, every
// time — "these two are the same" — and this file is what carries it out.
//
// WHAT A MERGE DOES. Staff pick the two records and which name stays. Then:
//
//   1. Every All_Registrants row under the other name (Name, and the host
//      column Primary_Registrant for that person's guests) is renamed to the
//      kept one, with a `corrected` ledger entry per row (source
//      `member-merge`, 99k) written BEFORE the row changes. That one rename
//      is what fixes the stats (83 and 99zzo count people by name) and the
//      rosters, attendance and lunch included, because they are all the row.
//   2. Club_Members and Regular_Needs get the same rename (77's scan).
//   3. The old spelling is remembered as a correction (77), so a form response
//      typed the old way arrives under the kept name from now on, and the door
//      app still finds the person by typing it (memberNameAliasesByKey_()).
//   4. The two roll rows are folded with 79's additive merge — counts add,
//      notes join, blanks fill, nothing is lost — and the old name goes on the
//      kept row's Merged_From.
//   5. One row on Member_Merges says who did it, when, and what moved, with
//      what an UNDO needs.
//
// NOTHING IS MERGED AUTOMATICALLY. The review list is a list of guesses, each
// with the reason it was guessed, and each needs a press. "Not the same" is
// remembered on the same receipt tab so a couple is asked about once.
//
// WHY A SINGLE CALL AND NOT A SLICED JOB (CLAUDE.md's bulk-write rule): this is
// one person, not a list somebody handed over — the same size of write as
// 85's duplicate collapse, which is also one call from its dialog.
//
// UNDO puts the registrations, club and needs rows and the correction back
// under the old name and the old roll row back on the tab. Two things it
// cannot unpick, and says so: notes that were JOINED onto the kept row stay
// joined if anybody has edited them since, and a form response that arrived
// under the old spelling WHILE merged was filed under the kept name.
//
// Numbered after 99zzs for the usual reason — never renumber. Safe there:
// constants that stand alone and behavior, with every cross-file name read at
// call time.

/** The most guesses the review list shows at once. The rest wait for the next look. */
const MEMBER_MERGE_MAX_SUGGESTIONS = 60;

/** A one-word name ("Dolores") is only offered against this many people at most — more is a guess at random. */
const MEMBER_MERGE_ONE_NAME_MAX_MATCHES = 3;

/** How many past merges the dialog lists (with their Undo). */
const MEMBER_MERGE_RECENT_LIMIT = 15;

/** What a receipt row records. */
const MEMBER_MERGE_ACTIONS = Object.freeze({ MERGED: 'Merged', NOT_SAME: 'Not the same' });

/**
 * The roll columns an undo puts back on the KEPT row, when nobody has changed
 * them since the merge. Everything else is either recomputed by the next sync
 * (counts, dates, locations, households) or handled on its own (Name,
 * Merged_From).
 */
const MEMBER_MERGE_UNDO_ROLL_COLUMNS = [
  'Display_Name', 'First_Name', 'Last_Name', 'Nickname', 'Phone', 'Email',
  'Usual_Guests', 'Dietary_Notes', 'Contact', 'Household_Override', 'Staff_Notes',
  'Status', 'Retired_Date'
];

/** Undo_Data is one cell; Sheets refuses more than 50,000 characters in one. */
const MEMBER_MERGE_UNDO_DATA_MAX_CHARS = 45000;

/** The one message for "a sync has the workbook". */
const MEMBER_MERGE_BUSY_MESSAGE =
  '⚠️ The workbook is busy with an update right now, so nothing was changed. Try again in a minute.';


// --- the review list: likely duplicates -------------------------------------

/** Levenshtein distance, capped: anything past `max` is reported as max + 1. */
function memberMergeEditDistance_(a, b, max) {
  const s = String(a || '');
  const t = String(b || '');
  const cap = max === undefined ? 99 : max;
  if (Math.abs(s.length - t.length) > cap) return cap + 1;
  let prev = [];
  for (let j = 0; j <= t.length; j++) prev[j] = j;
  for (let i = 1; i <= s.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= t.length; j++) {
      const cost = s[i - 1] === t[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (cur[j] < best) best = cur[j];
    }
    if (best > cap) return cap + 1;
    prev = cur;
  }
  return prev[t.length];
}

/** One roll row, read for comparing. */
function memberMergePerson_(row, map) {
  const name = String(row[map['Name']] || '').trim();
  const worn = duplicateRegistrationNameKey(name);
  const tokens = worn ? worn.split(' ') : [];
  const nickname = normalizeNameKey(row[map['Nickname']] || parseMemberName(name).nickname || '');
  const last = coerceDate(row[map['Last_Seen']]);
  return {
    name: name,
    key: normalizeNameKey(name),
    worn: worn,
    first: tokens[0] || '',
    last: tokens.length > 1 ? tokens[tokens.length - 1] : '',
    oneName: tokens.length === 1,
    nickname: nickname,
    phone: householdPhoneKey(row[map['Phone']]),
    email: householdEmailKey(row[map['Email']]),
    times: Number(row[map['Times_Seen']]) || 0,
    lastSeen: last ? formatDateKey(last) : '',
    locations: String(row[map['Locations']] || '').trim(),
    retired: memberRollIsRetired(row, map)
  };
}

/** The order-free key of a pair, which is what "Not the same" is remembered by. */
function memberMergePairKey_(nameA, nameB) {
  return [normalizeNameKey(nameA), normalizeNameKey(nameB)].sort().join('|');
}

/** What the dialog shows of one person. Names and the details staff decide on; nothing else. */
function memberMergeCard_(p) {
  return {
    name: p.name, times: p.times, lastSeen: p.lastSeen, locations: p.locations,
    retired: p.retired
  };
}

/**
 * THE GUESSES. Pairs of roll rows that may be one person, strongest first,
 * each with the reasons in words. Never a merge — a list for somebody to read.
 *
 * Pairs the roll would already fold (same name key) are skipped, and so is
 * every pair somebody has said is "Not the same" (`dismissed`, a set of
 * memberMergePairKey_() values).
 *
 * BLOCKED, NOT ALL-PAIRS: people are compared only within a shared first name,
 * a shared last name or a shared worn key, so a roll of two thousand is a few
 * thousand comparisons rather than two million edit distances.
 */
function findLikelyMemberDuplicates(rows, map, dismissed) {
  const skip = dismissed || {};
  const people = [];
  const seenKeys = {};
  (rows || []).forEach(row => {
    if (isMemberRollDividerValue(row[map['Name']])) return;
    const p = memberMergePerson_(row, map);
    if (!p.key || !p.worn || seenKeys[p.key]) return;
    seenKeys[p.key] = true;
    people.push(p);
  });

  const pairs = {};
  const note = (a, b, reason, score) => {
    if (a === b || a.key === b.key) return;
    const key = memberMergePairKey_(a.name, b.name);
    if (skip[key]) return;
    if (!pairs[key]) pairs[key] = { key: key, a: a, b: b, reasons: [], score: 0 };
    const pair = pairs[key];
    if (pair.reasons.indexOf(reason) === -1) pair.reasons.push(reason);
    pair.score = Math.max(pair.score, score);
  };

  const byWorn = {};
  const byFirst = {};
  const byLast = {};
  const add = (index, key, p) => { if (key) (index[key] = index[key] || []).push(p); };
  people.forEach(p => {
    add(byWorn, p.worn, p);
    if (!p.oneName) {
      add(byFirst, p.first, p);
      add(byLast, p.last, p);
    }
  });
  const eachPair = (list, fn) => {
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) fn(list[i], list[j]);
    }
  };

  // 1. The same name once the wear is taken off: capitals, accents, a middle
  //    name or initial, "Smith, Bob", a suffix, a nickname in brackets.
  Object.keys(byWorn).forEach(k => eachPair(byWorn[k], (a, b) => {
    if (!a.oneName) note(a, b, 'Same name, written differently', 100);
  }));

  // 2. Same last name, first names a slip of the keyboard apart, a short form
  //    of each other (Rob / Robert), or one is the other's nickname.
  Object.keys(byLast).forEach(k => {
    if (k.length < 3) return;
    eachPair(byLast[k], (a, b) => {
      if (a.first === b.first) return;
      if ((a.nickname && a.nickname === b.first) || (b.nickname && b.nickname === a.first)) {
        note(a, b, 'Same last name, and one first name is the other\'s nickname', 85);
        return;
      }
      const shorter = a.first.length <= b.first.length ? a.first : b.first;
      const longer = shorter === a.first ? b.first : a.first;
      const allowed = shorter.length >= 4 ? 2 : 1;
      if (memberMergeEditDistance_(a.first, b.first, allowed) <= allowed) {
        note(a, b, 'Same last name, first names spelled almost the same', 80);
      } else if (shorter.length >= 3 && longer.indexOf(shorter) === 0) {
        note(a, b, 'Same last name, one first name is a short form of the other', 70);
      }
    });
  });

  // 3. Same first name, last names a slip apart (Mariani / Marian).
  Object.keys(byFirst).forEach(k => eachPair(byFirst[k], (a, b) => {
    if (a.last === b.last) return;
    const allowed = Math.min(a.last.length, b.last.length) >= 5 ? 2 : 1;
    if (memberMergeEditDistance_(a.last, b.last, allowed) <= allowed) {
      note(a, b, 'Same first name, last names spelled almost the same', 80);
    }
  }));

  // 4. One name only ("Dolores"), against the few people it could be.
  people.filter(p => p.oneName).forEach(p => {
    const word = p.worn;
    const matches = (byFirst[word] || []).concat(byLast[word] || [])
      .filter((q, i, all) => all.indexOf(q) === i);
    if (!matches.length || matches.length > MEMBER_MERGE_ONE_NAME_MAX_MATCHES) return;
    matches.forEach(q => note(p, q, 'Only one name given, and it matches', 60));
  });

  // 5. A shared phone or email STRENGTHENS a name guess, and is listed on its
  //    own only as the weakest kind: couples and siblings share both here.
  const contacts = {};
  people.forEach(p => {
    if (p.phone) (contacts[`p:${p.phone}`] = contacts[`p:${p.phone}`] || []).push(p);
    if (p.email) (contacts[`e:${p.email}`] = contacts[`e:${p.email}`] || []).push(p);
  });
  Object.keys(contacts).forEach(k => {
    const list = contacts[k];
    if (list.length < 2 || list.length >= HOUSEHOLD_INSTITUTIONAL_CONTACT_MIN) return;
    const what = k.indexOf('p:') === 0 ? 'phone number' : 'email';
    eachPair(list, (a, b) => {
      const key = memberMergePairKey_(a.name, b.name);
      if (pairs[key]) {
        note(a, b, `Same ${what}`, 0);
        pairs[key].score += 10;
      } else {
        note(a, b, `Same ${what} (often a couple or family, so check)`, 20);
      }
    });
  });

  return Object.keys(pairs).map(k => pairs[k])
    .sort((x, y) => (y.score - x.score) || x.a.name.localeCompare(y.a.name))
    .slice(0, MEMBER_MERGE_MAX_SUGGESTIONS)
    .map(pair => {
      // The one seen more often is offered first as the name to keep.
      const first = pair.a.times >= pair.b.times ? pair.a : pair.b;
      const second = first === pair.a ? pair.b : pair.a;
      return { key: pair.key, a: memberMergeCard_(first), b: memberMergeCard_(second),
        reasons: pair.reasons, score: pair.score };
    });
}


// --- what a merge would touch ------------------------------------------------

/**
 * The registrant rows a merge renames: [{ row, fields }], where `fields` is
 * the columns of that row carrying the absorbed name.
 */
function memberMergeRegistrantTargets_(rows, map, absorbKey) {
  const out = [];
  (rows || []).forEach(row => {
    const fields = [];
    if (normalizeNameKey(row[map['Name']]) === absorbKey) fields.push('Name');
    if (map['Primary_Registrant'] !== undefined &&
        normalizeNameKey(row[map['Primary_Registrant']]) === absorbKey) fields.push('Primary_Registrant');
    if (fields.length) out.push({ row: row, fields: fields });
  });
  return out;
}

/**
 * Sessions where BOTH names hold a live row. After the merge those are one
 * person booked twice on one session — 85's duplicate review folds them, and
 * the message says so rather than doing it here (which row's meal and marks
 * win is a question with its own dialog).
 */
function memberMergeSharedSessions_(rows, map, keepKey, absorbKey) {
  const keep = {};
  const absorb = {};
  (rows || []).forEach(row => {
    if (isDeadRegistrationRow(row, map)) return;
    const key = normalizeNameKey(row[map['Name']]);
    const session = duplicateRegistrationSessionKey(row, map);
    if (!session) return;
    if (key === keepKey) keep[session] = true;
    if (key === absorbKey) absorb[session] = true;
  });
  return Object.keys(absorb).filter(s => keep[s]).length;
}

/** A roll row as JSON-safe values (dates as their time). */
function memberMergeSnapRow_(row) {
  return (row || []).map(v => (v instanceof Date ? { d: v.getTime() } : v));
}

/** The reverse of memberMergeSnapRow_(). */
function memberMergeUnsnapRow_(row) {
  return (row || []).map(v => (v && typeof v === 'object' && v.d !== undefined ? new Date(v.d) : v));
}

/** Two snapped cells compared as values. */
function memberMergeSameValue_(a, b) {
  return JSON.stringify(a === undefined ? '' : a) === JSON.stringify(b === undefined ? '' : b);
}

/** A comma list with one entry taken out (Merged_From, on undo). */
function memberMergeListWithout_(list, name) {
  const gone = normalizeNameKey(name);
  return String(list || '').split(',').map(s => s.trim())
    .filter(s => s && normalizeNameKey(s) !== gone).join(', ');
}


// --- the receipt tab ----------------------------------------------------------

function memberMergeLogSheet_(ss) {
  const sheet = getOrCreateSheet(ss || SpreadsheetApp.getActiveSpreadsheet(), SHEET_NAMES.MEMBER_MERGES);
  const headers = HEADERS.Member_Merges;
  const first = sheet.getLastRow() >= 1
    ? sheet.getRange(1, 1, 1, headers.length).getValues()[0] : [];
  if (String(first[0] || '').trim() !== headers[0]) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
    try { sheet.setFrozenRows(1); } catch (err) { /* cosmetic */ }
  }
  return sheet;
}

/** Every receipt row as { rowNumber, values: { Header: value } }. Never throws. */
function readMemberMergeLog_(ss) {
  try {
    const sheet = (ss || SpreadsheetApp.getActiveSpreadsheet()).getSheetByName(SHEET_NAMES.MEMBER_MERGES);
    if (!sheet || sheet.getLastRow() < 2) return [];
    const headers = HEADERS.Member_Merges;
    const grid = sheet.getRange(2, 1, sheet.getLastRow() - 1, headers.length).getValues();
    return grid.map((row, i) => {
      const values = {};
      headers.forEach((h, c) => { values[h] = row[c]; });
      return { rowNumber: i + 2, values: values };
    }).filter(entry => String(entry.values.Merge_ID || '').trim());
  } catch (err) {
    log(`ℹ️ Could not read ${SHEET_NAMES.MEMBER_MERGES} (${err}) — the review list shows every guess.`);
    return [];
  }
}

function appendMemberMergeLog_(ss, values) {
  const sheet = memberMergeLogSheet_(ss);
  const headers = HEADERS.Member_Merges;
  sheet.getRange(sheet.getLastRow() + 1, 1, 1, headers.length)
    .setValues([headers.map(h => (values[h] === undefined ? '' : values[h]))]);
}

/** Pairs staff said are not one person, as a set of pair keys. */
function memberMergeDismissedPairs_(receipts) {
  const out = {};
  (receipts || []).forEach(entry => {
    if (entry.values.Action !== MEMBER_MERGE_ACTIONS.NOT_SAME) return;
    out[memberMergePairKey_(entry.values.Kept, entry.values.Absorbed)] = true;
  });
  return out;
}

function memberMergeNewId_() {
  try { return Utilities.getUuid().slice(0, 8); } catch (err) { return String(Date.now()); }
}


// --- the old spellings, for the door ------------------------------------------

/**
 * kept name key -> [every old spelling corrected or merged into it], from the
 * correction map (77). readWalkInMembers() (74) adds these to a person's
 * search text so the door finds them under either name. Never throws: a door
 * that cannot read this still finds everybody by their current name.
 */
function memberNameAliasesByKey_() {
  try {
    const corrections = readMemberNameCorrections();
    const out = {};
    Object.keys(corrections || {}).forEach(oldKey => {
      const to = normalizeNameKey(corrections[oldKey]);
      if (!to || to === oldKey) return;
      (out[to] = out[to] || []).push(oldKey);
    });
    return out;
  } catch (err) {
    return {};
  }
}

/** Writes the whole correction map (undo only — a merge goes through rememberMemberNameCorrection()). */
function writeMemberNameCorrections_(map) {
  PropertiesService.getScriptProperties()
    .setProperty(MEMBER_NAME_CORRECTIONS_PROP_KEY, JSON.stringify(map || {}));
  invalidateMemberNameCorrectionsMemo();
}


// --- the merge ----------------------------------------------------------------

/** Finds a roll row by name key, divider excluded. */
function memberMergeFindRollRow_(rows, map, key) {
  return (rows || []).filter(row =>
    !isMemberRollDividerValue(row[map['Name']]) && normalizeNameKey(row[map['Name']]) === key)[0] || null;
}

/** Checks the two names, returning { error } or { keep, absorb, keepKey, absorbKey }. */
function memberMergeReadPair_(keepName, absorbName) {
  const keep = String(keepName || '').trim();
  const absorb = String(absorbName || '').trim();
  const keepKey = normalizeNameKey(keep);
  const absorbKey = normalizeNameKey(absorb);
  if (!keepKey || !absorbKey) return { error: '⚠️ Pick two people first.' };
  if (keepKey === absorbKey) return { error: '⚠️ Those are the same record — pick two different people.' };
  return { keep: keep, absorb: absorb, keepKey: keepKey, absorbKey: absorbKey };
}

/**
 * WHAT A MERGE WOULD DO, without doing it — the dialog's confirm step. Reads
 * only, so it takes no lock.
 */
function previewMemberMerge(keepName, absorbName) {
  const pair = memberMergeReadPair_(keepName, absorbName);
  if (pair.error) return { ok: false, message: pair.error };
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const roll = readMemberRollRows(ss);
  const rollMap = getIndexMap(HEADERS.Member_Roll);
  if (!memberMergeFindRollRow_(roll.rows, rollMap, pair.keepKey) ||
      !memberMergeFindRollRow_(roll.rows, rollMap, pair.absorbKey)) {
    return { ok: false, message: '⚠️ One of those names is no longer on the member roll. Close this and open it again.' };
  }
  const regSheet = ss.getSheetByName(SHEET_NAMES.REGISTRANT_DASH);
  const headers = HEADERS.All_Registrants;
  const map = getIndexMap(headers);
  const rows = regSheet ? getSectionedRows(regSheet, headers, 'Event_ID') : [];
  const targets = memberMergeRegistrantTargets_(rows, map, pair.absorbKey);
  return {
    ok: true,
    keep: pair.keep,
    absorb: pair.absorb,
    registrations: targets.filter(t => t.fields.indexOf('Name') !== -1).length,
    asHost: targets.filter(t => t.fields.indexOf('Primary_Registrant') !== -1).length,
    sharedSessions: memberMergeSharedSessions_(rows, map, pair.keepKey, pair.absorbKey)
  };
}

/**
 * MENU/DIALOG ENTRY: "these two are one person; keep this name". Returns the
 * sentence the dialog shows.
 */
function mergeMembers(keepName, absorbName, reason) {
  const pair = memberMergeReadPair_(keepName, absorbName);
  if (pair.error) return pair.error;
  if (isBootstrapActive()) return `⚠️ ${bootstrapBusyMessage()}`;
  const result = withScriptLock(SYNC_LOCK_WAIT_MS,
    () => mergeMembersInternal_(pair, String(reason || '').trim()),
    null, 'member-merge');
  return result || MEMBER_MERGE_BUSY_MESSAGE;
}

function mergeMembersInternal_(pair, reason) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const rollMap = getIndexMap(HEADERS.Member_Roll);
  const roll = readMemberRollRows(ss);
  const kept = memberMergeFindRollRow_(roll.rows, rollMap, pair.keepKey);
  const absorbed = memberMergeFindRollRow_(roll.rows, rollMap, pair.absorbKey);
  if (!kept || !absorbed) {
    return '⚠️ One of those names is no longer on the member roll, so nothing was changed. ' +
      'Close this and open it again.';
  }
  // The roll's own spellings, not what the dialog sent: the dialog may be
  // holding a name with different capitals.
  const keepName = String(kept[rollMap['Name']] || '').trim();
  const absorbName = String(absorbed[rollMap['Name']] || '').trim();
  const undo = {
    v: 1, keepKey: pair.keepKey, absorbKey: pair.absorbKey, keepName: keepName, absorbName: absorbName,
    registrations: [], cells: [], corrections: { prior: null, repointed: {} },
    rollKeptBefore: memberMergeSnapRow_(kept), rollAbsorbed: memberMergeSnapRow_(absorbed)
  };

  // 1. The registrations. Ledger entry first, then the row (99k's rule).
  const regSheet = ss.getSheetByName(SHEET_NAMES.REGISTRANT_DASH);
  const headers = HEADERS.All_Registrants;
  const map = getIndexMap(headers);
  const rows = regSheet ? getSectionedRows(regSheet, headers, 'Event_ID') : [];
  const shared = memberMergeSharedSessions_(rows, map, pair.keepKey, pair.absorbKey);
  const targets = memberMergeRegistrantTargets_(rows, map, pair.absorbKey);
  targets.forEach(t => {
    const id = ledgerIdForRegistrantRow(t.row, map, { source: LEDGER_SOURCES.MEMBER_MERGE });
    if (map['Registration_ID'] !== undefined && !String(t.row[map['Registration_ID']] || '').trim()) {
      t.row[map['Registration_ID']] = id;
    }
    const payload = {};
    t.fields.forEach(f => { payload[f] = keepName; });
    const entry = ledgerEntryForCorrection_(t.row, map, payload, {
      source: LEDGER_SOURCES.MEMBER_MERGE,
      registrationId: id,
      note: `Same person as ${keepName}; merged by the office (was ${absorbName}).`
    });
    if (entry) appendLedgerEntry(entry);
    t.fields.forEach(f => { t.row[map[f]] = keepName; });
    undo.registrations.push([id, t.fields.indexOf('Name') !== -1 ? 1 : 0,
      t.fields.indexOf('Primary_Registrant') !== -1 ? 1 : 0]);
  });
  if (targets.length) renderRegistrantsSheet(false, rows);

  // 2. Club_Members and Regular_Needs.
  const record = info => { undo.cells.push([info.sheetName, info.header, info.fingerprint]); };
  let otherCells = 0;
  otherCells += rewriteMemberNameColumns_(ss, SHEET_NAMES.CLUB_MEMBERS, ['Name', 'Primary_Registrant'],
    pair.absorbKey, keepName, { onChange: record });
  otherCells += rewriteMemberNameColumns_(ss, SHEET_NAMES.REGULAR_NEEDS, ['Name'],
    pair.absorbKey, keepName, { onChange: record });

  // 3. The correction, with what it replaces kept for the undo.
  const before = readMemberNameCorrections();
  if (before[pair.absorbKey] !== undefined) undo.corrections.prior = before[pair.absorbKey];
  Object.keys(before).forEach(k => {
    if (normalizeNameKey(before[k]) === pair.absorbKey) undo.corrections.repointed[k] = before[k];
  });
  rememberMemberNameCorrection(absorbName, keepName);

  // 4. The roll: 79's additive fold, then the one writer. The absorbed row's
  //    NAME columns are left out of the fold: 79 fills a blank from the other
  //    row, which is right for two spellings that only differ in case, and
  //    wrong here — the kept record would take the misspelling as its display
  //    name. Its Nickname still comes across ("Bob" is worth keeping).
  const absorbedForFold = absorbed.slice();
  ['Display_Name', 'First_Name', 'Last_Name'].forEach(h => {
    if (rollMap[h] !== undefined) absorbedForFold[rollMap[h]] = '';
  });
  mergeMemberRollRow(kept, absorbedForFold, rollMap);
  writeMemberRollTab(roll.sheet, roll.rows.filter(row => row !== absorbed));
  undo.rollKeptAfter = memberMergeSnapRow_(kept);
  invalidateQuickMarkIndexCache();

  // 5. The receipt.
  let undoData = JSON.stringify(undo);
  let undoable = true;
  if (undoData.length > MEMBER_MERGE_UNDO_DATA_MAX_CHARS) {
    undoData = '';
    undoable = false;
  }
  const moved = targets.length;
  const asName = targets.filter(t => t.fields.indexOf('Name') !== -1).length;
  const asHost = targets.filter(t => t.fields.indexOf('Primary_Registrant') !== -1).length;
  appendMemberMergeLog_(ss, {
    Merge_ID: memberMergeNewId_(),
    When: new Date(),
    By: getActiveUserEmail() || getCurrentUserEmail() || '',
    Action: MEMBER_MERGE_ACTIONS.MERGED,
    Kept: keepName,
    Absorbed: absorbName,
    Reason: reason,
    Moved: `${moved} registration row(s), ${otherCells} club/needs cell(s)`,
    Undo_Data: undoData
  });
  log(`🧩 Member merge: "${absorbName}" → "${keepName}" — ${moved} registrant row(s), ` +
    `${otherCells} club/needs cell(s).`);

  return `Merged. "${absorbName}" is now "${keepName}": ${asName} registration row(s) moved` +
    `${asHost ? `, ${asHost} guest row(s) now list them as the host` : ''}` +
    `${otherCells ? `, plus ${otherCells} club or standing-needs entr${otherCells === 1 ? 'y' : 'ies'}` : ''}. ` +
    `The door app finds them under either name.` +
    (shared ? ` ${shared} session(s) now have this person twice — use Review Duplicate Registrations to fold those.` : '') +
    (undoable ? '' : ' (This merge was too large to keep an undo for.)');
}


// --- the undo -------------------------------------------------------------------

/** DIALOG ENTRY: puts one merge back. Returns the sentence the dialog shows. */
function undoMemberMerge(mergeId) {
  const id = String(mergeId || '').trim();
  if (!id) return '⚠️ Pick a merge to undo.';
  if (isBootstrapActive()) return `⚠️ ${bootstrapBusyMessage()}`;
  const result = withScriptLock(SYNC_LOCK_WAIT_MS, () => undoMemberMergeInternal_(id), null, 'member-merge');
  return result || MEMBER_MERGE_BUSY_MESSAGE;
}

function undoMemberMergeInternal_(mergeId) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const entry = readMemberMergeLog_(ss).filter(e =>
    String(e.values.Merge_ID).trim() === mergeId && e.values.Action === MEMBER_MERGE_ACTIONS.MERGED)[0];
  if (!entry) return '⚠️ That merge is not on the list any more.';
  if (String(entry.values.Undone_On || '').trim()) return '⚠️ That merge has already been undone.';
  let undo = null;
  try { undo = JSON.parse(String(entry.values.Undo_Data || '')); } catch (err) { undo = null; }
  if (!undo || undo.v !== 1) return '⚠️ This merge has no undo record, so it has to be put back by hand.';

  const rollMap = getIndexMap(HEADERS.Member_Roll);
  const roll = readMemberRollRows(ss);
  if (memberMergeFindRollRow_(roll.rows, rollMap, undo.absorbKey)) {
    return `⚠️ "${undo.absorbName}" is already back on the roll, so nothing was changed.`;
  }

  // 1. The registrations, found by their Registration_ID.
  const regSheet = ss.getSheetByName(SHEET_NAMES.REGISTRANT_DASH);
  const headers = HEADERS.All_Registrants;
  const map = getIndexMap(headers);
  const rows = regSheet ? getSectionedRows(regSheet, headers, 'Event_ID') : [];
  const wanted = {};
  (undo.registrations || []).forEach(r => { wanted[r[0]] = { name: !!r[1], host: !!r[2] }; });
  let putBack = 0;
  rows.forEach(row => {
    const want = map['Registration_ID'] !== undefined ? wanted[String(row[map['Registration_ID']] || '').trim()] : null;
    if (!want) return;
    const payload = {};
    if (want.name && normalizeNameKey(row[map['Name']]) === undo.keepKey) payload.Name = undo.absorbName;
    if (want.host && normalizeNameKey(row[map['Primary_Registrant']]) === undo.keepKey) {
      payload.Primary_Registrant = undo.absorbName;
    }
    if (!Object.keys(payload).length) return;
    const ledger = ledgerEntryForCorrection_(row, map, payload, {
      source: LEDGER_SOURCES.MEMBER_MERGE,
      note: `Merge undone: back to ${undo.absorbName} (had been merged into ${undo.keepName}).`
    });
    if (ledger) appendLedgerEntry(ledger);
    Object.keys(payload).forEach(f => { row[map[f]] = payload[f]; });
    putBack++;
  });
  if (putBack) renderRegistrantsSheet(false, rows);
  const missed = (undo.registrations || []).length - putBack;

  // 2. Club_Members and Regular_Needs, each cell matched on the rest of its row.
  const unused = (undo.cells || []).slice();
  const accept = info => {
    for (let i = 0; i < unused.length; i++) {
      const c = unused[i];
      if (c[0] === info.sheetName && c[1] === info.header && c[2] === info.fingerprint) {
        unused.splice(i, 1);
        return true;
      }
    }
    return false;
  };
  let otherCells = 0;
  otherCells += rewriteMemberNameColumns_(ss, SHEET_NAMES.CLUB_MEMBERS, ['Name', 'Primary_Registrant'],
    undo.keepKey, undo.absorbName, { accept: accept });
  otherCells += rewriteMemberNameColumns_(ss, SHEET_NAMES.REGULAR_NEEDS, ['Name'],
    undo.keepKey, undo.absorbName, { accept: accept });

  // 3. The correction map, as it was.
  const corrections = Object.assign({}, readMemberNameCorrections());
  const now = corrections[undo.absorbKey];
  if (now !== undefined && normalizeNameKey(now) === undo.keepKey) {
    if (undo.corrections && undo.corrections.prior !== null && undo.corrections.prior !== undefined) {
      corrections[undo.absorbKey] = undo.corrections.prior;
    } else {
      delete corrections[undo.absorbKey];
    }
  }
  const repointed = (undo.corrections && undo.corrections.repointed) || {};
  Object.keys(repointed).forEach(k => {
    if (normalizeNameKey(corrections[k]) === undo.keepKey) corrections[k] = repointed[k];
  });
  writeMemberNameCorrections_(corrections);

  // 4. The roll: the old row back, and the kept row's details put back where
  //    nobody has changed them since.
  const kept = memberMergeFindRollRow_(roll.rows, rollMap, undo.keepKey);
  const before = undo.rollKeptBefore || [];
  const after = undo.rollKeptAfter || [];
  if (kept) {
    MEMBER_MERGE_UNDO_ROLL_COLUMNS.forEach(h => {
      const c = rollMap[h];
      if (c === undefined) return;
      const current = memberMergeSnapRow_([kept[c]])[0];
      if (memberMergeSameValue_(current, after[c]) && !memberMergeSameValue_(after[c], before[c])) {
        kept[c] = memberMergeUnsnapRow_([before[c]])[0];
      }
    });
    kept[rollMap['Merged_From']] = memberMergeListWithout_(kept[rollMap['Merged_From']], undo.absorbName);
  }
  const restored = memberMergeUnsnapRow_(undo.rollAbsorbed || []);
  while (restored.length < HEADERS.Member_Roll.length) restored.push('');
  const rollRows = roll.rows.concat([restored]);
  writeMemberRollTab(roll.sheet, rollRows);
  invalidateQuickMarkIndexCache();

  // 5. The receipt.
  try {
    memberMergeLogSheet_(ss).getRange(entry.rowNumber, HEADERS.Member_Merges.indexOf('Undone_On') + 1)
      .setValue(new Date());
  } catch (err) {
    log(`⚠️ Undid the merge of "${undo.absorbName}" but could not stamp the receipt (${err}).`);
  }
  log(`🧩 Member merge undone: "${undo.absorbName}" split from "${undo.keepName}" — ` +
    `${putBack} registrant row(s), ${otherCells} club/needs cell(s).`);

  return `Undone. "${undo.absorbName}" is back on the roll with ${putBack} registration row(s)` +
    `${otherCells ? ` and ${otherCells} club or standing-needs entr${otherCells === 1 ? 'y' : 'ies'}` : ''}.` +
    (missed > 0 ? ` ${missed} row(s) had been changed or removed since, so they were left as they are.` : '') +
    ' Notes that were joined onto the kept record stay there if anyone has edited them since.';
}


// --- "not the same person" ------------------------------------------------------

/** DIALOG ENTRY: remembers that a suggested pair is two people. */
function dismissMemberDuplicate(nameA, nameB) {
  const a = String(nameA || '').trim();
  const b = String(nameB || '').trim();
  if (!normalizeNameKey(a) || !normalizeNameKey(b)) return '⚠️ Pick two people first.';
  appendMemberMergeLog_(SpreadsheetApp.getActiveSpreadsheet(), {
    Merge_ID: memberMergeNewId_(),
    When: new Date(),
    By: getActiveUserEmail() || getCurrentUserEmail() || '',
    Action: MEMBER_MERGE_ACTIONS.NOT_SAME,
    Kept: a,
    Absorbed: b
  });
  return `Noted: ${a} and ${b} are two people. They won't be suggested again.`;
}


// --- the dialog -------------------------------------------------------------------

/** Everything the dialog draws, read fresh. Reads only. */
function getMemberMergeDialogData() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const map = getIndexMap(HEADERS.Member_Roll);
  const roll = readMemberRollRows(ss);
  const receipts = readMemberMergeLog_(ss);
  const members = roll.rows
    .filter(row => !isMemberRollDividerValue(row[map['Name']]) && String(row[map['Name']] || '').trim())
    .map(row => memberMergeCard_(memberMergePerson_(row, map)))
    .sort((a, b) => a.name.localeCompare(b.name));
  const recent = receipts.filter(e => e.values.Action === MEMBER_MERGE_ACTIONS.MERGED)
    .slice(-MEMBER_MERGE_RECENT_LIMIT).reverse()
    .map(e => {
      const when = coerceDate(e.values.When);
      return {
        id: String(e.values.Merge_ID), kept: String(e.values.Kept || ''), absorbed: String(e.values.Absorbed || ''),
        when: when ? formatDateKey(when) : '', undone: !!String(e.values.Undone_On || '').trim(),
        canUndo: !!String(e.values.Undo_Data || '').trim()
      };
    });
  return {
    suggestions: findLikelyMemberDuplicates(roll.rows, map, memberMergeDismissedPairs_(receipts)),
    members: members,
    recent: recent
  };
}

/** MENU ENTRY: Rosters & Sharing ▸ Merge Two Members… */
function showMemberMergeDialog() {
  if (isBootstrapActive()) {
    toastIfPossible(bootstrapBusyMessage());
    return;
  }
  const html = HtmlService.createHtmlOutput(buildMemberMergeHtml())
    .setWidth(760)
    .setHeight(680);
  SpreadsheetApp.getUi().showModalDialog(html, 'Merge Two Members');
}

/**
 * The dialog's markup. NOTHING IS INTERPOLATED: the data arrives through
 * google.script.run and is drawn with textContent, so a member named O'Brien
 * or <Bob> is just text (CLAUDE.md, "anything served to a browser").
 */
function buildMemberMergeHtml() {
  return `
<style>
  body { font-family: Arial, Helvetica, sans-serif; font-size: 13px; color: #222; margin: 12px; }
  h3 { margin: 14px 0 6px 0; font-size: 15px; }
  h3:first-child { margin-top: 0; }
  p.hint { color: #666; margin: 0 0 8px 0; line-height: 1.4; }
  .box { border: 1px solid #ccc; border-radius: 4px; padding: 6px 8px; max-height: 250px; overflow-y: auto; }
  .pair { padding: 6px 0; border-bottom: 1px solid #eee; }
  .pair:last-child { border-bottom: 0; }
  .who { font-weight: bold; }
  .meta { color: #666; font-size: 12px; }
  .why { color: #8a5a00; font-size: 12px; margin: 2px 0 4px 0; }
  button { background: #1A73E8; color: #fff; border: 0; border-radius: 4px; padding: 5px 10px;
           font-size: 12px; cursor: pointer; margin: 2px 4px 2px 0; }
  button.plain { background: #5F6368; }
  button[disabled] { background: #9aa0a6; cursor: default; }
  input[type=text] { width: 260px; padding: 4px; font-size: 13px; }
  #confirm { display: none; border: 2px solid #1A73E8; border-radius: 4px; padding: 10px; margin-top: 10px; }
  #status { margin-top: 10px; min-height: 18px; font-weight: bold; line-height: 1.5; }
  .ok { color: #188038; } .err { color: #C5221F; }
  .empty { color: #888; padding: 6px 0; }
</style>
<h3>Likely duplicates</h3>
<p class="hint">Guesses only. Nothing is merged until you press a button. Couples often share a phone
  or email, so check before merging those.</p>
<div id="suggestions" class="box"><div class="empty">Loading…</div></div>

<h3>Merge any two</h3>
<p class="hint">Type the name to <b>keep</b>, then the other record. Their sign-ups, attendance and club
  rows move to the name you keep.</p>
<div>
  Keep: <input type="text" id="keep" list="names" placeholder="Name to keep">
  &nbsp;Merge in: <input type="text" id="absorb" list="names" placeholder="Other record">
  <button onclick="checkPicked()">Check these two</button>
</div>
<datalist id="names"></datalist>

<div id="confirm"></div>
<div id="status"></div>

<h3>Recent merges</h3>
<div id="recent" class="box"><div class="empty">Loading…</div></div>

<script>
  var data = { suggestions: [], members: [], recent: [] };
  function el(tag, text, cls) {
    var e = document.createElement(tag);
    if (text !== undefined && text !== null) e.textContent = text;
    if (cls) e.className = cls;
    return e;
  }
  function button(text, fn, cls) { var b = el('button', text, cls); b.onclick = fn; return b; }
  function say(msg, cls) { var s = document.getElementById('status'); s.textContent = msg || ''; s.className = cls || ''; }
  function isError(msg) { return String(msg || '').indexOf('\\u26a0') === 0; }
  function meta(p) {
    var bits = [];
    bits.push('seen ' + (p.times || 0) + ' time' + (p.times === 1 ? '' : 's'));
    if (p.lastSeen) bits.push('last ' + p.lastSeen);
    if (p.locations) bits.push(p.locations);
    if (p.retired) bits.push('retired');
    return bits.join(' \\u00b7 ');
  }
  function load() {
    google.script.run
      .withSuccessHandler(function (d) { data = d; draw(); })
      .withFailureHandler(function (err) { say('Could not load the roll: ' + err.message, 'err'); })
      .getMemberMergeDialogData();
  }
  function draw() {
    var box = document.getElementById('suggestions');
    box.innerHTML = '';
    if (!data.suggestions.length) box.appendChild(el('div', 'No likely duplicates right now.', 'empty'));
    data.suggestions.forEach(function (s) {
      var row = el('div', null, 'pair');
      [s.a, s.b].forEach(function (p) {
        var line = el('div');
        line.appendChild(el('span', p.name, 'who'));
        line.appendChild(el('span', '  ' + meta(p), 'meta'));
        row.appendChild(line);
      });
      row.appendChild(el('div', s.reasons.join('; '), 'why'));
      row.appendChild(button('Same person, keep \\u201c' + s.a.name + '\\u201d', function () { preview(s.a.name, s.b.name); }));
      row.appendChild(button('Keep \\u201c' + s.b.name + '\\u201d', function () { preview(s.b.name, s.a.name); }));
      row.appendChild(button('Not the same', function () { notSame(s.a.name, s.b.name); }, 'plain'));
      box.appendChild(row);
    });
    var list = document.getElementById('names');
    list.innerHTML = '';
    data.members.forEach(function (p) { var o = document.createElement('option'); o.value = p.name; list.appendChild(o); });
    var recent = document.getElementById('recent');
    recent.innerHTML = '';
    if (!data.recent.length) recent.appendChild(el('div', 'No merges yet.', 'empty'));
    data.recent.forEach(function (r) {
      var row = el('div', null, 'pair');
      row.appendChild(el('span', r.absorbed + ' \\u2192 ' + r.kept, 'who'));
      row.appendChild(el('span', '  ' + r.when + (r.undone ? ' \\u00b7 undone' : ''), 'meta'));
      if (!r.undone && r.canUndo) row.appendChild(button('Undo', function () { undo(r); }, 'plain'));
      recent.appendChild(row);
    });
  }
  function checkPicked() {
    preview(document.getElementById('keep').value, document.getElementById('absorb').value);
  }
  function preview(keep, absorb) {
    say('Checking\\u2026', '');
    google.script.run
      .withSuccessHandler(function (p) {
        if (!p.ok) { say(p.message, 'err'); return; }
        say('', '');
        var box = document.getElementById('confirm');
        box.innerHTML = '';
        box.appendChild(el('div', 'Merge \\u201c' + p.absorb + '\\u201d into \\u201c' + p.keep + '\\u201d?', 'who'));
        var lines = [p.registrations + ' registration row(s) will move to \\u201c' + p.keep + '\\u201d.'];
        if (p.asHost) lines.push(p.asHost + ' guest row(s) will list \\u201c' + p.keep + '\\u201d as the host.');
        if (p.sharedSessions) lines.push(p.sharedSessions + ' session(s) have both names signed up. Those stay as two rows until you fold them in Review Duplicate Registrations.');
        lines.push('\\u201c' + p.absorb + '\\u201d comes off the roll, and the door app still finds this person by either name. You can undo this below.');
        lines.forEach(function (t) { box.appendChild(el('div', t, 'meta')); });
        var go = button('Merge', function () { doMerge(p.keep, p.absorb, go); });
        box.appendChild(go);
        box.appendChild(button('Cancel', function () { box.style.display = 'none'; }, 'plain'));
        box.style.display = 'block';
      })
      .withFailureHandler(function (err) { say('Failed: ' + err.message, 'err'); })
      .previewMemberMerge(keep, absorb);
  }
  function doMerge(keep, absorb, btn) {
    btn.disabled = true;
    say('Merging\\u2026 this can take a moment.', '');
    google.script.run
      .withSuccessHandler(function (msg) {
        document.getElementById('confirm').style.display = 'none';
        say(msg, isError(msg) ? 'err' : 'ok');
        load();
      })
      .withFailureHandler(function (err) { btn.disabled = false; say('Failed: ' + err.message, 'err'); })
      .mergeMembers(keep, absorb, 'Picked in the Merge Two Members dialog');
  }
  function notSame(a, b) {
    google.script.run
      .withSuccessHandler(function (msg) { say(msg, isError(msg) ? 'err' : 'ok'); load(); })
      .withFailureHandler(function (err) { say('Failed: ' + err.message, 'err'); })
      .dismissMemberDuplicate(a, b);
  }
  function undo(r) {
    if (!confirm('Undo the merge of \\u201c' + r.absorbed + '\\u201d into \\u201c' + r.kept + '\\u201d?')) return;
    say('Undoing\\u2026', '');
    google.script.run
      .withSuccessHandler(function (msg) { say(msg, isError(msg) ? 'err' : 'ok'); load(); })
      .withFailureHandler(function (err) { say('Failed: ' + err.message, 'err'); })
      .undoMemberMerge(r.id);
  }
  load();
</script>`;
}
