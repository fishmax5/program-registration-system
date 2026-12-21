// A "topic: …" ENDING IS NOT THE PROGRAM'S NAME (Dec 2026).
//
//   "Art Inspiration with Jane Shafter topic: Still Life" files under the
//   club "Art Inspiration with Jane Shafter": same Club_Key, so its standing
//   members are booked; same program key, so Program_Settings and the leader
//   roster find it. The full title is left alone everywhere else.
//
//   A title with no topic, or with "topic" in it without the colon, keys
//   exactly as before — no stored Club_Key moves.
const vm = require('vm');
const src = require('./helpers/source').readSource();

let failures = 0;
function check(name, actual, expected) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a === e) {
    console.log(`  ok   ${name}`);
  } else {
    failures++;
    console.log(`  FAIL ${name}\n       expected ${e}\n       got      ${a}`);
  }
}

const sandbox = {
  console: { log: () => {} },
  Utilities: { getUuid: () => 'uuid-1', sleep: () => {}, formatDate: d => d.toISOString().slice(0, 10) },
  PropertiesService: { getScriptProperties: () => ({ getProperty: () => null, setProperty: () => {}, deleteProperty: () => {} }) },
  SpreadsheetApp: { getActiveSpreadsheet: () => null, getActive: () => null, getUi: () => { throw new Error('no ui'); } },
  FormApp: { ItemType: {} }, CalendarApp: {}, DriveApp: {}, HtmlService: {}, LockService: {},
  Session: { getScriptTimeZone: () => 'America/New_York', getEffectiveUser: () => ({ getEmail: () => '' }) },
  ScriptApp: {}, MailApp: {}, DocumentApp: {}, UrlFetchApp: {}, Calendar: {}, MimeType: {}
};
vm.createContext(sandbox);
vm.runInContext(src + `
;this.HEADERS = HEADERS;
this.stripProgramTopicSuffix = stripProgramTopicSuffix;
this.computeClubKey = computeClubKey;
this.canonicalProgramTitle = canonicalProgramTitle;
this.isCancelledProgramTitle = isCancelledProgramTitle;
this.leaderProgramKey = leaderProgramKey;
this.buildProgramAliasIndex = buildProgramAliasIndex;
this.sessionRegistryEntry_ = sessionRegistryEntry_;
this.getIndexMap = getIndexMap;
this.noAliases = function () { __programAliasIndex = { aliases: {}, ambiguous: [] }; };
this.useAliasRows = function (rows) {
  __programAliasIndex = buildProgramAliasIndex(rows, HEADERS.Program_Settings);
};
`, sandbox);
sandbox.noAliases();

const club = 'Art Inspiration with Jane Shafter';

console.log('stripProgramTopicSuffix');
check('a plain " topic: X" ending comes off',
  sandbox.stripProgramTopicSuffix('Art Inspiration with Jane Shafter topic: Still LIfe'), club);
check('a double space before it',
  sandbox.stripProgramTopicSuffix('Art Inspiration with Jane Shafter  topic: Create Pattern and Design'), club);
check('joined with " - "',
  sandbox.stripProgramTopicSuffix('Art Inspiration with Jane Shafter - Topic: Mixed Media'), club);
check('joined with a colon',
  sandbox.stripProgramTopicSuffix('Art Inspiration with Jane Shafter: topic: Mixed Media'), club);
check('a title with no topic is unchanged', sandbox.stripProgramTopicSuffix(club), club);
check('"topic*" with no colon is left alone (an existing alias spelling)',
  sandbox.stripProgramTopicSuffix('Watercolor Class: topic* w/Carol Kardon'), 'Watercolor Class: topic* w/Carol Kardon');
check('"Topics" is not "topic:"',
  sandbox.stripProgramTopicSuffix('Book Club Topics: Spring'), 'Book Club Topics: Spring');
check('a title that is nothing but a topic comes back whole',
  sandbox.stripProgramTopicSuffix('Topic: Still Life'), 'Topic: Still Life');
check('blank stays blank', sandbox.stripProgramTopicSuffix(''), '');

console.log('computeClubKey');
check('a topic date keys onto the club roster',
  sandbox.computeClubKey('Art Inspiration with Jane Shafter topic: Mixed Media', 'Ashbridge', false),
  'ashbridge::art inspiration with jane shafter');
check('the club title itself keys exactly as before',
  sandbox.computeClubKey(club, 'Ashbridge', false), 'ashbridge::art inspiration with jane shafter');
check('an untouched title keys exactly as before',
  sandbox.computeClubKey('Art workshop: Sketch Club with Reda Scher (Art Sisters)', 'Ashbridge', false),
  'ashbridge::art workshop: sketch club with reda scher (art sisters)');

console.log('canonicalProgramTitle / leaderProgramKey');
check('a topic date files under the program',
  sandbox.canonicalProgramTitle('Art Inspiration with Jane Shafter topic: Still LIfe', 'Ashbridge'), club);
check('the leader roster key ignores the topic',
  sandbox.leaderProgramKey('Art Inspiration with Jane Shafter topic: Still LIfe', 'Ashbridge'),
  sandbox.leaderProgramKey(club, 'Ashbridge'));
check('a topic is not a cancellation',
  sandbox.isCancelledProgramTitle('Art Inspiration with Jane Shafter topic: Still LIfe'), false);
check('a cancelled topic date still files under the program',
  sandbox.canonicalProgramTitle('CANCELLED: Art Inspiration with Jane Shafter topic: Still LIfe', 'Ashbridge'), club);

const settingsHeaders = sandbox.HEADERS.Program_Settings;
const srow = new Array(settingsHeaders.length).fill('');
srow[settingsHeaders.indexOf('Event')] = 'Ashbridge Art in Nature Club';
srow[settingsHeaders.indexOf('Location')] = 'Ashbridge';
srow[settingsHeaders.indexOf('Also_Known_As')] = club;
sandbox.useAliasRows([srow]);
check('the topic comes off BEFORE the alias is looked up',
  sandbox.canonicalProgramTitle('Art Inspiration with Jane Shafter topic: Still LIfe', 'Ashbridge'),
  'Ashbridge Art in Nature Club');
sandbox.noAliases();

console.log('sessionRegistryEntry_ (what the club catch-up matches on)');
const headers = sandbox.HEADERS.All_Program_Sessions;
const map = sandbox.getIndexMap(headers);
const row = new Array(headers.length).fill('');
row[map['Clean_Title']] = 'Art Inspiration with Jane Shafter topic: Still LIfe';
row[map['Location']] = 'Ashbridge';
row[map['Club']] = true;
row[map['Event_ID']] = 'abc123';
const entry = sandbox.sessionRegistryEntry_(row, map, 'form-1', new Date('2027-01-04T18:00:00Z'), new Set());
check('clubKey is the club roster key', entry.clubKey, 'ashbridge::art inspiration with jane shafter');
check('programKey is the club roster key', entry.programKey, 'ashbridge::art inspiration with jane shafter');
check('cleanTitle keeps the topic', entry.cleanTitle, 'Art Inspiration with Jane Shafter topic: Still LIfe');

if (failures) {
  console.log(`\n${failures} failure(s)`);
  process.exit(1);
}
console.log('\nall passed');
