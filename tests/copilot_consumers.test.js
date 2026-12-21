// WHAT COPILOT KNOWS ABOUT EACH PERSON (99zzw).
//
// Pinned here:
//
//   THE CELLS. CoPilot writes dates as the text =DATEVALUE("07/28/2022") and
//   pads zip codes to fifty characters; both must come out clean, and a value
//   the loader does not understand must come out unchanged.
//
//   THE HEADING ROW is found, not assumed: CoPilot puts title lines above it.
//
//   THE MATCH. Name first, then email, then phone — and a key two roll rows
//   share matches NOBODY. Couples share a phone and an email here; a guess on
//   a shared key is how one person's demographics land on another's row.
//
//   NOTHING ELSE MOVES. The loader's only writer is its own tab.
const vm = require('vm');
const fs = require('fs');
const path = require('path');
const src = require('./helpers/source').readSource();

const sandbox = {
  console: { log: () => {} },
  Utilities: {
    formatDate: (d, tz, fmt) => d.toISOString().slice(0, 10),
    sleep: () => {}
  },
  PropertiesService: { getScriptProperties: () => ({ getProperty: () => null, setProperty: () => {} }) },
  SpreadsheetApp: { getActiveSpreadsheet: () => null, getActive: () => null },
  FormApp: { ItemType: {} }, CalendarApp: {}, DriveApp: {}, HtmlService: {}, LockService: {},
  Session: { getScriptTimeZone: () => 'America/New_York', getEffectiveUser: () => ({ getEmail: () => 't@e.com' }) },
  ScriptApp: {}, MailApp: {}, DocumentApp: {}, UrlFetchApp: {}, Calendar: {}
};
vm.createContext(sandbox);
vm.runInContext(src + `
;this.copilotCellText_ = copilotCellText_;
this.copilotFindHeaderRow_ = copilotFindHeaderRow_;
this.copilotRecordsFromGrid_ = copilotRecordsFromGrid_;
this.copilotMatchToRoll_ = copilotMatchToRoll_;
this.copilotConsumerRows_ = copilotConsumerRows_;
this.copilotLoadSummary_ = copilotLoadSummary_;
this.copilotSummaryMessage_ = copilotSummaryMessage_;
this.buildCoPilotImportHtml = buildCoPilotImportHtml;
this.HEADERS = HEADERS;
this.SHEET_NAMES = SHEET_NAMES;
this.getIndexMap = getIndexMap;
`, sandbox, { filename: 'program.gs' });

const {
  copilotCellText_, copilotFindHeaderRow_, copilotRecordsFromGrid_, copilotMatchToRoll_,
  copilotConsumerRows_, copilotLoadSummary_, copilotSummaryMessage_, buildCoPilotImportHtml,
  HEADERS, SHEET_NAMES, getIndexMap
} = sandbox;

let failures = 0;
function check(name, actual, expected) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) { failures++; console.log(`FAIL ${name}\n  got      ${a}\n  expected ${e}`); }
  else console.log(`ok   ${name}`);
}

// --- THE CELLS ---------------------------------------------------------------
check('DATEVALUE text becomes yyyy-MM-dd', copilotCellText_('=DATEVALUE("07/28/2022")'), '2022-07-28');
check('single-digit month and day are padded', copilotCellText_('=DATEVALUE("1/5/2014")'), '2014-01-05');
check('a Date object becomes yyyy-MM-dd', copilotCellText_(new Date('2026-12-17T12:00:00Z')), '2026-12-17');
check('a padded zip code is trimmed', copilotCellText_('19010                                             '), '19010');
check('n/a is kept as written', copilotCellText_('n/a'), 'n/a');
check('null is blank', copilotCellText_(null), '');

// --- THE HEADING ROW ---------------------------------------------------------
const H = ['Card ID', 'Last Name', 'First Name', 'Aka Name', 'Date Registered', 'Race', 'Zip Code',
  'Phone Number', 'Primary Phone', 'Email Address', 'Is Active', 'Deceased', 'Household Income',
  'Client ID', 'Date of Most Recent Service'];
const row = vals => H.map(h => (vals[h] === undefined ? '' : vals[h]));
const grid = [
  ['Copilot', '', '', '12/21/2026 11:28:55 AM'],
  ['Consumer Listing Report'],
  ['New Horizons Senior Center'],
  H,
  row({ 'Last Name': 'Smith', 'First Name': 'Jane', 'Card ID': 'X1', 'Zip Code': '19072      ',
    'Phone Number': '(610)555-0100', 'Date of Most Recent Service': '=DATEVALUE("12/17/2026")',
    'Household Income': 'Over $71,400', 'Is Active': 'True', 'Deceased': 'False' }),
  row({ 'Last Name': 'Jones', 'First Name': 'Robert', 'Primary Phone': '610 555 0199',
    'Email Address': 'BOB@example.com', 'Deceased': 'True' }),
  row({ 'Last Name': 'Lee', 'First Name': 'Ann', 'Aka Name': 'Annie', 'Card ID': 'X3, X4' }),
  row({ 'Last Name': 'Park', 'First Name': 'Sam', 'Phone Number': '6105550111' }),
  row({ 'Last Name': 'Nobody', 'First Name': 'Here' }),
  row({})
];
check('heading row found below CoPilot\'s title lines', copilotFindHeaderRow_(grid), 3);
check('no heading row in the wrong report', copilotFindHeaderRow_([['Activity'], ['Lunch']]), -1);

