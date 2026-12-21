// ADD A FINAL PAGE FROM THE WEBSITE (99zzv, Max Dec 21: "id like to upload the
// file on the website rather than through the sheet", then "just let me upload
// straight to the site without taking me elsewhere").
//
// What has to hold:
//   1. POSTED: the schedules page's boxes post JSON to doPost, which answers
//      JSON and knows only upload and remove; the old page is gone.
//   2. PIN REQUIRED: with no PIN set nothing is changed, unlike the other
//      door pages; a wrong PIN changes nothing.
//   3. CHECKED: only the offered months, a known site, Full/Compact/both, a
//      real PDF (by its bytes) under the size cap.
//   4. WRITTEN: the PDF goes to the Calendar Extra Pages folder, a sheet row
//      names it, one rebuild trigger is armed, the office digest gets a line.
//   5. REMOVED: a card's Remove takes that month's rows for that site and the
//      both-sites rows, says when it took a both-sites row, and rebuilds.
//   6. THE TRIGGER waits while a sync holds the workbook and otherwise
//      publishes with printForce.
//   7. THE GALLERY puts an upload box in each month card (month and site from
//      the card), says which PDFs carry extra pages, and its script parses.
const vm = require('vm');
const assert = require('assert');
const src = require('./helpers/source').readSource();

let failures = 0;
function check(name, fn) {
  try { fn(); console.log(`  ok  ${name}`); }
  catch (err) { failures++; console.log(`  FAIL ${name}\n       ${err.stack.split('\n').slice(0, 3).join('\n       ')}`); }
}

const props = {};
const cache = {};
let triggers = [];
const nyDay = d => new Date(d.getTime() - 5 * 3600 * 1000).toISOString().slice(0, 10);
const sandbox = {
  console,
  Utilities: {
    formatDate: (d, tz, f) => (f === 'H' ? '14' : f === 'yyyy-MM' ? nyDay(d).slice(0, 7) : nyDay(d)),
    base64Decode: s => Array.from(Buffer.from(s, 'base64')).map(b => (b > 127 ? b - 256 : b)),
    newBlob: (bytes, type, name) => ({ bytes, type, name }),
    getUuid: () => 'x', sleep: () => {}
  },
  PropertiesService: { getScriptProperties: () => ({
    getProperty: k => (k in props ? props[k] : null),
    setProperty: (k, v) => { props[k] = String(v); },
    deleteProperty: k => { delete props[k]; }
  }) },
  SpreadsheetApp: { getActiveSpreadsheet: () => null },
  Session: { getScriptTimeZone: () => 'America/New_York', getEffectiveUser: () => ({ getEmail: () => '' }) },
  HtmlService: {
    XFrameOptionsMode: { ALLOWALL: 'ALLOWALL', DEFAULT: 'DEFAULT' },
    createHtmlOutput: html => ({
      html, title: '',
      setTitle(t) { this.title = t; return this; },
      addMetaTag() { return this; },
      setXFrameOptionsMode() { return this; }
    })
  },
  LockService: {}, FormApp: { ItemType: {} }, DriveApp: {}, MailApp: {}, CalendarApp: {},
  DocumentApp: {}, UrlFetchApp: {}, Calendar: {},
  CacheService: { getScriptCache: () => ({ get: k => (k in cache ? cache[k] : null), put: (k, v) => { cache[k] = v; } }) },
  ContentService: {
    MimeType: { JSON: 'JSON' },
    createTextOutput: text => ({ text, mime: '', setMimeType(m) { this.mime = m; return this; } })
  },
  ScriptApp: {
    getProjectTriggers: () => triggers.slice(),
    deleteTrigger: t => { triggers = triggers.filter(x => x !== t); },
    newTrigger: handler => ({ timeBased: () => ({ after: ms => ({ create: () => {
      const t = { handler, ms, getHandlerFunction: () => handler };
      triggers.push(t);
      return t;
    } }) }) })
  }
};
vm.createContext(sandbox);
vm.runInContext(src, sandbox, { filename: 'program.gs' });
const P = sandbox;
const K = name => vm.runInContext(name, sandbox);
P.log = () => {};
const notes = [];
P.spoolOfficeNote = (section, line) => notes.push(line);

