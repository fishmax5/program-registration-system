// ============================================================================
// 99zzv — ADD A FINAL PAGE FROM THE WEBSITE (December 2026)
// ============================================================================
//
// THE ASK. Max, Dec 21, after Calendar Extra Pages shipped (99zzs): "id like to
// upload the file on the website rather than through the sheet", then "Build
// the PIN page", then, of that page: "just let me upload straight to the site
// without taking me elsewhere". So each month card on the printed schedules
// page (the gallery 99zzs publishes) has an "Add a page after this calendar"
// box: pick the PDF, press Upload. The month and site come from the card;
// Full and Compact and the website links are ticked by default. The box posts
// to this web app's doPost; the staff PIN is typed once and kept on that
// device. A card whose PDF has extra pages has "Remove the extra page".
// (The first version was a separate ?mode=extra-page page; it is gone.)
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
// "Remove the extra page" (two taps) deletes that month's rows for that site,
// and a both-sites row with them, and rebuilds. The files stay in Drive.
//
// WHY A PIN, AND WHY ONLY WITH ONE SET. The boxes sit on a public page and
// write to files the public downloads. The door pages write freely when no
// PIN is set ("anyone in the organization" deployments); this refuses
// instead, since an open upload onto a public PDF must not happen by default.
// The PIN is the door's own (60), set from Door Pages (links & PIN). After
// EXTRA_PAGE_MAX_WRONG_PINS wrong PINs in an hour it stops answering for the
// hour, since anyone can post to it.
//
// LIMITS. A PDF only (checked by its first bytes, not its name), at most
// PRINT_EXTRA_MAX_BYTES (15 MB, the same cap the build reads with), for this
// month or the next EXTRA_PAGE_UPLOAD_MONTHS_AHEAD months — a build reads only
// this month and next, so a later month's row waits for its month, as a row
// typed on the sheet does.
//
// Behavior only. Its constants stand alone; nothing reads it at load time.
// doPost lives here because this is the only thing the web app takes a POST
// for; a second POST use would need a dispatcher of its own.
// ============================================================================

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

/**
 * Wrong PINs allowed per hour before the upload stops answering for the hour.
 * The upload boxes post from a public page, so guessing a short PIN by script
 * has to cost something.
 */
const EXTRA_PAGE_MAX_WRONG_PINS = 10;
const EXTRA_PAGE_WRONG_PIN_CACHE_KEY = 'extraPageWrongPins';

function extraPageWrongPins_(add) {
  try {
    const cache = CacheService.getScriptCache();
    let n = Number(cache.get(EXTRA_PAGE_WRONG_PIN_CACHE_KEY) || 0);
    if (add) { n += 1; cache.put(EXTRA_PAGE_WRONG_PIN_CACHE_KEY, String(n), 3600); }
    return n;
  } catch (e) {
    return 0;
  }
}

/** A refusal when this request may not change anything, else null. A PIN must be SET, not merely right. */
function extraPagePinRefusal_(pin) {
  if (extraPageWrongPins_(false) >= EXTRA_PAGE_MAX_WRONG_PINS) {
    return { ok: false, message: 'Too many wrong PINs. Try again in an hour. Nothing was changed.' };
  }
  if (!isCheckInPinSet()) {
    return {
      ok: false,
      message: 'A staff PIN has to be set before pages can be added here (Admin ▸ Sign-In & Door ▸ ' +
        'Door Pages (links & PIN)). Nothing was changed.'
    };
  }
  if (!checkInPinAccepted(pin)) {
    extraPageWrongPins_(true);
    return { ok: false, needsPin: true, message: 'Wrong PIN. Nothing was changed.' };
  }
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
 * Takes the extra pages off one month's calendar at one site, from the
 * schedules page's "Remove the extra page" button. Payload: { pin, month, site }.
 * A row with a blank Site is on both sites' calendars, so removing it from one
 * card removes it from both, and the message says so. Files stay in Drive.
 */
function extraPageRemoveFor(payload) {
  const args = payload || {};
  const refusal = extraPagePinRefusal_(args.pin);
  if (refusal) return refusal;
  const month = String(args.month || '').trim();
  const site = String(args.site || '').trim();
  if (!/^\d{4}-\d{2}$/.test(month)) return { ok: false, message: 'That month could not be read. Nothing was removed.' };
  let removed = 0;
  let both = 0;
  try {
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(PRINT_EXTRA_SHEET);
    const rows = readPrintExtraPageRows_().filter(r => r.month === month && (!r.site || r.site === site));
    // Bottom up, so a deleted row does not move the ones still to go.
    rows.sort((a, b) => b.row - a.row).forEach(r => {
      sheet.deleteRow(r.row);
      removed += 1;
      if (!r.site) both += 1;
    });
  } catch (err) {
    log(`Calendar extra pages: rows not removed (${String(err).slice(0, 160)}).`);
    return { ok: false, message: 'The page could not be removed. Nothing was changed.' };
  }
  if (!removed) return { ok: true, message: 'There was no extra page on the sheet for this calendar any more.' };
  const armed = queueExtraPageRebuild_();
  try {
    spoolOfficeNote(EXTRA_PAGE_DIGEST_SECTION, `${removed} final page(s) taken off the ${month} ${site} calendar from the schedules page.`);
  } catch (err) {
    log(`Calendar extra pages: digest line not filed (${err}).`);
  }
  return {
    ok: true,
    message: `Removed${both ? ' (it was on both sites, so it is off both)' : ''}. ${extraPageWhenLine_(month, armed)}`
  };
}

/**
 * THE UPLOAD BOXES ON THE SCHEDULES PAGE post here (Max, Dec 21: "just let me
 * upload straight to the site without taking me elsewhere"). The body is JSON
 * sent as text/plain, which a browser posts from another site without asking
 * first; the answer is JSON. Only two actions, each PIN-checked by the
 * function it calls. Never throws.
 */
function doPost(e) {
  let result;
  try {
    const body = JSON.parse(String((e && e.postData && e.postData.contents) || '{}'));
    const action = String(body.action || '');
    if (action === 'upload') result = extraPageUpload(body);
    else if (action === 'remove') result = extraPageRemoveFor(body);
    else result = { ok: false, message: 'Unknown request.' };
  } catch (err) {
    log(`Calendar extra pages: a post could not be read (${String(err).slice(0, 160)}).`);
    result = { ok: false, message: 'The request could not be read. Nothing was changed.' };
  }
  return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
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
