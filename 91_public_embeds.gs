// ============================================================================
// 18. THE PUBLIC EMBEDS  (the pages that live on somebody else's website)
// ============================================================================
//
// Two of the pages this deployment serves are not opened by staff, not opened
// at the door, and not opened from a calendar invitation. They are opened by a
// stranger, on a phone, and increasingly INSIDE AN IFRAME on the
// organization's own website. That audience is a different thing from the
// door, and this file is where the difference is declared once:
//
//   1. THEY MAY BE FRAMED, AND NOTHING ELSE HERE MAY BE. Every page in
//      DOOR_ROUTES (60) WRITES to the workbook, and letting any site frame one
//      of those is how a tap on somebody else's page becomes a check-in on
//      this one. The public pages write nothing at all, so servePublicEmbed()
//      is the ONE place XFrameOptionsMode.ALLOWALL is written, and it serves
//      only the pages declared here. A page that one day grows a write leaves
//      this table in the same edit.
//   2. THEY ARE UNGATED. No PIN, no location pin, no identity — a page that
//      asks a stranger for a staff code is a page that becomes a phone call.
//   3. THEY SHARE ONE LOOK. Both sit in the same colored block on the same
//      website, and two pages that NEARLY match is worse than either, so the
//      stylesheet is publicEmbedStyles() below rather than a copy apiece.
//
// WHY THEY LEFT 60. That file is the DOOR's router; the public pages were rows
// in the middle of it that anybody working on the tablet had to read past, and
// their one distinguishing property — being frameable — was a flag on a row
// describing a property of the RESPONSE. doGet() now asks this table first and
// doorRouteUrlMode_() asks publicEmbedUrlMode() first, so a printed ?mode= and
// this router still cannot drift apart.
//
// Behavior and vocabulary only. Numbered last for the usual reason — never
// renumber — and safely: PUBLIC_EMBED_ROUTES is lazy (01a), the mode and span
// lists are self-contained consts, and every page it names is a hoisted
// function.
// ============================================================================

/**
 * What ?mode= has to say to get the PUBLIC CALENDAR (section 17).
 *
 * Spelled several ways for the same reason the roster's list is: this one is
 * printed on paper and typed into a newsletter by somebody who is not looking
 * at this file, and 'calendar' and 'events' are what a person writing about it
 * reaches for. A spelling missing from here is not an error page — it falls
 * through to the door app, which is the wrong page in front of the wrong
 * audience. (It lived in 60 until the public pages moved here.)
 */
const PUBLIC_CALENDAR_MODES = ['public', 'calendar', 'programs', 'events', 'signup', 'sign-up', 'signups'];

/**
 * And what gets the REGULAR PROGRAMS page (section 18a) — the same programs
 * asked about the other way round: not "what is on this Thursday" but "what
 * runs every Thursday".
 *
 * DELIBERATELY NOT 'weekly'. `?span=weekly` already means something else on
 * the calendar page — the next seven days — and one word meaning two things
 * across two links that are printed side by side is how somebody puts the
 * wrong address in a newsletter. This page is the one about programs that
 * RECUR; the span is about how much of the diary you are shown.
 */
const PUBLIC_REGULAR_MODES = ['regular', 'recurring', 'ongoing', 'classes',
  'every-week', 'regular-programs', 'weekly-programs'];

/**
 * A COLOUR PER BUILDING, from the website's own two.
 *
 * Which building a session is at is the second question every caller asks,
 * and on a page of tiles it is the one a person is SCANNING for rather than
 * reading. A colour answers it before the words do — so the building's chip
 * is filled and the tile carries a stripe of the same colour down its edge.
 *
 * Keyed on the building's name in lower case, because the name is typed by
 * staff into Config and read back with whatever capitals it was given that
 * day. A building not named here is drawn in the neutral outline rather than
 * being given a colour nobody chose: a third building appearing in a colour
 * that means something else on the website is worse than one in grey.
 */
const PUBLIC_LOCATION_COLORS = {
  ashbridge: 'loc-green',
  narberth: 'loc-yellow'
};

/** The map as the pages read it — one place, so both pages colour alike. */
function publicLocationColorMap() {
  return PUBLIC_LOCATION_COLORS;
}

