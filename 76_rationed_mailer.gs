// ============================================================================
// 9f. THE RATIONED MAILER  (one send, one quota, one bad-address rule)
// ============================================================================
//
// Two passes in this workbook send mail to people outside it — the roster
// alerts (section 9d) and the registrant reminders (section 9e) — and they
// each grew the same four pieces of plumbing around MailApp.sendEmail:
// ask what quota is left, add the office's BCC, send, and record it so the
// next hourly sync does not send it again. Two copies of that is two places
// for the same bug, and they had already drifted: one counted a refused
// address against the run, the other retried it once per message.
//
// So the plumbing lives here, once, and NOTHING ELSE DOES. What to say, who
// to say it to, how often, and how many of a scarce hundred messages this
// particular pass may spend are decisions that differ per caller and stay in
// 66 and 70 with the rest of their policy. This file knows only how to put
// one message on the wire without spending somebody else's quota.
//
// ------------------------------------------------------------- THE QUOTA
//
// MailApp allows 100 messages a day on a consumer account and 1500 on
// Workspace. It is a real, shared, daily resource: a message spent here is
// not available to the pass that runs next hour, or to the one that runs
// twenty lines later in the same execution.
//
// BOTH PASSES RUN IN ONE EXECUTION, roster alerts first (see
// syncRegistrationsInternal), so the first one is in a position to take
// everything the second one needed. Two things stop it:
//
//   1. ONE ESTIMATE, SHARED. The remaining quota is read once per execution
//      and decremented as messages go out, so the reminder pass starts from
//      what the alert pass actually left rather than from its own hopeful
//      re-read. Every BCC'd office address is its own message against the same
//      allowance, so a send is counted at one plus however many of them there
//      are, never at one.
//
//   2. EACH CALLER NAMES A FLOOR IT WILL NOT DIG BELOW (`reserve`), and the
//      pass that runs first names a floor high enough to leave the second one
//      a working share — see LEADER_ALERT_QUOTA_RESERVE, which is why it is
//      not the same number as REMINDER_QUOTA_RESERVE. Under both floors sits
//      the handful of messages notifyAdmin() needs.
//
// notifyAdmin() deliberately does NOT come through here. It is one message to
// one address saying something went wrong — quite possibly that mail is over
// quota — and rationing the message that reports the shortage is exactly
// backwards. It is small, it is rare, and it is what the floors are for.
//
// --------------------------------------------------------------- THE PAUSE
//
// One switch on Config stops every message this file would put on the wire —
// Pause_Outbound_Mail, read here and nowhere else, so there is exactly one
// place in the project where "is anybody allowed to hear from us right now?"
// is answered. It is checked after the caller's own duplicate ledger and
// before anything is spent.
//
// A PAUSED MESSAGE IS DROPPED, NOT QUEUED: recordSent() runs for it, so the
// caller's ledger advances and the roster snapshot moves on. That is
// deliberate and it is the whole point — see the banner over
// OUTBOUND_MAIL_PAUSE_OPTIONS in section 1 for the repair this was built for.
// A pause that saved everything up would deliver a week of churn about
// registrations that never really changed, on the day somebody switched it
// off.
//
// A SECOND, SEPARATE HOLD sits beside it: quiet hours (section 9g), which
// stops everything between 5pm and 8am. It is the opposite kind of hold —
// nothing is recorded and the first pass after 8am sends it — and the two
// read in that order, because a message the office has paused is not a
// message anybody is waiting for at eight tomorrow.
//
// ------------------------------------------------------------- WHICH HOLD
//
// FOUR THINGS NOW ANSWER 'held' — the caller's quota reserve, quiet hours,
// a message diverted by notification test mode, and test mode with nowhere to
// divert to — and they clear at three different speeds. A caller that reads
// them all as "try again on the next sync" turns a day-long blocker into
// twenty-odd identical retries, and that is not hypothetical: with test mode
// on over 2026-09-20/21 this workbook filed 25 held-back roster alerts for one
// leader in a day, 21 held-back digests for another, and 21 outright "Service
// invoked too many times for one day: email" failures — because every hourly
// sync rebuilt the same diff, diverted the same copy to the office at the cost
// of a real message, recorded nothing, and came back an hour later to do it
// again.
//
// So a held result also carries `retry`, and the passes in `66` and `70` read
// it. Quiet hours and the per-run cap are 'later' and behave exactly as they
// always did. The day's quota is 'tomorrow'. A diverted rehearsal is
// 'diverted' — the office has seen that message today, and the member is
// still owed it the moment the switch goes off.
//
// notifyAdmin() is not affected, here as everywhere else: the office still
// hears what the workbook did, including how many messages the pause held.
//
// ---------------------------------------------------------- THE OFFICE COPY
//
// HISTORY, AND STILL THE RULE. No caller copies the office on a member's
// message any more — the office reads one line per send in its 10am digest
// (88_office_daily_digest.gs) — but if one ever does again, this is how, and
// the reason below is why it is not a BCC.
//
// A BCC gives the office the message but not a way to talk about it. Reply-all
// on a BCC'd copy goes to the MEMBER — so the one thing the desk actually
// wants to do with a reminder about somebody's appointment ("did anyone call
// her back?") is the one thing that copy makes dangerous.
//
// `officeCopy: true` sends the same office addresses their own message instead:
// the member's copy names the member alone, and a second message goes to the
// office list a moment later, subject prefixed and headed with who received
// the original. Office staff reply-all on that one freely; it cannot reach the
// member, because they were never on it.
//
// It costs exactly what the BCC cost — one message per office address — so a
// caller may switch between the two without touching its reserve. THE PRIMARY
// SEND IS WHAT COUNTS: a forward that fails is logged and nothing more, and
// never turns a delivered message into a 'failed' one, because the person was
// told.
//
// ------------------------------------------------- AN ADDRESS THAT IS REFUSED
//
// When MailApp refuses an address it will refuse it the same way in ten
// seconds and the same way tomorrow, so the second attempt is a wasted
// message off a quota somebody else could have used. A refusal is remembered
// for the rest of the execution and every later message to that address is
// suppressed without a send — which matters most to the reminder pass, where
// one person can be due three messages about two sessions.
//
// It is remembered for the EXECUTION and no longer. A refusal is not proof
// the address is bad — an over-quota send throws too — and a suppression list
// that outlived the run would need a way to forgive an address that was only
// ever the victim of a bad afternoon.
//
// -------------------------------------------------------------- THE LEDGER
//
// A send is recorded only once it is actually away. That is the invariant the
// hourly sync depends on in both directions: a message recorded before it is
// sent is a message nobody ever gets and nothing ever retries, and a message
// sent without being recorded is a message the next sync sends again.
//
// The ledgers THEMSELVES stay with their callers, and there are still two of
// them, under the keys they have always had. They are not the same shape —
// one stores a roster snapshot per program, the other a set of stamps per
// event — and a single writer is no reason to invent a third shape that both
// would have to be migrated into.
//
// ------------------------------------------------------ WHY IT IS NUMBERED 74
//
// Last, like everything else that is behavior only. It defines two constants
// nothing else derives from, reads no other file's constants at load time,
// and its callers reach it through a hoisted function declaration, which
// works whatever order the project's files are evaluated in.
// ============================================================================

