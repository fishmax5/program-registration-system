// ============================================================================
// 99zzq. SHARED WAITLISTS  (one waiting list across every session of a class)
// ============================================================================
//
// THE PROBLEM. Rosie's Tuesday T'ai Chi runs as named eight-week sessions
// ("T'ai Chi with Commitment", "... (Winter)", next "... (Spring)"), each its
// own form, and every 2027 session is [Waitlist Only] so she can pick who gets
// a place. A waitlisted person is therefore eight Waitlisted rows on
// All_Registrants per session, a different set of rows per session, and the
// leader alert (66) names them at the foot of an email about one session at a
// time. What Rosie asked for (Dec 7) is ONE list, from sign-up start to end,
// that she can pick from — and Max asked (Dec 8) for it to live in a Google
// Group, with Rosie emailed the whole list, the new people on top, in a form
// she can drop into the Contacts app on her phone.
//
// WHAT THIS DOES, per list in SHARED_WAITLISTS:
//
//   1. THE LIST. Anyone Waitlisted on any session whose title starts with the
//      list's prefix, at its building, gets one row on Shared_Waitlist — one
//      per PERSON (by name, so a couple sharing one address stays two people,
//      and one person with two spellings of an address stays one). Rows are
//      never taken off by the roster: a person Rosie picks becomes Active and
//      STAYS on the list (Max, Dec 8: "picks dont need to leave"). Only staff
//      take someone off, by setting Status to Removed — and a Removed row
//      stays removed, because the Waitlisted rows that put them there are
//      still on All_Registrants and would otherwise add them straight back.
//
//   2. THE GROUP. Each list has one Email_Groups row (Kind Class, Scope_Key
//      `waitlist:<id>`), and each person with an address gets one Approved
//      Group_Requests row (Source `waitlist`, which is not a roster source, so
//      99zzh's own removals never touch it). The nightly apply job (99zzh)
//      does the rest; the class's leaders manage the group like any class
//      group's (leaderEmailsForGroupScope_ knows the waitlist scope). Setting a
//      person Removed here marks their request Removed, so the apply job takes
//      them out of the group too.
//
//   3. THE DIGEST. At most ONE email a day to the class's leaders (from
//      Program_Leaders), and only on a day somebody new has joined: the new
//      people at the top in large type, then everybody in the order they
//      joined, with phone and email, and a contacts file (.vcf) holding ONLY
//      the new people — on an iPhone, tapping it offers "Add All Contacts",
//      and attaching everybody would make duplicates of the people she already
//      has. It goes through the rationed mailer (76), so quiet hours (99c),
//      the pause and notification test mode all apply: the first hourly sync
//      after 9am sends it. While the digest is on, 66 leaves this class's
//      waitlist lines out of the per-registration alert, so nothing is said
//      twice.
//
// NOTHING HAPPENS UNTIL SOMEBODY SAYS SO. Merging this changes nothing: the
// sync step does nothing until "Set Up Shared Waitlists" has been pressed
// (which fills the list and queues the group), and the leader's email stays
// OFF until "Turn Leader Waitlist Emails On / Off" turns it on. "Send Me a
// Test Waitlist Email" shows the email to whoever pressed it, at any stage.
//
// Numbered after `99zzp` for the usual reason — never renumber, and this landed
// last. Safe at the end: its `const`s are plain literals, and everything it
// reaches for (99zzh's tab helpers, 65's leader index, 76's mailer, 88's
// spool) it calls through hoisted function declarations at CALL time.
// ============================================================================

/** The Scope_Key prefix of a shared waitlist's group on Email_Groups. */
const SHARED_WAITLIST_SCOPE_PREFIX = 'waitlist:';

/** Per list: when it was set up, whether its leader email is on, the last day one went. */
const SHARED_WAITLIST_STATE_PROP_KEY = 'SHARED_WAITLIST_STATE_V1';

const SHARED_WAITLIST_STATUS = { ON: 'On list', REMOVED: 'Removed' };

/** The floor this pass leaves on the day's mail quota (see 76). One message a day. */
const SHARED_WAITLIST_QUOTA_RESERVE = 10;

/** The attachment's file name. Rosie sees it, so it says what it is. */
const SHARED_WAITLIST_VCF_NAME = 'new-waitlist-contacts.vcf';

/**
 * THE LISTS. A title PREFIX and a building, so next season's
 * "T'ai Chi with Commitment (Spring)" joins the list with no change here.
 * Monday and Friday T'ai Chi have titles of their own and are not matched.
 */
const SHARED_WAITLISTS = [
  {
    id: 'tuesday-tai-chi',
    name: "Tuesday T'ai Chi waiting list",
    titlePrefix: "T'ai Chi with Commitment",
    location: 'Ashbridge',
    groupLocal: 'tai-chi-tuesday-waitlist'
  }
];

// --- which sessions -----------------------------------------------------------

