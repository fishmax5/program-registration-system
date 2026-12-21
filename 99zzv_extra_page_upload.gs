// ============================================================================
// 99zzv — ADD A FINAL PAGE FROM THE WEBSITE (December 2026)
// ============================================================================
//
// THE ASK. Max, Dec 21, after Calendar Extra Pages shipped (99zzs): "id like to
// upload the file on the website rather than through the sheet", and then
// "Build the PIN page". So the printed schedules page (the gallery 99zzs
// publishes) links to a page on this web app, ?mode=extra-page, where a person
// picks a PDF, the month, the site, Full or Compact, and whether the website's
// this month / next month links get it too, and presses Upload.
//
// WHAT AN UPLOAD DOES. Nothing new: it does what a person would do by hand.
//   1. The PDF goes into the Calendar Extra Pages Drive folder (82's anchor).
//   2. A row goes on the Calendar Extra Pages sheet naming it, so the sheet
//      stays the one record: a row can still be changed or deleted there.
//   3. A rebuild is armed a minute out (EXTRA_PAGE_REBUILD_HANDLER), which
//      publishes like Rebuild Printed Schedules Now without redrawing every
//      picture; the render Action then redraws only the PDFs that changed.
//   4. One line goes in the office's daily digest (88), because the PIN is
//      shared and a page added to a public PDF should leave a trace.
// The page also lists the pages already added for the months it offers, each
// with Remove (two taps), which deletes that sheet row and rebuilds. The file
// stays in Drive.
//
// WHY A PIN, AND WHY ONLY WITH ONE SET. This page writes to files the public
// downloads. Every other page in DOOR_ROUTES writes freely when no PIN is set
// ("anyone in the organization" deployments); this one refuses instead, since
// an open upload onto a public PDF is the one thing that must not happen by
// default. The PIN is the door's own (60), set from Door Pages (links & PIN).
//
// LIMITS. A PDF only (checked by its first bytes, not its name), at most
// PRINT_EXTRA_MAX_BYTES (15 MB, the same cap the build reads with), for this
// month or the next EXTRA_PAGE_UPLOAD_MONTHS_AHEAD months — a build reads only
// this month and next, so a later month's row waits for its month, as a row
// typed on the sheet does.
//
// Behavior only. Its constants stand alone; DOOR_ROUTES (60) and the gallery
// (99zzs) reach it through hoisted function declarations and read
// EXTRA_PAGE_UPLOAD_MODES at call time.
// ============================================================================

/** The ?mode= spellings that open the upload page. The first is the one links carry. */
const EXTRA_PAGE_UPLOAD_MODES = ['extra-page', 'extra-pages', 'final-page', 'back-page'];

/** How many months after this one the page offers. */
const EXTRA_PAGE_UPLOAD_MONTHS_AHEAD = 2;

/** The one-off trigger that publishes after an upload or a removal. */
const EXTRA_PAGE_REBUILD_HANDLER = 'rebuildPrintSchedulesAfterExtraPageUpload';

/** When the first rebuild was asked for and not yet done (ms), so a busy workbook is not waited on forever. */
const EXTRA_PAGE_REBUILD_SINCE_PROP_KEY = 'PRINT_EXTRA_PAGE_REBUILD_SINCE_V1';

/** Wait this long before the rebuild, and between tries while a sync holds the workbook. */
const EXTRA_PAGE_REBUILD_DELAY_MS = 60 * 1000;
const EXTRA_PAGE_REBUILD_RETRY_MS = 5 * 60 * 1000;
const EXTRA_PAGE_REBUILD_GIVE_UP_MS = 2 * 60 * 60 * 1000;

/** The office digest section the uploads are listed under. */
const EXTRA_PAGE_DIGEST_SECTION = 'Final pages added to printed calendars';

/** The months the page offers: [{ key: 'yyyy-MM', label: 'January 2027' }]. Pure. */
function extraPageUploadMonths_(todayKey, ahead) {
  const y0 = Number(String(todayKey).slice(0, 4));
  const m0 = Number(String(todayKey).slice(5, 7));
  const out = [];
  for (let i = 0; i <= ahead; i++) {
    const n = m0 - 1 + i;
    const y = y0 + Math.floor(n / 12);
    const m = (n % 12) + 1;
    out.push({ key: `${y}-${('0' + m).slice(-2)}`, label: `${PRINT_MONTHS[m - 1]} ${y}` });
  }
  return out;
}