// A fake sheet and folder.
let sheetRows = null; // null = no sheet yet
const created = [];
function fakeSheet() {
  return {
    getLastRow: () => sheetRows.length + 1,
    getRange: (r, c, nr, nc) => ({
      getValues: () => sheetRows.slice(r - 2, r - 2 + nr).map(v => v.slice(0, nc)),
      setValues: () => ({ setFontWeight: () => {} }),
      setNumberFormat: () => {}, setDataValidation: () => {}, setFontWeight: () => {}
    }),
    appendRow: row => sheetRows.push(row),
    deleteRow: r => sheetRows.splice(r - 2, 1),
    setFrozenRows: () => {}, setColumnWidths: () => {}, setColumnWidth: () => {}
  };
}
P.SpreadsheetApp = {
  getActiveSpreadsheet: () => ({
    getSheetByName: () => (sheetRows ? fakeSheet() : null),
    insertSheet: () => { sheetRows = []; return fakeSheet(); }
  }),
  newDataValidation: () => ({ requireValueInList() { return this; }, setAllowInvalid() { return this; }, build() { return {}; } })
};
P.getOrCreateSystemFolder = () => ({
  createFile: blob => { created.push(blob); return { getUrl: () => `https://drive.google.com/file/d/FILE${created.length}xxxxxxxxxxxxxxxxxxxx/view` }; }
});
P.DriveApp = { getFileById: id => ({ getName: () => `name of ${id.slice(0, 5)}` }) };

let pin = '';
P.readCheckInPin = () => pin;
P.isCheckInPinSet = () => !!pin;
let featureOn = true;
P.printChangeFeatureOn_ = () => featureOn;
P.readCheckInBaseUrl = () => 'https://script.google.com/macros/s/ABC/exec';

const pdf = Buffer.from('%PDF-1.4\nhello').toString('base64');
const reset = () => { Object.keys(props).forEach(k => delete props[k]); Object.keys(cache).forEach(k => delete cache[k]); triggers = []; sheetRows = null; created.length = 0; notes.length = 0; pin = '4321'; };
const today = nyDay(new Date());
const thisMonth = today.slice(0, 7);
const months = P.extraPageUploadMonths_(today, K('EXTRA_PAGE_UPLOAD_MONTHS_AHEAD')).map(m => m.key);

console.log('add a final page from the website');

// 1. POSTED ------------------------------------------------------------------
const post = body => {
  const out = P.doPost({ postData: { contents: typeof body === 'string' ? body : JSON.stringify(body) } });
  assert.strictEqual(out.mime, 'JSON');
  return JSON.parse(out.text);
};
check('doPost: upload and remove go to their functions; anything else is refused; bad JSON is answered', () => {
  reset();
  const up = post({ action: 'upload', pin: '4321', month: thisMonth, site: 'Ashbridge', data: pdf, fileName: 'a.pdf' });
  assert.strictEqual(up.ok, true, up.message);
  assert.strictEqual(created.length, 1);
  assert.strictEqual(post({ action: 'list', pin: '4321' }).ok, false);
  assert.strictEqual(post('{not json').ok, false);
  assert.strictEqual(P.doPost(undefined).text.length > 0, true);
});
check('the separate ?mode=extra-page page is gone: that address opens the door app', () => {
  assert.notStrictEqual(P.doGet({ parameter: { mode: 'extra-page' } }).title, 'Add a Final Page');
  assert.strictEqual(typeof P.buildExtraPageUploadHtml, 'undefined');
});
check('months offered: this month and the next two, across a year end', () => {
  assert.deepStrictEqual(JSON.parse(JSON.stringify(P.extraPageUploadMonths_('2026-12-21', 2))),
    [{ key: '2026-12', label: 'December 2026' }, { key: '2027-01', label: 'January 2027' }, { key: '2027-02', label: 'February 2027' }]);
});

