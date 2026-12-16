// THE BY-HAND MEMBER MERGE (99zzt).
//
// Pinned here:
//
//   THE GUESSES. A misspelled last name, a first name only, a short form of a
//   first name and "Smith, Bob" are all offered; a couple sharing a phone is
//   offered only as the weakest kind and says why; a pair somebody said is
//   "Not the same" is never offered again; a pair the roll already folds
//   (same name key) is not offered at all.
//
//   THE MERGE. Every registration under the old name moves to the kept one —
//   guests' host column too — with a `corrected` ledger entry per row from
//   source `member-merge`. Club and standing-needs rows follow. The old name
//   is remembered (so the door and the next form response find the person),
//   the roll keeps one additive row, and a receipt row says what happened.
//
//   THE UNDO. Puts all of that back, leaves alone what changed since, and
//   cannot be run twice.
//
//   THE LEADER ALERT. The old spelling vanishing from a roster says "same
//   person", not a dropout (99zzr).
const vm = require('vm');
const src = require('./helpers/source').readSource();

const props = {};
let uuid = 0;
const sandbox = {
  console: { log: () => {} },
  Utilities: { formatDate: d => new Date(d).toISOString(), getUuid: () => `uuid-${++uuid}-xxxxxxxx`, sleep: () => {} },
  PropertiesService: {
    getScriptProperties: () => ({
      getProperty: key => (key in props ? props[key] : null),
      setProperty: (k, v) => { props[k] = v; },
      deleteProperty: k => { delete props[k]; }
    })
  },
  SpreadsheetApp: { getActiveSpreadsheet: () => null, getActive: () => null, getUi: () => { throw new Error('no ui'); } },
  FormApp: { ItemType: {} }, CalendarApp: {}, DriveApp: {}, HtmlService: {},
  LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
  CacheService: { getScriptCache: () => ({ get: () => null, put: () => {}, remove: () => {}, removeAll: () => {} }) },
  Session: { getScriptTimeZone: () => 'America/New_York', getEffectiveUser: () => ({ getEmail: () => 'office@x.org' }),
    getActiveUser: () => ({ getEmail: () => 'caroline@x.org' }) },
  ScriptApp: {}, MailApp: {}, DocumentApp: {}, UrlFetchApp: {}, Calendar: {}
};
vm.createContext(sandbox);
vm.runInContext(src + `
;this.findLikelyMemberDuplicates = findLikelyMemberDuplicates;
this.memberMergeEditDistance_ = memberMergeEditDistance_;
this.memberMergePairKey_ = memberMergePairKey_;
this.mergeMembers = mergeMembers;
this.previewMemberMerge = previewMemberMerge;
this.undoMemberMerge = undoMemberMerge;
this.dismissMemberDuplicate = dismissMemberDuplicate;
this.getMemberMergeDialogData = getMemberMergeDialogData;
this.buildMemberMergeHtml = buildMemberMergeHtml;
this.memberNameAliasesByKey_ = memberNameAliasesByKey_;
this.readMemberNameCorrections = readMemberNameCorrections;
this.mergeMemberRollRows = mergeMemberRollRows;
this.rosterReasonCandidateBears_ = rosterReasonCandidateBears_;
this.rosterReasonWords_ = rosterReasonWords_;
this.LEDGER_SOURCES = LEDGER_SOURCES;
this.SHEET_NAMES = SHEET_NAMES;
this.SYSTEM_TAB_NAMES = SYSTEM_TAB_NAMES;
this.HEADERS = HEADERS;
this.getIndexMap = getIndexMap;
this.__stub = (name, fn) => { eval(name + ' = fn'); };
`, sandbox, { filename: 'program.gs' });

const { HEADERS, SHEET_NAMES, getIndexMap } = sandbox;

let failures = 0;
function check(label, got, expected) {
  const a = JSON.stringify(got);
  const b = JSON.stringify(expected);
  if (a === b) { console.log(`ok   ${label}`); return; }
  failures++;
  console.log(`FAIL ${label}\n  got      ${a}\n  expected ${b}`);
}

