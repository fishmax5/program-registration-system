// ============================================================================
// 16g. THE DOOR APP'S PAGE  (setup, the events, the names, the person, walk-in)
// ============================================================================
//
// One served page with five screens and one address. What each screen is for
// is in the section note of 72_door_app.gs; what is worth knowing HERE is why
// it is one page rather than five:
//
//   - A door has one tablet and one queue. Every screen change is a redraw of
//     the same <main>, never a navigation, so nothing on this page can ever be
//     a load a person in a queue is watching.
//   - The day is read ONCE per open and re-read quietly after every write,
//     never under a finger. A person who has tapped their name is looking at a
//     screen of ticks, and a tick that moves while a thumb is on its way to it
//     is how the wrong thing gets recorded — so a background day waits until
//     the page is back at the name list.
//   - Everything interpolated into the page below goes through JSON.stringify
//     twice or through esc(), because a member called O'Brien and a program
//     called "Movie Night </script>" are both real and both end the page
//     mid-sentence otherwise. See tests/check_in_page.test.js.
//
// THE FIRST QUESTION IS ASKED OF THE MEMBER, NOT OF THE TABLET. "What are you
// here for today?" — every event on at this building today, nothing ticked,
// tapped by the person standing in front of it. It is not a setup step and it
// is not a filter a volunteer sets in the morning: it is the first thing each
// person does, and it resets for the next one the moment a sign-in is away.
//
// WHY THAT ORDER. Asking it first is what makes the rest of the visit short.
// The name list that follows holds only the people expected at what they just
// tapped — one class instead of two hundred names — and what they tapped is
// already ticked on the confirm screen, so the whole visit is: what I am here
// for, my name, Confirm. Asking it the other way round (find your name, then
// correct a screen of everything the building is doing) is the same three taps
// spent on a longer list.
//
// HERE_FOR is that answer and PICKED is what the confirm screen holds; they
// start the same and part company the moment somebody changes a tick, which is
// why going back to the list does not lose what they said at the door.
//
// AND THE NAME LIST HAS THREE SECTIONS. Registered for what they tapped;
// under them the people who came to those same programs in the last two months
// and have not registered for today (DAY.past, built by foldPastRegistrants()
// in section 16h) — a weekly class has the same eight people in it every week
// and half of them have never filled in a form; then the search box. There is
// no walk-in button any more: somebody who types a name the member roll does
// not know is offered "Sign in as <name>" and carried to the details screen,
// and nothing on screen calls them a walk-in. Staff can get past the question entirely with
// "Show everyone here today", for the person who cannot work out which class
// is theirs.
//
// WHAT IS NO LONGER HERE: the membership application. It was a fifth screen
// drawn from the office's own Google Form and submitted back through the Forms
// API; a membership application is not a thing to fill in standing at a door
// with a queue behind you, and "not a member yet" is now one note filed for the
// office (recordMembershipHandoff(), 72_door_app.gs). The question itself is
// still asked on the walk-in screen — it is the only place anybody ever asks
// it, with a note beside it saying what membership IS (dues to New Horizons)
// and that it is not required to take part.
//
// AND A SIGN-IN ENDS ON A SCREEN, NOT A STRIP. The page goes straight back to
// the first question for the next person, and the old confirmation was a bar
// along the bottom that people never saw — they were left looking at an empty
// question wondering whether it had worked. showDone() covers the whole screen
// in green with their name for a few seconds, or until somebody taps it.
//
// NOTHING MAY COVER A BUTTON WHILE SOMEBODY IS TYPING. The people typing here
// are seniors on a touchscreen, and a button hidden under a keyboard or under
// the browser's own "suggestions" dropdown is, to them, a button that is not
// there. Three things hold that line. (1) Every text box is born through
// noSuggest(): autocomplete/autocorrect off, spellcheck off, and a name the
// browser has never seen, which is what stops Chrome offering last week's
// visitor's name in a dropdown over the results. The page's own results are
// IN FLOW directly under the box (never an overlay): the matches first, in a
// box that scrolls on its own, then "Sign in as …" BELOW it (outside that box,
// so it stays on screen), enabled from three characters. (2) The viewport meta
// asks for interactive-widget=resizes-content
// (60), so the keyboard shrinks the page instead of sliding over it. (3) The
// KEYBOARD FIT block in the script reads window.visualViewport (resize and
// scroll) and keeps the focused box and the action under it inside what is
// still visible above the system keyboard AND the touch keyboard below, and
// re-docks the fixed status strip and the touch keyboard to the top of the
// system keyboard (visualViewport.height + offsetTop) rather than leaving them
// under it. Without visualViewport, focus falls back to scrollIntoView().
// tests/door_app_keyboard.test.js.
//
// NOVEMBER 2026 — A REVIEW WITH SENIORS IN MIND. What changed and why:
//   - A BACKGROUND RE-READ NEVER WIPES TYPING. screenIsIdle() counts the name
//     box (focused, or holding text) as in use; the held-back day (PENDING) is
//     applied by applyPendingDay() once it is empty and blurred.
//   - ONE SPELLING PER PROGRAM (74): a tile and a registration spelled
//     differently ("Jig-Saw" / "Jigsaw") share one value, so the tile no longer
//     says "Nobody is signed up" over seven people.
//   - "CHANGE SETUP" IS A 2-SECOND LONG PRESS with a filling background and a
//     hint; a tap does nothing. Its staff line is on the setup screen only.
//   - LOADING IS A SPINNER, and Try again appears only after a failure or the
//     DAY_TIMEOUT_MS (15s) call() adds because google.script.run has none.
//   - READABLE: 18px+ dark body, hint and footer; two-column names at 21px under
//     real A-Z headings; strong "Selected" tiles; a neutral Back button; a
//     visible label over the name box; one 4px focus ring for everything.
//   - SEARCH matches the START of a name word (nameMatches), and "Sign in as …"
//     is below the matches. NOTHING CARRIES OVER: Back to programs and a minute
//     with no touch (IDLE_RESET_MS) both clear what was ticked.
//   - THE KEYBOARD: see "WHY IT FAILED ON THE TABLET" in the KEYBOARD FIT block.
//     tests/door_app_browser.test.js drives all of this in Chromium (skipped,
//     saying so, without Playwright).
// ============================================================================

/**
 * The door app, as one string.
 *
 * `options` is { location, pinRequired, locations, todayKey } — a location pin
 * from the query string if anybody still has one on a bookmark (it seeds the
 * setup screen rather than skipping it), whether writes need a PIN, the
 * buildings this workbook has, and the date the SERVER is on.
 *
 * NO DAY IS INLINED. The walk-in page inlined a stored snapshot of today so
 * the first frame had a list on it; this page cannot, because the day it is
 * about is whichever one the tablet was set up for, and a stored TODAY drawn
 * under a header that says "Thursday" is a page lying about which list it is
 * showing. The read it makes instead is one location's single day.
 */
