// FORM BUNDLES (section 99zzw) — several programs, one sign-up form a month,
// and a bundle club whose members are booked on the days they pick.
//
//   A program joins a bundle by whole words in its title, at the rule's
//   building only ("Heart 2 Heart" is not an art program).
//   A form is adopted only when every upcoming date on it is in the bucket.
//   Bundled rows are upcoming, have a form, and are not appointments,
//   no-registration, shared or lunch.
//   A bundle club form is a club form for THAT club, and asks "which days?".
//   Days parse forgivingly; nothing recognisable means every day.
//   A hand-typed Club_Members row keys from its Club and Location.
//   On a bundle form, the one title no longer on the calendar is the rename.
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

const store = {};
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September',
  'October', 'November', 'December'];
const sandbox = {
  console: { log: () => {} },
  Utilities: { getUuid: () => 'uuid-1', sleep: () => {},
    formatDate: (d, tz, fmt) => (/MMMM/.test(fmt || '') ? `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}` : d.toISOString().slice(0, 10)) },
  PropertiesService: {
    getScriptProperties: () => ({ getProperty: k => store[k] || null, setProperty: (k, v) => { store[k] = v; }, deleteProperty: k => { delete store[k]; } }),
    getDocumentProperties: () => ({ getProperty: k => store[k] || null, setProperty: (k, v) => { store[k] = v; }, deleteProperty: k => { delete store[k]; } })
  },
  SpreadsheetApp: { getActiveSpreadsheet: () => null, getActive: () => null, getUi: () => { throw new Error('no ui'); } },
  FormApp: { ItemType: {} }, CalendarApp: {}, DriveApp: {}, HtmlService: {}, LockService: {},
  Session: { getScriptTimeZone: () => 'America/New_York', getEffectiveUser: () => ({ getEmail: () => '' }) },
  ScriptApp: {}, MailApp: {}, DocumentApp: {}, UrlFetchApp: {}, Calendar: {}, MimeType: {}
};
vm.createContext(sandbox);
vm.runInContext(src + `
;this.HEADERS = HEADERS;
this.getIndexMap = getIndexMap;
this.parseFormBundleRules_ = parseFormBundleRules_;
this.formBundleFor = formBundleFor;
this.formBundleWordMatches_ = formBundleWordMatches_;
this.chooseAdoptableBundleForm_ = chooseAdoptableBundleForm_;
this.bundledSessionRows_ = bundledSessionRows_;
this.formBundleKey_ = formBundleKey_;
this.parseClubMemberDays = parseClubMemberDays;
this.clubMemberRowKey_ = clubMemberRowKey_;
this.bundleFormRenameTitle_ = bundleFormRenameTitle_;
this.applyFormBundleClubToContext_ = applyFormBundleClubToContext_;
this.formBundleQuestionSpecs_ = formBundleQuestionSpecs_;
this.questionsForFormContext = questionsForFormContext;
this.formBundleForGroup_ = formBundleForGroup_;
this.formBundleClubKeyForSession_ = formBundleClubKeyForSession_;
this.formBundleClubForForm_ = formBundleClubForForm_;
this.FORM_BUNDLE_SEED_ROWS = FORM_BUNDLE_SEED_ROWS;
this.setRules = function (rules) { __formBundleRulesCache = rules; };
this.setRegistry = function (reg) { __formBundleRegistryCache = reg; };
this.noSharedForms = function () { try { __sharedFormIdSetCache = new Set(); } catch (e) {} };
`, sandbox);

const B = sandbox.HEADERS.Form_Bundles;
const ASH = '1073e5cc279f84bff722d0b03695b38011d845e6230e2f704adab49d31c3d652@group.calendar.google.com';

console.log('the tab');
check('seed rows fit the headers', sandbox.FORM_BUNDLE_SEED_ROWS.every(r => r.length === B.length - 1 || r.length === B.length), true);
const rules = sandbox.parseFormBundleRules_(sandbox.FORM_BUNDLE_SEED_ROWS.map(r => {
  const row = new Array(B.length).fill('');
  ['Bundle', 'Location', 'Title_Contains', 'Club_Name', 'Active', 'Notes'].forEach((h, i) => { row[B.indexOf(h)] = r[i]; });
  return row;
}), B);
check('the seed is one Art bundle with a club', rules.map(r => [r.name, r.location, r.clubName]), [['Art Programs', 'Ashbridge', 'Art Club']]);
const off = new Array(B.length).fill('');
off[B.indexOf('Bundle')] = 'Off'; off[B.indexOf('Title_Contains')] = 'x'; off[B.indexOf('Active')] = false;
check('an unticked row is no rule', sandbox.parseFormBundleRules_([off], B).length, 0);

