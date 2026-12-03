// ============================================================================
// 99q. BULK REGISTRATION UPDATES  (one program, one list, reviewed first)
// ============================================================================
//
// Quick Mark's Register tick puts ONE person on ONE session, and that is the
// right shape for the desk. It is the wrong shape for the list a leader hands
// the office on the first day of term — twenty names on a sheet of paper or in
// an email, "these are all coming every Tuesday" — which until now was twenty
// trips through the dialog, or twenty form submissions typed in by staff.
//
// So: pick the PROGRAM first (the same reason 99m picks it first — every date
// offered is then that one program's, and a name can never land on the class
// beside it in date order), paste the list or open a CSV or Excel file, say which
// column is which, and REVIEW what the workbook made of it before anything is
// written.
//
// AND IT WAS ONLY EVER HALF THE JOB. A list arrives at the office in both
// directions and this dialog could read it in one: the same sheet of paper
// that says "these twenty are coming every Tuesday" in September says "these
// six have dropped out" in November, and the whole of the term's last week is
// "the class is finished, take everybody off". Every one of those was twenty
// or six or forty trips through the change panel (99a), one person at a time,
// each a full redraw of the Registrants tab — which is how a list of
// cancellations becomes a job somebody does half of and finishes on Monday.
//
// So the list now carries an ACTION as well as a scope of dates
// (BULK_REGISTRANT_ACTIONS): register, register-and-mark-attended, cancel,
// waitlist, put back on, or a corrected phone and email. One per row, with a
// list-wide default above them, because "all of these cancelled except Marion,
// who is moving to the waiting list" is one list and one press.
//
// WHICH TURNS THE REVIEW ROUND, and that is the only genuinely new idea here.
// "Already registered" is a reason to UNTICK a row when registering — it is
// the duplicate 85 exists to clean up — and the only state in which there is
// anything to do at all when cancelling, where the row to untick is the one
// the workbook has never heard of. The same screen, the same column, opposite
// verdicts; said once, in judge(), with the action in front of it rather than
// threaded as a condition through the loop. Unticking stays a DEFAULT and
// never a refusal: every writer's own checks are underneath, and a tick put
// back registers nobody twice and cancels nothing that was not there.
//
// AND THE NAMES NO LONGER HAVE TO BE TYPED AT ALL. A paste is right for a list
// that came from outside the workbook, and that is how people get PUT ON a
// program; every other action is about people the tab already holds, and
// asking somebody to re-key those names — against a roll that will then offer
// them a choice of spellings — is asking for the wrong Mary to be picked at
// the end of it. So "Pick from this program's registrants"
// (previewBulkRegistrantsFromRoster) reads them off the tab into the same
// review, one entry per PERSON, every match exact by construction. The paste
// and the mapping steps are skipped whole; nothing else about the screen or
// the write changes, which is what keeps one review rather than two.
//
// NOTHING HERE IS A NEW WRITER. Register is Quick Mark's own tick, as it
// always was; cancel is 71's one cancellation writer, waitlist and put-back-on
// are 71's two stampers under 99a's guards, and a corrected number is 99a's
// own contact change. A status is four cells that have to agree, and a list
// applied to forty people is the worst possible place for a fifth copy of
// them. What is deliberately NOT offered is `remove`: 99a argues its way to
// deleting a row outright on the strength of the press being nine changes deep
// behind one name, which is exactly what a list of forty is not.
//
// THE COLUMNS ARE THE PERSON'S CALL, NOT OURS. A list comes out of whatever
// somebody had to hand — a sign-up sheet typed into Excel, a leader's email, a
// roll exported "Last, First" — and a column read as the wrong thing is a
// registration in the wrong name that nobody notices until the day. So the
// file is read into COLUMNS first (readBulkRegistrantColumns), each with a
// guess — from a header line where there is one, from the shape of what is in
// it where there is not (an email looks like an email, a phone like a phone,
// two columns of single words like a first and a last name) — and the dialog
// shows the first rows under a dropdown per column. Nothing is matched until
// somebody has looked at that and pressed Check. Two columns given the same
// name field are joined ("Jane" + "Marie" → "Jane Marie"); a column set to
// "ignore" is ignored.
//
// THE REVIEW IS THE POINT. A pasted name is a string; a registration belongs
// to a person, and the roll (79) is where the office keeps who the people are.
// Each pasted row is matched against Member_Roll and the dialog SHOWS the
// match rather than applying it:
//
//   exact     the name, after any remembered correction (77), is a name on the
//             roll — used as-is, because it already is that person.
//   contact   the phone or email is on the roll under a DIFFERENT name —
//             offered, pre-selected, because "Bob Kaplan" with Robert Kaplan's
//             number is nearly always Robert Kaplan.
//   similar   same surname and first initial — offered and NOT pre-selected,
//             because that is also a description of a married couple (see the
//             correction in 79's banner, which is why the roll stopped folding
//             on it).
//   new       nobody — written as typed; the ordinary walk-in path adds them to
//             the roll (recordWalkInMember, 74) exactly as the desk would.
//
// AND IT SAYS WHO IS ALREADY THERE. Every name the dialog can register a row
// as carries the dates of THIS program that person already has a live row on
// (Active or Waitlisted — never Cancelled or Superseded), and whether they
// already hold a standing place on it (buildBulkRegistrantAlreadyIndex_, keyed
// the way 85's duplicate review keys a person and a session, so the two cannot
// disagree about what "already registered" means). A row whose chosen dates
// are ALL already taken is unticked by the dialog and says so; a row that is
// on some of them says which, and only the rest are written. The same person
// twice in one list is the second case of the same thing, and is unticked
// beside the row it repeats. Unticking is a default, not a refusal — the desk's
// own duplicate check is still underneath, and a tick put back writes nothing
// twice.
//
// HOW OFTEN is chosen once for the list and may be changed per row:
//   next      the next date only.
//   picked    the dates ticked in the dialog.
//   all       every date offered (today through the end of next month —
//             deskMonthHorizonKey, the same horizon the door registers into).
//   club      a standing place: a Club_Members row, which catches up every
//             future session by itself (applyClubRosterCatchup). Never on an
//             appointment program: an appointment is a chair at a time and does
//             not repeat, so there each person carries ONE date and ONE time
//             (see "APPOINTMENT PROGRAMS" below).
//
// AND WHETHER THEY WERE THERE. A list is as often handed over AFTER the class
// as before it — the sign-in sheet off the door, typed up at four o'clock, or
// the leader's email saying "these eight came today" — so the review carries
// an ATTENDED tick beside the rest: one in the header that sets every row at
// once, and one per row that may disagree with it.
//
// APPOINTMENT PROGRAMS (Personalized Assistance — computer tech support) are
// offered too. A list for one carries a TIME per person: a Time column mapped
// at step 4 ("10:30 AM", "2pm", "14:15" — an ambiguous "10:30" is matched to
// whichever reading the session actually has a free slot at) and a per-row
// date + time dropdown in the review, drawn from the same free slots Quick
// Mark's own time box offers (freeAppointmentTimesForChoice). A row with no
// usable time is UNTICKED and says so, never guessed. Each person is one date
// and one time — no standing place, no "every date". The write is still Quick
// Mark's Register with `appointmentTime`, so a slot somebody took in between
// is refused by the desk's own check (appointmentSlotTaken), not by a second
// copy of it here.
//
// ATTENDANCE IS A FACT ABOUT A DAY, and that is the whole of the rule. A
// person put on eight Tuesdays has not attended seven of them, and a tick
// that marked all eight would assert an attendance for a class that has not
// happened yet — onto the very row the desk will mark for real on the day, so
// nothing on any screen would ever say it was wrong. So the tick reaches only
// the dates that are TODAY OR EARLIER (bulkRegistrantAttendedDateKeys); every
// other date is still registered and is not marked.
//
// THE RULE IS APPLIED AT WRITE TIME, not at review time. A slice handed on
// overnight resumes with a different "today" (the slice already drops the
// dates that have gone past), so the dates it may mark have to be the ones it
// is standing on rather than the ones somebody was looking at when they
// pressed the button. In practice that is today's own session, because the
// programs offered run from today forward (groupBulkRegistrantPrograms_); it
// is stated as today-or-earlier because that is what makes it true rather
// than incidental, and because the dialog disables the box on a row with no
// such date instead of letting somebody tick what cannot happen.
//
// EVERY WRITE IS QUICK MARK'S REGISTER. Nothing here builds a registrant row:
// each (person, date) goes through applyQuickMarkLocked() with `register`, so
// the duplicate check, the capacity waitlisting, the walk-in roll entry and
// the wording are the desk's own and cannot drift from it. The lock is taken
// PER PERSON rather than for the whole list, so a forty-name paste does not
// shut the desk out of Quick Mark for the length of it.
//
// AND IT IS A SLICED JOB (75), WHICH IS THE RULE FOR EVERY BULK WRITE A DIALOG
// STARTS. The first version stopped at its budget and told the person to
// "paste just those and run again" — a job that only finishes if somebody sits
// there retyping the tail of their own list, on exactly the day the list is
// longest. Now Register saves the reviewed list (BULK_REGISTRANTS_PLAN_V1,
// chunked, because a list of a hundred people is more than one 9KB property)
// and works through it slice by slice, recording each person as they finish,
// and handing the rest on to resumeBulkRegistrants whenever a slice runs out
// of time or a sync is holding the workbook. The dialog POLLS
// bulkRegistrantsStatus() for progress rather than waiting on one call, which
// is what lets it be closed half way: reopening it shows the same list,
// carrying on or finished. A person half done when a slice is killed outright
// is simply done again — the desk's Register answers "already registered" for
// the dates that landed, which is what makes the resume safe rather than
// delicate. A job that died with its watchdog (stale past
// BULK_REGISTRANTS_STALE_MS) is offered a "Carry on" button, never a re-paste.
//
// AND A THIRD KIND OF LIST, kept apart from the program picker: LUNCH SERVED
// (see its section below) — the people who actually ate on dates already past,
// for one building, written through Quick Mark's own Lunch tick.
// ============================================================================

/** One slice works this long, then hands on. Apps Script's ceiling is six minutes. */
const BULK_REGISTRANTS_BUDGET_MS = 4 * 60 * 1000;
/** The sliced job's envelope (75's shape) — small, one property. */
const BULK_REGISTRANTS_JOB_PROP_KEY = 'BULK_REGISTRANTS_JOB_V1';
/** The reviewed list itself, chunked across properties. */
const BULK_REGISTRANTS_PLAN_PROP_KEY = 'BULK_REGISTRANTS_PLAN_V1';
/** What the dialog shows: one line per person so far, and how it ended. Kept after the job. */
const BULK_REGISTRANTS_RESULT_PROP_KEY = 'BULK_REGISTRANTS_RESULT_V1';
const BULK_REGISTRANTS_RESUME_HANDLER = 'resumeBulkRegistrants';
const BULK_REGISTRANTS_RESUME_DELAY_MS = 5 * 1000;
/** Longer than a slice's budget plus its slack, so a live slice is never raced by its own watchdog. */
const BULK_REGISTRANTS_WATCHDOG_DELAY_MS = 8 * 60 * 1000;
/** Generous, because a sync holding the workbook for 25 minutes costs a slice a minute. */
const BULK_REGISTRANTS_MAX_SLICES = 150;
const BULK_REGISTRANTS_MAX_STALLED_SLICES = 3;
const BULK_REGISTRANTS_MAX_ERROR_SLICES = 3;
const BULK_REGISTRANTS_STALE_MS = 60 * 60 * 1000;
const BULK_REGISTRANTS_CHUNK_CHARS = 8000;
const BULK_REGISTRANTS_MAX_CHUNKS = 30;
/** More than this is a roll import, not a class list — and would outgrow the plan's chunks. */
const BULK_REGISTRANTS_MAX_PEOPLE = 400;
/** People written under one lock hold and one Registrants-tab write (see runBulkRegistrantsSlice). */
const BULK_REGISTRANTS_GROUP_SIZE = 10;
/** A finished list's result (and its follow-up email) is shown on reopen for this long, then forgotten. */
const BULK_REGISTRANTS_RESULT_SHOW_MS = 30 * 60 * 1000;
// The follow-up email (see THE FOLLOW-UP EMAIL below). Its own key: it outlives
// the plan, which is cleared when the list finishes, and it carries who has
// already been written to so a re-press can never send the same person twice.
const BULK_FOLLOWUP_PROP_KEY = 'BULK_REGISTRANTS_FOLLOWUP_V1';
// One call to the server sends for at most this long; the dialog calls again
// for the rest. Client-driven rather than a sliced job (75) on 99s's precedent:
// somebody is watching and the quota (a hundred a day) bounds the list anyway.
const BULK_FOLLOWUP_BUDGET_MS = 90 * 1000;
// What this send will not dig the day's mail quota below — the registrant
// reminders (70) and leader alerts (66) run on the same hundred.
const BULK_FOLLOWUP_QUOTA_RESERVE = 20;
// The words for "what happened to you", keyed by the row's action.
const BULK_FOLLOWUP_CHANGE_PHRASES = {
  register: 'you have been registered',
  attended: 'you have been registered and marked as attended',
  cancel: 'your registration has been cancelled',
  waitlist: 'you have been moved onto the waiting list',
  reactivate: 'your registration has been put back on',
  contact: 'your contact details have been updated'
};

/** The four answers to "how often", in the order the dialog offers them. */
const BULK_REGISTRANT_RECURRENCES = ['next', 'picked', 'all', 'club'];

/**
 * WHAT TO DO WITH EACH PERSON ON THE LIST. One per row, with a list-wide
 * default above them, matched on the way in — a value not in here is refused
 * rather than guessed at, for the reason REGISTRANT_CHANGE_ACTIONS (99a) gives:
 * the failure mode of guessing is writing the wrong change to the right row.
 */
const BULK_REGISTRANT_ACTIONS = [
  'register',   // put them on, the only thing this dialog could ever do
  'attended',   // register them if need be, and mark the day they came
  'cancel',     // take the booking off and give the seat and the meal back
  'waitlist',   // onto the waiting list: no seat, no meal
  'reactivate', // off the waiting list, or back on after a cancellation
  'contact'     // a corrected phone or email across their upcoming rows
];

/**
 * Which actions need a row that ALREADY EXISTS — the half of the review that
 * reads the opposite way round from the other.
 *
 * "Already registered" unticks a row under `register`, because registering
 * somebody twice is the duplicate 85 exists to clean up. Under `cancel` it is
 * the only state in which there is anything to do at all, and a row the
 * workbook has never heard of is the one to untick. One list, so the dialog's
 * note and the write's refusal cannot come to disagree about which way round
 * a given action reads.
 */
const BULK_REGISTRANT_EXISTING_ROW_ACTIONS = ['cancel', 'waitlist', 'reactivate', 'contact'];

/** True for an action that changes a booking rather than making one. */
function bulkActionNeedsExistingRow(action) {
  return BULK_REGISTRANT_EXISTING_ROW_ACTIONS.indexOf(String(action || '')) !== -1;
}

/** What a column can be. '' is "ignore this column". */
const BULK_REGISTRANT_COLUMN_FIELDS = ['name', 'first', 'last', 'phone', 'email', 'time', 'dates', ''];

// A DATES COLUMN, AND THE PAST (Nov 2026, Kathy's Mah Jongg sheet). A leader's
// attendance sheet says who came on WHICH day, person by person, and the list
// above could only say "these dates" for everybody at once — so the sheet took
// one paste per date. A cell mapped to Dates ("9/8; 9/15/2026; 2026-10-06")
// gives that row its OWN dates, and the program list now reaches back
// BULK_REGISTRANT_LOOKBACK_DAYS so a date already gone is one there is a
// session for. A past session is flagged `past` and is only ever reached by
// being named — by a Dates cell or a ticked box, which starts unticked — never
// by "Next date", "Every date" or a standing place, which mean what they
// always meant: from today on.
const BULK_REGISTRANT_LOOKBACK_DAYS = 120;

/** Column headings the paste recognizes, lower-cased, → field. */
const BULK_REGISTRANT_HEADER_FIELDS = {
  'name': 'name', 'full name': 'name', 'registrant': 'name', 'member': 'name', 'participant': 'name',
  'first': 'first', 'first name': 'first', 'first_name': 'first', 'firstname': 'first',
  'last': 'last', 'last name': 'last', 'last_name': 'last', 'lastname': 'last', 'surname': 'last',
  'phone': 'phone', 'telephone': 'phone', 'phone number': 'phone', 'cell': 'phone', 'mobile': 'phone',
  'tel': 'phone',
  'email': 'email', 'e-mail': 'email', 'email address': 'email',
  // An appointment program's booked time (see bulkTimeCandidates_). Only read
  // when the chosen program is booked by appointment; ignored otherwise.
  'time': 'time', 'appointment': 'time', 'appointment time': 'time', 'appt': 'time',
  'appt time': 'time', 'appt.': 'time', 'slot': 'time',
  'dates': 'dates', 'date': 'dates', 'attended dates': 'dates', 'dates attended': 'dates'
};

/**
 * A Dates cell as date keys: "9/8; 9/15/2026, 2026-10-06" → ['2026-09-08', …].
 * Pure. A date with no year takes the year that puts it nearest today (a list
 * typed in January naming "12/30" means last month). Anything unreadable is
 * dropped, and the review then shows the row with fewer dates than typed.
 */
function parseBulkDateList_(value, today) {
  const now = today || new Date();
  const out = [];
  String(value || '').split(/[;,|\n]+|\s{2,}|\s(?=\d{1,2}\/)/).forEach(tok => {
    const t = tok.trim();
    if (!t) return;
    let y, m, d;
    let hit = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (hit) { y = +hit[1]; m = +hit[2]; d = +hit[3]; }
    else if ((hit = t.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/))) {
      m = +hit[1]; d = +hit[2];
      if (hit[3]) y = hit[3].length === 2 ? 2000 + +hit[3] : +hit[3];
      else {
        const base = now.getFullYear();
        const best = [base - 1, base, base + 1].map(yr => ({ yr, gap: Math.abs(new Date(yr, m - 1, d) - now) }))
          .sort((a, b) => a.gap - b.gap)[0];
        y = best.yr;
      }
    } else return;
    if (m < 1 || m > 12 || d < 1 || d > 31) return;
    const key = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    if (out.indexOf(key) === -1) out.push(key);
  });
  return out.sort();
}

const BULK_REGISTRANT_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * The pasted text or CSV file as COLUMNS, for the dialog's mapping step:
 * { records: [[cell]], fields: [field per column], hasHeader, columns }.
 * Blank lines are dropped; nothing is interpreted beyond the guess.
 */
function readBulkRegistrantColumns(text) {
  const records = parseCsvText(String(text || '').replace(/^﻿/, ''))
    .map(r => r.map(cell => String(cell === null || cell === undefined ? '' : cell).trim()))
    .filter(r => r.some(cell => cell !== ''));
  if (!records.length) return { records: [], fields: [], hasHeader: false, columns: 0 };
  const columns = records.reduce((n, r) => Math.max(n, r.length), 0);

  const headerFields = [];
  for (let i = 0; i < columns; i++) {
    headerFields.push(BULK_REGISTRANT_HEADER_FIELDS[String(records[0][i] || '').toLowerCase()] || '');
  }
  const hasHeader = headerFields.some(Boolean);
  const fields = hasHeader ? headerFields : guessBulkRegistrantFields_(records, columns);
  return { records, fields, hasHeader, columns };
}

/**
 * With no header line, a column's guess comes from what is IN it: mostly
 * emails is Email, mostly phone numbers is Phone, and of what is left the
 * first text column is the Name — unless the first two text columns side by
 * side hold nothing but single words, which is a First and a Last. Only a
 * guess, and shown as one: the person maps the columns before anything is
 * matched.
 */
function guessBulkRegistrantFields_(records, columns) {
  const sample = records.slice(0, 50);
  const shapes = [];
  for (let i = 0; i < columns; i++) {
    const s = { filled: 0, email: 0, phone: 0, time: 0, text: 0, oneWord: 0 };
    sample.forEach(r => {
      const v = String(r[i] || '');
      if (!v) return;
      s.filled++;
      if (BULK_REGISTRANT_EMAIL_RE.test(v)) s.email++;
      else if (bulkLooksLikePhone_(v)) s.phone++;
      else if (bulkLooksLikeTime_(v)) s.time++;
      else {
        s.text++;
        if (!/[\s,]/.test(v)) s.oneWord++;
      }
    });
    shapes.push(s);
  }
  const fields = new Array(columns).fill('');
  let sawEmail = false;
  let sawPhone = false;
  let sawTime = false;
  shapes.forEach((s, i) => {
    if (!s.filled) return;
    if (!sawEmail && s.email * 2 >= s.filled) { fields[i] = 'email'; sawEmail = true; return; }
    if (!sawPhone && s.phone * 2 >= s.filled) { fields[i] = 'phone'; sawPhone = true; return; }
    if (!sawTime && s.time * 2 >= s.filled) { fields[i] = 'time'; sawTime = true; }
  });
  const textCols = [];
  shapes.forEach((s, i) => { if (!fields[i] && s.filled && s.text * 2 >= s.filled) textCols.push(i); });
  const single = i => shapes[i].text > 0 && shapes[i].oneWord === shapes[i].text;
  if (textCols.length >= 2 && textCols[1] === textCols[0] + 1 && single(textCols[0]) && single(textCols[1])) {
    fields[textCols[0]] = 'first';
    fields[textCols[1]] = 'last';
  } else if (textCols.length) {
    fields[textCols[0]] = 'name';
  }
  return fields;
}

/** Digits enough for a phone and no letters: "610-555-0100", "(610) 555 0100 x2" is not. */
function bulkLooksLikePhone_(value) {
  return bulkPhoneDigits_(value).length >= 7 && !/[a-z]/i.test(String(value || ''));
}

/**
 * A typed appointment time, as the minutes-of-day it could mean: "10:30 AM" →
 * [630], "2pm" → [840], "14:15" → [855], and an AMBIGUOUS "10:30" or "3" →
 * both readings ([630, 1350] / [180, 900]), because the list is matched against
 * the session's own free slots and a daytime session has only one of them.
 * Pure. [] for anything that is not a time. Digits alone are only a time with a
 * colon, dot or am/pm beside them — a bare "30" is a quantity, not 12:30.
 */
function bulkTimeCandidates_(value) {
  const text = String(value === null || value === undefined ? '' : value).trim().toLowerCase();
  if (!text) return [];
  if (text === 'noon') return [720];
  if (text === 'midnight') return [0];
  const m = text.match(/^(\d{1,2})(?:[:.h]?(\d{2}))?\s*([ap])?\.?\s*(?:m\.?)?$/);
  if (!m) return [];
  const hasMark = /[:.h]/.test(text) || !!m[3];
  if (!hasMark && !/^\d{3,4}$/.test(text)) return [];
  let hour = Number(m[1]);
  let min = Number(m[2] || 0);
  if (/^\d{3,4}$/.test(text)) { hour = Math.floor(Number(text) / 100); min = Number(text) % 100; }
  if (min > 59 || hour > 23) return [];
  if (m[3]) {
    if (hour < 1 || hour > 12) return [];
    return [(hour % 12) * 60 + (m[3] === 'p' ? 720 : 0) + min];
  }
  if (hour === 0 || hour >= 13) return [hour * 60 + min];
  // 1–12 with no marker: either half of the day.
  return [(hour % 12) * 60 + min, (hour % 12) * 60 + 720 + min];
}

/** True when a cell reads as a clock time (see bulkTimeCandidates_). */
function bulkLooksLikeTime_(value) {
  return bulkTimeCandidates_(value).length > 0;
}

/** "10:30 AM" (a slot's start label) → minutes since midnight, or -1. */
function bulkSlotMinutes_(startLabel) {
  const c = bulkTimeCandidates_(startLabel);
  return c.length === 1 ? c[0] : -1;
}

/**
 * Rows as people, through the mapping the person chose:
 * [{ name, phone, email, line }] where `line` is the row's number in the list
 * as they see it (the header, if any, is line 1). Name fields mapped twice are
 * joined; a phone or email mapped twice keeps the first one filled in.
 */
function peopleFromBulkRecords(records, fields, hasHeader) {
  const body = hasHeader ? (records || []).slice(1) : (records || []);
  const people = [];
  body.forEach((record, i) => {
    const p = { name: '', first: '', last: '', phone: '', email: '', time: '', dates: '' };
    (fields || []).forEach((field, c) => {
      if (!field || BULK_REGISTRANT_COLUMN_FIELDS.indexOf(field) === -1) return;
      const value = String((record && record[c]) || '').trim();
      if (!value) return;
      if (field === 'phone' || field === 'email' || field === 'time') { p[field] = p[field] || value; return; }
      if (field === 'dates') { p.dates = p.dates ? `${p.dates}; ${value}` : value; return; }
      p[field] = p[field] ? `${p[field]} ${value}` : value;
    });
    // "Smith, Jane" in a single cell is a name, read the way the roll reads it.
    const name = p.name || composeMemberName(p.first, p.last);
    const parts = splitPersonName(name);
    const full = composeMemberName(parts.first, parts.last) || name;
    if (!String(full || '').trim()) return;
    const person = { name: full, phone: p.phone, email: p.email, line: i + 1 + (hasHeader ? 1 : 0) };
    // Only when a Time column was mapped and filled, so a list for an ordinary
    // program reads back exactly as it always did. `timeMins` is what the
    // dialog matches against the session's free slots; `time` is what was typed.
    if (p.time) { person.time = p.time; person.timeMins = bulkTimeCandidates_(p.time); }
    // Likewise a Dates column: the row's own dates (see BULK_REGISTRANT_LOOKBACK_DAYS).
    if (p.dates) { person.datesTyped = p.dates; person.dateKeys = parseBulkDateList_(p.dates); }
    people.push(person);
  });
  return people;
}