// 2. PIN ---------------------------------------------------------------------
check('no PIN set: nothing is uploaded, listed or removed, and the page says why', () => {
  reset(); pin = '';
  const up = P.extraPageUpload({ pin: '', month: thisMonth, data: pdf, fileName: 'a.pdf' });
  assert.strictEqual(up.ok, false);
  assert.ok(/staff PIN has to be set/.test(up.message));
  assert.strictEqual(P.extraPageRemoveFor({ month: thisMonth, site: 'Ashbridge' }).ok, false);
  assert.strictEqual(created.length, 0);
});
check('wrong PIN: nothing changes', () => {
  reset();
  const up = P.extraPageUpload({ pin: '0000', month: thisMonth, data: pdf, fileName: 'a.pdf' });
  assert.strictEqual(up.ok, false);
  assert.strictEqual(up.needsPin, true);
  assert.strictEqual(created.length, 0);
  assert.strictEqual(sheetRows, null);
});
check('ten wrong PINs in an hour: even the right PIN is turned away for the hour', () => {
  reset();
  for (let i = 0; i < 10; i++) P.extraPageUpload({ pin: 'nope', month: thisMonth, data: pdf, fileName: 'a.pdf' });
  const r = P.extraPageUpload({ pin: '4321', month: thisMonth, data: pdf, fileName: 'a.pdf' });
  assert.strictEqual(r.ok, false);
  assert.ok(/Too many wrong PINs/.test(r.message));
  assert.strictEqual(created.length, 0);
});