console.log('which programs are in it');
const bundleOf = (t, l) => { const r = sandbox.formBundleFor(t, l, rules); return r ? r.name : null; };
check('a Friday workshop', bundleOf('Art Workshop: Monoprints with Edna Santiago (Art Sisters)*', 'Ashbridge'), 'Art Programs');
check('lower-case "Art workshop"', bundleOf('Art workshop: Sketch Club with Reda Scher (Art Sisters)', 'Ashbridge'), 'Art Programs');
check('a topic Monday', bundleOf('Art Inspiration with Jane Shafter topic: Still LIfe', 'Ashbridge'), 'Art Programs');
check('watercolor', bundleOf('Watercolor Class with Carol Kardon*', 'Ashbridge'), 'Art Programs');
check('not at another building', bundleOf('Art Workshop - Zentangle', 'Narberth'), null);
check('"Heart 2 Heart" is not art', bundleOf('Heart 2 Heart Conversation Group', 'Ashbridge'), null);
check('whole words only', sandbox.formBundleWordMatches_('Smart Phones', 'art'), false);

console.log('bundled rows and adoption');
const S = sandbox.HEADERS.All_Program_Sessions;
const map = sandbox.getIndexMap(S);
function srow(date, title, formId, eventId, extra) {
  const row = new Array(S.length).fill('');
  row[map['Event_Date']] = new Date(date);
  row[map['Clean_Title']] = title;
  row[map['Location']] = 'Ashbridge';
  row[map['Calendar_Source']] = ASH;
  row[map['Form_ID']] = formId;
  row[map['Event_ID']] = eventId;
  Object.keys(extra || {}).forEach(k => { row[map[k]] = extra[k]; });
  return row;
}
sandbox.noSharedForms();
const rows = [
  srow('2027-01-04T18:00:00Z', 'Art Inspiration with Jane Shafter topic: Still LIfe', 'monForm', 'e1', { Club: true }),
  srow('2027-01-08T18:00:00Z', 'Art workshop: Sketch Club with Reda Scher (Art Sisters)', 'sketchForm', 'e2'),
  srow('2027-01-15T18:00:00Z', 'Art Workshop - Zentangle', 'zenForm', 'e3'),
  srow('2027-01-11T18:00:00Z', 'Art Inspiration with Jane Shafter topic: Mixed Media', 'monForm', 'e4', { Club: true }),
  srow('2027-02-01T18:00:00Z', 'Art Inspiration with Jane Shafter', 'febClub', 'e5', { Club: true }),
  srow('2027-01-12T15:00:00Z', 'Medicare Counseling', 'medForm', 'e6', { Personalized_Assistance: true }),
  srow('2026-12-04T18:00:00Z', 'Sketch Club- Contour Drawing with Reda Scher', 'oldForm', 'e7'),
  srow('2027-01-20T18:00:00Z', 'Chess Instruction', 'chessForm', 'e8')
];
const entries = sandbox.bundledSessionRows_(rows, map, rules, '2026-12-21');
check('upcoming art rows only', entries.map(e => e.eventId), ['e1', 'e2', 'e3', 'e4', 'e5']);
const janKey = entries.find(e => e.eventId === 'e1').key; // getMonthLabel's own spelling
const jan = entries.filter(e => e.key === janKey);
check('January is one bucket of four', jan.length, 4);
const byForm = { monForm: ['e1', 'e4'], sketchForm: ['e2'], zenForm: ['e3'], febClub: ['e5', 'e9'] };
check('adopts the form holding the most of the month',
  sandbox.chooseAdoptableBundleForm_(jan, byForm, new Set(jan.map(e => e.eventId))), 'monForm');
check('never a form that also holds another month',
  sandbox.chooseAdoptableBundleForm_(entries.filter(e => e.eventId === 'e5'), byForm, new Set(['e5'])), '');