// ---- An Excel file, read as it is rather than "save it as CSV first".
//
// An .xlsx is a zip of XML parts, and Apps Script can open a zip
// (Utilities.unzip) — so the dialog sends the file's bytes here and gets back
// the FIRST VISIBLE SHEET as the same text a paste would have been, which then
// goes through readBulkRegistrantColumns like any other list. Nothing about
// the mapping or the review changes, and the text lands in the paste box, so
// what the workbook read is on screen to be checked and edited.
//
// Read with a few regular expressions rather than XmlService: the four parts
// that matter (the workbook's sheet list, its relationships, the shared
// strings, one sheet) are flat and machine-written, and a pure reader over
// strings is a reader the tests can run. Values are what Excel STORED — a
// phone typed as a number reads back as its digits, a date as its serial
// number, which for a list of names, phones and emails is no loss. The old
// binary .xls is not a zip and is refused by name in the dialog.

/** Bytes of an .xlsx (base64, from the dialog) → { text, sheetName, ...readBulkRegistrantColumns(text) }. */
function readBulkRegistrantXlsx(base64) {
  let entries;
  try {
    const bytes = Utilities.base64Decode(String(base64 || ''));
    entries = Utilities.unzip(Utilities.newBlob(bytes, 'application/zip', 'list.xlsx'));
  } catch (e) {
    throw new Error('That file could not be opened as an Excel workbook (.xlsx). Save it as CSV and open that instead.');
  }
  const parts = {};
  (entries || []).forEach(b => {
    const name = String(b.getName() || '').replace(/^\/+/, '');
    if (/\.(xml|rels)$/i.test(name)) parts[name] = b.getDataAsString('UTF-8');
  });
  const sheet = bulkXlsxFirstSheet_(parts);
  if (!sheet) throw new Error('No sheet found in that Excel file.');
  const text = bulkRowsToTabText_(sheet.rows);
  return Object.assign({ text, sheetName: sheet.name }, readBulkRegistrantColumns(text));
}

/** The first visible sheet of an unzipped .xlsx ({ path: xml }) as { name, rows: [[string]] }, or null. */
function bulkXlsxFirstSheet_(parts) {
  const workbook = parts['xl/workbook.xml'];
  if (!workbook) return null;
  const rels = {};
  bulkXmlTags_(parts['xl/_rels/workbook.xml.rels'] || '', 'Relationship').forEach(a => {
    if (a.Id) rels[a.Id] = a.Target || '';
  });
  const sheets = bulkXmlTags_(workbook, 'sheet');
  const pick = sheets.find(a => !a.state || a.state === 'visible') || sheets[0];
  if (!pick) return null;
  const relId = pick['r:id'] || Object.keys(pick).filter(k => /:id$/.test(k)).map(k => pick[k])[0];
  let target = String(rels[relId] || 'worksheets/sheet1.xml');
  target = target.charAt(0) === '/' ? target.slice(1) : `xl/${target}`;
  const xml = parts[target];
  if (xml === undefined) return null;
  return { name: pick.name || '', rows: bulkXlsxSheetRows_(xml, bulkXlsxSharedStrings_(parts['xl/sharedStrings.xml'] || '')) };
}

/** Every <prefix:tag …> opening tag's attributes, entity-decoded. */
function bulkXmlTags_(xml, tag) {
  const out = [];
  const re = new RegExp(`<(?:[\\w-]+:)?${tag}\\b([^>]*)>`, 'g');
  let m;
  while ((m = re.exec(String(xml || '')))) out.push(bulkXmlAttrs_(m[1]));
  return out;
}

function bulkXmlAttrs_(text) {
  const attrs = {};
  const re = /([\w:-]+)\s*=\s*("([^"]*)"|'([^']*)')/g;
  let m;
  while ((m = re.exec(String(text || '')))) attrs[m[1]] = bulkXmlDecode_(m[3] !== undefined ? m[3] : m[4]);
  return attrs;
}

/** XML entities, then Excel's own _xHHHH_ escapes for control characters. */
function bulkXmlDecode_(text) {
  return String(text || '')
    .replace(/&(lt|gt|amp|quot|apos|#\d+|#x[0-9a-f]+);/gi, (all, e) => {
      const k = e.toLowerCase();
      if (k === 'lt') return '<';
      if (k === 'gt') return '>';
      if (k === 'amp') return '&';
      if (k === 'quot') return '"';
      if (k === 'apos') return "'";
      const code = k.charAt(1) === 'x' ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10);
      return isFinite(code) ? String.fromCodePoint(code) : all;
    })
    .replace(/_x([0-9a-f]{4})_/gi, (all, hex) => String.fromCharCode(parseInt(hex, 16)));
}

/** The text of every <t> in a fragment, joined — a rich-text cell is several runs. Phonetic hints dropped. */
function bulkXlsxText_(fragment) {
  const src = String(fragment || '').replace(/<(?:[\w-]+:)?rPh\b[\s\S]*?<\/(?:[\w-]+:)?rPh>/g, '');
  let text = '';
  const re = /<(?:[\w-]+:)?t\b[^>]*?(?:\/>|>([\s\S]*?)<\/(?:[\w-]+:)?t>)/g;
  let m;
  while ((m = re.exec(src))) text += bulkXmlDecode_(m[1] || '');
  return text;
}

function bulkXlsxSharedStrings_(xml) {
  const out = [];
  const re = /<(?:[\w-]+:)?si\b[^>]*?(?:\/>|>([\s\S]*?)<\/(?:[\w-]+:)?si>)/g;
  let m;
  while ((m = re.exec(String(xml || '')))) out.push(bulkXlsxText_(m[1] || ''));
  return out;
}

/** "AB12" → 27 (zero-based column), or -1. */
function bulkXlsxColumnIndex_(ref) {
  const letters = (String(ref || '').match(/^[A-Z]+/i) || [''])[0].toUpperCase();
  if (!letters) return -1;
  let n = 0;
  for (let i = 0; i < letters.length; i++) n = n * 26 + (letters.charCodeAt(i) - 64);
  return n - 1;
}

/** One sheet's XML as rows of strings, gaps kept where a cell reference skips a column. */
function bulkXlsxSheetRows_(xml, shared) {
  const rows = [];
  const rowRe = /<(?:[\w-]+:)?row\b[^>]*?(?:\/>|>([\s\S]*?)<\/(?:[\w-]+:)?row>)/g;
  const cellRe = /<(?:[\w-]+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:[\w-]+:)?c>)/g;
  const valueRe = /<(?:[\w-]+:)?v\b[^>]*>([\s\S]*?)<\/(?:[\w-]+:)?v>/;
  let rm;
  while ((rm = rowRe.exec(String(xml || '')))) {
    const row = [];
    const body = rm[1] || '';
    let cm;
    cellRe.lastIndex = 0;
    while ((cm = cellRe.exec(body))) {
      const attrs = bulkXmlAttrs_(cm[1]);
      const inner = cm[2] || '';
      const vm = inner.match(valueRe);
      const raw = vm ? bulkXmlDecode_(vm[1]) : '';
      let value;
      if (attrs.t === 's') value = shared[parseInt(raw, 10)] || '';
      else if (attrs.t === 'inlineStr') value = bulkXlsxText_(inner);
      else if (attrs.t === 'b') value = raw === '1' ? 'TRUE' : (raw === '0' ? 'FALSE' : raw);
      else value = raw;
      const col = bulkXlsxColumnIndex_(attrs.r);
      const at = col >= 0 ? col : row.length;
      while (row.length < at) row.push('');
      row[at] = value;
    }
    rows.push(row);
  }
  return rows;
}

/** Rows as tab-separated text parseCsvText (11) reads back cell for cell. */
function bulkRowsToTabText_(rows) {
  return (rows || [])
    .map(r => r.map(cell => {
      const v = String(cell === null || cell === undefined ? '' : cell);
      return /[\t\n\r",]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
    }).join('\t'))
    .filter(line => line.replace(/\t/g, '').trim() !== '')
    .join('\n');
}

/**
 * The pasted text as people, with the columns as guessed — what the dialog
 * does in one step when nobody changes the mapping.
 */
function parseBulkRegistrantPaste(text) {
  const read = readBulkRegistrantColumns(text);
  return peopleFromBulkRecords(read.records, read.fields, read.hasHeader);
}

/** The last ten digits — enough to match "610-555-0100" to "(610) 555 0100". */
function bulkPhoneDigits_(value) {
  const digits = String(value || '').replace(/\D/g, '');
  return digits.length > 10 ? digits.slice(-10) : digits;
}

/**
 * Each pasted person against the roll. Pure: `rollRows` / `map` are
 * Member_Roll rows and its index map, `corrections` the remembered spellings.
 *
 * Returns the people with { match: 'exact'|'contact'|'similar'|'new',
 * candidates: [roll names], suggested: the name the dialog pre-selects }.
 * Retired rows still match — a returning member is the same person — but are
 * listed after the active ones.
 */
function matchBulkRegistrantsToRoll(people, rollRows, map, corrections) {
  const byName = {};
  const byPhone = {};
  const byEmail = {};
  const bySurname = {};
  const ordered = (rollRows || []).slice().sort((a, b) =>
    (memberRollIsRetired(a, map) ? 1 : 0) - (memberRollIsRetired(b, map) ? 1 : 0));
  const push = (index, key, name) => {
    if (!key) return;
    (index[key] = index[key] || []);
    if (index[key].indexOf(name) === -1) index[key].push(name);
  };
  ordered.forEach(row => {
    const name = String(row[map['Name']] || '').trim();
    if (!name) return;
    push(byName, normalizeNameKey(name), name);
    push(byName, normalizeNameKey(row[map['Display_Name']]), name);
    const phone = bulkPhoneDigits_(row[map['Phone']]);
    if (phone.length >= 7) push(byPhone, phone, name);
    push(byEmail, String(row[map['Email']] || '').trim().toLowerCase(), name);
    push(bySurname, bulkSurnameKey_(name), name);
  });

  return (people || []).map(person => {
    const typed = canonicalMemberName(person.name, corrections || {});
    const exact = byName[normalizeNameKey(typed)] || [];
    if (exact.length) {
      return Object.assign({}, person, { name: typed, match: 'exact', candidates: exact, suggested: exact[0] });
    }
    const contact = [];
    const phone = bulkPhoneDigits_(person.phone);
    (phone.length >= 7 ? byPhone[phone] || [] : []).forEach(n => { if (contact.indexOf(n) === -1) contact.push(n); });
    (byEmail[String(person.email || '').trim().toLowerCase()] || [])
      .forEach(n => { if (contact.indexOf(n) === -1) contact.push(n); });
    if (contact.length) {
      // One candidate is a suggestion; several people on one number is the
      // household or the office's own line, and a person has to choose.
      return Object.assign({}, person, { name: typed,
        match: 'contact', candidates: contact, suggested: contact.length === 1 ? contact[0] : typed
      });
    }
    const similar = (bySurname[bulkSurnameKey_(typed)] || []);
    if (similar.length) {
      return Object.assign({}, person, { name: typed, match: 'similar', candidates: similar, suggested: typed });
    }
    return Object.assign({}, person, { name: typed, match: 'new', candidates: [], suggested: typed });
  });
}

/** "jane smith" → "smith|j". Empty for a one-word name, which matches nothing. */
function bulkSurnameKey_(name) {
  const parts = splitPersonName(String(name || ''));
  const first = normalizeNameKey(parts.first);
  const last = normalizeNameKey(parts.last);
  return first && last ? `${last}|${first.charAt(0)}` : '';
}

/**
 * Every program the list can be pasted against: one entry per building ×
 * title, with its upcoming dated sessions through the end of next month.
 * Lunch-only rows are left out. Appointment programs ARE offered, with their free
 * times per date (see groupBulkRegistrantPrograms_).
 */
function listBulkRegistrantPrograms() {
  // Session table only. This list keeps dated sessions, and those come from the
  // session table alone — reading the whole Registrants tab (and two more tabs)
  // to build it made the dialog's program box take far longer than anything
  // else on the page.
  const choices = collectKnownProgramChoices(null, [], { sessionsOnly: true });
  // The ONE exception: an appointment program needs to know which of its times
  // are already taken, and that is a fact about the Registrants tab. Read only
  // when there is an appointment session in the window to ask about, so a
  // workbook with no such program pays nothing for them being offered.
  let booked = null;
  try {
    const todayKey = formatDateKey(new Date());
    const horizonKey = deskMonthHorizonKey(new Date());
    const wanted = choices.some(c => c.appointment && c.dateKey && c.dateKey >= todayKey && c.dateKey <= horizonKey);
    if (wanted) {
      const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_NAMES.REGISTRANT_DASH);
      booked = readBookedAppointmentTimes(sheet ? getSectionedRowValues(sheet, HEADERS.All_Registrants, 'Event_ID') : []);
    }
  } catch (err) {
    log(`ℹ️ Bulk registrants could not read the booked appointment times (${err}) — every slot will show as free; the write still refuses a taken one.`);
  }
  return groupBulkRegistrantPrograms_(choices, booked);
}

/**
 * Pure half of listBulkRegistrantPrograms(), so the grouping is testable.
 *
 * AN APPOINTMENT PROGRAM IS OFFERED, with `appointment: true` and, on each
 * session, `times` — the free slots as [{ value: '10:30 AM', label:
 * '10:30 AM – 11:00 AM', min: 630 }] from the very function Quick Mark's time
 * dropdown uses (freeAppointmentTimesForChoice), so the desk and this dialog
 * are never offered different chairs. A list for such a program carries a TIME
 * per person (see registerOneBulkPerson_); what it never carries is a standing
 * place or "every date", because a chair at a time does not repeat.
 */
function groupBulkRegistrantPrograms_(choices, bookedTimes, options) {
  const keepPastOnly = !!(options && options.keepPastOnly);
  const todayKey = formatDateKey(new Date());
  const sinceKey = formatDateKey(new Date(Date.now() - BULK_REGISTRANT_LOOKBACK_DAYS * 86400000));
  const horizonKey = deskMonthHorizonKey(new Date());
  const byKey = {};
  (choices || []).forEach(choice => {
    if (!choice.dateKey || choice.lunchOnly) return;
    if (choice.dateKey < sinceKey || choice.dateKey > horizonKey) return;
    // An appointment's past chairs are not offered: its free times are cut
    // from today forward, and a past slot is a fact for Quick Mark, not a list.
    if (choice.appointment && choice.dateKey < todayKey) return;
    const key = `${choice.location}${QUICK_MARK_SESSION_KEY_SEPARATOR}${choice.title}`;
    if (!byKey[key]) {
      // `todayKey` is the WORKBOOK's today, carried so the dialog can grey out
      // an attended box that would mark nothing. The tablet's own clock is not
      // an answer here: it may be in another timezone, or simply wrong, and
      // the rule has to be the one the write will apply.
      byKey[key] = { key, title: choice.title, location: choice.location, todayKey, sessions: [] };
    }
    if (choice.appointment) byKey[key].appointment = true;
    if (byKey[key].sessions.some(s => s.value === choice.label)) return;
    const session = {
      value: choice.label,
      dateKey: choice.dateKey,
      dateLabel: formatDateLabel(parseDateKey(choice.dateKey))
    };
    if (choice.dateKey < todayKey) session.past = true;
    // A past session made by hand (99zzm) keeps its program on the list even
    // when nothing is ahead: it exists only so somebody can be put on it.
    if (choice.manual) session.manual = true;
    if (choice.appointment) {
      let times = [];
      try {
        times = freeAppointmentTimesForChoice(choice, bookedTimes || {})
          .map(t => ({ value: t.value, label: t.label, min: bulkSlotMinutes_(t.value) }));
      } catch (err) {
        log(`ℹ️ Bulk registrants could not cut the appointment times for ${choice.label} (${err}).`);
      }
      session.times = times;
    }
    byKey[key].sessions.push(session);
  });
  return Object.keys(byKey).map(k => byKey[k])
    // A program whose only dates are past is not offered: there is nothing to
    // register anybody onto from today, and a list of finished programs would
    // bury the live ones.
    .filter(p => keepPastOnly || p.sessions.some(s => !s.past || s.manual))
    .map(p => {
      p.sessions.sort((a, b) => a.dateKey.localeCompare(b.dateKey));
      const ahead = p.sessions.filter(s => !s.past).length;
      const behind = p.sessions.length - ahead;
      p.label = `${p.title} — ${p.location || 'no location'} (${ahead} upcoming${behind ? `, ${behind} past` : ''}${p.appointment ? ', by appointment' : ''})`;
      return p;
    })
    .sort((a, b) => a.label.localeCompare(b.label));
}

/**
 * Which session values one person is registered for. Pure. A `picked` list
 * is re-checked against the program's own sessions — a date that has gone
 * past, or a value the dialog did not draw, is not a date anybody chose.
 */
function bulkRegistrantSessionsFor(program, recurrence, pickedDateKeys) {
  const all = (program && program.sessions) || [];
  // Next / every / standing mean from today on; a past date is only reached by
  // being named (see BULK_REGISTRANT_LOOKBACK_DAYS).
  const sessions = all.filter(s => !s.past);
  if (recurrence === 'picked') {
    const wanted = {};
    (pickedDateKeys || []).forEach(k => { wanted[String(k)] = true; });
    return all.filter(s => wanted[s.dateKey]);
  }
  if (!sessions.length) return [];
  if (recurrence === 'next' || recurrence === 'club') return [sessions[0]];
  if (recurrence === 'all') return sessions.slice();
  if (recurrence === 'picked') {
    const wanted = {};
    (pickedDateKeys || []).forEach(k => { wanted[String(k)] = true; });
    return sessions.filter(s => wanted[s.dateKey]);
  }
  return [];
}

/**
 * Which of a person's sessions an attended tick may be applied to, as date
 * keys. Pure, and the one statement of the rule in the banner above:
 * attendance is a fact about a day, so a tick reaches today and anything
 * earlier and no future date at all. `todayKey` is the caller's — the job
 * reads it per slice, because a slice handed on overnight is standing on a
 * different day from the one the list was reviewed on.
 */
function bulkRegistrantAttendedDateKeys(sessions, todayKey) {
  const today = String(todayKey || '');
  if (!today) return [];
  return (sessions || [])
    .filter(s => s && s.dateKey && String(s.dateKey) <= today)
    .map(s => String(s.dateKey));
}

/**
 * Who is already on this program. Pure: `registrantRows` / `regMap` are
 * All_Registrants rows, `clubRows` / `clubMap` Club_Members rows.
 *
 * Returns lookup(name) → { alreadyOn: { dateKey: status }, standing: bool }.
 * A session is matched the way 85 matches one (duplicateRegistrationSessionKey:
 * date + building + canonical title) and a person the way 85 does too
 * (duplicateRegistrationNameKey), so "already registered" here and "a
 * duplicate" there are the same judgement. Cancelled and Superseded rows are
 * not registrations; guests are somebody else's.
 */
function buildBulkRegistrantAlreadyIndex_(program, registrantRows, regMap, clubRows, clubMap) {
  const location = String((program && program.location) || '').trim().toLowerCase();
  const titleKey = String(quickMarkTitleKey((program && program.title) || '') || '').toLowerCase();
  const sessionDate = {};
  ((program && program.sessions) || []).forEach(s => {
    sessionDate[`s:${s.dateKey}|${location}|${titleKey}`] = s.dateKey;
  });

  const byName = {};
  // CANCELLED ROWS, KEPT APART. They are not registrations, which is why
  // `alreadyOn` has never counted them and why registering somebody whose
  // booking was cancelled is a thing this dialog must go on allowing. But
  // "put them back on" is an action ABOUT a cancelled row, and a review that
  // could not see one would untick every person it was meant for. Two maps
  // rather than one value, so neither question can be answered with the
  // other's answer.
  const cancelledByName = {};
  (registrantRows || []).forEach(row => {
    const status = String(row[regMap['Program_Status']] || '').trim();
    if (status === 'Superseded') return;
    if (/guest/i.test(String(row[regMap['Person_Type']] || ''))) return;
    const dateKey = sessionDate[duplicateRegistrationSessionKey(row, regMap)];
    if (!dateKey) return;
    const nameKey = duplicateRegistrationNameKey(row[regMap['Name']]);
    if (!nameKey) return;
    if (status === 'Cancelled') {
      cancelledByName[nameKey] = cancelledByName[nameKey] || {};
      cancelledByName[nameKey][dateKey] = status;
      return;
    }
    byName[nameKey] = byName[nameKey] || {};
    // Active beats Waitlisted when a person has both on one date.
    if (byName[nameKey][dateKey] !== 'Active') byName[nameKey][dateKey] = status || 'Active';
  });

  const standing = {};
  (clubRows || []).forEach(row => {
    if (!isTruthyCheckbox(row[clubMap['Active']])) return;
    if (String(quickMarkTitleKey(row[clubMap['Club']]) || '').toLowerCase() !== titleKey) return;
    const rowLocation = String(row[clubMap['Location']] || '').trim().toLowerCase();
    if (rowLocation && location && rowLocation !== location) return;
    const nameKey = duplicateRegistrationNameKey(row[clubMap['Name']]);
    if (nameKey) standing[nameKey] = true;
  });

  return name => {
    const key = duplicateRegistrationNameKey(name);
    return {
      nameKey: key,
      alreadyOn: (key && byName[key]) || {},
      cancelledOn: (key && cancelledByName[key]) || {},
      standing: !!(key && standing[key])
    };
  };
}

/**
 * The names the dialog offers for one matched person, each carrying what the
 * dialog needs to judge a duplicate without asking again: [{ name, label,
 * nameKey, alreadyOn, standing }]. Pure.
 */
function bulkRegistrantOptions_(person, lookup) {
  const names = [];
  (person.candidates || []).forEach(n => { if (names.indexOf(n) === -1) names.push(n); });
  if (person.match !== 'exact' && names.indexOf(person.name) === -1) names.push(person.name);
  return names.map(n => Object.assign({
    name: n,
    label: n === person.name && person.match !== 'exact' ? `${n} (as typed — new)` : n
  }, lookup(n)));
}

/**
 * EVERYBODY ALREADY ON ONE PROGRAM, as the same `people` the paste produces.
 *
 * THE SECOND WAY IN, and the one that is right for every action but Register.
 * A list is pasted when it comes from outside the workbook — a leader's email,
 * a sign-in sheet — and that is how people get PUT ON a program. The sentences
 * this dialog grew to answer are the other direction: "the Tuesday class is
 * cancelled, take everybody off", "these six dropped out", "move the waiting
 * list onto the trip". Every one of those is about people the workbook already
 * knows, and asking somebody to type their names back in — against a roll that
 * will then match them "similar" and offer them a choice of spellings — is
 * asking them to re-key what is already on the tab, with a chance of picking
 * the wrong Mary at the end of it.
 *
 * So this reads them off the program instead. Pure, so the fold is testable:
 * `registrantRows` / `regMap` are All_Registrants rows, `clubRows` / `clubMap`
 * Club_Members rows.
 *
 * ONE ENTRY PER PERSON, not per row, because every action in this dialog is a
 * decision about a person and a scope of dates — the dates themselves ride on
 * `alreadyOn`, exactly as they do for a pasted name, which is what lets the
 * review table and its notes be the same code for both ways in. The match is
 * `exact` by construction: these names came off the tab, so there is no
 * spelling to resolve and no choice to offer. Sorted by name, because a person
 * looking for somebody in a list of forty reads rather than scrolls.
 *
 * Guests are not listed: a guest is cancelled, waitlisted and moved WITH the
 * person who brought them (matchesCancellationParty, 71), so offering them as
 * a row of their own would be offering the same decision twice.
 */