function extraPageTodayKey_() {
  return Utilities.formatDate(new Date(), TIMEZONE, 'yyyy-MM-dd');
}

/** What the page is drawn with. Holds nothing private: no file names, no rows. */
function extraPageUploadContext() {
  let printOn = false;
  try { printOn = !!printChangeFeatureOn_(); } catch (e) { printOn = false; }
  return {
    pinSet: isCheckInPinSet(),
    printOn,
    months: extraPageUploadMonths_(extraPageTodayKey_(), EXTRA_PAGE_UPLOAD_MONTHS_AHEAD),
    sites: Object.keys(PRINT_SITE_INFO),
    maxMb: Math.round(PRINT_EXTRA_MAX_BYTES / (1024 * 1024))
  };
}

/** A refusal when this request may not change anything, else null. A PIN must be SET, not merely right. */
function extraPagePinRefusal_(pin) {
  if (!isCheckInPinSet()) {
    return {
      ok: false,
      message: 'A staff PIN has to be set before pages can be added here (Admin ▸ Sign-In & Door ▸ ' +
        'Door Pages (links & PIN)). Nothing was changed.'
    };
  }
  if (!checkInPinAccepted(pin)) return { ok: false, needsPin: true, message: 'Wrong PIN. Nothing was changed.' };
  return null;
}

/**
 * The upload, checked. Returns { error } or { month, site, layout, links, name, bytes }.
 * `decode` turns base64 into bytes (Utilities.base64Decode). Pure but for it.
 */