/** `var LOC_COLORS = …;` for a page's inline script. */
function publicLocationColorScript() {
  const data = JSON.stringify(JSON.stringify(publicLocationColorMap()))
    .replace(/<\//g, '<\\/');
  return `var LOC_COLORS = JSON.parse(${data});`;
}

/**
 * WHICH RANGE A PUBLIC LINK OPENS ON: 'week', 'month', 'all', or '' for the
 * page's own default.
 *
 * Spelled several ways for the same reason the modes are: these URLs are
 * typed by hand, printed, and pasted into a newsletter, and "weekly" not
 * working when "week" does is the sort of thing nobody ever reports — the
 * link simply looks like it does not do what it was described as doing.
 */
const PUBLIC_CALENDAR_SPANS = {
  week: 'week', weekly: 'week', 'this-week': 'week', '7': 'week',
  month: 'month', monthly: 'month', 'this-month': 'month', '31': 'month',
  all: 'all', everything: 'all', full: 'all', '0': 'all'
};

function publicCalendarSpanRequested_(params) {
  const asked = String((params && (params.span || params.range)) || '').trim().toLowerCase();
  // Own keys only: ?span=constructor used to come back as Object's constructor.
  return Object.prototype.hasOwnProperty.call(PUBLIC_CALENDAR_SPANS, asked)
    ? PUBLIC_CALENDAR_SPANS[asked] : '';
}

/**
 * EVERY PUBLIC PAGE, IN THE ORDER THEY ARE TRIED — the same shape DOOR_ROUTES
 * uses, and read by both the router and the link builder:
 *
 *   id     what the page is called; checkInPageUrl({ mode: 'regular' }) etc.
 *   mode   the ?mode= this page's own URLs carry
 *   modes  every spelling that reaches it (see the two lists above)
 *   title  the browser tab
 *   build  the page, from the request
 *
 * BUILT LAZILY (see 01a_lazy_globals.gs): the entries name functions and
 * constants from other files, in a project that is one global scope evaluated
 * in whatever order it happens to be stored in.
 */
defineLazyGlobal_('PUBLIC_EMBED_ROUTES', () => [
  {
    id: 'public',
    mode: 'public',
    modes: PUBLIC_CALENDAR_MODES,
    title: 'Programs & Sign-Ups',
    // WHAT IS ON. Everything between now and the end of next month, one tile
    // per program, with the CURRENT sign-up form behind each date — which for
    // a Regular program is the thing an emailed link is always wrong about a
    // month later. ?span= and ?building= only decide how it OPENS; every
    // filter is still one tap away (see publicCalendarViewOptions in 86).
    build: params => buildPublicCalendarHtml(
      publicProgramCalendar({}), publicCalendarViewOptions(params))
  },
  {
    id: 'regular',
    mode: 'regular',
    modes: PUBLIC_REGULAR_MODES,
    title: 'Regular Programs',
    // WHAT RUNS EVERY WEEK, weekday by weekday — the standing invitations,
    // for somebody deciding whether to JOIN something rather than whether to
    // come on Thursday. Built by folding the same snapshot the calendar page
    // is built from: one tab read, one cache, two pages.
    build: params => buildPublicRegularHtml(
      publicRegularPrograms({}), publicCalendarViewOptions(params))
  }
]);

/** The public page this request is asking for, or null for anything else. */
function publicEmbedRoute(params) {
  const mode = String((params && (params.mode || params.view)) || '').trim().toLowerCase();
  if (!mode) return null;
  for (let i = 0; i < PUBLIC_EMBED_ROUTES.length; i++) {
    if (PUBLIC_EMBED_ROUTES[i].modes.indexOf(mode) !== -1) return PUBLIC_EMBED_ROUTES[i];
  }
  return null;
}

/**
 * The ?mode= a caller's name for a public page is spelled as in a URL, or ''
 * when no public page answers to that name. checkInPageUrl() asks this before
 * it asks DOOR_ROUTES — which is what keeps a printed link and this table
 * together now that the pages are declared here.
 */
function publicEmbedUrlMode(requested) {
  const asked = String(requested || '').trim().toLowerCase();
  if (!asked) return '';
  for (let i = 0; i < PUBLIC_EMBED_ROUTES.length; i++) {
    const route = PUBLIC_EMBED_ROUTES[i];
    if (route.id === asked || route.modes.indexOf(asked) !== -1) return route.mode;
  }
  return '';
}

/**
 * THE ONE PLACE A FRAMEABLE PAGE IS SERVED FROM. See point 1 in the banner:
 * ALLOWALL belongs to these pages and to nothing else in this deployment, so
 * it is written once, here, rather than being a flag a future route could
 * pick up by copying its neighbour.
 */
function servePublicEmbed(route, params) {
  const out = HtmlService.createHtmlOutput(route.build(params || {}))
    .setTitle(route.title)
    // These are read on a phone as often as on a desk, and inside a frame
    // whose width is somebody else's column.
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
  out.setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  return out;
}

/**
 * THE LOOK BOTH PUBLIC PAGES ARE DRAWN IN — one stylesheet, shared.
 *
 * IT HAS NO BACKGROUND OF ITS OWN, AND NO DARK MODE. This is pasted into a
 * block on the organization's website whose color the website chooses — a
 * soft green on the sign-up page, a yellow further down — so `body` is
 * transparent and every surface that has to be readable paints itself white
 * and says so. The dark-mode block this stylesheet used to carry was worse
 * than useless in that setting: it turned the text pale on a phone set to
 * dark while the block behind it stayed green, which is the whole of why the
 * "3 programs · 12 dates · Refresh" line could not be seen.
 *
 * The vocabulary is the website's own: black pill buttons, generous rounding,
 * a single geometric typeface, green for "there is room" and amber for "this
 * one is full".
 */
function publicEmbedStyles() {
  return `
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>
  /* A stranger on a phone, in a hurry, possibly at arm's length: everything
     here is sized for reading standing up, and every tap target is a thumb. */
  :root {
    --ink: #16181A; --muted: #56605C; --line: #D5DDD3; --card: #FFFFFF;
    --page: #F4F7F2; --brand: #101010; --brand-ink: #FFFFFF;
    --open: #2F7A46; --open-bg: #E4F1E1; --warn: #7A5300; --warn-bg: #FBEBC6;
    --quiet: #4A5250; --quiet-bg: #EFF2ED;
    /* The website's own two colours, doing a job: which building this is. */
    --loc-green: #C9E1B5; --loc-green-ink: #22521C;
    --loc-yellow: #F5CE63; --loc-yellow-ink: #5C4200;
    --shadow: 0 1px 2px rgba(20,30,20,.05), 0 2px 8px rgba(20,30,20,.06);
    --radius: 18px;
  }
  * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
  /* TRANSPARENT ON PURPOSE — the website's own section color is the page. */
  body { margin: 0; background: transparent; color: var(--ink);
         font-family: 'Poppins', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
         font-size: 16px; line-height: 1.45; -webkit-font-smoothing: antialiased; }
  /* THIS IS READ LANDSCAPE AS OFTEN AS PORTRAIT — it is a block on a website
     opened on a laptop, and a phone turned sideways at the door. So the page
     takes the width it is given rather than a column down the middle of it:
     three tiles a row on a wide screen, seven weekday columns on the regular
     programs page, and the same page folded to one column on a phone. */
  .wrap { max-width: 1240px; margin: 0 auto; padding: 0 16px 64px 16px; }

  /* WHO THIS IS. Sized like a masthead rather than a page title, because for
     somebody who followed a forwarded link it is the first question. */
  header { padding: 26px 0 14px 0; }
  header .eyebrow { margin: 0 0 4px 0; color: var(--muted); font-size: 13px;
                    font-weight: 600; letter-spacing: .1em; text-transform: uppercase; }
  header h1 { margin: 0; font-size: 32px; line-height: 1.1; letter-spacing: -.022em; font-weight: 700; }
  header p.blurb { margin: 8px 0 0 0; color: var(--ink); font-size: 16px; max-width: 62ch; }
  header p.lines { margin: 10px 0 0 0; color: var(--ink); font-size: 14px; }
  header p.lines a { color: var(--ink); text-decoration: underline; font-weight: 600; }
  header p.places { margin: 4px 0 0 0; color: var(--muted); font-size: 13px; }

  /* THE CONTROL BAR IS A CARD, NOT A LINE. It was transparent controls on a
     transparent page, which on a colored website block came out as a row
     nobody could see. It paints itself, keeps a border, and stays put while
     the list scrolls under it. */
  .controls { position: sticky; top: 0; z-index: 4; background: var(--card);
              border: 1px solid var(--line); border-radius: var(--radius);
              padding: 10px; margin: 4px 0 2px 0; box-shadow: var(--shadow); }
  .seg { display: flex; gap: 6px; background: var(--quiet-bg); border-radius: 999px; padding: 4px; }
  .seg button { flex: 1; border: 0; background: transparent; color: var(--quiet); font-size: 14px;
                font-weight: 600; padding: 10px 8px; border-radius: 999px; cursor: pointer;
                font-family: inherit; transition: background .12s ease, color .12s ease; }
  .seg button[aria-pressed="true"] { background: var(--brand); color: var(--brand-ink); }

  /* THE BUILDING IS A ROW OF PILLS, NOT A DROPDOWN. Which building a program
     is in is the second question every caller asks, and a <select> hides the
     answer until it is opened. Pills say both things at once: which buildings
     have anything on, and which one is being shown. */
  .locbar { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
  .locbar button { border: 1px solid var(--line); background: var(--card); color: var(--ink);
                   font: inherit; font-size: 14px; font-weight: 600; padding: 8px 14px;
                   border-radius: 999px; cursor: pointer; display: inline-flex;
                   align-items: center; gap: 6px; }
  .locbar button[aria-pressed="true"] { background: var(--brand); color: var(--brand-ink);
                                        border-color: var(--brand); }
  .locbar button .pin { font-size: 10px; opacity: .75; }

  .row2 { display: flex; gap: 8px; margin-top: 8px; }
  .row2 input { flex: 1; min-width: 0; font-family: inherit; font-size: 15px;
        padding: 11px 14px; border: 1px solid var(--line); border-radius: 999px;
        background: var(--card); color: var(--ink); }
  /* THE LINE THAT SAYS HOW MUCH YOU ARE LOOKING AT, and it is readable now:
     the count is ink rather than a grey that only worked on a white page, and
     Refresh is an outlined pill rather than blue text on nothing. */
  .count { color: var(--ink); font-size: 13px; font-weight: 500; margin-top: 10px;
           display: flex; gap: 8px; align-items: center; justify-content: space-between; }
  .count button { border: 1px solid var(--line); background: var(--card); color: var(--ink);
                  font: inherit; font-size: 13px; font-weight: 600; cursor: pointer;
                  padding: 6px 14px; border-radius: 999px; }

  /* TWO TILES A ROW, one on a phone — and anything that is not a tile (the
     lunch pin, an empty state, a failed read) spans the whole width.
     Stretched, not top-aligned: two tiles side by side with different
     numbers of dates on them read as a ragged edge otherwise. */
  #list { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 12px; margin-top: 16px; }
  #list > .full { grid-column: 1 / -1; }
  @media (min-width: 1100px) { #list { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
  @media (max-width: 640px) { #list { grid-template-columns: 1fr; } }

  /* THE WEEK, AS COLUMNS. One column per weekday that has anything on, each
     one a stack of tiles under its own heading — which is how a week is read
     when the question is "what is on Tuesdays", and what makes the page work
     landscape: seven narrow columns across a laptop, folding to two on a
     tablet and one on a phone. auto-fit rather than repeat(7) so a centre
     that runs nothing on Sundays does not print an empty column. */
  #list.week { grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
               align-items: start; gap: 14px; }
  @media (min-width: 1100px) { #list.week { grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); } }
  @media (max-width: 640px) { #list.week { grid-template-columns: 1fr; } }
  .daycol { display: flex; flex-direction: column; gap: 10px; min-width: 0; }

  /* THE WEEKDAY HEADINGS on the regular-programs page: a black pill, so the
     week reads as a week rather than as grey type on a colored block. */
  h2.day { margin: 0; font-size: 13px; font-weight: 700; letter-spacing: .08em;
           text-transform: uppercase; }
  h2.day span { background: var(--brand); color: var(--brand-ink); border-radius: 999px;
                padding: 7px 14px; display: block; text-align: center; }

  /* ONE PROGRAM, ONE TILE, AND THE WHOLE TILE IS THE BUTTON. */
  .prog { background: var(--card); border: 1px solid var(--line); border-radius: var(--radius);
          padding: 14px 16px 13px 16px; box-shadow: var(--shadow); cursor: pointer;
          transition: transform .08s ease, border-color .12s ease, box-shadow .12s ease; }
  .prog:hover { border-color: var(--brand); }
  .prog:active { transform: scale(.992); }
  .prog:focus-visible { outline: 3px solid var(--brand); outline-offset: 2px; }
  .prog.flat { cursor: default; }
  .prog.flat:hover { border-color: var(--line); }
  .prog.flat:active { transform: none; }
  .prog.opening { opacity: .6; }
  /* THE BUILDING'S COLOUR, DOWN THE EDGE OF THE TILE. The chip says it in
     words; the stripe is what a person scanning a screen of tiles actually
     sees, before they have read anything. */
  .prog.loc-green { border-left: 7px solid var(--loc-green); }
  .prog.loc-yellow { border-left: 7px solid var(--loc-yellow); }
  .prog .head { display: flex; gap: 10px; align-items: center; }
  .prog .name { font-size: 18px; font-weight: 600; letter-spacing: -.01em; flex: 1; min-width: 0; }
  /* NO "SIGN UP" BUTTON. The whole tile is already the button, and a pill
     inside a button is a second thing to aim at that does the same thing —
     on a tile in a narrow weekday column it was also the widest thing on it.
     What is left in this slot is the states that are NOT an invitation: a
     sentence, quietly, because they are the answers a tap cannot give. */
  .prog .cta { flex: 0 0 auto; font-size: 13px; font-weight: 500; white-space: nowrap;
               color: var(--muted); }
  .prog .cta.warn { background: var(--warn-bg); color: var(--warn); font-weight: 600;
                    border-radius: 999px; padding: 5px 12px; }
  .prog .when { color: var(--muted); font-size: 14px; margin-top: 5px; }
  .prog .meta { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin-top: 9px; }
  .tag { font-size: 12px; font-weight: 600; padding: 4px 10px; border-radius: 999px;
         background: var(--quiet-bg); color: var(--quiet); }
  /* THE BUILDING, ON EVERY TILE, AND IT IS THE LOUDEST CHIP ON IT — filled
     in that building's own colour (see PUBLIC_LOCATION_COLORS), a size up
     from the tags beside it, and never grey unless the building is one this
     file has no colour for. */
  .tag.where { background: var(--card); color: var(--ink); border: 1px solid var(--brand);
               font-weight: 700; font-size: 13px; padding: 5px 12px; letter-spacing: .01em; }
  .tag.where.loc-green { background: var(--loc-green); color: var(--loc-green-ink);
                         border-color: var(--loc-green); }
  .tag.where.loc-yellow { background: var(--loc-yellow); color: var(--loc-yellow-ink);
                          border-color: var(--loc-yellow); }
  .tag.open { background: var(--open-bg); color: var(--open); }
  .tag.warn { background: var(--warn-bg); color: var(--warn); }

  /* THE DATES ARE TAP TARGETS OF THEIR OWN. Each carries its own session's
     form, which for a Regular program is a different form each month — the
     whole reason a printed link goes stale and this page does not. */
  .dates { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 11px; }
  .chip { font-size: 13px; font-weight: 600; padding: 7px 12px; border-radius: 999px;
          border: 1px solid var(--line); background: var(--page); color: var(--ink);
          text-decoration: none; font-variant-numeric: tabular-nums; display: inline-block;
          transition: transform .08s ease, border-color .12s ease; }
  a.chip:hover { border-color: var(--brand); }
  a.chip:active { transform: scale(.97); }
  .chip.today { border-color: var(--brand); color: var(--brand); font-weight: 700; }
  /* A FULL DATE IS AMBER, NOT ABSENT. It is still a date somebody may want —
     the form behind it is the waiting list — so it is coloured rather than
     hidden, and the tile says what the colour means when it has both. */
  .chip.full { background: var(--warn-bg); border-color: var(--warn-bg); color: var(--warn); }
  .chip.quiet { color: var(--muted); }
  .chip.opening { opacity: .55; }
  .chip.more { border-style: dashed; color: var(--muted); cursor: pointer; font-family: inherit; }
  .legend { margin-top: 8px; font-size: 12px; color: var(--muted); }
  .legend b { color: var(--warn); font-weight: 700; }

  /* "Showing programs matching …" — present only while a search is active. */
  .qbar { background: var(--card); border: 1px solid var(--line); border-radius: var(--radius);
          padding: 10px 14px; margin-top: 12px; font-size: 14px; display: none; }
  .qbar a, .empty a { color: var(--ink); font-weight: 600; text-decoration: underline; cursor: pointer; }
  .empty a { display: inline-block; margin-top: 10px; }
  .empty { text-align: center; color: var(--muted); padding: 44px 20px; background: var(--card);
           border: 1px solid var(--line); border-radius: var(--radius); }
  .empty b { display: block; color: var(--ink); font-size: 17px; margin-bottom: 6px; }
  .notice { background: var(--warn-bg); color: var(--warn); border-radius: var(--radius);
            padding: 14px 16px; margin: 18px 0; font-size: 15px; }
  footer { color: var(--muted); font-size: 13px; text-align: center; margin-top: 30px;
           line-height: 1.6; }
</style>`;
}

/**
 * THE EMBED SKIN, or '' — what changes when the page is inside a frame.
 *
 * Written SERVER-side rather than switched on by a class the page's own
 * script adds, because a class added by script is a class added after the
 * first paint: the heading would be drawn, seen, and then removed, inside
 * somebody else's website. There is no frame in which this page looks like a
 * page that got dressed.
 *
 * What it does is take things AWAY. The introduction is the host site's job —
 * it has already said whose calendar this is, and said it in its own typeface
 * — the sticky bar unsticks (the frame is resized to the content, so there is
 * nothing here to scroll past), and the bottom padding goes, because in a
 * frame it is empty space nobody can explain rather than room for a thumb.
 */
function publicEmbedSkinStyles(embed, scoped) {
  if (!embed && !scoped) return '';
  // SCOPED is the static page's form (99zu): a page served from GitHub Pages
  // cannot know it is framed until the browser tells it, so the same rules sit
  // under `html.is-embed`, which a script in <head> sets BEFORE the first
  // paint (publicStaticParamsScript) — the embed skin is still never drawn
  // late, it is just switched on by a class that arrives before anything is.
  const p = scoped ? 'html.is-embed ' : '';
  return `
<style>
  ${p}.wrap { padding: 0 2px 2px 2px; max-width: none; }
  ${p}.controls { position: static; margin-top: 0; }
  ${p}footer { margin-top: 18px; font-size: 12px; }${scoped ? `
  html.is-embed header { display: none; }` : ''}
</style>`;
}

/**
 * THE FRAME'S HEIGHT, POSTED TO THE WEBSITE — the one script both public
 * pages share, inlined into each with its own `mode`.
 *
 * TO window.top, NOT window.parent. HtmlService serves the page inside a
 * sandboxed googleusercontent frame, inside Google's own script.google.com
 * wrapper, inside the website's <iframe>: window.parent is Google's wrapper,
 * which ignores the message, so for as long as this posted to the parent the
 * website never heard a height and had to force a fixed one. The website is
 * window.top. The message carries `mode` so a page embedding both public
 * pages can tell which frame a height belongs to — the listener can no
 * longer match on event.source, because the sender is the NESTED frame, not
 * the one the website created.
 *
 * MEASURED OFF .wrap, not document.documentElement.scrollHeight: inside a
 * frame the document is never shorter than the frame, so a page that got
 * SHORTER (a filter narrowed it) would go on reporting the old, taller
 * height forever. Debounced to one message per PUBLIC_EMBED_HEIGHT_DEBOUNCE_MS,
 * because a ResizeObserver fires on every pixel of a font settling.
 *
 * Expects `EMBED` ({ embed, message }) to be defined by the page.
 */
function publicEmbedHeightScript(mode) {
  return `
  var HEIGHT_MODE = ${JSON.stringify(String(mode || ''))};
  var lastHeight = 0;
  var heightTimer = null;
  function measureHeight() {
    var wrap = document.querySelector('.wrap');
    if (wrap) {
      var rect = wrap.getBoundingClientRect();
      return Math.ceil(rect.bottom + (window.pageYOffset || 0));
    }
    return document.documentElement ? document.documentElement.scrollHeight : 0;
  }
  function sendHeight() {
    heightTimer = null;
    if (!EMBED.embed || window.top === window) return;
    var height = measureHeight();
    if (!height || Math.abs(height - lastHeight) < 2) return;
    lastHeight = height;
    try {
      window.top.postMessage({ type: EMBED.message, mode: HEIGHT_MODE, height: height }, '*');
    } catch (err) { /* a host that will not be spoken to keeps its fixed height */ }
  }
  function postHeight() {
    if (heightTimer) window.clearTimeout(heightTimer);
    heightTimer = window.setTimeout(sendHeight, ${PUBLIC_EMBED_HEIGHT_DEBOUNCE_MS});
  }
  function watchHeight() {
    if (!EMBED.embed) return;
    sendHeight();
    window.addEventListener('load', postHeight);
    window.addEventListener('resize', postHeight);
    var wrap = document.querySelector('.wrap');
    if (window.ResizeObserver && wrap) {
      new window.ResizeObserver(postHeight).observe(wrap);
    } else {
      window.setInterval(postHeight, 1000);
    }
  }
  /**
   * A background re-read that brought something new: redraw it without
   * moving anybody. The filters, the search box and the building live in
   * the page's view state and the input itself, so a redraw keeps them; the scroll is put back
   * by hand because replacing the list can move it.
   */
  function redrawKeepingPlace(redraw) {
    var x = window.pageXOffset || 0, y = window.pageYOffset || 0;
    redraw();
    try { window.scrollTo(x, y); } catch (err) { /* nothing to restore */ }
  }`;
}

/**
 * THE SEARCH BOX'S LOGIC, shared by both public pages and inlined into each.
 *
 * Words are ANDed: every word must appear somewhere in the haystack the page
 * builds for a program (matchesSearch). The ?q= term arrives in EMBED.query
 * (already trimmed and capped by publicCalendarSearchQuery_ in 86) and is only
 * ever written to the page with textContent or an input's .value — never as
 * markup. "Clear search" goes to EMBED.clearUrl in the TOP window, because the
 * frame is not the address bar; if the visitor has since typed a different
 * term in the box, it clears the box in place instead.
 *
 * Expects `view` ({ q }), `EMBED` ({ query, clearUrl }), `el()` and `draw()`
 * from the page, and an element #qbar.
 */
function publicSearchScript() {
  return `
  // Both sides are worn down the same way before comparing: case, accents,
  // apostrophes and hyphens go ("t'ai chi" -> "tai chi", "Mah-Jongg" ->
  // "mahjongg"), other punctuation and "&" become spaces / "and".
  function foldSearchText(text) {
    var t = String(text || '').toLowerCase();
    try { t = t.normalize('NFD').replace(/[\\u0300-\\u036f]/g, ''); } catch (err) { /* old browser */ }
    return t.replace(/&/g, ' and ')
      .replace(/['\\u2018\\u2019\\u02bc\\-\\u2010-\\u2015]/g, '')
      .replace(/[^a-z0-9]+/g, ' ').trim();
  }
  function searchWords() {
    return foldSearchText(view.q).split(' ').filter(Boolean);
  }
  function matchesSearch(haystack, words) {
    var hay = foldSearchText(haystack);
    var compact = hay.replace(/ /g, '');
    for (var i = 0; i < words.length; i++) {
      var w = words[i];
      if (hay.indexOf(w) !== -1 || compact.indexOf(w) !== -1) continue;
      // a plural the title does not use ("classes" -> "class", "games" -> "game")
      if (w.length > 3 && w.slice(-1) === 's' && (hay.indexOf(w.slice(0, -1)) !== -1 ||
          (w.slice(-2) === 'es' && hay.indexOf(w.slice(0, -2)) !== -1))) continue;
      return false;
    }
    return true;
  }
  function clearSearchLink() {
    var link = el('a', '', 'Clear search');
    link.href = EMBED.clearUrl || '#';
    link.target = '_top';
    link.rel = 'noopener';
    link.addEventListener('click', function (event) {
      if (EMBED.query && view.q.trim() === EMBED.query) return; // reload the host page without ?q=
      event.preventDefault();
      EMBED.query = '';
      view.q = '';
      document.getElementById('q').value = '';
      draw();
    });
    return link;
  }
  // scope: optional words after the term, saying where the search looked
  // ("on every upcoming date") when that is wider than what the page shows.
  function drawSearchBar(resultCount, scope) {
    var bar = document.getElementById('qbar');
    var term = String(view.q || '').trim();
    bar.textContent = '';
    if (!term || !DATA || DATA.ok === false) { bar.style.display = 'none'; return; }
    bar.style.display = 'block';
    bar.appendChild(document.createTextNode('Showing programs matching "' + term + '"'
      + (scope ? ' ' + scope : '') + ' \\u00b7 '
      + (resultCount === 1 ? '1 result' : resultCount + ' results') + ' \\u00b7 '));
    bar.appendChild(clearSearchLink());
  }
  function noMatchBox() {
    var none = el('div', 'empty full');
    none.appendChild(el('b', '', 'No programs match "' + String(view.q || '').trim() + '".'));
    none.appendChild(clearSearchLink());
    return none;
  }`;
}

/** How long the height report waits for things to settle. */
const PUBLIC_EMBED_HEIGHT_DEBOUNCE_MS = 100;

// ============================================================================
// 18c. THE STATIC FORM OF BOTH PAGES  (served from GitHub Pages, 99zu)
// ============================================================================
//
// The Apps Script route draws these pages in a sandboxed iframe inside Google's
// own wrapper, after a redirect, from a script execution — and that is most of
// what a visitor waits for, whatever is in the snapshot. The same two pages are
// therefore also published as FILES (99zu): an HTML page with no data in it and
// a JSON file beside it, on GitHub Pages' CDN. The page is the SAME template —
// buildPublicCalendarHtml / buildPublicRegularHtml take `options.static` — so
// there is one page to maintain, not a second one that drifts.
//
// What the static form changes, and only this:
//
//   1. THE DATA COMES FROM A FETCH, started in <head> (publicStaticParamsScript)
//      so it is in flight while the rest of the page parses. The Apps Script
//      form inlines it instead; nothing else about the page differs.
//   2. THE QUERY STRING IS READ IN THE BROWSER. Apps Script reads ?embed=,
//      ?building=, ?span= and ?q= on the server; a file cannot, so
//      publicStaticParams() reimplements exactly those four readers
//      (publicCalendarViewOptions, publicCalendarSpanRequested_,
//      isPublicCalendarEmbedRequest_, publicCalendarSearchQuery_) and
//      tests/public_static_pages.test.js runs both over the same inputs.
//   3. ANYTHING THAT GOES WRONG HANDS THE VISITOR TO THE APPS SCRIPT PAGE:
//      the fetch fails or times out, the JSON is not usable, or it is older
//      than PUBLIC_STATIC_STALE_AFTER_MS (the publisher has stopped). The
//      address is baked in at publish time and carries the original query
//      string. A visitor on the static page never sees "could not load" unless
//      there is no Apps Script address to fall back to.
//   4. THE EMBED HEIGHT MESSAGE IS UNCHANGED (same type, same mode, posted to
//      window.top), so the website's listener works for either origin.
//
// What it does NOT change: the snapshot's fields. The JSON is the snapshot
// 86 builds, byte for byte apart from being serialized — the field list that
// may leave the workbook is pinned in tests/public_calendar.test.js and the
// publisher's own test pins that the files carry nothing else.
// ============================================================================

/** The published file names, per page — the publisher and the pages both read this. */
const PUBLIC_STATIC_FILES = {
  public: { page: 'index.html', data: 'schedule.json' },
  regular: { page: 'regular.html', data: 'regular.json' }
};

/**
 * How old a fetched file may be before the page stops trusting it and hands the
 * visitor to the Apps Script page. The publisher re-pushes unchanged data every
 * PUBLIC_PAGES_HEARTBEAT_MS (3h), so a healthy file is never this old.
 */
const PUBLIC_STATIC_STALE_AFTER_MS = 12 * 60 * 60 * 1000;

/** How long the first fetch may take before the visitor is handed to Apps Script. */
const PUBLIC_STATIC_FETCH_TIMEOUT_MS = 8000;

/**
 * THE <head> SCRIPT: the four query readers, the embed class, and the early
 * fetch. Plain ES5, no template-literal hazards (no backslashes except the
 * doubled ones below).
 */
function publicStaticParamsScript(dataUrl) {
  const spans = JSON.stringify(PUBLIC_CALENDAR_SPANS);
  return `<script>
  var PUBLIC_SPANS = ${spans};
  var PUBLIC_QUERY_MAX = ${PUBLIC_CALENDAR_SEARCH_MAX_CHARS};
  var PUBLIC_FIT_MIN = ${PUBLIC_CALENDAR_FIT_MIN_PX};
  var PUBLIC_FIT_MAX = ${PUBLIC_CALENDAR_FIT_MAX_PX};
  function publicStaticParams() {
    var sp = null;
    try { sp = new URLSearchParams(window.location.search); } catch (err) { sp = null; }
    function get(name) { var v = sp ? sp.get(name) : null; return v === null ? '' : String(v); }
    var out = { embed: false, location: '', span: '', query: '', fit: 0 };
    if (!sp) return out;
    if (sp.has('embed')) {
      var e = get('embed').trim().toLowerCase();
      out.embed = e !== 'no' && e !== 'false' && e !== '0';
    }
    out.location = (get('building') || get('location') || get('loc')).trim();
    var asked = (get('span') || get('range')).trim().toLowerCase();
    if (Object.prototype.hasOwnProperty.call(PUBLIC_SPANS, asked)) out.span = PUBLIC_SPANS[asked];
    out.query = get('q').replace(/\\s+/g, ' ').trim().slice(0, PUBLIC_QUERY_MAX).trim();
    if (sp.has('fit')) {
      var f = get('fit').trim().toLowerCase().replace(/px$/, '');
      var n = /^[0-9]{1,5}$/.test(f) ? Number(f) : 0;
      if (n >= PUBLIC_FIT_MIN && n <= PUBLIC_FIT_MAX) out.fit = n;
    }
    return out;
  }
  try {
    if (publicStaticParams().embed) document.documentElement.className += ' is-embed';
  } catch (err) { /* the page is drawn unframed */ }
  window.__scheduleFetch = null;
  try {
    if (window.fetch) {
      window.__scheduleFetch = window.fetch(${JSON.stringify(String(dataUrl))}, { credentials: 'omit' })
        .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
      window.__scheduleFetch.catch(function () { /* the loader decides what a failure means */ });
    }
  } catch (err) { window.__scheduleFetch = null; }
</script>`;
}

/**
 * THE STATIC PAGE'S STARTING STATE, in the place the Apps Script form writes
 * `var DATA = JSON.parse(...)`. DATA is null until the fetch lands and LOADING
 * says so, which is what draw() checks first.
 */
function publicStaticBootVars(cfg) {
  const conf = JSON.stringify(JSON.stringify({
    dataUrl: String(cfg.dataUrl || ''),
    execUrl: String(cfg.execUrl || ''),
    staleMs: PUBLIC_STATIC_STALE_AFTER_MS,
    timeoutMs: PUBLIC_STATIC_FETCH_TIMEOUT_MS
  })).replace(/</g, '\\u003c');
  const shared = JSON.stringify(JSON.stringify({
    message: PUBLIC_CALENDAR_EMBED_MESSAGE,
    clearUrl: PUBLIC_CALENDAR_SEARCH_HOME_URL
  })).replace(/</g, '\\u003c');
  return `var STATIC_MODE = true;
  var STATIC = JSON.parse(${conf});
  var PARAMS = publicStaticParams();
  var DATA = null;
  var LOADING = true;
  var SPAN = PARAMS.span;
  var EMBED = JSON.parse(${shared});
  EMBED.embed = PARAMS.embed;
  EMBED.location = '';
  EMBED.query = PARAMS.query;
  EMBED.fit = PARAMS.fit;`;
}

/** The Apps Script form's starting state — what the pages have always done. */
function publicInlineBootVars(dataJson, spanJson, embeddingJson) {
  return `var STATIC_MODE = false;
  var LOADING = false;
  var DATA = JSON.parse(${dataJson});
  var SPAN = ${spanJson};
  var EMBED = JSON.parse(${embeddingJson});`;
}

/**
 * THE LOADER: the first fetch, the fallback, the quiet re-read, and the pinned
 * building (which Apps Script resolves on the server against the buildings in
 * the snapshot, and a file can only resolve once the snapshot has arrived).
 * Emitted into the static page only.
 */
function publicStaticLoaderScript() {
  return `
  function staticUsable(j) {
    if (!j || j.ok === false || !j.builtAt) return false;
    if (!(j.sessions || j.programs)) return false;
    return (Date.now() - Number(j.builtAt)) < STATIC.staleMs;
  }

  function staticFetch(cacheMode, done) {
    var finished = false;
    var ctl = window.AbortController ? new window.AbortController() : null;
    var timer = window.setTimeout(function () {
      if (ctl) ctl.abort();
      finish(new Error('timeout'));
    }, STATIC.timeoutMs);
    function finish(err, json) {
      if (finished) return;
      finished = true;
      window.clearTimeout(timer);
      done(err, json);
    }
    if (!window.fetch) { finish(new Error('no fetch')); return; }
    var init = { cache: cacheMode, credentials: 'omit' };
    if (ctl) init.signal = ctl.signal;
    window.fetch(STATIC.dataUrl, init)
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (j) { finish(null, j); }, function (e) { finish(e || new Error('fetch')); });
  }

  /** The same page, from Apps Script, carrying the query string it was asked with. */
  function fallbackToExec() {
    if (!STATIC.execUrl) return false;
    var search = String(window.location.search || '').replace(/^[?]/, '');
    var url = STATIC.execUrl;
    if (search) url += (url.indexOf('?') === -1 ? '?' : '&') + search;
    try { window.location.replace(url); return true; } catch (err) { return false; }
  }

  function drawLoading() {
    var list = document.getElementById('list');
    list.textContent = '';
    list.appendChild(el('div', 'empty full', 'Loading programs\\u2026'));
    postHeight();
  }

  function applyPinned() {
    var wanted = String(PARAMS.location || '').trim().toLowerCase();
    var known = (DATA && DATA.locations) || [];
    EMBED.location = '';
    for (var i = 0; wanted && i < known.length && !EMBED.location; i++) {
      if (String(known[i]).trim().toLowerCase() === wanted) EMBED.location = known[i];
    }
    if (EMBED.location) view.location = EMBED.location;
  }

  function loadStatic(onReady) {
    var settled = false;
    var timer = null;
    function settle(err, json) {
      if (settled) return;
      settled = true;
      if (timer) window.clearTimeout(timer);
      if (err || !staticUsable(json)) {
        if (fallbackToExec()) return;
        DATA = { ok: false };
      } else {
        DATA = json;
      }
      LOADING = false;
      onReady();
    }
    timer = window.setTimeout(function () { settle(new Error('timeout')); }, STATIC.timeoutMs);
    var early = window.__scheduleFetch;
    if (early) early.then(function (j) { settle(null, j); }, function (e) { settle(e || new Error('fetch')); });
    else staticFetch('default', settle);
  }

  /**
   * THE QUIET RE-READ. 'no-cache' revalidates with the CDN (a 304 when nothing
   * moved), so the first paint may come from a copy up to an hour old and
   * this is what brings it current. Nothing on screen changes unless builtAt did.
   */
  function refreshStatic(force, apply) {
    var button = document.getElementById('refresh');
    if (force) button.textContent = 'Refreshing\\u2026';
    staticFetch('no-cache', function (err, res) {
      button.textContent = 'Refresh';
      if (err || !staticUsable(res)) return;
      if (DATA && DATA.builtAt && res.builtAt === DATA.builtAt) return;
      DATA = res;
      applyPinned();
      redrawKeepingPlace(function () { apply(res); });
    });
  }`;
}

/**
 * The finished document: the page fragment (which starts with its own <style>
 * blocks) wrapped in the skeleton Apps Script would otherwise supply.
 */
function publicStaticDocument(title, fragment, dataUrl) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${String(title).replace(/&/g, '&amp;').replace(/</g, '&lt;')}</title>
${publicStaticParamsScript(dataUrl)}
</head>
<body>${fragment}</body>
</html>
`;
}

/**
 * THE REGULAR-PROGRAMS PAGE'S OWN EMBED ADDRESS AND SNIPPET — the calendar's,
 * with this page's mode on it and its own frame id, so a website that embeds
 * both grows two frames rather than one.
 */
function publicRegularEmbedUrl(options) {
  const opts = options || {};
  // GitHub Pages once it is live (99zu), else Apps Script — see 86's twin.
  const pages = publicPagesEmbedUrl_('regular', opts);
  if (pages) return pages;
  return checkInPageUrl({
    mode: 'regular',
    params: { embed: '1', building: opts.location || '' }
  });
}

function publicRegularEmbedSnippet(options) {
  const url = publicRegularEmbedUrl(options);
  return publicEmbedSnippetFor_(url, {
    id: 'regular-programs',
    title: 'Weekly programs',
    mode: 'regular',
    origin: publicPagesOriginForUrl_(url)
  });
}
