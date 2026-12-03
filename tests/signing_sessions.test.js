// [SIGNING] SESSIONS (99zzn): a drop-in date that belongs to a program.
//
// Pinned here: the tag is recognized in a title and files the event as its own
// "<title> Signing" session (its own Event_ID, even on a parent's date), that
// it implies No Registration and cancels Personalized Assistance whatever the
// description says, that an event already titled "… Signing" keeps its
// spelling, how a parent title is read back off a row, that the door offers
// the parent's people under the signing session, and that Quick Mark and the
// weekly email treat it as a drop-in.
const vm = require('vm');
const fs = require('fs');
const path = require('path');
const src = require('./helpers/source').readSource();

const sandbox = {
  console: { log: () => {} },
  Utilities: { formatDate: (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, getUuid: () => 'x', sleep: () => {}, DigestAlgorithm: { MD5: 'md5' }, computeDigest: (a, s) => Array.from(require('crypto').createHash('md5').update(s).digest()).map(b => (b > 127 ? b - 256 : b)) },
  PropertiesService: { getScriptProperties: () => ({ getProperty: () => null, setProperty: () => {} }) },
  SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: () => null, getSpreadsheetTimeZone: () => 'America/New_York' }) },
  FormApp: { ItemType: {} }, CalendarApp: {}, DriveApp: {}, HtmlService: {}, LockService: {},
  Session: { getScriptTimeZone: () => 'America/New_York' }, ScriptApp: {}, MailApp: {}, DocumentApp: {}, UrlFetchApp: {}, Calendar: {}
};
vm.createContext(sandbox);
vm.runInContext(src + `
;this.__stub = function (name, fn) { eval(name + ' = fn'); };
`, sandbox, { filename: 'program.gs' });

let failures = 0;
function check(label, got, expected) {
  const a = JSON.stringify(got), b = JSON.stringify(expected);
  if (a === b) { console.log(`ok   ${label}`); return; }
  failures++;
  console.log(`FAIL ${label}\n  got      ${a}\n  expected ${b}`);
}

let spellings = {};
sandbox.__stub('loadSessionTableTitleSpellings_', () => spellings);
sandbox.__stub('isDetectedGroupedSeries', () => false);
const resetSpellings = s => { spellings = s; sandbox.__stub('__canonicalTitleSpellings', null); };
vm.runInContext('__canonicalTitleSpellings = null;', sandbox);

// --- the tag in the title ------------------------------------------------------
const signing = sandbox.parseEventTitle('Low Cost Wills [Signing]');
check('[Signing] files the event as "<title> Signing"', signing.cleanTitle, 'Low Cost Wills Signing');
check('it remembers the parent title', signing.signingParentTitle, 'Low Cost Wills');
check('it implies No Registration', signing.legacyNoRegistration, true);
check('a [Signing] bracket is a tag, not a note', sandbox.isTagOnlyBracket('Signing'), true);
check('no legacy-bracket warning for [Signing] alone', signing.hasLegacyBrackets, false);
const plain = sandbox.parseEventTitle('Low Cost Wills');
check('the parent keeps its own title', plain.cleanTitle, 'Low Cost Wills');
check('...so the two never share an Event_ID on one date',
  sandbox.computeEventId('cal', signing.cleanTitle, '2026-12-22') !== sandbox.computeEventId('cal', plain.cleanTitle, '2026-12-22'), true);
const both = sandbox.parseEventTitle('Low Cost Wills [Signing, Personalized Assistance, Slots: 20]');
check('[Signing] cancels assistance and slots in the title', [both.legacyIsAssistance, both.legacySlotMinutes], [false, 0]);

// The description is usually the parent's, copied — assistance and all.
const ev = desc => ({ getDescription: () => desc });
const settings = sandbox.resolveEventSettings(ev('[Personalized Assistance] [Slots: 30] [Max Per Month: 1]'), sandbox.parseEventTitle('Low Cost Wills [Signing]'));
check('settings: no registration, no appointment, no slots',
  [settings.noRegistration, settings.isAssistance, settings.slotMinutes, settings.maxPerMonth, settings.isSigning],
  [true, false, 0, 0, true]);