// --- a small fake workbook ----------------------------------------------------

function fakeSheet(name, grid) {
  const sheet = {
    name, grid,
    getLastRow: () => sheet.grid.length,
    getLastColumn: () => sheet.grid.reduce((m, r) => Math.max(m, r.length), 0),
    getRange: (r, c, nr, nc) => {
      const rows = nr || 1;
      const cols = nc || 1;
      const range = {
        getValues: () => {
          const out = [];
          for (let i = 0; i < rows; i++) {
            const src = sheet.grid[r - 1 + i] || [];
            const line = [];
            for (let j = 0; j < cols; j++) line.push(src[c - 1 + j] === undefined ? '' : src[c - 1 + j]);
            out.push(line);
          }
          return out;
        },
        setValues: values => {
          values.forEach((line, i) => {
            while (sheet.grid.length < r + i) sheet.grid.push([]);
            line.forEach((v, j) => { sheet.grid[r - 1 + i][c - 1 + j] = v; });
          });
          return range;
        },
        setValue: v => { range.setValues([[v]]); return range; },
        setFontWeight: () => range
      };
      return range;
    },
    setFrozenRows: () => {}
  };
  return sheet;
}

const rollMap = getIndexMap(HEADERS.Member_Roll);
function rollRow(values) {
  const out = new Array(HEADERS.Member_Roll.length).fill('');
  Object.keys(values).forEach(h => { out[rollMap[h]] = values[h]; });
  return out;
}
const regHeaders = HEADERS.All_Registrants;
const regMap = getIndexMap(regHeaders);
function regRow(values) {
  const out = regHeaders.map(() => '');
  Object.keys(values).forEach(h => { out[regMap[h]] = values[h]; });
  return out;
}

// --- 1. the guesses -------------------------------------------------------------

check('edit distance', [sandbox.memberMergeEditDistance_('mariani', 'marian', 2),
  sandbox.memberMergeEditDistance_('kitten', 'sitting', 5), sandbox.memberMergeEditDistance_('abc', 'xyzxyz', 1)], [1, 3, 2]);

const guessRoll = [
  rollRow({ Name: 'Margaret Mariani', Times_Seen: 9 }),
  rollRow({ Name: 'Margaret Marian', Times_Seen: 2 }),
  rollRow({ Name: 'Dolores', Times_Seen: 1 }),
  rollRow({ Name: 'Dolores Finch', Times_Seen: 4 }),
  rollRow({ Name: 'Robert Kaplan', Times_Seen: 6 }),
  rollRow({ Name: 'Rob Kaplan', Times_Seen: 1 }),
  rollRow({ Name: 'Bob Smith', Times_Seen: 3 }),
  rollRow({ Name: 'Smith, Bob', Times_Seen: 1 }),
  rollRow({ Name: 'Ann Lee', Phone: '610-555-1212' }),
  rollRow({ Name: 'Tom Lee', Phone: '(610) 555-1212' }),
  rollRow({ Name: 'Sue Park' }),
  rollRow({ Name: 'Sue Parks' })
];
const guesses = sandbox.findLikelyMemberDuplicates(guessRoll, rollMap, {});
const byPair = {};
guesses.forEach(g => { byPair[[g.a.name, g.b.name].sort().join(' + ')] = g; });
check('misspelled last name is offered, the busier record first',
  [byPair['Margaret Marian + Margaret Mariani'] && byPair['Margaret Marian + Margaret Mariani'].a.name,
   byPair['Margaret Marian + Margaret Mariani'] && byPair['Margaret Marian + Margaret Mariani'].reasons],
  ['Margaret Mariani', ['Same first name, last names spelled almost the same']]);
check('a first name only is offered against the full name',
  byPair['Dolores + Dolores Finch'] && byPair['Dolores + Dolores Finch'].reasons, ['Only one name given, and it matches']);
