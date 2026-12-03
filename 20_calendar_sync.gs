// ============================================================================
// 4. CALENDAR SYNC & FORM GENERATION  (syncCalendars)
// ============================================================================

/**
 * The window every calendar is read over.
 *
 * `ordinaryEnd` is the horizon this sync has always had: SYNC_LOOKAHEAD_DAYS
 * out, rounded to the end of whatever month that lands in. `end` is the same
 * date OR the end of an appointment form's rolling window, whichever is later
 * — see assistanceFormWindow() (94). The two are not always the same: read on
 * the 1st of a 31-day month, sixty days out stops at the end of NEXT month,
 * which is a month short of what an appointment form is meant to be offering.
 *
 * WHY BOTH ARE RETURNED. Reading further is not the same as promising more.
 * Whether an event is an appointment event cannot be known until it has been
 * read, so the read has to reach far enough for the ones that are — and every
 * ordinary program in that extra reach is then trimmed back to `ordinaryEnd`
 * by trimGroupsToFormWindows() (94). Without that trim, extending this window
 * would quietly move the horizon for the whole workbook: a month of session
 * rows, and a month of forms, appearing earlier than they ever have.
 */
function computeSyncDateRange() {
  const today = new Date();
  const target = new Date(today);
  target.setDate(target.getDate() + SYNC_LOOKAHEAD_DAYS);

  const start = new Date(today.getFullYear(), today.getMonth(), 1, 0, 0, 0);
  const ordinaryEnd = new Date(target.getFullYear(), target.getMonth() + 1, 0, 23, 59, 59);
  const assistanceEnd = assistanceFormWindow(today).end;
  const end = assistanceEnd > ordinaryEnd ? assistanceEnd : ordinaryEnd;
  return { start, end, ordinaryEnd };
}

/** A leading "*" on the title marks an event TENTATIVE — see parseEventTitle(). */
const TENTATIVE_TITLE_PREFIX = '*';

/**
 * A leading "No" says the same thing in words. Staff write "No Yoga" on the
 * calendar to say a session is off, which is exactly the "*Yoga" case wearing
 * a word instead of a symbol — so it is read as the same mark and stripped the
 * same way, leaving cleanTitle (and therefore the event ID) untouched.
 *
 * The WORD BOUNDARY is the whole care here: "November Social" and "Noon
 * Concert" are programs, not cancellations, so "No" only counts when what
 * follows it is a space or punctuation and there is a title left afterwards.
 * A hyphen alone does NOT count: "No-Show Clinic" is a program, so the boundary
 * has to include a space or a colon somewhere ("No - Yoga" and "No: Yoga" are
 * both somebody cancelling).
 */
const TENTATIVE_TITLE_WORD_REGEX = /^no(?=[\s:–—-]*[\s:])[\s:–—-]+/i;

/** Every bracketed group in a string: "[Cap: 12] [Grouped]" and "[Cap: 12, Grouped]" both work. */
const BRACKET_GROUP_REGEX = /\[([^\]]*)\]/g;

/**
 * Every tag/setting this system recognizes, as patterns that can be REMOVED
 * from a bracket's text. Used only by isTagOnlyBracket() — the parser proper
 * still reads each setting with its own regex above.
 *
 * Order matters only in that a longer form must be stripped before a shorter
 * one it contains ("Max Per Month: 1" before "Monthly" would match nothing,
 * but "Cap: 12" must go before a bare number could confuse anything).
 */
defineLazyGlobal_('RECOGNIZED_TAG_PATTERNS', () => ([
  // First: "[Join: Book Club]" is wholly a tag, title and all (99zzo).
  JOIN_WORDS_REGEX,
  /Cap:\s*\d+/i,
  /Max\s*Per\s*Month:\s*\d+/i,
  /Slots?:\s*\d+/i,
  SHARED_LOCATION_WORDS_REGEX,
  CLUB_WORDS_REGEX,
  NO_REGISTRATION_WORDS_REGEX,
  WAITLIST_ONLY_WORDS_REGEX,
  ASSISTANCE_WORDS_REGEX,
  SIGNING_WORDS_REGEX,
  /\b(Grouped|Fixed)\b/i,
  /\b(Monthly|Regular)\b/i
]));