function bulkRosterPeopleFrom_(program, registrantRows, regMap, clubRows, clubMap) {
  const lookup = buildBulkRegistrantAlreadyIndex_(program, registrantRows, regMap, clubRows, clubMap);
  const location = String((program && program.location) || '').trim().toLowerCase();
  const titleKey = String(quickMarkTitleKey((program && program.title) || '') || '').toLowerCase();
  const dates = {};
  ((program && program.sessions) || []).forEach(s => {
    dates[`s:${s.dateKey}|${location}|${titleKey}`] = true;
  });

  const byKey = {};
  const order = [];
  (registrantRows || []).forEach(row => {
    const status = String(row[regMap['Program_Status']] || '').trim();
    if (status === 'Superseded') return;
    if (/guest/i.test(String(row[regMap['Person_Type']] || ''))) return;
    if (!dates[duplicateRegistrationSessionKey(row, regMap)]) return;
    const name = String(row[regMap['Name']] || '').trim();
    const key = duplicateRegistrationNameKey(name);
    if (!name || !key) return;
    if (!byKey[key]) {
      byKey[key] = { name, phone: '', email: '', statuses: {} };
      order.push(key);
    }
    const person = byKey[key];
    // The first non-blank of each, which is nearly always every row's: a
    // person's number is a fact about them, not about one booking.
    if (!person.phone && regMap['Phone'] !== undefined) person.phone = String(row[regMap['Phone']] || '').trim();
    if (!person.email && regMap['Email'] !== undefined) person.email = String(row[regMap['Email']] || '').trim();
    if (status) person.statuses[status] = (person.statuses[status] || 0) + 1;
  });

  return order
    .map(key => byKey[key])
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((person, i) => {
      const found = lookup(person.name);
      const states = Object.keys(person.statuses).sort();
      return {
        name: person.name,
        phone: person.phone,
        email: person.email,
        line: i + 1,
        match: 'exact',
        candidates: [person.name],
        suggested: person.name,
        // WHAT THEY ARE NOW, said on the row, because it is what decides which
        // actions can do anything: there is nothing to cancel about a
        // cancellation and nothing to promote about an Active seat.
        statuses: states,
        options: [Object.assign({ name: person.name, label: person.name }, found)]
      };
    });
}

/**
 * Called from the dialog's "pick from the program" button: the program's own
 * people, in the review's shape. Reads; writes nothing.
 */
function previewBulkRegistrantsFromRoster(programKey) {
  const program = listBulkRegistrantPrograms().filter(p => p.key === String(programKey || ''))[0];
  if (!program) {
    return { ok: false, message: '\u26a0\ufe0f That program has no upcoming dates any more \u2014 close this and open it again.' };
  }
  let people = [];
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const regSheet = ss.getSheetByName(SHEET_NAMES.REGISTRANT_DASH);
    const regRows = regSheet ? getSectionedRowValues(regSheet, HEADERS.All_Registrants, 'Event_ID') : [];
    const clubRows = readClubMemberRows(ss.getSheetByName(SHEET_NAMES.CLUB_MEMBERS));
    people = bulkRosterPeopleFrom_(program, regRows, getIndexMap(HEADERS.All_Registrants),
      clubRows, getIndexMap(HEADERS.Club_Members));
  } catch (err) {
    log(`\u26a0\ufe0f Bulk registrations could not read who is on ${program.label} (${err}).`);
    return { ok: false, message: `\u26a0\ufe0f Could not read who is on that program: ${err}` };
  }
  if (!people.length) {
    return { ok: false, message: '\u2796 Nobody is registered on any of that program\u2019s upcoming dates yet, ' +
      'so there is nobody to change. Paste a list to put people on it.' };
  }
  return {
    ok: true,
    people,
    fromRoster: true,
    duplicatesChecked: true,
    counts: { exact: people.length, contact: 0, similar: 0, 'new': 0 }
  };
}

// ----------------------------------------------------------------------------
// The third way in: a session that was deleted, off Deleted_Event_Triage
// ----------------------------------------------------------------------------
//
// When a calendar event goes, its registrants are MOVED to the triage tab
// (moveRegistrantsToTriage, 26) and the sentence the office then needs is "put
// those people on the replacement". The names are on the tab already, so this
// reads them off it into the same review a paste produces — matched against
// the roll and checked against who is already on the target program — and,
// once the job has put somebody on, takes THAT person's triage row away so the
// tab stops asking the office to confirm somebody who has been dealt with.
// Someone the job did not write (already registered, refused, not reached)
// stays in triage. Guests are not listed and not removed: they ride with the
// person who brought them, and Register here is per person.

/** One triage session's identity: its Event_ID, else title | location | date. */
function bulkTriageEventKey_(row, tMap) {
  const id = String(row[tMap['Event_ID']] || '').trim();
  if (id) return id;
  const d = coerceDate(row[tMap['Event_Date']]);
  return [row[tMap['Deleted_Event_Title']] || row[tMap['Event']] || '',
    row[tMap['Deleted_Event_Location']] || row[tMap['Location']] || '',
    d ? formatDateKey(d) : ''].join('|');
}

/** Pure: [{ key, label, count }] — one per deleted session, newest first. */
function bulkTriageEventsFrom_(triageRows, tMap) {
  const byKey = {};
  const order = [];
  (triageRows || []).forEach(row => {
    if (/guest/i.test(String(row[tMap['Person_Type']] || ''))) return;
    if (!String(row[tMap['Name']] || '').trim()) return;
    const key = bulkTriageEventKey_(row, tMap);
    if (!byKey[key]) {
      const d = coerceDate(row[tMap['Event_Date']]);
      byKey[key] = {
        key, count: 0, dateKey: d ? formatDateKey(d) : '',
        label: `${row[tMap['Deleted_Event_Title']] || row[tMap['Event']] || '(untitled)'}` +
          ` — ${row[tMap['Deleted_Event_Location']] || row[tMap['Location']] || ''}` +
          (d ? ` — ${formatDateLabel(d)}` : '')
      };
      order.push(key);
    }
    if (String(row[tMap['Program_Status']] || '').trim() === 'Superseded') return;
    // People, not rows: the review lists one per name, so the count must agree.
    const nameKey = duplicateRegistrationNameKey(row[tMap['Name']]);
    byKey[key].seen = byKey[key].seen || {};
    if (nameKey && !byKey[key].seen[nameKey]) { byKey[key].seen[nameKey] = true; byKey[key].count++; }
  });
  return order.map(k => byKey[k]).sort((a, b) => b.dateKey.localeCompare(a.dateKey))
    .map(e => ({ key: e.key, count: e.count, label: `${e.label} (${e.count})` }));
}

/** Pure: one { name, phone, email, line } per person on one triage session. */
function bulkTriagePeopleFrom_(triageRows, tMap, eventKey) {
  const seen = {};
  const people = [];
  (triageRows || []).forEach(row => {
    if (bulkTriageEventKey_(row, tMap) !== eventKey) return;
    if (/guest/i.test(String(row[tMap['Person_Type']] || ''))) return;
    if (String(row[tMap['Program_Status']] || '').trim() === 'Superseded') return;
    const name = String(row[tMap['Name']] || '').trim();
    const nameKey = duplicateRegistrationNameKey(name);
    if (!name || !nameKey || seen[nameKey]) return;
    seen[nameKey] = true;
    people.push({ name, phone: String(row[tMap['Phone']] || '').trim(),
      email: String(row[tMap['Email']] || '').trim(), line: people.length + 1 });
  });
  return people.sort((a, b) => a.name.localeCompare(b.name)).map((p, i) => Object.assign(p, { line: i + 1 }));
}

function readBulkTriageRows_() {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_NAMES.TRIAGE);
  return sheet ? getSectionedRowValues(sheet, HEADERS.Deleted_Event_Triage, 'Event_ID') : [];
}

/** Called from the dialog: the deleted sessions that still have people in triage. */
function listBulkTriageEvents() {
  try {
    return { ok: true, events: bulkTriageEventsFrom_(readBulkTriageRows_(), getIndexMap(HEADERS.Deleted_Event_Triage)) };
  } catch (err) {
    log(`⚠️ Bulk registrations could not read ${SHEET_NAMES.TRIAGE} (${err}).`);
    return { ok: false, events: [], message: `⚠️ Could not read the triage tab: ${err}` };
  }
}

/** Called from the dialog: one deleted session's people, in the review's shape. Writes nothing. */
function previewBulkRegistrantsFromTriage(args) {
  args = args || {};
  if (!args.programKey) {
    return { ok: false, message: '⚠️ Choose the program to move them onto first.' };
  }
  let people;
  try {
    people = bulkTriagePeopleFrom_(readBulkTriageRows_(), getIndexMap(HEADERS.Deleted_Event_Triage),
      String(args.triageKey || ''));
  } catch (err) {
    return { ok: false, message: `⚠️ Could not read the triage tab: ${err}` };
  }
  if (!people.length) {
    return { ok: false, message: '➖ Nobody is left in triage for that session.' };
  }
  if (people.length > BULK_REGISTRANTS_MAX_PEOPLE) {
    return { ok: false, message: `⚠️ That session has ${people.length} people — more than ` +
      `${BULK_REGISTRANTS_MAX_PEOPLE} at once. Split it into two lists.` };
  }
  return Object.assign(reviewBulkPeople_(people, args.programKey), { fromTriage: true });
}

/**
 * Takes the triage rows of the people the job actually wrote off the tab.
 * Matched on the name key within the one session; never throws (the people are
 * already registered, and a tidy-up must not turn that into a failure).
 */
function removeBulkTriagedPeople_(triageKey, names) {
  try {
    const want = {};
    (names || []).forEach(n => { const k = duplicateRegistrationNameKey(n); if (k) want[k] = true; });
    if (!triageKey || !Object.keys(want).length) return 0;
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_NAMES.TRIAGE);
    if (!sheet) return 0;
    const tMap = getIndexMap(HEADERS.Deleted_Event_Triage);
    const removed = withScriptLock(DESK_LOCK_WAIT_MS * 5, () => {
      const all = getSectionedRows(sheet, HEADERS.Deleted_Event_Triage, 'Event_ID');
      const kept = all.filter(row => !(bulkTriageEventKey_(row, tMap) === triageKey &&
        !/guest/i.test(String(row[tMap['Person_Type']] || '')) &&
        want[duplicateRegistrationNameKey(row[tMap['Name']])]));
      if (kept.length === all.length) return 0;
      renderTriageSheet(false, kept);
      return all.length - kept.length;
    }, 0);
    if (removed) log(`bulkRegistrants: took ${removed} registrant(s) off ${SHEET_NAMES.TRIAGE} after moving them.`);
    return removed || 0;
  } catch (err) {
    log(`⚠️ Bulk registrations could not tidy ${SHEET_NAMES.TRIAGE} (${err}).`);
    return 0;
  }
}

/**
 * Called from the dialog: the mapped list, matched and checked for who is
 * already on the program, for review. Writes nothing.
 *
 * `args` is { records, fields, hasHeader, programKey } — or, for the old
 * one-step call, the pasted text itself.
 */
function previewBulkRegistrants(args) {
  if (typeof args === 'string') args = Object.assign({ programKey: '' }, readBulkRegistrantColumns(args));
  args = args || {};
  const fields = args.fields || [];
  if (!fields.some(f => f === 'name' || f === 'first' || f === 'last')) {
    return { ok: false, message: '⚠️ No column is set to a name. Set at least one column to Name, First name or Last name.' };
  }
  const people = peopleFromBulkRecords(args.records || [], fields, !!args.hasHeader);
  if (!people.length) {
    return { ok: false, message: '⚠️ No names found — every row\'s name columns are empty.' };
  }
  if (people.length > BULK_REGISTRANTS_MAX_PEOPLE) {
    return { ok: false, message: `⚠️ That is ${people.length} people — more than ${BULK_REGISTRANTS_MAX_PEOPLE} ` +
      'at once is a roll import rather than a class list. Split it into two lists.' };
  }

  return reviewBulkPeople_(people, args.programKey);
}

/**
 * A list of { name, phone, email, line } matched against Member_Roll — the half
 * of every review (a program's, or a day's lunches) that does not depend on
 * what the list is FOR. A roll that cannot be read shows everybody as new.
 */
function matchBulkPeopleToRoll_(people) {
  let rows = [];
  const map = getIndexMap(HEADERS.Member_Roll);
  let corrections = {};
  try {
    rows = readMemberRollRows().rows;
    corrections = readMemberNameCorrections();
  } catch (err) {
    log(`ℹ️ Bulk registrants could not read the roll (${err}) — everyone will show as new.`);
  }
  return matchBulkRegistrantsToRoll(people, rows, map, corrections);
}

/**
 * The review's shape for a list of { name, phone, email, line }, wherever it
 * came from (a paste, or Deleted_Event_Triage): matched against the roll and
 * checked against who is already on the chosen program. Writes nothing.
 */
function reviewBulkPeople_(people, programKey) {
  const matched = matchBulkPeopleToRoll_(people);

  let lookup = name => ({ nameKey: duplicateRegistrationNameKey(name), alreadyOn: {}, cancelledOn: {}, standing: false });
  let checked = false;
  const program = programKey
    ? listBulkRegistrantPrograms().filter(p => p.key === programKey)[0]
    : null;
  if (program) {
    try {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      const regSheet = ss.getSheetByName(SHEET_NAMES.REGISTRANT_DASH);
      const regRows = regSheet ? getSectionedRowValues(regSheet, HEADERS.All_Registrants, 'Event_ID') : [];
      const clubRows = readClubMemberRows(ss.getSheetByName(SHEET_NAMES.CLUB_MEMBERS));
      lookup = buildBulkRegistrantAlreadyIndex_(program, regRows, getIndexMap(HEADERS.All_Registrants),
        clubRows, getIndexMap(HEADERS.Club_Members));
      checked = true;
    } catch (err) {
      log(`ℹ️ Bulk registrants could not check who is already registered (${err}).`);
    }
  }

  matched.forEach(p => { p.options = bulkRegistrantOptions_(p, lookup); });
  return {
    ok: true,
    people: matched,
    duplicatesChecked: checked,
    counts: ['exact', 'contact', 'similar', 'new'].reduce((acc, k) => {
      acc[k] = matched.filter(p => p.match === k).length;
      return acc;
    }, {})
  };
}

// ----------------------------------------------------------------------------
// The write, as a sliced job
// ----------------------------------------------------------------------------

function readBulkRegistrantsPlan_() {
  const text = readChunkedScriptProperty(BULK_REGISTRANTS_PLAN_PROP_KEY);
  if (!text) return null;
  try { return JSON.parse(text); } catch (err) { return null; }
}

function readBulkRegistrantsResult_() {
  const text = readChunkedScriptProperty(BULK_REGISTRANTS_RESULT_PROP_KEY);
  if (!text) return null;
  try { return JSON.parse(text); } catch (err) { return null; }
}

function writeBulkRegistrantsResult_(result) {
  return writeChunkedScriptProperty(BULK_REGISTRANTS_RESULT_PROP_KEY, JSON.stringify(result),
    BULK_REGISTRANTS_CHUNK_CHARS, BULK_REGISTRANTS_MAX_CHUNKS);
}

/** Is a list being worked through? Stale state reads as "no" — see 75. */
function isBulkRegistrantsJobActive() {
  return isSlicedJobActive(BULK_REGISTRANTS_JOB_PROP_KEY, BULK_REGISTRANTS_STALE_MS, minutes =>
    `ℹ️ A bulk registration update has been idle for ${minutes} minute(s) — treating it as stopped.`);
}

/**
 * Called from the dialog: saves the reviewed list and starts working through
 * it. `args` is { programKey, picked: [dateKey], people: [{ name, phone,
 * email, recurrence, lunch }] }. Returns the status the dialog polls for —
 * after the first slice, which the dialog does not wait on to show progress.
 */
function startBulkRegistrants(args) {
  args = args || {};
  if (isBulkRegistrantsJobActive()) {
    return Object.assign(bulkRegistrantsStatus(), { ok: false,
      message: '⏳ A list is already being registered — its progress is shown here. ' +
        'Let it finish (or stop it) before starting another.' });
  }
  const program = listBulkRegistrantPrograms().filter(p => p.key === args.programKey)[0];
  if (!program) {
    return { ok: false, message: '⚠️ That program has no upcoming dates any more — nothing was written. ' +
      'Close this and open it again.' };
  }
  const people = (args.people || [])
    .filter(p => String((p && p.name) || '').trim())
    .map(p => ({
      name: String(p.name).trim(),
      phone: String(p.phone || ''),
      email: String(p.email || ''),
      recurrence: BULK_REGISTRANT_RECURRENCES.indexOf(p.recurrence) !== -1 ? p.recurrence : 'next',
      lunch: !!p.lunch,
      // WAS THIS PERSON THERE? The header tick sets it for the list and the
      // row's own tick may disagree; which DATES it then reaches is decided
      // per slice at write time, not here (see the banner).
      //
      // BULK_REGISTRANTS_PLAN_V1 KEEPS ITS KEY. The rule for a stored shape is
      // a new key, and the reason is a reader that would misread the old
      // shape — but this field is purely additive and its absence reads back
      // as false, which is exactly what every plan written before it meant:
      // nobody marked attended. So a job already mid-flight when this shipped
      // carries on correctly, and a plan written here and read by the older
      // code simply ignores it. Nothing stored changed meaning.
      attended: !!p.attended,
      // WHAT TO DO WITH THEM. Absent reads back as 'register', which is what
      // every plan written before this field meant and is why
      // BULK_REGISTRANTS_PLAN_V1 keeps its key: the shape is purely additive
      // and nothing stored changed meaning (the same reasoning as `attended`
      // above). A value outside the vocabulary is refused to 'register' here
      // rather than guessed at further down.
      action: BULK_REGISTRANT_ACTIONS.indexOf(String(p.action)) !== -1 ? String(p.action) : 'register',
      // One sentence, for the Admin_Notes stamp and the ledger entry every
      // status change leaves — "class cancelled", "term ended". Capped by
      // waitlistStamp()/cancellationStamp() where it lands.
      reason: String(p.reason || ''),
      // An appointment program: the ONE date (dateKey) and slot start label
      // ("10:30 AM") this person is booked at. Additive, absent on every
      // ordinary row and on every plan written before it, so the plan key
      // keeps its name.
      apptDate: String(p.apptDate || ''),
      appointmentTime: String(p.appointmentTime || ''),
      // This row's OWN dates, from a Dates column. Additive like the fields
      // above; when present the row is 'picked' on these rather than on the
      // list-wide ticks.
      dateKeys: Array.isArray(p.dateKeys) ? p.dateKeys.map(String) : []
    }))
    .map(p => (p.dateKeys.length ? Object.assign(p, { recurrence: 'picked' }) : p));
  if (!people.length) return { ok: false, message: '⚠️ Nobody is ticked — nothing to do.' };
  if (people.length > BULK_REGISTRANTS_MAX_PEOPLE) {
    return { ok: false, message: `⚠️ More than ${BULK_REGISTRANTS_MAX_PEOPLE} people at once — split the list.` };
  }

  const jobId = Utilities.getUuid();
  // triageKey: the deleted session these people were read from, so finishing
  // can take the ones actually written off Deleted_Event_Triage. Additive, so
  // BULK_REGISTRANTS_PLAN_V1 keeps its key (absent reads as "not from triage").
  const plan = { jobId, program, picked: (args.picked || []).map(String), people,
    triageKey: String(args.triageKey || ''),
    // Asked before Start: only then is the follow-up email offered at the end.
    wantsFollowUp: !!args.wantsFollowUp };
  // WHICH ACTIONS, in the log and in the label, because "40 people queued" on
  // a list that cancels them reads as the opposite of what it is.
  const actions = {};
  people.forEach(x => { actions[x.action] = (actions[x.action] || 0) + 1; });
  const what = Object.keys(actions).sort().map(k => `${actions[k]} ${k}`).join(', ');
  return beginBulkJob_(plan, program.label, what);
}

/**
 * Saves a reviewed plan and starts working through it — the half of starting a
 * list that is the same whatever the list says (a program's registrations, or
 * lunches served). The plan carries its own `jobId` and `people` and, for the
 * lunch mode, `mode: 'lunch'`; nothing here reads what a person is to be GIVEN.
 */
function beginBulkJob_(plan, label, what) {
  const jobId = plan.jobId;
  const people = plan.people;
  if (!writeChunkedScriptProperty(BULK_REGISTRANTS_PLAN_PROP_KEY, JSON.stringify(plan),
    BULK_REGISTRANTS_CHUNK_CHARS, BULK_REGISTRANTS_MAX_CHUNKS)) {
    return { ok: false, message: '⚠️ The list could not be saved to work through — nothing was written. ' +
      'Try a shorter list.' };
  }
  writeBulkRegistrantsResult_({
    jobId, label, total: people.length, next: 0, written: 0, wantsFollowUp: !!plan.wantsFollowUp,
    lines: [], done: false, problem: '', remaining: [], startedAt: Date.now()
  });
  saveSlicedJobState(BULK_REGISTRANTS_JOB_PROP_KEY, {
    startedAt: Date.now(), lastSliceAt: Date.now(), slices: 0, stalledSlices: 0, errorSlices: 0,
    jobId, next: 0, total: people.length, written: 0
  });
  log(`startBulkRegistrants: ${label} — ${people.length} people queued (${what}).`);
  runBulkRegistrantsSlice();
  return Object.assign({ ok: true }, bulkRegistrantsStatus());
}

/** THE TRIGGER HANDLER. Named as a string in BULK_REGISTRANTS_RESUME_HANDLER. */
function resumeBulkRegistrants() {
  runBulkRegistrantsSlice();
}

/**
 * Called from the dialog for a job that stopped without finishing (its
 * watchdog lost, the state gone stale): carry on from the next person rather
 * than asking anybody to paste the rest.
 */
function continueBulkRegistrants() {
  const result = readBulkRegistrantsResult_();
  const plan = readBulkRegistrantsPlan_();
  if (!result || result.done || !plan || plan.jobId !== result.jobId) return bulkRegistrantsStatus();
  if (!isBulkRegistrantsJobActive()) {
    const state = getSlicedJobState(BULK_REGISTRANTS_JOB_PROP_KEY) || {};
    saveSlicedJobState(BULK_REGISTRANTS_JOB_PROP_KEY, {
      startedAt: state.startedAt || Date.now(), lastSliceAt: Date.now(),
      slices: 0, stalledSlices: 0, errorSlices: 0,
      jobId: result.jobId, next: result.next || 0, total: result.total, written: result.written || 0
    });
    runBulkRegistrantsSlice();
  }
  return bulkRegistrantsStatus();
}

/** Called from the dialog: stop after the person being written now. */
function stopBulkRegistrants() {
  const result = readBulkRegistrantsResult_();
  const state = getSlicedJobState(BULK_REGISTRANTS_JOB_PROP_KEY);
  if (state || (result && !result.done)) {
    finishBulkRegistrants_(state || { jobId: result.jobId, next: result.next }, 'was stopped');
  }
  return bulkRegistrantsStatus();
}

/** Called from the dialog once a finished list has been read: forget it. */
function dismissBulkRegistrantsResult() {
  if (isBulkRegistrantsJobActive()) return bulkRegistrantsStatus();
  clearChunkedScriptProperty(BULK_REGISTRANTS_RESULT_PROP_KEY);
  clearChunkedScriptProperty(BULK_FOLLOWUP_PROP_KEY);
  return { exists: false };
}

/**
 * What the dialog shows: { exists, active, stalled, done, label, total, next,
 * written, lines, problem, remaining }. `stalled` is a job neither running nor
 * finished — the one case with a "Carry on" button.
 */
function bulkRegistrantsStatus() {
  const result = readBulkRegistrantsResult_();
  if (!result) return { exists: false };
  // A list that finished a while ago is not news to whoever opens this next —
  // it was showing up, follow-up email and all, in the middle of somebody's
  // next import. Forget it once it is BULK_REGISTRANTS_RESULT_SHOW_MS old.
  if (result.done && result.finishedAt &&
      Date.now() - result.finishedAt > BULK_REGISTRANTS_RESULT_SHOW_MS) {
    return dismissBulkRegistrantsResult();
  }
  const state = getSlicedJobState(BULK_REGISTRANTS_JOB_PROP_KEY);
  const active = !!state && state.jobId === result.jobId && isBulkRegistrantsJobActive();
  return {
    exists: true,
    active,
    stalled: !active && !result.done,
    done: !!result.done,
    label: result.label || '',
    total: result.total || 0,
    next: result.next || 0,
    written: result.written || 0,
    lines: result.lines || [],
    problem: result.problem || '',
    remaining: result.remaining || [],
    changedCount: result.wantsFollowUp ? (result.changed || []).length : 0
  };
}

/**
 * One person onto their dates, under the workbook lock. Returns
 * { busy } when the lock could not be had, else { line, written }.
 */