check('a short form of a first name is offered',
  byPair['Rob Kaplan + Robert Kaplan'] && byPair['Rob Kaplan + Robert Kaplan'].reasons,
  ['Same last name, one first name is a short form of the other']);
check('"Smith, Bob" is the same name written differently, and comes first',
  [guesses[0].a.name, guesses[0].b.name, guesses[0].reasons], ['Bob Smith', 'Smith, Bob', ['Same name, written differently']]);
check('a couple on one phone is offered, last, with the warning',
  [byPair['Ann Lee + Tom Lee'] && byPair['Ann Lee + Tom Lee'].reasons, guesses[guesses.length - 1].a.name.indexOf('Lee') !== -1],
  [['Same phone number (often a couple or family, so check)'], true]);
check('a near-spelling last name with a shared first name is offered (Park / Parks)',
  !!byPair['Sue Park + Sue Parks'], true);
const dismissed = {};
dismissed[sandbox.memberMergePairKey_('Margaret Marian', 'Margaret Mariani')] = true;
check('"Not the same" is never offered again',
  sandbox.findLikelyMemberDuplicates(guessRoll, rollMap, dismissed)
    .some(g => g.a.name.indexOf('Margaret') === 0 && g.b.name.indexOf('Margaret') === 0), false);
check('two rows the roll already folds (same key) are not a guess',
  sandbox.findLikelyMemberDuplicates([rollRow({ Name: 'Jane Doe' }), rollRow({ Name: 'jane  DOE' })], rollMap, {}).length, 0);
check('a one-word name that matches many people is not guessed',
  sandbox.findLikelyMemberDuplicates([rollRow({ Name: 'Mary' }), rollRow({ Name: 'Mary A' }), rollRow({ Name: 'Mary B' }),
    rollRow({ Name: 'Mary C' }), rollRow({ Name: 'Mary D' })], rollMap, {})
    .filter(g => g.a.name === 'Mary' || g.b.name === 'Mary').length, 0);

// --- 2. the merge ----------------------------------------------------------------

let rollRows;
let regRows;
let rendered = 0;
const ledger = [];
const sheets = {};
const ss = { getSheetByName: name => sheets[name] || null };
function resetWorkbook() {
  rollRows = [
    rollRow({ Name: 'Margaret Mariani', Times_Seen: 9, Staff_Notes: 'Uses a walker', Email: 'marge@x.org' }),
    rollRow({ Name: 'Margaret Marian', Times_Seen: 2, Staff_Notes: 'Prefers aisle', Phone: '610-555-0000', Display_Name: 'Marge Marian', Nickname: 'Marge' }),
    rollRow({ Name: 'Tom Lee', Times_Seen: 3 })
  ];
  regRows = [
    regRow({ Event_ID: 'E1', Event: 'Tai Chi', Name: 'Margaret Marian', Person_Type: 'Registrant', Program_Status: 'Active', Registration_ID: 'R1' }),
    regRow({ Event_ID: 'E2', Event: 'Tai Chi', Name: 'Margaret Marian', Person_Type: 'Registrant', Program_Status: 'Active' }),
    regRow({ Event_ID: 'E2', Event: 'Tai Chi', Name: 'Margaret Mariani', Person_Type: 'Registrant', Program_Status: 'Active', Registration_ID: 'R3' }),
    regRow({ Event_ID: 'E3', Event: 'Lunch', Name: 'Pat Guest', Person_Type: 'Guest', Primary_Registrant: 'margaret marian', Registration_ID: 'R4' }),
    regRow({ Event_ID: 'E4', Event: 'Bingo', Name: 'Margaret Marian', Person_Type: 'Registrant', Program_Status: 'Cancelled', Registration_ID: 'R5' }),
    regRow({ Event_ID: 'E4', Event: 'Bingo', Name: 'Tom Lee', Person_Type: 'Registrant', Registration_ID: 'R6' })
  ];
  sheets[SHEET_NAMES.REGISTRANT_DASH] = fakeSheet(SHEET_NAMES.REGISTRANT_DASH, []);
  sheets[SHEET_NAMES.CLUB_MEMBERS] = fakeSheet(SHEET_NAMES.CLUB_MEMBERS, [
    ['Club members'],
    HEADERS.Club_Members.slice(),
    ['Book Club', 'Narberth', 'Margaret Marian', 'Registrant', '', '', '', '', '', true, '', '', 'k1'],
    ['Book Club', 'Narberth', 'Tom Lee', 'Registrant', '', '', '', '', '', true, '', '', 'k1']
  ]);
  sheets[SHEET_NAMES.REGULAR_NEEDS] = fakeSheet(SHEET_NAMES.REGULAR_NEEDS, [
    ['Standing needs'],
    HEADERS.Regular_Needs.slice(),
    ['Margaret Marian', 'No milk']
  ]);
  delete sheets[SHEET_NAMES.MEMBER_MERGES];
  Object.keys(props).forEach(k => { delete props[k]; });
  sandbox.__stub('memberNameCorrectionsMemo', null);
  ledger.length = 0;
  rendered = 0;
}
resetWorkbook();