/**
 * Is this bracket's contents ENTIRELY tags this system understands?
 *
 * WHY THIS EXISTS. Every tag used to be detected by testing its regex against
 * the whole bracket, so a bracket only had to CONTAIN one of these words to
 * switch the setting on. The words are ordinary English — Club, Combined,
 * Shared, Regular, Appointments, Drop-In — and staff are explicitly told to
 * put clarifying notes in the event description. The two instructions
 * collided, silently and in the worst direction:
 *
 *   "[Film Club selection: Casablanca]"   -> gave the program a standing
 *                                            club roster
 *   "[Drop-in welcome]"                   -> deleted its registration form
 *   "[Combined with the JCC]"             -> pooled it onto one form with
 *                                            every other location
 *   "[Call the office for an appointment]"-> turned it into 30-minute
 *                                            appointment slots
 *
 * None of those announced themselves; the file's own comment promised the
 * opposite ("unrecognized bracket contents are ignored"). This is what makes
 * that promise true.
 *
 * THE RULE: strip every recognized tag out of the text. If what is left is
 * nothing but separators, the bracket was a tag list and is honoured. If any
 * real words survive, it was a sentence and the WHOLE bracket is left alone —
 * including the tag-looking word inside it, because "Film Club selection" is
 * not a request for a club roster and honouring half of it is worse than
 * honouring none.
 *
 * Whole-bracket, not per-word: that is what keeps "[Cap: 12, Grouped]" and
 * "[Cap: 12 Grouped]" both working while rejecting the prose above.
 */
/**
 * WHAT THIS SCRIPT WROTE IS NOT WHAT COMES BACK OUT — the same fact the
 * registration-notice patterns are built around (see
 * REGISTRATION_NOTICE_STAMP), applied to the brackets.
 *
 * Google Calendar re-encodes a description whenever anybody edits the event in
 * the web UI. A tag this script wrote as "[Personalized Assistance]" comes back
 * as "[Personalized&nbsp;Assistance]", sometimes wrapped in <div> or with a
 * stray <br> in it. `\s+` does not match "&nbsp;", so the bracket stopped
 * matching ASSISTANCE_WORDS_REGEX, isTagOnlyBracket() read it as prose, and the
 * tag disappeared — from a description that still SAYS the tag when you look at
 * the event. The failure is invisible in the place a person would go to check.
 *
 * So every read of a bracket's contents goes through here first: entities back
 * to the characters they stand for, tags out, whitespace collapsed. Reading
 * only — setFlagBracketInDescription() still writes back whatever shape the
 * description is already in.
 */