function registerOneBulkPerson_(program, picked, person) {
  const name = String(person.name || '').trim();
  const byAppointment = !!(program && program.appointment);
  const appointmentTime = byAppointment ? String(person.appointmentTime || '').trim() : '';
  // An appointment is one chair on one date: never a standing place, never
  // "every date", whatever the row said.
  const recurrence = byAppointment ? 'picked' : person.recurrence;
  const sessions = byAppointment
    ? bulkRegistrantSessionsFor(program, 'picked', person.apptDate ? [person.apptDate] : [])
    : bulkRegistrantSessionsFor(program, recurrence, picked);
  if (!sessions.length) return { line: `⚠️ ${name} — no dates left to put them on, so nothing was written.`, written: 0 };
  if (byAppointment && !appointmentTime) {
    return { line: `⚠️ ${name} — ${program.title} is booked by appointment and no time was chosen, so nothing was written.`, written: 0 };
  }

  // WHICH OF THOSE DATES THE ATTENDED TICK REACHES — today and anything
  // earlier, and nothing else (bulkRegistrantAttendedDateKeys). Resolved HERE,
  // inside the slice that is about to write, rather than carried on the plan:
  // a list reviewed at five o'clock and finished by a trigger after midnight
  // would otherwise mark yesterday's class attended under tomorrow's name.
  const attendedKeys = {};
  if (person.attended) {
    bulkRegistrantAttendedDateKeys(sessions, formatDateKey(new Date()))
      .forEach(k => { attendedKeys[k] = true; });
  }

  const outcome = withScriptLock(DESK_LOCK_WAIT_MS * 5, () => {
    let done = 0;
    let already = 0;
    const notRegistered = {};
    let refused = '';
    // ONE WRITE PER PERSON, not one per date. Each date is still Quick Mark's
    // Register — the same checks, the same row, the same ledger entry — but a
    // new row is HELD until the person's last date and then all of them go on
    // the tab together (withRegistrantAddBatch_, 38), where each used to be a
    // redraw of the whole Registrants tab: twenty people on eight dates was a
    // hundred and sixty of them.
    withRegistrantAddBatch_(() => sessions.forEach(session => {
      const res = applyQuickMarkLocked({
        location: program.location,
        session: session.value,
        name,
        register: true,
        // The desk's own Attended mark, on the dates it may be true of. Never
        // written here: applyQuickMarkLocked sets the column on an existing
        // row and on a row it creates, which is what keeps a bulk-added
        // attendance identical to a ticked one — the same cells, the same
        // Manual_Override stamp, the same ledger entry.
        attended: !!attendedKeys[session.dateKey],
        standing: recurrence === 'club',
        standingLunch: recurrence === 'club' && !!person.lunch,
        signup: !!person.lunch && recurrence !== 'club',
        // The booked slot (start label), which Quick Mark requires on an
        // appointment session and checks against the slots already taken.
        appointmentTime,
        confirmWalkIn: true,
        phone: String(person.phone || ''),
        email: String(person.email || '')
      }) || {};
      // The desk's own "already registered — nothing to add" is a success
      // that wrote nothing; counted apart so the line does not claim a date
      // it did not add (and so a person re-run after a killed slice reads as
      // what happened). The desk says it only when the tick added nothing at
      // all, so a person already on a date who is now being marked attended
      // does not come back that way — their Attended cell moved, which is a
      // write, and is counted as one.
      if (res.ok && res.notRegistered) {
        // Waitlisted / Cancelled row: nothing written, and NOT "already on".
        if (!notRegistered[res.notRegistered]) notRegistered[res.notRegistered] = 0;
        notRegistered[res.notRegistered]++;
      }
      else if (res.ok && /already registered/i.test(String(res.message || ''))) already++;
      else if (res.ok) done++;
      else if (!refused) refused = res.message || '';
    }));
    // Inside the lock, per person: the desk write buffers its ledger entries
    // (99k), and an entry buffered and never flushed is the loss the ledger
    // exists to prevent. One flush per person, not per date.
    flushPersistentRegistries();
    return { done, already, refused, notRegistered };
  }, null);
  if (!outcome) return { busy: true };

  const waitN = outcome.notRegistered.Waitlisted || 0;
  const cancN = outcome.notRegistered.Cancelled || 0;
  const heldBack = (waitN ? ` On the waiting list for ${waitN} date(s) — NOT registered, no seat given.` : '') +
    (cancN ? ` Cancelled on ${cancN} date(s) — NOT registered; use Put them back on.` : '');
  const alreadyNote = (outcome.already ? ` Already on ${outcome.already} date(s), left as they were.` : '') + heldBack;
  // NAMED, NOT COUNTED. "Marked attended" beside a person put on eight dates
  // is the sentence this rule exists to stop anybody reading, so the line says
  // which date(s) it was — and says nothing at all where the tick reached no
  // date, rather than reporting an attendance nobody got.
  const attendedLabels = sessions.filter(s => attendedKeys[s.dateKey]).map(s => s.dateLabel || s.dateKey);
  const attendedNote = attendedLabels.length
    ? ` Marked attended on ${attendedLabels.join(', ')}.`
    : (person.attended ? ' Not marked attended: every date chosen is still to come.' : '');
  let line;
  if (recurrence === 'club') {
    line = outcome.done || outcome.already
      ? `🔁 ${name} — standing place on ${program.title}; every future date will follow.${attendedNote}`
      : `⚠️ ${name} — no standing place was made. ${outcome.refused}`;
  } else if (byAppointment && outcome.done) {
    line = `✅ ${name} — ${sessions[0].dateLabel || sessions[0].dateKey} at ${appointmentTime}.${attendedNote}`;
  } else if (outcome.done) {
    line = `✅ ${name} — ${outcome.done} of ${sessions.length} date(s).${alreadyNote}${attendedNote}` +
      (outcome.refused ? ` Not the rest: ${outcome.refused}` : '');
  } else if ((waitN || cancN) && !outcome.refused) {
    line = `⚠️ ${name} — nothing added.${alreadyNote}${attendedNote}`;
  } else if (outcome.already && !outcome.refused) {
    line = `➖ ${name} — already registered on every date chosen; nothing added.${attendedNote}`;
  } else {
    line = `⚠️ ${name} — nothing written.${alreadyNote} ${outcome.refused}`;
  }
  return { line, written: outcome.done };
}

// ----------------------------------------------------------------------------
// The other five actions: a list applied to bookings that already exist
// ----------------------------------------------------------------------------
//
// EVERY ONE OF THESE GOES THROUGH THE WRITER THAT ALREADY OWNS IT, for the
// reason the Register half goes through Quick Mark's own tick: a status is four
// cells that have to agree (71's banner), and a fourth copy of those four cells
// here would be a fourth place for them to come apart. So:
//
//   cancel      cancelRegistrantRowsLocked (71) — ONE call per person over
//               every chosen date at once, which is what its matcher argument
//               is for and what keeps a person's eight cancelled Tuesdays to
//               one render of the tab rather than eight.
//   waitlist    stampRegistrantRowWaitlisted (71), per row, one render after.
//   reactivate  stampRegistrantRowActive / stampRegistrantRowUncancelled (71,
//               99a) under 99a's own guards — a capacity waitlisting is never
//               jumped and a seat that is not there is never given.
//   contact     applyRegistrantChangeLocked's own `contact` (99a), once, which
//               already spreads a corrected number across every upcoming row.
//
// WHAT IS DELIBERATELY NOT HERE IS `remove`. 99a's banner argues its way to
// deleting a row outright rather than marking it, and the argument turns on
// the press being "nine changes deep behind a name, a date and a confirmation"
// — which is exactly what a list of forty names is not. A pasted column read
// as the wrong thing (the fault the whole mapping step exists for) would here
// be forty deletions nobody can get back. Cancel is the answer this list is
// allowed to give; a mistaken cancellation is a row that says so and a seat
// that can be given back.
//
// AND NOTHING IS WRITTEN FOR SOMEBODY WHO IS NOT THERE. Register's refusals
// are about doing a thing twice; these are about doing it to nobody, and the
// line says which rather than reporting a success over no rows at all.

/**
 * The rows one action is about: this person (and the guests who came with
 * them) on this program, on the chosen dates. Pure, and the one statement of
 * it — matchesCancellationParty (71) answers the same question keyed on an
 * Event_ID, which is the right key at the desk and the wrong one here: a list
 * is reviewed against DATES, and an Event_ID is a hash of calendar, title and
 * date that nothing can be read back out of.
 *
 * A GUEST GOES WITH THE PERSON WHO BROUGHT THEM and never the other way round,
 * the rule 71 states and this borrows whole.
 */
function bulkActionRowMatcher_(program, dateKeys, name) {
  const location = String((program && program.location) || '').trim().toLowerCase();
  const titleKey = String(quickMarkTitleKey((program && program.title) || '') || '').toLowerCase();
  const wanted = {};
  (dateKeys || []).forEach(k => { wanted[String(k)] = true; });
  const nameKey = normalizeNameKey(name);
  return (row, map) => {
    if (!nameKey) return false;
    const date = coerceDate(row[map['Event_Date']]);
    if (!date || !wanted[formatDateKey(date)]) return false;
    if (String(row[map['Location']] || '').trim().toLowerCase() !== location) return false;
    if (String(quickMarkTitleKey(row[map['Event']]) || '').toLowerCase() !== titleKey) return false;
    if (normalizeNameKey(row[map['Name']]) === nameKey) return true;
    return String(row[map['Person_Type']] || '').trim() === 'Guest' &&
      normalizeNameKey(row[map['Primary_Registrant']]) === nameKey;
  };
}

/** The Admin_Notes stamp and the ledger word every action here shares. */
function bulkActionStampOptions_(person) {
  return {
    // Read in Admin_Notes by somebody six weeks later: the office did this,
    // which is what "in the workbook" means in that vocabulary (71).
    source: CANCELLATION_SOURCES.STAFF,
    ledgerSource: LEDGER_SOURCES.BULK_LIST,
    by: getCurrentUserEmail() || '',
    reason: String((person && person.reason) || '')
  };
}

/** Cancel one person across every chosen date, in one call and one render. */
function cancelOneBulkPerson_(program, sessions, person) {
  const name = String(person.name || '').trim();
  const dateKeys = sessions.map(s => s.dateKey);
  const result = cancelRegistrantRowsLocked(
    bulkActionRowMatcher_(program, dateKeys, name),
    Object.assign({ name, emptyMessage: `${name} had no live booking on the date(s) chosen.` },
      bulkActionStampOptions_(person))) || {};
  if (!result.ok || !result.cancelled) {
    return { line: `➖ ${name} — nothing cancelled: ${result.message || 'no live booking on those dates.'}`, written: 0 };
  }
  invalidateQuickMarkIndexCache();
  return {
    line: `✅ ${name} — cancelled on ${result.cancelled} row(s) of ${sessions.length} date(s); ` +
      `those seats and meals have gone back.`,
    written: result.cancelled
  };
}

/**
 * Onto the waiting list, or back off it, across every chosen date. One read,
 * the stampers per row, one render.
 *
 * `reactivate` carries 99a's three refusals rather than a looser version of
 * them: a capacity waitlisting is not promoted out of turn (wasWaitlistedByHand),
 * a seat that is not there is not given (registrantChangeSeatRefusal), and a
 * Superseded row is not a booking. Each is COUNTED and said, because "nothing
 * happened" and "the class is full" need different next steps.
 */
function restatusOneBulkPerson_(program, sessions, person, toWaitlist) {
  const name = String(person.name || '').trim();
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss ? ss.getSheetByName(SHEET_NAMES.REGISTRANT_DASH) : null;
  if (!sheet) return { line: `⚠️ ${name} — there is no registrants tab to change.`, written: 0 };

  const headers = HEADERS.All_Registrants;
  const map = getIndexMap(headers);
  const rows = getSectionedRows(sheet, headers, 'Event_ID');
  const matches = rows.filter(row => bulkActionRowMatcher_(program, sessions.map(s => s.dateKey), name)(row, map));
  if (!matches.length) {
    return { line: `➖ ${name} — no row on the date(s) chosen, so nothing was changed.`, written: 0 };
  }

  const stamp = bulkActionStampOptions_(person);
  let moved = 0;
  let full = 0;
  let inTurn = 0;
  matches.forEach(row => {
    const status = String(row[map['Program_Status']] || '').trim();
    if (status === 'Superseded') return;
    if (toWaitlist) {
      const entry = ledgerEntryForStatusChange_(row, map, LEDGER_KINDS.WAITLISTED, stamp,
        { source: LEDGER_SOURCES.BULK_LIST });
      if (!stampRegistrantRowWaitlisted(row, map, stamp)) return;
      appendLedgerEntry(entry);
      moved++;
      return;
    }
    if (status === 'Active') return;
    if (status === 'Waitlisted' && !wasWaitlistedByHand(row, map)) { inTurn++; return; }
    const eventId = String(row[map['Event_ID']] || '').trim();
    if (registrantChangeSeatRefusal(rows, map, eventId, describeRegistrantRowSession(row, map))) { full++; return; }
    const entry = ledgerEntryForStatusChange_(row, map, LEDGER_KINDS.REACTIVATED, stamp,
      { source: LEDGER_SOURCES.BULK_LIST, note: status === 'Waitlisted'
        ? 'Taken off the waiting list from a list the office applied in bulk.'
        : 'Put back on the list from a list the office applied in bulk.' });
    if (status === 'Waitlisted') {
      if (!stampRegistrantRowActive(row, map, stamp)) return;
      // The leader's own tick left standing would re-waitlist them on the next
      // sync (applyLeaderWaitlistTicks, 71) — 99a's reasoning, unchanged.
      if (map['Waitlisted'] !== undefined) row[map['Waitlisted']] = false;
    } else if (!stampRegistrantRowUncancelled(row, map, stamp)) {
      return;
    }
    appendLedgerEntry(entry);
    moved++;
  });

  const notes = [];
  if (inTurn) notes.push(`${inTurn} waitlisted at capacity, not by hand — left in the queue`);
  if (full) notes.push(`${full} with no free seat`);
  if (!moved) {
    return { line: `➖ ${name} — nothing to ${toWaitlist ? 'waitlist' : 'put back on'}` +
      (notes.length ? ` (${notes.join('; ')})` : ' on the date(s) chosen') + '.', written: 0 };
  }
  finishRegistrantChange(ss, sheet, rows, toWaitlist
    ? `✅ ${name} moved onto the waiting list for ${moved} row(s).`
    : `✅ ${name} put back on the list for ${moved} row(s).`);
  return {
    line: `✅ ${name} — ${toWaitlist ? 'onto the waiting list' : 'back on the list'} ` +
      `on ${moved} row(s)` + (notes.length ? `; ${notes.join('; ')}` : '') + '.',
    written: moved
  };
}

/**
 * A corrected phone or email. 99a's own writer, once — it spreads across every
 * upcoming row this person has and appends one ledger entry per row, which is
 * what makes it a correction about a PERSON rather than about one booking. The
 * date scope therefore does not narrow it, and the line says so rather than
 * implying the chosen dates were all it touched.
 */
function contactOneBulkPerson_(program, sessions, person) {
  const name = String(person.name || '').trim();
  const phone = String(person.phone || '').trim();
  const email = String(person.email || '').trim();
  if (!phone && !email) {
    return { line: `➖ ${name} — the list has no phone or email for them, so nothing was changed.`, written: 0 };
  }
  const res = applyRegistrantChangeLocked({
    change: REGISTRANT_CHANGE_ACTIONS.CONTACT,
    name,
    location: program.location,
    session: sessions[0].value,
    phone, email,
    reason: String(person.reason || '')
  }) || {};
  return res.ok
    ? { line: `✅ ${name} — ${res.message}`, written: 1 }
    : { line: `⚠️ ${name} — ${res.message || 'the contact details could not be updated.'}`, written: 0 };
}

/**
 * ONE PERSON, ONE ACTION, under the workbook lock — the dispatcher the slice
 * calls. Register and Attended are the same path they always were
 * (registerOneBulkPerson_, which takes its own lock per person); the other
 * four take one lock around the one writer each needs.
 *
 * Returns { busy } when the lock could not be had, exactly as the Register
 * path does, so the slice's hand-off reads one answer for every action.
 */
function applyOneBulkPersonAction_(program, picked, person) {
  const action = BULK_REGISTRANT_ACTIONS.indexOf(String(person && person.action)) !== -1
    ? String(person.action) : 'register';
  if (action === 'register') return registerOneBulkPerson_(program, picked, person);
  // ATTENDED IS REGISTER WITH THE TICK FORCED, and deliberately not a writer of
  // its own: a sign-in sheet typed up at four o'clock names the people who were
  // in the room, some of whom never registered, and the desk's own answer to
  // that is a walk-in row marked attended. Which DATES the tick reaches is
  // still today-or-earlier, decided inside the slice (see the banner).
  if (action === 'attended') {
    return registerOneBulkPerson_(program, picked, Object.assign({}, person, { attended: true }));
  }

  const name = String((person && person.name) || '').trim();
  const sessions = bulkRegistrantSessionsFor(program, person.recurrence, picked);
  if (!sessions.length) {
    return { line: `⚠️ ${name} — no dates left to change, so nothing was written.`, written: 0 };
  }
  const outcome = withScriptLock(DESK_LOCK_WAIT_MS * 5, () => {
    let res;
    if (action === 'cancel') res = cancelOneBulkPerson_(program, sessions, person);
    else if (action === 'waitlist') res = restatusOneBulkPerson_(program, sessions, person, true);
    else if (action === 'reactivate') res = restatusOneBulkPerson_(program, sessions, person, false);
    else res = contactOneBulkPerson_(program, sessions, person);
    // Inside the lock, per person, for the reason the Register path flushes
    // here: an entry buffered and never flushed is the loss the ledger exists
    // to prevent (99k).
    flushPersistentRegistries();
    return res;
  }, null);
  return outcome || { busy: true };
}

// ----------------------------------------------------------------------------
// LUNCH SERVED: a list of people who ate, for dates that have already happened
// ----------------------------------------------------------------------------
//
// A third thing a list can say, and the one nothing else here could: "these
// are the people who actually ate on the 6th". Caroline's September and
// October lunches for Narberth were eaten and never recorded, and the number
// the centre is judged on is `Lunch_Served` — which the dialog's "with lunch"
// box deliberately does not set (it is a SIGN-UP: ordered, not served), and
// which All_Lunch_Registrants cannot be asked to hold, being wholly derived
// from the Registrants tab. So this is a mode of its own, beside the program
// list rather than inside it: no program is picked (lunch is a building and a
// day, the lunch-only session Quick Mark already has), and the dates may be
// PAST — which is the whole point, and the one thing the program list cannot
// be asked for.
//
// EVERY WRITE IS QUICK MARK'S LUNCH TICK (applyQuickMarkLocked, 38), the same
// reason the Register half goes through it: duplicates, the walk-in row for
// somebody the workbook has never heard of, the ledger entry and the wording
// are the desk's own, and a second writer of those cells is a second place for
// them to come apart. `ledgerSource` is LEDGER_SOURCES.BULK_LIST, so "forty
// lunches typed in on a Friday" is a different question from a mark made in
// front of the person it was about.
//
// SEMANTICS ARE THE DESK'S: Lunch_Served ticked; Attended set when they ate
// here and left clear when it was all taken home (the take-out case, which is
// what Quick Mark's Lunch-without-Attended means); the two counts land in
// Day1_Dined_In / Day1_Taken_Out. A person with no row on that day's lunch is
// added as a walk-in ("Manually Added"), and the review SAYS so beside every
// such name — nothing is created that the screen did not name first.
//
// IDEMPOTENT: a person already marked served on a date is skipped for THAT
// date and reported, never counted twice. The check is made inside the write,
// under the lock and against a fresh read, because the slice that wrote half a
// person's dates may have been killed and this is the one that carries on.
// "Served" is read off any live row at that building on that day, not only the
// lunch-only one: a meal handed over against a program's own registration is
// still a meal handed over.
//
// WHAT IT DELIBERATELY DOES NOT DO: settle a lunch ORDER a person made through
// a program's form that day. The served meal is a lunch-only row (Quick Mark's
// own shape), and marking the program row instead would, through the desk's
// Lunch tick, clear that person's attendance at the program. The review names
// anybody who has such an order open, so it can be settled by hand.

/** How far back the date list reaches. Generous: a term, not a year. */
const BULK_LUNCH_LOOKBACK_DAYS = 150;
/** More dates than this in one list is a different job. */
const BULK_LUNCH_MAX_DATES = 40;
const BULK_LUNCH_DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The lunch dates the dialog offers, per building. Pure: `rows` are
 * Lunch_Schedule rows, `isOffered(dateKey, location)` the catering policy.
 * Only dates up to and including today, newest first, and only a catered type
 * — a row that says "Not Serving" is not a lunch anybody could have eaten.
 */
function bulkLunchDatesFrom_(rows, map, todayKey, sinceKey, isOffered) {
  const byBuilding = {};
  (rows || []).forEach(row => {
    const type = String(row[map['Type']] || '').trim();
    if (CATERED_LUNCH_TYPES.indexOf(type) === -1) return;
    const date = coerceDate(row[map['Event_Date']]);
    const location = String(row[map['Location']] || '').trim();
    if (!date || !location) return;
    const dateKey = formatDateKey(date);
    if (dateKey > todayKey || dateKey < sinceKey) return;
    if (isOffered && !isOffered(dateKey, location)) return;
    const list = (byBuilding[location] = byBuilding[location] || []);
    if (list.some(d => d.dateKey === dateKey)) return;
    const dish = map['Meal_Shorthand'] !== undefined ? String(row[map['Meal_Shorthand']] || row[map['Meal_Description']] || '').trim() : '';
    list.push({ dateKey, dateLabel: formatDateLabel(date), dish });
  });
  return Object.keys(byBuilding).sort().map(location => ({
    location,
    dates: byBuilding[location].sort((a, b) => b.dateKey.localeCompare(a.dateKey))
  }));
}

/** The dialog's two pick-lists: { todayKey, buildings: [{ location, dates }] }. */
function listBulkLunchChoices() {
  const todayKey = formatDateKey(new Date());
  const since = new Date(); since.setDate(since.getDate() - BULK_LUNCH_LOOKBACK_DAYS);
  let buildings = [];
  try {
    const menu = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_NAMES.LUNCH_SCHEDULE);
    if (menu) {
      buildings = bulkLunchDatesFrom_(readLunchScheduleRows(menu), getIndexMap(HEADERS.Lunch_Schedule),
        todayKey, formatDateKey(since),
        (dateKey, location) => isLunchOfferedOn(parseDateKey(dateKey), location));
    }
  } catch (err) {
    log(`ℹ️ Bulk lunches could not read ${SHEET_NAMES.LUNCH_SCHEDULE} (${err}).`);
  }
  return { todayKey, buildings };
}

/** The Quick Mark session value for one building's lunch on one date. Pure given the menu. */
function bulkLunchSessionValue_(location, dateKey) {
  return `${lunchOnlyRowTitle(location, dateKey)}${LOCATION_LABEL_SEPARATOR}` +
    `${formatDateLabel(parseDateKey(dateKey))}`;
}

/**
 * Checks a building and a set of dates the way the write will, so the review
 * and the start refuse the same things. Returns { ok, location, dateKeys } or
 * { ok: false, message }. A future date is refused (nothing has been eaten),
 * and so is one with no lunch scheduled — a walk-in written there would carry
 * `No Lunch` and the person would look served and count nowhere.
 */
function validateBulkLunchChoice_(location, dateKeys, todayKey, isOffered) {
  const loc = String(location || '').trim();
  if (!loc) return { ok: false, message: '⚠️ Choose the building first.' };
  const keys = [];
  (dateKeys || []).forEach(k => {
    const key = String(k || '').trim();
    if (BULK_LUNCH_DATE_KEY_RE.test(key) && keys.indexOf(key) === -1) keys.push(key);
  });
  if (!keys.length) return { ok: false, message: '⚠️ Tick at least one lunch date.' };
  if (keys.length > BULK_LUNCH_MAX_DATES) {
    return { ok: false, message: `⚠️ ${keys.length} dates at once — more than ${BULK_LUNCH_MAX_DATES} is a different job. Split it.` };
  }
  const future = keys.filter(k => k > todayKey);
  if (future.length) {
    return { ok: false, message: `⚠️ ${future.join(', ')} ${future.length > 1 ? 'are' : 'is'} still to come — ` +
      'lunch served can only be recorded for today or earlier.' };
  }
  const closed = keys.filter(k => isOffered && !isOffered(k, loc));
  if (closed.length) {
    return { ok: false, message: `⚠️ No lunch is scheduled at ${loc} on ${closed.join(', ')}. Add a Hot or Cold row ` +
      `for ${closed.length > 1 ? 'those dates' : 'that date'} on ${SHEET_NAMES.LUNCH_SCHEDULE} first, or the ` +
      'meal would be recorded as no lunch.' };
  }
  return { ok: true, location: loc, dateKeys: keys.sort() };
}

function bulkLunchChoiceCheck_(location, dateKeys) {
  return validateBulkLunchChoice_(location, dateKeys, formatDateKey(new Date()),
    (dateKey, loc) => isLunchOfferedOn(parseDateKey(dateKey), loc));
}

/**
 * WHO ALREADY HAS A LUNCH ON THESE DATES, as a lookup by name. Pure.
 *   servedOn   { dateKey: true }   a live row at this building that day has
 *                                  Lunch_Served ticked — any program, any row
 *   lunchRowOn { dateKey: true }   they already have a lunch-only row that day
 *                                  (so the write marks it rather than adding one)
 *   orderedOn  { dateKey: 'Title' } a program row with a lunch ordered and not
 *                                  served — left open, and named in the review
 * Cancelled and Superseded rows are not a registration and never count.
 */
