// ============================================================================
// 99zt. MEMBERSHIP APPLICATION ALERT
//
// Someone fills in the membership application (the form whose id is on Config)
// and Caroline gets one email: every question and answer laid out as a table,
// and a link to the spreadsheet the form's responses land in.
//
// An installable form-submit trigger on THAT form, made by
// installMembershipApplicationAlert() (Admin menu). It is deliberately not in
// writeTriggers(): the form is not one of ours, and "Check Triggers" should not
// be able to quietly remove it — resetTriggersForHandler() only touches the
// handlers it is told about. Not pausable and not rationed, like notifyAdmin:
// one message per application is the whole volume.
//
// THE SAME TRIGGER PUTS THE APPLICANT ON THE MEMBER ROLL (December 2026). An
// online application used to reach Caroline's inbox and nowhere else: nobody
// was on Member_Roll until they registered for something, so a new member
// could not be found at the door or in Quick Mark, and the office was asking
// how to add them by hand. Now the applicant's name, phone and email go onto
// the roll as they are submitted (99zt-b, below), and a one-time menu item
// puts every application already on the form there too. Paper applications
// still go in through Add Members to the Roll (79) — this covers only what the
// form itself can see.
// ============================================================================

const MEMBERSHIP_ALERT_HANDLER = 'onMembershipApplicationSubmit';
const MEMBERSHIP_ALERT_RECIPIENT = 'carolinemeiers@newhorizonsseniorcenter.org';