check('a hand-combined form wins once it holds them all',
  sandbox.chooseAdoptableBundleForm_(jan.map(e => Object.assign({}, e, { formId: 'sketchForm' })),
    { sketchForm: ['e1', 'e2', 'e3', 'e4'] }, new Set(['e1', 'e2', 'e3', 'e4'])), 'sketchForm');

console.log('groups');
sandbox.setRules(rules);
check('a bundled group', !!sandbox.formBundleForGroup_({ cleanTitle: 'Art Workshop - Zentangle', calendarId: ASH, locations: ['Ashbridge'] }), true);
check('never an appointment group', sandbox.formBundleForGroup_({ cleanTitle: 'Art Workshop - Zentangle', calendarId: ASH, locations: ['Ashbridge'], isAssistance: true }), null);
check('never an all-locations group', sandbox.formBundleForGroup_({ cleanTitle: 'Art Workshop - Zentangle', calendarId: null, isShared: true, locations: ['Ashbridge'] }), null);

console.log('the club');
check('a bundled session is also filed under the club',
  sandbox.formBundleClubKeyForSession_('Art Workshop - Zentangle', 'Ashbridge'), 'ashbridge::art club');
check('a session in no bundle is not', sandbox.formBundleClubKeyForSession_('Chess Instruction', 'Ashbridge'), '');
const days = s => { const set = sandbox.parseClubMemberDays(s); return set ? Array.from(set).sort() : null; };
check('"Mondays, Fridays"', days('Mondays, Fridays'), [1, 5]);
check('"tues/thurs"', days('tues/thurs'), [2, 4]);
check('"Mon and Wed"', days('Mon and Wed'), [1, 3]);
check('a checkbox answer', days(['Mondays', 'Wednesdays']), [1, 3]);
check('blank is every day', days(''), null);
check('nonsense is every day, never no day', days('whenever'), null);
const C = sandbox.HEADERS.Club_Members;
const cmap = sandbox.getIndexMap(C);
check('Club_Members has a Days column', C.indexOf('Days') > -1, true);
const typed = new Array(C.length).fill('');
typed[cmap['Club']] = 'Art Club'; typed[cmap['Location']] = 'Ashbridge'; typed[cmap['Name']] = 'Ada';
check('a hand-typed row keys from Club and Location', sandbox.clubMemberRowKey_(typed, cmap), 'ashbridge::art club');
typed[cmap['Club_Key']] = 'ashbridge::art inspiration with jane shafter';
check('a stored key is kept', sandbox.clubMemberRowKey_(typed, cmap), 'ashbridge::art inspiration with jane shafter');

sandbox.setRegistry({ forms: { [janKey]: 'bundleJan' }, dirty: [] });
const club = sandbox.formBundleClubForForm_('bundleJan');
check('the bundle form knows its club', club && [club.clubName, club.clubKey, club.location], ['Art Club', 'ashbridge::art club', 'Ashbridge']);
check('another form has none', sandbox.formBundleClubForForm_('sketchForm'), null);
const ctx = sandbox.applyFormBundleClubToContext_({ formId: 'bundleJan', isClub: false, programTitle: '', bundleClub: club, titles: ['A', 'B'], locations: ['Ashbridge'] });
check('a bundle club form is a club form for that club', [ctx.isClub, ctx.programTitle], [true, 'Art Club']);
const specs = sandbox.formBundleQuestionSpecs_(ctx);
check('it asks which days', specs.map(s => [s.kind, s.title, s.choices.length]),
  [['CHECKBOX', 'Art Club: which days should we sign you up for?', 5]]);
check('the days question rides on the form\'s questions',
  sandbox.questionsForFormContext([], ctx).map(s => s.title), ['Art Club: which days should we sign you up for?']);
check('an ordinary form gets no extra question',
  sandbox.questionsForFormContext([], { formId: 'x', titles: ['Chess Instruction'], locations: ['Ashbridge'] }).length, 0);

console.log('renames on a bundle form');
check('the one title gone from the calendar',
  sandbox.bundleFormRenameTitle_(new Set(['A', 'B', 'C']), t => t !== 'B'), 'B');
check('two gone is no rename', sandbox.bundleFormRenameTitle_(new Set(['A', 'B', 'C']), t => t === 'A'), '');

if (failures) {
  console.log(`\n${failures} failure(s)`);
  process.exit(1);
}
console.log('\nall passed');
