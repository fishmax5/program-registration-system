// ============================================================================
// 99zzw — WHAT COPILOT KNOWS ABOUT EACH PERSON (December 2026)
// ============================================================================
//
// THE ASK. Max, Dec 17: work out how CoPilot (IAT's senior center database,
// the one the county reports come from) holds membership data, "and making a
// plan to bring its demographic, other info into our system smoothly — ideally,
// this can go beyond a one time pull and interface with it." Then, Dec 21, with
// the export timing out on our side and a copy of it sent over by CoPilot
// Support: "use the file he sent over to start other work", and "Build it".
//
// WHAT COPILOT OFFERS (Copilot Support, Dec 17–21). No API and no scheduled
// export. Reports ▸ Consumers ▸ Consumer Listing writes the chosen fields to
// ONE Excel file, and "Save Parameters/Run Report" remembers the choice per
// user, so a monthly export is a few clicks. The other direction is
// Activities Consumed ▸ Import, which takes a file of attendance keyed by the
// CoPilot Card ID. So the link is files both ways; this is the inbound half.
//
// WHAT THIS DOES. A dialog takes that Excel file, converts it to a temporary
// Google Sheet (Drive v2, which the project already enables), reads the
// listing, DELETES the temporary copy, and writes one row per person onto
// CoPilot_Consumers — with the Member_Roll name each one matched and how:
//   Name   — first + last, the roll's own key (normalizeNameKey), and exactly
//            one roll row has it. Two roll rows with one name is not a match.
//   Email  — no name match, and one roll row has this address.
//   Phone  — no name or email match, and one roll row has this number.
//   (blank) — not on the roll. Many of these are people last seen years ago.
// Phone and email are a FALLBACK and never a reason to merge anything: couples
// share both here (see 79's dedupe banner). This tab only says who matched; it
// changes nothing on Member_Roll.
//
// WHAT IT DOES NOT DO, ON PURPOSE.
//   - It never writes to Member_Roll, or to anything else. A load is a
//     snapshot, rewritten whole by the next load. Rich's worry (Oct 19) was
//     two copies drifting apart; one tab that is only ever replaced, and that
//     says when it was loaded, cannot drift — it is just old.
//   - It does not sort Household_Income into groups. CoPilot holds a decade
//     of spellings ("Over $71,400", "Alone: LESS then $37,470", "39,000 or
//     Less") and the groups the county and Rich want are not settled yet. The
//     raw value is kept so the grouping can be written once it is.
//   - It does not build the attendance file for CoPilot's import. That needs
//     the program-to-activity map staff are checking, and a Card ID for the
//     people who have none yet. Next step, separate change.
//
// WHY THE TAB IS HIDDEN. Race, ethnicity, income and veteran status are on
// it, and nothing else in the workbook holds them. It is created hidden so it
// is not one click away for everyone who opens the workbook; anyone who can
// edit the workbook can still unhide it, which the dialog says plainly.
// Deliberately NOT on 99zp's SYSTEM_TAB_NAMES list: that list re-hides its
// tabs, and somebody who unhides this one to work in it should not have it
// vanish the next morning.
//
// WHY ONE WRITE AND NOT A SLICED JOB. The project rule is that a bulk write
// started from a dialog is a sliced job (75). This one is a single setValues of
// a couple of thousand short rows onto a tab nothing else writes — there is no
// per-row work to run out of time on and nothing to resume. The slow part is
// the Drive conversion, which is one call either way.
//
// Behavior only. Its constants stand alone; SHEET_NAMES and HEADERS are read
// inside functions, never at load time.
// ============================================================================

/** The biggest file the dialog will take. A Consumer Listing of ~2,000 people is ~350 KB. */
const COPILOT_IMPORT_MAX_BYTES = 20 * 1024 * 1024;

/** Name of the temporary converted copy, so one left behind by a crash is recognizable in Drive. */
const COPILOT_IMPORT_TEMP_TITLE = 'CoPilot import (temporary, safe to delete)';