/** Admin menu: (re)install the submit trigger on the membership form. Idempotent. */
function installMembershipApplicationAlert() {
  if (!requireAuthorizedAdmin('Install Membership Application Alert')) return;
  const ui = SpreadsheetApp.getUi();
  const formId = getMembershipFormId();
  if (!formId) {
    ui.alert('Membership Application Alert',
      'No Membership Application form is set on Config, so there is nothing to watch.', ui.ButtonSet.OK);
    return;
  }
  let form;
  try {
    form = FormApp.openById(formId);
  } catch (err) {
    ui.alert('Membership Application Alert',
      `This account cannot open the membership form (${err}).`, ui.ButtonSet.OK);
    return;
  }
  ScriptApp.getProjectTriggers().forEach(t => {
    if (t.getHandlerFunction() === MEMBERSHIP_ALERT_HANDLER) ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger(MEMBERSHIP_ALERT_HANDLER).forForm(form).onFormSubmit().create();
  log(`Membership application alert installed on "${form.getTitle()}" → ${MEMBERSHIP_ALERT_RECIPIENT}.`);
  ui.alert('Membership Application Alert',
    `Done. ${MEMBERSHIP_ALERT_RECIPIENT} will be emailed each time "${form.getTitle()}" is submitted.`,
    ui.ButtonSet.OK);
}

/** The trigger handler. Never throws: a failed email goes to the office digest. */
function onMembershipApplicationSubmit(e) {
  try {
    const response = e && e.response;
    if (!response) return;
    const formId = getMembershipFormId();
    const form = e.source || (formId ? FormApp.openById(formId) : null);
    const message = buildMembershipApplicationEmail_(response, membershipResponsesUrl_(form));
    MailApp.sendEmail({
      to: MEMBERSHIP_ALERT_RECIPIENT,
      replyTo: MAIL_REPLY_TO,
      name: MAIL_SENDER_NAME,
      subject: message.subject,
      body: message.text,
      htmlBody: message.html,
      name: 'New Horizons registration system'
    });
  } catch (err) {
    log(`⚠️ Membership application alert failed: ${err}`);
    spoolOfficeNote('Membership applications',
      `A new membership application came in but the email to ${MEMBERSHIP_ALERT_RECIPIENT} failed (${err}). ` +
      `Check the form's responses.`);
  }
  // Its own guard, AFTER the email: a roll that cannot be written must not
  // cost Caroline the alert, and a failed alert must not keep the applicant
  // off the roll. addMembershipResponsesToRoll_() never throws.
  if (e && e.response) addMembershipResponsesToRoll_([e.response]);
}

/** The responses spreadsheet's link, falling back to the form's own summary. */
function membershipResponsesUrl_(form) {
  if (!form) return '';
  try {
    if (form.getDestinationType() === FormApp.DestinationType.SPREADSHEET) {
      return SpreadsheetApp.openById(form.getDestinationId()).getUrl();
    }
  } catch (err) {
    log(`ℹ️ Could not open the membership responses spreadsheet (${err}).`);
  }
  try { return form.getEditUrl(); } catch (err) { return ''; }
}

function membershipHtmlEscape_(value) {
  return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/\n/g, '<br>');
}

/** One answer as readable text: arrays (checkboxes, grids) are flattened. */
function membershipAnswerText_(answer) {
  if (Array.isArray(answer)) {
    return answer.map(membershipAnswerText_).filter(Boolean).join(', ');
  }
  return answer === null || answer === undefined ? '' : String(answer);
}

/** Pure: {subject, text, html} for one FormResponse and the sheet link. */
function buildMembershipApplicationEmail_(response, sheetUrl) {
  const rows = response.getItemResponses().map(ir => ({
    question: String(ir.getItem().getTitle() || '(untitled question)'),
    answer: membershipAnswerText_(ir.getResponse()) || '—'
  }));
  const nameRow = rows.filter(r => /name/i.test(r.question) && r.answer !== '—')[0];
  const subject = `New membership application${nameRow ? ` — ${nameRow.answer}` : ''}`;

  const text = [subject, '']
    .concat(rows.map(r => `${r.question}\n  ${r.answer}`))
    .concat(sheetUrl ? ['', `All applications: ${sheetUrl}`] : [])
    .join('\n');

  const tableRows = rows.map(r =>
    `<tr><td style="padding:6px 12px 6px 0;vertical-align:top;color:#555;font-weight:bold">` +
    `${membershipHtmlEscape_(r.question)}</td>` +
    `<td style="padding:6px 0;vertical-align:top">${membershipHtmlEscape_(r.answer)}</td></tr>`).join('');
  const html = `<div style="font-family:Arial,sans-serif;font-size:14px">` +
    `<h2 style="margin:0 0 12px">${membershipHtmlEscape_(subject)}</h2>` +
    `<table style="border-collapse:collapse">${tableRows}</table>` +
    (sheetUrl
      ? `<p style="margin-top:16px"><a href="${membershipHtmlEscape_(sheetUrl)}">Open the membership applications sheet</a></p>`
      : '') +
    `</div>`;
  return { subject, text, html };
}

// ---------------------------------------------------------------------------
// 99zt-b. The applicant onto the member roll
//
// WHAT IS TAKEN: first name, last name, phone, email — the four things the
// roll is for. Nothing else on the application (health, benefits, the rest)
// goes anywhere near the workbook: it stays on the form's own response sheet,
// which is where Caroline already works from it.
//
// WHICH QUESTION IS WHICH is read from the question titles, because the form
// is staff-edited and its order is not ours. "Emergency Contact Phone(s)" says
// phone and "Emergency Contact Name" says name, so anything about an emergency
// contact — or the doctor, whose name and phone the form also asks for — is
// skipped before the matching starts. A middle initial is left out
// of the name on purpose: the roll is keyed on the Name string, and "Sharon E
// Strong" would sit beside the "Sharon Strong" she registers as.
//
// AN APPLICANT ALREADY ON THE ROLL is not added twice: blank phone/email are
// filled (never overwritten — the same rule as the door's sign-up, 74) and the
// note is added once. Everybody goes through writeMemberRollTab(), the one
// writer (79), so the dedupe and the sorting are the roll's own.
//
// A TEST SUBMISSION ("test tester") is skipped: the form has been tried out by
// staff, and a stranger called Test on the door's search box helps nobody.
// ---------------------------------------------------------------------------

/** What every applicant's Staff_Notes starts with. Also how a repeat is recognised. */
const MEMBERSHIP_ROLL_NOTE = 'Online membership application';

/**
 * How long a form-submit trigger waits for the workbook. Longer than the
 * desk's few seconds: nobody is standing at a counter, and a sync holding the
 * workbook usually lets go within the minute.
 */
const MEMBERSHIP_ROLL_LOCK_WAIT_MS = 60 * 1000;

/**
 * Pure: [{question, answer}] into { first, last, phone, email }, or null when
 * the application names nobody (or is a staff test).
 */
function membershipApplicantFromAnswers_(answers) {
  const out = { first: '', last: '', full: '', phone: '', email: '' };
  (answers || []).forEach(a => {
    const q = String((a && a.question) || '').toLowerCase();
    const value = String((a && a.answer) || '').replace(/\s+/g, ' ').trim();
    if (!value || /emergency|next of kin|relation|doctor|physician/.test(q)) return;
    if (/\bfirst\b/.test(q) && /name/.test(q)) { if (!out.first) out.first = value; return; }
    if ((/\blast\b/.test(q) && /name/.test(q)) || /surname/.test(q)) { if (!out.last) out.last = value; return; }
    if (/middle/.test(q)) return;
    if (/e-?mail/.test(q)) { if (!out.email) out.email = value; return; }
    if (/phone|telephone/.test(q)) { if (!out.phone) out.phone = value; return; }
    if (/\bname\b/.test(q) && !out.full) out.full = value;
  });
  if (!out.first && !out.last && out.full) {
    const parts = splitPersonName(out.full);
    out.first = parts.first;
    out.last = parts.last;
  }
  if (!out.first && !out.last) return null;
  if (/^test/i.test(out.first) && /^test/i.test(out.last)) return null;
  return { first: out.first, last: out.last, phone: out.phone, email: out.email };
}

/** One FormResponse into an applicant ({...} or null), with when it was submitted. */
function membershipApplicantFromResponse_(response) {
  const answers = response.getItemResponses().map(ir => ({
    question: String(ir.getItem().getTitle() || ''),
    answer: membershipAnswerText_(ir.getResponse())
  }));
  const applicant = membershipApplicantFromAnswers_(answers);
  if (!applicant) return null;
  let when = null;
  try { when = response.getTimestamp(); } catch (err) { when = null; }
  applicant.when = when || new Date();
  return applicant;
}

/**
 * Pure apart from the date label: puts applicants onto roll rows IN PLACE.
 * Returns { added: [names], updated: [names], unchanged: [names] }.
 */
function applyMembershipApplicantsToRollRows_(rows, map, headers, applicants, corrections) {
  const result = { added: [], updated: [], unchanged: [] };
  const byKey = {};
  rows.forEach(row => {
    const key = normalizeNameKey(row[map['Name']]);
    if (key && !byKey[key]) byKey[key] = row;
  });
  (applicants || []).forEach(applicant => {
    if (!applicant) return;
    const name = canonicalMemberName(composeMemberName(applicant.first, applicant.last), corrections);
    const key = normalizeNameKey(name);
    if (!key) return;
    const note = `${MEMBERSHIP_ROLL_NOTE} (${formatDateLabel(applicant.when || new Date())})`;
    const phone = String(applicant.phone || '').trim();
    const email = String(applicant.email || '').trim();
    const existing = byKey[key];
    if (existing) {
      let changed = false;
      if (phone && !String(existing[map['Phone']] || '').trim()) { existing[map['Phone']] = phone; changed = true; }
      if (email && !String(existing[map['Email']] || '').trim()) { existing[map['Email']] = email; changed = true; }
      const notes = String(existing[map['Staff_Notes']] || '');
      if (notes.indexOf(MEMBERSHIP_ROLL_NOTE) === -1) {
        existing[map['Staff_Notes']] = mergeNoteText(notes, note);
        changed = true;
      }
      (changed ? result.updated : result.unchanged).push(name);
      return;
    }
    const row = new Array(headers.length).fill('');
    row[map['Name']] = name;
    row[map['First_Name']] = String(applicant.first || '').trim();
    row[map['Last_Name']] = String(applicant.last || '').trim();
    row[map['Status']] = 'Active';
    row[map['Phone']] = phone;
    row[map['Email']] = email;
    // Zero, not one: Times_Seen counts registrations, and an applicant has
    // none yet. Their first sign-up is counted by the next refresh (40).
    row[map['Times_Seen']] = 0;
    row[map['Staff_Notes']] = note;
    rows.push(row);
    byKey[key] = row;
    result.added.push(name);
  });
  return result;
}

/**
 * FormResponses onto Member_Roll, under the workbook lock. Never throws: a
 * failure files one line for the office digest (88) naming who to add by hand.
 * Returns the apply result, or null when nothing was written.
 */
function addMembershipResponsesToRoll_(responses) {
  let applicants = [];
  try {
    applicants = (responses || []).map(membershipApplicantFromResponse_).filter(Boolean);
  } catch (err) {
    log(`⚠️ Could not read a membership application for the roll: ${err}`);
    spoolOfficeNote('Membership applications',
      `A membership application could not be read for the member roll (${err}). ` +
      `Add the applicant with Coordinator ▸ Rosters & Sharing ▸ Add Members to the Roll.`);
    return null;
  }
  if (!applicants.length) return null;
  const names = applicants.map(a => composeMemberName(a.first, a.last)).join(', ');
  try {
    const result = withScriptLock(MEMBERSHIP_ROLL_LOCK_WAIT_MS, () => {
      const read = readMemberRollRows();
      const headers = HEADERS.Member_Roll;
      const applied = applyMembershipApplicantsToRollRows_(read.rows, getIndexMap(headers), headers,
        applicants, readMemberNameCorrections());
      if (applied.added.length || applied.updated.length) writeMemberRollTab(read.sheet, read.rows);
      return applied;
    }, null, 'membership application');
    if (!result) {
      spoolOfficeNote('Membership applications',
        `${names} applied online, but the workbook was busy so they are not on the member roll yet. ` +
        `Add them with Coordinator ▸ Rosters & Sharing ▸ Add Members to the Roll.`);
      return null;
    }
    log(`Membership applications onto the roll: ${result.added.length} added, ` +
      `${result.updated.length} updated, ${result.unchanged.length} already there.`);
    return result;
  } catch (err) {
    log(`⚠️ Membership applicant(s) not added to the roll: ${err}`);
    spoolOfficeNote('Membership applications',
      `${names} applied online, but adding them to the member roll failed (${err}). ` +
      `Add them with Coordinator ▸ Rosters & Sharing ▸ Add Members to the Roll.`);
    return null;
  }
}

/**
 * Admin ▸ One-Time Jobs: every application already on the form, onto the roll.
 * Safe to run again — an applicant already there gains nothing the second time.
 */
function addPastMembershipApplicationsToRoll() {
  const ui = SpreadsheetApp.getUi();
  const formId = getMembershipFormId();
  if (!formId) {
    ui.alert('Add Online Applications to the Roll',
      'No Membership Application form is set on Config.', ui.ButtonSet.OK);
    return;
  }
  let responses;
  try {
    responses = FormApp.openById(formId).getResponses();
  } catch (err) {
    ui.alert('Add Online Applications to the Roll',
      `This account cannot open the membership form (${err}).`, ui.ButtonSet.OK);
    return;
  }
  const result = addMembershipResponsesToRoll_(responses);
  ui.alert('Add Online Applications to the Roll', result
    ? `${responses.length} application(s) read. ${result.added.length} added to the member roll, ` +
      `${result.updated.length} already there and updated, ${result.unchanged.length} already there.`
    : `${responses.length} application(s) read. Nobody was added — see the office digest if that is unexpected.`,
    ui.ButtonSet.OK);
}