function buildBulkLunchServedIndex_(location, dateKeys, registrantRows, regMap) {
  const loc = String(location || '').trim().toLowerCase();
  const wanted = {};
  (dateKeys || []).forEach(k => { wanted[k] = true; });
  const byName = {};
  (registrantRows || []).forEach(row => {
    if (String(row[regMap['Location']] || '').trim().toLowerCase() !== loc) return;
    const date = coerceDate(row[regMap['Event_Date']]);
    const dateKey = date ? formatDateKey(date) : '';
    if (!wanted[dateKey]) return;
    const status = String(row[regMap['Program_Status']] || '').trim();
    if (status === 'Cancelled' || status === 'Superseded') return;
    const key = duplicateRegistrationNameKey(row[regMap['Name']]);
    if (!key) return;
    const entry = (byName[key] = byName[key] || { servedOn: {}, lunchRowOn: {}, orderedOn: {} });
    const lunchOnly = isLunchOnlyEventId(row[regMap['Event_ID']]);
    if (lunchOnly) entry.lunchRowOn[dateKey] = true;
    if (isTruthyCheckbox(row[regMap['Lunch_Served']])) entry.servedOn[dateKey] = true;
    else if (!lunchOnly && String(row[regMap['Lunch_Status']] || '').trim() === 'Needed') {
      entry.orderedOn[dateKey] = String(row[regMap['Event']] || '').trim();
    }
  });
  return name => {
    const key = duplicateRegistrationNameKey(name);
    const entry = (key && byName[key]) || { servedOn: {}, lunchRowOn: {}, orderedOn: {} };
    return { nameKey: key, servedOn: entry.servedOn, lunchRowOn: entry.lunchRowOn, orderedOn: entry.orderedOn };
  };
}

function readBulkLunchRegistrantRows_() {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_NAMES.REGISTRANT_DASH);
  return sheet ? getSectionedRowValues(sheet, HEADERS.All_Registrants, 'Event_ID') : [];
}

/**
 * The review for a pasted list of people who ate: matched against the roll and
 * checked against who is already down as served on the chosen dates. Writes
 * nothing. Each option carries servedOn / lunchRowOn / orderedOn (see
 * buildBulkLunchServedIndex_) so the dialog can say, per name and per date,
 * whether the write will mark an existing lunch, add a walk-in, or skip.
 */
function previewBulkLunchServed(args) {
  args = args || {};
  const fields = args.fields || [];
  if (!fields.some(f => f === 'name' || f === 'first' || f === 'last')) {
    return { ok: false, message: '⚠️ No column is set to a name. Set at least one column to Name, First name or Last name.' };
  }
  const choice = bulkLunchChoiceCheck_(args.location, args.dateKeys);
  if (!choice.ok) return choice;
  const people = peopleFromBulkRecords(args.records || [], fields, !!args.hasHeader);
  if (!people.length) return { ok: false, message: '⚠️ No names found — every row\'s name columns are empty.' };
  if (people.length > BULK_REGISTRANTS_MAX_PEOPLE) {
    return { ok: false, message: `⚠️ That is ${people.length} people — more than ${BULK_REGISTRANTS_MAX_PEOPLE} ` +
      'at once. Split it into two lists.' };
  }
  const matched = matchBulkPeopleToRoll_(people);
  let lookup = name => ({ nameKey: duplicateRegistrationNameKey(name), servedOn: {}, lunchRowOn: {}, orderedOn: {} });
  let checked = false;
  try {
    lookup = buildBulkLunchServedIndex_(choice.location, choice.dateKeys, readBulkLunchRegistrantRows_(),
      getIndexMap(HEADERS.All_Registrants));
    checked = true;
  } catch (err) {
    log(`ℹ️ Bulk lunches could not check who is already marked served (${err}).`);
  }
  matched.forEach(p => {
    const names = [];
    (p.candidates || []).forEach(n => { if (names.indexOf(n) === -1) names.push(n); });
    if (p.match !== 'exact' && names.indexOf(p.name) === -1) names.push(p.name);
    p.options = names.map(n => Object.assign({
      name: n, label: n === p.name && p.match !== 'exact' ? `${n} (as typed — new)` : n
    }, lookup(n)));
  });
  return {
    ok: true,
    people: matched,
    location: choice.location,
    dateKeys: choice.dateKeys,
    dateLabels: choice.dateKeys.map(k => formatDateLabel(parseDateKey(k))),
    duplicatesChecked: checked,
    counts: ['exact', 'contact', 'similar', 'new'].reduce((acc, k) => {
      acc[k] = matched.filter(p => p.match === k).length;
      return acc;
    }, {})
  };
}

/**
 * Called from the dialog: saves the reviewed list and starts working through
 * it. `args` is { location, dateKeys, people: [{ name, phone, email, ateHere,
 * tookHome }] }. The same job, plan and result the program lists use — a
 * plan with `mode: 'lunch'`, which is additive, so BULK_REGISTRANTS_PLAN_V1
 * keeps its key and a plan without it still reads as a program list.
 */
function startBulkLunchServed(args) {
  args = args || {};
  if (isBulkRegistrantsJobActive()) {
    return Object.assign(bulkRegistrantsStatus(), { ok: false,
      message: '⏳ A list is already being worked through — its progress is shown here. ' +
        'Let it finish (or stop it) before starting another.' });
  }
  const choice = bulkLunchChoiceCheck_(args.location, args.dateKeys);
  if (!choice.ok) return choice;
  const seen = {};
  const people = [];
  const noMeal = [];
  (args.people || []).forEach(p => {
    const name = String((p && p.name) || '').trim();
    if (!name) return;
    const key = duplicateRegistrationNameKey(name) || name.toLowerCase();
    if (seen[key]) return; // listed twice: the second is the same lunch
    seen[key] = true;
    const ateHere = quickMarkCount(p.ateHere);
    const tookHome = quickMarkCount(p.tookHome);
    if (ateHere + tookHome < 1) { noMeal.push(name); return; }
    people.push({ name, phone: String(p.phone || ''), email: String(p.email || ''), ateHere, tookHome });
  });
  if (noMeal.length) {
    return { ok: false, message: `⚠️ ${noMeal.join(', ')} ${noMeal.length > 1 ? 'have' : 'has'} no meal counted — ` +
      'give each at least one eaten here or taken home, or untick them. Nothing was written.' };
  }
  if (!people.length) return { ok: false, message: '⚠️ Nobody is ticked — nothing to do.' };
  if (people.length > BULK_REGISTRANTS_MAX_PEOPLE) {
    return { ok: false, message: `⚠️ More than ${BULK_REGISTRANTS_MAX_PEOPLE} people at once — split the list.` };
  }
  const dates = choice.dateKeys.map(k => formatDateLabel(parseDateKey(k))).join(', ');
  const label = `Lunch served — ${choice.location} (${dates})`;
  const plan = {
    jobId: Utilities.getUuid(),
    mode: 'lunch',
    // The slice reads plan.program for the other mode only; carried so nothing
    // that inspects a plan finds it missing.
    program: { title: 'Lunch served', location: choice.location, label, sessions: [] },
    picked: choice.dateKeys,
    lunch: { location: choice.location, dateKeys: choice.dateKeys },
    people,
    triageKey: ''
  };
  return beginBulkJob_(plan, label, `${people.length} lunch(es) served on ${choice.dateKeys.length} date(s)`);
}

/**
 * One person's lunches, under the workbook lock. Returns { busy } when the
 * lock could not be had, else { line, written } — `written` the dates marked.
 */
function serveOneBulkLunchPerson_(lunch, person) {
  const name = String(person.name || '').trim();
  const todayKey = formatDateKey(new Date());
  // Re-checked HERE, not trusted from the plan: a list reviewed at five and
  // finished after midnight must not mark tomorrow's lunch served.
  const dateKeys = ((lunch && lunch.dateKeys) || []).filter(k => k <= todayKey);
  if (!dateKeys.length) return { line: `⚠️ ${name} — no date left that can be marked, so nothing was written.`, written: 0 };
  const ateHere = quickMarkCount(person.ateHere);
  const tookHome = quickMarkCount(person.tookHome);

  const outcome = withScriptLock(DESK_LOCK_WAIT_MS * 5, () => {
    // A FRESH READ, under the lock: what makes a carried-on slice skip the
    // dates the killed one had already finished.
    let info = { servedOn: {}, lunchRowOn: {} };
    try {
      info = buildBulkLunchServedIndex_(lunch.location, dateKeys, readBulkLunchRegistrantRows_(),
        getIndexMap(HEADERS.All_Registrants))(name);
    } catch (err) {
      log(`ℹ️ Bulk lunches could not re-check ${name} (${err}) — the desk's own write still refuses a duplicate.`);
    }
    const marked = [];
    const already = [];
    const walkIns = [];
    let refused = '';
    withRegistrantAddBatch_(() => dateKeys.forEach(dateKey => {
      if (info.servedOn[dateKey]) { already.push(dateKey); return; }
      const res = applyQuickMarkLocked({
        location: lunch.location,
        session: bulkLunchSessionValue_(lunch.location, dateKey),
        name,
        // The desk's Lunch tick. Attended only when they ate here: a meal
        // carried out is the take-out case, and Quick Mark's Lunch-without-
        // Attended is exactly that.
        lunch: true,
        attended: ateHere > 0,
        ateHere,
        tookHome,
        // Used only on a NEW row (a walk-in), where it is what was cooked for
        // them; an existing row's order is left as it was.
        mealsOrdered: ateHere + tookHome,
        confirmWalkIn: true,
        phone: String(person.phone || ''),
        email: String(person.email || ''),
        ledgerSource: LEDGER_SOURCES.BULK_LIST
      }) || {};
      if (res.ok) {
        marked.push(dateKey);
        if (!info.lunchRowOn[dateKey]) walkIns.push(dateKey);
      } else if (!refused) refused = res.message || '';
    }));
    // Inside the lock, per person, for the reason every other path here does:
    // an entry buffered and never flushed is the loss the ledger exists to prevent.
    flushPersistentRegistries();
    return { marked, already, walkIns, refused };
  }, null);
  if (!outcome) return { busy: true };

  const label = keys => keys.map(k => formatDateLabel(parseDateKey(k))).join(', ');
  const meals = `${ateHere} here${tookHome ? `, ${tookHome} taken home` : ''}`;
  const alreadyNote = outcome.already.length
    ? ` Already marked served on ${label(outcome.already)} — left as it was.` : '';
  const walkInNote = outcome.walkIns.length
    ? ` No lunch row on ${label(outcome.walkIns)} — added as a walk-in.` : '';
  let line;
  if (outcome.marked.length) {
    line = `🍽️ ${name} — lunch served on ${label(outcome.marked)} (${meals}).${walkInNote}${alreadyNote}` +
      (outcome.refused ? ` Not the rest: ${outcome.refused}` : '');
  } else if (outcome.already.length && !outcome.refused) {
    line = `➖ ${name} — already marked served on every date chosen; nothing added.`;
  } else {
    line = `⚠️ ${name} — nothing written.${alreadyNote} ${outcome.refused}`.trim();
  }
  return { line, written: outcome.marked.length };
}

/** ONE SLICE: work down the list until the budget runs out, then hand on. */
function runBulkRegistrantsSlice() {
  return runSlicedJob({
    label: 'Update registrations in bulk',
    propKey: BULK_REGISTRANTS_JOB_PROP_KEY,
    resumeHandler: BULK_REGISTRANTS_RESUME_HANDLER,
    budgetMs: BULK_REGISTRANTS_BUDGET_MS,
    resumeDelayMs: BULK_REGISTRANTS_RESUME_DELAY_MS,
    watchdogDelayMs: BULK_REGISTRANTS_WATCHDOG_DELAY_MS,
    maxSlices: BULK_REGISTRANTS_MAX_SLICES,
    maxStalledSlices: BULK_REGISTRANTS_MAX_STALLED_SLICES,
    // A failure is usually Apps Script's own and gone by the next run; every
    // person already done stays done, so ending on the first would be a list
    // somebody has to notice and carry on by hand.
    maxErrorSlices: BULK_REGISTRANTS_MAX_ERROR_SLICES,

    work: ctx => {
      const state = ctx.state;
      const plan = readBulkRegistrantsPlan_();
      if (!plan || plan.jobId !== state.jobId) {
        return { stop: 'lost its saved list (the stored copy could not be read)' };
      }
      const result = readBulkRegistrantsResult_() || {};
      if (result.jobId !== state.jobId) {
        return { stop: 'lost its progress record' };
      }
      const people = plan.people || [];
      if (state.next >= people.length) return { finished: true };

      // LUNCH SERVED is its own kind of list (see its section): no program,
      // dates that are past, and nobody to email afterwards.
      const lunchMode = plan.mode === 'lunch';
      // A slice resumed tomorrow must not register anybody onto yesterday.
      const todayKey = formatDateKey(new Date());
      // Past dates inside the lookback stay: they are flagged `past` and are
      // only reached by being named (bulkRegistrantSessionsFor). An upcoming
      // date that has since gone past is flagged now, so "every date" does not
      // reach it either.
      const sinceKey = formatDateKey(new Date(Date.now() - BULK_REGISTRANT_LOOKBACK_DAYS * 86400000));
      const program = Object.assign({}, plan.program, {
        sessions: (plan.program.sessions || []).filter(s => s.dateKey >= sinceKey)
          .map(s => (s.dateKey < todayKey ? Object.assign({}, s, { past: true }) : s))
      });

      let processed = 0;
      let busy = false;
      let stopped = false;
      // GROUPED, for speed: up to BULK_REGISTRANTS_GROUP_SIZE people under ONE
      // hold of the workbook lock and ONE add batch (38), so their new rows go
      // on the Registrants tab in one write and progress is saved once per
      // group rather than per person. The lock is reentrant (99w), so each
      // person's own withScriptLock nests inside it. A slice killed mid-group
      // redoes at most that group, and every action here is safe to redo
      // ("already registered", "no live booking").
      const one = () => {
        const person = people[state.next];
        const outcome = lunchMode
          ? serveOneBulkLunchPerson_(plan.lunch, person)
          : applyOneBulkPersonAction_(program, bulkPickedFor_(plan, person), person);
        if (outcome.busy) return false;
        result.lines = (result.lines || []).concat([outcome.line]);
        // WHO WAS ACTUALLY CHANGED, for the follow-up email: a person whose
        // outcome wrote nothing has nothing to be told.
        if (outcome.written > 0 && !lunchMode) {
          result.changed = (result.changed || []).concat([
            bulkFollowUpEntryFor_(program, bulkPickedFor_(plan, person), person)]);
        }
        state.written = (state.written || 0) + outcome.written;
        state.next++;
        result.next = state.next;
        result.written = state.written;
        processed++;
        return true;
      };
      while (state.next < people.length) {
        if (Date.now() >= ctx.deadline) break;
        // Stopped from the dialog while this slice was mid-list: the state is
        // gone, and saving it again below would bring the job back to life.
        const live = getSlicedJobState(BULK_REGISTRANTS_JOB_PROP_KEY);
        if (!live || live.jobId !== state.jobId) { stopped = true; break; }
        // A sync holds the workbook for up to its whole budget; waiting on the
        // lock person by person would spend this slice doing nothing.
        if (workbookHeldElsewhere()) { busy = true; break; }
        const before = processed;
        const ok = withScriptLock(DESK_LOCK_WAIT_MS * 5, () => withRegistrantAddBatch_(() => {
          let n = 0;
          while (n < BULK_REGISTRANTS_GROUP_SIZE && state.next < people.length &&
                 Date.now() < ctx.deadline) {
            if (!one()) return false;
            n++;
          }
          return true;
        }), null);
        // Recorded per group, not at the end of the slice: a slice killed
        // outright must not make its successor redo the list.
        if (processed > before) { writeBulkRegistrantsResult_(result); ctx.save(); }
        if (!ok) { busy = true; break; }
      }
      if (stopped) return { stop: 'was stopped' };

      if (state.next >= people.length) return { finished: true };
      state.errorSlices = 0;
      if (busy && processed === 0) return { handOff: true };
      return { processed, remaining: people.length - state.next };
    },

    onHandOff: (state, result) => {
      log(`Bulk registrants: ${state.next} done, ${result.remaining} to go — carrying on by itself.`);
    },
    overrunProblem: () => `stopped after ${BULK_REGISTRANTS_MAX_SLICES} runs without finishing`,
    stalledProblem: result => `stopped — ${result.remaining} people could not be reached at all`,
    onError: (err, n) => {
      log(`⚠️ A bulk registration run failed (${err}) — failure ${n} of ${BULK_REGISTRANTS_MAX_ERROR_SLICES} in a row.`);
    },
    errorProblem: (err, n) => `stopped after ${n} run(s) in a row ended in an error, the last of them: ${err}`,
    saveErrorProblem: err => `stopped after an error it could not record: ${err}`,

    onDone: (state, problem) => finishBulkRegistrants_(state, problem)
  });
}

/** Ends the job: clear the plan and the state, drop the hand-off, keep what happened for the dialog. */
function finishBulkRegistrants_(state, problem) {
  const plan = readBulkRegistrantsPlan_();
  const result = readBulkRegistrantsResult_() || { jobId: state.jobId, lines: [] };
  clearSlicedJobState(BULK_REGISTRANTS_JOB_PROP_KEY);
  deleteSlicedJobResumeTriggers(BULK_REGISTRANTS_RESUME_HANDLER);
  // Already ended (stopped from the dialog while a slice was running): the
  // record written then is the right one, and its plan is already gone.
  if (result.done) return result;

  const next = Math.max(state.next || 0, result.next || 0);
  const remaining = plan && plan.jobId === result.jobId
    ? (plan.people || []).slice(next).map(p => p.name)
    : [];
  result.done = true;
  result.next = next;
  result.problem = problem || '';
  result.remaining = remaining;
  result.finishedAt = Date.now();
  writeBulkRegistrantsResult_(result);
  const triageKey = plan && plan.jobId === result.jobId ? plan.triageKey : '';
  if (triageKey) {
    removeBulkTriagedPeople_(triageKey, (result.changed || []).map(c => c.name));
  }
  clearChunkedScriptProperty(BULK_REGISTRANTS_PLAN_PROP_KEY);

  const headline = problem
    ? `⚠️ A bulk update of ${result.label || 'a program'} ${problem} — ` +
      `${next} of ${result.total || next} people done, ${remaining.length} not reached.`
    : `✅ Applied a bulk update to ${result.total || next} people on ${result.label || 'a program'} ` +
      `(${result.written || 0} row(s) written).`;
  log(`bulkRegistrants: ${headline}`);
  if (problem && problem !== 'was stopped') {
    spoolOfficeNote('Update Registrations in Bulk', `${headline} Not reached: ${remaining.join(', ')}.`);
  }
  toastIfPossible(headline);
  return result;
}

// ----------------------------------------------------------------------------
// THE FOLLOW-UP EMAIL: telling the people whose registration just changed
// ----------------------------------------------------------------------------
//
// A list that cancels twenty people at four o'clock is, in the office's hands,
// twenty phone calls or one email. This is the email: after the job finishes,
// the dialog offers one message, written once, sent to each person the job
// ACTUALLY changed (result.changed, recorded as each person finishes — somebody
// "already registered" or with "no live booking" wrote nothing and is not told
// anything).
//
// IT IS THE ORDINARY MAILER, so every house rule holds without being restated
// here: the quota floor, quiet hours (5pm–8am: held, not dropped — the list
// below is KEPT, so pressing Send again after eight carries on), the Config
// pause, and notification test mode all live in sendRationedEmail (76). A hold
// stops the whole send, because every later message would be held for the same
// reason and a loop of identical refusals is what `retry` exists to prevent.
//
// NOBODY IS WRITTEN TO TWICE. Each recipient's status is saved as the send
// goes (BULK_FOLLOWUP_PROP_KEY) and `alreadySent` reads it, so a second press,
// a reopened window or a call that overlapped the first re-sends no one.
//
// THE ADDRESS comes off the list the person was entered on, then Member_Roll
// by name. A person with neither is shown as "no email" and left out — nothing
// guesses an address, and nothing else is done about it.
//
// Client-driven in chunks (BULK_FOLLOWUP_BUDGET_MS) rather than a sliced job,
// on 99s's precedent: somebody is watching, and the daily quota bounds the list.

/** The follow-up record for one person the job changed. Pure. */
/** The dates one person is 'picked' on: their own Dates cell, else the list's ticks. */
function bulkPickedFor_(plan, person) {
  return person && person.dateKeys && person.dateKeys.length ? person.dateKeys : ((plan && plan.picked) || []);
}

function bulkFollowUpEntryFor_(program, picked, person) {
  const action = BULK_FOLLOWUP_CHANGE_PHRASES[person.action] ? person.action : 'register';
  let dates = '';
  if (action === 'contact') dates = '';
  else if (program && program.appointment && (action === 'register' || action === 'attended') && person.apptDate) {
    // The date AND the time: an appointment email that names only the day
    // leaves the one fact the person needs out.
    dates = bulkRegistrantSessionsFor(program, 'picked', [person.apptDate])
      .map(s => `${s.dateLabel || s.dateKey}${person.appointmentTime ? ' at ' + person.appointmentTime : ''}`).join(', ');
  }
  else if (person.recurrence === 'club') dates = 'every upcoming date';
  else dates = bulkRegistrantSessionsFor(program, person.recurrence, picked)
    .map(s => s.dateLabel || s.dateKey).join(', ');
  return { name: String(person.name || '').trim(), email: String(person.email || '').trim(), action, dates };
}

/**
 * Fills {Name} {Program} {Dates} {Change} in `template`. Pure, single pass (a
 * value containing "{Name}" is not expanded again), case-insensitive, and any
 * other brace text is left exactly as typed.
 */
function renderBulkFollowUpText_(template, vars) {
  return String(template || '').replace(/\{(name|program|dates|change)\}/gi,
    (m, key) => String(vars[key.toLowerCase()] || ''));
}

function bulkFollowUpVars_(state, r) {
  return {
    name: r.name,
    program: state.label || '',
    dates: r.dates || 'the dates on your registration',
    change: BULK_FOLLOWUP_CHANGE_PHRASES[r.action] || ''
  };
}

function defaultBulkFollowUpMessage_() {
  return {
    subject: 'Your registration for {Program} has been updated',
    body: 'Hello {Name},\n\nWe are writing to let you know that {Change}: {Program}, {Dates}.\n\n' +
      'If this does not look right, please reply to this email or give us a call.\n\n' +
      (typeof CENTER_NAME === 'string' ? CENTER_NAME : '')
  };
}

function readBulkFollowUp_() {
  const text = readChunkedScriptProperty(BULK_FOLLOWUP_PROP_KEY);
  if (!text) return null;
  try { return JSON.parse(text); } catch (err) { return null; }
}

function writeBulkFollowUp_(state) {
  return writeChunkedScriptProperty(BULK_FOLLOWUP_PROP_KEY, JSON.stringify(state),
    BULK_REGISTRANTS_CHUNK_CHARS, BULK_REGISTRANTS_MAX_CHUNKS);
}

/** The address for each name the roll holds, keyed by normalizeNameKey. */
function bulkFollowUpRollEmails_() {
  const byName = {};
  try {
    readMemberRollRows().rows.forEach(row => {
      const email = String(row.Email || '').trim();
      if (!BULK_REGISTRANT_EMAIL_RE.test(email)) return;
      [row.Name, row.Display_Name].forEach(n => {
        const key = normalizeNameKey(n);
        if (key && !byName[key]) byName[key] = email;
      });
    });
  } catch (err) {
    log(`ℹ️ Bulk follow-up could not read the member roll for addresses (${err}).`);
  }
  return byName;
}

/**
 * Called by the dialog once a list has finished: who can be written to, who
 * cannot, and the starting wording. Idempotent — a follow-up already prepared
 * for this job is returned with its sent marks, never rebuilt, which is what
 * keeps a reopened window from forgetting who has been told.
 */
function prepareBulkFollowUp() {
  const result = readBulkRegistrantsResult_();
  if (!result || !result.done) return { ok: false, message: 'The list has not finished yet.' };
  let state = readBulkFollowUp_();
  if (!state || state.jobId !== result.jobId) {
    const roll = (result.changed || []).some(c => !BULK_REGISTRANT_EMAIL_RE.test(c.email))
      ? bulkFollowUpRollEmails_() : {};
    const seen = {};
    const recipients = [];
    (result.changed || []).forEach(c => {
      const email = BULK_REGISTRANT_EMAIL_RE.test(c.email) ? c.email : (roll[normalizeNameKey(c.name)] || '');
      // One message per ADDRESS: a household entered twice on one email is one
      // person to write to, and the second copy is the duplicate this avoids.
      const key = email.toLowerCase() + '|' + c.action;
      if (email && seen[key]) return;
      if (email) seen[key] = true;
      recipients.push({ name: c.name, email, action: c.action, dates: c.dates, status: '', error: '' });
    });
    state = { jobId: result.jobId, label: result.label || '', recipients };
    if (!writeBulkFollowUp_(state)) {
      return { ok: false, message: '⚠️ The recipient list could not be saved, so nothing can be sent safely.' };
    }
  }
  return Object.assign({ ok: true, label: state.label, quietHours: isWithinMailQuietHours(),
    recipients: state.recipients.map((r, id) => ({ id, name: r.name, email: r.email,
      change: BULK_FOLLOWUP_CHANGE_PHRASES[r.action], dates: r.dates, status: r.status, error: r.error })) },
    defaultBulkFollowUpMessage_());
}

/** The first ticked recipient's message exactly as it will go. */
function previewBulkFollowUp(args) {
  args = args || {};
  const state = readBulkFollowUp_();
  if (!state) return { ok: false, message: 'No follow-up is prepared.' };
  const ids = (args.ids || []).map(Number);
  const r = state.recipients[ids.length ? ids[0] : 0];
  if (!r) return { ok: false, message: 'Tick at least one person.' };
  const vars = bulkFollowUpVars_(state, r);
  return { ok: true, to: r.email, subject: renderBulkFollowUpText_(args.subject, vars),
    body: renderBulkFollowUpText_(args.body, vars) };
}