/**
 * CoPilot's column headings → this tab's columns. Every heading CoPilot's
 * Consumer Listing can write that we keep; a heading not here is ignored, and
 * a column here CoPilot did not send is left blank. Matched case- and
 * space-insensitively (copilotHeaderKey_), because the export pads some cells.
 * Where two CoPilot fields could fill one column, the first one that has a
 * value wins (Phone: the home number, then the primary, then the cell).
 */
const COPILOT_FIELD_SOURCES = {
  Last_Name: ['Last Name'],
  First_Name: ['First Name'],
  Aka_Name: ['Aka Name'],
  Card_ID: ['Card ID'],
  Client_ID: ['Client ID'],
  Is_Active: ['Is Active'],
  Member: ['Member'],
  Deceased: ['Deceased'],
  Deceased_Date: ['Deceased Date'],
  Last_Service: ['Date of Most Recent Service'],
  Date_Registered: ['Date Registered'],
  Birthdate: ['Birthdate'],
  Gender_Identity: ['Gender Identity', 'Gender Assigned at Birth'],
  Race: ['Race'],
  Ethnicity: ['Ethnicity'],
  Marital_Status: ['Marital Status'],
  Lives_Alone: ['Lives Alone'],
  Veteran: ['Veteran'],
  Household_Size: ['Household Size'],
  Household_Income: ['Household Income'],
  In_Poverty: ['In Poverty'],
  Address: ['Address'],
  City: ['City'],
  State: ['State'],
  Zip_Code: ['Zip Code'],
  Phone: ['Phone Number', 'Primary Phone', 'Cell Phone'],
  Email: ['Email Address']
};

