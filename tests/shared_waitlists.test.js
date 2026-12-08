// SHARED WAITLISTS (99zzq) — which sessions a list spans, one row per person
// (a couple sharing an address stays two, picks stay on), the group's side,
// the once-a-day digest, the contacts file, the 66 hand-off, and that nothing
// happens until the list is set up and nothing reaches the leader until the
// email is turned on.
const assert = require('assert');
const vm = require('vm');
const crypto = require('crypto');
const src = require('./helpers/source').readSource();

// --- a small in-memory spreadsheet ------------------------------------------
function makeSheet(name) {
  const grid = [];
  const sheet = {
    name, grid,
    getName: () => name,
    getLastRow: () => { for (let r = grid.length; r > 0; r--) if ((grid[r - 1] || []).some(v => v !== '' && v !== null && v !== undefined)) return r; return 0; },
    getLastColumn: () => grid.reduce((m, r) => Math.max(m, (r || []).length), 0),
    getMaxRows: () => Math.max(grid.length, 1000),
    insertRowsAfter: () => {},
    setFrozenRows: () => {},
    getRange: (r, c, nr, nc) => {
      nr = nr || 1; nc = nc || 1;
      const range = {
        getValues: () => { const out = []; for (let i = 0; i < nr; i++) { const row = []; for (let j = 0; j < nc; j++) { const v = (grid[r - 1 + i] || [])[c - 1 + j]; row.push(v === undefined ? '' : v); } out.push(row); } return out; },
        setValues: v => { v.forEach((row, i) => { grid[r - 1 + i] = grid[r - 1 + i] || []; row.forEach((x, j) => { grid[r - 1 + i][c - 1 + j] = x; }); }); return range; },
        setValue: v => range.setValues([[v]]),
        getValue: () => range.getValues()[0][0],
        setFontWeight: () => range, setDataValidation: () => range, clearDataValidations: () => range, setNote: () => range
      };
      return range;
    }
  };
  return sheet;
}
const sheets = {};
const ss = {
  getSheetByName: n => sheets[n] || null,
  insertSheet: n => (sheets[n] = makeSheet(n)),
  setActiveSheet: () => {},
  getSpreadsheetTimeZone: () => 'America/New_York'
};
const scriptProps = {};
const propStore = store => ({
  getProperty: k => (k in store ? store[k] : null),
  setProperty: (k, v) => { store[k] = v; },
  deleteProperty: k => { delete store[k]; },
  getProperties: () => Object.assign({}, store),
  setProperties: o => { Object.assign(store, o); },
  getKeys: () => Object.keys(store)
});
const dv = () => { const b = { requireCheckbox: () => b, requireValueInList: () => b, setAllowInvalid: () => b, build: () => ({}) }; return b; };
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const sentMail = [];
const sandbox = {
  console: { log: () => {} },
  Utilities: {
    formatDate: (d, tz, fmt) => {
      if (fmt === 'EEE, MMM d, yyyy') return `${DAYS[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
      if (fmt === 'H') return '12';
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    },
    getUuid: () => crypto.randomUUID(),
    newBlob: (text, type, name) => ({ text, type, name }),
    sleep: () => {}
  },
  PropertiesService: { getScriptProperties: () => propStore(scriptProps), getDocumentProperties: () => propStore({}) },
  SpreadsheetApp: { getActiveSpreadsheet: () => ss, getActive: () => ss, newDataValidation: dv, getUi: () => { throw new Error('no ui'); } },
  FormApp: { ItemType: {} }, CalendarApp: {}, DriveApp: {}, HtmlService: {},
  LockService: { getScriptLock: () => ({ tryLock: () => true, waitLock: () => {}, releaseLock: () => {}, hasLock: () => true }) },
  Session: { getScriptTimeZone: () => 'America/New_York', getEffectiveUser: () => ({ getEmail: () => 'owner@nhsc.org' }), getActiveUser: () => ({ getEmail: () => 'staff@nhsc.org' }) },
  ScriptApp: { getProjectTriggers: () => [], deleteTrigger: () => {}, newTrigger: () => ({ timeBased: () => ({ after: () => ({ create: () => {} }) }) }) },
  MailApp: { sendEmail: o => sentMail.push(o), getRemainingDailyQuota: () => 100 },
  GmailApp: { getAliases: () => [] },
  DocumentApp: {}, UrlFetchApp: {}, Calendar: {},
  CacheService: { getScriptCache: () => null, getUserCache: () => null }
};
vm.createContext(sandbox);
vm.runInContext(src + `
;this.w = {
  matches: sharedWaitlistMatchesSession_, plan: planSharedWaitlistEntries, groupPlan: planSharedWaitlistGroupRequests,
  pick: pickSharedWaitlistDigest, digest: buildSharedWaitlistDigest, vcard: buildSharedWaitlistVcard,
  run: runSharedWaitlists, keys: sharedWaitlistDigestProgramKeys_, isWaitChange: isSharedWaitlistChange_,
  entries: readSharedWaitlistEntries_, requests: readGroupRequests_, groups: readEmailGroups_,
  scopeMatch: sharedWaitlistScopeMatchesSession_, rationed: sendRationedEmail,
  LISTS: SHARED_WAITLISTS, HEADERS: HEADERS, SHEET_NAMES: SHEET_NAMES, STATE_KEY: SHARED_WAITLIST_STATE_PROP_KEY
};
log = function () {};
spoolOfficeNote = function () { return true; };
buildProgramLeaderIndex = function () {
  return { [leaderProgramKey("T'ai Chi with Commitment (Winter)", 'Ashbridge House')]: [{ name: 'Rosie Pressman', emails: ['rosalie.pressman@gmail.com'] }] };
};
this.__outcome = 'sent';
this.__rationed = [];
var __realRationed = sendRationedEmail;
sendRationedEmail = function (req) {
  this.__rationed.push(req);
  if (this.__outcome === 'sent' && req.recordSent) req.recordSent();
  return { status: this.__outcome, retry: this.__retry || '', cost: 1 };
};
this.__realRationed = __realRationed;
`, sandbox);
const w = sandbox.w;
const eq = (a, b, m) => assert.strictEqual(JSON.stringify(a), JSON.stringify(b), m);
let passed = 0;
const check = (name, fn) => { fn(); passed++; };

// --- fixtures ----------------------------------------------------------------
const S = w.HEADERS.All_Program_Sessions;
const R = w.HEADERS.All_Registrants;
const sessionRow = (id, title, location, date) => {
  const row = S.map(() => '');
  row[S.indexOf('Event_ID')] = id; row[S.indexOf('Clean_Title')] = title;
  row[S.indexOf('Location')] = location; row[S.indexOf('Event_Date')] = new Date(date + 'T12:00:00');
  return row;
};
const regRow = (id, name, email, phone, status) => {
  const row = R.map(() => '');
  row[R.indexOf('Event_ID')] = id; row[R.indexOf('Name')] = name; row[R.indexOf('Email')] = email;
  row[R.indexOf('Phone')] = phone; row[R.indexOf('Program_Status')] = status;
  return row;
};
const list = w.LISTS[0];
const sessions = [
  sessionRow('dec8', "T'ai Chi with Commitment", 'Ashbridge House', '2026-12-08'),
  sessionRow('jan5', "T’ai Chi with Commitment (Winter) [Waitlist Only]", 'Ashbridge House', '2027-01-05'),
  sessionRow('jan12', "T'ai Chi with Commitment (Winter)", 'Ashbridge House', '2027-01-12'),
  sessionRow('fri', "Friday T'ai Chi (Winter)", 'Ashbridge House', '2027-01-08'),
  sessionRow('narb', "T'ai Chi with Commitment", 'Narberth', '2027-01-05')
];
let regs = [
  regRow('jan5', 'Joan Smith', 'joan@example.com', '610-555-0101', 'Waitlisted'),
  regRow('jan12', 'Joan Smith', 'joan@example.com', '610-555-0101', 'Waitlisted'),
  regRow('jan5', 'Kathleen Kappler', 'knkapp1@verizon.net', '', 'Waitlisted'),
  regRow('jan5', 'Chip Kappler', 'knkapp1@verizon.net', '', 'Waitlisted'),
  regRow('dec8', 'Marge Mariani', '', '', 'Waitlisted'),
  regRow('jan5', 'Marge Mariani', 'marge@example.com', '484-555-0199', 'Waitlisted'),
  regRow('jan5', 'Already In', 'in@example.com', '', 'Active'),
  regRow('fri', 'Friday Person', 'fri@example.com', '', 'Waitlisted'),
  regRow('narb', 'Narberth Person', 'narb@example.com', '', 'Waitlisted')
];

// --- which sessions ----------------------------------------------------------
check('every Tuesday session at Ashbridge, curly apostrophes and [tags] included', () => {
  assert.ok(w.matches(list, "T'ai Chi with Commitment", 'Ashbridge House'));
  assert.ok(w.matches(list, 'T’ai Chi with Commitment (Spring) [Waitlist Only]', 'Ashbridge'));
  assert.ok(!w.matches(list, "Friday T'ai Chi", 'Ashbridge House'));
  assert.ok(!w.matches(list, "T'ai Chi with Commitment", 'Narberth'));
  assert.ok(w.scopeMatch('waitlist:tuesday-tai-chi', "T'ai Chi with Commitment (Winter)", 'Ashbridge House'));
  assert.ok(!w.scopeMatch('waitlist:nope', "T'ai Chi with Commitment (Winter)", 'Ashbridge House'));
});

// --- who is on it ------------------------------------------------------------
check('one row per person, across sessions; a couple sharing an address stays two', () => {
  const plan = w.plan({ list, sessionRows: sessions, registrantRows: regs, entries: [], todayKey: '2026-12-08' });
  eq(plan.added.map(e => e.Name), ['Marge Mariani', 'Joan Smith', 'Kathleen Kappler', 'Chip Kappler']);
  const marge = plan.added[0];
  eq([marge.Email, marge.Phone, marge.First_Date], ['marge@example.com', '484-555-0199', '2026-12-08']);
  eq(plan.added[2].Email, plan.added[3].Email);
  assert.ok(plan.added.every(e => e.Status === 'On list' && e.Joined_On === '2026-12-08'));
});

check('known people are not added again; a blank is filled; Removed stays removed', () => {
  const entries = [
    { _row: 2, Name: 'Joan Smith', Email: '', Phone: '', Status: 'On list' },
    { _row: 3, Name: 'Marge Mariani', Email: '', Phone: '', Status: 'Removed' }
  ];
  const plan = w.plan({ list, sessionRows: sessions, registrantRows: regs, entries, todayKey: '2026-12-09' });
  eq(plan.added.map(e => e.Name), ['Kathleen Kappler', 'Chip Kappler']);
  eq(plan.filled.map(f => [f.entry._row, f.Email, f.Phone]), [[2, 'joan@example.com', '610-555-0101']]);
});

// --- the group's side ----------------------------------------------------------
check('one request per address; never re-asked; removed people leave the group', () => {
  const group = 'tai-chi-tuesday-waitlist@nhsc.org';
  const entries = [
    { Name: 'Kathleen Kappler', Email: 'knkapp1@verizon.net', Status: 'On list' },
    { Name: 'Chip Kappler', Email: 'knkapp1@verizon.net', Status: 'On list' },
    { Name: 'Joan Smith', Email: 'joan@example.com', Status: 'On list' },
    { Name: 'Gone', Email: 'gone@example.com', Status: 'Removed' },
    { Name: 'No Email', Email: '', Status: 'On list' }
  ];
  const requests = [
    { _row: 5, Group: group, Email: 'joan@example.com', Status: 'Declined', Source: 'waitlist' },
    { _row: 6, Group: group, Email: 'gone@example.com', Status: 'Added', Source: 'waitlist' },
    { _row: 7, Group: 'other@nhsc.org', Email: 'knkapp1@verizon.net', Status: 'Added', Source: 'staff' }
  ];
  const plan = w.groupPlan(entries, requests, group);
  eq(plan.requests, [{ Name: 'Kathleen Kappler', Email: 'knkapp1@verizon.net' }]);
  eq(plan.removals.map(q => q._row), [6]);
});

// --- the digest --------------------------------------------------------------
check('at most once a day, only when someone is new', () => {
  const entries = [{ Name: 'A', Emailed_On: '2026-12-07', Status: 'On list' }, { Name: 'B', Emailed_On: '', Status: 'On list' },
    { Name: 'C', Emailed_On: '', Status: 'Removed' }];
  const p = w.pick(entries, { lastDigestDay: '2026-12-07' }, '2026-12-08');
  eq([p.send, p.fresh.map(e => e.Name), p.all.map(e => e.Name)], [true, ['B'], ['A', 'B']]);
  eq(w.pick(entries, { lastDigestDay: '2026-12-08' }, '2026-12-08').send, false);
  eq(w.pick([entries[0]], {}, '2026-12-08').send, false);
});

check('the email: new on top, everyone in order, large type, no stray markup', () => {
  const fresh = [{ Name: 'Chip <Kappler>', Email: 'knkapp1@verizon.net', Phone: '', First_Date: '2027-01-05' }];
  const all = [{ Name: 'Joan Smith', Email: 'joan@example.com', Phone: '610-555-0101' }].concat(fresh);
  const d = w.digest(list, fresh, all, { greetingName: 'Rosie' });
  eq(d.subject, "Tuesday T'ai Chi waiting list: 1 new (2 in all)");
  assert.ok(d.body.indexOf('Hello Rosie,') === 0);
  assert.ok(d.body.indexOf('NEW') < d.body.indexOf('EVERYONE ON THE LIST (2)'));
  assert.ok(/1\. Joan Smith  ·  610-555-0101  ·  joan@example\.com/.test(d.body));
  assert.ok(/2\. Chip <Kappler>  \(new\)/.test(d.body));
  assert.ok(d.body.indexOf('wants a place from Tue, Jan 5, 2027') !== -1);
  assert.ok(d.htmlBody.indexOf('Chip &lt;Kappler&gt;') !== -1 && d.htmlBody.indexOf('<Kappler>') === -1);
  assert.ok(d.htmlBody.indexOf('href="tel:610-5550101"') === -1 && d.htmlBody.indexOf('href="tel:6105550101"') !== -1);
  assert.ok(/font-size:19px/.test(d.htmlBody));
  assert.ok(w.digest(list, fresh, all, { test: true }).subject.indexOf('[Test] ') === 0);
});

check('the contacts file: one vCard per new person, escaped, CRLF', () => {
  const v = w.vcard([{ Name: 'Mary Ann Smith', Email: 'm@example.com', Phone: '610-555-0101', Joined_On: '2026-12-08' },
    { Name: 'Chip Kappler', Email: 'knkapp1@verizon.net', Phone: '' }], list);
  const cards = v.split('BEGIN:VCARD').length - 1;
  eq(cards, 2);
  assert.ok(v.indexOf('N:Smith;Mary Ann;;;\r\n') !== -1);
  assert.ok(v.indexOf('TEL;TYPE=CELL:610-555-0101\r\n') !== -1);
  assert.ok(v.indexOf("NOTE:Tuesday T'ai Chi waiting list (joined Tue\\, Dec 8\\, 2026)\r\n") !== -1);
  assert.ok(v.endsWith('END:VCARD\r\n'));
  eq(w.vcard([], list), '');
});

// --- the sync step, end to end ------------------------------------------------
check('nothing at all until the list is set up', () => {
  eq(w.run(sessions, regs), 0);
  eq(Object.keys(sheets).length, 0);
  eq(sandbox.__rationed.length, 0);
});

check('set up, email OFF: the list and the group fill, the leader hears nothing', () => {
  scriptProps.EMAIL_GROUPS_SETTINGS_V1 = JSON.stringify({ domain: 'nhsc.org' });
  scriptProps[w.STATE_KEY] = JSON.stringify({ 'tuesday-tai-chi': { setUpOn: '2026-12-08' } });
  sandbox.SpreadsheetApp.getActiveSpreadsheet().insertSheet(w.SHEET_NAMES.SHARED_WAITLIST);
  eq(w.run(sessions, regs), 0);
  eq(w.entries(list).map(e => e.Name), ['Marge Mariani', 'Joan Smith', 'Kathleen Kappler', 'Chip Kappler']);
  const groups = w.groups();
  eq(groups.map(g => [g.Group_Email, g.Kind, g.Scope_Key]), [['tai-chi-tuesday-waitlist@nhsc.org', 'Class', 'waitlist:tuesday-tai-chi']]);
  const reqs = w.requests();
  eq(reqs.map(q => [q.Email, q.Status, q.Source]), [
    ['marge@example.com', 'Approved', 'waitlist'], ['joan@example.com', 'Approved', 'waitlist'],
    ['knkapp1@verizon.net', 'Approved', 'waitlist']]);
  eq(sandbox.__rationed.length, 0);
  eq(w.keys(sessions), {});
  // Run again: nothing doubles.
  w.run(sessions, regs);
  eq([w.entries(list).length, w.requests().length, w.groups().length], [4, 3, 1]);
});

check('a pick stays on the list', () => {
  regs = regs.map(r => (r[R.indexOf('Name')] === 'Joan Smith' ? (r = r.slice(), r[R.indexOf('Program_Status')] = 'Active', r) : r));
  w.run(sessions, regs);
  assert.ok(w.entries(list).some(e => e.Name === 'Joan Smith' && e.Status === 'On list'));
});

check('email ON: one digest a day to the leader, new people marked, contacts file attached', () => {
  const state = JSON.parse(scriptProps[w.STATE_KEY]);
  state['tuesday-tai-chi'].emailOn = true;
  scriptProps[w.STATE_KEY] = JSON.stringify(state);
  eq(w.run(sessions, regs), 1);
  const req = sandbox.__rationed[0];
  eq(req.to, 'rosalie.pressman@gmail.com');
  assert.ok(req.subject.indexOf('4 new (4 in all)') !== -1);
  eq(req.attachments[0].name, 'new-waitlist-contacts.vcf');
  eq(req.attachments[0].text.split('BEGIN:VCARD').length - 1, 4);
  assert.ok(req.body.indexOf('Hello Rosie,') === 0);
  assert.ok(w.entries(list).every(e => e.Emailed_On));
  // Someone new the same day waits for tomorrow.
  regs = regs.concat([regRow('jan12', 'New Person', 'new@example.com', '', 'Waitlisted')]);
  eq(w.run(sessions, regs), 0);
  eq(sandbox.__rationed.length, 1);
  assert.ok(!w.entries(list).filter(e => e.Name === 'New Person')[0].Emailed_On);
  // Tomorrow: only the new person is new.
  const s2 = JSON.parse(scriptProps[w.STATE_KEY]);
  s2['tuesday-tai-chi'].lastDigestDay = '2000-01-01';
  scriptProps[w.STATE_KEY] = JSON.stringify(s2);
  eq(w.run(sessions, regs), 1);
  const second = sandbox.__rationed[1];
  assert.ok(second.subject.indexOf('1 new (5 in all)') !== -1);
  eq(second.attachments[0].text.split('BEGIN:VCARD').length - 1, 1);
});

check('quiet hours hold it for the next pass; test mode spends the day', () => {
  regs = regs.concat([regRow('jan12', 'Late Person', 'late@example.com', '', 'Waitlisted')]);
  const s = JSON.parse(scriptProps[w.STATE_KEY]);
  s['tuesday-tai-chi'].lastDigestDay = '2000-01-01';
  scriptProps[w.STATE_KEY] = JSON.stringify(s);
  sandbox.__outcome = 'held'; sandbox.__retry = 'later';
  w.run(sessions, regs);
  eq(JSON.parse(scriptProps[w.STATE_KEY])['tuesday-tai-chi'].lastDigestDay, '2000-01-01');
  sandbox.__retry = 'diverted';
  w.run(sessions, regs);
  assert.notStrictEqual(JSON.parse(scriptProps[w.STATE_KEY])['tuesday-tai-chi'].lastDigestDay, '2000-01-01');
  assert.ok(!w.entries(list).filter(e => e.Name === 'Late Person')[0].Emailed_On, 'a diverted list is still owed');
  sandbox.__outcome = 'sent'; sandbox.__retry = '';
});

// --- the hand-off to 66 --------------------------------------------------------
check("with the email on, 66 leaves this class's waitlist lines out", () => {
  const keys = w.keys(sessions);
  const names = Object.keys(keys).join(' | ').toLowerCase();
  assert.ok(names.indexOf('winter') !== -1 && names.indexOf('friday') === -1 && names.indexOf('narberth') === -1, names);
  assert.ok(w.isWaitChange({ kind: 'joined', to: 'W' }));
  assert.ok(w.isWaitChange({ kind: 'left', from: 'W' }));
  assert.ok(!w.isWaitChange({ kind: 'status', from: 'W', to: 'A' }), 'a pick is still told');
  assert.ok(!w.isWaitChange({ kind: 'joined', to: 'A' }));
});

// --- the mailer carries the HTML and the file ----------------------------------
check('76 passes htmlBody and attachments through, and only when given', () => {
  vm.runInContext(`
    rationedMailIsPaused = function () { return false; };
    isNotificationTestMode = function () { return false; };
    isWithinMailQuietHours = function () { return false; };
    memberFromAliasUsable_ = function () { return false; };
    rationedMailRemainingQuota = function () { return 100; };
  `, sandbox);
  sentMail.length = 0;
  sandbox.__realRationed({ to: 'a@example.com', subject: 's', body: 'b', htmlBody: '<b>b</b>', attachments: [{ name: 'x.vcf' }] });
  sandbox.__realRationed({ to: 'b@example.com', subject: 's', body: 'b' });
  eq([sentMail[0].htmlBody, sentMail[0].attachments.length], ['<b>b</b>', 1]);
  assert.ok(!('htmlBody' in sentMail[1]) && !('attachments' in sentMail[1]));
});

console.log(`shared_waitlists: ${passed} checks passed`);