sandbox.SpreadsheetApp.getActiveSpreadsheet = () => ss;
sandbox.__stub('isBootstrapActive', () => false);
sandbox.__stub('withScriptLock', (wait, fn) => fn());
sandbox.__stub('getOrCreateSheet', (s, name) => {
  if (!sheets[name]) sheets[name] = fakeSheet(name, []);
  return sheets[name];
});
sandbox.__stub('readMemberRollRows', () => ({ sheet: { name: 'roll' }, rows: rollRows.map(r => r.slice()) }));
sandbox.__stub('writeMemberRollTab', (sheet, rows) => {
  rollRows = sandbox.mergeMemberRollRows(rows, rollMap).rows.map(r => r.slice());
  return { active: rollRows.length, retired: 0, merges: [], contactSuggestions: [] };
});
sandbox.__stub('getSectionedRows', () => regRows);
sandbox.__stub('renderRegistrantsSheet', () => { rendered++; });
sandbox.__stub('appendLedgerEntry', entry => { ledger.push(entry); return 1; });
let minted = 0;
sandbox.__stub('ledgerIdForRegistrantRow', (row, map) =>
  String(row[map['Registration_ID']] || '').trim() || `M${++minted}`);
sandbox.__stub('invalidateQuickMarkIndexCache', () => {});
sandbox.__stub('log', () => {});

const names = () => regRows.map(r => `${r[regMap['Event_ID']]}:${r[regMap['Name']]}|${r[regMap['Primary_Registrant']]}`);
const rollFind = name => rollRows.filter(r => String(r[rollMap['Name']]).toLowerCase() === name.toLowerCase())[0];

const preview = sandbox.previewMemberMerge('Margaret Mariani', 'Margaret Marian');
check('the preview counts what would move, and the session both names are on',
  [preview.ok, preview.registrations, preview.asHost, preview.sharedSessions], [true, 3, 1, 1]);
check('the preview changes nothing', [names()[0], rendered, ledger.length], ['E1:Margaret Marian|', 0, 0]);
check('merging a record into itself is refused',
  sandbox.mergeMembers('Tom Lee', 'tom lee').indexOf('⚠️') === 0, true);

const merged = sandbox.mergeMembers('Margaret Mariani', 'Margaret Marian', 'Caroline asked');
check('the merge reports what moved and the shared session',
  [merged.indexOf('Merged.') === 0, merged.indexOf('3 registration row(s) moved') !== -1,
   merged.indexOf('1 session(s) now have this person twice') !== -1], [true, true, true]);
check('every registration under the old name, cancelled included, and the guest\'s host, now say the kept name',
  names(), ['E1:Margaret Mariani|', 'E2:Margaret Mariani|', 'E2:Margaret Mariani|', 'E3:Pat Guest|Margaret Mariani',
    'E4:Margaret Mariani|', 'E4:Tom Lee|']);