const parsed = copilotRecordsFromGrid_(grid);
check('blank rows are not people', parsed.records.length, 5);
check('date read through DATEVALUE', parsed.records[0].Last_Service, '2026-12-17');
check('zip trimmed', parsed.records[0].Zip_Code, '19072');
check('income kept exactly as CoPilot wrote it', parsed.records[0].Household_Income, 'Over $71,400');
check('Phone falls back to Primary Phone', parsed.records[1].Phone, '610 555 0199');
check('several card IDs kept as one cell', parsed.records[2].Card_ID, 'X3, X4');
check('fields CoPilot did not send are reported missing', parsed.missing.indexOf('Birthdate') !== -1, true);

// --- THE MATCH ---------------------------------------------------------------
const rollMap = getIndexMap(HEADERS.Member_Roll);
const rollRow = vals => HEADERS.Member_Roll.map(h => (vals[h] === undefined ? '' : vals[h]));
const roll = [
  rollRow({ Name: 'Jane Smith', First_Name: 'Jane', Last_Name: 'Smith' }),
  rollRow({ Name: 'Bob Jones', First_Name: 'Bob', Last_Name: 'Jones', Email: 'bob@example.com' }),
  rollRow({ Name: 'Annie Lee', First_Name: 'Annie', Last_Name: 'Lee' }),
  // A couple on one phone: the phone must match neither of them.
  rollRow({ Name: 'Sam Parks', First_Name: 'Sam', Last_Name: 'Parks', Phone: '610-555-0111' }),
  rollRow({ Name: 'Kim Parks', First_Name: 'Kim', Last_Name: 'Parks', Phone: '(610) 555-0111' }),
  rollRow({ Name: 'Pat Roe', First_Name: 'Pat', Last_Name: 'Roe' })
];
const matches = copilotMatchToRoll_(parsed.records, roll);
check('name match', matches[0], { rollName: 'Jane Smith', how: 'Name' });
check('email match is case-blind', matches[1], { rollName: 'Bob Jones', how: 'Email' });
check('Aka name matches the roll\'s spelling', matches[2], { rollName: 'Annie Lee', how: 'Name' });
check('a phone two roll rows share matches nobody', matches[3], { rollName: '', how: '' });
check('not on the roll', matches[4], { rollName: '', how: '' });

const twoJanes = roll.concat([rollRow({ Name: 'Jane Smith ', First_Name: 'Jane', Last_Name: 'Smith', Display_Name: 'Jane Smith' })]);
check('one name on two roll rows still matches when it is the SAME roll name',
  copilotMatchToRoll_([parsed.records[0]], twoJanes)[0].how, 'Name');
const reallyTwo = roll.concat([rollRow({ Name: 'Jane B Smith', Display_Name: 'Jane Smith' })]);
check('one name on two different roll people matches nobody',
  copilotMatchToRoll_([parsed.records[0]], reallyTwo)[0], { rollName: '', how: '' });

// --- THE TAB -----------------------------------------------------------------
const rows = copilotConsumerRows_(parsed.records, matches, '2026-12-21 13:30');
const col = getIndexMap(HEADERS.CoPilot_Consumers);
check('one row per person', rows.length, 5);
check('rows sorted by last name', rows.map(r => r[col['Last_Name']]), ['Jones', 'Lee', 'Nobody', 'Park', 'Smith']);
check('roll name carried onto the row', rows[4][col['Roll_Name']], 'Jane Smith');
check('how it matched carried onto the row', rows[0][col['Roll_Match']], 'Email');
check('every row says when it was loaded', rows.every(r => r[col['Loaded_On']] === '2026-12-21 13:30'), true);
check('row width is the header width', rows.every(r => r.length === HEADERS.CoPilot_Consumers.length), true);
check('the tab has its own name', SHEET_NAMES.COPILOT_CONSUMERS, 'CoPilot_Consumers');

const summary = copilotLoadSummary_(parsed.records, matches, roll.length);
check('summary counts', {
  people: summary.people, matched: summary.matched, byName: summary.byName, byEmail: summary.byEmail,
  byPhone: summary.byPhone, notMatched: summary.notMatched, rollNotInCopilot: summary.rollNotInCopilot,
  noCardId: summary.noCardId, deceased: summary.deceased
}, { people: 5, matched: 3, byName: 2, byEmail: 1, byPhone: 0, notMatched: 2, rollNotInCopilot: 3,
  noCardId: 3, deceased: 1 });
check('message names the people without a Card ID',
  /3 have no CoPilot Card ID/.test(copilotSummaryMessage_(summary)), true);

// --- NOTHING ELSE MOVES ------------------------------------------------------
// The file's only sheet writes are on its own tab: no other SHEET_NAMES key and
// no Member_Roll writer appears in it.
const file = fs.readFileSync(path.join(__dirname, '..', '99zzw_copilot_consumers.gs'), 'utf8');
check('never writes Member_Roll', /writeMemberRollTab|applyMemberNameCorrection/.test(file), false);
check('reads only the roll and its own tab',
  (file.match(/SHEET_NAMES\.[A-Z_]+/g) || []).filter((v, i, a) => a.indexOf(v) === i).sort(),
  ['SHEET_NAMES.COPILOT_CONSUMERS', 'SHEET_NAMES.MEMBER_ROLL']);
check('the temporary copy is removed in a finally', /finally\s*\{[\s\S]*Drive\.Files\.remove/.test(file), true);
check('the dialog interpolates nothing', /\$\{/.test(buildCoPilotImportHtml()), false);

if (failures) { console.log(`\n${failures} FAILURE(S)`); process.exit(1); }
console.log('\nall passed');