/**
 * What to assume is left when MailApp cannot be ASKED what is left.
 *
 * The quota call itself can throw — an authorization scope not yet granted,
 * most often on the very first run after a deploy — and refusing to send
 * anything because we could not ask would turn a permissions hiccup into
 * silence. So it assumes the smaller of the two real allowances, which leaves
 * each caller free to send up to its own per-run cap. A genuinely over-quota
 * send throws on the send instead, which is handled.
 */
const RATIONED_MAIL_ASSUMED_QUOTA = 100;

/** The reason string a suppressed message carries when the refusal is unknown. */
const RATIONED_MAIL_REFUSED_REASON = 'the address was refused earlier in this run';

/** The shared estimate, and the addresses this run has stopped trying. */
let __rationedMailQuota = null;
let __rationedMailRefused = {};

/**
 * How many messages this execution dropped because outbound mail is paused,
 * and whether the office has been told about it yet.
 *
 * Counted rather than merely flagged because "nobody heard from us for a week"
 * has to be answerable afterwards, and told ONCE rather than per message: a
 * paused sync can drop fifty, and fifty identical lines in the digest is not
 * fifty times the information.
 */
let __rationedMailPausedCount = 0;
let __rationedMailPauseReported = false;

/**
 * How many more messages MailApp will accept today, as this execution
 * understands it: read once, then decremented by what actually goes out.
 *
 * Read once rather than per send because every caller in one execution is
 * spending from the same allowance, and because a per-send round trip to ask
 * would cost more than it saves.
 */