/**
 * Sends to the ticked people not yet written to, for at most
 * BULK_FOLLOWUP_BUDGET_MS. Returns { ok, sent, failed, remaining, stopped,
 * message, recipients } — `remaining` > 0 with no `stopped` means "call again".
 */
function sendBulkFollowUp(args) {
  args = args || {};
  const subject = String(args.subject || '').replace(/[\r\n]+/g, ' ').trim();
  const body = String(args.body || '').trim();
  if (!subject || !body) return { ok: false, message: 'Write a subject and a message first.' };
  if (subject.length > 200 || body.length > 8000) return { ok: false, message: 'That message is too long.' };
  const state = readBulkFollowUp_();
  if (!state) return { ok: false, message: 'No follow-up is prepared — close this and reopen the finished list.' };

  const wanted = {};
  (args.ids || []).forEach(i => { wanted[Number(i)] = true; });
  const deadline = Date.now() + BULK_FOLLOWUP_BUDGET_MS;
  let sent = 0;
  let failed = 0;
  let stopped = '';
  try {
    for (let i = 0; i < state.recipients.length && !stopped; i++) {
      const r = state.recipients[i];
      if (!wanted[i] || r.status === 'sent' || r.status === 'failed') continue;
      if (!BULK_REGISTRANT_EMAIL_RE.test(r.email)) continue;
      if (Date.now() >= deadline) break;
      const vars = bulkFollowUpVars_(state, r);
      const outcome = sendRationedEmail({
        to: r.email,
        subject: renderBulkFollowUpText_(subject, vars),
        body: renderBulkFollowUpText_(body, vars),
        reserve: BULK_FOLLOWUP_QUOTA_RESERVE,
        alreadySent: () => r.status === 'sent',
        // Deliberately empty: the mailer calls this for a PAUSED message too
        // (76), so the status below — not this — says what happened.
        recordSent: () => {}
      });
      if (outcome.status === 'sent') {
        r.status = 'sent'; sent++;
        spoolOfficeNote('Bulk update follow-up emails', `${r.name} <${r.email}> — "${state.label}"`);
      } else if (outcome.status === 'duplicate') {
        r.status = 'sent';
      } else if (outcome.status === 'held') {
        stopped = outcome.retry === 'diverted'
          ? 'Notification test mode is on — those went to the office, not to the people. Turn it off on Config to send for real.'
          : outcome.retry === 'tomorrow'
            ? 'Today’s mail allowance is used up. The list is kept — press Send again tomorrow.'
            : 'Mail is held right now (nothing leaves between 5pm and 8am, and the day’s allowance keeps a reserve). ' +
              'The list is kept — press Send again later.';
      } else if (outcome.status === 'paused') {
        stopped = 'Outbound mail is paused on Config, so nothing was sent.';
      } else {
        r.status = 'failed'; r.error = String(outcome.error || outcome.status); failed++;
      }
      if ((sent + failed) % 10 === 0) writeBulkFollowUp_(state);
    }
  } finally {
    writeBulkFollowUp_(state);
  }
  const remaining = state.recipients.filter((r, i) =>
    wanted[i] && r.status !== 'sent' && r.status !== 'failed' && BULK_REGISTRANT_EMAIL_RE.test(r.email)).length;
  log(`bulkRegistrants follow-up: ${sent} sent, ${failed} failed, ${remaining} to go${stopped ? ' — ' + stopped : ''}`);
  return { ok: true, sent, failed, remaining, stopped,
    recipients: state.recipients.map((r, id) => ({ id, status: r.status, error: r.error })) };
}

/** The menu item. Open to everyone, like Quick Mark's Register: it deletes nothing. */
function showBulkRegistrantsDialog() {
  const html = HtmlService.createHtmlOutput(buildBulkRegistrantsHtml())
    .setWidth(920)
    .setHeight(720);
  SpreadsheetApp.getUi().showModalDialog(html, 'Update Registrations in Bulk');
}

/**
 * The dialog's markup. Nothing from the workbook is interpolated here: the
 * programs, the columns, the preview and the progress are fetched at runtime
 * and written with textContent, so a member called O'Brien or a program
 * titled `</script>` cannot end the page.
 */