function extraPageCheckUpload_(args, months, decode) {
  const month = String(args.month || '').trim();
  if (!months.some(m => m.key === month)) return { error: 'Pick one of the months on the page.' };
  const siteAsked = String(args.site || '').trim();
  const site = siteAsked ? Object.keys(PRINT_SITE_INFO).filter(s => s === siteAsked)[0] : '';
  if (siteAsked && !site) return { error: 'Pick a site from the list.' };
  const layoutAsked = String(args.layout || '').trim();
  if (['', 'full', 'compact'].indexOf(layoutAsked) === -1) return { error: 'Pick Full, Compact or both.' };
  let bytes;
  try { bytes = decode(String(args.data || '')); } catch (e) { bytes = null; }
  if (!bytes || !bytes.length) return { error: 'No file came through. Pick the PDF again.' };
  if (bytes.length > PRINT_EXTRA_MAX_BYTES) {
    return { error: `That file is over ${Math.round(PRINT_EXTRA_MAX_BYTES / (1024 * 1024))} MB. Export it smaller from Canva.` };
  }
  // %PDF- : what a PDF starts with, whatever its name says.
  const head = [0x25, 0x50, 0x44, 0x46, 0x2d];
  if (!head.every((b, i) => ((bytes[i] + 256) % 256) === b)) {
    return { error: 'That file is not a PDF. In Canva, download it as "PDF Print" or "PDF Standard".' };
  }
  const base = String(args.fileName || 'page').replace(/\.pdf$/i, '').replace(/[^\w .()&'-]+/g, ' ')
    .replace(/\s+/g, ' ').trim().slice(0, 60) || 'page';
  const where = [site || 'Both sites', layoutAsked === 'full' ? 'Full' : layoutAsked === 'compact' ? 'Compact' : 'Full and Compact'];
  return {
    month,
    site,
    layout: layoutAsked,
    links: args.links !== false && String(args.links) !== 'false',
    name: `${month} ${where.join(' ')} - ${base}.pdf`,
    bytes
  };
}

/** The sheet row an upload writes. Pure. */
function extraPageSheetRow_(checked, url, todayKey) {
  return [
    checked.month,
    checked.site,
    checked.layout === 'full' ? 'Full' : checked.layout === 'compact' ? 'Compact' : '',
    url,
    checked.links ? 'Yes' : 'No',
    `Uploaded on the website ${todayKey}`
  ];
}

/** Arms the rebuild (one trigger). Never throws. */
function queueExtraPageRebuild_() {
  try {
    const props = PropertiesService.getScriptProperties();
    if (!props.getProperty(EXTRA_PAGE_REBUILD_SINCE_PROP_KEY)) {
      props.setProperty(EXTRA_PAGE_REBUILD_SINCE_PROP_KEY, String(Date.now()));
    }
    const armed = ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === EXTRA_PAGE_REBUILD_HANDLER);
    if (!armed) armSlicedJobResume(EXTRA_PAGE_REBUILD_HANDLER, EXTRA_PAGE_REBUILD_DELAY_MS);
    return true;
  } catch (err) {
    log(`Calendar extra pages: could not arm the rebuild (${String(err).slice(0, 160)}).`);
    return false;
  }
}

/** The sentence the page shows after a change, depending on whether it will be drawn now. */
function extraPageWhenLine_(month, armed) {
  const months = extraPageUploadMonths_(extraPageTodayKey_(), 1).map(m => m.key);
  let printOn = false;
  try { printOn = !!printChangeFeatureOn_(); } catch (e) { printOn = false; }
  if (!printOn) return 'Printed schedules are not turned on, so nothing is redrawn yet.';
  if (months.indexOf(month) === -1) return 'It goes on that month\'s PDFs once that month is being printed.';
  return armed
    ? 'The PDFs are redrawn in about 5 to 10 minutes; the schedules page shows it when they are.'
    : 'The rebuild could not be started; press Rebuild Printed Schedules Now in the workbook.';
}

/**
 * THE UPLOAD. Payload: { pin, month, site, layout, links, fileName, data (base64) }.
 * Returns { ok, message }.
 */
function extraPageUpload(payload) {
  const args = payload || {};
  const refusal = extraPagePinRefusal_(args.pin);
  if (refusal) return refusal;
  const months = extraPageUploadMonths_(extraPageTodayKey_(), EXTRA_PAGE_UPLOAD_MONTHS_AHEAD);
  const checked = extraPageCheckUpload_(args, months, s => Utilities.base64Decode(s));
  if (checked.error) return { ok: false, message: `${checked.error} Nothing was uploaded.` };
  let file;
  try {
    const folder = getOrCreateSystemFolder(PRINT_EXTRA_FOLDER);
    if (!folder) return { ok: false, message: 'The Calendar Extra Pages folder could not be opened. Nothing was uploaded.' };
    file = folder.createFile(Utilities.newBlob(checked.bytes, 'application/pdf', checked.name));
  } catch (err) {
    log(`Calendar extra pages: upload not saved (${String(err).slice(0, 160)}).`);
    return { ok: false, message: 'The PDF could not be saved to Drive. Nothing was added.' };
  }
  try {
    ensurePrintExtraPagesSheet_(false).appendRow(extraPageSheetRow_(checked, file.getUrl(), extraPageTodayKey_()));
  } catch (err) {
    log(`Calendar extra pages: row not added (${String(err).slice(0, 160)}).`);
    return { ok: false, message: `The PDF is in the Calendar Extra Pages folder as "${checked.name}", but its row ` +
      'could not be added to the sheet. Add it there by hand.' };
  }
  const armed = queueExtraPageRebuild_();
  const label = (months.filter(m => m.key === checked.month)[0] || {}).label || checked.month;
  const where = `${checked.site || 'both sites'}, ${checked.layout === 'full' ? 'Full' : checked.layout === 'compact' ? 'Compact' : 'Full and Compact'}` +
    (checked.links ? '' : ', print PDF only');
  try {
    spoolOfficeNote(EXTRA_PAGE_DIGEST_SECTION, `"${checked.name}" added after the ${label} calendar (${where}) from the schedules page.`);
  } catch (err) {
    log(`Calendar extra pages: digest line not filed (${err}).`);
  }
  log(`Calendar extra pages: "${checked.name}" uploaded for ${checked.month} (${where}).`);
  return { ok: true, message: `Added after the ${label} calendar (${where}). ${extraPageWhenLine_(checked.month, armed)}` };
}

/**
 * The pages already added for the months the page offers, after the PIN.
 * Payload: { pin }. Returns { ok, rows: [{ row, month, label, site, calendar, links, name, error }] }.
 */
function extraPageList(payload) {
  const args = payload || {};
  const refusal = extraPagePinRefusal_(args.pin);
  if (refusal) return refusal;
  const months = extraPageUploadMonths_(extraPageTodayKey_(), EXTRA_PAGE_UPLOAD_MONTHS_AHEAD);
  const rows = readPrintExtraPageRows_().filter(r => months.some(m => m.key === r.month)).map(r => {
    let name = r.ref;
    const id = printExtraDriveId_(r.ref);
    if (id) {
      try { name = DriveApp.getFileById(id).getName(); } catch (e) { name = 'a PDF that could not be opened'; }
    }
    return {
      row: r.row,
      ref: r.ref,
      month: r.month,
      label: (months.filter(m => m.key === r.month)[0] || {}).label || r.month,
      site: r.site || 'Both sites',
      calendar: r.layout === 'full' ? 'Full' : r.layout === 'compact' ? 'Compact' : 'Full and Compact',
      links: !!r.links,
      name: String(name || ''),
      error: r.error || ''
    };
  });
  return { ok: true, rows };
}

/**
 * Takes one row off the sheet. Payload: { pin, row, month, name }. The row is
 * deleted only if it still holds that month and that PDF, since the sheet may
 * have changed since the list was drawn. The file stays in Drive.
 */
function extraPageRemove(payload) {
  const args = payload || {};
  const refusal = extraPagePinRefusal_(args.pin);
  if (refusal) return refusal;
  const rowNum = Math.floor(Number(args.row));
  try {
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(PRINT_EXTRA_SHEET);
    if (!sheet || !(rowNum >= 2) || rowNum > sheet.getLastRow()) {
      return { ok: false, message: 'That page is not on the sheet any more. Nothing was removed.' };
    }
    const now = printExtraRow_(sheet.getRange(rowNum, 1, 1, 5).getValues()[0], rowNum);
    if (now.month !== String(args.month || '') || now.ref !== String(args.ref || '')) {
      return { ok: false, message: 'The sheet changed since this list was drawn. Reload the page and try again. Nothing was removed.' };
    }
    sheet.deleteRow(rowNum);
  } catch (err) {
    log(`Calendar extra pages: row not removed (${String(err).slice(0, 160)}).`);
    return { ok: false, message: 'The row could not be removed. Nothing was changed.' };
  }
  const armed = queueExtraPageRebuild_();
  try {
    spoolOfficeNote(EXTRA_PAGE_DIGEST_SECTION, `A final page was taken off the ${String(args.month)} calendar from the schedules page.`);
  } catch (err) {
    log(`Calendar extra pages: digest line not filed (${err}).`);
  }
  return { ok: true, message: `Removed. ${extraPageWhenLine_(String(args.month), armed)}` };
}

/**
 * THE TRIGGER (one-off, armed by an upload or a removal). Publishes like
 * Rebuild Printed Schedules Now, without redrawing every picture. Waits while
 * a sync holds the workbook; gives up after EXTRA_PAGE_REBUILD_GIVE_UP_MS (the
 * morning build then catches up). Never throws.
 */
function rebuildPrintSchedulesAfterExtraPageUpload() {
  deleteSlicedJobResumeTriggers(EXTRA_PAGE_REBUILD_HANDLER);
  const props = PropertiesService.getScriptProperties();
  try {
    const since = Number(props.getProperty(EXTRA_PAGE_REBUILD_SINCE_PROP_KEY) || 0);
    if (!since) return;
    const done = why => {
      props.deleteProperty(EXTRA_PAGE_REBUILD_SINCE_PROP_KEY);
      if (why) log(`Calendar extra pages: rebuild not run (${why}); the morning build catches up.`);
    };
    if (!automationGateAllows('Printed schedules after a final page was added', true)) { done('automation is paused'); return; }
    if (!printChangeFeatureOn_()) { done('printed schedules or public pages are off'); return; }
    if (Date.now() - since > EXTRA_PAGE_REBUILD_GIVE_UP_MS) { done('waited too long for the workbook'); return; }
    if (isBootstrapActive() || workbookHeldElsewhere()) {
      armSlicedJobResume(EXTRA_PAGE_REBUILD_HANDLER, EXTRA_PAGE_REBUILD_RETRY_MS);
      return;
    }
    const startedAt = Date.now();
    const result = publishPublicPagesToGitHub_(getScheduleSnapshot_(false), { printForce: true });
    // A change made while this ran asked again; leave its mark for the next trigger.
    if (Number(props.getProperty(EXTRA_PAGE_REBUILD_SINCE_PROP_KEY) || 0) <= startedAt) {
      const again = ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === EXTRA_PAGE_REBUILD_HANDLER);
      if (!again) done('');
    }
    const printed = (result.pushed || []).filter(f => f.indexOf(`${PRINT_SCHEDULES_FOLDER}/`) === 0).length;
    log(`Printed schedules after a final page was added: ${result.ok ? `${printed} file(s) pushed` : `not published (${result.reason || ((result.failed || [])[0] || {}).error || 'unknown'})`}.`);
  } catch (err) {
    log(`Printed schedules after a final page was added failed (${String(err).slice(0, 160)}).`);
  }
}