function rationedMailRemainingQuota() {
  if (__rationedMailQuota !== null) return __rationedMailQuota;
  try {
    const remaining = MailApp.getRemainingDailyQuota();
    __rationedMailQuota = typeof remaining === 'number'
      ? remaining : RATIONED_MAIL_ASSUMED_QUOTA;
  } catch (err) {
    log(`ℹ️ Could not read the remaining mail quota (${err}) — sending up to the per-run cap anyway.`);
    __rationedMailQuota = RATIONED_MAIL_ASSUMED_QUOTA;
  }
  return __rationedMailQuota;
}

/**
 * Where "no more of this today" is remembered, as one date key per pass.
 *
 * A DAY-LONG HOLD OUTLIVES THE EXECUTION, which is the whole reason this is a
 * Script Property and not one of the module variables above: the blocker is
 * the day's mail allowance, or a rehearsal the office has already read, and
 * the thing that keeps asking is the NEXT hourly sync — a different execution
 * reading the same exhausted day. See WHICH HOLD in this file's banner.
 */
const DAY_LONG_MAIL_HOLD_PROP_KEY = 'DAY_LONG_MAIL_HOLD_V1';

/** The retry answers that no later pass today can improve on. */
const DAY_LONG_MAIL_RETRIES = { tomorrow: true, diverted: true };

/**
 * Is `pass` already held for the rest of today?
 *
 * Fails OPEN on a store it cannot read, like every other switch here: a
 * property that will not load is not a reason to stop sending.
 */
function dayLongMailHoldInEffect(pass) {
  const props = tryGetScriptProperties();
  if (!props) return false;
  try {
    const raw = props.getProperty(DAY_LONG_MAIL_HOLD_PROP_KEY);
    if (!raw) return false;
    return (JSON.parse(raw) || {})[pass] === formatDateKey(new Date());
  } catch (err) {
    return false;
  }
}

/**
 * Remembers that `pass` is done for today, and answers whether this call is
 * the one that set it.
 *
 * The answer is what keeps the office's digest to ONE line: every pass tells
 * the office on the run that stamps the day and says nothing on the twenty
 * after it. Keyed per pass rather than globally because the roster alerts and
 * the registrant reminders spend from the same hundred messages but stop for
 * their own reasons, and one of them hitting its reserve is not a statement
 * about the other.
 */
function recordDayLongMailHold(pass) {
  const props = tryGetScriptProperties();
  if (!props) return false;
  const todayKey = formatDateKey(new Date());
  try {
    const raw = props.getProperty(DAY_LONG_MAIL_HOLD_PROP_KEY);
    const held = raw ? (JSON.parse(raw) || {}) : {};
    if (held[pass] === todayKey) return false;
    // Yesterday's entries are dropped on the way past rather than by a sweep
    // of their own: this object has one key per pass and is rewritten here.
    Object.keys(held).forEach(key => { if (held[key] !== todayKey) delete held[key]; });
    held[pass] = todayKey;
    props.setProperty(DAY_LONG_MAIL_HOLD_PROP_KEY, JSON.stringify(held));
    return true;
  } catch (err) {
    return false;
  }
}

