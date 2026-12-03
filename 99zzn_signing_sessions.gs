// =============================================================================
// 99zzn — SIGNING SESSIONS: a drop-in date that belongs to a program
// =============================================================================
//
// A [Personalized Assistance] program like Low Cost Wills books its clients by
// appointment, and then holds a SIGNING: an open afternoon where those same
// clients drop in, sign, and leave. Nobody registers for it, but staff still
// need to record who came.
//
// The event is titled like its program and tagged in the TITLE:
// "Low Cost Wills [Signing]" (SIGNING_TAG, 02). parseEventTitle() (20) files
// it as "Low Cost Wills Signing" — so it is its own Event_ID, its own row, its
// own group (never folded onto the appointment form by 24/94, even on a day
// the program also meets), its own figure on Metrics' program attendance
// block — and resolveEventSettings() makes it [No Registration] with no slots.
// An event already titled "… Signing" (what the office typed before this tag
// existed) is recognized the same way, from the row alone.
//
// A session row IS a signing session when its title ends in the word
// SIGNING_TITLE_SUFFIX and it takes no registration. That is read off the
// row, not stored, so no column was added: the tag guarantees the title shape,
// and the No_Registration requirement keeps a program that merely has
// "signing" at the end of its name (and a form) from being mistaken for one.
//
// What it changes elsewhere, all through the two functions below:
//   - the door app (74) adds the PARENT program's people at that building —
//     past and upcoming, any date within SIGNING_PARENT_LOOKBACK_MONTHS — to
//     the "here recently" section, ticked into the signing session;
//   - Quick Mark (38) lists them under the signing session with the status
//     SIGNING_EXPECTED_STATUS, which offers no change panel (36);
//   - signing one in writes an Active + Attended row without the walk-in
//     "add a new row?" question (38, dialog and server);
//   - the weekly email (70) leaves a signing session out.
// =============================================================================

/** How far back a parent registration still makes somebody "expected" at a signing. */
const SIGNING_PARENT_LOOKBACK_MONTHS = 12;

/** Quick Mark's status for a parent-program name listed under a signing session. Not a row. */
const SIGNING_EXPECTED_STATUS = 'Expected';

/** "Low Cost Wills" -> "Low Cost Wills Signing". */
function signingSessionTitle(parentTitle) {
  const t = String(parentTitle || '').trim();
  return t ? `${t} ${SIGNING_TITLE_SUFFIX}` : '';
}

/**
 * The parent program's title read off a signing session's title, or '' when
 * the title does not end in the signing word. "Low-Cost Wills Signing",
 * "Low Cost Wills - Signing" and "Low Cost Wills (Signing)" all give the part
 * before it.
 */
function signingParentTitle(title) {
  const t = String(title || '').trim();
  const m = /^(.*?)[\s\-–—:(]+signing\)?\s*$/i.exec(t);
  return m && m[1].trim() ? m[1].trim() : '';
}

/** Is a session row (title + its No_Registration cell) a signing session? */
function isSigningSession(title, noRegistrationValue) {
  return !!signingParentTitle(title) &&
    (noRegistrationValue === true || isNoRegistrationColumnValue(noRegistrationValue));
}

/** Does a registrant row's program title belong to a signing session's parent? */
function isSigningParentTitle(rowTitle, signingTitle) {
  const parent = signingParentTitle(signingTitle);
  if (!parent) return false;
  const key = programTitleMatchKey(parent);
  return !!key && programTitleMatchKey(rowTitle) === key;
}