function sharedWaitlistById_(id) {
  return SHARED_WAITLISTS.filter(l => l.id === id)[0] || null;
}

/** A title, compared: lowercased, curly apostrophes straightened, [tags] dropped. */
function sharedWaitlistTitleKey_(title) {
  return normalizeNameKey(String(title || '')
    .replace(/[\u2018\u2019\u02bc`]/g, "'")
    .replace(/\[[^\]]*\]/g, ' '));
}

function sharedWaitlistMatchesSession_(list, title, location) {
  const t = sharedWaitlistTitleKey_(title);
  const prefix = sharedWaitlistTitleKey_(list.titlePrefix);
  if (!t || !prefix || t.indexOf(prefix) !== 0) return false;
  return normalizeNameKey(location).indexOf(normalizeNameKey(list.location)) !== -1;
}

/** For 99zzh: does this session belong to the waitlist a group's Scope_Key names? */
function sharedWaitlistScopeMatchesSession_(scopeKey, title, location) {
  const list = sharedWaitlistById_(String(scopeKey || '').slice(SHARED_WAITLIST_SCOPE_PREFIX.length));
  return !!list && sharedWaitlistMatchesSession_(list, title, location);
}

/** { eventId: { title, location, dateKey } } for one list, from All_Program_Sessions rows. */
function sharedWaitlistSessions_(list, sessionRows) {
  const map = getIndexMap(HEADERS.All_Program_Sessions);
  const out = {};
  (sessionRows || []).forEach(row => {
    const eventId = String(row[map['Event_ID']] || '').trim();
    const title = String(row[map['Clean_Title']] || '').trim();
    const location = String(row[map['Location']] || '').trim();
    if (!eventId || !sharedWaitlistMatchesSession_(list, title, location)) return;
    const date = coerceDate(row[map['Event_Date']]);
    out[eventId] = { title, location, dateKey: date ? formatDateKey(date) : '' };
  });
  return out;
}

// --- who is on it (pure) ------------------------------------------------------

/** One key per PERSON: the name, else the address. A couple sharing an address is two. */
function sharedWaitlistPersonKey_(name, email) {
  const n = normalizeNameKey(name);
  if (n) return `n:${n}`;
  const e = normalizeGroupEmail_(email);
  return e ? `e:${e}` : '';
}

/** A tab cell that may have come back as a Date, as a 'yyyy-MM-dd' key. */
function sharedWaitlistDayKey_(value) {
  if (value && typeof value.getTime === 'function') return formatDateKey(value);
  return String(value === null || value === undefined ? '' : value).trim();
}

function sharedWaitlistIsRemoved_(entry) {
  return String((entry && entry.Status) || '').trim() === SHARED_WAITLIST_STATUS.REMOVED;
}

/**
 * WHO JOINS, AND WHAT IS FILLED IN. Pure: the tests drive it.
 *
 *   input = { list, sessionRows, registrantRows, entries, todayKey }
 *
 * `entries` are this list's rows already on Shared_Waitlist. Returns
 *   added   new rows, earliest date first (that is the order they joined in)
 *   filled  [{ entry, Email?, Phone? }] — a blank on an existing row that a
 *           later registration of theirs now supplies
 */
function planSharedWaitlistEntries(input) {
  const list = input.list;
  const sessions = sharedWaitlistSessions_(list, input.sessionRows);
  const map = getIndexMap(HEADERS.All_Registrants);
  const seen = [];
  (input.registrantRows || []).forEach((row, i) => {
    const session = sessions[String(row[map['Event_ID']] || '').trim()];
    if (!session) return;
    if (String(row[map['Program_Status']] || '').trim() !== 'Waitlisted') return;
    const name = String(row[map['Name']] || '').trim();
    const raw = normalizeGroupEmail_(row[map['Email']]);
    const email = isPlausibleEmail(raw) ? raw : '';
    if (!sharedWaitlistPersonKey_(name, email)) return;
    seen.push({
      name, email,
      phone: String(row[map['Phone']] || '').trim(),
      program: session.title, dateKey: session.dateKey, order: i
    });
  });
  seen.sort((a, b) => (a.dateKey < b.dateKey ? -1 : a.dateKey > b.dateKey ? 1 : a.order - b.order));

  const known = {};
  (input.entries || []).forEach(e => {
    const key = sharedWaitlistPersonKey_(e.Name, e.Email);
    if (key && !known[key]) known[key] = e;
  });

  const added = [];
  const addedBy = {};
  const filled = [];
  const filling = {};
  seen.forEach(p => {
    const key = sharedWaitlistPersonKey_(p.name, p.email);
    const existing = known[key];
    if (existing) {
      // A Removed row stays as staff left it, blanks included.
      if (sharedWaitlistIsRemoved_(existing)) return;
      const fill = filling[key] || { entry: existing };
      if (!String(existing.Email || '').trim() && !fill.Email && p.email) fill.Email = p.email;
      if (!String(existing.Phone || '').trim() && !fill.Phone && p.phone) fill.Phone = p.phone;
      if ((fill.Email || fill.Phone) && !filling[key]) { filling[key] = fill; filled.push(fill); }
      return;
    }
    const mine = addedBy[key];
    if (mine) {
      if (!mine.Email && p.email) mine.Email = p.email;
      if (!mine.Phone && p.phone) mine.Phone = p.phone;
      return;
    }
    const entry = {
      Waitlist: list.name, Name: p.name, Email: p.email, Phone: p.phone,
      Program: p.program, First_Date: p.dateKey, Joined_On: input.todayKey,
      Status: SHARED_WAITLIST_STATUS.ON, Emailed_On: '', Notes: '', Entry_ID: ''
    };
    addedBy[key] = entry;
    added.push(entry);
  });
  return { added, filled };
}

/**
 * THE GROUP'S SIDE. Pure. Returns
 *   requests  [{ Name, Email }] — one per ADDRESS on the list that has never had
 *             a request for this group (a couple sharing one is one member; a
 *             request staff removed or declined is never re-made)
 *   removals  Group_Requests rows to mark Removed: a waitlist-sourced member
 *             whose every row on the list is Removed
 */
function planSharedWaitlistGroupRequests(entries, requests, groupEmail) {
  const group = normalizeGroupEmail_(groupEmail);
  const asked = {};
  (requests || []).forEach(q => {
    if (normalizeGroupEmail_(q.Group) === group && q.Email) asked[normalizeGroupEmail_(q.Email)] = true;
  });
  const live = {};
  const out = [];
  (entries || []).forEach(e => {
    const email = normalizeGroupEmail_(e.Email);
    if (!email || !isPlausibleEmail(email) || sharedWaitlistIsRemoved_(e)) return;
    live[email] = true;
    if (asked[email]) return;
    asked[email] = true;
    out.push({ Name: String(e.Name || '').trim(), Email: email });
  });
  const removals = (requests || []).filter(q =>
    normalizeGroupEmail_(q.Group) === group && q.Email && !live[normalizeGroupEmail_(q.Email)] &&
    String(q.Source || '').trim() === GROUP_REQUEST_SOURCES.WAITLIST &&
    ['Approved', 'Added', 'Failed', 'Pending'].indexOf(q.Status) !== -1 &&
    (entries || []).some(e => normalizeGroupEmail_(e.Email) === normalizeGroupEmail_(q.Email)));
  return { requests: out, removals };
}

/**
 * WHETHER TODAY'S DIGEST GOES, and what it says. Pure.
 * `fresh` is everybody on the list no digest has named yet; `all` is
 * everybody on it, in the order they joined.
 */
function pickSharedWaitlistDigest(entries, listState, todayKey) {
  const all = (entries || []).filter(e => !sharedWaitlistIsRemoved_(e));
  const fresh = all.filter(e => !sharedWaitlistDayKey_(e.Emailed_On));
  const last = (listState && listState.lastDigestDay) || '';
  return { send: fresh.length > 0 && last !== todayKey, fresh, all };
}

// --- what the email says (pure) -----------------------------------------------

/** "Mary Ann Smith" -> { first: 'Mary Ann', last: 'Smith' }. A display split, no more. */
function sharedWaitlistSplitName_(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return { first: parts[0] || '', last: '' };
  return { first: parts.slice(0, -1).join(' '), last: parts[parts.length - 1] };
}

function sharedWaitlistVcardEscape_(value) {
  return String(value === null || value === undefined ? '' : value)
    .replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
}

/** A date key as "Tue, Jan 5, 2027"; '' for none. */
function sharedWaitlistDateLabel_(dateKey) {
  const key = sharedWaitlistDayKey_(dateKey);
  return /^\d{4}-\d{2}-\d{2}$/.test(key) ? formatDateLabel(parseDateKey(key)) : key;
}

/**
 * ONE vCard 3.0 per person, CRLF line ends (what iOS Contacts expects). A note
 * on each card says which list and when they joined, so a contact found
 * months later still says why it is there.
 */
function buildSharedWaitlistVcard(entries, list) {
  const lines = [];
  (entries || []).forEach(e => {
    const name = String(e.Name || '').trim() || String(e.Email || '').trim();
    if (!name) return;
    const split = sharedWaitlistSplitName_(name);
    lines.push('BEGIN:VCARD', 'VERSION:3.0');
    lines.push(`N:${sharedWaitlistVcardEscape_(split.last)};${sharedWaitlistVcardEscape_(split.first)};;;`);
    lines.push(`FN:${sharedWaitlistVcardEscape_(name)}`);
    const phone = String(e.Phone || '').trim();
    if (phone) lines.push(`TEL;TYPE=CELL:${sharedWaitlistVcardEscape_(phone)}`);
    const email = String(e.Email || '').trim();
    if (email) lines.push(`EMAIL;TYPE=INTERNET:${sharedWaitlistVcardEscape_(email)}`);
    const joined = sharedWaitlistDateLabel_(e.Joined_On);
    lines.push(`NOTE:${sharedWaitlistVcardEscape_(`${list.name}${joined ? ` (joined ${joined})` : ''}`)}`);
    lines.push('END:VCARD');
  });
  return lines.length ? lines.join('\r\n') + '\r\n' : '';
}

/**
 * The digest: { subject, body, htmlBody }. Plain text and HTML say the same
 * thing; the HTML is LARGE TYPE because Rosie reads these on her phone and
 * said (Dec 1) that our email text came out tiny there.
 *
 * `opts` is { greetingName, test }.
 */
function buildSharedWaitlistDigest(list, fresh, all, opts) {
  const o = opts || {};
  const esc = escapeHtmlForDialog;
  const freshIds = {};
  fresh.forEach(e => { freshIds[sharedWaitlistPersonKey_(e.Name, e.Email)] = true; });
  const isNew = e => !!freshIds[sharedWaitlistPersonKey_(e.Name, e.Email)];
  const count = n => `${n} ${n === 1 ? 'person' : 'people'}`;
  const subject = `${o.test ? '[Test] ' : ''}${list.name}: ${fresh.length} new (${all.length} in all)`;
  const contactLine = e => [String(e.Phone || '').trim(), String(e.Email || '').trim()].filter(Boolean).join('  ·  ');
  const firstDate = e => {
    const d = sharedWaitlistDateLabel_(e.First_Date);
    return d ? `wants a place from ${d}` : '';
  };

  // --- plain text
  const text = [];
  if (o.test) text.push('TEST: this is what the class leader would get. Nothing was sent to them.', '');
  text.push(o.greetingName ? `Hello ${o.greetingName},` : 'Hello,', '');
  text.push(`${count(fresh.length)} joined the ${list.name} since the last list.`, '');
  text.push('NEW');
  fresh.forEach(e => {
    text.push(`  ${e.Name}`);
    if (contactLine(e)) text.push(`    ${contactLine(e)}`);
    if (firstDate(e)) text.push(`    ${firstDate(e)}`);
  });
  text.push('');
  text.push(`To add the new people to your Contacts, open the attached file ${SHARED_WAITLIST_VCF_NAME} and choose Add All Contacts.`, '');
  text.push(`EVERYONE ON THE LIST (${all.length}), in the order they joined`);
  all.forEach((e, i) => {
    text.push(`  ${i + 1}. ${e.Name}${isNew(e) ? '  (new)' : ''}${contactLine(e) ? `  ·  ${contactLine(e)}` : ''}`);
  });
  text.push('');
  text.push('The people you pick stay on this list. To take someone off it, reply to this email and the office will do it.');
  text.push('This comes at most once a day, and only on a day someone new joins.');

  // --- HTML
  const tel = phone => String(phone || '').replace(/[^\d+]/g, '');
  const contactHtml = e => {
    const bits = [];
    const phone = String(e.Phone || '').trim();
    const email = String(e.Email || '').trim();
    if (phone) bits.push(`<a href="tel:${esc(tel(phone))}" style="color:${PALETTE.INK_STRONG}">${esc(phone)}</a>`);
    if (email) bits.push(`<a href="mailto:${esc(email)}" style="color:${PALETTE.INK_STRONG}">${esc(email)}</a>`);
    return bits.join('<br>');
  };
  const html = [];
  html.push(`<div style="font-family:-apple-system,Helvetica,Arial,sans-serif;font-size:19px;line-height:1.5;color:#222">`);
  if (o.test) {
    html.push(`<p style="background:${PALETTE.DISABLED};padding:8px 12px;font-size:16px">` +
      'TEST: this is what the class leader would get. Nothing was sent to them.</p>');
  }
  html.push(`<p>${esc(o.greetingName ? `Hello ${o.greetingName},` : 'Hello,')}</p>`);
  html.push(`<p><b>${esc(count(fresh.length))} joined the ${esc(list.name)}</b> since the last list.</p>`);
  html.push(`<div style="background:${PALETTE.ENTRY_HEADER};border-left:6px solid ${PALETTE.SIGNAL_AMBER};` +
    'padding:12px 16px;margin:16px 0">');
  html.push('<div style="font-size:15px;font-weight:bold;letter-spacing:1px">NEW</div>');
  fresh.forEach(e => {
    html.push('<p style="margin:12px 0">' +
      `<span style="font-size:23px;font-weight:bold">${esc(e.Name)}</span>` +
      (contactHtml(e) ? `<br>${contactHtml(e)}` : '') +
      (firstDate(e) ? `<br><span style="font-size:16px;color:${PALETTE.INK_MUTED}">${esc(firstDate(e))}</span>` : '') +
      '</p>');
  });
  html.push('</div>');
  html.push('<p style="font-size:17px">To add the new people to your Contacts: tap the attached file ' +
    `<b>${esc(SHARED_WAITLIST_VCF_NAME)}</b>, then tap <b>Add All Contacts</b>.</p>`);
  html.push(`<p style="font-size:21px;font-weight:bold;margin-top:24px">Everyone on the list (${all.length}), ` +
    'in the order they joined</p>');
  html.push('<ol style="padding-left:28px">');
  all.forEach(e => {
    html.push('<li style="margin-bottom:12px">' +
      `<b>${esc(e.Name)}</b>` +
      (isNew(e) ? ` <span style="background:${PALETTE.SIGNAL_AMBER};font-size:14px;font-weight:bold;padding:1px 6px">NEW</span>` : '') +
      (contactHtml(e) ? `<br><span style="font-size:17px">${contactHtml(e)}</span>` : '') +
      '</li>');
  });
  html.push('</ol>');
  html.push(`<p style="font-size:16px;color:${PALETTE.INK_MUTED}">The people you pick stay on this list. ` +
    'To take someone off it, reply to this email and the office will do it.<br>' +
    'This comes at most once a day, and only on a day someone new joins.</p>');
  html.push('</div>');

  return { subject, body: text.join('\n'), htmlBody: html.join('\n') };
}

// --- the tab and the state ----------------------------------------------------

function sharedWaitlistSheet_(create) {
  const sheet = emailGroupsSheet_(SHEET_NAMES.SHARED_WAITLIST, HEADERS.Shared_Waitlist, create);
  if (sheet && create) {
    try {
      const map = getIndexMap(HEADERS.Shared_Waitlist);
      sheet.getRange(2, map['Status'] + 1, Math.max(sheet.getMaxRows() - 1, 1), 1).setDataValidation(
        SpreadsheetApp.newDataValidation()
          .requireValueInList([SHARED_WAITLIST_STATUS.ON, SHARED_WAITLIST_STATUS.REMOVED], true)
          .setAllowInvalid(false).build());
    } catch (err) { /* cosmetic */ }
  }
  return sheet;
}

/** This list's rows, in tab order (the order they joined). */
function readSharedWaitlistEntries_(list) {
  return readHeaderTable_(sharedWaitlistSheet_(false), HEADERS.Shared_Waitlist)
    .filter(e => String(e.Waitlist || '').trim() === list.name);
}

function appendSharedWaitlistEntries_(entries) {
  if (!entries.length) return 0;
  const sheet = sharedWaitlistSheet_(true);
  const headers = HEADERS.Shared_Waitlist;
  const start = Math.max(lastContentRow_(sheet), 1) + 1;
  ensureSheetRowsFor_(sheet, start + entries.length - 1);
  sheet.getRange(start, 1, entries.length, headers.length).setValues(entries.map(e =>
    objectToRow_(Object.assign({}, e, { Entry_ID: e.Entry_ID || Utilities.getUuid() }), headers)));
  return entries.length;
}

/** Writes one column of one existing row. */
function setSharedWaitlistCell_(sheet, row, header, value) {
  const col = HEADERS.Shared_Waitlist.indexOf(header) + 1;
  if (sheet && row > 1 && col > 0) sheet.getRange(row, col).setValue(value);
}

function readSharedWaitlistState_() {
  try {
    const raw = PropertiesService.getScriptProperties().getProperty(SHARED_WAITLIST_STATE_PROP_KEY);
    const state = raw ? JSON.parse(raw) : {};
    return state && typeof state === 'object' ? state : {};
  } catch (err) {
    return {};
  }
}

function writeSharedWaitlistState_(state) {
  PropertiesService.getScriptProperties().setProperty(SHARED_WAITLIST_STATE_PROP_KEY, JSON.stringify(state));
}

function sharedWaitlistGroupEmail_(list) {
  const domain = emailGroupsDomain_();
  return domain ? `${list.groupLocal}@${domain}` : '';
}

/** The class's leaders, from Program_Leaders, for every program the list's sessions belong to. */
function sharedWaitlistLeaders_(list, sessionRows) {
  const index = buildProgramLeaderIndex();
  const sessions = sharedWaitlistSessions_(list, sessionRows);
  const keys = {};
  Object.keys(sessions).forEach(id => { keys[leaderProgramKey(sessions[id].title, sessions[id].location)] = true; });
  const out = [];
  const seen = {};
  Object.keys(keys).forEach(key => (index[key] || []).forEach(l => (l.emails || []).forEach(email => {
    const e = normalizeGroupEmail_(email);
    if (!isPlausibleEmail(e) || seen[e]) return;
    seen[e] = true;
    out.push({ name: l.name, email: e });
  })));
  return out;
}

// --- keeping the list ---------------------------------------------------------

/**
 * Adds the newly waitlisted, fills blanks, and puts the group's side in step.
 * Writes the tab, Email_Groups and Group_Requests. Returns { added, requests }.
 */
function refreshSharedWaitlist_(list, sessionRows, registrantRows) {
  const todayKey = formatDateKey(new Date());
  const entries = readSharedWaitlistEntries_(list);
  const plan = planSharedWaitlistEntries({ list, sessionRows, registrantRows, entries, todayKey });
  appendSharedWaitlistEntries_(plan.added);
  if (plan.filled.length) {
    const sheet = sharedWaitlistSheet_(false);
    plan.filled.forEach(f => {
      if (f.Email) setSharedWaitlistCell_(sheet, f.entry._row, 'Email', f.Email);
      if (f.Phone) setSharedWaitlistCell_(sheet, f.entry._row, 'Phone', f.Phone);
    });
  }

  const groupEmail = sharedWaitlistGroupEmail_(list);
  if (!groupEmail) return { added: plan.added.length, requests: 0 };
  const scopeKey = SHARED_WAITLIST_SCOPE_PREFIX + list.id;
  if (!readEmailGroups_().some(g => String(g.Scope_Key || '').trim() === scopeKey)) {
    appendRowsToTab_(SHEET_NAMES.EMAIL_GROUPS, HEADERS.Email_Groups, [{
      Group_Email: groupEmail, Name: list.name.charAt(0).toUpperCase() + list.name.slice(1),
      Kind: EMAIL_GROUP_KINDS.CLASS, Scope_Key: scopeKey, Active: true, Created_On: '',
      Notes: 'Shared waitlist across every session (99zzq). People picked for a place stay on it.'
    }]);
  }
  const requests = readGroupRequests_();
  const groupPlan = planSharedWaitlistGroupRequests(readSharedWaitlistEntries_(list), requests, groupEmail);
  appendRowsToTab_(SHEET_NAMES.GROUP_REQUESTS, HEADERS.Group_Requests, groupPlan.requests.map(r =>
    newGroupRequest_({
      Name: r.Name, Email: r.Email, Group: groupEmail, Source: GROUP_REQUEST_SOURCES.WAITLIST,
      Status: 'Approved', Approve: true, Approved_By: 'shared waitlist (automatic)'
    })));
  if (groupPlan.removals.length) {
    const sheet = emailGroupsSheet_(SHEET_NAMES.GROUP_REQUESTS, HEADERS.Group_Requests, false);
    const col = HEADERS.Group_Requests.indexOf('Status') + 1;
    groupPlan.removals.forEach(q => { if (sheet && q._row > 1) sheet.getRange(q._row, col).setValue('Removed'); });
  }
  return { added: plan.added.length, requests: groupPlan.requests.length };
}

/** The contacts file as a blob, or null when there is nobody to put in it. */
function sharedWaitlistVcardBlob_(list, entries) {
  const text = buildSharedWaitlistVcard(entries, list);
  return text ? Utilities.newBlob(text, 'text/vcard', SHARED_WAITLIST_VCF_NAME) : null;
}

/**
 * TODAY'S DIGEST, if one is due. Through the rationed mailer, so quiet hours,
 * the pause and test mode all apply. Returns 1 when it went, else 0.
 */
function sendSharedWaitlistDigest_(list, sessionRows, state) {
  const todayKey = formatDateKey(new Date());
  const listState = state[list.id] || (state[list.id] = {});
  const entries = readSharedWaitlistEntries_(list);
  const pick = pickSharedWaitlistDigest(entries, listState, todayKey);
  if (!pick.send) return 0;
  const leaders = sharedWaitlistLeaders_(list, sessionRows);
  if (!leaders.length) {
    log(`ℹ️ ${list.name}: no leader on ${SHEET_NAMES.PROGRAM_LEADERS} to send the list to.`);
    return 0;
  }
  const greeting = leaders.length === 1 ? sharedWaitlistSplitName_(leaders[0].name).first.split(' ')[0] : '';
  const digest = buildSharedWaitlistDigest(list, pick.fresh, pick.all, { greetingName: greeting });
  const blob = sharedWaitlistVcardBlob_(list, pick.fresh);
  const outcome = sendRationedEmail({
    to: leaders.map(l => l.email).join(','),
    subject: digest.subject, body: digest.body, htmlBody: digest.htmlBody,
    attachments: blob ? [blob] : [],
    reserve: SHARED_WAITLIST_QUOTA_RESERVE,
    label: 'Shared waitlist digest (99zzq)',
    describeRecipient: `${list.name} — ${pick.fresh.length} new`
  });

  if (outcome.status === 'sent' || outcome.status === 'paused') {
    // PAUSED COUNTS AS TOLD, as everywhere else (76): the pause drops mail.
    const sheet = sharedWaitlistSheet_(false);
    pick.fresh.forEach(e => setSharedWaitlistCell_(sheet, e._row, 'Emailed_On', todayKey));
    listState.lastDigestDay = todayKey;
    writeSharedWaitlistState_(state);
    if (outcome.status === 'sent') {
      spoolOfficeNote('Shared waitlist emails sent',
        `${list.name} — ${pick.fresh.length} new, ${pick.all.length} in all, to ${leaders.map(l => l.email).join(', ')}`);
      return 1;
    }
    return 0;
  }
  if (outcome.status === 'held' && outcome.retry === 'later') return 0; // quiet hours: the next pass
  // Diverted by test mode, the day's quota, or refused: not again today. A
  // diverted or held list is still owed (nothing marked), so it goes tomorrow.
  listState.lastDigestDay = todayKey;
  writeSharedWaitlistState_(state);
  if (outcome.status !== 'held') {
    log(`⚠️ ${list.name}: the leader email did not go (${outcome.error || outcome.status}).`);
    spoolOfficeNote('Shared waitlist emails not sent', `${list.name} — ${outcome.error || outcome.status}`);
  }
  return 0;
}

/**
 * THE SYNC STEP (98, 'shared_waitlists'). Does nothing for a list nobody has
 * set up. Never throws: a waitlist problem must not fail a registration run.
 */
function runSharedWaitlists(sessionRows, registrantRows) {
  try {
    const state = readSharedWaitlistState_();
    if (!SHARED_WAITLISTS.some(l => state[l.id] && state[l.id].setUpOn)) return 0;
    if (!sharedWaitlistSheet_(false)) return 0;
    let sent = 0;
    SHARED_WAITLISTS.forEach(list => {
      if (!state[list.id] || !state[list.id].setUpOn) return;
      try {
        const r = refreshSharedWaitlist_(list, sessionRows, registrantRows);
        if (r.added) log(`${list.name}: ${r.added} added.`);
        if (state[list.id].emailOn) sent += sendSharedWaitlistDigest_(list, sessionRows, state);
      } catch (err) {
        log(`⚠️ ${list.name} could not be kept (${err}).`);
      }
    });
    return sent;
  } catch (err) {
    log(`⚠️ Shared waitlists skipped (${err}).`);
    return 0;
  }
}

/**
 * For 66: { programKey: true } for every program on a list whose leader email
 * is ON — the programs whose waitlist lines the per-registration alert leaves
 * out. Empty (so 66 is unchanged) while every list's email is off.
 */
function sharedWaitlistDigestProgramKeys_(sessionRows) {
  const out = {};
  try {
    const state = readSharedWaitlistState_();
    SHARED_WAITLISTS.forEach(list => {
      if (!state[list.id] || !state[list.id].emailOn) return;
      const sessions = sharedWaitlistSessions_(list, sessionRows);
      Object.keys(sessions).forEach(id => { out[leaderProgramKey(sessions[id].title, sessions[id].location)] = true; });
    });
  } catch (err) { /* leave 66 as it was */ }
  return out;
}

/** For 66: a change that is only about the waitlist. A pick (Waitlisted → Active) is kept. */
function isSharedWaitlistChange_(change) {
  if (!change) return false;
  if (change.to === 'W') return true;
  return change.kind === 'left' && change.from === 'W';
}

// --- the menu -----------------------------------------------------------------

function sharedWaitlistLiveRows_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const dash = ss.getSheetByName(SHEET_NAMES.PROGRAM_DASHBOARD);
  const regs = ss.getSheetByName(SHEET_NAMES.REGISTRANT_DASH);
  return {
    sessionRows: dash ? getSectionedRowValues(dash, HEADERS.All_Program_Sessions, 'Event_ID') : [],
    registrantRows: regs ? getSectionedRowValues(regs, HEADERS.All_Registrants, 'Event_ID') : []
  };
}

/**
 * Menu: SET UP (and refresh). Fills the list from today's rosters and queues
 * the group. The leader email stays off. Safe to press again: it only adds.
 */
function setUpSharedWaitlists() {
  const ui = SpreadsheetApp.getUi();
  const rows = sharedWaitlistLiveRows_();
  const state = readSharedWaitlistState_();
  sharedWaitlistSheet_(true);
  const lines = [];
  SHARED_WAITLISTS.forEach(list => {
    const listState = state[list.id] || (state[list.id] = {});
    if (!listState.setUpOn) listState.setUpOn = formatDateKey(new Date());
    writeSharedWaitlistState_(state);
    const r = refreshSharedWaitlist_(list, rows.sessionRows, rows.registrantRows);
    const total = readSharedWaitlistEntries_(list).filter(e => !sharedWaitlistIsRemoved_(e)).length;
    lines.push(`${list.name}: ${total} on the list (${r.added} just added), ` +
      `${r.requests} new member(s) queued for ${sharedWaitlistGroupEmail_(list) || 'its group'}.`);
    lines.push(`The leader email is ${listState.emailOn ? 'ON' : 'OFF'}.`);
  });
  ui.alert('Shared waitlists',
    lines.join('\n') + '\n\nThe group is filled at 1am, or now with Email Groups ▸ Apply Group Changes Now. ' +
    'From here the hourly sync keeps the list up to date.', ui.ButtonSet.OK);
}

/**
 * Menu: TEST. The digest as it would go out next, sent to whoever pressed it
 * and nobody else — whether or not the list is set up or the email is on.
 * Marks nothing. When nobody is new, the last two to join stand in as new.
 */
function sendSharedWaitlistTestEmail() {
  const ui = SpreadsheetApp.getUi();
  const me = getCurrentUserEmail();
  if (!me) {
    ui.alert('Could not tell who you are, so there is nowhere to send the test.');
    return;
  }
  const rows = sharedWaitlistLiveRows_();
  const sent = [];
  SHARED_WAITLISTS.forEach(list => {
    let entries = sharedWaitlistSheet_(false) ? readSharedWaitlistEntries_(list) : [];
    if (!entries.length) {
      entries = planSharedWaitlistEntries({
        list, sessionRows: rows.sessionRows, registrantRows: rows.registrantRows,
        entries: [], todayKey: formatDateKey(new Date())
      }).added;
    }
    const pick = pickSharedWaitlistDigest(entries, {}, '');
    if (!pick.all.length) return;
    const fresh = pick.fresh.length ? pick.fresh : pick.all.slice(-2);
    const leaders = sharedWaitlistLeaders_(list, rows.sessionRows);
    const greeting = leaders.length === 1 ? sharedWaitlistSplitName_(leaders[0].name).first.split(' ')[0] : '';
    const digest = buildSharedWaitlistDigest(list, fresh, pick.all, { greetingName: greeting, test: true });
    const blob = sharedWaitlistVcardBlob_(list, fresh);
    const message = { to: me, subject: digest.subject, body: digest.body, htmlBody: digest.htmlBody, name: MAIL_SENDER_NAME };
    if (blob) message.attachments = [blob];
    MailApp.sendEmail(message);
    sent.push(`${list.name}: ${fresh.length} shown as new, ${pick.all.length} in all. ` +
      `It would go to ${leaders.map(l => l.email).join(', ') || 'nobody (no leader on Program_Leaders)'}.`);
  });
  ui.alert('Test sent', sent.length
    ? `Sent to ${me} only.\n\n${sent.join('\n')}`
    : 'Nobody is waitlisted on these classes yet, so there was nothing to send.', ui.ButtonSet.OK);
}

/**
 * Menu: THE SWITCH for the leader email. Turning it on asks whether the first
 * email should name everybody already on the list as new (and put them all in
 * the contacts file) or only people who join from now on.
 */
function toggleSharedWaitlistEmails() {
  const ui = SpreadsheetApp.getUi();
  const state = readSharedWaitlistState_();
  const rows = sharedWaitlistLiveRows_();
  SHARED_WAITLISTS.forEach(list => {
    const listState = state[list.id] || (state[list.id] = {});
    if (!listState.setUpOn) {
      ui.alert(`${list.name} is not set up yet. Press Set Up Shared Waitlists first.`);
      return;
    }
    const leaders = sharedWaitlistLeaders_(list, rows.sessionRows).map(l => l.email).join(', ') || 'nobody yet';
    if (listState.emailOn) {
      if (ui.alert(`Turn OFF the ${list.name} email to ${leaders}?`, ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
      listState.emailOn = false;
      writeSharedWaitlistState_(state);
      return;
    }
    const waiting = readSharedWaitlistEntries_(list).filter(e => !sharedWaitlistIsRemoved_(e) &&
      !sharedWaitlistDayKey_(e.Emailed_On));
    const answer = ui.alert(`Turn ON the ${list.name} email to ${leaders}?`,
      `At most one a day, only when someone new joins, sent after 9am.\n\n` +
      `${waiting.length} people on the list have not been in an email yet. ` +
      `YES: the first email names all ${waiting.length} as new and its contacts file holds all of them.\n` +
      `NO: start from here; only people who join from now on are shown as new.\n` +
      `CANCEL: leave it off.`, ui.ButtonSet.YES_NO_CANCEL);
    if (answer === ui.Button.CANCEL || answer === ui.Button.CLOSE) return;
    if (answer === ui.Button.NO) {
      const sheet = sharedWaitlistSheet_(false);
      const todayKey = formatDateKey(new Date());
      waiting.forEach(e => setSharedWaitlistCell_(sheet, e._row, 'Emailed_On', todayKey));
    }
    listState.emailOn = true;
    writeSharedWaitlistState_(state);
  });
}