/**
 * Does this outcome mean "and not again today"?
 *
 * Read off `retry` rather than off `status`, because all four holds share one
 * status on purpose — see the note beside the diverted return for why a new
 * status would have fallen through every caller's branches.
 */
function mailHoldLastsAllDay(outcome) {
  return !!(outcome && outcome.status === 'held' && DAY_LONG_MAIL_RETRIES[outcome.retry]);
}

/**
 * Forgets the shared estimate and the refused addresses.
 *
 * For a test, and for the menu entries that run a pass by hand: those are
 * separate executions in production, but nothing stops two of them sharing
 * one in a script that calls both.
 */
function resetRationedMailState() {
  __rationedMailQuota = null;
  __rationedMailRefused = {};
  __rationedMailPausedCount = 0;
  __rationedMailPauseReported = false;
}

/** How many messages this execution has dropped to the pause. For the tests and the log. */
function rationedMailPausedCount() {
  return __rationedMailPausedCount;
}

/**
 * Is the switch on, and count this message against it.
 *
 * Wrapped rather than called inline so the read can never throw into the
 * middle of a send: a Config tab that cannot be read is not a reason to hold
 * mail — see DEFAULT_OUTBOUND_MAIL_PAUSED.
 */
function rationedMailIsPaused() {
  try {
    return isOutboundMailPaused();
  } catch (err) {
    log(`\u2139\ufe0f Could not read the outbound-mail pause (${err}) \u2014 sending.`);
    return false;
  }
}

/**
 * The `bcc` a caller handed over, as a list this can actually send and count:
 * an array or a comma-separated string in, deduped lowercase addresses out.
 *
 * Anything with no "@" in it is dropped rather than sent to — a typo'd office
 * address would otherwise cost a message per send to be told no, and the
 * refusal would be remembered against a name nobody meant to use.
 */
function normalizeBccList(bcc) {
  const raw = Array.isArray(bcc) ? bcc : String(bcc === null || bcc === undefined ? '' : bcc).split(',');
  const seen = {};
  const list = [];
  raw.forEach(entry => {
    const address = String(entry || '').trim().toLowerCase();
    if (address.indexOf('@') <= 0 || seen[address]) return;
    seen[address] = true;
    list.push(address);
  });
  return list;
}

/**
 * Sends one message, if the day's quota can afford it and the address has not
 * already been refused this run.
 *
 * `request` is:
 *   to           the recipient. Required.
 *   subject      }
 *   body         } plain text — see buildRegistrantReminderBody() for why.
 *   reserve      the floor this caller will not dig the day's quota below.
 *   bcc          who else is copied on this one: an array of addresses, a
 *                comma-separated string, or nothing at all for a message to
 *                `to` alone. The CALLER resolves it, and NO CALLER PASSES ONE
 *                any more: the office is told about these sends in its daily
 *                digest instead (88), which is why a reminder now costs one
 *                message against the quota rather than one plus the size of
 *                the office table. Kept because "copy somebody on this" is a
 *                property of a message rather than of the passes that happen
 *                to exist today. BCC and not CC, because these messages tell
 *                one person about their own registration and a visible second
 *                address invites a reply-all thread nobody wants.
 *   officeCopy   true to send `bcc` its copy as a SEPARATE forwarded message
 *                rather than as a BCC line on this one. Same addresses, same
 *                cost, different envelope — see THE OFFICE COPY above. Unused
 *                while nothing passes a `bcc`, and kept for the same reason:
 *                it is the correct shape for a copy, and rediscovering it is
 *                more expensive than keeping it.
 *   alreadySent  optional () => boolean: the caller's ledger, consulted before
 *                the send. A caller may well have checked it already; this is
 *                the check that is guaranteed to have run.
 *   recordSent   optional () => void: called ONLY after the message is away.
 *   htmlBody     optional: an HTML version of `body`, for a reader on a phone.
 *   attachments  optional: blobs to attach (99zzq's contacts file).
 *
 * Returns { status, cost, error } where status is one of:
 *   'sent'        it went. `cost` is what it took off the quota.
 *   'duplicate'   alreadySent() said this one has already gone. Nothing spent.
 *   'held'        sending it would have crossed the caller's reserve, or it
 *                 is quiet hours (section 9g) and nothing leaves the workbook
 *                 between 5pm and 8am, or notification test mode diverted it
 *                 to the office. Nothing recorded: the message is still owed.
 *
 *                 `retry` SAYS WHICH, because those do not clear at the same
 *                 speed and a caller that treats them alike is the loop this
 *                 field exists to stop — see WHICH HOLD below. It is 'later'
 *                 (the next pass may well succeed), 'tomorrow' (the day's
 *                 quota is spent and no pass today can do anything about it)
 *                 or 'diverted' (a rehearsal copy went to the office and cost
 *                 a real message; there is nothing more to learn from sending
 *                 the same one again this hour).
 *   'paused'      outbound mail is paused on the Config tab. Nothing spent,
 *                 and the message is DROPPED: recordSent() is called, so the
 *                 caller's ledger advances and nothing is delivered late when
 *                 the pause is lifted.
 *   'suppressed'  this address was refused earlier in this run.
 *   'failed'      MailApp refused it, `error` says how. The address is
 *                 suppressed for the rest of the run.
 *
 * Never throws: every caller is a pass that rides the hourly sync, and a mail
 * problem must not be able to fail a run that imported every registration
 * correctly. The caller decides what a status other than 'sent' means for its
 * own bookkeeping — which is why nothing here writes a ledger entry, logs a
 * warning, or notes anything for the admin on a message that did not go.
 */