// 3. CHECKED -----------------------------------------------------------------
check('refused: a month not offered, an unknown site, a bad version, not a PDF, too big, empty', () => {
  reset();
  const base = { pin: '4321', month: thisMonth, site: '', layout: '', data: pdf, fileName: 'a.pdf' };
  const bad = [
    Object.assign({}, base, { month: '2020-01' }),
    Object.assign({}, base, { site: 'Philadelphia' }),
    Object.assign({}, base, { layout: 'tiny' }),
    Object.assign({}, base, { data: Buffer.from('not a pdf').toString('base64') }),
    Object.assign({}, base, { data: '' })
  ];
  bad.forEach(b => {
    const r = P.extraPageUpload(b);
    assert.strictEqual(r.ok, false, JSON.stringify(b).slice(0, 80));
    assert.ok(/Nothing was uploaded/.test(r.message));
  });
  const big = P.extraPageCheckUpload_(base, P.extraPageUploadMonths_(today, 2),
    () => { const a = new Array(K('PRINT_EXTRA_MAX_BYTES') + 1).fill(0); a[0] = 0x25; return a; });
  assert.ok(/over 15 MB/.test(big.error));
  assert.strictEqual(created.length, 0);
});
check('a file name is cleaned and the saved name says month, site and version', () => {
  const ok = P.extraPageCheckUpload_({ month: thisMonth, site: 'Ashbridge', layout: 'full', data: pdf, fileName: 'Appeal <flyer>/"x".PDF' },
    P.extraPageUploadMonths_(today, 2), s => Array.from(Buffer.from(s, 'base64')));
  assert.strictEqual(ok.error, undefined);
  assert.strictEqual(ok.name, `${thisMonth} Ashbridge Full - Appeal flyer x .pdf`.replace('x .pdf', 'x.pdf'));
  assert.ok(!/[<>"\/]/.test(ok.name));
});

// 4. WRITTEN -----------------------------------------------------------------
check('an upload saves the PDF, adds a sheet row, arms one rebuild and files a digest line', () => {
  reset();
  const r = P.extraPageUpload({ pin: ' 4321 ', month: months[1], site: 'Narberth', layout: 'compact', links: false, data: pdf, fileName: 'Back.pdf' });
  assert.strictEqual(r.ok, true, r.message);
  assert.strictEqual(created.length, 1);
  assert.strictEqual(created[0].type, 'application/pdf');
  assert.strictEqual(sheetRows.length, 1);
  const row = sheetRows[0];
  assert.strictEqual(JSON.stringify(row.slice(0, 3).concat(row[4])), JSON.stringify([months[1], 'Narberth', 'Compact', 'No']));
  assert.ok(/^https:\/\/drive\.google\.com\/file\/d\//.test(row[3]));
  assert.ok(/Uploaded on the website/.test(row[5]));
  // the row reads back as a row the build uses
  const parsed = P.printExtraRow_(row, 2);
  assert.strictEqual(parsed.error, '');
  assert.strictEqual(parsed.layout, 'compact');
  assert.strictEqual(parsed.links, false);
  assert.strictEqual(triggers.length, 1);
  assert.strictEqual(triggers[0].handler, K('EXTRA_PAGE_REBUILD_HANDLER'));
  assert.strictEqual(notes.length, 1);
  assert.ok(/redrawn in about 5 to 10 minutes/.test(r.message));
  // a second upload does not arm a second trigger
  P.extraPageUpload({ pin: '4321', month: months[0], data: pdf, fileName: 'Two.pdf' });
  assert.strictEqual(triggers.length, 1);
  assert.strictEqual(sheetRows[1][1], '');
  assert.strictEqual(sheetRows[1][2], '');
  assert.strictEqual(sheetRows[1][4], 'Yes');
});
check('a later month waits for its month; printed schedules off says so', () => {
  reset();
  const later = P.extraPageUpload({ pin: '4321', month: months[2], data: pdf, fileName: 'L.pdf' });
  assert.ok(/once that month is being printed/.test(later.message));
  featureOn = false;
  const off = P.extraPageUpload({ pin: '4321', month: months[0], data: pdf, fileName: 'O.pdf' });
  featureOn = true;
  assert.ok(/not turned on/.test(off.message));
});

// 5. REMOVED -----------------------------------------------------------------
check('Remove on a card takes that month\'s rows for that site and both-sites rows, nothing else', () => {
  reset();
  sheetRows = [
    [months[0], 'Ashbridge', 'Full', 'A.pdf', 'Yes', ''],
    [months[0], 'Narberth', '', 'N.pdf', 'Yes', ''],
    [months[0], '', '', 'Both.pdf', 'No', ''],
    [months[1], 'Ashbridge', '', 'Next.pdf', 'Yes', '']
  ];
  const r = P.extraPageRemoveFor({ pin: '4321', month: months[0], site: 'Ashbridge' });
  assert.strictEqual(r.ok, true, r.message);
  assert.ok(/both sites/.test(r.message));
  assert.strictEqual(JSON.stringify(sheetRows.map(x => x[3])), JSON.stringify(['N.pdf', 'Next.pdf']));
  assert.strictEqual(triggers.length, 1);
  const again = P.extraPageRemoveFor({ pin: '4321', month: months[0], site: 'Ashbridge' });
  assert.strictEqual(again.ok, true);
  assert.ok(/no extra page/.test(again.message));
  assert.strictEqual(P.extraPageRemoveFor({ pin: '4321', month: 'January', site: 'Ashbridge' }).ok, false);
});

// 6. THE TRIGGER -------------------------------------------------------------
check('the trigger waits while a sync holds the workbook, then publishes with printForce and clears', () => {
  reset();
  const SINCE = K('EXTRA_PAGE_REBUILD_SINCE_PROP_KEY');
  const calls = [];
  P.automationGateAllows = () => true;
  P.isBootstrapActive = () => false;
  P.getScheduleSnapshot_ = () => ({});
  P.publishPublicPagesToGitHub_ = (snap, opts) => { calls.push(opts); return { ok: true, pushed: ['print/a.pdf'] }; };
  let held = true;
  P.workbookHeldElsewhere = () => held;
  P.queueExtraPageRebuild_();
  assert.strictEqual(triggers.length, 1);
  P.rebuildPrintSchedulesAfterExtraPageUpload();
  assert.strictEqual(calls.length, 0);
  assert.strictEqual(triggers.length, 1, 're-armed');
  assert.ok(props[SINCE]);
  held = false;
  P.rebuildPrintSchedulesAfterExtraPageUpload();
  assert.strictEqual(calls.length, 1);
  assert.strictEqual(calls[0].printForce, true);
  assert.ok(!calls[0].printRedrawAll);
  assert.strictEqual(triggers.length, 0);
  assert.ok(!props[SINCE]);
  // nothing asked: nothing published
  P.rebuildPrintSchedulesAfterExtraPageUpload();
  assert.strictEqual(calls.length, 1);
  // too long a wait gives up
  props[SINCE] = String(Date.now() - 3 * 3600 * 1000);
  held = true;
  P.rebuildPrintSchedulesAfterExtraPageUpload();
  assert.ok(!props[SINCE]);
  assert.strictEqual(triggers.length, 0);
});

// 7. THE GALLERY -------------------------------------------------------------
const galleryManifest = {
  weeks: [], links: {}, text: '', uploadUrl: 'https://script.google.com/macros/s/ABC/exec',
  months: [{ month: '2027-01', label: 'January 2027', sites: { Ashbridge: { full: 'monthly-ashbridge-2027-01.svg', compact: 'monthly-ashbridge-2027-01-compact.svg' } } }],
  extraPages: { 'monthly-ashbridge-2027-01.svg': ['extra-pages/abc.pdf'] }
};
check('each month card has an upload box for its own month and site, and Remove when it has a page', () => {
  const html = P.printGalleryHtml_(galleryManifest);
  assert.ok(html.includes('<details class="addpage" data-month="2027-01" data-site="Ashbridge">'));
  assert.ok(/Add a page after this calendar/.test(html));
  assert.ok(/class="links" checked/.test(html));
  assert.ok(html.includes('The PDF has 1 extra page.'));
  assert.ok(html.includes('class="removepages" data-month="2027-01" data-site="Ashbridge"'));
  assert.ok(!html.includes('The compact PDF has'));
  assert.ok(html.includes('var UPLOAD = "https://script.google.com/macros/s/ABC/exec";'));
  assert.ok(!/mode=extra-page/.test(html));
  const none = P.printGalleryHtml_(Object.assign({}, galleryManifest, { uploadUrl: '', extraPages: {} }));
  assert.ok(!/class="addpage"/.test(none));
  assert.ok(!/removepages"/.test(none));
  assert.ok(!/PDF has \d+ extra page/.test(none));
});
check('the gallery script parses, posts text/plain JSON, and keeps the PIN on the device', () => {
  const html = P.printGalleryHtml_(galleryManifest);
  const script = html.split('<script>').slice(-1)[0].split('</script>')[0];
  assert.doesNotThrow(() => new vm.Script(script));
  assert.ok(/'Content-Type': 'text\/plain;charset=utf-8'/.test(script));
  assert.ok(/localStorage\.setItem\(PIN_KEY/.test(script));
  assert.ok(!/innerHTML/.test(script));
  const evil = P.printGalleryHtml_(Object.assign({}, galleryManifest, { uploadUrl: 'https://script.google.com/x</script><b>' }));
  assert.ok(!evil.includes('</script><b>'));
});
check('the manifest takes only a script.google.com address', () => {
  const ev = [];
  const good = P.printBuildScheduleFilesNow_(ev, '2026-12-21', { uploadUrl: 'https://script.google.com/macros/s/ABC/exec' });
  const bad = P.printBuildScheduleFilesNow_(ev, '2026-12-21', { uploadUrl: 'javascript:alert(1)' });
  const m = r => JSON.parse(r.files.filter(f => f.kind === 'manifest')[0].content);
  assert.strictEqual(m(good).uploadUrl, 'https://script.google.com/macros/s/ABC/exec');
  assert.strictEqual(m(bad).uploadUrl, '');
});

if (failures) { console.log(`\n${failures} failing`); process.exit(1); }
console.log('\nall passed');