function buildBulkRegistrantsHtml() {
  return `
<style>
  body { font-family: Arial, Helvetica, sans-serif; font-size: 13px; color: #222; margin: 12px; }
  h3 { margin: 14px 0 6px 0; font-size: 14px; }
  p.hint { color: #666; margin: 0 0 8px 0; line-height: 1.4; }
  select, textarea { font-size: 13px; }
  textarea { width: 100%; height: 90px; font-family: Consolas, Menlo, monospace; font-size: 12px;
             box-sizing: border-box; border: 1px solid #ccc; border-radius: 4px; padding: 8px; }
  button { background: #1155CC; color: #fff; border: 0; border-radius: 4px; padding: 8px 16px;
           font-size: 13px; cursor: pointer; margin-right: 6px; }
  button.plain { background: #fff; color: #1155CC; border: 1px solid #1155CC; }
  button[disabled] { background: #9aa0a6; color: #fff; border-color: #9aa0a6; cursor: default; }
  #dates label { display: inline-block; margin: 2px 10px 2px 0; }
  table { border-collapse: collapse; width: 100%; font-size: 12px; }
  th, td { border: 1px solid #ddd; padding: 4px 6px; text-align: left; vertical-align: middle; }
  th { background: #f1f3f4; }
  #columns th select { width: 100%; }
  #columns tr.headerRow td { color: #888; font-style: italic; }
  .exact { color: #188038; } .contact { color: #b06000; } .similar { color: #b06000; } .new { color: #1155CC; }
  tr.already td { background: #f8f9fa; color: #80868b; }
  td.note { color: #b06000; }
  tr.already td.note { color: #5f6368; font-weight: bold; }
  #review, #columns { max-height: 240px; overflow: auto; }
  #status { margin-top: 10px; white-space: pre-wrap; }
  .err { color: #C5221F; font-weight: bold; }
  #progress { display: none; }
  .bar { height: 10px; background: #e8eaed; border-radius: 5px; overflow: hidden; margin: 8px 0; }
  .bar div { height: 100%; background: #1155CC; width: 0; }
  #log { max-height: 380px; overflow: auto; white-space: pre-wrap; border: 1px solid #ddd;
         border-radius: 4px; padding: 8px; font-size: 12px; }
</style>
<div id="setup">
<p style="margin:0 0 8px 0"><b>What is this list?</b>
  <label style="margin-left:10px"><input type="radio" name="mode" value="program" checked> People on a program (register, cancel…)</label>
  <label style="margin-left:10px"><input type="radio" name="mode" value="lunch"> Lunch served (meals already eaten)</label></p>
<div id="programOnly">
<h3>1. Program</h3>
<select id="program" style="width:100%"><option value="">Loading…</option></select>
<details id="pastBox" style="margin-top:6px"><summary>➕ Add a past session that is not on any calendar</summary>
<p class="hint" style="margin:4px 0">For a class that ran but was never on a Google Calendar. No form is made;
the session is added to the session table so people can be registered on it and marked attended, and it
counts in Metrics like any other. Choose an existing title to count it with that program.</p>
<input id="pastTitle" list="pastTitles" placeholder="Program title" style="width:260px">
<datalist id="pastTitles"></datalist>
<select id="pastBuilding"><option value="">Building…</option></select>
<input id="pastDate" type="date">
<input id="pastStart" type="time" title="Start"> – <input id="pastEnd" type="time" title="End (optional)">
<button id="pastBtn" type="button">Add session</button>
<span class="hint" id="pastSay"></span>
</details>
<h3>2. What to do with them</h3>
<select id="action">
  <option value="register">Register them</option>
  <option value="attended">Register if needed, and mark them attended</option>
  <option value="cancel">Cancel their registration</option>
  <option value="waitlist">Move them onto the waiting list</option>
  <option value="reactivate">Put them back on (off the waiting list, or after a cancellation)</option>
  <option value="contact">Update their phone / email</option>
</select>
<label style="margin-left:12px">Why (optional): <input id="reason" type="text" style="width:260px"
  placeholder="class cancelled, term ended…"></label>
<p class="hint" id="actionHint" style="margin-top:4px"></p>
<div id="recurrenceRow" style="margin-top:8px">
  Which dates, for everyone (change any row below):
  <select id="recurrence">
    <option value="next">Next date only</option>
    <option value="picked">The dates ticked below</option>
    <option value="all">Every date through next month</option>
    <option value="club">Standing place (every future date)</option>
  </select>
  <label style="margin-left:12px"><input type="checkbox" id="lunch"> with lunch</label>
  <label style="margin-left:12px"><input type="checkbox" id="attended"> mark everyone attended</label>
  <span class="hint" style="display:block;margin-top:4px">Attended is a fact about a day, so it is only
  written on dates that are <b>today or earlier</b> — a future date is registered and left unmarked, and a
  row with no such date has its box greyed out.</span>
</div>
<p class="hint" id="apptHint" style="display:none;margin-top:6px"><b>Booked by appointment.</b> Each person gets
<b>one date and one time</b>, chosen on their row in the review (free times only — the same ones Quick Mark offers).
A row with no time is unticked until you pick one. Standing places and “every date” do not apply.</p>
<div id="dates" style="margin-top:6px"></div>
</div>
<div id="lunchOnly" style="display:none">
<h3>1. Building and lunch dates</h3>
<p class="hint">Records lunches that were <b>actually eaten</b> — the “served” count, which the program list’s “with lunch”
box does not touch. Past dates are fine; future ones are not. Only dates with a Hot or Cold lunch on
<code>Lunch_Schedule</code> are offered: add the menu row first if a date is missing.
Anybody with no lunch row that day is added as a walk-in, and the review says so.</p>
<select id="lunchBuilding" style="min-width:260px"><option value="">Loading…</option></select>
<div id="lunchDates" style="margin-top:6px"></div>
<p class="hint" style="margin:4px 0 0 0"><a href="#" onclick="return tickLunchDates(true)">Tick all dates</a> ·
<a href="#" onclick="return tickLunchDates(false)">Clear</a> — everybody on the list below is recorded on every date ticked.</p>
</div>
<h3>3. Who</h3>
<p class="hint" style="margin-top:0">The choices above apply to <b>everybody</b> on the list — you can still change any one
person in the review.</p>
<p style="margin:4px 0 8px 0" id="whoChoice">
  <label><input type="radio" name="who" id="whoPasteR" value="paste" checked onchange="applyWho()"> Paste or open a list</label>
  <label style="margin-left:10px" id="whoRosterL"><input type="radio" name="who" id="whoRosterR" value="roster" onchange="applyWho()"> Everybody already on this program</label>
  <label style="margin-left:10px" id="whoTriageL"><input type="radio" name="who" id="whoTriageR" value="triage" onchange="applyWho()"> People from a deleted event</label></p>
<div id="whoOnly">
<div id="whoRoster" style="display:none">
<p class="hint">Names come off the Registrants tab — nothing to type, no spelling to get wrong. Best for cancel,
waitlist or put back on. Tick the ones you mean in the review.</p>
<div><button id="roster" class="plain" onclick="pickFromRoster()">Show this program’s registrants</button></div>
</div>
<div id="whoTriage" style="display:none">
<p class="hint">Its registrants are in <code>Deleted_Event_Triage</code>. They are put on the program and dates chosen
above, and anybody registered by this list is taken off triage.</p>
<div><select id="triageEvent" style="max-width:560px"><option value="">Loading deleted events…</option></select>
<button id="triageBtn" class="plain" onclick="pickFromTriage()">Show its people</button></div>
</div>
</div>
<div id="whoPaste">
<p class="hint">One person per line, straight out of a spreadsheet or typed as <code>Name, Phone, Email</code>.
An Excel (.xlsx) or CSV file is read from its first sheet.</p>
<input type="file" id="file" accept=".xlsx,.xlsm,.csv,.tsv,.txt,text/csv,text/plain,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet">
<textarea id="csv" style="margin-top:6px" placeholder="…or paste here"></textarea>
<div style="margin-top:8px"><button id="read" onclick="readColumns()">Read the columns</button></div>
</div>
<div id="mapping" style="display:none">
<h3>4. Which column is which</h3>
<p class="hint">Check each column's heading — it is a guess. Set a column to <b>ignore</b> to leave it out;
two columns set to the same name part are joined. <b>Appointment time</b> is only used for a program booked by
appointment (e.g. computer tech support): "10:30 AM", "2pm" or "14:15" is matched to a free time on the date chosen.</p>
<label><input type="checkbox" id="hasHeader"> The first row is headings, not a person</label>
<div id="columns" style="margin-top:6px"></div>
<div style="margin-top:8px"><button id="check" onclick="check()">Check against the member roll</button></div>
</div>
<div id="reviewBox" style="display:none">
<h3>5. Review</h3>
<details class="hint"><summary>What the colours and greyed rows mean</summary><p class="hint"><span class="exact">On the roll</span> is used as-is.
<span class="contact">Same phone/email</span> is pre-selected — check it.
<span class="similar">Similar name</span> is offered but not chosen.
<span class="new">New</span> is added to the roll as typed.
Anybody the chosen action <b>cannot do anything for</b> — already registered when registering, not
registered at all when cancelling — is unticked for you and says why. Untick anybody else to leave them out.</p></details>
<p class="hint" style="margin:0 0 6px 0"><a href="#" onclick="return tickAll(true)">Check all</a> ·
<a href="#" onclick="return tickAll(false)">Uncheck all</a></p>
<div id="review"></div>
<label style="display:block;margin-top:8px"><input type="checkbox" id="wantsFollowUp"> When it is done, let me email the people it changed</label>
<div style="margin-top:8px"><button id="commit" onclick="commit()" disabled>Apply to the ticked people</button></div>
</div>
<div id="lunchReviewBox" style="display:none">
<h3>5. Review — lunch served</h3>
<p class="hint">Set what each person had: <b>eaten here</b> and <b>taken home</b> (one eaten here is the default).
Somebody who ate here is also marked present; a meal taken out is not. A name with
<span class="new">no lunch row</span> that day is <b>added as a walk-in</b> (flagged “Manually Added”) — nobody is
created without being named here. Anybody already marked served on every date is unticked and skipped; on a mix of
dates only the new ones are written.</p>
<p class="hint" style="margin:0 0 6px 0"><a href="#" onclick="return tickAllLunch(true)">Check all</a> ·
<a href="#" onclick="return tickAllLunch(false)">Uncheck all</a></p>
<div id="lunchReview" style="max-height:300px;overflow:auto"></div>
<div style="margin-top:8px"><button id="lunchCommit" onclick="commitLunch()" disabled>Record lunch served for the ticked people</button></div>
</div>
</div>
<div id="progress">
<h3 id="progTitle">Working through the list…</h3>
<div class="bar"><div id="barFill"></div></div>
<div id="progText"></div>
<p class="hint">This carries on by itself, a few minutes at a time, until everybody is done —
you can close this window and open it again to see how far it has got.</p>
<div id="log"></div>
<div id="followup" style="display:none">
<h3>Follow up: email the people who were changed</h3>
<p class="hint">One email each, to the people this list actually changed (anybody it left alone is not here).
Use <code>{Name}</code>, <code>{Program}</code>, <code>{Dates}</code> and <code>{Change}</code> to personalise it.
Mail follows the usual rules — nothing leaves between 5pm and 8am, and this list is kept so you can send later.</p>
<div id="fuWarn" class="err"></div>
<div id="fuPeople"></div>
<label>Subject <input id="fuSubject" type="text" style="width:100%;box-sizing:border-box"></label>
<textarea id="fuBody" style="height:130px;margin-top:6px;font-family:Arial,Helvetica,sans-serif;font-size:13px"></textarea>
<div style="margin-top:6px">
  <button id="fuPreview" class="plain" onclick="fuPreview()">Preview</button>
  <button id="fuSend" onclick="fuSend()">Send emails</button>
</div>
<div id="fuPreviewBox" class="hint" style="white-space:pre-wrap"></div>
<div id="fuStatus" style="white-space:pre-wrap;margin-top:6px"></div>
</div>
<div style="margin-top:8px">
  <button id="stop" class="plain" onclick="stopJob()">Stop after this person</button>
  <button id="carryOn" onclick="carryOn()" style="display:none">Carry on</button>
  <button id="another" onclick="another()" style="display:none">Start another list</button>
</div>
</div>
<div id="status"></div>
<script>
  var PROGRAMS = [];
  var RAW = null;
  var PEOPLE = [];
  var ROWS = [];
  var POLL = null;
  var LABELS = { exact: 'On the roll', contact: 'Same phone/email', similar: 'Similar name', 'new': 'New' };
  // Where this list came from: the tab's own registrants, or a paste. It
  // changes nothing about the write — only whether the mapping step is shown
  // and what the review says a row was read out of.
  var FROM_ROSTER = false;
  // The deleted session (Deleted_Event_Triage) the list was read from, if any;
  // sent with the start so finishing can take the people it wrote off triage.
  var TRIAGE_KEY = '';
  // The per-row dropdown's words. Short, because they sit in a table cell
  // beside seven other columns; the full sentences are in the header select.
  var ACTIONS = [['register','Register'],['attended','Register + attended'],['cancel','Cancel'],
    ['waitlist','Waitlist'],['reactivate','Put back on'],['contact','Update contact']];
  // One sentence under the header dropdown, because what a row's note MEANS
  // reads backwards between the two halves: unticked-because-already-there
  // when registering, unticked-because-not-there when cancelling.
  var ACTION_HINTS = {
    register: 'Puts each ticked person on the dates chosen. Anybody already registered on all of them is unticked.',
    attended: 'Marks the day they came, and registers anybody who was not signed up — which is what a sign-in sheet typed up at four o’clock is. Attended is only written on dates that are today or earlier.',
    cancel: 'Takes the booking off and gives the seat and the meal back, on the dates chosen. Their guests go with them. Anybody with no live booking on those dates is unticked.',
    waitlist: 'No seat and no meal: the row stays, as a place in the queue. Only an active booking can be moved, so anybody already waiting or cancelled is unticked.',
    reactivate: 'Puts a cancelled or by-hand waitlisted booking back. Somebody waitlisted because the class was FULL is never promoted out of turn, and a seat that is not there is never given — those rows say so and are left alone.',
    contact: 'Writes the phone and email from the list onto every one of that person’s upcoming rows, whichever dates are chosen above. Nothing else about the booking changes.'
  };
  function action() { return $('action').value; }
  function isRegisterish(a) { return a === 'register' || a === 'attended'; }
  // Today as the WORKBOOK's own date key, for the attended rule — read off
  // the programs the server sent (groupBulkRegistrantPrograms_ puts it there)
  // rather than off this tablet's clock, which may be in another timezone or
  // simply wrong. Empty until the list arrives, which greys every attended box
  // until it does: nothing may be ticked attended on a day nobody has stated.
  var TODAY = '';
  var RECURRENCES = [['next','Next date'],['picked','Ticked dates'],['all','Every date'],['club','Standing']];
  var FIELDS = [['name','Name'],['first','First name'],['last','Last name'],['phone','Phone'],['email','Email'],['time','Appointment time'],['dates','Dates (this row)'],['','— ignore —']];

  function el(tag, text, cls) {
    var e = document.createElement(tag);
    if (text !== undefined && text !== null) e.textContent = text;
    if (cls) e.className = cls;
    return e;
  }
  function $(id) { return document.getElementById(id); }
  function say(text, cls) { var s = $('status'); s.textContent = text || ''; s.className = cls || ''; }
  function program() {
    var key = $('program').value;
    for (var i = 0; i < PROGRAMS.length; i++) if (PROGRAMS[i].key === key) return PROGRAMS[i];
    return null;
  }

  // ---- 0. A list already being worked through is shown before anything else.
  google.script.run.withSuccessHandler(function (st) {
    if (st && st.exists) showProgress(st);
  }).bulkRegistrantsStatus();

  google.script.run.withSuccessHandler(function (list) {
    PROGRAMS = list || [];
    TODAY = (PROGRAMS[0] && PROGRAMS[0].todayKey) || '';
    var sel = $('program');
    sel.textContent = '';
    sel.appendChild(el('option', PROGRAMS.length ? 'Choose a program…' : 'No upcoming programs found'));
    sel.options[0].value = '';
    PROGRAMS.forEach(function (p) { var o = el('option', p.label); o.value = p.key; sel.appendChild(o); });
  }).withFailureHandler(function (err) { say('Could not read the programs: ' + err.message, 'err'); })
    .listBulkRegistrantPrograms();

  google.script.run.withSuccessHandler(function (res) {
    var sel = $('triageEvent');
    sel.textContent = '';
    var evs = (res && res.events) || [];
    var first = el('option', evs.length ? 'Choose a deleted event…' : 'No deleted events in triage');
    first.value = ''; sel.appendChild(first);
    evs.forEach(function (e) { var o = el('option', e.label); o.value = e.key; sel.appendChild(o); });
    $('triageBtn').disabled = !evs.length;
  }).withFailureHandler(function () {
    $('triageEvent').textContent = ''; $('triageBtn').disabled = true;
  }).listBulkTriageEvents();

  // ---- Who: one way in shown at a time.
  function applyWho() {
    var lunch = $('whoOnly') && $('whoOnly').style.display === 'none';
    var who = lunch ? 'paste' : ($('whoRosterR').checked ? 'roster' : ($('whoTriageR').checked ? 'triage' : 'paste'));
    if (lunch) $('whoPasteR').checked = true;
    $('whoRosterL').style.display = lunch ? 'none' : '';
    $('whoTriageL').style.display = lunch ? 'none' : '';
    $('whoPaste').style.display = who === 'paste' ? '' : 'none';
    $('whoRoster').style.display = who === 'roster' ? '' : 'none';
    $('whoTriage').style.display = who === 'triage' ? '' : 'none';
    if (who !== 'paste') $('mapping').style.display = 'none';
  }

  // ---- 1b. A past session never on a calendar (99zzm).
  google.script.run.withSuccessHandler(function (c) {
    c = c || {};
    (c.titles || []).forEach(function (t) { var o = document.createElement('option'); o.value = t; $('pastTitles').appendChild(o); });
    (c.buildings || []).forEach(function (b) { var o = el('option', b); o.value = b; $('pastBuilding').appendChild(o); });
    if (c.todayKey) {
      var d = new Date(c.todayKey + 'T12:00:00'); d.setDate(d.getDate() - 1);
      $('pastDate').max = d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
    }
  }).manualPastSessionChoices();
  $('pastBtn').addEventListener('click', function () {
    var btn = this; btn.disabled = true; $('pastSay').textContent = 'Adding…';
    google.script.run.withSuccessHandler(function (res) {
      btn.disabled = false;
      if (!res || !res.ok) { $('pastSay').textContent = (res && res.error) || 'Could not add it.'; return; }
      var p = res.program, found = false;
      for (var i = 0; i < PROGRAMS.length; i++) if (PROGRAMS[i].key === p.key) { PROGRAMS[i] = p; found = true; }
      if (!found) { PROGRAMS.push(p); var o = el('option', p.label); o.value = p.key; $('program').appendChild(o); }
      if (!TODAY) TODAY = p.todayKey || '';
      $('program').value = p.key;
      $('action').value = 'attended';
      $('recurrence').value = 'picked';
      // What the program and recurrence boxes' own change handlers do.
      drawDates(); applyAction();
      Array.prototype.forEach.call(document.querySelectorAll('input.date'), function (c) { c.checked = c.value === res.dateKey; });
      ROWS.forEach(function (r) { if (r.rec.value !== 'own') r.rec.value = 'picked'; });
      if (PEOPLE.length) check(); else evaluate();
      $('pastSay').textContent = res.existing ? 'That session was already on the table — it is chosen above.'
        : 'Added and chosen above, with “mark them attended”. Now add the people.';
    }).withFailureHandler(function (err) { btn.disabled = false; $('pastSay').textContent = err.message; })
      .createManualPastSession({ title: $('pastTitle').value, location: $('pastBuilding').value,
        dateKey: $('pastDate').value, start: $('pastStart').value, end: $('pastEnd').value });
  });

  // ---- 1. Program and dates.
  $('program').addEventListener('change', function () {
    drawDates();
    applyAction();
    // Who is already registered depends on the program, so a list already
    // checked is checked again against the new one.
    if (PEOPLE.length) check();
  });
  function drawDates() {
    var box = $('dates');
    box.textContent = '';
    var p = program();
    if (!p) return;
    p.sessions.forEach(function (s) {
      var l = el('label');
      var c = document.createElement('input');
      c.type = 'checkbox'; c.value = s.dateKey; c.className = 'date'; c.checked = !s.past;
      c.addEventListener('change', evaluate);
      l.appendChild(c); l.appendChild(document.createTextNode(' ' + s.dateLabel + (s.past ? ' (past)' : '')));
      box.appendChild(l);
    });
    evaluate();
  }
  $('recurrence').addEventListener('change', function () {
    var v = this.value;
    ROWS.forEach(function (r) { if (r.rec.value !== 'own') r.rec.value = v; });
    evaluate();
  });
  // THE ACTION, for the whole list, with every row's own dropdown following it
  // — the same bargain the recurrence and the attended box make: a starting
  // point for the list, which any one row may then disagree with.
  $('action').addEventListener('change', function () { applyAction(); });
  function applyAction() {
    var a = action();
    $('actionHint').textContent = ACTION_HINTS[a] || '';
    // A standing place is a REGISTRATION on every future date, which is not a
    // thing any of the other five actions can be about. Rather than leave a
    // dead end in the dropdown, the option goes away and anything sitting on
    // it moves to every date — the widest honest reading of what was chosen.
    var pr = program();
    var appt = !!(pr && pr.appointment);
    // A chair at a time does not repeat, so an appointment program has no
    // standing place either.
    var clubOk = a === 'register' && !appt;
    // Dates are per row for a registration on an appointment program, so the
    // list-wide date controls are put away rather than left to disagree.
    var rowDates = appt && isRegisterish(a);
    $('recurrenceRow').style.display = rowDates ? 'none' : '';
    $('dates').style.display = rowDates ? 'none' : '';
    $('apptHint').style.display = rowDates ? '' : 'none';
    Array.prototype.forEach.call(document.querySelectorAll('option[value=club]'), function (o) {
      o.disabled = !clubOk;
      o.hidden = !clubOk;
    });
    if (!clubOk && $('recurrence').value === 'club') $('recurrence').value = 'all';
    // The two marks only mean anything beside a registration.
    $('lunch').disabled = !isRegisterish(a);
    $('attended').disabled = a !== 'register';
    ROWS.forEach(function (r) {
      r.act.value = a;
      if (!clubOk && r.rec.value === 'club') r.rec.value = 'all';
    });
    evaluate();
  }
  // SELECT ALL, and no more than that: it sets what every row ASKED for, and
  // evaluate() still decides what each row can actually be given. Untick one
  // row afterwards and it stays unticked — the header is a starting point for
  // the list, not an override of the person reading it.
  $('attended').addEventListener('change', function () {
    var on = this.checked;
    ROWS.forEach(function (r) { r.attWanted = on; });
    evaluate();
  });

  // ---- 2. The file or the paste.
  $('file').addEventListener('change', function () {
    var f = this.files && this.files[0];
    if (!f) return;
    if (/[.]xls$/i.test(f.name)) {
      say('That is an old-style Excel file (.xls) — save it as .xlsx or CSV first, then open that.', 'err');
      return;
    }
    if (/[.]xls[xm]$/i.test(f.name)) { readExcel(f); return; }
    var reader = new FileReader();
    reader.onload = function () { $('csv').value = String(reader.result || ''); readColumns(); };
    reader.onerror = function () { say('Could not read that file.', 'err'); };
    reader.readAsText(f);
  });

  // An .xlsx is a zip, and the browser has no reader for it — the server does
  // (readBulkRegistrantXlsx), and hands the first sheet back as pasted text.
  function readExcel(f) {
    var reader = new FileReader();
    reader.onload = function () {
      var b64 = String(reader.result || '').split(',')[1] || '';
      $('read').disabled = true;
      say('Reading the Excel file…');
      google.script.run.withSuccessHandler(function (res) {
        $('read').disabled = false;
        $('csv').value = (res && res.text) || '';
        showColumns(res, res && res.sheetName ? ' (sheet "' + res.sheetName + '")' : '');
      }).withFailureHandler(function (err) {
        $('read').disabled = false;
        say('Failed: ' + err.message, 'err');
      }).readBulkRegistrantXlsx(b64);
    };
    reader.onerror = function () { say('Could not read that file.', 'err'); };
    reader.readAsDataURL(f);
  }

  function showColumns(res, from) {
    if (!res || !res.records || !res.records.length) { say('No rows found in that.', 'err'); return; }
    RAW = res;
    $('hasHeader').checked = !!res.hasHeader;
    drawColumns();
    $('mapping').style.display = '';
    $('reviewBox').style.display = 'none';
    $('lunchReviewBox').style.display = 'none';
    PEOPLE = []; ROWS = []; LROWS = [];
    say(res.records.length + ' row(s), ' + res.columns + ' column(s)' + (from || '') + '. Check the headings, then press Check.');
  }

  function readColumns() {
    var text = $('csv').value;
    if (!text.trim()) { say('Open a file or paste some names first.', 'err'); return; }
    $('read').disabled = true;
    say('Reading…');
    google.script.run.withSuccessHandler(function (res) {
      $('read').disabled = false;
      showColumns(res, '');
    }).withFailureHandler(function (err) {
      $('read').disabled = false;
      say('Failed: ' + err.message, 'err');
    }).readBulkRegistrantColumns(text);
  }

  // ---- 3. The mapping: one dropdown per column, over the first rows.
  function drawColumns() {
    var box = $('columns');
    box.textContent = '';
    var table = el('table');
    var head = el('tr');
    for (var c = 0; c < RAW.columns; c++) {
      var th = el('th');
      var sel = document.createElement('select');
      sel.className = 'field'; sel.dataset.c = c;
      FIELDS.forEach(function (f) { var o = el('option', f[1]); o.value = f[0]; sel.appendChild(o); });
      sel.value = RAW.fields[c] || '';
      sel.addEventListener('change', function () { RAW.fields[Number(this.dataset.c)] = this.value; });
      th.appendChild(sel);
      head.appendChild(th);
    }
    table.appendChild(head);
    var header = $('hasHeader').checked;
    RAW.records.slice(0, header ? 7 : 6).forEach(function (rec, i) {
      var tr = el('tr', null, header && i === 0 ? 'headerRow' : '');
      for (var c = 0; c < RAW.columns; c++) tr.appendChild(el('td', rec[c] || ''));
      table.appendChild(tr);
    });
    box.appendChild(table);
    var more = RAW.records.length - (header ? 7 : 6);
    if (more > 0) box.appendChild(el('p', '…and ' + more + ' more row(s).', 'hint'));
  }
  $('hasHeader').addEventListener('change', function () { if (RAW) drawColumns(); });

  function check() {
    if (mode() === 'lunch') { checkLunch(); return; }
    if (!RAW) { say('Read the columns first.', 'err'); return; }
    if (!program()) { say('Choose the program first — that is how people already registered are found.', 'err'); return; }
    var fields = RAW.fields.slice();
    if (!fields.some(function (f) { return f === 'name' || f === 'first' || f === 'last'; })) {
      say('Set at least one column to Name, First name or Last name.', 'err'); return;
    }
    $('check').disabled = true;
    say('Checking against the member roll and the program…');
    google.script.run.withSuccessHandler(function (res) {
      $('check').disabled = false;
      if (!res || !res.ok) { say((res && res.message) || 'Nothing came back.', 'err'); return; }
      FROM_ROSTER = false;
      TRIAGE_KEY = '';
      PEOPLE = res.people;
      drawReview();
      var c = res.counts;
      say(PEOPLE.length + ' people: ' + c.exact + ' on the roll, ' + c.contact + ' by phone/email, ' +
        c.similar + ' similar, ' + c['new'] + ' new.' + summaryOfAlready() +
        (res.duplicatesChecked ? '' : ' (Could not check who is already registered.)'));
    }).withFailureHandler(function (err) {
      $('check').disabled = false;
      say('Failed: ' + err.message, 'err');
    }).previewBulkRegistrants({ records: RAW.records, fields: fields,
      hasHeader: $('hasHeader').checked, programKey: $('program').value });
  }

  // THE OTHER WAY IN: this program's own registrants, already matched.
  function pickFromRoster() {
    if (!program()) { say('Choose the program first.', 'err'); return; }
    $('roster').disabled = true;
    say('Reading who is on this program…');
    google.script.run.withSuccessHandler(function (res) {
      $('roster').disabled = false;
      if (!res || !res.ok) { say((res && res.message) || 'Nothing came back.', 'err'); return; }
      FROM_ROSTER = true;
      TRIAGE_KEY = '';
      RAW = null;
      PEOPLE = res.people;
      $('mapping').style.display = 'none';
      drawReview();
      say(PEOPLE.length + ' people are on this program’s upcoming dates. Tick the ones you mean.' + summaryOfAlready());
    }).withFailureHandler(function (err) {
      $('roster').disabled = false;
      say('Failed: ' + err.message, 'err');
    }).previewBulkRegistrantsFromRoster($('program').value);
  }

  // THE THIRD WAY IN: the people of one deleted event, off Deleted_Event_Triage.
  // Nobody starts ticked (as with the roster): it is a choice of who to move.
  function pickFromTriage() {
    if (!program()) { say('Choose the program to move them onto first (step 1).', 'err'); return; }
    var key = $('triageEvent').value;
    if (!key) { say('Choose a deleted event first.', 'err'); return; }
    $('triageBtn').disabled = true;
    say('Reading who was on that event…');
    google.script.run.withSuccessHandler(function (res) {
      $('triageBtn').disabled = false;
      if (!res || !res.ok) { say((res && res.message) || 'Nothing came back.', 'err'); return; }
      FROM_ROSTER = true;
      TRIAGE_KEY = key;
      RAW = null;
      PEOPLE = res.people;
      $('mapping').style.display = 'none';
      drawReview();
      say(PEOPLE.length + ' people were on that event. Tick the ones to move, then choose the dates above.' +
        summaryOfAlready());
    }).withFailureHandler(function (err) {
      $('triageBtn').disabled = false;
      say('Failed: ' + err.message, 'err');
    }).previewBulkRegistrantsFromTriage({ triageKey: key, programKey: $('program').value });
  }

  // ---- 5. The review.
  function drawReview() {
    var box = $('review');
    box.textContent = '';
    ROWS = [];
    var table = el('table');
    var head = el('tr');
    ['', 'Row', 'Name', 'Match', 'Acting on', 'Phone', 'Email', 'What to do', 'Which dates', 'Attended today', 'Note']
      .forEach(function (h) { head.appendChild(el('th', h)); });
    table.appendChild(head);
    var defaultRec = $('recurrence').value;
    var defaultAtt = $('attended').checked;
    PEOPLE.forEach(function (p, i) {
      var tr = el('tr');
      var r = { tr: tr, person: p, auto: false, touched: false };
      var tdOn = el('td'); var on = document.createElement('input');
      // A list read off the program starts with nobody ticked: it is everybody
      // on the program, and the point of picking is to choose some of them. A
      // pasted list is the opposite — every line was typed on purpose.
      on.type = 'checkbox'; on.checked = !FROM_ROSTER;
      on.addEventListener('change', function () { r.touched = true; updateCommit(); });
      tdOn.appendChild(on); tr.appendChild(tdOn); r.on = on;
      tr.appendChild(el('td', String(p.line || i + 1)));
      tr.appendChild(el('td', p.name));
      // A name read off the tab has no spelling to resolve, so the Match column
      // says what it IS instead — Active, Waitlisted, Cancelled — which is the
      // thing somebody picking people off a roster is actually reading down.
      tr.appendChild(p.statuses && p.statuses.length
        ? el('td', p.statuses.join(', '), 'exact')
        : el('td', LABELS[p.match] || p.match, p.match));
      var tdAs = el('td'); var as = document.createElement('select');
      (p.options || []).forEach(function (opt, k) { var o = el('option', opt.label); o.value = String(k); as.appendChild(o); });
      for (var k = 0; k < (p.options || []).length; k++) if (p.options[k].name === p.suggested) as.value = String(k);
      as.addEventListener('change', evaluate);
      tdAs.appendChild(as); tr.appendChild(tdAs); r.as = as;
      tr.appendChild(el('td', p.phone || ''));
      tr.appendChild(el('td', p.email || ''));
      // THE ROW'S OWN ACTION, which may disagree with the header's — "all of
      // these cancelled except Marion, who is moving to the waiting list" is
      // one list and one press, not two.
      var tdAct = el('td'); var act = document.createElement('select');
      ACTIONS.forEach(function (x) { var o = el('option', x[1]); o.value = x[0]; act.appendChild(o); });
      act.value = action();
      act.addEventListener('change', evaluate);
      tdAct.appendChild(act); tr.appendChild(tdAct); r.act = act;
      var tdRec = el('td'); var rec = document.createElement('select');
      RECURRENCES.forEach(function (x) { var o = el('option', x[1]); o.value = x[0]; rec.appendChild(o); });
      // A Dates column gave this row its own dates: offered first, and chosen.
      if (p.dateKeys && p.dateKeys.length) {
        var own = el('option', 'Dates in the list (' + p.dateKeys.length + ')'); own.value = 'own';
        rec.insertBefore(own, rec.firstChild);
        rec.value = 'own';
      } else rec.value = defaultRec;
      rec.addEventListener('change', evaluate);
      tdRec.appendChild(rec); tr.appendChild(tdRec); r.rec = rec;
      // APPOINTMENT PROGRAMS: this person's own date and time, which replace the
      // row's "which dates" for a registration. Drawn for every row and shown
      // only while it applies (see evaluate()).
      var apptBox = el('div'); apptBox.style.display = 'none';
      var dSel = document.createElement('select'); var tSel = document.createElement('select');
      tSel.style.marginTop = '3px';
      apptBox.appendChild(dSel); apptBox.appendChild(document.createElement('br')); apptBox.appendChild(tSel);
      tdRec.appendChild(apptBox);
      r.apptBox = apptBox; r.dSel = dSel; r.tSel = tSel;
      fillApptDates(r);
      dSel.addEventListener('change', function () { fillApptTimes(r, ''); evaluate(); });
      tSel.addEventListener('change', evaluate);
      // THE ROW'S OWN ANSWER, which may disagree with the header's. attWanted
      // is what the person asked for and the box is what can actually happen:
      // they part company on a row whose dates are all still to come, and come
      // back together the moment its dates include today (see evaluate()).
      var tdAtt = el('td'); var att = document.createElement('input');
      att.type = 'checkbox'; att.checked = defaultAtt;
      att.addEventListener('change', function () { r.attWanted = att.checked; evaluate(); });
      tdAtt.appendChild(att); tr.appendChild(tdAtt); r.att = att; r.attWanted = defaultAtt;
      r.note = el('td', '', 'note'); tr.appendChild(r.note);
      table.appendChild(tr);
      ROWS.push(r);
    });
    box.appendChild(table);
    $('reviewBox').style.display = '';
    applyAction();
  }

  // ---- Appointment programs: a date and a free time per person.
  function isAppt() { var p = program(); return !!(p && p.appointment); }
  function sessionByKey(key) {
    var p = program();
    if (!p) return null;
    for (var i = 0; i < p.sessions.length; i++) if (p.sessions[i].dateKey === key) return p.sessions[i];
    return null;
  }
  // The typed time ("2pm", "10:30") as the slot of THIS session it can mean —
  // an ambiguous one matches whichever reading the session has a free slot at.
  function slotForTyped(session, person) {
    var mins = (person && person.timeMins) || [];
    var times = (session && session.times) || [];
    for (var m = 0; m < mins.length; m++) for (var i = 0; i < times.length; i++) if (times[i].min === mins[m]) return times[i];
    return null;
  }
  function fillApptDates(r) {
    r.dSel.textContent = '';
    var p = program();
    if (!p || !p.appointment) return;
    var pick = '';
    p.sessions.forEach(function (s) {
      var n = (s.times || []).length;
      var o = el('option', s.dateLabel + (n ? '' : ' — fully booked')); o.value = s.dateKey; r.dSel.appendChild(o);
      // Prefer the first date that actually has the typed time free, else the
      // first date with anything free at all.
      if (!pick && n && (!(r.person.timeMins && r.person.timeMins.length) || slotForTyped(s, r.person))) pick = s.dateKey;
    });
    if (!pick) for (var i = 0; i < p.sessions.length; i++) if ((p.sessions[i].times || []).length) { pick = p.sessions[i].dateKey; break; }
    r.dSel.value = pick || (p.sessions[0] && p.sessions[0].dateKey) || '';
    fillApptTimes(r, r.person.time || '');
  }
  function fillApptTimes(r, typed) {
    var keep = r.tSel.value;
    r.tSel.textContent = '';
    var s = sessionByKey(r.dSel.value);
    var blank = el('option', '— choose a time —'); blank.value = ''; r.tSel.appendChild(blank);
    ((s && s.times) || []).forEach(function (t) { var o = el('option', t.label); o.value = t.value; r.tSel.appendChild(o); });
    var hit = typed ? slotForTyped(s, r.person) : null;
    var want = hit ? hit.value : keep;
    var offered = ((s && s.times) || []).some(function (t) { return t.value === want; });
    r.tSel.value = offered ? want : '';
  }
  function apptRow(r) { return isAppt() && isRegisterish(r.act.value); }
  function rowDatesOf(r) {
    if (apptRow(r)) { var s = sessionByKey(r.dSel.value); return s ? [s] : []; }
    if (r.rec.value === 'own') {
      var p = program(); var keys = r.person.dateKeys || [];
      return p ? p.sessions.filter(function (s) { return keys.indexOf(s.dateKey) !== -1; }) : [];
    }
    return datesFor(r.rec.value);
  }

  function pickedKeys() {
    return Array.prototype.map.call(document.querySelectorAll('input.date:checked'), function (c) { return c.value; });
  }
  function datesFor(rec) {
    var p = program();
    if (!p) return [];
    var ahead = p.sessions.filter(function (s) { return !s.past; });
    if (rec === 'next' || rec === 'club') return ahead.slice(0, 1);
    if (rec === 'all') return ahead;
    var picked = pickedKeys();
    return p.sessions.filter(function (s) { return picked.indexOf(s.dateKey) !== -1; });
  }
  function chosen(r) {
    return (r.person.options || [])[Number(r.as.value)] ||
      { name: r.person.name, alreadyOn: {}, cancelledOn: {} };
  }
  // The same rule the server applies (bulkRegistrantAttendedDateKeys), said
  // once more here so the screen can grey out a box that would do nothing.
  // The server is still the one that decides, on the day it writes.
  function attendableDates(rec, dates) {
    return (dates || datesFor(rec)).filter(function (d) { return d.dateKey <= TODAY; });
  }

  // WHAT THE CHOSEN ACTION CAN ACTUALLY DO FOR THIS ROW, as { note,
  // nothingToDo } — said on screen before anything is written, and the one
  // place the two halves of this dialog read in opposite directions.
  //
  // Registering somebody already registered is the duplicate 85 exists to
  // clean up, so "already there" unticks the row. Cancelling somebody already
  // registered is the ONLY case there is anything to do, so "not there at all"
  // unticks it instead. The same screen, the same column, opposite verdicts —
  // which is exactly why this is one function with the action in front of it
  // rather than a condition threaded through the loop below.
  //
  // Unticking is still a DEFAULT and never a refusal: the writer's own checks
  // are underneath every one of these, and a tick put back writes nothing
  // twice and cancels nothing that is not there.
  function judge(opt, rec, act, person, datesOverride) {
    var on = opt.alreadyOn || {};
    var off = opt.cancelledOn || {};
    var dates = datesOverride || datesFor(rec);
    if (!dates.length && act !== 'contact') return { note: 'No dates chosen.', nothingToDo: false };
    var live = dates.filter(function (d) { return on[d.dateKey]; });
    var activeOnly = dates.filter(function (d) { return on[d.dateKey] === 'Active'; });
    var waiting = dates.filter(function (d) { return on[d.dateKey] === 'Waitlisted'; });
    var cancelled = dates.filter(function (d) { return off[d.dateKey]; });
    var labels = function (list) { return list.map(function (d) { return d.dateLabel; }).join(', '); };

    if (act === 'register') {
      if (rec === 'club' && opt.standing) {
        return { note: 'Already has a standing place on this program.', nothingToDo: true };
      }
      if (rec === 'club') return { note: '', nothingToDo: false };
      if (live.length === dates.length) {
        return { nothingToDo: true, note: 'Already registered' +
          (dates.length > 1 ? ' on all ' + dates.length + ' dates' : ' for ' + dates[0].dateLabel) +
          (waiting.length ? ' (waitlisted)' : '') + '.' };
      }
      if (live.length) {
        return { nothingToDo: false, note: 'Already on ' + labels(live) +
          (waiting.length ? ' (waitlisted)' : '') + ' — only the other ' + (dates.length - live.length) +
          ' will be added.' };
      }
      return { note: '', nothingToDo: false };
    }
    if (act === 'attended') {
      var marks = attendableDates(rec, dates);
      if (!marks.length) {
        return { nothingToDo: false, note: 'No date today or earlier is chosen, so nothing will be marked ' +
          'attended — they will be registered for the ' + dates.length + ' date(s) chosen.' };
      }
      return { nothingToDo: false, note: 'Attended on ' + labels(marks) +
        (live.length ? '' : ' — and registered, since they are not signed up.') };
    }
    if (act === 'cancel') {
      if (!live.length) {
        return { nothingToDo: true, note: cancelled.length
          ? 'Already cancelled on ' + labels(cancelled) + ' — nothing to cancel.'
          : 'Not registered on the date(s) chosen, so there is nothing to cancel.' };
      }
      return { nothingToDo: false, note: 'Will be cancelled on ' + labels(live) + '.' +
        (opt.standing ? ' They also hold a standing place — untick Active on the club list, or the next sync books them again.' : '') };
    }
    if (act === 'waitlist') {
      if (!activeOnly.length) {
        return { nothingToDo: true, note: waiting.length
          ? 'Already on the waiting list for ' + labels(waiting) + '.'
          : 'No active booking on the date(s) chosen, so there is nothing to move.' };
      }
      return { nothingToDo: false, note: 'Onto the waiting list for ' + labels(activeOnly) +
        ' — no seat and no meal.' };
    }
    if (act === 'reactivate') {
      var back = waiting.concat(cancelled);
      if (!back.length) {
        return { nothingToDo: true, note: activeOnly.length
          ? 'Already on the list for ' + labels(activeOnly) + ' — nothing to put back.'
          : 'Nothing cancelled or waitlisted on the date(s) chosen.' };
      }
      return { nothingToDo: false, note: 'Put back on for ' + labels(back) +
        '. A place the class’s capacity decided is never promoted out of turn — those rows will say so.' };
    }
    // contact. The details are read off the ROW as it was read in, never off
    // the name chosen from the roll — the roll's copy is the one being
    // replaced, and taking the new number from it would write it back onto
    // itself and report a correction that corrected nothing.
    var p = person || {};
    if (!String(p.phone || '').trim() && !String(p.email || '').trim()) {
      return { nothingToDo: true, note: 'No phone or email on this row, so there is nothing to put on.' };
    }
    return { nothingToDo: false, note: 'Phone / email written onto every upcoming row they have.' };
  }

  // Who is already there, and who is on the list twice — worked out again on
  // every change, because the answer depends on the name, the dates and the
  // program. A row that becomes a duplicate is unticked unless somebody has
  // ticked it by hand; one that stops being one is ticked again.
  function evaluate() {
    var seen = {};
    var seenSlot = {};
    ROWS.forEach(function (r) {
      var opt = chosen(r);
      var rec = r.rec.value;
      var act = r.act.value;
      var appt = apptRow(r);
      r.apptBox.style.display = appt ? '' : 'none';
      r.rec.style.display = appt ? 'none' : '';
      var dates = rowDatesOf(r);
      var ownDates = !appt && rec === 'own';
      var verdict = judge(opt, (appt || ownDates) ? 'picked' : rec, act, r.person, (appt || ownDates) ? dates : null);
      if (ownDates && (r.person.dateKeys || []).length > dates.length) {
        verdict.note = (verdict.note ? verdict.note + ' ' : '') + ((r.person.dateKeys.length - dates.length) +
          ' typed date(s) are not a session of this program and are skipped.');
      }
      var note = verdict.note;
      var already = verdict.nothingToDo;
      var key = opt.nameKey || '';
      // A chair at a time: no time chosen is not a registration, and two rows
      // on the same chair cannot both have it. Both say so rather than guess.
      if (appt && !already) {
        var slot = r.dSel.value + '|' + r.tSel.value;
        if (!r.tSel.value) {
          already = true;
          var typedNote = r.person.time && !slotForTyped(sessionByKey(r.dSel.value), r.person)
            ? '“' + r.person.time + '” is not a free time on that date — ' : '';
          note = typedNote + 'Choose a time.';
        } else if (seenSlot[slot]) {
          already = true;
          note = 'Same date and time as row ' + seenSlot[slot] + ' — one person per chair.';
        } else if (r.on.checked || r.auto) seenSlot[slot] = r.person.line;
        if (!already) {
          var ds = sessionByKey(r.dSel.value);
          note = (ds ? ds.dateLabel : r.dSel.value) + ' at ' + r.tSel.value + '. ' + note;
        }
      }
      if (!already && key && seen[key]) {
        already = true;
        note = 'Listed twice — same person as row ' + seen[key] + '.';
      }
      // Attended is only offered beside a plain Register: the Attended ACTION
      // already means it, and the other four are not about a day anybody came.
      var attendRow = act === 'register';
      if (!already && key && (r.on.checked || r.auto)) seen[key] = r.person.line;
      // Attendance is a fact about a day: a row whose chosen dates are all
      // still to come cannot be marked, so the box is greyed rather than
      // left ticked over a promise the write will not keep.
      var canAttend = attendRow && attendableDates(rec, dates).length > 0;
      r.att.disabled = !canAttend;
      r.att.checked = canAttend && !!r.attWanted;
      r.att.title = canAttend
        ? 'Marked attended on ' + attendableDates(rec, dates).map(function (d) { return d.dateLabel; }).join(', ')
        : (attendRow
          ? 'No date today or earlier is chosen for this row, so there is no day to mark.'
          : 'Only a plain Register offers this — the Attended action already marks the day.');
      r.note.textContent = note;
      r.tr.className = already ? 'already' : '';
      if (already && !r.touched && r.on.checked) { r.on.checked = false; r.auto = true; }
      else if (!already && r.auto && !r.touched) { r.on.checked = true; r.auto = false; }
    });
    updateCommit();
  }
  function summaryOfAlready() {
    var n = ROWS.filter(function (r) { return r.tr.className === 'already'; }).length;
    return n ? ' ' + n + ' with nothing for this action to do (or listed twice) — unticked.' : '';
  }

  // Check all ticks every row that has something to do; a row the review has
  // greyed out ("already registered", "listed twice") stays unticked, because
  // ticking those is how a person is registered twice.
  function tickAll(on) {
    ROWS.forEach(function (r) {
      if (on && r.tr.className === 'already') return;
      r.on.checked = on; r.touched = true; r.auto = false;
    });
    updateCommit();
    return false;
  }

  function updateCommit() {
    var any = ROWS.some(function (r) { return r.on.checked; });
    $('commit').disabled = !(any && program());
  }

  function commit() {
    var p = program();
    if (!p) { say('Choose a program first.', 'err'); return; }
    var lunch = $('lunch').checked && !$('lunch').disabled;
    var reason = $('reason').value;
    var people = [];
    var byAction = {};
    var missingTime = [];
    ROWS.forEach(function (r) {
      if (!r.on.checked) return;
      var opt = chosen(r);
      var act = r.act.value;
      byAction[act] = (byAction[act] || 0) + 1;
      var appt = apptRow(r);
      if (appt && !r.tSel.value) missingTime.push(r.person.name);
      people.push({ name: opt.name, phone: r.person.phone, email: r.person.email,
        recurrence: (appt || r.rec.value === 'own') ? 'picked' : r.rec.value, action: act, reason: reason,
        dateKeys: (!appt && r.rec.value === 'own') ? rowDatesOf(r).map(function (d) { return d.dateKey; }) : [],
        apptDate: appt ? r.dSel.value : '', appointmentTime: appt ? r.tSel.value : '',
        lunch: lunch && isRegisterish(act),
        attended: act === 'register' && r.att.checked && !r.att.disabled });
    });
    if (missingTime.length) {
      say('Choose a time for: ' + missingTime.join(', ') + ' — this program is booked by appointment.', 'err');
      return;
    }
    // WHAT IS ABOUT TO HAPPEN, COUNTED BY ACTION. "Apply to 40 people" says
    // nothing about which forty seats are about to go back, and a cancellation
    // is the one action here nobody can undo by pressing the button again.
    var lines = ACTIONS.filter(function (x) { return byAction[x[0]]; })
      .map(function (x) { return byAction[x[0]] + ' × ' + x[1]; });
    var marked = people.filter(function (x) { return x.attended; }).length;
    if (!confirm('On ' + p.label + ':\\n\\n' + lines.join('\\n') +
      (marked ? '\\n\\n' + marked + ' will also be marked attended — on today, never on a date still to come.' : '') +
      (byAction.cancel ? '\\n\\nCancelling gives the seats and the meals back. Putting somebody back on afterwards is a separate press.' : '') +
      '\\n\\nGo ahead?')) return;
    $('commit').disabled = true;
    say('');
    showProgress({ exists: true, active: true, label: p.label, total: people.length, next: 0, lines: [] });
    // The picked dates are sent whatever the recurrences are, because a row set to
    // "ticked dates" is re-checked against them on the server (see
    // bulkRegistrantSessionsFor) and a row set to anything else ignores them.
    google.script.run.withSuccessHandler(function (st) {
      if (st && st.ok === false && !st.exists) { say(st.message || 'Nothing was written.', 'err'); backToSetup(); return; }
      if (st && st.message) say(st.message, st.ok === false ? 'err' : '');
      if (st) showProgress(st);
    }).withFailureHandler(function (err) {
      // The first slice's call failing is not the job failing — it may well be
      // carrying on from its trigger — so ask rather than assume.
      say('The first run reported: ' + err.message + ' — checking whether it is carrying on…');
      poll();
    }).startBulkRegistrants({ programKey: p.key, picked: pickedKeys(), people: people, triageKey: TRIAGE_KEY,
      wantsFollowUp: $('wantsFollowUp').checked });
  }

  // ---- LUNCH SERVED: a second mode of the same dialog. The paste, the file
  // and the column mapping above are shared; what differs is the choice (a
  // building and past dates, not a program), the review (meal counts, and
  // walk-ins named) and the write (startBulkLunchServed). Everything from the
  // workbook is still written with textContent.
  var LUNCH = null;     // { todayKey, buildings: [{ location, dates: [...] }] } — loaded once, on first use
  var LROWS = [];
  var LCHOICE = null;   // { location, dateKeys, dateLabels } as the server checked them
  function mode() {
    var r = document.querySelector('input[name=mode]:checked');
    return r ? r.value : 'program';
  }
  Array.prototype.forEach.call(document.querySelectorAll('input[name=mode]'), function (r) {
    r.addEventListener('change', setMode);
  });
  function setMode() {
    var lunch = mode() === 'lunch';
    $('programOnly').style.display = lunch ? 'none' : '';
    $('whoOnly').style.display = lunch ? 'none' : '';
    applyWho();
    $('lunchOnly').style.display = lunch ? '' : 'none';
    // A list read in one mode is not a list for the other: the review, the
    // mapping and the people would otherwise sit under the wrong heading,
    // ready to be applied as something they were never checked as.
    PEOPLE = []; ROWS = []; LROWS = []; LCHOICE = null; FROM_ROSTER = false; TRIAGE_KEY = '';
    $('review').textContent = ''; $('lunchReview').textContent = '';
    $('reviewBox').style.display = 'none'; $('lunchReviewBox').style.display = 'none';
    say('');
    if (lunch && !LUNCH) loadLunchChoices();
  }
  function loadLunchChoices() {
    google.script.run.withSuccessHandler(function (res) {
      LUNCH = res || { todayKey: '', buildings: [] };
      var sel = $('lunchBuilding');
      sel.textContent = '';
      var first = el('option', LUNCH.buildings.length ? 'Choose a building…' : 'No past lunch dates found on Lunch_Schedule');
      first.value = ''; sel.appendChild(first);
      LUNCH.buildings.forEach(function (b) { var o = el('option', b.location + ' (' + b.dates.length + ' lunch dates)'); o.value = b.location; sel.appendChild(o); });
    }).withFailureHandler(function (err) { say('Could not read the lunch dates: ' + err.message, 'err'); })
      .listBulkLunchChoices();
  }
  $('lunchBuilding').addEventListener('change', drawLunchDates);
  function drawLunchDates() {
    var box = $('lunchDates');
    box.textContent = '';
    var loc = $('lunchBuilding').value;
    var b = null;
    ((LUNCH && LUNCH.buildings) || []).forEach(function (x) { if (x.location === loc) b = x; });
    if (!b) return;
    b.dates.forEach(function (d) {
      var l = el('label');
      var c = document.createElement('input');
      c.type = 'checkbox'; c.value = d.dateKey; c.className = 'lunchDate';
      // A ticked date changes who is "already served", so a checked list is checked again.
      c.addEventListener('change', function () { if (PEOPLE.length && mode() === 'lunch') checkLunch(); });
      l.appendChild(c); l.appendChild(document.createTextNode(' ' + d.dateLabel + (d.dish ? ' — ' + d.dish : '')));
      l.style.display = 'block';
      box.appendChild(l);
    });
  }
  function tickLunchDates(on) {
    Array.prototype.forEach.call(document.querySelectorAll('input.lunchDate'), function (c) { c.checked = on; });
    if (PEOPLE.length && mode() === 'lunch') checkLunch();
    return false;
  }
  function lunchDateKeys() {
    return Array.prototype.map.call(document.querySelectorAll('input.lunchDate:checked'), function (c) { return c.value; });
  }
  $('lunchBuilding').addEventListener('change', function () { if (PEOPLE.length && mode() === 'lunch') { PEOPLE = []; LROWS = []; $('lunchReviewBox').style.display = 'none'; } });

  function checkLunch() {
    if (!RAW) { say('Read the columns first.', 'err'); return; }
    var loc = $('lunchBuilding').value;
    var keys = lunchDateKeys();
    if (!loc) { say('Choose the building first.', 'err'); return; }
    if (!keys.length) { say('Tick at least one lunch date.', 'err'); return; }
    var fields = RAW.fields.slice();
    if (!fields.some(function (f) { return f === 'name' || f === 'first' || f === 'last'; })) {
      say('Set at least one column to Name, First name or Last name.', 'err'); return;
    }
    $('check').disabled = true;
    say('Checking against the member roll and the lunches already marked served…');
    google.script.run.withSuccessHandler(function (res) {
      $('check').disabled = false;
      if (!res || !res.ok) { say((res && res.message) || 'Nothing came back.', 'err'); return; }
      PEOPLE = res.people;
      LCHOICE = { location: res.location, dateKeys: res.dateKeys, dateLabels: res.dateLabels };
      drawLunchReview();
    }).withFailureHandler(function (err) {
      $('check').disabled = false;
      say('Failed: ' + err.message, 'err');
    }).previewBulkLunchServed({ records: RAW.records, fields: fields, hasHeader: $('hasHeader').checked,
      location: loc, dateKeys: keys });
  }

  function drawLunchReview() {
    var box = $('lunchReview');
    box.textContent = '';
    LROWS = [];
    var table = el('table');
    var head = el('tr');
    ['', 'Row', 'Name', 'Match', 'Acting on', 'Ate here', 'Took home', 'Note']
      .forEach(function (h) { head.appendChild(el('th', h)); });
    table.appendChild(head);
    PEOPLE.forEach(function (p, i) {
      var tr = el('tr');
      var r = { tr: tr, person: p, auto: false, touched: false };
      var tdOn = el('td'); var on = document.createElement('input');
      on.type = 'checkbox'; on.checked = true;
      on.addEventListener('change', function () { r.touched = true; evaluateLunch(); });
      tdOn.appendChild(on); tr.appendChild(tdOn); r.on = on;
      tr.appendChild(el('td', String(p.line || i + 1)));
      tr.appendChild(el('td', p.name));
      tr.appendChild(el('td', LABELS[p.match] || p.match, p.match));
      var tdAs = el('td'); var as = document.createElement('select');
      (p.options || []).forEach(function (opt, k) { var o = el('option', opt.label); o.value = String(k); as.appendChild(o); });
      for (var k = 0; k < (p.options || []).length; k++) if (p.options[k].name === p.suggested) as.value = String(k);
      as.addEventListener('change', evaluateLunch);
      tdAs.appendChild(as); tr.appendChild(tdAs); r.as = as;
      [['here', 1], ['home', 0]].forEach(function (f) {
        var td = el('td'); var n = document.createElement('input');
        n.type = 'number'; n.min = '0'; n.max = '20'; n.step = '1'; n.value = String(f[1]); n.style.width = '52px';
        n.addEventListener('input', evaluateLunch);
        td.appendChild(n); tr.appendChild(td); r[f[0]] = n;
      });
      r.note = el('td', '', 'note'); tr.appendChild(r.note);
      table.appendChild(tr);
      LROWS.push(r);
    });
    box.appendChild(table);
    $('lunchReviewBox').style.display = '';
    evaluateLunch();
    var walk = LROWS.filter(function (r) { return r.walkIns.length; }).length;
    say(PEOPLE.length + ' people for ' + LCHOICE.dateLabels.length + ' date(s).' +
      (walk ? ' ' + walk + ' with no lunch row on at least one date — they will be added as walk-ins.' : ''));
  }
  function lunchChosen(r) {
    return (r.person.options || [])[Number(r.as.value)] ||
      { name: r.person.name, servedOn: {}, lunchRowOn: {}, orderedOn: {} };
  }
  function lunchLabel(key) {
    var i = LCHOICE.dateKeys.indexOf(key);
    return i === -1 ? key : LCHOICE.dateLabels[i];
  }
  // What the write will do for this row, date by date — said before anything
  // is written. Marked / skipped (already served) / walk-in (no lunch row) are
  // the three outcomes; an order left open on a program is named, not settled.
  function evaluateLunch() {
    var seen = {};
    LROWS.forEach(function (r) {
      var opt = lunchChosen(r);
      var served = [], todo = [], walk = [], ordered = [];
      LCHOICE.dateKeys.forEach(function (k) {
        if ((opt.servedOn || {})[k]) { served.push(k); return; }
        todo.push(k);
        if (!(opt.lunchRowOn || {})[k]) walk.push(k);
        if ((opt.orderedOn || {})[k]) ordered.push(k + '|' + opt.orderedOn[k]);
      });
      r.walkIns = walk;
      var labels = function (list) { return list.map(lunchLabel).join(', '); };
      var note = '';
      var already = false;
      var meals = (Number(r.here.value) || 0) + (Number(r.home.value) || 0);
      if (!todo.length) { already = true; note = 'Already marked served on ' + (served.length > 1 ? 'all ' + served.length + ' dates' : labels(served)) + ' — skipped.'; }
      else {
        note = 'Served on ' + labels(todo) + '.';
        if (served.length) note += ' Already served on ' + labels(served) + ' — skipped.';
        if (walk.length) note += ' No lunch row on ' + labels(walk) + ' — will be ADDED AS A WALK-IN.';
        ordered.forEach(function (x) { var parts = x.split('|'); note += ' Has a lunch ordered on ' + parts[1] + ' (' + lunchLabel(parts[0]) + ') — left open.'; });
        if (meals < 1) note += ' Count at least one meal.';
      }
      var key = opt.nameKey || '';
      if (!already && key && seen[key]) { already = true; note = 'Listed twice — same person as row ' + seen[key] + '.'; }
      if (!already && key && (r.on.checked || r.auto)) seen[key] = r.person.line;
      r.note.textContent = note;
      r.tr.className = already ? 'already' : '';
      if (already && !r.touched && r.on.checked) { r.on.checked = false; r.auto = true; }
      else if (!already && r.auto && !r.touched) { r.on.checked = true; r.auto = false; }
    });
    updateLunchCommit();
  }
  function tickAllLunch(on) {
    LROWS.forEach(function (r) {
      if (on && r.tr.className === 'already') return;
      r.on.checked = on; r.touched = true; r.auto = false;
    });
    updateLunchCommit();
    return false;
  }
  function updateLunchCommit() {
    $('lunchCommit').disabled = !LROWS.some(function (r) { return r.on.checked; });
  }
  function commitLunch() {
    if (!LCHOICE) { say('Check the list first.', 'err'); return; }
    var people = [], noMeal = [], pairs = 0, walkPairs = 0, skipPairs = 0;
    LROWS.forEach(function (r) {
      if (!r.on.checked) return;
      var opt = lunchChosen(r);
      var here = Math.max(0, Math.floor(Number(r.here.value) || 0));
      var home = Math.max(0, Math.floor(Number(r.home.value) || 0));
      if (here + home < 1) { noMeal.push(opt.name); return; }
      var todo = LCHOICE.dateKeys.filter(function (k) { return !(opt.servedOn || {})[k]; });
      pairs += todo.length;
      skipPairs += LCHOICE.dateKeys.length - todo.length;
      walkPairs += todo.filter(function (k) { return !(opt.lunchRowOn || {})[k]; }).length;
      people.push({ name: opt.name, phone: r.person.phone, email: r.person.email, ateHere: here, tookHome: home });
    });
    if (noMeal.length) { say('Count at least one meal for: ' + noMeal.join(', ') + ' — or untick them.', 'err'); return; }
    if (!people.length) { say('Nobody is ticked.', 'err'); return; }
    if (!confirm('Record lunch served at ' + LCHOICE.location + ' on ' + LCHOICE.dateLabels.join(', ') + ':\\n\\n' +
      people.length + ' people, ' + pairs + ' lunch(es) to record' +
      (walkPairs ? ', of which ' + walkPairs + ' add a walk-in row' : '') +
      (skipPairs ? '\\n' + skipPairs + ' already marked served and skipped' : '') +
      '\\n\\nThis changes the served counts. Go ahead?')) return;
    $('lunchCommit').disabled = true;
    say('');
    showProgress({ exists: true, active: true, label: 'Lunch served — ' + LCHOICE.location, total: people.length, next: 0, lines: [] });
    google.script.run.withSuccessHandler(function (st) {
      if (st && st.ok === false && !st.exists) { say(st.message || 'Nothing was written.', 'err'); backToSetup(); return; }
      if (st && st.message) say(st.message, st.ok === false ? 'err' : '');
      if (st) showProgress(st);
    }).withFailureHandler(function (err) {
      say('The first run reported: ' + err.message + ' — checking whether it is carrying on…');
      poll();
    }).startBulkLunchServed({ location: LCHOICE.location, dateKeys: LCHOICE.dateKeys, people: people });
  }

  // ---- 5. Progress, polled — the work does not live in this window.
  function showProgress(st) {
    $('setup').style.display = 'none';
    $('progress').style.display = 'block';
    var total = st.total || 0, next = st.next || 0;
    $('progTitle').textContent = (st.done ? (st.problem ? 'Stopped: ' : 'Done: ') : 'Working through: ') + (st.label || '');
    $('barFill').style.width = (total ? Math.round(100 * next / total) : 0) + '%';
    var text = next + ' of ' + total + ' people done';
    if (st.written !== undefined) text += ' · ' + st.written + ' row(s) written';
    if (st.done && st.problem) text += '\\nIt ' + st.problem + '.';
    if (st.stalled) text += '\\nIt has stopped without finishing. Press Carry on to pick up from the next person.';
    if (st.remaining && st.remaining.length) text += '\\nNot reached: ' + st.remaining.join(', ');
    $('progText').textContent = text;
    $('log').textContent = (st.lines || []).join('\\n');
    $('stop').style.display = st.active ? '' : 'none';
    $('carryOn').style.display = st.stalled ? '' : 'none';
    $('another').style.display = (st.done || st.stalled) ? '' : 'none';
    if (st.done && st.changedCount && !FU_LOADED) loadFollowUp();
    if (st.active && !POLL) POLL = setInterval(poll, 4000);
    if (!st.active && POLL) { clearInterval(POLL); POLL = null; }
  }
  function poll() {
    google.script.run.withSuccessHandler(function (st) { if (st && st.exists) showProgress(st); })
      .bulkRegistrantsStatus();
  }

  // ---- 6. The follow-up email. Everything from the workbook goes in with textContent.
  var FU_LOADED = false;
  var FU = [];
  function fuSay(text, cls) { var s = $('fuStatus'); s.textContent = text || ''; s.className = cls || ''; }
  function loadFollowUp() {
    FU_LOADED = true;
    google.script.run.withSuccessHandler(function (res) {
      if (!res || !res.ok) { FU_LOADED = false; fuSay((res && res.message) || 'Could not prepare the follow-up.', 'err'); return; }
      FU = res.recipients;
      $('followup').style.display = '';
      $('fuSubject').value = res.subject;
      $('fuBody').value = res.body;
      $('fuWarn').textContent = res.quietHours
        ? 'It is outside sending hours (5pm–8am), so emails will be held. Press Send again after 8am — this list is kept.' : '';
      drawFollowUp();
    }).withFailureHandler(function (err) { FU_LOADED = false; fuSay('Failed: ' + err.message, 'err'); })
      .prepareBulkFollowUp();
  }
  function drawFollowUp() {
    var box = $('fuPeople');
    box.textContent = '';
    var table = el('table');
    var head = el('tr');
    ['', 'Name', 'Email', 'Change', 'Sent?'].forEach(function (h) { head.appendChild(el('th', h)); });
    table.appendChild(head);
    FU.forEach(function (r) {
      var tr = el('tr', null, r.email ? '' : 'already');
      var td = el('td'); var c = document.createElement('input');
      c.type = 'checkbox'; c.className = 'fu'; c.value = String(r.id);
      c.checked = !!r.email && r.status !== 'sent'; c.disabled = !r.email || r.status === 'sent';
      td.appendChild(c); tr.appendChild(td);
      tr.appendChild(el('td', r.name));
      tr.appendChild(el('td', r.email || 'no email — will not be sent'));
      tr.appendChild(el('td', r.change || ''));
      tr.appendChild(el('td', r.status === 'sent' ? 'Sent' : (r.status === 'failed' ? 'Failed: ' + (r.error || '') : '')));
      table.appendChild(tr);
    });
    box.appendChild(table);
  }
  function fuIds() {
    return Array.prototype.map.call(document.querySelectorAll('input.fu:checked'), function (c) { return Number(c.value); });
  }
  function fuPreview() {
    var ids = fuIds();
    if (!ids.length) { fuSay('Tick at least one person.', 'err'); return; }
    google.script.run.withSuccessHandler(function (res) {
      $('fuPreviewBox').textContent = res && res.ok
        ? 'To: ' + res.to + '\\nSubject: ' + res.subject + '\\n\\n' + res.body : ((res && res.message) || '');
    }).withFailureHandler(function (err) { fuSay('Failed: ' + err.message, 'err'); })
      .previewBulkFollowUp({ ids: ids, subject: $('fuSubject').value, body: $('fuBody').value });
  }
  function fuSend() {
    var ids = fuIds();
    if (!ids.length) { fuSay('Tick at least one person.', 'err'); return; }
    if (!$('fuSubject').value.trim() || !$('fuBody').value.trim()) { fuSay('Write a subject and a message first.', 'err'); return; }
    if (!confirm('Send this email to ' + ids.length + ' ' + (ids.length === 1 ? 'person' : 'people') + '? It cannot be recalled.')) return;
    $('fuSend').disabled = true;
    fuSay('Sending…');
    var totals = { sent: 0, failed: 0 };
    (function next() {
      google.script.run.withSuccessHandler(function (res) {
        if (!res || !res.ok) { $('fuSend').disabled = false; fuSay((res && res.message) || 'Nothing came back.', 'err'); return; }
        totals.sent += res.sent; totals.failed += res.failed;
        res.recipients.forEach(function (u) { FU[u.id].status = u.status; FU[u.id].error = u.error; });
        drawFollowUp();
        var line = totals.sent + ' sent' + (totals.failed ? ', ' + totals.failed + ' failed' : '');
        if (res.stopped) { $('fuSend').disabled = false; fuSay(line + '.\\n' + res.stopped, 'err'); return; }
        if (res.remaining > 0) { fuSay(line + ', ' + res.remaining + ' to go…'); next(); return; }
        $('fuSend').disabled = false;
        fuSay('Done: ' + line + '.');
      }).withFailureHandler(function (err) {
        $('fuSend').disabled = false;
        fuSay('Failed: ' + err.message + ' — press Send again; anybody already written to is skipped.', 'err');
      }).sendBulkFollowUp({ ids: ids, subject: $('fuSubject').value, body: $('fuBody').value });
    })();
  }
  function stopJob() {
    if (!confirm('Stop after the person being registered now? Everybody already done stays done.')) return;
    $('stop').disabled = true;
    google.script.run.withSuccessHandler(function (st) { $('stop').disabled = false; if (st && st.exists) showProgress(st); })
      .withFailureHandler(function (err) { $('stop').disabled = false; say('Failed: ' + err.message, 'err'); })
      .stopBulkRegistrants();
  }
  function carryOn() {
    $('carryOn').disabled = true;
    if (!POLL) POLL = setInterval(poll, 4000);
    google.script.run.withSuccessHandler(function (st) { $('carryOn').disabled = false; if (st && st.exists) showProgress(st); })
      .withFailureHandler(function (err) { $('carryOn').disabled = false; say('Failed: ' + err.message, 'err'); poll(); })
      .continueBulkRegistrants();
  }
  function another() {
    // Go back at once and forget the server's copy in the background: the screen
    // must not depend on that call, and one that failed used to leave the button
    // doing nothing at all, silently.
    backToSetup();
    google.script.run.withSuccessHandler(function () {})
      .withFailureHandler(function (err) {
        say('The finished list could not be cleared (' + err.message + '). You can still start a new one; it will show again if this window is reopened.', 'err');
      }).dismissBulkRegistrantsResult();
  }
  function backToSetup() {
    if (POLL) { clearInterval(POLL); POLL = null; }
    // A new list starts empty: the last one's rows, mapping and review would
    // otherwise sit under the setup, ready to be applied a second time.
    RAW = null; PEOPLE = []; ROWS = []; FROM_ROSTER = false; TRIAGE_KEY = '';
    FU_LOADED = false; FU = [];
    $('followup').style.display = 'none';
    $('fuPreviewBox').textContent = ''; fuSay('');
    $('csv').value = '';
    try { $('file').value = ''; } catch (e) {}
    $('review').textContent = '';
    $('columns').textContent = '';
    $('mapping').style.display = 'none';
    $('reviewBox').style.display = 'none';
    LROWS = []; LCHOICE = null;
    $('lunchReview').textContent = '';
    $('lunchReviewBox').style.display = 'none';
    $('progress').style.display = 'none';
    $('setup').style.display = '';
    say('');
    updateCommit();
  }
</script>`;
}