function sendRationedEmail(request) {
  const req = request || {};
  const result = { status: 'failed', cost: 0, error: null, retry: '' };

  const to = String(req.to === null || req.to === undefined ? '' : req.to).trim();
  if (!to) {
    result.error = 'no address to send to';
    return result;
  }

  if (typeof req.alreadySent === 'function' && req.alreadySent()) {
    result.status = 'duplicate';
    return result;
  }

  // ------------------------------------------------------- THE PAUSE
  //
  // After the duplicate check and before everything else: a message the
  // caller's ledger has already accounted for is not a message this dropped.
  //
  // recordSent() IS CALLED, which is the whole design of this switch and the
  // one line to read twice. The ledger advances and the roster snapshot moves
  // on exactly as if the message had gone, so a pause DISCARDS what would
  // have been said rather than saving it up — see the banner over
  // OUTBOUND_MAIL_PAUSE_OPTIONS. Releasing the switch must not deliver a week
  // of churn about registrations that were only ever repaired.
  if (rationedMailIsPaused()) {
    __rationedMailPausedCount++;
    result.status = 'paused';
    result.error = 'mail to members and leaders is paused on the Config tab';
    log(`\u23f8\ufe0f Held (mail paused): "${req.subject || ''}" to ${to}.`);
    if (!__rationedMailPauseReported) {
      __rationedMailPauseReported = true;
      noteForAdmin('Mail to members and leaders is paused',
        `Nothing is being sent outside the office, and held messages are DROPPED rather than saved up. ` +
        `Set Pause_Outbound_Mail back to "No" on the Config tab (${CONFIG_LAYOUT.OUTBOUND_MAIL.title}) ` +
        `to resume. This run held at least one message; the log lists every one.`);
    }
    if (typeof req.recordSent === 'function') req.recordSent();
    return result;
  }

  // ------------------------------------------- NOTIFICATION TEST MODE
  //
  // AFTER THE PAUSE (a workbook that is sending nothing at all has nothing to
  // rehearse) AND BEFORE QUIET HOURS, deliberately: quiet hours exist so a
  // member is not written to at 6am, and the diverted copy goes to the office
  // that asked for it. Holding a rehearsal until 8am is a rehearsal nobody
  // sees.
  //
  // recordSent() IS NOT CALLED — the one line that separates this from the
  // pause above. A diverted message is still owed, so turning the switch off
  // gives the member the reminder they were always going to get. See 99i for
  // why that is also what makes this capped.
  if (isNotificationTestMode()) {
    const diverted = divertNotificationForTest(req);
    if (!diverted) {
      // Nothing went out at all — no office addresses, or this run's diversion
      // cap. The next pass may well find room, so this one is 'later'.
      result.status = 'held';
      result.retry = 'later';
      result.error = 'notification test mode (nothing sent)';
      return result;
    }
    try {
      MailApp.sendEmail(diverted);
    } catch (err) {
      __rationedMailRefused[diverted.to.toLowerCase()] = String(err) || RATIONED_MAIL_REFUSED_REASON;
      result.error = err;
      return result;
    }
    __rationedMailQuota = Math.max(0, rationedMailRemainingQuota() - 1);
    // 'held', NOT a status of its own, and that is the interesting decision.
    // Every caller of this function already knows what held means — not sent,
    // not recorded, tried again next pass — which is exactly what a diverted
    // message is. A new status would fall through all three branches in `66`
    // and `70` into their "could not send" log line, so a mode whose whole
    // promise is that nothing went wrong would print a warning per message.
    result.status = 'held';
    result.retry = 'diverted';
    result.cost = 1;
    result.error = 'notification test mode — a copy went to the office instead';
    log(`🧪 Diverted to the office instead of ${to}: "${req.subject || ''}".`);
    return result;
  }

  // ------------------------------------------------- QUIET HOURS
  //
  // HELD, NOT DROPPED, which is the one line that separates this from the
  // pause above: recordSent() is NOT called, so the caller's ledger stays put
  // and the first pass after 8am sends this. See section 9g.
  if (isWithinMailQuietHours()) {
    result.status = 'held';
    // The one hold that really does clear on its own, and soon: 8am.
    result.retry = 'later';
    result.error = mailQuietHoursReason();
    log(`\ud83c\udf19 Held (quiet hours): "${req.subject || ''}" to ${to}.`);
    return result;
  }

  const refusedKey = to.toLowerCase();
  if (__rationedMailRefused[refusedKey]) {
    result.status = 'suppressed';
    result.error = __rationedMailRefused[refusedKey];
    return result;
  }

  const bccList = normalizeBccList(req.bcc);
  // EACH BCC'd recipient costs its own message against the same daily quota
  // this is rationing, so they are counted rather than treated as free — a
  // three-name office list makes every send cost four, and a pass that ignored
  // that would spend four times its share of a hundred.
  const cost = 1 + bccList.length;
  const reserve = Number(req.reserve) || 0;
  if (rationedMailRemainingQuota() - cost < reserve) {
    result.status = 'held';
    // A DAY's allowance. No later pass today can change this answer, which is
    // why it is told apart from the two above — see WHICH HOLD.
    result.retry = 'tomorrow';
    result.error = 'the daily mail quota';
    return result;
  }

  const options = {
    to,
    subject: String(req.subject === null || req.subject === undefined ? '' : req.subject),
    body: String(req.body === null || req.body === undefined ? '' : req.body),
    // The sending account is unmonitored: a member who hits Reply must reach
    // a person. See MAIL_REPLY_TO (04).
    replyTo: MAIL_REPLY_TO,
    name: MAIL_SENDER_NAME
  };
  // OPTIONAL, and only for a caller that needs them (the shared-waitlist
  // digest, 99zzq: large type on a phone and a contacts file). Added to the
  // envelope only when given, so every other caller's message is unchanged.
  if (req.htmlBody) options.htmlBody = String(req.htmlBody);
  if (req.attachments && req.attachments.length) options.attachments = req.attachments;
  const forwardToOffice = !!req.officeCopy && bccList.length > 0;
  if (bccList.length > 0 && !forwardToOffice) options.bcc = bccList.join(',');

  try {
    sendMemberMail_(options);
  } catch (err) {
    // Not counted against the quota: a message MailApp would not take is a
    // message it did not send. Remembered, so the next one to this address
    // costs nothing at all.
    __rationedMailRefused[refusedKey] = String(err) || RATIONED_MAIL_REFUSED_REASON;
    result.error = err;
    return result;
  }

  if (forwardToOffice) sendOfficeCopy_(options, bccList, req.describeRecipient);

  __rationedMailQuota = Math.max(0, rationedMailRemainingQuota() - cost);
  result.status = 'sent';
  result.cost = cost;
  // AFTER the send and not before: a ledger entry written first is a message
  // nobody receives and nothing retries.
  if (typeof req.recordSent === 'function') req.recordSent();
  return result;
}