/** The page. Everything from the workbook is set with textContent. */
function buildExtraPageUploadHtml(context) {
  const payload = JSON.stringify(JSON.stringify(context || {})).replace(/</g, '\\u003c');
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<style>
  :root { --ink: #1c3d3b; --muted: #4b6461; --line: #d6d0c4; --green: #1c4a44; }
  * { box-sizing: border-box; }
  body { font-family: Arial, Helvetica, sans-serif; color: var(--ink); background: #f7f2e8;
         margin: 0; padding: 16px; font-size: 16px; }
  main { max-width: 560px; margin: 0 auto; background: #fff; border-radius: 12px; padding: 20px;
         box-shadow: 0 1px 3px rgba(0,0,0,.15); }
  h1 { font-size: 22px; margin: 0 0 6px 0; }
  h2 { font-size: 18px; margin: 24px 0 6px 0; }
  p.hint { color: var(--muted); margin: 0 0 12px 0; line-height: 1.45; font-size: 15px; }
  label { display: block; margin-top: 14px; font-weight: bold; font-size: 15px; }
  input[type=text], input[type=password], select { width: 100%; padding: 12px; font-size: 16px; margin-top: 4px;
         border: 1px solid var(--line); border-radius: 8px; background: #fff; color: var(--ink); }
  input[type=file] { margin-top: 6px; font-size: 16px; width: 100%; }
  label.check { font-weight: normal; display: flex; gap: 10px; align-items: flex-start; }
  label.check input { width: 22px; height: 22px; margin: 0; flex: 0 0 auto; }
  button { background: var(--green); color: #fff; border: 0; border-radius: 8px; padding: 14px 18px;
           font-size: 17px; font-weight: bold; cursor: pointer; }
  button.main { width: 100%; margin-top: 20px; }
  button[disabled] { background: #9aa0a6; cursor: default; }
  button.remove { background: #fff; color: #b3261e; border: 1px solid #b3261e; padding: 8px 12px; font-size: 15px; }
  button.remove.sure { background: #b3261e; color: #fff; }
  #status { margin-top: 14px; min-height: 20px; font-weight: bold; line-height: 1.5; }
  .ok { color: #1e7b34; } .err { color: #b3261e; }
  #pinwrap, #listwrap, #blocked { display: none; }
  ul#list { list-style: none; padding: 0; margin: 0; }
  ul#list li { border-top: 1px solid #eee; padding: 10px 0; display: flex; gap: 10px; align-items: center; }
  ul#list li div { flex: 1; } ul#list .meta { color: var(--muted); font-size: 14px; }
</style>
</head>
<body>
<main>
  <h1>Add a final page to a calendar</h1>
  <p class="hint">The PDF you pick goes after the monthly calendar in its printable PDF, for example a Canva
    design saved as a PDF. The calendar pictures are not changed.</p>
  <p class="hint err" id="blocked"></p>

  <div id="pinwrap">
    <label for="pin">Staff PIN</label>
    <input id="pin" type="password" inputmode="numeric" autocomplete="off">
  </div>

  <label for="month">Which month</label>
  <select id="month"></select>

  <label for="site">Which calendar</label>
  <select id="site"></select>

  <label for="layout">Which version</label>
  <select id="layout">
    <option value="">Full and Compact</option>
    <option value="full">Full only</option>
    <option value="compact">Compact only</option>
  </select>

  <label class="check"><input id="links" type="checkbox" checked>
    <span>Also add it to the website's "this month" and "next month" PDF links. Leave this unticked to
    add it only to the dated PDF you print.</span></label>

  <label for="file">The PDF</label>
  <input id="file" type="file" accept="application/pdf,.pdf">

  <button class="main" id="go">Upload</button>
  <div id="status"></div>

  <div id="listwrap">
    <h2>Pages already added</h2>
    <ul id="list"></ul>
  </div>
</main>
<script>
(function () {
  var CTX = JSON.parse(${payload});
  var KEY = 'nhscExtraPagePin';
  function el(id) { return document.getElementById(id); }
  function say(text, cls) { var s = el('status'); s.textContent = text || ''; s.className = cls || ''; }
  function opt(sel, value, text) { var o = document.createElement('option'); o.value = value; o.textContent = text; sel.appendChild(o); }
  function pin() { return el('pin').value.trim(); }
  function savePin() { try { localStorage.setItem(KEY, pin()); } catch (e) {} }

  CTX.months.forEach(function (m) { opt(el('month'), m.key, m.label); });
  opt(el('site'), '', 'Both sites');
  CTX.sites.forEach(function (s) { opt(el('site'), s, s); });

  if (!CTX.pinSet) {
    var b = el('blocked');
    b.style.display = 'block';
    b.textContent = 'A staff PIN has to be set before pages can be added here (in the workbook: Admin, Sign-In & Door, Door Pages).';
    el('go').disabled = true;
    return;
  }
  el('pinwrap').style.display = 'block';
  try { el('pin').value = localStorage.getItem(KEY) || ''; } catch (e) {}
  if (!CTX.printOn) say('Printed schedules are not turned on yet, so a page added now waits until they are.', '');

  function drawList(result) {
    var list = el('list');
    list.textContent = '';
    if (!result || !result.ok) return;
    el('listwrap').style.display = 'block';
    if (!result.rows.length) {
      var none = document.createElement('li');
      none.textContent = 'None for these months yet.';
      list.appendChild(none);
      return;
    }
    result.rows.forEach(function (r) {
      var li = document.createElement('li');
      var text = document.createElement('div');
      var top = document.createElement('div');
      top.textContent = r.label + ': ' + r.name;
      var meta = document.createElement('div');
      meta.className = 'meta';
      meta.textContent = r.site + ', ' + r.calendar + (r.links ? '' : ', print PDF only') + (r.error ? '. Not used: ' + r.error : '');
      text.appendChild(top); text.appendChild(meta);
      var rm = document.createElement('button');
      rm.className = 'remove';
      rm.textContent = 'Remove';
      rm.addEventListener('click', function () {
        if (!rm.classList.contains('sure')) { rm.classList.add('sure'); rm.textContent = 'Tap again to remove'; return; }
        rm.disabled = true;
        say('Removing\u2026', '');
        google.script.run.withSuccessHandler(function (res) {
          say(res.message, res.ok ? 'ok' : 'err');
          loadList();
        }).withFailureHandler(function () { rm.disabled = false; say('That did not go through. Try again.', 'err'); })
          .extraPageRemove({ pin: pin(), row: r.row, month: r.month, ref: r.ref });
      });
      li.appendChild(text); li.appendChild(rm);
      list.appendChild(li);
    });
  }
  function loadList() {
    if (!pin()) return;
    google.script.run.withSuccessHandler(function (res) {
      if (res && res.needsPin) { el('listwrap').style.display = 'none'; return; }
      drawList(res);
    }).extraPageList({ pin: pin() });
  }
  el('pin').addEventListener('change', function () { savePin(); loadList(); });
  loadList();

  el('go').addEventListener('click', function () {
    var f = el('file').files && el('file').files[0];
    if (!pin()) { say('Type the staff PIN first.', 'err'); return; }
    if (!f) { say('Pick the PDF first.', 'err'); return; }
    if (f.size > CTX.maxMb * 1024 * 1024) { say('That file is over ' + CTX.maxMb + ' MB. Export it smaller from Canva.', 'err'); return; }
    el('go').disabled = true;
    say('Uploading\u2026', '');
    var reader = new FileReader();
    reader.onload = function () {
      var data = String(reader.result || '').replace(/^data:[^,]*,/, '');
      google.script.run.withSuccessHandler(function (res) {
        el('go').disabled = false;
        say(res.message, res.ok ? 'ok' : 'err');
        if (res.ok) { savePin(); el('file').value = ''; loadList(); }
      }).withFailureHandler(function () {
        el('go').disabled = false;
        say('The upload did not go through. Check the connection and try again.', 'err');
      }).extraPageUpload({
        pin: pin(), month: el('month').value, site: el('site').value, layout: el('layout').value,
        links: el('links').checked, fileName: f.name, data: data
      });
    };
    reader.onerror = function () { el('go').disabled = false; say('The file could not be read. Pick it again.', 'err'); };
    reader.readAsDataURL(f);
  });
})();
</script>
</body>
</html>`;
}
