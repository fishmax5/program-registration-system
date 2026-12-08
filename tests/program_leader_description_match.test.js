// DESCRIPTION MATCHING — a leader the calendar description already names is
// added to an upcoming program they have no row for (Dec 2026: Rosie Pressman
// missed the 2027 T'ai Chi series at Ashbridge because the titles and the
// building changed, while every event still said "Instructor: Rosie Pressman").
//
// The lines that must hold: only a leader already on the tab, only a whole
// name after a word that says they lead it, only upcoming sessions, never a
// second row for the same leader and program, and the tick copies the
// leader's own choice instead of inventing one.
const vm = require('vm');

const src = require('./helpers/source').readSource();

let activeSpreadsheet = null;
const sandbox = {
  console: { log: () => {} },
  Utilities: { formatDate: d => d.toISOString(), sleep: () => {} },
  PropertiesService: {
    getScriptProperties: () => ({
      getProperty: () => null, setProperty: () => {}, setProperties: () => {}, deleteProperty: () => {}
    })
  },
  SpreadsheetApp: {
    getActiveSpreadsheet: () => activeSpreadsheet,
    getActive: () => activeSpreadsheet,
    newDataValidation: () => {
      const builder = {
        requireCheckbox: () => builder, requireValueInList: () => builder,
        setAllowInvalid: () => builder, build: () => ({})
      };
      return builder;
    },
    WrapStrategy: { OVERFLOW: 'overflow', CLIP: 'clip' },
    ProtectionType: { RANGE: 'range' }
  },
  FormApp: { ItemType: {} }, CalendarApp: {}, DriveApp: {}, HtmlService: {}, LockService: {},
  Session: { getScriptTimeZone: () => 'America/New_York', getEffectiveUser: () => ({ getEmail: () => 't@e.com' }) },
  ScriptApp: {}, MailApp: {}, DocumentApp: {}, UrlFetchApp: {}, Calendar: {}, CacheService: {}
};
vm.createContext(sandbox);
vm.runInContext(src + `
;this.proposeProgramLeaderRowsFromDescriptions = proposeProgramLeaderRowsFromDescriptions;
this.upcomingProgramDescriptions = upcomingProgramDescriptions;
this.descriptionNamesLeader_ = descriptionNamesLeader_;
this.leaderNamePattern_ = leaderNamePattern_;
this.proposeProgramLeaderRowsFromTitles = proposeProgramLeaderRowsFromTitles;
this.leaderProgramKey = leaderProgramKey;
this.LEADER_TITLE_MATCH_MAX_PROGRAMS = LEADER_TITLE_MATCH_MAX_PROGRAMS;
this.getIndexMap = getIndexMap;
this.HEADERS = HEADERS;
`, sandbox, { filename: 'program.gs' });

let failures = 0;
function check(name, actual, expected) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) { failures++; console.log(`FAIL ${name}\n  got      ${a}\n  expected ${e}`); }
  else console.log(`ok   ${name}`);
}

const headers = sandbox.HEADERS.Program_Leaders;
const map = sandbox.getIndexMap(headers);
const sessionMap = sandbox.getIndexMap(sandbox.HEADERS.All_Program_Sessions);

function leaderRow(name, email, program, location, notify, timing, phrases) {
  const row = new Array(headers.length).fill('');
  row[map['Leader_Name']] = name;
  row[map['Email']] = email;
  row[map['Program']] = program || '';
  row[map['Location']] = location || '';
  row[map['Notify_Roster_Changes']] = !!notify;
  row[map['Notify_Timing']] = timing || '';
  row[map['Title_Match']] = phrases || '';
  return row;
}
function session(date, title, location, description) {
  const row = new Array(sandbox.HEADERS.All_Program_Sessions.length).fill('');
  row[sessionMap['Event_Date']] = date;
  row[sessionMap['Clean_Title']] = title;
  row[sessionMap['Location']] = location;
  row[sessionMap['Event_Description']] = description;
  return row;
}
const named = (name, text) => sandbox.descriptionNamesLeader_(text, sandbox.leaderNamePattern_(name));