/** A heading or field name reduced to letters and digits, lowercased. Pure. */
function copilotHeaderKey_(text) {
  return String(text || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * One cell as the text this tab stores. Pure.
 *
 * Dates come two ways: as Date objects once Drive has converted the file, and
 * as the literal text `=DATEVALUE("07/28/2022")` when the export is read some
 * other way (that is how CoPilot writes its date cells). Both become
 * yyyy-MM-dd so the column sorts. Padding is trimmed — the export pads zip
 * codes to fifty characters — and "n/a", "none" and "--" are kept as written:
 * deciding what counts as empty is the reader's call, not the loader's.
 */
function copilotCellText_(value) {
  if (value === null || value === undefined) return '';
  if (Object.prototype.toString.call(value) === '[object Date]') {
    if (isNaN(value.getTime())) return '';
    return Utilities.formatDate(value, TIMEZONE, 'yyyy-MM-dd');
  }
  const text = String(value).trim();
  const dateValue = /^=?\s*DATEVALUE\(\s*"(\d{1,2})\/(\d{1,2})\/(\d{4})"\s*\)$/i.exec(text);
  if (dateValue) {
    const pad = n => ('0' + n).slice(-2);
    return `${dateValue[3]}-${pad(dateValue[1])}-${pad(dateValue[2])}`;
  }
  return text;
}

/**
 * Where the listing's heading row is: the first row with both a First Name and
 * a Last Name heading. CoPilot puts three title lines above it (product, report
 * name, center), and a later version may put more, so it is found, not assumed.
 * Returns -1 when there is none — which is what the wrong report looks like. Pure.
 */
function copilotFindHeaderRow_(grid) {
  for (let r = 0; r < Math.min(grid.length, 25); r++) {
    const keys = (grid[r] || []).map(copilotHeaderKey_);
    if (keys.indexOf('firstname') !== -1 && keys.indexOf('lastname') !== -1) return r;
  }
  return -1;
}

/**
 * The listing as records: one { Column: text } per person, in this tab's
 * column names. Rows with no first or last name are not people (blank rows,
 * a footer) and are dropped. Pure.
 */
function copilotRecordsFromGrid_(grid) {
  const headerRow = copilotFindHeaderRow_(grid);
  if (headerRow === -1) return { ok: false, records: [], missing: [] };
  const keys = grid[headerRow].map(copilotHeaderKey_);
  const sources = {};
  const missing = [];
  Object.keys(COPILOT_FIELD_SOURCES).forEach(column => {
    const indexes = COPILOT_FIELD_SOURCES[column]
      .map(h => keys.indexOf(copilotHeaderKey_(h)))
      .filter(i => i !== -1);
    sources[column] = indexes;
    if (!indexes.length) missing.push(column);
  });
  const records = [];
  grid.slice(headerRow + 1).forEach(row => {
    const record = {};
    Object.keys(sources).forEach(column => {
      let text = '';
      for (const i of sources[column]) {
        text = copilotCellText_(row[i]);
        if (text) break;
      }
      record[column] = text;
    });
    if (record.First_Name || record.Last_Name) records.push(record);
  });
  return { ok: true, records: records, missing: missing };
}

/**
 * Who each CoPilot person is on Member_Roll. Pure.
 *
 * rollRows are Member_Roll rows in HEADERS.Member_Roll order. Returns one
 * { rollName, how } per record ('Name', 'Email', 'Phone', or '' with no
 * rollName). A key that more than one roll row shares matches nobody: two
 * Jane Smiths, or a couple on one phone, are exactly where a guess would be
 * wrong, so they are left for a person to sort out.
 */
function copilotMatchToRoll_(records, rollRows) {
  const map = getIndexMap(HEADERS.Member_Roll);
  const byName = {};
  const byEmail = {};
  const byPhone = {};
  const add = (index, key, name) => {
    if (!key) return;
    if (!index[key]) index[key] = [];
    if (index[key].indexOf(name) === -1) index[key].push(name);
  };
  rollRows.forEach(row => {
    const name = String(row[map['Name']] || '').trim();
    if (!name) return;
    const first = String(row[map['First_Name']] || '').trim();
    const last = String(row[map['Last_Name']] || '').trim();
    add(byName, normalizeNameKey(name), name);
    if (first || last) add(byName, normalizeNameKey(`${first} ${last}`), name);
    const display = String(row[map['Display_Name']] || '').trim();
    if (display) add(byName, normalizeNameKey(display), name);
    add(byEmail, householdEmailKey(row[map['Email']]), name);
    add(byPhone, householdPhoneKey(row[map['Phone']]), name);
  });
  const only = (index, key) => (key && index[key] && index[key].length === 1 ? index[key][0] : '');
  return records.map(record => {
    const nameKey = normalizeNameKey(`${record.First_Name} ${record.Last_Name}`);
    let rollName = only(byName, nameKey);
    if (rollName) return { rollName: rollName, how: 'Name' };
    if (record.Aka_Name) {
      rollName = only(byName, normalizeNameKey(`${record.Aka_Name} ${record.Last_Name}`));
      if (rollName) return { rollName: rollName, how: 'Name' };
    }
    rollName = only(byEmail, householdEmailKey(record.Email));
    if (rollName) return { rollName: rollName, how: 'Email' };
    rollName = only(byPhone, householdPhoneKey(record.Phone));
    if (rollName) return { rollName: rollName, how: 'Phone' };
    return { rollName: '', how: '' };
  });
}

/** The tab's rows, sorted by last then first name, in HEADERS.CoPilot_Consumers order. Pure. */
function copilotConsumerRows_(records, matches, loadedOn) {
  const headers = HEADERS.CoPilot_Consumers;
  const rows = records.map((record, i) => headers.map(column => {
    if (column === 'Roll_Name') return matches[i].rollName;
    if (column === 'Roll_Match') return matches[i].how;
    if (column === 'Loaded_On') return loadedOn;
    return record[column] === undefined ? '' : record[column];
  }));
  const last = headers.indexOf('Last_Name');
  const first = headers.indexOf('First_Name');
  rows.sort((a, b) => String(a[last]).localeCompare(String(b[last]), 'en', { sensitivity: 'base' }) ||
    String(a[first]).localeCompare(String(b[first]), 'en', { sensitivity: 'base' }));
  return rows;
}

/** The counts the dialog reports. Pure. */
function copilotLoadSummary_(records, matches, rollCount) {
  const truthy = v => /^(true|yes|y)$/i.test(String(v || '').trim());
  const matchedRoll = {};
  matches.forEach(m => { if (m.rollName) matchedRoll[m.rollName] = true; });
  const summary = {
    people: records.length,
    matched: matches.filter(m => m.rollName).length,
    byName: matches.filter(m => m.how === 'Name').length,
    byEmail: matches.filter(m => m.how === 'Email').length,
    byPhone: matches.filter(m => m.how === 'Phone').length,
    rollNotInCopilot: Math.max(0, rollCount - Object.keys(matchedRoll).length),
    noCardId: records.filter(r => !r.Card_ID).length,
    deceased: records.filter(r => truthy(r.Deceased)).length
  };
  summary.notMatched = summary.people - summary.matched;
  return summary;
}

/**
 * The upload. Called from the dialog with the file as base64. Converts it to a
 * temporary Google Sheet, reads it, deletes the copy, and rewrites the tab.
 * Returns { ok, message, summary } — never throws to the dialog.
 */
function loadCoPilotExport(base64, fileName) {
  let tempId = '';
  try {
    const bytes = Utilities.base64Decode(String(base64 || ''));
    if (!bytes.length) return { ok: false, message: 'That file was empty. Nothing was loaded.' };
    if (bytes.length > COPILOT_IMPORT_MAX_BYTES) {
      return { ok: false, message: 'That file is larger than 20 MB, which is not a Consumer Listing. Nothing was loaded.' };
    }
    // An .xlsx is a zip; a zip starts with "PK". Checked on the bytes, not the name.
    if (bytes[0] !== 0x50 || bytes[1] !== 0x4B) {
      return { ok: false, message: 'That is not an Excel (.xlsx) file. Choose the Excel output of the Consumer Listing. Nothing was loaded.' };
    }
    const blob = Utilities.newBlob(bytes,
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', String(fileName || 'copilot.xlsx'));
    const temp = Drive.Files.insert({ title: COPILOT_IMPORT_TEMP_TITLE, mimeType: MimeType.GOOGLE_SHEETS }, blob, { convert: true });
    tempId = temp.id;

    const book = SpreadsheetApp.openById(tempId);
    const listing = book.getSheetByName('Listing') || book.getSheets()[0];
    const parsed = copilotRecordsFromGrid_(listing.getDataRange().getValues());
    if (!parsed.ok || !parsed.records.length) {
      return { ok: false, message: 'No First Name and Last Name columns were found. Is this the Consumer Listing report? Nothing was loaded.' };
    }

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const roll = readSimpleTableValues(ss.getSheetByName(SHEET_NAMES.MEMBER_ROLL), HEADERS.Member_Roll);
    const matches = copilotMatchToRoll_(parsed.records, roll);
    const loadedOn = Utilities.formatDate(new Date(), TIMEZONE, 'yyyy-MM-dd HH:mm');
    const rows = copilotConsumerRows_(parsed.records, matches, loadedOn);
    writeCoPilotConsumersTab_(ss, rows);

    const summary = copilotLoadSummary_(parsed.records, matches, roll.length);
    summary.missing = parsed.missing;
    log(`loadCoPilotExport: ${summary.people} people, ${summary.matched} on the roll, ${summary.noCardId} without a Card ID.`);
    return { ok: true, message: copilotSummaryMessage_(summary), summary: summary };
  } catch (err) {
    log(`⚠️ loadCoPilotExport failed: ${err}`);
    return { ok: false, message: `The file could not be read (${err.message || err}). Nothing on the tab was changed.` };
  } finally {
    // The temporary copy holds every member's details. It goes, whatever happened above.
    if (tempId) {
      try { Drive.Files.remove(tempId); } catch (err) {
        log(`⚠️ Could not delete the temporary CoPilot copy (${tempId}): ${err}. Look for "${COPILOT_IMPORT_TEMP_TITLE}" in Drive.`);
      }
    }
  }
}

/** What the dialog says after a load. Pure. */
function copilotSummaryMessage_(s) {
  const lines = [
    `Loaded ${s.people} people from CoPilot.`,
    `${s.matched} matched someone on the Member Roll (${s.byName} by name, ${s.byEmail} by email, ${s.byPhone} by phone); ${s.notMatched} did not.`,
    `${s.rollNotInCopilot} people on the Member Roll are not in this file.`,
    `${s.noCardId} have no CoPilot Card ID, so CoPilot's attendance import cannot place them yet.`
  ];
  if (s.deceased) lines.push(`${s.deceased} are marked deceased in CoPilot.`);
  if (s.missing && s.missing.length) {
    lines.push(`Not in this export, left blank: ${s.missing.join(', ')}.`);
  }
  return lines.join('\n');
}

/**
 * Rewrites the tab whole: headings, then rows. Created hidden the first time
 * (see the banner); after that its visibility is whoever last changed it.
 */
function writeCoPilotConsumersTab_(ss, rows) {
  const name = SHEET_NAMES.COPILOT_CONSUMERS;
  const existed = !!ss.getSheetByName(name);
  const sheet = getOrCreateSheet(ss, name);
  const headers = HEADERS.CoPilot_Consumers;
  ensureSheetColumns(sheet, headers.length);
  sheet.clearContents();
  const values = [headers].concat(rows);
  if (sheet.getMaxRows() < values.length) sheet.insertRowsAfter(sheet.getMaxRows(), values.length - sheet.getMaxRows());
  sheet.getRange(1, 1, values.length, headers.length).setValues(values);
  sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
  try { sheet.setFrozenRows(1); } catch (err) { /* cosmetic */ }
  if (!existed) {
    try { sheet.hideSheet(); } catch (err) { log(`ℹ️ ${name} could not be hidden: ${err}`); }
  }
  return sheet;
}

/** The menu item. Open to everyone: a load replaces one hidden snapshot tab and touches nothing else. */
function showCoPilotImportDialog() {
  const html = HtmlService.createHtmlOutput(buildCoPilotImportHtml())
    .setWidth(560)
    .setHeight(420);
  SpreadsheetApp.getUi().showModalDialog(html, 'Load a CoPilot Export');
}

/**
 * The dialog's markup. Nothing from the workbook is interpolated into it; the
 * result is written with textContent. Inline, like every other dialog here.
 */
function buildCoPilotImportHtml() {
  return `
<style>
  body { font-family: Arial, Helvetica, sans-serif; font-size: 13px; color: #222; margin: 12px; }
  h3 { margin: 0 0 6px 0; font-size: 15px; }
  p.hint { color: #555; margin: 0 0 10px 0; line-height: 1.4; }
  .row { margin: 12px 0; }
  button { background: #1155CC; color: #fff; border: 0; border-radius: 4px; padding: 8px 16px;
           font-size: 13px; cursor: pointer; }
  button[disabled] { background: #9aa0a6; cursor: default; }
  #status { margin-top: 12px; white-space: pre-wrap; line-height: 1.5; }
  .ok { color: #188038; } .err { color: #C5221F; }
</style>
<h3>Load CoPilot's Consumer Listing</h3>
<p class="hint">
  In CoPilot, run Reports &rsaquo; Consumers &rsaquo; Consumer Listing with Excel as the output,
  then choose that file here. Each load replaces the <b>CoPilot_Consumers</b> tab and shows who
  matched someone on the Member Roll. Nothing else in the workbook changes.
</p>
<p class="hint">
  The tab holds members' demographics and income, so it starts hidden. Anyone who can edit this
  workbook can still unhide it.
</p>
<div class="row"><input type="file" id="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"></div>
<div class="row"><button id="go" onclick="load()">Load this file</button></div>
<div id="status"></div>
<script>
  function load() {
    var f = document.getElementById('file').files[0];
    if (!f) { say('Choose the Excel file first.', 'err'); return; }
    document.getElementById('go').disabled = true;
    say('Reading the file… this can take a minute.', '');
    var reader = new FileReader();
    reader.onload = function () {
      var text = String(reader.result || '');
      var base64 = text.slice(text.indexOf(',') + 1);
      google.script.run
        .withSuccessHandler(function (result) {
          document.getElementById('go').disabled = false;
          say(result.message, result.ok ? 'ok' : 'err');
        })
        .withFailureHandler(function (err) {
          document.getElementById('go').disabled = false;
          say('Failed: ' + err.message, 'err');
        })
        .loadCoPilotExport(base64, f.name);
    };
    reader.readAsDataURL(f);
  }
  function say(msg, cls) {
    var el = document.getElementById('status');
    el.textContent = msg;
    el.className = cls;
  }
</script>`;
}