const parentSettings = sandbox.resolveEventSettings(ev('[Personalized Assistance]'), sandbox.parseEventTitle('Low Cost Wills'));
check('the parent is still an appointment program', [parentSettings.isAssistance, parentSettings.noRegistration, parentSettings.isSigning], [true, false, false]);
const inDesc = sandbox.resolveEventSettings(ev('[Signing]'), sandbox.parseEventTitle('Low Cost Wills'));
check('[Signing] in the description alone changes nothing', [inDesc.isSigning, inDesc.noRegistration], [false, false]);

// The live session table spells it "Low-Cost Wills Signing" (typed before the tag
// existed). The tag must land on that spelling, so the existing Event_IDs stay.
resetSpellings({ [sandbox.eventTitleMatchKey('Low-Cost Wills Signing')]: 'Low-Cost Wills Signing' });
check('an existing "… Signing" spelling is kept', sandbox.parseEventTitle('Low Cost Wills [Signing]').cleanTitle, 'Low-Cost Wills Signing');
resetSpellings({});

// --- reading a row -------------------------------------------------------------
check('parent of "Low-Cost Wills Signing"', sandbox.signingParentTitle('Low-Cost Wills Signing'), 'Low-Cost Wills');
check('parent of "Notary (Signing)"', sandbox.signingParentTitle('Notary (Signing)'), 'Notary');
check('parent of "X - Signing"', sandbox.signingParentTitle('Tax Help - Signing'), 'Tax Help');
check('"Signing" alone has no parent', sandbox.signingParentTitle('Signing'), '');
check('a title not ending in the word', sandbox.signingParentTitle('Signing Choir'), '');
check('a signing session needs No_Registration', [
  sandbox.isSigningSession('Low-Cost Wills Signing', true),
  sandbox.isSigningSession('Low-Cost Wills Signing', false),
  sandbox.isSigningSession('Low Cost Wills', true)
], [true, false, false]);
check('parent match ignores punctuation', sandbox.isSigningParentTitle('Low Cost Wills', 'Low-Cost Wills Signing'), true);
check('...and is not a loose resemblance', sandbox.isSigningParentTitle('Low Cost Wills (Couples)', 'Low-Cost Wills Signing'), false);

// --- the door: the parent's people under the signing session -------------------
const signingProgram = { title: 'Low-Cost Wills Signing', value: 'Low-Cost Wills Signing · Tue', signing: true };
const yoga = { title: 'Chair Yoga', value: 'Chair Yoga · Tue' };
const folded = sandbox.foldPastRegistrants([
  { name: 'Ann Lee', title: 'Low Cost Wills', dateKey: '2026-12-08', phone: '' },
  { name: 'Bob Roe', title: 'Low Cost Wills', dateKey: '2027-01-12', phone: '' },
  { name: 'Cy Doe', title: 'Chair Yoga', dateKey: '2026-12-01', phone: '' },
  { name: 'Di Poe', title: 'Bingo', dateKey: '2026-12-01', phone: '' }
], [signingProgram, yoga], {});
check('parent clients (past and upcoming) are offered on the signing session',
  folded.map(p => [p.name, p.values]), [['Ann Lee', [signingProgram.value]], ['Bob Roe', [signingProgram.value]], ['Cy Doe', [yoga.value]]]);
const withParent = sandbox.foldPastRegistrants([{ name: 'Ann Lee', title: 'Low Cost Wills', dateKey: '2026-12-08', phone: '' }],
  [{ title: 'Low Cost Wills', value: 'LCW · Tue' }, signingProgram], {});
check('a parent session on the same day keeps its own regulars', withParent[0].values, ['LCW · Tue']);

// --- the walk-in question and the weekly email (source checks) -----------------
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
check('Quick Mark server skips the walk-in question at a signing',
  /!args\.confirmed && !session\.isStandingEvent && !session\.isSigning/.test(read('38_quick_mark_index.gs')), true);
check('Quick Mark dialog skips it too', /!\(session && session\.signing\) && !window\.confirm/.test(read('36_quick_mark_dialog.gs')), true);
check('an Expected name is not a registration in the dialog', /statuses\[i\] === 'Expected'\) continue/.test(read('36_quick_mark_dialog.gs')), true);
check('the weekly email leaves a signing session out', /session && session\.signing\) return/.test(read('70_registrant_notifications.gs')), true);

if (failures) { console.log(`\n${failures} failure(s)`); process.exit(1); }
console.log('\nall signing-session checks passed');