function normalizeBracketContent(content) {
  return String(content || '')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;|&#0*160;|&#x0*a0;/gi, ' ')
    .replace(/\u00a0/g, ' ')
    .replace(/&amp;|&#0*38;|&#x0*26;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

function isTagOnlyBracket(content) {
  let remaining = normalizeBracketContent(content);
  if (!remaining.trim()) return false;
  RECOGNIZED_TAG_PATTERNS.forEach(pattern => {
    // A fresh non-global copy: several of these constants are shared, and a
    // /g cursor left behind by another caller would skip matches here.
    const scan = new RegExp(pattern.source, 'gi');
    remaining = remaining.replace(scan, ' ');
  });
  // Separators are all that may be left: commas, semicolons, slashes, plus
  // signs, dashes and whitespace are how people join tags together.
  return !/[^\s,;/+&|-]/.test(remaining);
}

/**
 * Pulls the settings this system understands out of any bracketed groups
 * in a blob of text:
 *   [Cap: 12]            -> capacity 12
 *   [Grouped]            -> one form for the whole series (see EVENT_TYPES)
 *   [Regular]            -> one form per calendar month (the default anyway)
 *   [Cap: 12, Grouped]   -> both, one bracket
 *   [All Locations]      -> this event's sessions pool with the same-titled
 *                           sessions on every other calendar, onto ONE form
 *                           (see SHARED_LOCATION_SCOPE). Also spelled
 *                           [Shared] / [All Sites] / [Combined] / [Multi-Site].
 *   [Club]               -> this program keeps a standing membership; people
 *                           sign up once and stay signed up (see CLUB_TAG).
 *                           Composes with all of the above:
 *                           [Club, Grouped], [Club, Cap: 12, All Locations]…
 *
 * [Fixed] is still read as [Grouped] and [Monthly] as [Regular], so
 * descriptions written before the rename keep working untouched — there is
 * nothing to go back and edit.
 *
 * Unrecognized bracket contents are ignored, so people can bracket other
 * notes in a description without confusing anything.
 */
function parseSettingsBrackets(text) {
  const raw = String(text || '');
  let capacity = 0;
  let isFixed = false;
  let isShared = false;
  let isClub = false;
  let noRegistration = false;
  // A statement about THIS EVENT only — see WAITLIST_ONLY_TAG. Everything else
  // parsed here is folded up to the program or the group by the caller; this
  // one deliberately is not.
  let waitlistOnly = false;
  let isAssistance = false;
  // [Signing] — read here, ACTED ON by parseEventTitle() only (see SIGNING_TAG).
  // Not sawAny: in a title it is the supported place, not a legacy bracket.
  let isSigning = false;
  // 0 = "not stated"; the caller falls back to APPOINTMENT_SLOT_MINUTES.
  let slotMinutes = 0;
  // 0 = "no limit". See ASSISTANCE_TAG — Gerry will not see the same person
  // twice in a month, and that is a fact about the program, not about a form.
  let maxPerMonth = 0;
  let sawAny = false;
  // '' | 'Grouped' | 'Regular' — what the text SAYS about grouping, as opposed
  // to what isFixed resolves to. The difference matters only to
  // resolveEventSettings(), and only for the one setting that has a spelling
  // for "off": an explicit [Regular] has to be able to override a legacy
  // [Grouped] left behind in the title, and `isFixed === false` cannot tell
  // "it says Regular" apart from "it says nothing".
  let explicitGrouping = '';

  BRACKET_GROUP_REGEX.lastIndex = 0; // the /g regex is module-level; never trust its cursor
  let match;
  while ((match = BRACKET_GROUP_REGEX.exec(raw)) !== null) {
    const rawContent = match[1] || '';
    // "[Week 3 of 8]" is written onto a grouped program's titles by 99zzj. It
    // is neither a tag nor a note anybody typed, so it is skipped without the
    // log line below, which would otherwise print for every labelled event.
    if (isSeriesWeekLabelBracket(rawContent)) continue;
    // "[Join: Book Club]" names a program; its title must not be read for
    // tags ("Club" would make this a club). parseJoinBracket() (99zzo) reads it.
    if (JOIN_BRACKET_REGEX.test(normalizeBracketContent(rawContent))) continue;
    // A BRACKET IS EITHER ALL TAGS OR ALL PROSE — see isTagOnlyBracket(). Staff
    // are told to put clarifying notes in the description, and a note that
    // happens to contain one of these words ("[Film Club selection:
    // Casablanca]", "[Drop-in welcome]", "[Combined with the JCC]") must not
    // reconfigure the program behind their back.
    if (!isTagOnlyBracket(rawContent)) {
      log(`ℹ️ Ignoring "[${rawContent}]" — it reads as a note, not a tag. A bracket only sets something ` +
        `when the WHOLE bracket is tags (e.g. "[Club]", "[Cap: 12, Grouped]"); anything else is left alone.`);
      continue;
    }
    // Read from the NORMALIZED text, matching the test just made of it: a
    // description that has been edited in the Calendar web UI comes back with
    // "&nbsp;" where this script wrote a space, and every regex below wants
    // \s — see normalizeBracketContent().
    const content = normalizeBracketContent(rawContent);
    const capMatch = /Cap:\s*(\d+)/i.exec(content);
    if (capMatch) { capacity = parseInt(capMatch[1], 10); sawAny = true; }
    // The WHERE half of grouping, orthogonal to Grouped/Regular above — see
    // SHARED_LOCATION_SCOPE.
    if (SHARED_LOCATION_WORDS_REGEX.test(content)) { isShared = true; sawAny = true; }
    // Orthogonal to BOTH of the above — see CLUB_TAG. Read from the same
    // bracket or its own, so [Club, Grouped] and [Club] [Grouped] both work.
    if (CLUB_WORDS_REGEX.test(content)) { isClub = true; sawAny = true; }
    // Orthogonal to everything above, and the one that overrides them all —
    // see NO_REGISTRATION_TAG. There is no form to group, cap or share.
    if (NO_REGISTRATION_WORDS_REGEX.test(content)) { noRegistration = true; sawAny = true; }
    // Orthogonal to all of them, and the only tag here that is about one DATE
    // rather than about the program — see WAITLIST_ONLY_TAG. It composes with
    // [Cap: N] by overruling it in one direction only: a session forced to the
    // waitlist takes nobody new whatever its cap says, and a session at its cap
    // is on the waitlist whether or not this is ticked.
    if (WAITLIST_ONLY_WORDS_REGEX.test(content)) { waitlistOnly = true; sawAny = true; }
    // Orthogonal to everything above except [No Registration] — see
    // ASSISTANCE_TAG. Read BEFORE the slot length, because "[Slots: 20]" on
    // its own is a statement about appointments and therefore says the
    // program is one, whether or not the word was typed.
    if (ASSISTANCE_WORDS_REGEX.test(content)) { isAssistance = true; sawAny = true; }
    if (SIGNING_WORDS_REGEX.test(content)) isSigning = true;
    const slotMatch = /Slots?:\s*(\d+)/i.exec(content);
    if (slotMatch) {
      const minutes = parseInt(slotMatch[1], 10);
      sawAny = true;
      isAssistance = true;
      // Out-of-range is a typo ("[Slots: 3]" for a three-o-clock start), and
      // silently honoring it would cut an afternoon into a hundred pieces.
      if (minutes >= MIN_APPOINTMENT_SLOT_MINUTES && minutes <= MAX_APPOINTMENT_SLOT_MINUTES) {
        slotMinutes = minutes;
      } else {
        log(`⚠️ Ignoring "[Slots: ${minutes}]" — an appointment must be between ` +
          `${MIN_APPOINTMENT_SLOT_MINUTES} and ${MAX_APPOINTMENT_SLOT_MINUTES} minutes. ` +
          `Using ${APPOINTMENT_SLOT_MINUTES}.`);
      }
    }
    const perMonthMatch = /Max\s*Per\s*Month:\s*(\d+)/i.exec(content);
    if (perMonthMatch) { maxPerMonth = parseInt(perMonthMatch[1], 10); sawAny = true; }
    // "Grouped" is the current word, "Fixed" the one it replaced — both mean
    // "one form for the whole series." An explicit [Regular]/[Monthly] is
    // recognized too, purely so it counts as sawAny (a deliberate statement
    // of the default) rather than reading as an unrecognized note.
    if (/\b(Grouped|Fixed)\b/i.test(content)) { isFixed = true; sawAny = true; explicitGrouping = EVENT_TYPES.GROUPED; }
    if (/\b(Monthly|Regular)\b/i.test(content)) {
      sawAny = true;
      // Only when nothing has already said Grouped: "[Grouped] [Regular]" on
      // one event is a contradiction, and the more specific instruction
      // (share one form) is the safer reading of it.
      if (!explicitGrouping) explicitGrouping = EVENT_TYPES.REGULAR;
    }
  }
  return { capacity, isFixed, isShared, isClub, noRegistration, waitlistOnly, isAssistance,
    slotMinutes, maxPerMonth, sawAny, explicitGrouping, isSigning };
}

/**
 * Parses event titles. The title is now just the program name, optionally
 * prefixed with "*" — or with the word "No", which means the same thing:
 *   "Yoga Basics"    -> a program
 *   "*Yoga Basics"   -> the same program, TENTATIVE (see below)
 *   "No Yoga Basics" -> the same program, TENTATIVE (same mark, in words)
 *
 * BOTH capacity and Grouped-vs-Regular now live in the event DESCRIPTION —
 * see parseSettingsBrackets() / resolveEventSettings(). The title is what
 * attendees read on a shared calendar, and "[Cap: 12, Fixed]" there is
 * internal scheduling jargon. Brackets left in a title are still read as a
 * legacy fallback (and logged) so existing calendars don't silently lose
 * their capacity, but they're stripped from cleanTitle either way.
 *
 * A title beginning with "*" — or with the word "No" — marks the event
 * TENTATIVE: it is skipped
 * entirely by the form/registry pipeline until the asterisk is removed
 * (see syncCalendarsInternal()). The asterisk is stripped from cleanTitle,
 * which matters a lot — computeEventId() keys off cleanTitle, so an event's
 * ID is IDENTICAL before and after it is confirmed. Un-asterisking is
 * therefore just "a new event appears," with no ID churn.
 */
function parseEventTitle(title, description) {
  let raw = String(title || '').trim();
  if (!raw) return null;

  // Both marks, in any order and any number: "* No Yoga" is somebody saying it
  // twice, not a program called "No Yoga". The word form only strips when
  // something is LEFT afterwards — an event actually titled "No" is a title.
  let isTentative = false;
  for (;;) {
    if (raw.charAt(0) === TENTATIVE_TITLE_PREFIX) {
      isTentative = true;
      raw = raw.substring(1).trim();
      continue;
    }
    const withoutWord = raw.replace(TENTATIVE_TITLE_WORD_REGEX, '').trim();
    if (withoutWord && withoutWord !== raw) {
      isTentative = true;
      raw = withoutWord;
      continue;
    }
    break;
  }
  if (!raw) return null;

  // "CANCELLED DUE TO ILLNESS: Memoir Writing" is how staff call a date off
  // (99zzc). It is a STATUS of this session, not part of the program's name,
  // so it comes off before the title becomes an identity: the date keeps its
  // Event_ID, its row and its registrants, and is marked cancelled instead
  // (99zzk) rather than read as a deleted date beside a new program.
  const withoutStatus = stripProgramStatusPrefix(raw);
  const isCancelled = withoutStatus !== raw;
  raw = withoutStatus;

  const legacy = parseSettingsBrackets(raw);
  // Strip every bracketed group, wherever it sits, so the clean title is
  // stable no matter how someone spaced things out.
  const typedTitle = raw.replace(BRACKET_GROUP_REGEX, ' ').replace(/\s+/g, ' ').trim();
  if (!typedTitle) return null;
  // "Line Dancing w/ IBX", "w/IBX" and "with IBX" are one program typed three
  // ways; they all come out as ONE spelling here, so Event_ID, the group key
  // and every reader downstream agree without each having to fold titles.
  // [Signing] in the title files the event as "<title> Signing" — its own
  // session and Event_ID, linked to the program of the typed title (SIGNING_TAG).
  // An event already TITLED "… Signing" needs no tag to keep its rows: the
  // same canonical spelling comes back either way.
  const isSigning = !!legacy.isSigning;
  // [Join: Title (@ Building)] in the title, else the description (99zzo):
  // file this event under that program instead of under its own title.
  const join = parseJoinBracket(raw) || parseJoinBracket(description);
  const ownTitle = join ? join.title : typedTitle;
  const cleanTitle = canonicalEventTitle_(isSigning ? signingSessionTitle(ownTitle) : ownTitle);

  return {
    cleanTitle,
    joinTitle: join ? join.title : '',
    joinCalendarId: join ? join.calendarId : null,
    joinExplicitRegular: !!join &&
      parseSettingsBrackets(description).explicitGrouping === EVENT_TYPES.REGULAR,
    isSigning,
    signingParentTitle: isSigning ? typedTitle : '',
    isTentative,
    isCancelled,
    legacyCapacity: legacy.capacity,
    legacyIsFixed: legacy.isFixed,
    legacyIsShared: legacy.isShared,
    legacyIsClub: legacy.isClub,
    legacyNoRegistration: legacy.noRegistration || isSigning,
    legacyWaitlistOnly: legacy.waitlistOnly,
    legacyIsAssistance: legacy.isAssistance && !isSigning,
    legacySlotMinutes: isSigning ? 0 : legacy.slotMinutes,
    legacyMaxPerMonth: legacy.maxPerMonth,
    hasLegacyBrackets: legacy.sawAny
  };
}

/**
 * A calendar title worn down to what spellings of ONE program have in common:
 * case, accents, spacing and punctuation, plus the common abbreviations —
 * `w/` and `w/o`, `&`, `St`, and weekday short forms (`Mon`, `Tues`, `Sat.`).
 * Returns '' for an empty title.
 *
 * WHY. Event_ID and the group key are built from the title, so "Line Dancing
 * w/ IBX", "Line Dancing w/IBX" and "Line Dancing with IBX" were three
 * programs: three forms, three rosters, three rows on every dashboard.
 *
 * WHAT IT DOES NOT DO is guess at resemblance. "Chair Yoga" and "Chair Yoga
 * (Beginner)" keep different keys, as `programTitleMatchKey` (53) insists; only
 * a difference of spacing, punctuation or one of the listed abbreviations is
 * ignored. The lists are deliberately short — an abbreviation is added here
 * only when two spellings of it are certain to be one title.
 */
const TITLE_WORD_EXPANSIONS = {
  st: 'saint',
  mon: 'monday', tue: 'tuesday', tues: 'tuesday', wed: 'wednesday',
  thu: 'thursday', thur: 'thursday', thurs: 'thursday', fri: 'friday'
};

function foldTitleAbbreviations_(value) {
  let text = String(value || '');
  if (text.normalize) text = text.normalize('NFD').replace(/[̀-ͯ]/g, '');
  text = text.toLowerCase();
  text = text.replace(/\bw\s*\/\s*o\b/g, ' without ').replace(/\bw\s*\/\s*/g, ' with ');
  text = text.replace(/&/g, ' and ');
  // "Sat" and "Sun" are also words ("Sun Salutations"), so only the dotted
  // abbreviation is read as a day.
  text = text.replace(/\bsat\./g, ' saturday ').replace(/\bsun\./g, ' sunday ');
  return text.replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean)
    .map(word => (TITLE_WORD_EXPANSIONS.hasOwnProperty(word) ? TITLE_WORD_EXPANSIONS[word] : word))
    .join(' ');
}

function eventTitleMatchKey(title) {
  return foldTitleAbbreviations_(title).replace(/ /g, '');
}

/**
 * Which spelling of a program the system keeps. THE ONE ALREADY ON THE SESSION
 * TABLE WINS — it is the one in every existing Event_ID, so choosing it leaves
 * registrations where they are. Where the table holds several spellings of one
 * key (the situation this exists to end), the one with the most rows wins,
 * ties broken alphabetically so every run answers alike. A program the table
 * has never heard of keeps the first spelling this execution meets.
 */
let __canonicalTitleSpellings = null;

function canonicalEventTitle_(typedTitle) {
  const key = eventTitleMatchKey(typedTitle);
  if (!key) return typedTitle;
  if (!__canonicalTitleSpellings) __canonicalTitleSpellings = loadSessionTableTitleSpellings_();
  if (!Object.prototype.hasOwnProperty.call(__canonicalTitleSpellings, key)) {
    __canonicalTitleSpellings[key] = typedTitle;
  }
  return __canonicalTitleSpellings[key];
}

/** Forgets the per-execution answers — after a rename rewrote Clean_Title, and between tests. */
function resetCanonicalEventTitles_() {
  __canonicalTitleSpellings = null;
}

function loadSessionTableTitleSpellings_() {
  const chosen = {};
  try {
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_NAMES.PROGRAM_DASHBOARD);
    if (!sheet) return chosen;
    const headers = HEADERS.All_Program_Sessions;
    const map = getIndexMap(headers);
    const counts = {};
    getSectionedRows(sheet, headers, 'Event_ID').forEach(row => {
      const title = String(row[map['Clean_Title']] || '').trim();
      const key = eventTitleMatchKey(title);
      if (!key) return;
      counts[key] = counts[key] || {};
      counts[key][title] = (counts[key][title] || 0) + 1;
    });
    Object.keys(counts).forEach(key => {
      const spellings = Object.keys(counts[key]).sort((a, b) =>
        (counts[key][b] - counts[key][a]) || (a < b ? -1 : a > b ? 1 : 0));
      chosen[key] = spellings[0];
    });
  } catch (err) {
    // Not having read the table only means a new spelling may be chosen by
    // first sight instead; never worth failing a title parse over.
    log(`Could not read the session table's title spellings (${err}) — using the calendar's.`);
  }
  return chosen;
}