/** Memo: null = not asked yet, then true/false for this execution. */
let __memberFromAliasUsable = null;

/**
 * Can this execution send "from" MAIL_FROM_ADDRESS? Only if GmailApp exists
 * and lists it among the account's verified aliases. Asked once; any failure
 * (scope not granted yet, no alias) answers false and mail goes out as before.
 */
function memberFromAliasUsable_() {
  if (__memberFromAliasUsable !== null) return __memberFromAliasUsable;
  let usable = false;
  try {
    const from = String(typeof MAIL_FROM_ADDRESS === 'string' ? MAIL_FROM_ADDRESS : '').trim().toLowerCase();
    if (from && typeof GmailApp !== 'undefined') {
      usable = (GmailApp.getAliases() || []).some(a => String(a).toLowerCase() === from);
      if (!usable) log(`ℹ️ ${MAIL_FROM_ADDRESS} is not a "Send mail as" alias on the sending account — member mail goes out from the account itself.`);
    }
  } catch (err) {
    log(`ℹ️ Could not check Gmail aliases (${err}) — member mail goes out from the account itself.`);
  }
  __memberFromAliasUsable = usable;
  return usable;
}

/**
 * Puts one member-facing message on the wire: from MAIL_FROM_ADDRESS when the
 * alias is usable, else MailApp as always. A GmailApp failure falls back to
 * MailApp for the same message, so a bad alias can never silence mail.
 */