// --- what counts as naming a leader -------------------------------------------
check('"Instructor: Name" names them', named('Rosie Pressman', "Gentle T'ai Chi.\nInstructor: Rosie Pressman"), true);
check('"w/ Name" names them', named('Heather Turner', 'Free 20-minute consults w/ Heather Turner, Esq.'), true);
check('"w/ <role> Name" names them', named('Carla Pierini', 'Sewing w/ Fashion designer Carla Pierini'), true);
check('"Program Lead: Name." names them', named('Jane Shafter', 'Program Lead: Jane Shafter.\n\n[Club]'), true);
check('"Lead: Name" names them', named('Gerry Hebert', 'Lead: Gerry Hebert'), true);
check('"lead" inside another word does not', named('Gerry Hebert', 'Mislead Gerry Hebert'), false);
check('"With Name." names them', named('Gerry Hebert', 'Line dancing. With Gerry Hebert.'), true);
check('casing and spacing do not matter', named('Susan Munson', 'with   SUSAN munson'), true);
check('a curly apostrophe matches a straight one', named("Pat O'Neil", 'Led by Pat O’Neil'), true);
check('a name with no leading word does not', named('Rosie Pressman', 'Rosie Pressman is away this week.'), false);
check('...nor a leading word in an earlier sentence',
  named('Rosie Pressman', 'Bring water with you. Rosie Pressman is away.'), false);
check('a first name alone is never trusted', sandbox.leaderNamePattern_('Rosie'), null);
check('part of a longer name does not match', named('Ann Lee', 'Instructor: Joann Leeds'), false);

// --- only upcoming sessions -----------------------------------------------------
const programs = sandbox.upcomingProgramDescriptions([
  session(new Date('2027-01-04T15:00:00Z'), "Monday T'ai Chi (Winter)", 'Ashbridge', 'Instructor: Rosie Pressman'),
  session(new Date('2027-01-11T15:00:00Z'), "Monday T'ai Chi (Winter)", 'Ashbridge', 'Instructor: Rosie Pressman'),
  session(new Date('2026-03-02T15:00:00Z'), 'Old Class', 'Narberth', 'Instructor: Rosie Pressman')
], '2026-12-05');
check('past sessions are left out', Object.keys(programs).length, 1);
check('...and a repeated description is kept once, after the title',
  programs[Object.keys(programs)[0]].descriptions, ["Monday T'ai Chi (Winter)", 'Instructor: Rosie Pressman']);
const titled = sandbox.upcomingProgramDescriptions([
  session(new Date('2027-01-07T15:00:00Z'), 'Computer Tech Support with Kathy Williams', 'Ashbridge', '')
], '2026-12-05');
const kathyRows = [leaderRow('Kathy Williams', 'kathy@example.com', 'Computer Tech Support w/ Kathy Williams',
  'Ashbridge', true, 'At each registration')];
check('a title that names the leader is enough, with no description',
  sandbox.proposeProgramLeaderRowsFromDescriptions(kathyRows, map, titled).rows.map(r => r[map['Program']]),
  ['Computer Tech Support with Kathy Williams']);

// --- the matcher ------------------------------------------------------------------
const rows = [
  leaderRow('Rosie Pressman', 'rosie@example.com', "Friday T'ai Chi", 'Ashbridge', true, 'The Monday before each date'),
  leaderRow('Rosie Pressman', '', "Monday T'ai Chi", 'Ashbridge', true, 'The Monday before each date'),
  leaderRow('Rosie Pressman', '', 'Something', 'Narberth', true, 'At each registration'),
  leaderRow('Heather Turner', 'heather@example.com', 'Low Cost Wills', 'Narberth', false, ''),
  leaderRow('Nobody Mailable', '', 'X', 'Ashbridge', true, 'At each registration')
];
const live = {};
function program(title, location, description) {
  live[sandbox.leaderProgramKey(title, location)] = { title, location, descriptions: [description] };
}
program("Monday T'ai Chi (Winter)", 'Ashbridge', 'Instructor: Rosie Pressman');
program("Friday T'ai Chi", 'Ashbridge', 'Instructor: Rosie Pressman');           // has a row already
program('Low Cost Wills', 'Ashbridge', 'Free consults w/ Heather Turner');
program('Book Club', 'Ashbridge', 'Instructor: Nobody Mailable');                 // no address to add
program('Chair Yoga', 'Ashbridge', 'Rosie Pressman recommends this class.');     // no leading word