/**
 * Resolves { capacity, isFixed, isShared, isClub, noRegistration } for one event: the
 * DESCRIPTION's brackets win, and anything the description doesn't specify
 * falls back to legacy brackets left in the title (with a one-time nudge in
 * the log).
 *
 * Grouping has one more fallback under both of those, and only grouping does:
 * a recurrence that ends after a handful of occurrences is read as a series
 * (isDetectedGroupedSeries(), 95). Nothing else here can be inferred from what
 * a calendar event IS — a capacity, a club, an assistance program are all
 * things somebody has to say — which is why this is the one setting with a
 * layer nobody typed.
 */
function resolveEventSettings(event, parsedTitle) {
  const description = (event && typeof event.getDescription === 'function')
    ? (event.getDescription() || '')
    : '';
  const fromDescription = parseSettingsBrackets(description);

  const capacity = fromDescription.capacity || parsedTitle.legacyCapacity || 0;
  // Grouping is the ONE setting with a spelling for "off", so it is the one
  // the description can actively contradict rather than merely not mention:
  // an explicit [Regular] here beats a [Grouped] still sitting in the title.
  // Without this, moving a program to Regular in the description does nothing
  // at all until someone also finds and deletes the legacy title bracket —
  // the "I changed it and it changed itself back" failure, one layer down.
  // THE THIRD LAYER, and the only one nobody typed: an event that repeats and
  // ENDS is a series, and a series takes one form (see 95). It is read LAST,
  // under both of the above, because it is a reading of what somebody did on
  // the calendar rather than a statement they made about this program — so a
  // [Grouped] or [Regular] in the description, and a legacy bracket left in the
  // title, both settle the question before it is asked.
  const isFixed = fromDescription.explicitGrouping
    ? fromDescription.explicitGrouping === EVENT_TYPES.GROUPED
    : (parsedTitle.legacyIsFixed || isDetectedGroupedSeries(event));
  const isShared = fromDescription.isShared || parsedTitle.legacyIsShared || false;
  const isClub = fromDescription.isClub || parsedTitle.legacyIsClub || false;
  const noRegistrationTagged = fromDescription.noRegistration || parsedTitle.legacyNoRegistration || false;
  const waitlistOnly = fromDescription.waitlistOnly || parsedTitle.legacyWaitlistOnly || false;
  // A signing session is a drop-in whatever its description says — it is
  // usually the parent's description copied, [Personalized Assistance] and all.
  const isSigning = !!parsedTitle.isSigning;
  const noRegistration = isSigning || noRegistrationTagged;
  const isAssistance = !isSigning && (fromDescription.isAssistance || parsedTitle.legacyIsAssistance || false);
  const slotMinutes = isSigning ? 0 : (fromDescription.slotMinutes || parsedTitle.legacySlotMinutes || 0);
  const maxPerMonth = isSigning ? 0 : (fromDescription.maxPerMonth || parsedTitle.legacyMaxPerMonth || 0);
  if (fromDescription.isSigning && !isSigning) {
    log(`ℹ️ "${parsedTitle.cleanTitle}" has [${SIGNING_TAG}] in its DESCRIPTION. That tag only works in the ` +
      `event TITLE (e.g. "${parsedTitle.cleanTitle} [${SIGNING_TAG}]"), because it changes which session the event is.`);
  }

  if (parsedTitle.hasLegacyBrackets && !fromDescription.sawAny) {
    log(`ℹ️ "${parsedTitle.cleanTitle}" still carries its settings in the TITLE. That still works, but the supported ` +
      `place is now the event DESCRIPTION — move "[Cap: N]" / "[Grouped]" / "[Club]" there and drop them from the title.`);
  }
  return { capacity, isFixed, isShared, isClub, noRegistration, waitlistOnly, isAssistance,
    slotMinutes, maxPerMonth, isSigning };
}

/**
 * Every field resolveEventSettings() answers, named once so that nothing has
 * to re-list them — see assignEventSettings() for what re-listing them cost.
 */
const EVENT_SETTING_KEYS =
  ['capacity', 'isFixed', 'isShared', 'isClub', 'noRegistration', 'waitlistOnly', 'isAssistance',
    'slotMinutes', 'maxPerMonth', 'isSigning'];

/**
 * Copies a resolveEventSettings() answer onto a parseEventTitle() result, and
 * returns it.
 *
 * Exists because the copy used to be written out field by field in
 * buildGroupsForWindow(), and three fields were missing from that list. A
 * setting the description states, the parser reads and the group never sees is
 * indistinguishable from a setting nobody typed — and worse than that, because
 * the flag reconciler treats "the calendar does not say so" as an instruction
 * to untick the box. See the comment at the call site.
 */
function assignEventSettings(target, settings) {
  EVENT_SETTING_KEYS.forEach(key => { target[key] = settings[key]; });
  return target;
}