function sendMemberMail_(options) {
  if (memberFromAliasUsable_()) {
    try {
      const extra = { from: MAIL_FROM_ADDRESS, replyTo: options.replyTo, name: options.name };
      if (options.bcc) extra.bcc = options.bcc;
      if (options.htmlBody) extra.htmlBody = options.htmlBody;
      if (options.attachments) extra.attachments = options.attachments;
      GmailApp.sendEmail(options.to, options.subject, options.body, extra);
      return;
    } catch (err) {
      log(`⚠️ Sending from ${MAIL_FROM_ADDRESS} failed (${err}) — sending from the account itself.`);
      __memberFromAliasUsable = false;
    }
  }
  MailApp.sendEmail(options);
}

/** What marks an office copy in a subject line. Kept short: it is read in a list. */
const OFFICE_COPY_SUBJECT_PREFIX = '[Office copy] ';

/**
 * The office's own copy of a message that has just gone to somebody outside
 * the organization. See THE OFFICE COPY in this file's banner for why this is
 * a separate message and not a BCC line.
 *
 * NEVER THROWS, and its cost is already accounted for by the caller: the
 * message it copies is away, the quota was checked against both, and a failed
 * forward must not turn a delivered reminder into a failure the next sync
 * sends again.
 */
function sendOfficeCopy_(sentOptions, officeAddresses, describeRecipient) {
  try {
    MailApp.sendEmail({
      to: officeAddresses.join(','),
      subject: `${OFFICE_COPY_SUBJECT_PREFIX}${sentOptions.subject}`,
      body: `${describeRecipient || `Sent to ${sentOptions.to}`}.\n` +
        `Replies to this copy stay in the office — ${sentOptions.to} is not on it.\n\n` +
        `${'-'.repeat(60)}\n\n${sentOptions.body}`
    });
  } catch (err) {
    log(`\u26a0\ufe0f Could not send the office copy of "${sentOptions.subject}" ` +
      `to ${officeAddresses.join(', ')} (${err}).`);
  }
}