check('a row with no Registration_ID gets the one its ledger entry is filed under',
  regRows[1][regMap['Registration_ID']], 'M1');
check('one ledger entry per row, `corrected`, from member-merge, setting only the renamed columns',
  ledger.map(e => [e.kind, e.source, e.registrationId, JSON.stringify(e.payload)]),
  [['corrected', 'member-merge', 'R1', '{"Name":"Margaret Mariani"}'],
   ['corrected', 'member-merge', 'M1', '{"Name":"Margaret Mariani"}'],
   ['corrected', 'member-merge', 'R4', '{"Primary_Registrant":"Margaret Mariani"}'],
   ['corrected', 'member-merge', 'R5', '{"Name":"Margaret Mariani"}']]);
check('the ledger entry is filed under the OLD name (it was composed before the rename)',
  ledger[0].name, 'Margaret Marian');
check('the Registrants tab was drawn once', rendered, 1);
check('club and standing-needs rows follow',
  [sheets[SHEET_NAMES.CLUB_MEMBERS].grid[2][2], sheets[SHEET_NAMES.REGULAR_NEEDS].grid[2][0]],
  ['Margaret Mariani', 'Margaret Mariani']);
check('the old spelling is remembered as a correction',
  sandbox.readMemberNameCorrections()['margaret marian'], 'Margaret Mariani');
check('the door finds the kept record under the old spelling',
  sandbox.memberNameAliasesByKey_()['margaret mariani'], ['margaret marian']);
const keptAfter = rollFind('Margaret Mariani');
check('the roll keeps one row, additive: counts add, blanks fill, notes join, old name on Merged_From',
  [rollRows.length, !!rollFind('Margaret Marian'), keptAfter[rollMap['Times_Seen']], keptAfter[rollMap['Phone']],
   keptAfter[rollMap['Email']], keptAfter[rollMap['Staff_Notes']], keptAfter[rollMap['Merged_From']]],
  [2, false, 11, '610-555-0000', 'marge@x.org', 'Uses a walker | Prefers aisle', 'Margaret Marian']);
check('the kept record does not take the misspelling as its display name, but keeps the nickname',
  [keptAfter[rollMap['Display_Name']], keptAfter[rollMap['Nickname']]], ['', 'Marge']);
const receipts = sheets[SHEET_NAMES.MEMBER_MERGES].grid;
check('a receipt row with the header, who, what and an undo record',
  [receipts[0][0], receipts.length, receipts[1][3], receipts[1][4], receipts[1][5], receipts[1][2], !!receipts[1][8]],
  ['Merge_ID', 2, 'Merged', 'Margaret Mariani', 'Margaret Marian', 'caroline@x.org', true]);

// The kept person joins a club AFTER the merge: an undo must not touch that row.
sheets[SHEET_NAMES.CLUB_MEMBERS].grid.push(['Garden Club', 'Ashbridge', 'Margaret Mariani', 'Registrant', '', '', '', '', '', true, '', '', 'k2']);

const data = sandbox.getMemberMergeDialogData();
check('the dialog lists the merge with an Undo',
  [data.recent.length, data.recent[0].absorbed, data.recent[0].kept, data.recent[0].canUndo, data.recent[0].undone],
  [1, 'Margaret Marian', 'Margaret Mariani', true, false]);

// --- 3. the undo -------------------------------------------------------------------

ledger.length = 0;
const undone = sandbox.undoMemberMerge(data.recent[0].id);
check('the undo reports what it put back', undone.indexOf('Undone.') === 0 && undone.indexOf('4 registration row(s)') !== -1, true);
check('registrations are back under the old name, the kept person\'s own row untouched',
  names(), ['E1:Margaret Marian|', 'E2:Margaret Marian|', 'E2:Margaret Mariani|', 'E3:Pat Guest|Margaret Marian',
    'E4:Margaret Marian|', 'E4:Tom Lee|']);
