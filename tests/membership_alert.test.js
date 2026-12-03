// MEMBERSHIP APPLICATION ALERT (99zt) and parseDriveFolderId_ (82c).
const vm = require('vm');
const assert = require('assert');
const src = require('./helpers/source').readSource();
const sandbox = {
  console: { log: () => {} },
  Utilities: { formatDate: d => d.toISOString(), sleep: () => {}, getUuid: () => 'u' },
  PropertiesService: { getScriptProperties: () => ({ getProperty: () => null, setProperty: () => {} }) },
  SpreadsheetApp: { getActiveSpreadsheet: () => null, getActive: () => null },
  FormApp: { ItemType: {} }, CalendarApp: {}, DriveApp: {}, HtmlService: {}, LockService: {},
  Session: { getScriptTimeZone: () => 'America/New_York', getEffectiveUser: () => ({ getEmail: () => 't@e.com' }) },
  ScriptApp: {}, MailApp: {}, DocumentApp: {}, UrlFetchApp: {}, Calendar: {}
};
vm.createContext(sandbox);
vm.runInContext(src + `
;this.build = buildMembershipApplicationEmail_; this.parseId = parseDriveFolderId_;
this.applicant = membershipApplicantFromAnswers_; this.apply = applyMembershipApplicantsToRollRows_;
this.headers = HEADERS.Member_Roll; this.indexMap = getIndexMap;`, sandbox);

const item = (t, r) => ({ getItem: () => ({ getTitle: () => t }), getResponse: () => r });
const out = sandbox.build({ getItemResponses: () => [
  item('Full Name', 'Ann <b>Lee</b>'), item('Interests', ['Yoga', 'Bridge']), item('Phone', '')
] }, 'https://docs.google.com/spreadsheets/d/x/edit');
assert.strictEqual(out.subject, 'New membership application — Ann <b>Lee</b>');
assert(out.html.includes('Ann &lt;b&gt;Lee&lt;/b&gt;'), 'answers are escaped');
assert(out.text.includes('Yoga, Bridge') && out.text.includes('All applications: https://docs.google.com'));
assert(out.html.includes('href="https://docs.google.com/spreadsheets/d/x/edit"'));
console.log('ok   email carries every answer, escaped, with the sheet link');

assert.strictEqual(sandbox.parseId('https://drive.google.com/drive/folders/1Tk838L2VDVIRB7_pr40oIDm0ArleqQh_'), '1Tk838L2VDVIRB7_pr40oIDm0ArleqQh_');
assert.strictEqual(sandbox.parseId('not a folder'), '');
console.log('ok   folder links parse');
// 99zt-b: the applicant onto the member roll.
const qa = (q, a) => ({ question: q, answer: a });
const form = [
  qa('First Name', 'Lynne'), qa('Middle Initial', 'R'), qa('Last Name', 'Loukissas '),
  qa('Preferred Phone Number', '610 555 0100'), qa('Preferred Email Address', 'lynne@example.com'),
  qa('Emergency Contact Name + Relation:', 'Randy Loukissas, husband'),
  qa('Emergency Contact Phone(s):', '610 555 0199'),
  qa('Doctor Name', 'Dr Who'), qa('Doctor Phone Number', '610 555 0177')
];
const got = sandbox.applicant(form);
assert.deepStrictEqual(JSON.parse(JSON.stringify(got)),
  { first: 'Lynne', last: 'Loukissas', phone: '610 555 0100', email: 'lynne@example.com' });
console.log('ok   first/last/phone/email read; middle initial and emergency contact skipped');

const docFirst = sandbox.applicant([qa('Doctor Phone Number', '9'), qa('First Name', 'A'), qa('Last Name', 'B'), qa('Preferred Phone Number', '1')]);
assert.strictEqual(docFirst.phone, '1', 'the doctor\'s phone is never the member\'s');
const full = sandbox.applicant([qa('Full Name', 'Ann Lee'), qa('Phone', '1')]);
assert.strictEqual(full.first, 'Ann'); assert.strictEqual(full.last, 'Lee');
assert.strictEqual(sandbox.applicant([qa('First Name', 'test'), qa('Last Name', 'tester')]), null);
assert.strictEqual(sandbox.applicant([qa('Phone', '1')]), null);
console.log('ok   a full-name form splits; a staff test or a nameless response adds nobody');

const H = sandbox.headers; const M = sandbox.indexMap(H);
const blank = () => new Array(H.length).fill('');
const sharon = blank(); sharon[M.Name] = 'Sharon Strong'; sharon[M.Phone] = '111'; sharon[M.Times_Seen] = 5;
const rows = [sharon];
const when = new Date('2026-12-02T12:00:00Z');
const res = sandbox.apply(rows, M, H, [
  { first: 'Sharon', last: 'Strong', phone: '999', email: 's@example.com', when },
  { first: 'Lynne', last: 'Loukissas', phone: '222', email: 'l@example.com', when },
  { first: 'lynne', last: 'loukissas ', phone: '333', email: '', when }
], {});
assert.deepStrictEqual(JSON.parse(JSON.stringify(res)),
  { added: ['Lynne Loukissas'], updated: ['Sharon Strong'], unchanged: ['lynne loukissas'] });
assert.strictEqual(rows.length, 2, 'the same person twice in one batch is one row');
assert.strictEqual(sharon[M.Phone], '111', 'a phone already on file is never overwritten');
assert.strictEqual(sharon[M.Email], 's@example.com', 'a blank email is filled');
assert(String(sharon[M.Staff_Notes]).indexOf('Online membership application') === 0);
const lynne = rows[1];
assert.strictEqual(lynne[M.First_Name], 'Lynne'); assert.strictEqual(lynne[M.Last_Name], 'Loukissas');
assert.strictEqual(lynne[M.Status], 'Active'); assert.strictEqual(lynne[M.Times_Seen], 0);
assert.strictEqual(lynne[M.Phone], '222');
console.log('ok   new applicants are added once; people already on the roll gain only blanks and one note');

const again = sandbox.apply(rows, M, H, [{ first: 'Sharon', last: 'Strong', phone: '', email: '', when }], {});
assert.deepStrictEqual(JSON.parse(JSON.stringify(again)), { added: [], updated: [], unchanged: ['Sharon Strong'] });
assert.strictEqual(String(sharon[M.Staff_Notes]).split('Online membership application').length, 2, 'the note is added once');
console.log('ok   running it again changes nothing');
console.log('all passed');
