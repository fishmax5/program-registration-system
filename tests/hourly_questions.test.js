// The hourly form check (31) now brings Program_Questions rows onto a form
// whose dates are all already on it: formQuestionWork_() says when a form's
// questions are out of date, without opening it.
const vm = require('vm');
const src = require('./helpers/source').readSource();

const sandbox = {
  console,
  Utilities: {
    formatDate: d => d.toISOString(),
    base64EncodeWebSafe: b => Buffer.from(String(b)).toString('base64'),
    computeDigest: (alg, payload) => payload,
    DigestAlgorithm: { MD5: 'MD5' },
    Charset: { UTF_8: 'UTF-8' },
    sleep: () => {}
  },
  PropertiesService: {
    getScriptProperties: () => ({ getProperty: () => null, setProperty: () => {} })
  },
  SpreadsheetApp: { getActiveSpreadsheet: () => null, getActive: () => null },
  FormApp: { ItemType: { PAGE_BREAK: 'PAGE_BREAK' } },
  CalendarApp: {}, DriveApp: {}, HtmlService: {}, LockService: {},
  Session: { getScriptTimeZone: () => 'America/New_York',
    getEffectiveUser: () => ({ getEmail: () => 'test@example.com' }) },
  ScriptApp: {}, MailApp: {}, DocumentApp: {}, UrlFetchApp: {}, Calendar: {}
};
vm.createContext(sandbox);
vm.runInContext(src + ';this.HEADERS = HEADERS;', sandbox, { filename: 'program.gs' });

let failures = 0;
function check(name, actual, expected) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) { failures++; console.log(`FAIL ${name}\n  got      ${a}\n  expected ${e}`); }
  else console.log(`ok   ${name}`);
}

const H = sandbox.HEADERS.Program_Questions;
const qrow = o => H.map(h => (o[h] === undefined ? '' : o[h]));
const specs = sandbox.buildProgramQuestionSpecs([
  qrow({ Program: "T'ai Chi with Commitment", Location: 'Ashbridge', Match_Keywords: "T'ai Chi with Commitment",
    Question: 'Conditions', Type: 'Short answer', Required: true, Active: true }),
  qrow({ Program: "T'ai Chi with Commitment", Location: 'Ashbridge', Match_Keywords: "T'ai Chi with Commitment",
    Question: 'Please Note', Type: 'Notice', Help_Text: 'x', Active: true })
]);
let applied = {};
sandbox.getProgramQuestionSpecs = () => specs;
sandbox.getAppliedCustomQuestions = () => applied;

const winter = { titles: ["T'ai Chi with Commitment (Winter)"], locations: ['Ashbridge'], typeTags: ['Grouped'] };
const other = { titles: ['Chair Yoga'], locations: ['Ashbridge'], typeTags: [] };

const work = sandbox.formQuestionWork_('F1', winter);
check('a form with matching rows and none applied needs its questions',
  work && work.matching.map(s => s.title), ['Conditions', 'Please Note']);

applied = { F1: { fingerprint: sandbox.computeCustomQuestionFingerprint(work.matching), titles: ['Conditions', 'Please Note'] } };
check('once applied, the form is left alone', sandbox.formQuestionWork_('F1', winter), null);

applied = {};
check('a form that wants none and never had any is not opened', sandbox.formQuestionWork_('F2', other), null);

applied = { F2: { fingerprint: 'old', titles: ['Old question'] } };
check('a form whose questions were all removed is opened to take them off',
  !!sandbox.formQuestionWork_('F2', other), true);

if (failures) { console.log(`${failures} failure(s)`); process.exit(1); }