check('each put-back row has its own ledger entry', ledger.map(e => [e.source, JSON.stringify(e.payload)]),
  [['member-merge', '{"Name":"Margaret Marian"}'], ['member-merge', '{"Name":"Margaret Marian"}'],
   ['member-merge', '{"Primary_Registrant":"Margaret Marian"}'], ['member-merge', '{"Name":"Margaret Marian"}']]);
check('club and needs rows go back; the club joined after the merge stays',
  [sheets[SHEET_NAMES.CLUB_MEMBERS].grid[2][2], sheets[SHEET_NAMES.CLUB_MEMBERS].grid[4][2],
   sheets[SHEET_NAMES.REGULAR_NEEDS].grid[2][0]],
  ['Margaret Marian', 'Margaret Mariani', 'Margaret Marian']);
check('the correction is forgotten', sandbox.readMemberNameCorrections()['margaret marian'], undefined);
const keptUndone = rollFind('Margaret Mariani');
const absorbedBack = rollFind('Margaret Marian');
check('the old roll row is back, and the kept row\'s details are as they were',
  [rollRows.length, !!absorbedBack, absorbedBack && absorbedBack[rollMap['Phone']], keptUndone[rollMap['Phone']],
   keptUndone[rollMap['Staff_Notes']], keptUndone[rollMap['Merged_From']]],
  [3, true, '610-555-0000', '', 'Uses a walker', '']);
check('the receipt is stamped undone', !!sheets[SHEET_NAMES.MEMBER_MERGES].grid[1][9], true);
check('an undo cannot run twice', sandbox.undoMemberMerge(data.recent[0].id), '⚠️ That merge has already been undone.');

// --- 4. not the same person -----------------------------------------------------------

const before = sandbox.getMemberMergeDialogData().suggestions
  .some(s => [s.a.name, s.b.name].sort().join('+') === 'Margaret Marian+Margaret Mariani');
sandbox.dismissMemberDuplicate('Margaret Mariani', 'Margaret Marian');
const after = sandbox.getMemberMergeDialogData().suggestions
  .some(s => [s.a.name, s.b.name].sort().join('+') === 'Margaret Marian+Margaret Mariani');
check('a pair offered before "Not the same" is not offered after', [before, after], [true, false]);

// --- 5. wiring --------------------------------------------------------------------------

check('member-merge is a ledger source', sandbox.LEDGER_SOURCES.MEMBER_MERGE, 'member-merge');
check('the receipt tab is in the back room', sandbox.SYSTEM_TAB_NAMES.indexOf('Member_Merges') !== -1, true);
const html = sandbox.buildMemberMergeHtml();
check('the dialog draws from a call, never from names pasted into the page',
  [html.indexOf('getMemberMergeDialogData') !== -1, html.indexOf('innerHTML = p.') === -1, html.indexOf('${') === -1],
  [true, true, true]);

// --- 6. the leader alert -------------------------------------------------------------------

const renameEntry = { kind: 'corrected', source: 'member-merge', name: 'margaret marian', payload: { Name: 'Margaret Mariani' } };
const leftChange = { kind: 'left' };
check('the old spelling leaving a roster is explained by the rename',
  [sandbox.rosterReasonCandidateBears_(leftChange, { entry: renameEntry, role: 'self' }),
   sandbox.rosterReasonWords_(leftChange, { entry: renameEntry, role: 'self' }, {}, 'p')],
  [true, 'same person, now listed as Margaret Mariani; not a cancellation']);
check('an attendance correction still explains nothing about a line leaving',
  sandbox.rosterReasonCandidateBears_(leftChange,
    { entry: { kind: 'corrected', name: 'x', payload: { Attended: true } }, role: 'self' }), false);

if (failures) {
  console.log(`\n${failures} failure(s)`);
  process.exit(1);
}
console.log('\nall member merge checks passed');