const result = sandbox.proposeProgramLeaderRowsFromDescriptions(rows, map, live);
const added = result.rows.map(r => `${r[map['Leader_Name']]} | ${r[map['Program']]} | ${r[map['Location']]}`);
check('adds exactly the programs the calendar names a mailable leader on', added.sort(), [
  "Heather Turner | Low Cost Wills | Ashbridge",
  "Rosie Pressman | Monday T'ai Chi (Winter) | Ashbridge"
]);
const rosie = result.rows.find(r => r[map['Leader_Name']] === 'Rosie Pressman');
check("the leader's address is carried over", rosie[map['Email']], 'rosie@example.com');
check('a leader with the tick on elsewhere gets it on here', rosie[map['Notify_Roster_Changes']], true);
check('...with the timing they use most', rosie[map['Notify_Timing']], 'The Monday before each date');
check('the row says where it came from and how to refuse it',
  /^Added from the calendar: .*clear Email/.test(rosie[map['Staff_Notes']]), true);
const heather = result.rows.find(r => r[map['Leader_Name']] === 'Heather Turner');
check('a leader who never asked for mail is added with mail off', heather[map['Notify_Roster_Changes']], false);
check('...and no timing', heather[map['Notify_Timing']], '');
check('one admin line per added row', result.reports.length, 2);

// A row for the same leader and program — even one with the address cleared
// to refuse it — stops the add for good.
const refused = rows.concat([leaderRow('rosie  pressman', '', "Monday T'ai Chi (Winter)", 'Ashbridge', false, '')]);
check('an existing row for the leader and program is an answer',
  sandbox.proposeProgramLeaderRowsFromDescriptions(refused, map, live).rows
    .filter(r => r[map['Leader_Name']] === 'Rosie Pressman').length, 0);

// The calendar's answer comes first, so a Title_Match guess is not proposed beside it.
const withPhrase = rows.concat([leaderRow('Someone Else', 'else@example.com', '', '', false, '', "t'ai chi")]);
const first = sandbox.proposeProgramLeaderRowsFromDescriptions(withPhrase, map, live).rows;
const known = {};
Object.keys(live).forEach(k => { known[k] = { title: live[k].title, location: live[k].location }; });
const guesses = sandbox.proposeProgramLeaderRowsFromTitles(withPhrase.concat(first), map, known).rows
  .map(r => r[map['Program']]);
check('a Title_Match guess is not proposed on a program the calendar answered',
  guesses.indexOf("Monday T'ai Chi (Winter)"), -1);

// --- the runaway guard -------------------------------------------------------------
const many = {};
for (let i = 0; i <= sandbox.LEADER_TITLE_MATCH_MAX_PROGRAMS; i++) {
  many[sandbox.leaderProgramKey(`Class ${i}`, 'Ashbridge')] =
    { title: `Class ${i}`, location: 'Ashbridge', descriptions: ['Instructor: Heather Turner'] };
}
const runaway = sandbox.proposeProgramLeaderRowsFromDescriptions(rows, map, many);
check('a name on more programs than the cap adds none', runaway.rows.length, 0);
check('...and says so', runaway.reports.length, 1);

console.log(failures === 0 ? '\nAll description-match tests passed.' : `\n${failures} failure(s).`);
process.exit(failures === 0 ? 0 : 1);