function buildDoorAppHtml(options) {
  const opts = options || {};
  const inlineOptions = JSON.stringify(JSON.stringify({
    location: String(opts.location || ''),
    pinRequired: !!opts.pinRequired,
    locations: opts.locations || checkInLocations(),
    todayKey: opts.todayKey || formatDateKey(new Date())
  })).replace(/<\//g, '<\\/');

  return `
<style>
  /* Every target is a thumb's worth: this is used standing up, on a tablet,
     by people who are not staff and are not looking for long. */
  * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
  /* ONE FOCUS RING FOR EVERYTHING: a 4px dark ring with a 3px white gap, so it
     shows on the blue header, on white cards and on a checkbox alike. */
  :focus { outline: none; }
  :focus-visible { outline: 4px solid #111; outline-offset: 3px; box-shadow: 0 0 0 3px #fff; }
  body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif;
         font-size: 18px; color: #222; margin: 0; background: #F8F9FA; line-height: 1.4; }
  header { background: #1A73E8; color: #fff; padding: 12px 16px; position: sticky; top: 0; z-index: 5;
           display: flex; align-items: center; gap: 12px; }
  header .who { flex: 1; min-width: 0; }
  header h1 { margin: 0; font-size: 24px; font-weight: 700; }
  header .sub { font-size: 18px; opacity: .92; margin-top: 3px; }
  /* STAFF ONLY, AND A LONG PRESS: a tap on it by a member would drop the
     tablet onto the setup screen. The fill is the progress of the hold, drawn
     as a background that grows (nothing on this page is positioned over it). */
  header button.setup { color: #fff; border: 1px solid rgba(255,255,255,.55); border-radius: 8px;
                        padding: 10px 12px; font-size: 15px; cursor: pointer; touch-action: none;
                        user-select: none; -webkit-user-select: none; -webkit-touch-callout: none;
                        background: linear-gradient(rgba(255,255,255,.55), rgba(255,255,255,.55)) no-repeat left center / 0% 100%,
                                    rgba(255,255,255,.16);
                        transition: background-size .15s ease-out; }
  header button.setup.holding { background-size: 100% 100%, auto; transition: background-size 2s linear; }
  main { padding: 14px 16px 110px 16px; max-width: 820px; margin: 0 auto; }
  h2 { font-size: 26px; margin: 24px 0 10px 0; }
  h3 { font-size: 22px; margin: 18px 0 8px 0; }
  h2:first-child { margin-top: 4px; }
  p.hint { color: #222; font-size: 18px; line-height: 1.5; margin: 0 0 12px 0; }

  input[type=text], input[type=tel], input[type=email], input[type=date], select {
    width: 100%; padding: 14px; font-size: 20px; border: 2px solid #5F6368;
    border-radius: 8px; background: #fff; color: #222; }
  /* A placeholder is a hint, not a label: dark enough to read, and the box
     always has a visible label above it as well. */
  input::placeholder { color: #4A4A4A; opacity: 1; }
  /* A focused box scrolled "to the top" lands under the sticky header rather
     than behind it. */
  input, select { scroll-margin-top: 84px; scroll-margin-bottom: 16px; }
  /* The search's own results: IN FLOW, under the box. Never an overlay. */
  #results { position: static; }
  label.field { display: block; font-weight: 700; margin: 14px 0 6px 0; font-size: 20px; color: #222; }

  /* THE NAME LIST. A real A-Z heading per letter and TWO columns of large names:
     the whole point of the list is that finding your own name on it beats
     typing it, and a senior reads 21px names in two columns more easily than
     small ones in three. */
  .letter { font-size: 24px; font-weight: 800; color: #222; margin: 20px 0 8px 0;
            border-bottom: 3px solid #BDC1C6; padding-bottom: 4px; }
  .letter:first-of-type { margin-top: 4px; }
  .cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 10px; }
  .cards.names { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  button.card { background: #fff; border: 2px solid #9AA0A6; border-radius: 10px; padding: 14px 12px;
                font-size: 21px; font-weight: 600; text-align: left; cursor: pointer; min-height: 72px; color: #222; }
  button.card .meta { display: block; font-size: 16px; font-weight: 400; color: #333; margin-top: 4px; line-height: 1.35; }
  button.card.here { background: #CEEAD6; border-color: #34A853; border-width: 2px; }
  button.card.here .meta { color: #0B5D2A; font-weight: 700; }
  /* A NAME CARD WITH A TICK BESIDE IT. Tapping the card signs that one person
     in; the box on its corner collects several for one confirm screen. */
  .cardwrap { display: flex; align-items: stretch; }
  .cardwrap button.card { flex: 1; min-width: 0; border-top-right-radius: 0; border-bottom-right-radius: 0; }
  .cardwrap .tickzone { flex: 0 0 48px; display: flex; background: #fff; border: 2px solid #9AA0A6;
                        border-left: 0; border-radius: 0 10px 10px 0;
                        align-items: center; justify-content: center; cursor: pointer; }
  .cardwrap .tickzone input { width: 20px; height: 20px; margin: 0; }
  .cardwrap.picked button.card { border-color: #1A73E8; border-width: 2px; background: #F1F7FE; }
  #groupbar { position: sticky; top: 94px; z-index: 6; margin: 0 0 10px 0; }
  /* EVENT ROWS: the box is the only thing that ticks; the rest of the row goes on. */
  li.item.go { cursor: pointer; display: flex; align-items: stretch; }
  li.item.go label.tickzone { display: flex; align-items: flex-start; padding: 14px 8px 14px 12px; cursor: pointer; }
  li.item.go:focus-visible { outline-offset: 4px; }
  li.item.go .what { flex: 1; padding: 14px 12px 14px 4px; }
  button.switch { display: flex; align-items: center; justify-content: space-between; gap: 16px; width: 100%;
                  min-height: 76px; padding: 12px 18px; margin: 4px 0 16px 0; border-radius: 12px;
                  border: 3px solid #5F6368; background: #fff; color: #222; font-size: 22px; font-weight: 700;
                  text-align: left; cursor: pointer; }
  button.switch .state { flex: 0 0 auto; min-width: 84px; text-align: center; padding: 10px 14px; border-radius: 999px;
                         background: #E8EAED; color: #222; font-size: 22px; font-weight: 800; }
  button.switch.on { border-color: #137333; background: #CDEBD6; }
  button.switch.on .state { background: #137333; color: #fff; }
  .guestrow { display: flex; gap: 8px; align-items: center; margin-bottom: 8px; }
  .guestrow input { flex: 1; }
  .guestrow button { flex: 0 0 auto; min-height: 48px; }
  /* THE VOLUNTEER SCREEN (99zzp): the hour choices sit in one row of thumb-sized
     buttons, and the names a volunteer might be are offered under the box. */
  .hours { display: flex; flex-wrap: wrap; gap: 8px; margin: 6px 0 12px; }
  .hours button { flex: 1 0 64px; min-height: 56px; font-size: 20px; border-radius: 10px;
    border: 2px solid #9AA0A6; background: #fff; color: #111; cursor: pointer; }
  .hours button.on { border-color: #1A73E8; background: #F1F7FE; font-weight: 700; }
  .volmatches { display: flex; flex-wrap: wrap; gap: 8px; margin: 6px 0 4px; }
  .volmatches button { min-height: 48px; font-size: 18px; padding: 8px 14px; border-radius: 999px;
    border: 1px solid #1A73E8; background: #fff; color: #174EA6; cursor: pointer; }
  button.card.pick { border-color: #1A73E8; border-width: 2px; background: #F1F7FE; }

  /* THE MEMBERSHIP NOTE — said before the question, so nobody answers "not
     yet" thinking it means they cannot come in. */
  .note { background: #F1F7FE; border: 1px solid #C6DAFC; color: #174EA6; border-radius: 10px;
          padding: 12px 14px; font-size: 18px; line-height: 1.45; margin: 4px 0 10px 0; }

  /* THE CONFIRMATION. It covers the whole screen, because the page goes
     straight back to the first question for the next person and a strip at the
     bottom was gone before anybody looked down at it — people were left
     wondering whether they had been signed in at all. Tap anywhere to close. */
  #done { position: fixed; inset: 0; z-index: 60; background: #188038; color: #fff;
          display: flex; flex-direction: column; align-items: center; justify-content: center;
          text-align: center; padding: 24px; cursor: pointer; }
  #done .tick { width: 120px; height: 120px; border-radius: 50%; background: #fff; color: #188038;
                font-size: 76px; line-height: 120px; font-weight: 700; margin-bottom: 22px; }
  #done .big { font-size: 38px; font-weight: 700; margin: 0 0 10px 0; }
  #done .name { font-size: 26px; margin: 0 0 8px 0; line-height: 1.3; }
  #done .more { font-size: 18px; margin: 6px 0 0 0; max-width: 560px; line-height: 1.45; opacity: .95; }
  #done .tapnext { margin-top: 34px; font-size: 20px; opacity: .85; border: 1px solid rgba(255,255,255,.6);
                   border-radius: 999px; padding: 10px 22px; }

  /* THE ASK-ONCE INTEREST QUESTION (99zzh), between Confirm and the green
     screen. Above #done so it is seen first; skippable with one tap. */
  #interest { position: fixed; inset: 0; z-index: 61; background: rgba(32,33,36,.55);
              display: flex; align-items: center; justify-content: center; padding: 16px; }
  #interest .card { background: #fff; color: #202124; border-radius: 14px; padding: 24px; max-width: 560px;
                    width: 100%; max-height: 92vh; overflow: auto; }
  #interest h2 { font-size: 26px; margin: 0 0 10px 0; }
  #interest p { font-size: 19px; line-height: 1.45; margin: 0 0 12px 0; }
  #interest label.opt { display: flex; align-items: center; gap: 14px; font-size: 22px; padding: 14px;
                        border: 2px solid #BDC1C6; border-radius: 10px; margin: 0 0 10px 0; cursor: pointer; }
  #interest label.opt input { width: 28px; height: 28px; }
  #interest input.mail { width: 100%; font-size: 20px; padding: 12px; border: 2px solid #9AA0A6; border-radius: 10px; }
  #interest .row { display: flex; gap: 12px; margin-top: 14px; }
  #interest .row button { flex: 1; font-size: 20px; padding: 16px; border-radius: 10px; border: 0; cursor: pointer; }
  #interest .yes { background: #1A73E8; color: #fff; }
  #interest .yes[disabled] { background: #9AA0A6; }
  #interest .no { background: #fff; color: #1A73E8; border: 2px solid #DADCE0 !important; }

  ul.list { list-style: none; margin: 0; padding: 0; }
  li.item { background: #fff; border: 2px solid #BDC1C6; border-radius: 10px; margin-bottom: 8px; }
  li.item label { display: flex; align-items: flex-start; gap: 12px; padding: 14px 12px; cursor: pointer; }
  li.item input[type=checkbox], li.item input[type=radio] { width: 24px; height: 24px; margin: 0; flex: 0 0 auto; }
  li.item .what { flex: 1; }
  li.item .title { font-size: 21px; }
  li.item .meta { display: block; font-size: 16px; color: #333; margin-top: 4px; line-height: 1.4; }
  /* SELECTED reads from across the room: a strong fill, a thick border, and on
     the first screen the word itself — colour alone is not an answer. */
  li.item.on { border-color: #137333; background: #CDEBD6; box-shadow: inset 0 0 0 3px #137333; }
  ul.events li.item.on .what::after { content: '✓  Selected'; display: block; margin-top: 10px;
                                      font-size: 22px; font-weight: 800; color: #0B5D2A; }
  /* THE FIRST SCREEN: program cards two across, large enough to hit with a thumb. */
  ul.events { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
  ul.events li.item { margin-bottom: 0; min-height: 170px; }
  ul.events li.item .title { font-size: 30px; font-weight: 700; line-height: 1.2; }
  ul.events li.item .meta { font-size: 22px; margin-top: 8px; }
  ul.events li.item.go .what { padding: 28px 16px 28px 4px; }
  ul.events li.item.go label.tickzone { padding: 28px 8px 28px 16px; }
  ul.events li.item input[type=checkbox] { width: 22px; height: 22px; }
  ul.events > p { grid-column: 1 / -1; }
  /* TIME OF DAY: what is on now and what is about to start stand out, and what
     is over fades back (still tappable — somebody may be late or early). */
  /* Its own line: block-level, shrink-wrapped, so the pill never shares a line with the title. */
  .when { display: block; width: fit-content; font-size: 17px; font-weight: 800; letter-spacing: .04em; border-radius: 999px;
          padding: 4px 12px; margin-bottom: 8px; }
  .when.now { background: #137333; color: #fff; }
  .when.soon { background: #F9AB00; color: #222; }
  ul.events li.item.t-now { border-color: #137333; border-width: 4px; }
  ul.events li.item.t-soon { border-color: #F9AB00; border-width: 4px; }
  ul.events li.item.t-ended { opacity: .6; }
  @media (max-width: 480px) { ul.events { grid-template-columns: 1fr; } }
  li.item.off label { cursor: default; opacity: .72; }
  .tag { display: inline-block; font-size: 14px; font-weight: 700; letter-spacing: .04em;
         border-radius: 999px; padding: 2px 8px; margin-right: 6px; vertical-align: 1px; }
  .tag.yes { background: #E6F4EA; color: #137333; }
  .tag.no { background: #FEF7E0; color: #B06000; }
  .tag.grey { background: #F1F3F4; color: #5F6368; }
  .warn { color: #B06000; }
  .banner { background: #FEF7E0; border: 1px solid #FDE293; color: #B06000; border-radius: 10px;
            padding: 12px 14px; font-size: 18px; line-height: 1.45; margin-bottom: 12px; }

  button.big { width: 100%; background: #1A73E8; color: #fff; border: 0; border-radius: 10px;
               padding: 18px; font-size: 24px; font-weight: 700; cursor: pointer; margin-top: 16px; min-height: 72px; }
  button.big[disabled] { opacity: .5; }
  /* THE CONFIRM SCREEN'S ACTIONS LIVE BESIDE THE LIST, NOT UNDER IT. A confirm
     screen with four programs on it pushed "Confirm and sign in" below the
     fold, so the one button everybody needs was the one nobody could see. The
     rail is sticky: it rides down the screen with the list. On a narrow
     screen it becomes a bar along the bottom instead. */
  .cwrap { padding-top: 120px; }
  .cbody { min-width: 0; }
  /* PINNED TO THE TOP, under the header with a gap: the side column never
     stayed put on the tablet, and a button below the fold is no button. */
  .crail { position: fixed; top: 94px; left: 50%; transform: translateX(-50%); width: min(820px, 100%);
           z-index: 40; display: flex; flex-direction: row; align-items: stretch; gap: 10px;
           padding: 8px 16px; background: #F8F9FA; box-shadow: 0 6px 10px -6px rgba(0,0,0,.35); }
  button.big.submit { flex: 2 1 0; background: #188038; font-size: 28px; font-weight: 800; padding: 22px 12px;
                      margin-top: 0; box-shadow: 0 4px 10px rgba(24,128,56,.45); letter-spacing: .02em; }
  .crail button.plain { flex: 1 1 0; margin-top: 0; font-size: 18px; min-height: 56px; padding: 8px 10px; }
  button.plain { background: #fff; border: 2px solid #5F6368; color: #222; border-radius: 8px;
                 padding: 13px 14px; font-size: 18px; color: #222; cursor: pointer; min-height: 56px; width: 100%;
                 margin-top: 8px; }
  /* BACK BUTTONS read as backing out, not as another way forward. */
  button.plain.back { color: #222; border: 2px solid #5F6368; background: #fff; font-weight: 700;
                      font-size: 20px; min-height: 60px; margin-top: 18px; }
  /* THE THIRD TAP: a full-screen question, names and events, with two huge
     buttons. Nothing is written until Confirm. */
  #confirm { position: fixed; inset: 0; z-index: 70; background: rgba(32,33,36,.72); display: flex;
             align-items: center; justify-content: center; padding: 16px; }
  #confirm .sheet { background: #fff; border-radius: 18px; width: 100%; max-width: 760px;
                    max-height: 100%; overflow-y: auto; padding: 28px 26px; }
  #confirm h2 { font-size: 34px; margin: 0 0 16px 0; }
  #confirm .who { margin: 0 0 14px 0; padding: 14px 16px; background: #F1F3F4; border-radius: 12px; }
  #confirm .who .n { font-size: 32px; font-weight: 700; line-height: 1.2; }
  #confirm .who .e { font-size: 24px; color: #3C4043; margin-top: 4px; line-height: 1.3; }
  #confirm .btns { display: flex; gap: 14px; margin-top: 22px; }
  #confirm .btns button { border-radius: 14px; font-size: 32px; font-weight: 800; min-height: 110px;
                          cursor: pointer; }
  #confirm .btns .yes { flex: 2 1 0; background: #188038; color: #fff; border: 0;
                        box-shadow: 0 4px 10px rgba(24,128,56,.45); }
  #confirm .btns .no { flex: 1 1 0; background: #FCE8E6; color: #C5221F; border: 3px solid #C5221F; }
  @media (max-width: 480px) { #confirm .btns { flex-direction: column-reverse; } }
  .foot { margin-top: 26px; font-size: 18px; color: #222; line-height: 1.6; }

  /* AT THE TOP, never the bottom: the bottom is where the touch keyboard and
     the system keyboard are, and "Reading the list..." sat on top of them. */
  #status { position: fixed; left: 0; right: 0; top: 0; padding: 13px 16px; background: #202124;
            z-index: 55; color: #fff; font-size: 14px; line-height: 1.45; transform: translateY(-120%);
            transition: transform .18s ease; pointer-events: none; }
  #status.show { transform: translateY(0); }
  #status.err { background: #C5221F; }
  #status.ok { background: #188038; }
  ul.result { list-style: none; margin: 12px 0 0 0; padding: 0; }
  ul.result li { background: #fff; border: 1px solid #E8EAED; border-radius: 8px; padding: 12px;
                 margin-bottom: 8px; font-size: 18px; line-height: 1.45; }
  /* THE MATCHES: two columns in a box that scrolls on its own, so a long list
     never pushes the Sign in button below it off the screen. */
  .cards.matches { grid-template-columns: repeat(2, minmax(0, 1fr)); max-height: 45vh; overflow-y: auto;
                   -webkit-overflow-scrolling: touch; padding: 2px; }
  /* TYPING MODE (set while the name box or anything in its block has focus):
     the screen compacts to the box, its matches and the button, pinned just
     under a slim header — everything that needs to be seen while typing fits in
     the part of the screen above a keyboard, even a short landscape tablet's.
     The rest comes back the moment focus leaves the block. */
  body.typing { padding-bottom: 0; }
  body.typing.okb-open { padding-bottom: 300px; }
  body.typing header { padding: 6px 16px; }
  body.typing header h1 { font-size: 20px; }
  body.typing header .sub, body.typing header button.setup { display: none !important; }
  body.typing main { padding: 8px 16px 8px 16px; }
  body.typing main > *:not(#typeblock) { display: none !important; }
  body.typing #typeblock label.field { margin: 0 0 4px 0; font-size: 18px; }
  body.typing #typeblock input#search { padding: 10px 14px; }
  body.typing #results { margin-top: 6px !important; }
  body.typing #astyped { margin-top: 8px !important; min-height: 64px; padding: 10px 14px; }
  body.typing #typeblock p.hint { margin: 6px 0 0 0; font-size: 18px; }
  .hide { display: none !important; }
  .loading { text-align: center; padding: 48px 8px; }
  .loading .msg { font-size: 22px; color: #222; margin: 0 0 12px 0; }
  .spinner { width: 64px; height: 64px; margin: 0 auto 20px auto; border: 7px solid #DADCE0;
             border-top-color: #1A73E8; border-radius: 50%; animation: doorspin 1s linear infinite; }
  @keyframes doorspin { to { transform: rotate(360deg); } }
  @media (prefers-reduced-motion: reduce) { .spinner { animation-duration: 3s; } }
  /* THE ON-SCREEN KEYBOARD — for a tablet whose own keyboard is missing,
     covers half the screen, or is locked away by a kiosk app. Off unless
     setup turns it on; see the TOUCH KEYBOARD block in the script. */
  #okb { position: fixed; left: 0; right: 0; bottom: 0; z-index: 50;
         background: #e8e8e8; border-top: 1px solid #bbb; padding: 6px 4px 10px; }
  #okb .row { display: flex; justify-content: center; gap: 5px; margin-top: 5px; }
  #okb button { flex: 1 1 0; max-width: 64px; min-height: 52px; font-size: 20px;
                border: 1px solid #aaa; border-radius: 8px; background: #fff; color: #111; }
  #okb button.wide { max-width: 160px; flex: 2 1 0; font-size: 16px; }
  #okb button.space { max-width: 360px; flex: 6 1 0; }
  #okb button.on { background: #333; color: #fff; }
  body.okb-open { padding-bottom: 300px; }
  /* While a keyboard is up: room to scroll the last box clear of it. */
  body.kb-up { padding-bottom: 50vh; }
  body.typing.kb-up { padding-bottom: 0; }
  body.okb-open.kb-up { padding-bottom: calc(50vh + 300px); }
</style>

<header>
  <div class="who">
    <h1 id="heading">Sign In</h1>
    <div class="sub" id="subheading"></div>
  </div>
  <button class="setup hide" id="setupbtn" type="button"
          aria-label="Staff only. Press and hold for two seconds to change setup.">Staff: hold to change setup</button>
</header>

<div id="pinbox" class="hide" style="padding:24px 16px;max-width:360px;margin:0 auto;">
  <h2>Enter the desk PIN</h2>
  <input type="tel" id="pin" name="door-pin-x7q" inputmode="numeric" autocomplete="off" autocorrect="off"
         autocapitalize="off" spellcheck="false" enterkeyhint="go" placeholder="PIN"
         onkeydown="if (event.key === 'Enter') savePin()">
  <button class="big" onclick="savePin()">Continue</button>
</div>

<main id="app" class="hide"></main>
<div id="status"></div>
<div id="done" class="hide" onclick="closeDone()"></div>
<div id="interest" class="hide"></div>
<div id="confirm" class="hide"></div>
<div id="okb" class="hide"></div>

<script>
  var OPTS = JSON.parse(${inlineOptions});
  var SETUP_KEY = 'doorSetup:v1';

  // A shared tablet at the door: no right-click / long-press menu anywhere on
  // the page (it offers Back, Reload, View Source and Save As to whoever is
  // standing there). Capture phase, so nothing inside the page can opt back in.
  document.addEventListener('contextmenu', function (e) { e.preventDefault(); }, true);

  var SETUP = null;        // { location, dateKey } — this tablet's own default
  var DAY = null;          // the day, as readWalkInDay() sent it
  var PENDING = null;      // a background day held back until the screen is idle
  var STEP = 'setup';      // setup -> events -> names -> person | walkin
  var PERSON = null;       // { name, key, isNew, phone, email, registered[], ... }
  var PICKED = {};         // session value -> true — the CONFIRM screen's ticks
  var CONFIRMING = false;  // the third-tap popup is up: a re-read must not redraw under it
  var SIGNED_LOCAL = [];   // {at, entry} — sign-ins made on this tablet, re-applied to every fresh read
  var SHOW_MORE = false;   // "Add another event" pressed: the confirm screen lists every program, not just theirs
  var LUNCH = false;
  // WHAT THE PERSON AT THE DOOR SAID THEY ARE HERE FOR: session value -> true.
  // Answered on the first screen, read by the name list (which sections it
  // filters) and by the confirm screen (which ticks it starts with), and
  // emptied after every sign-in — it is one person's answer about one visit,
  // never a setting.
  var HERE_FOR = {};
  // The staff way past that question: the whole day's names, unfiltered. Also
  // cleared per visit, because it is an answer about one person too.
  var SHOW_ALL = false;
  // WHICH OF THIS PERSON'S HOUSEHOLD IS BEING SIGNED IN WITH THEM: member key
  // -> true. Ticked by default for anyone the workbook expects today and has
  // not already marked present — the couple who always arrive together are the
  // reason this exists, and making them tap twice would be the same two taps
  // as before. Cleared on every choose(), because it is about one visit.
  var PARTY = {};
  var RECURRING = 'none';  // none | month | club
  // WHAT HAS BEEN TYPED INTO THE WALK-IN FORM, held outside the DOM. Picking a
  // radio redraws the whole screen (one render function, one truth about what
  // is selected), and a redraw that emptied the name box somebody had just
  // filled in would be the page losing their answer for them.
  var WALKIN = { name: '', email: '', phone: '', guests: [] };
  // yes | no. The only thing 'no' does is file a note for the office (see
  // recordMembershipHandoff()); there is no application screen behind it.
  var MEMBER = '';
  // SEVERAL PEOPLE, ONE CONFIRM SCREEN: person key -> person, ticked on the name
  // list; GROUP is the confirm screen's own state for them once Sign in is
  // pressed ({ person, picked, lunch } each). Both are about one visit.
  var TICKED = {};
  var DOOR_GROUP_MAX = 9;   // head + the server's DOOR_PARTY_MAX (8) companions
  var GROUP = null;
  // THE VOLUNTEER SCREEN'S OWN STATE (99zzp): what the server said (data), and
  // the answers so far. One volunteer's visit, so cleared with everything else.
  var VOL = null;
  var busy = false;
  var pin = '';
  var DAY_TIMEOUT_MS = 15000;  // google.script.run has no timeout of its own
  var HOLD_MS = 2000;       // how long "Change setup" must be held
  var holdTimer = null;
  var holdStarted = 0;

  // --------------------------------------------------------------- the setup
  // WHAT USED TO BE IN THE URL. One address is deployed; the building and the
  // day live in this tablet's own localStorage, so the second boot goes
  // straight to the name list and a volunteer never has to get a query string
  // right. Private browsing and a cleared cache both simply mean the setup
  // screen again, which is the correct failure.
  function readSetup() {
    try {
      var raw = window.localStorage.getItem(SETUP_KEY);
      if (!raw) return null;
      var saved = JSON.parse(raw);
      if (!saved || !saved.location) return null;
      // A TABLET LEFT ON TUESDAY MUST NOT STILL BE ON IT ON WEDNESDAY. A past
      // date is snapped forward to today — every program on it would be over,
      // every sign-in already ticked, and every tap would record something
      // nobody meant. A date in the FUTURE is kept, because that one was
      // somebody deliberately setting the tablet up ahead, and the header
      // says so in words.
      if (!saved.dateKey || saved.dateKey < OPTS.todayKey) saved.dateKey = OPTS.todayKey;
      return { location: saved.location, dateKey: saved.dateKey };
    } catch (err) {
      return null;
    }
  }

  function writeSetup(setup) {
    try { window.localStorage.setItem(SETUP_KEY, JSON.stringify(setup)); } catch (err) { /* private browsing */ }
  }

  function start() {
    try { pin = window.localStorage.getItem('checkInPin') || ''; } catch (err) { pin = ''; }
    if (OPTS.pinRequired && !pin) return showPin();
    showApp();
  }

  function showPin() {
    document.getElementById('pinbox').classList.remove('hide');
    document.getElementById('app').classList.add('hide');
    document.getElementById('setupbtn').classList.add('hide');
    document.getElementById('pin').focus();
  }

  function savePin() {
    pin = document.getElementById('pin').value.trim();
    try { window.localStorage.setItem('checkInPin', pin); } catch (err) { /* private browsing */ }
    showApp();
  }

  function showApp() {
    document.getElementById('pinbox').classList.add('hide');
    document.getElementById('app').classList.remove('hide');
    SETUP = readSetup();
    if (!SETUP) return openSetup();
    STEP = 'events';
    loadDay();
  }

  /**
   * "CHANGE SETUP" IS A LONG PRESS. A member's tap on it would put the tablet
   * on the setup screen for the next person in the queue, so a tap does
   * nothing but say how to do it; holding for HOLD_MS fills the button and
   * then opens setup. Pointer events cover mouse, touch and pen; Enter/Space
   * held does the same for a keyboard.
   */
  function holdStart() {
    if (holdTimer) return;
    holdStarted = Date.now();
    var b = document.getElementById('setupbtn');
    b.classList.add('holding');
    holdTimer = window.setTimeout(function () {
      holdTimer = null;
      b.classList.remove('holding');
      openSetup();
    }, HOLD_MS);
  }

  function holdCancel() {
    if (!holdTimer) return;
    window.clearTimeout(holdTimer);
    holdTimer = null;
    document.getElementById('setupbtn').classList.remove('holding');
    say('Staff: keep holding the button for 2 seconds to change setup.', 'hint');
  }

  (function wireSetupHold() {
    var b = document.getElementById('setupbtn');
    ['pointerdown'].forEach(function (n) {
      b.addEventListener(n, function (e) { if (e.button > 0) return; holdStart(); });
    });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (n) {
      b.addEventListener(n, holdCancel);
    });
    b.addEventListener('keydown', function (e) {
      if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { e.preventDefault(); holdStart(); }
    });
    b.addEventListener('keyup', function (e) {
      if (e.key === 'Enter' || e.key === ' ') holdCancel();
    });
    b.addEventListener('blur', holdCancel);
    b.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  })();

  function openSetup() {
    STEP = 'setup';
    startNextPerson();
    hideStatus();
    draw();
  }

  /**
   * BACK TO AN EMPTY SCREEN FOR WHOEVER IS NEXT. Everything on this page is
   * about ONE person's visit — what they are here for, who is with them,
   * whether they are a member — so every one of those is cleared between
   * people. A tick left behind is the next person signed in for somebody
   * else's class, and nobody at a door would ever spot it.
   */
  function startNextPerson() {
    PERSON = null; PICKED = {}; LUNCH = false; PARTY = {};
    HERE_FOR = {}; SHOW_ALL = false;
    RECURRING = 'none'; MEMBER = '';
    WALKIN = { name: '', email: '', phone: '', guests: [] };
    TICKED = {}; GROUP = null;
    VOL = null;
  }

  // ---------------------------------------------------------------- the day
  function loadDay(then) {
    setBusy(true);
    hideStatus();
    draw();
    // The spinner on the page says "Reading the list…"; a toast as well would
    // be a second dark bar over the header for something that is not a problem.
    call('doorDay', { location: SETUP.location, dateKey: SETUP.dateKey }, function (res) {
      setBusy(false);
      if (!res || !res.ok) { DAY = null; draw(); return handle(res); }
      if (rollToNewDay(res.today, true)) return;
      DAY = res.day;
      reapplyLocalSignIns();
      hideStatus();
      draw();
      if (then) then();
    }, DAY_TIMEOUT_MS);
  }

  /**
   * THE SAME READ, SILENTLY — after every write, so the next person in the
   * queue sees this one as signed in. No busy state and no redraw under a
   * finger: a fresh day that arrives mid-sign-in waits until the page is back
   * at the name list (see draw()). A failure is not reported at all — the page
   * has a list on it, nobody asked for this, and an error banner over a working
   * screen is worse than being a few minutes out of date.
   */
  function syncDay() {
    if (!SETUP) return;
    LAST_SYNC_AT = Date.now();
    call('doorDay', { location: SETUP.location, dateKey: SETUP.dateKey }, function (res) {
      if (!res || !res.ok || !res.day) return;
      if (rollToNewDay(res.today)) return;
      if (!screenIsIdle()) { PENDING = res.day; return; }
      DAY = res.day;
      reapplyLocalSignIns();
      draw();
    });
  }

  /**
   * A NEW DAY STARTS ON ITS OWN (December 2026). The office computer and the
   * tablets are left open overnight, and the page used to carry on with the
   * date it was opened on: OPTS.todayKey is written into the page by the
   * server, and readSetup() only snaps a past day forward when the page
   * BOOTS. So Tuesday morning showed Monday's list — Monday's programs,
   * Monday's names, every sign-in landing on a session that was over — until
   * somebody thought to reload, and nothing on screen said why.
   *
   * Every read of the day (doorDay, section 16f) already says what day the
   * SERVER is on ("today"), so the page never has to trust the tablet's own
   * clock. When that is later than the day this page was built for, the page
   * moves itself on: today becomes the new today, a setup day that is now in
   * the past is snapped to it and stored (exactly what a reload would have
   * done in readSetup()), whatever was half answered is cleared, and the new
   * day is read fresh. A setup day still in the FUTURE is kept — somebody set
   * the tablet up ahead on purpose.
   *
   * Only on an idle screen (screenIsIdle): a list that changes under a thumb
   * is how the wrong person gets signed in. loadDay() passes "now", because a
   * full read is already a fresh start and has drawn a spinner over the old
   * screen. Returns true when the caller should stop — either the page moved
   * on, or it will on the next re-read.
   */
  function rollToNewDay(serverToday, now) {
    if (!serverToday || !SETUP || String(serverToday) <= String(OPTS.todayKey)) return false;
    if (!now && !screenIsIdle()) return true;
    OPTS.todayKey = String(serverToday);
    if (!SETUP.dateKey || SETUP.dateKey < OPTS.todayKey) {
      SETUP = { location: SETUP.location, dateKey: OPTS.todayKey };
      writeSetup(SETUP);
    }
    PENDING = null;
    startNextPerson();
    STEP = 'events';
    loadDay();
    return true;
  }

  /**
   * IS IT SAFE TO PUT A NEW DAY ON THE SCREEN? Only where nothing is half
   * answered: the name list with nobody chosen, or the "what are you here
   * for" screen before the first tick. A list that reflows under a thumb on
   * its way to a name is how the wrong person gets signed in, and a tick that
   * vanishes mid-answer is worse.
   */
  function screenIsIdle() {
    if (CONFIRMING) return false;
    if (PERSON || GROUP) return false;
    if (STEP === 'names') return !Object.keys(TICKED).length && !searchInUse();
    return STEP === 'events' && !Object.keys(HERE_FOR).length;
  }

  /**
   * SOMEBODY IS TYPING THEIR NAME. A redraw rebuilds <main>, which throws the
   * search box away with whatever was in it — so the half-minute re-read used
   * to wipe a name mid-word. The box counts as in use while it holds text or
   * has focus; the held-back day (PENDING) is applied by applyPendingDay()
   * once it is empty and blurred.
   */
  function searchInUse() {
    var box = document.getElementById('search');
    if (!box) return false;
    return box === document.activeElement || !!box.value.trim();
  }

  function applyPendingDay() {
    if (!PENDING || !DAY || !screenIsIdle()) return;
    DAY = PENDING;
    PENDING = null;
    reapplyLocalSignIns();
    draw();
  }

  // --------------------------------------------------------------------- draw
  function draw() {
    if (PENDING && screenIsIdle()) { DAY = PENDING; PENDING = null; reapplyLocalSignIns(); }
    var main = document.getElementById('app');
    var setupBtn = document.getElementById('setupbtn');
    main.innerHTML = '';
    document.getElementById('subheading').textContent = (STEP === 'setup' || !SETUP)
      ? 'Set up this tablet'
      : (SETUP.location + ' — ' + ((DAY && DAY.dateLabel) || SETUP.dateKey));
    if (STEP === 'setup' || !SETUP) { setupBtn.classList.add('hide'); return drawSetup(main); }
    setupBtn.classList.remove('hide');
    if (!DAY) return drawEmpty(main);
    if (STEP === 'events') return drawEvents(main);
    if (STEP === 'person') return drawPerson(main);
    if (STEP === 'group') return drawGroup(main);
    if (STEP === 'walkin') return drawWalkIn(main);
    if (STEP === 'volunteer') return drawVolunteer(main);
    drawNames(main);
  }

  /**
   * NOTHING TO SHOW YET. While the read is under way: a spinner and one line,
   * and NO button — "Try again" beside a list that is still loading invites a
   * second tap on a read that was about to land. The button appears only once
   * the read has failed or timed out (busy is false again by then).
   */
  function drawEmpty(main) {
    var box = el('div', 'loading', '');
    box.setAttribute('role', 'status');
    if (busy) {
      box.appendChild(el('div', 'spinner', ''));
      box.appendChild(el('p', 'msg', 'Reading the list…'));
      main.appendChild(box);
      return;
    }
    box.appendChild(el('p', 'msg', 'The list did not load.'));
    box.appendChild(button('big', 'Try again', function () { loadDay(); }));
    main.appendChild(box);
  }

  // SCREEN 1 — set this tablet up: which door, and which day.
  function drawSetup(main) {
    var chosenLoc = (SETUP && SETUP.location) || OPTS.location || '';
    var chosenDay = (SETUP && SETUP.dateKey) || OPTS.todayKey;
    main.appendChild(el('h2', '', 'Which building?'));
    main.appendChild(el('p', 'hint',
      'This is remembered on this tablet. Change it any time with the button at the top.'));
    var grid = el('div', 'cards', '');
    (OPTS.locations || []).forEach(function (loc) {
      var b = document.createElement('button');
      b.className = 'card' + (loc === chosenLoc ? ' pick' : '');
      b.textContent = loc;
      b.onclick = function () { chosenLoc = loc; drawSetupAgain(chosenLoc, dateBoxValue(chosenDay)); };
      grid.appendChild(b);
    });
    if (!(OPTS.locations || []).length) {
      main.appendChild(el('p', 'hint',
        'This workbook has no locations set up yet — add them on the Config tab.'));
    }
    main.appendChild(grid);

    main.appendChild(el('h2', '', 'Which day?'));
    main.appendChild(el('p', 'hint', 'Today, unless you are setting the tablet up ahead of time.'));
    var wrap = document.createElement('div');
    var date = document.createElement('input');
    date.type = 'date';
    date.id = 'setupdate';
    date.setAttribute('autocomplete', 'off');
    date.value = chosenDay;
    wrap.appendChild(date);
    main.appendChild(wrap);
    main.appendChild(button('plain', 'Use today', function () {
      document.getElementById('setupdate').value = OPTS.todayKey;
    }));

    main.appendChild(el('h2', '', 'Keyboard'));
    main.appendChild(el('p', 'hint',
      'For a tablet whose own keyboard is hidden or gets in the way. Remembered on this tablet.'));
    // A LARGE SWITCH, NOT A TINY BOX: the whole row is the target and says its
    // state in words (On / Off), at a size a volunteer can hit and read.
    var kbWrap = document.createElement('button');
    kbWrap.type = 'button';
    kbWrap.className = 'switch';
    kbWrap.setAttribute('role', 'switch');
    function paintKb() {
      kbWrap.setAttribute('aria-checked', KEYBOARD_ON ? 'true' : 'false');
      kbWrap.className = 'switch' + (KEYBOARD_ON ? ' on' : '');
      kbWrap.innerHTML = '';
      kbWrap.appendChild(el('span', 'lbl', 'Show touch screen keyboard'));
      kbWrap.appendChild(el('span', 'state', KEYBOARD_ON ? 'ON' : 'OFF'));
    }
    kbWrap.onclick = function () { setKeyboardOn(!KEYBOARD_ON); paintKb(); };
    paintKb();
    main.appendChild(kbWrap);

    var go = button('big', 'Start', function () {
      var day = document.getElementById('setupdate').value || OPTS.todayKey;
      if (!chosenLoc) return say('Pick a building first.', 'err');
      SETUP = { location: chosenLoc, dateKey: day };
      writeSetup(SETUP);
      hideStatus();
      STEP = 'names';
      DAY = null;
      loadDay();
    });
    main.appendChild(go);
    main.appendChild(footer(true));
  }

  /** Redrawing setup without losing what has been typed into the date box. */
  function drawSetupAgain(loc, dayValue) {
    SETUP = { location: loc, dateKey: dayValue || OPTS.todayKey };
    draw();
  }

  function dateBoxValue(fallback) {
    var box = document.getElementById('setupdate');
    return (box && box.value) || fallback || OPTS.todayKey;
  }

  // SCREEN 2 — THE FIRST QUESTION, AND IT IS ASKED OF THE PERSON.
  //
  // EVERY EVENT, WHETHER OR NOT ANYBODY IS REGISTERED FOR IT. A drop-in with
  // no form has no registrations by definition, and a class whose form went
  // out yesterday may have none yet — an event missing from this screen is a
  // person who cannot say why they came.
  //
  // NOTHING IS TICKED TO BEGIN WITH. This is a question, not a filter with a
  // default: a screen that arrives with four things already ticked is a screen
  // somebody taps Continue on, and then everybody is signed in for everything.
  function drawEvents(main) {
    if (DAY.dateKey !== OPTS.todayKey) main.appendChild(offDayBanner());
    main.appendChild(el('h2', '', 'What are you here for today?'));
    main.appendChild(el('p', 'hint',
      'Tap the one you are here for, then find your name on the next screen. To pick more ' +
      'than one, tick the boxes and press Continue.'));

    var choices = eventChoices();
    var list = el('ul', 'list events', '');
    choices.forEach(function (choice) { list.appendChild(eventChoiceItem(choice)); });
    if (!choices.length) {
      list.appendChild(el('p', 'hint',
        'Nothing is on at ' + DAY.location + ' on ' + DAY.dateLabel + '. ' +
        'You can still sign in — tap the button below.'));
    }
    main.appendChild(list);

    var go = button('big', choices.length ? 'Continue' : 'Find my name', function () {
      if (choices.length && !hereForCount()) {
        return say('Tap what you are here for first.', 'err');
      }
      hideStatus();
      SHOW_ALL = !choices.length;
      STEP = 'names';
      draw();
      window.scrollTo(0, 0);
    });
    go.id = 'go';
    main.appendChild(go);

    // THE WAY PAST THE QUESTION, and it is deliberately the quiet button. It
    // is for the person who cannot work out which of two classes is theirs and
    // for the volunteer helping them — not the path a queue takes, because the
    // whole point of the question above is the short list it produces.
    main.appendChild(button('plain', 'Not sure? Show everyone here today', function () {
      HERE_FOR = {};
      SHOW_ALL = true;
      hideStatus();
      STEP = 'names';
      draw();
      window.scrollTo(0, 0);
    }));
    // VOLUNTEERS HAVE THEIR OWN DOOR (99zzp). Signing in for a program counts
    // somebody as ATTENDING it, and a volunteer is working, not attending — so
    // they log their hours here instead, and nothing lands on the roster. Only
    // on today's list: hours are a record of a day that is happening.
    if (DAY.dateKey === OPTS.todayKey) {
      main.appendChild(button('plain', "I'm here to volunteer", function () {
        HERE_FOR = {};
        VOL = null;
        hideStatus();
        STEP = 'volunteer';
        draw();
        window.scrollTo(0, 0);
      }));
    }
    main.appendChild(footer());
  }

  /**
   * The day as a list of things that can be tapped — every program, and the
   * meal if there is one to have. Lunch is on this screen because at this
   * centre it is one of the things people come for, and somebody here only for
   * the meal is somebody with an honest answer to give.
   */
  function eventChoices() {
    var out = [];
    (DAY.programs || []).forEach(function (program) {
      out.push({
        value: program.value,
        title: program.title,
        time: program.time || '',
        byAppointment: !!program.byAppointment,
        leaders: program.leaders || [],
        startMin: typeof program.startMin === 'number' ? program.startMin : null,
        endMin: typeof program.endMin === 'number' ? program.endMin : null
      });
    });
    var lunch = DAY.lunch || {};
    if (lunch.value && lunch.offered) {
      out.push({
        value: lunch.value,
        title: 'Lunch' + (lunch.dish ? ' — ' + lunch.dish : ''),
        time: lunch.type && lunch.type !== 'Not Serving' ? lunch.type : '',
        isLunch: true
      });
    }
    return sortByTime(out);
  }

  var SOON_MIN = 60;   // "Starting soon" means within this many minutes

  /** Minutes since midnight on THIS tablet — only meaningful on the day it is set for. */
  function nowMinutes() {
    if (!DAY || DAY.dateKey !== OPTS.todayKey) return null;
    var d = new Date();
    return d.getHours() * 60 + d.getMinutes();
  }

  /**
   * WHERE A PROGRAM IS IN THE DAY: 'now' (started, not ended), 'soon' (starts
   * within SOON_MIN), 'later', 'ended', or '' when there is no time to judge
   * (an always-open event, lunch, another day). A program with a start but no
   * end counts as 'now' for the first hour — a door is not the place to guess
   * a class is over — and as 'ended' after that.
   */
  function timeStatus(choice, now) {
    if (now === null || choice.startMin === null || choice.startMin === undefined) return '';
    var end = typeof choice.endMin === 'number' ? choice.endMin : choice.startMin + 60;
    if (now >= end) return 'ended';
    if (now >= choice.startMin) return 'now';
    if (choice.startMin - now <= SOON_MIN) return 'soon';
    return 'later';
  }

  /** On now, then soon, then by start time, then untimed, then what is over. */
  function sortByTime(list) {
    var now = nowMinutes();
    var rank = { now: 0, soon: 1, later: 2, '': 3, ended: 4 };
    list.forEach(function (c, i) { c.status = timeStatus(c, now); c.seq = i; });
    return list.slice().sort(function (a, b) {
      var d = rank[a.status] - rank[b.status];
      if (d) return d;
      var as = typeof a.startMin === 'number' ? a.startMin : 1e6;
      var bs = typeof b.startMin === 'number' ? b.startMin : 1e6;
      return (as - bs) || (a.seq - b.seq);
    });
  }

  /**
   * One event as a tick. NO COUNT OF WHO IS SIGNED UP: this screen is read by
   * members now, and how many people are registered for a class is an internal
   * number that answers no question the person tapping it has.
   */
  function eventChoiceItem(choice) {
    var on = isHereFor(choice.value);
    var li = el('li', 'item go' + (on ? ' on' : ''), '');
    // ONE STOP PER TILE. The whole tile is the button — focusable, Enter/Space
    // press it — and the little box inside is for touch only (tabindex -1), so
    // a keyboard or switch user meets each program once, not twice.
    li.setAttribute('role', 'button');
    li.setAttribute('tabindex', '0');
    li.setAttribute('aria-label', choice.title + (choice.time ? ', ' + choice.time : ''));
    li.setAttribute('aria-pressed', on ? 'true' : 'false');
    // THE BOX TICKS; ANYWHERE ELSE ON THE ROW GOES ON. Tapping a program is
    // "this is the one" — it is added to whatever is ticked and the name list
    // opens. Ticking several is the box, then Continue.
    var label = document.createElement('label');
    label.className = 'tickzone';
    var box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = on;
    box.disabled = busy;
    box.setAttribute('tabindex', '-1');
    box.setAttribute('aria-hidden', 'true');
    box.onchange = function () {
      if (box.checked) HERE_FOR[choice.value] = true; else delete HERE_FOR[choice.value];
      li.className = 'item go' + (box.checked ? ' on' : '') + (choice.status ? ' t-' + choice.status : '');
      li.setAttribute('aria-pressed', box.checked ? 'true' : 'false');
    };
    function goOn() {
      HERE_FOR[choice.value] = true;
      hideStatus();
      SHOW_ALL = false;
      STEP = 'names';
      draw();
      window.scrollTo(0, 0);
    }
    li.onclick = function (e) {
      if (busy) return;
      var t = e.target;
      while (t && t !== li) { if (t === label) return; t = t.parentNode; }
      goOn();
    };
    li.onkeydown = function (e) {
      if (busy || e.target !== li) return;
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); goOn(); }
    };
    var what = el('div', 'what', '');
    var meta = [];
    if (choice.time) meta.push(choice.time);
    // Said here as well as on the confirm screen, because somebody who taps an
    // appointment program and then finds they cannot be booked into it has
    // been sent round a loop the door could have opened flat.
    if (choice.byAppointment) meta.push('Booked by appointment — see a staff member');
    // WHO LEADS IT (99zzp) — the name members know the class by as often as its
    // title, and the reason a leader at the door knows not to sign in here.
    if (choice.leaders && choice.leaders.length) meta.push('Led by ' + choice.leaders.join(' & '));
    var badge = choice.status === 'now' ? '<span class="when now">HAPPENING NOW</span>'
      : (choice.status === 'soon' ? '<span class="when soon">STARTING SOON</span>' : '');
    what.innerHTML = badge + '<span class="title">' + esc(choice.title) + '</span>' +
      (meta.length ? '<span class="meta' + (choice.byAppointment ? ' warn' : '') + '">' +
        esc(meta.join(' · ')) + '</span>' : '');
    if (choice.status) li.className += ' t-' + choice.status;
    label.appendChild(box);
    li.appendChild(label);
    li.appendChild(what);
    return li;
  }

  function isHereFor(value) { return !!HERE_FOR[value]; }
  function hereForCount() { return Object.keys(HERE_FOR).length; }

  /** Whether the day's meal is one of the things they said they are here for. */
  function lunchHereFor() {
    var lunch = DAY.lunch || {};
    return !!(lunch.value && isHereFor(lunch.value));
  }

  /** The one banner both the events screen and the name list need. */
  function offDayBanner() {
    return el('div', 'banner',
      'This tablet is set up for ' + DAY.dateLabel + ', which is not today. ' +
      'Everything signed in here is recorded against that date.');
  }

  // SCREEN 3 — everybody expected, A–Z, and a box to type your name under them.
  function drawNames(main) {
    if (DAY.dateKey !== OPTS.todayKey) main.appendChild(offDayBanner());

    // WHAT THIS LIST IS OF, AND ONE TAP BACK TO CHANGING IT. Said in words
    // rather than left to be inferred from who is missing: a filtered list
    // and an empty one look identical to somebody who does not know a filter
    // is on — and the person reading it answered the question a moment ago,
    // so it is also how they check the tablet heard them.
    var backToPrograms = button('plain back', '← Back to programs', function () {
      // BACKING OUT IS STARTING OVER: what was ticked on the way in is one
      // person's answer, and the next hand on the tablet must not inherit it.
      HERE_FOR = {}; TICKED = {}; SHOW_ALL = false;
      STEP = 'events'; hideStatus(); draw(); window.scrollTo(0, 0);
    });
    backToPrograms.style.marginTop = '0';
    main.appendChild(backToPrograms);

    var bar = el('div', '', '');
    bar.id = 'groupbar';
    main.appendChild(bar);
    refreshGroupBar();

    var people = (DAY.people || []).filter(personIsSelected).sort(function (a, b) {
      var d = sortKey(a.name).localeCompare(sortKey(b.name));
      return d || a.name.localeCompare(b.name);
    });
    var present = {};
    (DAY.people || []).forEach(function (q) { present[String(q.name || '').trim().toLowerCase()] = true; });
    var past = (DAY.past || []).filter(pastIsSelected).filter(function (entry) {
      return !present[String(entry.name || '').trim().toLowerCase()];
    }).sort(function (a, b) {
      var d = sortKey(a.name).localeCompare(sortKey(b.name));
      return d || a.name.localeCompare(b.name);
    });

    // WHAT THIS LIST IS OF — and when there IS no list, only how to type.
    // "Tap your name" over a list of nobody, with "Nobody is signed up" under
    // it, tells a member two things that cannot both help them; the typing
    // instructions are the whole of what this screen has to say then.
    if (people.length) {
      main.appendChild(el('h2', '', 'Tap your name'));
      main.appendChild(el('p', 'hint',
        'Signed up for ' + whatIsShowing() + '. Tap a name to sign in one person. ' +
        'To sign in several people together, tick the box beside each name.'));
      drawNameGrid(main, people);
    } else if (!past.length) {
      main.appendChild(el('h2', '', 'Type your name'));
      main.appendChild(el('p', 'hint', 'Type your name in the box below, then tap the big button.'));
    }

    // SECTION 2 — THE REGULARS. Somebody who has been to these same programs
    // in the last two months and is not down for today: the drop-in class
    // nobody registers for, the member who always just turns up. Tapping one
    // is the same personal screen as anybody else's, already ticked for what
    // this tablet is for — which is what it takes the place of, a volunteer
    // typing a name they have known for years into the search box every week.
    if (past.length) {
      main.appendChild(el('h2', '', 'Here recently'));
      main.appendChild(el('p', 'hint',
        'Came to ' + whatIsShowing() + ' in the last two months, and is not signed up for ' +
        'today. Tap a name to sign in.'));
      drawNameGrid(main, past.map(pastPerson));
    }

    // NOT ON THE LIST? TYPE YOUR NAME. This is the whole of what used to be the
    // walk-in box: somebody on the member roll is found and opened on the same
    // personal screen as anybody on the list, and somebody who is not is simply
    // carried on with the name they typed (drawSearchResults()). The word
    // "walk-in" is never said to them — it is our word for them, not theirs,
    // and a separate button for it read as a second, harder way in.
    if (people.length || past.length) main.appendChild(el('h2', '', 'Not seeing your name?'));
    var typeBlock = el('div', '', '');
    typeBlock.id = 'typeblock';
    main.appendChild(typeBlock);
    var searchLabel = el('label', 'field', 'Type your name');
    searchLabel.setAttribute('for', 'search');
    typeBlock.appendChild(searchLabel);
    var box = document.createElement('input');
    box.type = 'text';
    box.id = 'search';
    box.placeholder = 'First or last name';
    noSuggest(box, 'words');
    box.setAttribute('enterkeyhint', 'search');
    box.oninput = function () { drawSearchResults(); if (!box.value.trim()) applyPendingDay(); };
    box.addEventListener('blur', function () { window.setTimeout(applyPendingDay, 0); });
    typeBlock.appendChild(box);
    var results = el('div', '', '');
    results.id = 'results';
    results.style.marginTop = '10px';
    typeBlock.appendChild(results);
    if (!(DAY.members || []).length) {
      main.appendChild(el('p', 'hint',
        'The member directory is empty — run "Update Everything Now" in the workbook to build it. ' +
        'Anybody can still type their name above to sign in.'));
    }
    main.appendChild(footer());
  }

  /**
   * A-Z HEADINGS, off the surname — which is how a list of people is read, and
   * the only thing that makes a screen of eighty names usable without a
   * search. Each letter is a real heading over its own two-column grid. Shared
   * by both sections, so the regulars underneath are scanned exactly the way
   * the registered names above them are.
   */
  function drawNameGrid(main, people) {
    var letter = null;
    var grid = null;
    people.forEach(function (p) {
      var l = (sortKey(p.name).charAt(0) || '#').toUpperCase();
      if (l !== letter) {
        letter = l;
        main.appendChild(el('div', 'letter', l));
        grid = el('div', 'cards names', '');
        main.appendChild(grid);
      }
      grid.appendChild(personTile(p));
    });
  }

  /** What the sections are about, in the words the person tapped. */
  function whatIsShowing() {
    if (SHOW_ALL) return 'anything at ' + DAY.location + ' on ' + DAY.dateLabel;
    var names = eventChoices()
      .filter(function (choice) { return isHereFor(choice.value); })
      .map(function (choice) { return choice.title; });
    if (!names.length) return 'nothing yet';
    if (names.length > 3) return names.length + ' things';
    return names.join(', ');
  }

  /**
   * IS THIS PERSON ONE OF THE ONES THIS TABLET IS FOR? Their own sessions, or
   * their meal if the meal is ticked — and a host counts for anything one of
   * their guests holds, because a party is signed in on one card and hiding
   * the host would hide the guest with them.
   */
  function personIsSelected(p) {
    if (SHOW_ALL) return true;
    if (lunchHereFor() && p.lunchRegistered) return true;
    if ((p.registered || []).some(isHereFor)) return true;
    return (p.guests || []).some(function (g) {
      return (lunchHereFor() && g.lunchRegistered) || (g.registered || []).some(isHereFor);
    });
  }

  /** The same question of a regular, asked of the programs they used to come to. */
  function pastIsSelected(entry) {
    if (SHOW_ALL) return true;
    return (entry.values || []).some(isHereFor);
  }

  /**
   * A REGULAR AS A PERSON THE REST OF THIS PAGE UNDERSTANDS. They hold no rows
   * today, so their registered list is empty and every screen after this treats
   * them as the walk-in they are — what they carry instead is "was", the sessions
   * they used to come to, which is what choose() ticks for them.
   */
  function pastPerson(entry) {
    return {
      name: entry.name, key: entry.key, phone: entry.phone || '',
      registered: [], attended: [], household: [], guests: [],
      lunchRegistered: false, here: false,
      was: (entry.values || []).slice(),
      lastLabel: entry.lastLabel || ''
    };
  }

  /**
   * Sorted and headed on the LAST WORD OF THE NAME — the surname, usually.
   *
   * A TRAILING PARENTHETICAL IS NOT PART OF THE NAME. Somebody typed into a
   * registration as "Robert Klein (wheelchair)" or "Jane Doe (grandmother)"
   * still surnames Klein and Doe — the parenthetical is a note that rode along
   * on the name field, and without stripping it first, sortKey() would read it
   * as the last word and file the card under "(" instead of under K or D.
   */
  function sortKey(name) {
    var stripped = String(name || '').replace(/\\s*\\([^()]*\\)\\s*$/, '').trim();
    var parts = (stripped || String(name || '').trim()).split(/\\s+/);
    return (parts.length ? parts[parts.length - 1] : String(name || '')).toUpperCase();
  }

  /**
   * DOES THIS PERSON MATCH WHAT WAS TYPED? Every typed word has to be the START
   * of some word of the name (first name, last name, middle name, or a
   * nickname the roll carries in the search field) — "mar" finds Mary Smith and
   * Tom Marsh, but not Tamara Jones or Rosemary Lee, which "anywhere in the
   * string" matching buried them among.
   */
  function nameMatches(member, needle) {
    var hay = String(member.search || member.name || '').toLowerCase();
    var words = hay.split(/[\\s,.()"\\-]+/).filter(Boolean);
    var typedWords = needle.split(/\\s+/).filter(Boolean);
    if (!typedWords.length) return false;
    return typedWords.every(function (t) {
      return words.some(function (w) { return w.indexOf(t) === 0; });
    });
  }

  var SIGN_IN_AS_MIN = 3;  // characters before "Sign in as …" is enabled

  /**
   * MATCHES FIRST, THEN THE BIG BUTTON. Anybody the roll knows is offered as a
   * card; the name as typed is offered last as "Sign in as …", enabled only
   * once there are enough letters for it to be a name rather than a slip of
   * the thumb. The matches sit in their own scrolling box with the button
   * BELOW it (outside the scroll), so on a short screen with the keyboard up
   * the button stays on screen while the list scrolls — see capResults().
   */
  function drawSearchResults() {
    var typed = document.getElementById('search').value.trim();
    var needle = typed.toLowerCase();
    var box = document.getElementById('results');
    box.innerHTML = '';
    if (!needle) return;
    // MATCHED ON EVERY SPELLING, not just the one on the row: the search field carries
    // the nickname a form's parenthetical was holding ("Robert (Bob) Kaplan"),
    // so a volunteer typing what they actually call somebody finds them. See
    // memberSearchNames() in 77_households_and_names.gs.
    var hits = needle.length < 2 ? [] : (DAY.members || []).filter(function (m) {
      return nameMatches(m, needle);
    }).slice(0, 24);
    // The roll is not the only place a name lives: somebody expected today who
    // is not on Member_Roll yet is still on the day's list.
    if (needle.length >= 2) {
      var seen = {};
      hits.forEach(function (m) { seen[m.key] = true; });
      (DAY.people || []).forEach(function (p) {
        if (!seen[p.key] && !p.isGuest && nameMatches(p, needle) && hits.length < 24) {
          seen[p.key] = true;
          hits.push({ name: p.name, key: p.key });
        }
      });
    }
    var list = el('div', 'cards matches', '');
    list.id = 'matches';
    if (hits.length) {
      var hint = el('p', 'hint', 'Is this you? Tap your name.');
      hint.style.gridColumn = '1 / -1';
      hint.style.margin = '0';
      list.appendChild(hint);
    }
    hits.forEach(function (m) {
      var person = null;
      (DAY.people || []).forEach(function (p) { if (p.key === m.key) person = p; });
      list.appendChild(personTile(person || {
        name: m.name, key: m.key, registered: [], attended: [], lunchRegistered: false, here: false
      }));
    });
    if (hits.length) box.appendChild(list);
    var ready = typed.length >= SIGN_IN_AS_MIN;
    var asTyped = button('big', 'Sign in as ' + typed, function () { startWalkIn(typed); });
    asTyped.id = 'astyped';
    asTyped.disabled = busy || !ready;
    asTyped.style.marginTop = '12px';
    box.appendChild(asTyped);
    if (!ready) {
      box.appendChild(el('p', 'hint', 'Keep typing — the button works once you have typed your name.'));
    } else if (!hits.length) {
      box.appendChild(el('p', 'hint', 'Not on our list yet — that is fine. Tap the button to carry on.'));
    }
    capResults();
    // Every keystroke redraws this box; keep the box and the button under it
    // in view above whatever keyboard is up.
    keepInView(document.getElementById('search'), asTyped);
  }

  /**
   * A NAME CARD WITH A TICK BESIDE IT. The card still signs in that one person
   * (choose()); the box collects people for ONE confirm screen (drawGroup()).
   * Ticking redraws nothing — the search box above may be mid-word.
   */
  function personTile(p) {
    var wrap = el('div', 'cardwrap' + (TICKED[p.key] ? ' picked' : ''), '');
    wrap.appendChild(personCard(p));
    var zone = document.createElement('label');
    zone.className = 'tickzone';
    var box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = !!TICKED[p.key];
    box.disabled = busy;
    box.setAttribute('tabindex', '-1');
    box.setAttribute('aria-label', 'Add ' + p.name + ' to a group sign-in');
    box.onchange = function () {
      if (box.checked) TICKED[p.key] = p; else delete TICKED[p.key];
      if (Object.keys(TICKED).length > DOOR_GROUP_MAX) {
        delete TICKED[p.key];
        box.checked = false;
        say('Up to ' + DOOR_GROUP_MAX + ' people can sign in together.', 'err');
      }
      wrap.className = 'cardwrap' + (TICKED[p.key] ? ' picked' : '');
      refreshGroupBar();
    };
    zone.appendChild(box);
    wrap.appendChild(zone);
    return wrap;
  }

  function refreshGroupBar() {
    var bar = document.getElementById('groupbar');
    if (!bar) return;
    bar.innerHTML = '';
    var n = Object.keys(TICKED).length;
    if (!n) return;
    bar.appendChild(button('big submit', 'Submit ' + n + (n === 1 ? ' person' : ' people'), startGroup));
    bar.firstChild.style.marginTop = '0';
  }

  function personCard(p) {
    var b = document.createElement('button');
    b.className = 'card' + (p.here ? ' here' : '');
    b.disabled = busy;
    var bits = [];
    if (p.here) bits.push('Already signed in');
    if ((p.registered || []).length) bits.push((p.registered || []).map(titleOf).join(', '));
    if (p.lunchRegistered) bits.push('lunch ordered');
    // A REGULAR SAYS WHEN, AND WHAT FOR. Without it the card is a bare name in
    // a section headed "Here recently", which reads as a claim the workbook
    // cannot make about today — this is the evidence behind the offer.
    if (!(p.registered || []).length && (p.was || []).length) {
      bits.push('Not signed up today — usually ' + p.was.map(titleOf).join(', '));
      if (p.lastLabel) bits.push('last here ' + p.lastLabel);
    }
    // GUESTS LIVE UNDER THE MEMBER WHO BROUGHT THEM (see readWalkInDay()'s
    // guest-folding), not as cards of their own — one line here says who else
    // is in the party, and tapping this card signs the whole party in.
    if ((p.guests || []).length) {
      bits.push('with ' + (p.guests.length === 1 ? 'guest' : 'guests') + ': ' +
        p.guests.map(function (g) { return g.name; }).join(', '));
    }
    // AN ORPHAN GUEST — the host is not expected today, so there is no party
    // to fold this card into. Labelled rather than left to read as a stranger.
    if (p.guestOf) bits.push('guest of ' + p.guestOf);
    // The household on the card as well as on the screen behind it, so a
    // volunteer scanning the list can see that finding one of them is enough.
    if ((p.household || []).length) {
      bits.push('with ' + p.household.map(function (m) { return m.name; }).join(', '));
    }
    b.innerHTML = esc(p.name) + (bits.length ? '<span class="meta">' + esc(bits.join(' · ')) + '</span>' : '');
    b.onclick = function () { choose(p, true); };
    return b;
  }

  /**
   * WHAT A PERSON STARTS WITH TICKED — the four fallbacks choose() explains,
   * shared by the single confirm screen and the group's.
   */
  function defaultPicks(p) {
    var picked = {};
    (p.registered || []).forEach(function (v) { if (isHereFor(v)) picked[v] = true; });
    if (!Object.keys(picked).length) {
      (p.was || []).forEach(function (v) { if (isHereFor(v)) picked[v] = true; });
    }
    if (!Object.keys(picked).length) {
      Object.keys(HERE_FOR).forEach(function (v) { picked[v] = true; });
    }
    if (!Object.keys(picked).length) {
      (p.registered || []).forEach(function (v) { picked[v] = true; });
    }
    // LAST OF ALL, WHAT THEY USUALLY COME TO. Only reachable through "Show
    // everyone here today", where nothing was tapped at the door and a regular
    // holds no rows for today — without this that person's confirm screen is
    // blank and Confirm refuses, which is the one path this screen must not
    // have.
    if (!Object.keys(picked).length) {
      (p.was || []).forEach(function (v) { picked[v] = true; });
    }
    return picked;
  }

  // THREE TAPS: the program, the name, done. A name tapped on the list signs
  // that person in at once for what the first screen and the workbook already
  // say (instant); the confirm screen is only for a card that arrives with
  // nothing to sign in for, where it is the place to tick something.
  function choose(p, instant) {
    PERSON = p;
    // WHAT THEY SAID AT THE DOOR, CROSSED WITH WHAT THE WORKBOOK EXPECTS OF
    // THEM. Somebody registered for Chair Yoga who tapped Chair Yoga two
    // screens ago has answered this question twice already; the screen is a
    // CONFIRMATION of that, with every tick live so changing one is the same
    // tap. A person registered for four things today is not asked which — they
    // told the door on the way in.
    //
    // FOUR FALLBACKS, IN ORDER, AND NONE OF THEM LEAVES THE SCREEN EMPTY: what
    // they are registered for out of what they tapped; what a regular usually
    // comes to out of what they tapped (they hold no rows today — this is what
    // the "Here recently" section signs somebody in for); what they tapped,
    // for somebody found through the search box who is registered for none of
    // it; and then their own registrations. A confirm screen with nothing on
    // it is a person told to see a staff member for no reason.
    PICKED = defaultPicks(p);
    LUNCH = !!p.lunchRegistered || lunchHereFor();
    PARTY = {};
    (p.household || []).forEach(function (m) {
      if (m.expected && !m.here) PARTY[m.key] = true;
    });
    RECURRING = 'none';
    MEMBER = '';
    SHOW_MORE = false;
    if (instant && !busy && (Object.keys(PICKED).length || LUNCH)) {
      var lines = [{ name: p.name, what: picksText(PICKED, LUNCH) }];
      (p.guests || []).forEach(function (g) { lines.push({ name: g.name, what: 'guest of ' + p.name }); });
      (p.household || []).forEach(function (m) {
        if (PARTY[m.key] && !m.here) lines.push({ name: m.name, what: picksText(m.registered || [], m.lunchRegistered) });
      });
      return askConfirm(lines, submit, function () { PERSON = null; PICKED = {}; LUNCH = false; PARTY = {}; });
    }
    STEP = 'person';
    draw();
    window.scrollTo(0, 0);
  }

  // SCREEN 4 — one person: everything they are down for today, to confirm.
  // The programs a confirm screen lists: what this person is down for or has
  // ticked, until "Add another event" is pressed. Never an empty list.
  function confirmPrograms(who, picked) {
    var all = DAY.programs || [];
    if (SHOW_MORE) return all;
    var mine = all.filter(function (p) {
      return picked[p.value] || (who.registered || []).indexOf(p.value) !== -1;
    });
    return mine.length ? mine : all;
  }

  // Body on the left; a sticky rail on the right with one big Submit and a
  // small "Add another event" (gone once pressed — everything is showing).
  function confirmLayout(main, body, submitFn, hasMore) {
    var wrap = el('div', 'cwrap', '');
    var rail = el('div', 'crail', '');
    var go = button('big submit', 'Submit', submitFn);
    go.id = 'go';
    go.disabled = busy;
    rail.appendChild(go);
    if (hasMore && !SHOW_MORE) {
      rail.appendChild(button('plain', '+ Add another event', function () { SHOW_MORE = true; draw(); }));
    }
    wrap.appendChild(body);
    wrap.appendChild(rail);
    main.appendChild(wrap);
  }

  function drawPerson(main) {
    var page = main;
    main = el('div', 'cbody', '');
    main.appendChild(el('h2', '', 'Hello, ' + PERSON.name));
    main.appendChild(el('p', 'hint', (PERSON.registered || []).length
      ? 'This is what you are down for on ' + DAY.dateLabel +
        '. Change anything that is wrong, then confirm.'
      : 'You are not signed up for anything on ' + DAY.dateLabel + ' yet — ' +
        'what this tablet is for is ticked below. Change anything that is wrong, then confirm.'));
    // CONFIRMING FOR THE WHOLE PARTY. A guest nested under this person has no
    // screen of their own — tapping "Confirm and sign in" below signs them in
    // too, for whatever they are down for with this person (see walkInSignIn()).
    if ((PERSON.guests || []).length) {
      main.appendChild(el('p', 'hint',
        'Signing in with ' + PERSON.guests.map(function (g) { return g.name; }).join(', ') + '.'));
    }

    var list = el('ul', 'list', '');
    confirmPrograms(PERSON, PICKED).forEach(function (program) { list.appendChild(programItem(program)); });
    if (!(DAY.programs || []).length) {
      list.appendChild(el('p', 'hint', 'No programs are on at ' + DAY.location + ' that day.'));
    }
    main.appendChild(list);

    // THE HOUSEHOLD, AFTER THE PROGRAMS AND BEFORE THE MEAL. A couple arrive
    // together and are two members with two sets of rows; this is the one tap
    // that stops the volunteer scrolling back up the alphabet to do the second
    // one. Each is signed in for WHAT THEY THEMSELVES ARE DOWN FOR — the ticks
    // above are this person's, not the household's — except somebody the
    // workbook is not expecting today, who comes in on the ticks above because
    // there is nothing else to put them on.
    if ((PERSON.household || []).length) {
      main.appendChild(el('h3', '', 'Signing in with'));
      var party = el('ul', 'list', '');
      PERSON.household.forEach(function (m) { party.appendChild(householdItem(m)); });
      main.appendChild(party);
    }

    var lunchList = el('ul', 'list', '');
    lunchList.appendChild(lunchItem(!!PERSON.lunchRegistered));
    main.appendChild(lunchList);

    main.appendChild(button('plain back', '← Not you? Back to the list', function () {
      PERSON = null; STEP = 'names'; draw();
    }));
    confirmLayout(page, main, submit, confirmPrograms(PERSON, PICKED).length < (DAY.programs || []).length);
  }

  // SCREEN 4b — several people at once: one confirm screen, each person's own ticks.
  function startGroup() {
    var people = Object.keys(TICKED).map(function (k) { return TICKED[k]; });
    if (!people.length) return;
    SHOW_MORE = false;
    GROUP = people.map(function (p) {
      return { person: p, picked: defaultPicks(p), lunch: !!p.lunchRegistered || lunchHereFor() };
    });
    PERSON = null;
    hideStatus();
    var ready = GROUP.every(function (g) { return Object.keys(g.picked).length || g.lunch; });
    if (ready) {
      return askConfirm(GROUP.map(function (g) {
        return { name: g.person.name, what: picksText(g.picked, g.lunch) };
      }), submitGroup, function () { GROUP = null; });
    }
    STEP = 'group';
    draw();
    window.scrollTo(0, 0);
  }

  // What somebody is being signed in for, in words: the programs, then lunch.
  function picksText(picked, lunch) {
    var values = Array.isArray(picked) ? picked : Object.keys(picked || {});
    var bits = values.map(titleOf);
    if (lunch) bits.push('Lunch');
    return bits.join(' · ');
  }

  // THE THIRD TAP. Full-screen, names and events in large type, one huge
  // Confirm and one large Back. Built with textContent: the names are typed.
  function askConfirm(lines, onYes, onNo) {
    var box = document.getElementById('confirm');
    box.innerHTML = '';
    var sheet = el('div', 'sheet', '');
    sheet.appendChild(el('h2', '', lines.length > 1 ? 'Sign in these ' + lines.length + ' people?' : 'Sign in?'));
    lines.forEach(function (l) {
      var w = el('div', 'who', '');
      w.appendChild(el('div', 'n', l.name));
      if (l.what) w.appendChild(el('div', 'e', l.what));
      sheet.appendChild(w);
    });
    var btns = el('div', 'btns', '');
    var no = el('button', 'no', '← Back');
    no.onclick = function () { closeConfirm(); if (onNo) onNo(); };
    var yes = el('button', 'yes', 'Confirm');
    yes.id = 'go';
    yes.onclick = function () { closeConfirm(); onYes(); };
    btns.appendChild(no);
    btns.appendChild(yes);
    sheet.appendChild(btns);
    box.appendChild(sheet);
    CONFIRMING = true;
    box.classList.remove('hide');
  }

  function closeConfirm() {
    CONFIRMING = false;
    document.getElementById('confirm').classList.add('hide');
  }

  function drawGroup(main) {
    var page = main;
    main = el('div', 'cbody', '');
    main.appendChild(el('h2', '', 'Signing in ' + GROUP.length + ' people'));
    main.appendChild(el('p', 'hint',
      'Each person is signed in for what is ticked under their name. Change anything that is wrong, ' +
      'then confirm once for everybody.'));
    GROUP.forEach(function (g, idx) {
      main.appendChild(el('h3', '', g.person.name));
      var list = el('ul', 'list', '');
      confirmPrograms(g.person, g.picked).forEach(function (program) { list.appendChild(programItem(program, g)); });
      list.appendChild(lunchItem(!!g.person.lunchRegistered, g));
      main.appendChild(list);
    });
    main.appendChild(button('plain back', '← Back to the list', function () {
      GROUP = null; STEP = 'names'; draw();
    }));
    var more = GROUP.some(function (g) {
      return confirmPrograms(g.person, g.picked).length < (DAY.programs || []).length;
    });
    confirmLayout(page, main, submitGroup, more);
  }

  function submitGroup() {
    var entries = GROUP.map(function (g) {
      return {
        name: g.person.name,
        phone: g.person.phone || '',
        email: g.person.email || '',
        newMember: false,
        programs: Object.keys(g.picked),
        lunch: !!g.lunch
      };
    });
    for (var i = 0; i < entries.length; i++) {
      if (!entries[i].programs.length && !entries[i].lunch) {
        return say('Tick what ' + entries[i].name + ' is here for first.', 'err');
      }
    }
    var head = entries.shift();
    send({
      name: head.name, phone: head.phone, email: head.email, newMember: false,
      programs: head.programs, lunch: head.lunch, recurring: 'none', member: '',
      party: entries
    });
  }

  /**
   * INTO THE WALK-IN SCREEN, WITH WHAT THIS TABLET IS FOR ALREADY TICKED.
   *
   * They answered it two screens ago: a walk-in has already said what they are
   * here for, and asking again — on a list of everything the building is doing
   * — is the door making somebody who is not on any list work hardest. The
   * lunch tick comes across too, because tapping "Lunch" on the first screen IS
   * asking for one; the meal line still says plainly that meals are ordered
   * days ahead and a late one has to be checked with staff (lunchItem()).
   *
   * The name argument is whatever was typed into the search box before it came
   * up empty, so nobody types their own name twice.
   */
  function startWalkIn(name) {
    PERSON = null; PARTY = {}; RECURRING = 'none'; MEMBER = '';
    PICKED = {};
    var lunchValue = (DAY && DAY.lunch) ? DAY.lunch.value : '';
    Object.keys(HERE_FOR).forEach(function (value) {
      if (value !== lunchValue) PICKED[value] = true;
    });
    LUNCH = lunchHereFor();
    WALKIN = { name: name || '', email: '', phone: '', guests: [] };
    STEP = 'walkin';
    hideStatus();
    draw();
    window.scrollTo(0, 0);
  }

  // SCREEN 5 — a walk-in: what they are here for, then who they are.
  function drawWalkIn(main) {
    main.appendChild(el('h2', '', 'What are you here for?'));
    main.appendChild(el('p', 'hint',
      'Pick everything you are here for on ' + DAY.dateLabel + '.'));
    var list = el('ul', 'list', '');
    (DAY.programs || []).forEach(function (program) { list.appendChild(programItem(program)); });
    if (!(DAY.programs || []).length) {
      list.appendChild(el('p', 'hint', 'No programs are on at ' + DAY.location + ' that day.'));
    }
    main.appendChild(list);


    var lunchList = el('ul', 'list', '');
    lunchList.appendChild(lunchItem(false));
    main.appendChild(lunchList);

    main.appendChild(el('h2', '', 'Coming back?'));
    var rec = el('ul', 'list', '');
    rec.appendChild(radioItem('recurring', 'none', 'Just today',
      'Only the sessions ticked above.', RECURRING === 'none', function (v) { RECURRING = v; }));
    rec.appendChild(radioItem('recurring', 'month', 'The rest of this month',
      'You are registered for every later session of the programs you ticked, this month.',
      RECURRING === 'month', function (v) { RECURRING = v; }));
    rec.appendChild(radioItem('recurring', 'club', 'Every time — put me on the club list',
      'A standing place on the programs you ticked, and on future sessions as they are added. ' +
      'Programs booked by appointment cannot take one.',
      RECURRING === 'club', function (v) { RECURRING = v; }));
    main.appendChild(rec);

    main.appendChild(el('h2', '', 'Are you a member?'));
    // WHAT "MEMBER" MEANS, before the question — asked cold, "not yet" reads as
    // "then I cannot come in", and somebody who has paid nothing ticks "yes"
    // because they have been coming for years.
    main.appendChild(el('div', 'note',
      'Membership means paying annual dues to New Horizons. It is not required to take part — ' +
      'everyone is welcome at our programs either way.'));
    var mem = el('ul', 'list', '');
    mem.appendChild(radioItem('member', 'yes', 'Yes, I am a member',
      'You are added to today\\'s list and nothing else changes.',
      MEMBER === 'yes', function (v) { MEMBER = v; }));
    mem.appendChild(radioItem('member', 'no', 'Not yet',
      'You can sign in and join today either way. The office will be told to send you a ' +
      'membership application.',
      MEMBER === 'no', function (v) { MEMBER = v; }));
    main.appendChild(mem);

    // THE TYPING COMES LAST, DIRECTLY ABOVE "Sign in". These are the only boxes
    // on this screen that bring a keyboard up, and with them here the button
    // they lead to is the next thing under the last box rather than three
    // sections further down, behind the keyboard.
    // GUESTS — a name each. They are signed in for the same programs and the
    // same lunch answer as the person bringing them, as people who came with
    // them (they are not asked to be members or to leave a number).
    main.appendChild(el('h2', '', 'Bringing a guest?'));
    (WALKIN.guests || []).forEach(function (gname, idx) {
      var row = el('div', 'guestrow', '');
      var gi = document.createElement('input');
      gi.type = 'text';
      gi.className = 'guestname';
      gi.placeholder = "Guest's name";
      gi.value = gname || '';
      noSuggest(gi, 'words');
      row.appendChild(gi);
      row.appendChild(button('plain', 'Remove', function () {
        stashWalkIn();
        WALKIN.guests.splice(idx, 1);
        draw();
      }));
      row.lastChild.style.width = 'auto';
      row.lastChild.style.marginTop = '0';
      main.appendChild(row);
    });
    if ((WALKIN.guests || []).length < DOOR_GROUP_MAX - 1) {
      main.appendChild(button('plain', (WALKIN.guests || []).length ? 'Add another guest' : 'Add a guest', function () {
        stashWalkIn();
        WALKIN.guests.push('');
        draw();
        var boxes = document.querySelectorAll('.guestname');
        if (boxes.length) boxes[boxes.length - 1].focus();
      }));
    }

    main.appendChild(el('h2', '', 'How can we reach you?'));
    main.appendChild(el('p', 'hint',
      'An email or a phone number — whichever you have. We need one of them so the office ' +
      'can follow up.'));
    main.appendChild(field('newname', 'Your name', 'text', WALKIN.name));
    main.appendChild(field('newemail', 'Email', 'email', WALKIN.email));
    main.appendChild(field('newphone', 'Phone', 'tel', WALKIN.phone));
    var go = button('big', 'Sign in', submitWalkIn);
    go.id = 'go';
    go.disabled = busy;
    main.appendChild(go);
    main.appendChild(button('plain back', '← Back to the name list', function () {
      stashWalkIn();
      STEP = 'names';
      draw();
    }));
  }

  /**
   * One household member as a tick. Somebody already marked present is shown
   * and NOT tickable — signing them in twice is not a thing the door should
   * offer, and hiding them would leave the volunteer wondering where the wife
   * went.
   */
  function householdItem(m) {
    var locked = busy || !!m.here;
    var li = el('li', 'item' + (m.here ? ' off' : (PARTY[m.key] ? ' on' : '')), '');
    var label = document.createElement('label');
    var box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = !!PARTY[m.key] && !m.here;
    box.disabled = locked;
    box.onchange = function () {
      if (box.checked) PARTY[m.key] = true; else delete PARTY[m.key];
      li.className = 'item' + (box.checked ? ' on' : '');
    };
    var what = el('div', 'what', '');
    var tag = m.here ? '<span class="tag yes">SIGNED IN</span>'
      : (m.expected ? '<span class="tag yes">EXPECTED</span>'
        : '<span class="tag no">NOT REGISTERED</span>');
    var meta = [];
    if (m.here) meta.push('Already signed in today.');
    else if ((m.registered || []).length) meta.push((m.registered || []).map(titleOf).join(', '));
    else if (m.expected) meta.push('Down for lunch only.');
    else meta.push('Not down for anything today — ticking this signs them in for the same sessions.');
    if (m.lunchRegistered) meta.push('lunch ordered');
    what.innerHTML = tag + '<span class="title">' + esc(m.name) + '</span>' +
      '<span class="meta">' + esc(meta.join(' — ')) + '</span>';
    label.appendChild(box);
    label.appendChild(what);
    li.appendChild(label);
    return li;
  }

  function programItem(program, ctx) {
    var who = ctx ? ctx.person : PERSON;
    var picked = ctx ? ctx.picked : PICKED;
    var registered = who && (who.registered || []).indexOf(program.value) !== -1;
    var attended = who && (who.attended || []).indexOf(program.value) !== -1;
    // An appointment nobody booked is not something a door can hand out: a
    // slot is a chair at a time and choosing one is a conversation. Shown, so
    // it is plainly not missing; not tickable.
    var locked = !registered && program.byAppointment;
    var li = el('li', 'item' + (locked ? ' off' : (picked[program.value] ? ' on' : '')), '');
    var label = document.createElement('label');
    var box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = !!picked[program.value] && !locked;
    box.disabled = locked || busy;
    box.onchange = function () {
      if (box.checked) picked[program.value] = true; else delete picked[program.value];
      li.className = 'item' + (box.checked ? ' on' : '');
    };
    var what = el('div', 'what', '');
    var tag = attended ? '<span class="tag yes">SIGNED IN</span>'
      : (registered ? '<span class="tag yes">REGISTERED</span>'
        : (locked ? '<span class="tag grey">BY APPOINTMENT</span>'
          : '<span class="tag no">NOT REGISTERED</span>'));
    var meta = [];
    if (program.time) meta.push(program.time);
    if (locked) meta.push('Booked by appointment — see a staff member to make one.');
    else if (!registered) meta.push('Tick this and you will be added to the list.');
    what.innerHTML = tag + '<span class="title">' + esc(program.title) + '</span>' +
      (meta.length ? '<span class="meta' + (locked ? ' warn' : '') + '">' +
        esc(meta.join(' — ')) + '</span>' : '');
    label.appendChild(box);
    label.appendChild(what);
    li.appendChild(label);
    return li;
  }

  function lunchItem(registered, ctx) {
    var state = ctx || { get lunch() { return LUNCH; }, set lunch(v) { LUNCH = v; } };
    var lunch = DAY.lunch || {};
    var offered = !!lunch.offered;
    var locked = !offered && !registered;
    var li = el('li', 'item' + (locked ? ' off' : (state.lunch ? ' on' : '')), '');
    var label = document.createElement('label');
    var box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = !!state.lunch && !locked;
    box.disabled = locked || busy;
    box.onchange = function () {
      state.lunch = box.checked;
      li.className = 'item' + (state.lunch ? ' on' : '');
    };
    var what = el('div', 'what', '');
    var title = 'Lunch' + (lunch.dish ? ' — ' + lunch.dish : '');
    var tag = registered ? '<span class="tag yes">ORDERED FOR YOU</span>'
      : (locked ? '<span class="tag grey">NOT THAT DAY</span>'
        : '<span class="tag no">NOT REGISTERED</span>');
    var meta = [];
    if (lunch.type && lunch.type !== 'Not Serving') meta.push(lunch.type);
    if (registered) {
      meta.push('Your meal is ordered. Ticking this records it as handed to you — ' +
        'leave it unticked if you are not taking it.');
    } else if (locked) {
      meta.push(lunch.ruledOut
        ? 'No lunch is served here that day.'
        : 'That day\\'s menu has not been set. Ask a staff member.');
    } else {
      // THE SENTENCE THE LUNCH LINE EXISTS FOR. Meals are ordered days ahead
      // against a count, so a tick here is a request for one that may not
      // exist — recorded, and never promised.
      meta.push('You are not signed up for lunch. Tick this to be added to the list, then check ' +
        'with a staff member that a meal is available — meals are ordered in advance.');
    }
    what.innerHTML = tag + '<span class="title">' + esc(title) + '</span>' +
      '<span class="meta' + (registered || locked ? '' : ' warn') + '">' +
      esc(meta.join(' — ')) + '</span>';
    label.appendChild(box);
    label.appendChild(what);
    li.appendChild(label);
    return li;
  }

  function radioItem(group, value, title, meta, checked, onpick) {
    var li = el('li', 'item' + (checked ? ' on' : ''), '');
    var label = document.createElement('label');
    var box = document.createElement('input');
    box.type = 'radio';
    box.name = group;
    box.checked = !!checked;
    box.disabled = busy;
    box.onchange = function () {
      onpick(value);
      // Redrawn rather than patched, so every sibling's highlight is right —
      // the whole screen is one render function and this is the cheap way to
      // keep one truth about what is selected. What was typed is stashed
      // first and put back by drawWalkIn(), and the scroll position is kept,
      // so the redraw is invisible.
      stashWalkIn();
      var y = window.scrollY;
      draw();
      window.scrollTo(0, y);
    };
    var what = el('div', 'what', '');
    what.innerHTML = '<span class="title">' + esc(title) + '</span>' +
      (meta ? '<span class="meta">' + esc(meta) + '</span>' : '');
    label.appendChild(box);
    label.appendChild(what);
    li.appendChild(label);
    return li;
  }


  // ------------------------------------------------------------ volunteers
  // "I'M HERE TO VOLUNTEER" (99zzp). One screen: what they are helping with,
  // about how long, their name, Sign in — and, for anyone signed in earlier
  // today, their name under "Leaving?" to sign out. It writes ONE row to the
  // Volunteer_Hours tab and nothing to any roster, which is the whole point:
  // a volunteer is never counted as attending. Class leaders on Program_Leaders
  // are told they need not sign in at all — their hours are logged for them.

  /** "Rosie Pressman (T'ai Chi)" for each leader of each of today's programs. */
  function todaysLeaders() {
    var out = [];
    var seen = {};
    (DAY.programs || []).forEach(function (program) {
      (program.leaders || []).forEach(function (name) {
        var line = name + ' (' + program.title + ')';
        if (seen[line]) return;
        seen[line] = true;
        out.push(line);
      });
    });
    return out;
  }

  function loadVolunteer() {
    if (!VOL) VOL = { data: null, name: '', what: '', hours: 0, loading: false, failed: false };
    VOL.loading = true;
    VOL.failed = false;
    call('doorVolunteerDay', { location: SETUP.location, dateKey: SETUP.dateKey }, function (res) {
      if (!VOL) return;
      VOL.loading = false;
      if (!res || !res.ok) {
        VOL.failed = true;
        if (STEP === 'volunteer') draw();
        return handle(res);
      }
      VOL.data = res;
      if (!VOL.hours) VOL.hours = res.defaultHours || 2;
      if (STEP === 'volunteer') draw();
    }, DAY_TIMEOUT_MS);
  }

  /** Keep what was typed in the name box across a redraw. */
  function stashVolunteer() {
    var box = document.getElementById('volname');
    if (box && VOL) VOL.name = box.value;
  }

  function redrawVolunteer() {
    stashVolunteer();
    var y = window.scrollY;
    draw();
    window.scrollTo(0, y);
  }

  function volunteerBack() {
    return button('plain back', '← Back', function () {
      VOL = null;
      hideStatus();
      STEP = 'events';
      draw();
      window.scrollTo(0, 0);
    });
  }

  /** One tappable choice of what they are helping with. */
  function volunteerWhatItem(value, title, meta) {
    var on = VOL.what === value;
    var li = el('li', 'item' + (on ? ' on' : ''), '');
    var label = document.createElement('label');
    var box = document.createElement('input');
    box.type = 'radio';
    box.name = 'volwhat';
    box.checked = on;
    box.disabled = busy;
    box.onchange = function () { VOL.what = value; redrawVolunteer(); };
    var what = el('div', 'what', '');
    what.innerHTML = '<span class="title">' + esc(title) + '</span>' +
      (meta ? '<span class="meta">' + esc(meta) + '</span>' : '');
    label.appendChild(box);
    label.appendChild(what);
    li.appendChild(label);
    return li;
  }

  /** The recent volunteers whose names contain what has been typed, up to five. */
  function drawVolunteerMatches(box, holder) {
    holder.innerHTML = '';
    var needle = box.value.trim().toLowerCase();
    if (needle.length < 2 || !VOL.data) return;
    var shown = 0;
    (VOL.data.recent || []).forEach(function (name) {
      if (shown >= 5) return;
      if (name.toLowerCase() === needle) return;
      if (name.toLowerCase().indexOf(needle) === -1) return;
      shown++;
      var pick = el('button', '', name);
      pick.type = 'button';
      pick.onclick = function () {
        box.value = name;
        VOL.name = name;
        holder.innerHTML = '';
        box.blur();
      };
      holder.appendChild(pick);
    });
  }

  function drawVolunteer(main) {
    if (!VOL) VOL = { data: null, name: '', what: '', hours: 0, loading: false, failed: false };
    main.appendChild(el('h2', '', 'Volunteering today? Thank you!'));
    main.appendChild(el('p', 'hint',
      'Sign in here so your hours count. This does not sign you in to a class.'));

    var leaders = todaysLeaders();
    if (leaders.length) {
      main.appendChild(el('div', 'note',
        'Leading a class today? You do not need to sign in. Your hours are logged for you: ' +
        leaders.join('; ') + '.'));
    }

    if (!VOL.data) {
      main.appendChild(el('p', 'hint', VOL.failed
        ? 'The volunteer list could not be read.' : 'Reading the volunteer list…'));
      if (VOL.failed) main.appendChild(button('big', 'Try again', loadVolunteer));
      main.appendChild(volunteerBack());
      if (!VOL.failed && !VOL.loading) loadVolunteer();
      return;
    }

    main.appendChild(el('h2', '', 'What are you helping with?'));
    var list = el('ul', 'list', '');
    (DAY.programs || []).forEach(function (program) {
      list.appendChild(volunteerWhatItem(program.title, 'Helping with ' + program.title, program.time || ''));
    });
    (VOL.data.jobs || []).forEach(function (job) {
      list.appendChild(volunteerWhatItem(job, job, ''));
    });
    main.appendChild(list);

    main.appendChild(el('h2', '', 'About how long?'));
    var hours = el('div', 'hours', '');
    (VOL.data.hours || []).forEach(function (h) {
      var b = button(VOL.hours === h ? 'on' : '', h === 1 ? '1 hour' : h + ' hours', function () {
        VOL.hours = h;
        redrawVolunteer();
      });
      b.type = 'button';
      b.setAttribute('aria-pressed', VOL.hours === h ? 'true' : 'false');
      hours.appendChild(b);
    });
    main.appendChild(hours);
    main.appendChild(el('p', 'hint', 'Leaving at a different time? Tap your name under "Leaving?" on your way out.'));

    main.appendChild(field('volname', 'Your name', 'text', VOL.name));
    var nameBox = document.getElementById('volname') || main.querySelector('#volname');
    var matches = el('div', 'volmatches', '');
    main.appendChild(matches);
    if (nameBox) {
      nameBox.addEventListener('input', function () {
        VOL.name = nameBox.value;
        drawVolunteerMatches(nameBox, matches);
      });
    }

    var go = button('big', 'Sign in as a volunteer', submitVolunteer);
    go.id = 'go';
    main.appendChild(go);

    var open = VOL.data.open || [];
    if (open.length) {
      main.appendChild(el('h2', '', 'Leaving?'));
      main.appendChild(el('p', 'hint', 'Tap your name to sign out.'));
      var out = el('ul', 'list', '');
      open.forEach(function (entry) {
        var li = el('li', 'item go', '');
        li.setAttribute('role', 'button');
        li.setAttribute('tabindex', '0');
        var what = el('div', 'what', '');
        what.innerHTML = '<span class="title">' + esc(entry.name) + '</span>' +
          '<span class="meta">' + esc('Since ' + entry.arrived + (entry.what ? ' · ' + entry.what : '')) + '</span>';
        li.appendChild(what);
        li.onclick = function () { if (!busy) signOutVolunteer(entry); };
        li.onkeydown = function (e) {
          if (busy || e.target !== li) return;
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); signOutVolunteer(entry); }
        };
        out.appendChild(li);
      });
      main.appendChild(out);
    }
    main.appendChild(volunteerBack());
  }

  function submitVolunteer() {
    stashVolunteer();
    var name = (VOL.name || '').trim();
    if (!VOL.what) return say('Tap what you are helping with first.', 'err');
    if (!name) return say('Type your name first.', 'err');
    setBusy(true);
    draw();
    say('Signing you in…', '');
    call('doorVolunteerSignIn', {
      location: SETUP.location, dateKey: SETUP.dateKey,
      name: name, what: VOL.what, hours: VOL.hours
    }, function (res) {
      setBusy(false);
      if (!res || !res.ok) { draw(); return handle(res); }
      startNextPerson();
      STEP = 'events';
      hideStatus();
      draw();
      window.scrollTo(0, 0);
      showDone(res.name || name, [], res.already ? res.message : 'Thank you for volunteering today.');
    });
  }

  function signOutVolunteer(entry) {
    setBusy(true);
    draw();
    say('Signing you out…', '');
    call('doorVolunteerSignOut', { location: SETUP.location, dateKey: SETUP.dateKey, id: entry.id }, function (res) {
      setBusy(false);
      if (!res || !res.ok) { draw(); return handle(res); }
      startNextPerson();
      STEP = 'events';
      hideStatus();
      draw();
      window.scrollTo(0, 0);
      showDone(res.name || entry.name, [], res.message || 'Thank you!', 'Signed out. See you next time!');
    });
  }

  // ------------------------------------------------------------------ writes
  function submit() {
    var programs = Object.keys(PICKED);
    if (!programs.length && !LUNCH) return say('Tick what you are here for first.', 'err');
    // EACH COMPANION SIGNS IN AS THEMSELVES — their own sessions, their own
    // meal (see doorSignIn()). Only somebody the workbook is not expecting
    // today falls back to this person's ticks, which is the walk-in case
    // wearing a household's clothes: they came along, so put them where the
    // person who brought them is going.
    var party = [];
    (PERSON.household || []).forEach(function (m) {
      if (!PARTY[m.key] || m.here) return;
      var theirs = (m.registered || []).slice();
      party.push({
        name: m.name,
        phone: m.phone || '',
        email: '',
        newMember: false,
        programs: theirs.length ? theirs : programs,
        lunch: !!m.lunchRegistered
      });
    });
    send({
      name: PERSON.name,
      phone: PERSON.phone || '',
      email: PERSON.email || '',
      newMember: false,
      programs: programs,
      lunch: !!LUNCH,
      recurring: 'none',
      member: '',
      party: party
    });
  }

  /** Whatever is in the walk-in form's boxes right now, kept across a redraw. */
  function stashWalkIn() {
    var name = document.getElementById('newname');
    var email = document.getElementById('newemail');
    var phone = document.getElementById('newphone');
    if (name) WALKIN.name = name.value;
    if (email) WALKIN.email = email.value;
    if (phone) WALKIN.phone = phone.value;
    var gs = document.querySelectorAll('.guestname');
    if (gs.length || (WALKIN.guests || []).length) {
      WALKIN.guests = Array.prototype.map.call(gs, function (g) { return g.value; });
    }
  }

  function submitWalkIn() {
    var programs = Object.keys(PICKED);
    if (!programs.length && !LUNCH) return say('Pick what you are here for first.', 'err');
    stashWalkIn();
    var name = WALKIN.name.trim();
    var email = WALKIN.email.trim();
    var phone = WALKIN.phone.trim();
    if (!name) return say('Type your name first.', 'err');
    var hasEmail = /^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email);
    var hasPhone = phone.replace(/[^0-9]/g, '').length >= 7;
    if (!hasEmail && !hasPhone) {
      return say('An email address or a phone number is needed so the office can follow up.', 'err');
    }
    if (!MEMBER) return say('Tell us whether you are a member already.', 'err');
    var guests = (WALKIN.guests || []).map(function (g) { return String(g || '').trim(); })
      .filter(function (g) { return g; }).map(function (g) {
        return { name: g, phone: '', email: '', newMember: false, programs: programs, lunch: !!LUNCH };
      });
    send({
      name: name,
      phone: phone,
      email: email,
      // A walk-in always writes the member roll row: this is the person the
      // office has to be able to find afterwards, member or not.
      newMember: true,
      programs: programs,
      lunch: !!LUNCH,
      recurring: RECURRING,
      member: MEMBER,
      party: guests
    });
  }

  /**
   * OPTIMISTIC. doorSignIn() is still a synchronous call under the hood —
   * google.script.run has no true fire-and-forget from a browser — but
   * nobody standing at a tablet should be made to wait through its lock
   * waits and sheet writes to see anything happen. So this hands the tablet
   * back NOW, showing the sign-in as done, and lets the real write finish
   * underneath whatever screen comes next.
   *
   * A visitor who just said they are not a member yet goes back to the name
   * list like anybody else; the office hears about them from the server (see
   * recordMembershipHandoff()), and there is nothing for them to fill in here.
   *
   * If the write actually fails, the visitor has already moved on by the
   * time anyone could know — so this does not surface an error on the
   * tablet at all. doorSignIn() (section 16f) catches that server-side and
   * emails staff through notifyAdminUrgent() instead, which runs to completion
   * whether or not the tablet is still listening. needsPin is the one
   * exception: a stale PIN fails every sign-in after this one, not just
   * this visitor's, so it still interrupts with the PIN screen.
   */
  function send(payload) {
    payload.location = SETUP.location;
    payload.dateKey = SETUP.dateKey;
    payload.pin = pin;
    var name = payload.name || '';
    var notAMember = payload.member === 'no';

    var partyNames = (payload.party || []).map(function (p) { return p.name; });
    // GREEN AT ONCE. The name list is the board leaders read to see who is here,
    // so everybody just signed in is marked on the list the tablet already
    // holds before the server has answered; the quiet re-read below replaces
    // it with the workbook's own version.
    markSignedInLocally([payload].concat(payload.party || []));
    // BACK TO THE FIRST QUESTION, EMPTY. The next person in the queue is a
    // different visit — and a tablet left on the last person's ticks is the
    // one way this page could sign somebody in for a class they never named.
    startNextPerson();
    STEP = 'events';
    draw();
    window.scrollTo(0, 0);
    // THE CONFIRMATION COVERS THE SCREEN (showDone()). The page underneath is
    // already the next person's first question; this is what tells the last
    // person it worked. THE ONE THING A NON-MEMBER IS TOLD is a promise about
    // somebody else's day rather than a form to fill in: the office has their
    // name and their number and will send them an application.
    hideStatus();
    var doneExtra = notAMember ? 'The office will send you information about membership.' : '';
    // THE INTEREST QUESTION FIRST, once per person and skippable (99zzh). The
    // sign-in below is sent now either way; only the green screen waits.
    askInterestThen(payload, function () { showDone(name, partyNames, doneExtra); });

    google.script.run
      .withSuccessHandler(function (res) {
        if (res && res.needsPin) {
          try { window.localStorage.removeItem('checkInPin'); } catch (err) { /* ignore */ }
          pin = '';
          closeDone();
          STEP = 'events';
          draw();
          say(res.message || 'Wrong PIN — ask a staff member to sign back in.', 'err');
          return showPin();
        }
        // Success is already on screen; a real failure was staff's problem
        // the moment it happened (doorSignIn emailed it), not the tablet's.
        // Re-read quietly so the next person in the queue sees this one as
        // signed in, same as before.
        syncDay();
      })
      .withFailureHandler(function () {
        // Reported server-side already (see doorSignIn's own try/catch) for
        // anything that got that far; a transport failure this raw never
        // reached the server at all, and there is nothing left to tell.
      })
      .doorSignIn(JSON.stringify(payload));
  }

  // A read that was already in flight, or one taken before a queued write has
  // landed, would turn a name grey again a moment after it went green. Keep what
  // this tablet signed in for a few minutes and lay it back over every read.
  var SIGNED_LOCAL_MS = 180000;
  function reapplyLocalSignIns() {
    var now = Date.now();
    SIGNED_LOCAL = SIGNED_LOCAL.filter(function (s) { return now - s.at < SIGNED_LOCAL_MS; });
    if (SIGNED_LOCAL.length) applySignedLocally(SIGNED_LOCAL.map(function (s) { return s.entry; }));
  }

  function markSignedInLocally(entries) {
    entries.forEach(function (e) { SIGNED_LOCAL.push({ at: Date.now(), entry: e }); });
    applySignedLocally(entries);
  }

  function applySignedLocally(entries) {
    if (!DAY) return;
    DAY.people = DAY.people || [];
    entries.forEach(function (e) {
      var wanted = String(e.name || '').trim().toLowerCase();
      if (!wanted) return;
      var found = null;
      DAY.people.forEach(function (p) { if (String(p.name || '').trim().toLowerCase() === wanted) found = p; });
      if (!found) {
        found = { name: e.name, key: wanted, phone: e.phone || '', registered: [], attended: [],
                  lunchRegistered: false, household: [], guests: [] };
        DAY.people.push(found);
      }
      found.here = true;
      found.attended = (e.programs || []).slice();
      (e.programs || []).forEach(function (v) {
        if ((found.registered || []).indexOf(v) === -1) found.registered.push(v);
      });
      if (e.lunch) found.lunchRegistered = true;
    });
  }

  function footer(staff) {
    var d = el('div', 'foot', '');
    var when = '';
    if (DAY && DAY.stale) {
      when = 'Showing the list stored at ' + (DAY.storedAt || DAY.readAt || 'earlier') +
        ' — it refreshes after the next sign-in. ';
    } else if (DAY && DAY.readAt) {
      when = 'Read at ' + DAY.readAt + '. ';
    }
    // THE STAFF LINE IS FOR SETUP ONLY. A member reading "Change setup" is a
    // member wondering whether it is for them (and the button wants a long
    // press, so a tap would only confuse); it is said where staff are.
    d.textContent = when + (staff
      ? 'To switch building or day later, hold the "Change setup" button at the top for 2 seconds.' : '');
    return d;
  }

  // ------------------------------------------------------------------ plumbing
  function titleOf(value) {
    var idx = value.lastIndexOf(' · ');
    return idx > 0 ? value.substring(0, idx) : value;
  }

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    return e;
  }

  function button(cls, text, onclick) {
    var b = document.createElement('button');
    b.className = cls;
    b.textContent = text;
    b.disabled = busy;
    b.onclick = onclick;
    return b;
  }

  function field(id, label, type, value) {
    var wrap = document.createElement('div');
    var l = el('label', 'field', label);
    l.setAttribute('for', id);
    var i = document.createElement('input');
    i.type = type; i.id = id; i.value = value || '';
    noSuggest(i, type === 'text' ? 'words' : 'off');
    if (type === 'tel') i.setAttribute('inputmode', 'tel');
    i.setAttribute('enterkeyhint', 'next');
    // ENTER MOVES ON: to the next box, or off the last one — which takes the
    // keyboard down and shows the questions and the Sign in button below.
    i.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      var boxes = Array.prototype.slice.call(document.querySelectorAll('#app input[type=text], #app input[type=email], #app input[type=tel]'));
      var at = boxes.indexOf(i);
      if (at >= 0 && at < boxes.length - 1) boxes[at + 1].focus();
      else i.blur();
    });
    wrap.appendChild(l);
    wrap.appendChild(i);
    return wrap;
  }

  /**
   * NO BROWSER SUGGESTIONS, EVER. The browser's own autofill dropdown opens
   * over whatever is under the box — on the search, that is "Sign in as …"
   * and the names — and on a shared tablet it offers whoever typed last. The
   * name attribute is one the browser has never seen (it keys its memory on
   * it); autocomplete/autocorrect/spellcheck off take the rest away.
   * autocapitalize is 'words' for a name and 'off' for an email or phone.
   */
  var NO_SUGGEST_SEQ = 0;
  function noSuggest(input, capitalize) {
    NO_SUGGEST_SEQ += 1;
    input.setAttribute('autocomplete', 'off');
    input.setAttribute('autocorrect', 'off');
    input.setAttribute('autocapitalize', capitalize || 'off');
    input.setAttribute('spellcheck', 'false');
    input.setAttribute('name', 'door-' + (input.id || 'f') + '-' + NO_SUGGEST_SEQ + '-' +
      Math.random().toString(36).slice(2, 8));
    input.setAttribute('data-lpignore', 'true');
    input.setAttribute('data-form-type', 'other');
    return input;
  }

  /**
   * One server call. timeoutMs (the day read passes DAY_TIMEOUT_MS) stands in
   * for the timeout google.script.run does not have: a request that never
   * answers is treated as a failure, so the page can offer Try again instead of
   * a spinner for ever. An answer that turns up after that is still used —
   * the list arriving late beats a list that never does.
   */
  function call(fn, payload, done, timeoutMs) {
    payload.pin = pin;
    var timer = null;
    var timedOut = false;
    if (timeoutMs) {
      timer = window.setTimeout(function () {
        timer = null;
        timedOut = true;
        setBusy(false);
        draw();
        say('The list is taking too long. Check the connection, then tap Try again.', 'err');
      }, timeoutMs);
    }
    google.script.run
      .withSuccessHandler(function (res) {
        if (timer) { window.clearTimeout(timer); timer = null; }
        done(res);
      })
      .withFailureHandler(function (err) {
        if (timer) { window.clearTimeout(timer); timer = null; }
        if (timedOut) return;
        setBusy(false);
        draw();
        say(err && err.message ? err.message : String(err), 'err');
      })[fn](JSON.stringify(payload));
  }

  function handle(res) {
    if (res && res.needsPin) {
      try { window.localStorage.removeItem('checkInPin'); } catch (err) { /* ignore */ }
      pin = '';
      say(res.message || 'Wrong PIN.', 'err');
      return showPin();
    }
    say((res && res.message) || 'Something went wrong — nothing was recorded.', 'err');
  }

  function setBusy(v) { busy = v; }

  var hideTimer = null;
  function say(text, kind) {
    var box = document.getElementById('status');
    box.textContent = text || '';
    box.className = 'show' + (kind ? ' ' + kind : '');
    if (hideTimer) window.clearTimeout(hideTimer);
    if (kind === 'ok' || kind === 'hint') hideTimer = window.setTimeout(hideStatus, kind === 'hint' ? 3500 : 6000);
  }

  function hideStatus() {
    var box = document.getElementById('status');
    box.className = '';
  }

  // THE ASK-ONCE INTEREST-LIST QUESTION (99zzh). DAY.interest carries the
  // lists; in ask, for everybody NOT yet asked, the address the workbook
  // already has for them, masked ('' when neither the roll nor any of their
  // registrations has one); and in done, every name already asked. A name in
  // neither is one the server never saw (a walk-in), asked with the address
  // they just typed. One answer per person per tablet session is remembered
  // here as well, so the 30-second re-read cannot ask again before the server
  // has heard.
  //
  // THE BACKSLASHES ARE DOUBLED ON PURPOSE. This whole page is a template
  // literal, which eats a lone backslash: written singly, this regex reached
  // the tablet as /s+/g, folded every "s" in a name to a space, and so never
  // matched the server's key — the pop-up asked "Jess Smith" to type an
  // address it already had, and the box below refused any address with an
  // "s" in it. tests/door_app.test.js reads the served page to hold this.
  var INTEREST_ASKED = {};
  var INTEREST_IDLE_MS = 45000;
  function interestNameKey(name) {
    return String(name || '').trim().replace(/\\s+/g, ' ').toLowerCase();
  }
  function maskTyped(email) {
    var e = String(email || '').trim().toLowerCase();
    var at = e.indexOf('@');
    if (at < 1) return '';
    var local = e.slice(0, at), domain = e.slice(at + 1);
    var dot = domain.lastIndexOf('.');
    var host = dot > 0 ? domain.slice(0, dot) : domain, tld = dot > 0 ? domain.slice(dot) : '';
    return local[0] + '\u2022\u2022\u2022' + (local.length > 2 ? local[local.length - 1] : '') +
      '@' + (host[0] || '') + '\u2022\u2022\u2022' + tld;
  }
  function askInterestThen(payload, next) {
    var info = DAY && DAY.interest;
    if (!info || !info.lists || !info.lists.length) return next();
    var key = interestNameKey(payload.name);
    if (!key || INTEREST_ASKED[key]) return next();
    var ask = info.ask || {};
    var hasEntry = Object.prototype.hasOwnProperty.call(ask, key);
    // Asked already? done says so for anybody the server looked at; a page
    // served before done existed falls back to "on the roll and not in ask".
    var asked = info.done
      ? !!info.done[key]
      : (!hasEntry && (DAY.members || []).some(function (m) { return m.key === key; }));
    if (asked) return next();
    var masked = hasEntry && ask[key] ? ask[key] : maskTyped(payload.email);
    var typedEmail = hasEntry && ask[key] ? '' : String(payload.email || '').trim();

    var box = document.getElementById('interest');
    box.innerHTML = '';
    var card = el('div', 'card');
    card.appendChild(el('h2', '', 'Would you like news by email?'));
    card.appendChild(el('p', '', 'Pick anything you would like to hear about. You can skip this.'));
    var ticks = [];
    info.lists.forEach(function (l) {
      var row = el('label', 'opt');
      var cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.value = l.group;
      row.appendChild(cb);
      row.appendChild(el('span', '', l.label));
      card.appendChild(row);
      ticks.push(cb);
    });
    var mail = null;
    if (masked && !typedEmail) {
      card.appendChild(el('p', '', 'We would send it to ' + masked + '.'));
    } else if (typedEmail) {
      card.appendChild(el('p', '', 'We would send it to ' + typedEmail + '.'));
    } else {
      card.appendChild(el('p', '', 'What email address should we use?'));
      mail = document.createElement('input');
      mail.type = 'email';
      mail.className = 'mail';
      mail.id = 'interestMail';
      noSuggest(mail, 'off');
      card.appendChild(mail);
    }
    var row2 = el('div', 'row');
    var no = document.createElement('button');
    no.className = 'no';
    no.textContent = 'No thanks';
    var yes = document.createElement('button');
    yes.className = 'yes';
    yes.textContent = 'Yes, sign me up';
    row2.appendChild(no);
    row2.appendChild(yes);
    card.appendChild(row2);
    box.appendChild(card);
    box.classList.remove('hide');

    var finished = false;
    var idle = window.setTimeout(function () { finish(null); }, INTEREST_IDLE_MS);
    function finish(answer) {
      if (finished) return;
      finished = true;
      window.clearTimeout(idle);
      box.classList.add('hide');
      box.innerHTML = '';
      // Left alone is not an answer: nobody is recorded, and they are asked
      // next time. A tap on either button is.
      if (answer) {
        INTEREST_ASKED[key] = true;
        answer.pin = pin;
        answer.location = SETUP.location;
        answer.name = payload.name;
        google.script.run.withFailureHandler(function () {}).doorInterestAnswer(JSON.stringify(answer));
      }
      next();
    }
    function refresh() {
      var any = ticks.some(function (t) { return t.checked; });
      var mailOk = !mail || /^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$/.test(mail.value.trim());
      yes.disabled = !(any && mailOk);
    }
    ticks.forEach(function (t) { t.onchange = refresh; });
    if (mail) mail.oninput = refresh;
    refresh();
    no.onclick = function () { finish({ skip: true, email: typedEmail }); };
    yes.onclick = function () {
      finish({
        skip: false,
        email: mail ? mail.value.trim() : typedEmail,
        groups: ticks.filter(function (t) { return t.checked; }).map(function (t) { return t.value; })
      });
    };
  }

  // THE FULL-SCREEN "YOU'RE SIGNED IN". Up for DONE_MS, or until somebody taps
  // it — the next person in the queue can tap straight through. Built with
  // textContent like everything else here, because the name is whatever was
  // typed into the box.
  var DONE_MS = 5000;
  var doneTimer = null;
  function showDone(name, partyNames, extra, heading) {
    var box = document.getElementById('done');
    box.innerHTML = '';
    box.appendChild(el('div', 'tick', '✓'));
    box.appendChild(el('p', 'big', heading || 'You\\'re signed in!'));
    box.appendChild(el('p', 'name', name +
      (partyNames && partyNames.length ? ' with ' + partyNames.join(', ') : '')));
    if (extra) box.appendChild(el('p', 'more', extra));
    box.appendChild(el('div', 'tapnext', 'Tap anywhere for the next person'));
    box.classList.remove('hide');
    if (doneTimer) window.clearTimeout(doneTimer);
    doneTimer = window.setTimeout(closeDone, DONE_MS);
  }

  function closeDone() {
    if (doneTimer) { window.clearTimeout(doneTimer); doneTimer = null; }
    document.getElementById('done').classList.add('hide');
  }

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  // TOUCH KEYBOARD. Per tablet, like the setup: a door tablet in kiosk mode
  // often has no system keyboard at all, and one that has it covers the name
  // list it is typing into. When on, every text box opens this instead
  // (inputmode="none" keeps the system one away) and each key fires an
  // 'input' event, so the search and the walk-in form see typing exactly as
  // they would from a real keyboard.
  var KEYBOARD_KEY = 'doorKeyboard:v1';
  var KEYBOARD_ON = false;
  try { KEYBOARD_ON = window.localStorage.getItem(KEYBOARD_KEY) === '1'; } catch (err) { KEYBOARD_ON = false; }
  var KB_TARGET = null;
  var KB_SHIFT = true;
  var KB_NUMS = false;

  function setKeyboardOn(on) {
    KEYBOARD_ON = !!on;
    try { window.localStorage.setItem(KEYBOARD_KEY, KEYBOARD_ON ? '1' : '0'); } catch (err) { /* private browsing */ }
    if (!KEYBOARD_ON) hideKeyboard();
  }

  function keyboardWants(node) {
    if (!node || node.tagName !== 'INPUT') return false;
    var t = (node.type || 'text').toLowerCase();
    return t === 'text' || t === 'search' || t === 'tel' || t === 'email' || t === 'password';
  }

  document.addEventListener('focusin', function (e) {
    if (!KEYBOARD_ON || !keyboardWants(e.target)) return;
    e.target.setAttribute('inputmode', 'none');
    KB_TARGET = e.target;
    var t = (KB_TARGET.type || '').toLowerCase();
    KB_NUMS = t === 'tel' || KB_TARGET.id === 'pin';
    KB_SHIFT = !KB_NUMS && !KB_TARGET.value;
    drawKeyboard();
  });
  document.addEventListener('focusout', function () {
    window.setTimeout(function () {
      if (!keyboardWants(document.activeElement)) hideKeyboard();
    }, 0);
  });

  function hideKeyboard() {
    KB_TARGET = null;
    document.getElementById('okb').className = 'hide';
    document.body.classList.remove('okb-open');
    if (typeof fitSoon === 'function') fitSoon();
  }

  function drawKeyboard() {
    var box = document.getElementById('okb');
    box.innerHTML = '';
    var rows = KB_NUMS
      ? [['1', '2', '3'], ['4', '5', '6'], ['7', '8', '9'], ['@', '0', '.', '-']]
      : [['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
         ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l', "'"],
         ['z', 'x', 'c', 'v', 'b', 'n', 'm', '-', '.', '@']];
    rows.forEach(function (keys) {
      var row = el('div', 'row', '');
      keys.forEach(function (k) {
        var label = KB_SHIFT ? k.toUpperCase() : k;
        row.appendChild(kbKey(label, '', function () { kbType(label); }));
      });
      box.appendChild(row);
    });
    var last = el('div', 'row', '');
    last.appendChild(kbKey(KB_NUMS ? 'ABC' : '123', 'wide', function () { KB_NUMS = !KB_NUMS; drawKeyboard(); }));
    if (!KB_NUMS) last.appendChild(kbKey('Shift', 'wide' + (KB_SHIFT ? ' on' : ''), function () { KB_SHIFT = !KB_SHIFT; drawKeyboard(); }));
    last.appendChild(kbKey('space', 'space', function () { kbType(' '); }));
    last.appendChild(kbKey('Delete', 'wide', kbBackspace));
    last.appendChild(kbKey('Done', 'wide', function () { if (KB_TARGET) KB_TARGET.blur(); hideKeyboard(); }));
    box.appendChild(last);
    box.className = '';
    document.body.classList.add('okb-open');
    if (typeof fitSoon === 'function') fitSoon();
  }

  function kbKey(label, cls, fn) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = cls;
    b.textContent = label;
    // mousedown/touch would otherwise take focus off the box being typed in.
    b.onmousedown = function (e) { e.preventDefault(); };
    b.ontouchstart = function (e) { e.preventDefault(); fn(); };
    b.onclick = fn;
    return b;
  }

  function kbType(ch) {
    var t = KB_TARGET;
    if (!t || !document.body.contains(t)) return hideKeyboard();
    var v = t.value;
    var a = t.selectionStart == null ? v.length : t.selectionStart;
    var z = t.selectionEnd == null ? v.length : t.selectionEnd;
    t.value = v.slice(0, a) + ch + v.slice(z);
    try { t.setSelectionRange(a + ch.length, a + ch.length); } catch (err) { /* email boxes refuse */ }
    t.dispatchEvent(new Event('input', { bubbles: true }));
    // Capitalize the start of each word — names are what is typed here.
    var shiftNext = ch === ' ' || ch === '-';
    if (!KB_NUMS && KB_SHIFT !== shiftNext && (t.type || '') !== 'email') { KB_SHIFT = shiftNext; drawKeyboard(); }
  }

  function kbBackspace() {
    var t = KB_TARGET;
    if (!t || !document.body.contains(t)) return hideKeyboard();
    var v = t.value;
    var a = t.selectionStart == null ? v.length : t.selectionStart;
    var z = t.selectionEnd == null ? v.length : t.selectionEnd;
    if (a === z && a > 0) a -= 1;
    t.value = v.slice(0, a) + v.slice(z);
    try { t.setSelectionRange(a, a); } catch (err) { /* email boxes refuse */ }
    t.dispatchEvent(new Event('input', { bubbles: true }));
  }

  // KEYBOARD FIT. A tablet keyboard takes half the screen, and on most tablet
  // browsers it slides OVER the page rather than shrinking it — so the button
  // under the box somebody is typing into is, for as long as they type, a
  // button that is not there. window.visualViewport is the part of the page
  // that can still be seen; this keeps the focused box and its action button
  // (actionFor()) inside it, above the touch keyboard too when that is on, and
  // re-docks the two fixed bottom strips — #status and #okb — to the top of
  // the system keyboard (visualViewport.height + offsetTop) instead of leaving
  // them underneath it. The viewport meta's interactive-widget=resizes-content
  // (60) asks the browsers that support it to shrink the page instead, in which
  // case the inset below is simply 0 and only the scrolling does anything.
  // No visualViewport: focus falls back to scrollIntoView().
  //
  // WHY IT FAILED ON THE TABLET, and what is done about each cause:
  //  (1) THE PAGE LIVES IN APPS SCRIPT'S SANDBOX IFRAME. Inside it,
  //      visualViewport and innerHeight often do not change at all when a
  //      system keyboard opens (the keyboard resizes only the outer page, and
  //      interactive-widget=resizes-content in 60 only reaches browsers that
  //      support it — not iOS Safari or most kiosk WebViews). The fit logic
  //      then read "no keyboard", so nothing was ever scrolled clear of it.
  //      keyboardInset() now ASSUMES a keyboard of KB_ASSUMED_LANDSCAPE /
  //      KB_ASSUMED_PORTRAIT of the page's full height whenever a touch device
  //      has a text box focused and nothing reports otherwise.
  //  (2) 50vh OF EXTRA PADDING IS ROOM TO SCROLL, NOT VISIBILITY. It let the
  //      box be scrolled up, but the sticky header and the group bar then ate
  //      the strip that was left. Typing mode (body.typing) hides everything
  //      but the name block, slims the header, and caps the matches' own height
  //      (capResults) so box + matches + Sign in all fit above the keyboard.
  //  (3) The fixed on-screen keyboard (#okb) is already subtracted by
  //      visibleBottom(); typing mode keeps its padding at 300px.
  var VV = window.visualViewport || null;
  var FIT_FOCUS = null;
  var FIT_FRAME = 0;
  var KB_ASSUMED_LANDSCAPE = 0.52;
  var KB_ASSUMED_PORTRAIT = 0.4;
  var TOUCH_DEVICE = ('ontouchstart' in window) ||
                      (typeof navigator !== 'undefined' && (navigator.maxTouchPoints || 0) > 0);
  // The tallest the page has been with nothing being typed: a drop below it
  // while typing means the browser DID resize the page for the keyboard.
  var BASE_H = window.innerHeight;
  var typingExitTimer = null;

  function isTypingBox(node) {
    if (!node || node.tagName !== 'INPUT') return false;
    var t = (node.type || 'text').toLowerCase();
    return t === 'text' || t === 'search' || t === 'tel' || t === 'email' || t === 'password' || t === 'number';
  }

  /** The button that finishes what this box is for — kept in view with it. */
  function actionFor(input) {
    if (!input) return null;
    if (input.id === 'pin') return document.querySelector('#pinbox button.big');
    if (input.id === 'search') return document.getElementById('astyped') || document.getElementById('results');
    return document.getElementById('go');
  }

  /**
   * HOW MUCH OF THE BOTTOM OF THE PAGE A SYSTEM KEYBOARD IS COVERING. Measured
   * where the browser reports it (the visual viewport shrank, or the page
   * itself was resized); assumed where it does not (see above). Zero when our
   * own on-screen keyboard is in use — that is subtracted separately.
   */
  function keyboardInset() {
    var h = window.innerHeight;
    if (!isTypingBox(document.activeElement)) {
      BASE_H = Math.max(BASE_H, h);
      return VV ? Math.max(0, Math.round(h - (VV.offsetTop + VV.height))) : 0;
    }
    var reported = VV ? Math.max(0, Math.round(h - (VV.offsetTop + VV.height))) : 0;
    if (reported > 80) return reported;
    if (BASE_H - h > 80) return 0;                 // the page was resized to fit
    if (KEYBOARD_ON || !TOUCH_DEVICE) return reported;
    return Math.round(BASE_H * (window.innerWidth > BASE_H ? KB_ASSUMED_LANDSCAPE : KB_ASSUMED_PORTRAIT));
  }

  /** The bottom of what can be seen, in the page's own (client) coordinates. */
  function keyboardTopY() {
    var top = VV ? VV.offsetTop + VV.height : window.innerHeight;
    return Math.min(top, window.innerHeight - keyboardInset());
  }

  function visibleBottom() {
    var bottom = keyboardTopY();
    var okb = document.getElementById('okb');
    if (okb && !okb.classList.contains('hide')) {
      var r = okb.getBoundingClientRect();
      if (r.height) bottom = Math.min(bottom, r.top);
    }
    return bottom;
  }

  function visibleTop() {
    var top = VV ? VV.offsetTop : 0;
    var header = document.querySelector('header');
    if (header) {
      var h = header.getBoundingClientRect();
      if (h.bottom > top) top = h.bottom;
    }
    return top;
  }

  /**
   * SCROLL SO THE BOX — AND, IF BOTH FIT, ITS BUTTON — ARE ON SCREEN. The box
   * always wins: if the two will not fit together the box is what is shown,
   * because a person who cannot see what they are typing stops typing.
   */
  function keepInView(input, action) {
    if (!input || !document.body.contains(input)) return;
    var top = visibleTop() + 8;
    var bottom = visibleBottom() - 8;
    var r = input.getBoundingClientRect();
    var lo = r.top;
    var hi = r.bottom;
    if (action && action !== input && document.body.contains(action)) {
      var a = action.getBoundingClientRect();
      if (a.height && Math.max(hi, a.bottom) - Math.min(lo, a.top) <= bottom - top) {
        lo = Math.min(lo, a.top);
        hi = Math.max(hi, a.bottom);
      }
    }
    var dy = 0;
    if (hi > bottom) dy = hi - bottom;
    if (lo - dy < top) dy = lo - top;
    if (Math.abs(dy) > 1) window.scrollBy(0, dy);
  }

  /** Re-dock the fixed strips to the top of the system keyboard. */
  function fitToKeyboard() {
    // The touch keyboard sits on the REPORTED system keyboard only: an assumed
    // inset must not lift it off the bottom of the screen.
    var reported = VV ? Math.max(0, Math.round(window.innerHeight - (VV.offsetTop + VV.height))) : 0;
    var okb = document.getElementById('okb');
    okb.style.bottom = reported + 'px';
    // Room to scroll the last box on a short screen up above the keyboard.
    var typing = isTypingBox(document.activeElement);
    document.body.classList.toggle('kb-up', typing || reported > 80);
    capResults();
  }

  /**
   * TYPING MODE: on while focus is inside the name block (the box, or a match
   * being tapped — so the layout does not jump under a finger between
   * touchstart and click); off a moment after focus leaves it, for the same
   * reason. See the body.typing rules in the stylesheet.
   */
  function syncTypingMode() {
    var block = document.getElementById('typeblock');
    var inside = !!(block && document.activeElement && block.contains(document.activeElement));
    if (inside) {
      if (typingExitTimer) { window.clearTimeout(typingExitTimer); typingExitTimer = null; }
      if (!document.body.classList.contains('typing')) {
        document.body.classList.add('typing');
        window.scrollTo(0, 0);
      }
      capResults();
      return;
    }
    if (!document.body.classList.contains('typing') || typingExitTimer) return;
    typingExitTimer = window.setTimeout(function () {
      typingExitTimer = null;
      var b = document.getElementById('typeblock');
      if (b && document.activeElement && b.contains(document.activeElement)) return;
      document.body.classList.remove('typing');
      capResults();
    }, 350);
  }

  /**
   * THE MATCHES SCROLL INSIDE THEIR OWN BOX. While typing, the box is sized to
   * the room between itself and the top of the keyboard, minus the Sign in
   * button under it, so the button is always on screen; otherwise the
   * stylesheet's 45vh cap applies.
   */
  function capResults() {
    var m = document.getElementById('matches');
    if (!m) return;
    if (!document.body.classList.contains('typing')) { m.style.maxHeight = ''; return; }
    var btn = document.getElementById('astyped');
    var below = 0;
    var node = m.nextElementSibling;
    while (node) { below += node.offsetHeight + 8; node = node.nextElementSibling; }
    void btn;
    var room = visibleBottom() - m.getBoundingClientRect().top - below - 10;
    m.style.maxHeight = Math.max(72, Math.floor(room)) + 'px';
  }

  function fitSoon() {
    if (FIT_FRAME) return;
    var later = window.requestAnimationFrame || function (fn) { return window.setTimeout(fn, 16); };
    FIT_FRAME = later(function () {
      FIT_FRAME = 0;
      fitToKeyboard();
      if (FIT_FOCUS && document.activeElement === FIT_FOCUS) keepInView(FIT_FOCUS, actionFor(FIT_FOCUS));
    });
  }

  if (VV) {
    VV.addEventListener('resize', fitSoon);
    VV.addEventListener('scroll', fitSoon);
  }
  window.addEventListener('resize', fitSoon);

  document.addEventListener('focusin', function (e) {
    syncTypingMode();
    if (!isTypingBox(e.target)) return;
    FIT_FOCUS = e.target;
    if (!VV) {
      try { e.target.scrollIntoView({ block: 'center' }); } catch (err) { e.target.scrollIntoView(); }
    }
    fitSoon();
    // The keyboard animates in over a few hundred milliseconds, and not every
    // browser reports each step: fit once more after it has settled.
    window.setTimeout(fitSoon, 350);
  });
  document.addEventListener('focusout', function () {
    window.setTimeout(function () {
      if (!isTypingBox(document.activeElement)) FIT_FOCUS = null;
      syncTypingMode();
      fitSoon();
    }, 0);
  });

  // NOTHING CARRIES OVER TO THE NEXT HAND. A tablet left half-answered — a
  // program ticked, a name half typed, a group half chosen — goes back to the
  // first question after IDLE_RESET_MS with no touch or key, so the next person
  // never inherits it. Not while setup is up (somebody is configuring), and
  // not mid-write (a sign-in the page has already handed to the server).
  var IDLE_RESET_MS = 60000;
  var idleTimer = null;
  function idleReset() {
    idleTimer = null;
    if (STEP === 'setup' || !SETUP || !DAY || busy) return;
    var pristine = STEP === 'events' && !hereForCount() && !Object.keys(TICKED).length && !CONFIRMING;
    if (pristine) { applyPendingDay(); return; }
    closeConfirm();
    startNextPerson();
    STEP = 'events';
    hideStatus();
    draw();
    applyPendingDay();
    window.scrollTo(0, 0);
  }
  function touchIdle() {
    if (idleTimer) window.clearTimeout(idleTimer);
    idleTimer = window.setTimeout(idleReset, IDLE_RESET_MS);
  }
  ['pointerdown', 'touchstart', 'keydown', 'input'].forEach(function (n) {
    document.addEventListener(n, touchIdle, true);
  });
  touchIdle();

  // THE BOARD STAYS CURRENT: other tablets and the desk sign people in too, so an
  // idle list is re-read every half minute. syncDay() leaves a half-answered
  // screen alone (screenIsIdle), so this never redraws under a finger.
  if (typeof setInterval === 'function') setInterval(function () {
    if (!busy && SETUP && DAY && !document.hidden) syncDay();
  }, 30000);
  // AND AT ONCE WHEN THE SCREEN COMES BACK. A computer that slept overnight,
  // or a tab somebody switches back to, re-reads straight away instead of
  // showing the old list for up to half a minute — which is the first thing
  // anybody sees in the morning, and is when the day turns over
  // (rollToNewDay). A list that never loaded is tried again too. At most once
  // every 10 seconds: focus fires on ordinary taps as well.
  var LAST_SYNC_AT = 0;
  function syncOnReturn() {
    if (busy || !SETUP || STEP === 'setup' || document.hidden) return;
    if (Date.now() - LAST_SYNC_AT < 10000) return;
    LAST_SYNC_AT = Date.now();
    if (DAY) syncDay(); else loadDay();
  }
  document.addEventListener('visibilitychange', syncOnReturn);
  window.addEventListener('pageshow', function (e) { if (e && e.persisted) syncOnReturn(); });
  window.addEventListener('focus', syncOnReturn);
  // The minute hand moves too: a program that has just started or ended is
  // re-ranked on the first screen — only while nothing is half answered.
  var STATUS_SIG = '';
  if (typeof setInterval === 'function') setInterval(function () {
    if (STEP !== 'events' || !DAY || busy || !screenIsIdle()) return;
    var sig = eventChoices().map(function (c) { return c.value + ':' + c.status; }).join('|');
    if (STATUS_SIG && sig !== STATUS_SIG) draw();
    STATUS_SIG = sig;
  }, 30000);

  start();
</script>
`;
}
