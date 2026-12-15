// ============================================================================
// 17a. THE PUBLIC CALENDAR'S PAGE  (one tile per program, and one tap to a form)
// ============================================================================
//
// One served page, no navigations, no spinners on the path a person actually
// takes. What is in 86_public_program_calendar.gs is the read and the rules
// about what a stranger may see; what is here is the promise the page makes
// about how it feels:
//
//   1. IT SAYS WHOSE CALENDAR THIS IS BEFORE IT SAYS WHAT IS ON. Every other
//      page here opens straight onto a list, because everybody holding one
//      already knows. This link is printed on a flyer and forwarded by a
//      neighbour, so it opens with the centre's name, a sentence, the phone
//      number and the two buildings with their addresses — all of it out of
//      the snapshot (PUBLIC_CALENDAR_INTRO and the CENTER_* constants in
//      `04`), never typed into this markup, so a changed phone number cannot
//      be right on a form and wrong here.
//   2. IT OPENS BY DAY, AND READS BY PROGRAM ON ONE TAP (Dec 2026). The
//      default is the DAY LIST — a heading per date and one plain row per
//      session in time order, each row carrying that date's own Sign up —
//      because "what is on Thursday?" is the question most visitors bring.
//      Rows are rows, not cards, so a weekly class repeated across a week
//      costs a line a day rather than a screen. "By program" (the grid
//      described next) is the other button, and a browser remembers which.
//      The program grid: this page was a diary:
//      one card per SESSION under a heading per day, which for a weekly class
//      was the same four words repeated eight times down a phone screen and
//      for lunch was a card a day for two months. A program is now ONE TILE
//      carrying its dates, two tiles to a row on anything wider than a phone,
//      so what is on fits on a screen instead of a scroll. `programKey` on
//      each session is what the grouping is done on; the server decides it
//      (title + building), so a `[Shared]` program running in two buildings
//      stays two tiles.
//   3. LUNCH IS PINNED, AND FULL WIDTH. It runs nearly every weekday at both
//      buildings, it is what the largest number of people are looking for,
//      and in date order it would sit wherever tomorrow happens to fall.
//   4. THE WHOLE TILE IS THE BUTTON. Not a link tucked in a corner: the
//      rectangle opens the program's DETAILS PANEL in place (Nov 2026) —
//      what it is, the room, who leads it, every date, and Sign up for the
//      next date somebody can actually get into — and the date chips inside
//      it are still their own links for the months the program's form
//      changes over. That is why the tile is a role="button" div and not an
//      <a> — an anchor inside an anchor is not a thing a browser will honour.
//   5. "WAITING LIST" IS SAID ABOUT A PROGRAM ONLY WHEN EVERY DATE IN VIEW IS
//      FULL. A class with four open weeks and one full one is a class you can
//      come to; labelling the whole tile "waiting list" because its NEXT date
//      is full sends that person away from something they could have had. The
//      full dates are coloured instead, and the tile says which colour means
//      what when it is carrying both.
//   6. THE FIRST FRAME IS THE ANSWER. The whole window — today to the end of
//      next month — is inlined into the page, so the calendar is drawn before
//      the browser has made a single request of its own.
//   7. EVERY FILTER IS ARITHMETIC, NEVER A ROUND TRIP. Week, month, building,
//      search: each one re-runs against the array already in memory and
//      redraws in the same frame as the tap. This is the whole reason the
//      window travels at once (see the banner in 86). `?span=week` and
//      `?span=month` only decide which of those filters is already pressed
//      when the page opens — which is what makes a weekly link and a monthly
//      link two printable addresses rather than two pages to maintain.
//   8. THE REFRESH IS QUIET AND IT IS BEHIND THEM. A background read runs
//      once after the first paint and replaces the inlined snapshot if it has
//      moved — but never while a filter is being tapped, and never as a
//      flash of empty. A page that redraws under a thumb is how somebody taps
//      the wrong Thursday.
//
// EVERYTHING FROM THE WORKBOOK IS WRITTEN WITH textContent. Program titles are
// typed by staff into a calendar and they contain apostrophes, ampersands and
// — this has happened — angle brackets. This page uses no innerHTML with data
// in it at all: tiles are built out of createElement, and the one place data
// crosses into script is the double-JSON.stringify below. See
// tests/public_calendar.test.js, which is what holds that line.
// ============================================================================

/**
 * The public calendar, as one string.
 *
 * `snapshot` is what publicProgramCalendar() returned — inlined so the first
 * frame is complete. A FAILED read is inlined just as faithfully: the page
 * says it could not look, which is a different sentence from "nothing is on"
 * and the only one of the two that should send somebody to the phone.
 *
 * `options` is what publicCalendarViewOptions() read off the query string, and
 * it changes how this page is DRAWN and nothing about what it contains:
 *
 *   span      the range the page opens on — 'week', 'month', 'all' or '' for
 *             whatever this browser last chose. Resolved from the URL by
 *             publicCalendarSpanRequested_() in 91, so the two printed links,
 *             the embed and the page cannot disagree about what "weekly" means
 *   embed     this page is inside somebody else's website — see the banner in
 *             17b, and publicEmbedSkinStyles() in 91
 *   location  one building, pinned by the embed's author
 *   static    { dataUrl, execUrl } — draw the STATIC form (see 91's banner 18c,
 *             published by 99zu): no data inlined, the snapshot fetched at
 *             boot, the query string read in the browser, the Apps Script
 *             address as the fallback. `snapshot` is ignored in that form.
 *
 * THE PINNED BUILDING IS RESOLVED HERE, against the buildings the snapshot
 * actually has, and case-insensitively: an embed is typed by hand into a
 * website's HTML months before anybody notices it says "narberth". A pin that
 * matches nothing is DROPPED rather than applied — a website showing an empty
 * calendar because a building was renamed is worse than one showing every
 * building, and it is the failure nobody reports because it looks deliberate.
 */
function buildPublicCalendarHtml(snapshot, options) {
  const snap = snapshot || { ok: false, sessions: [] };
  const opts = options || {};
  const staticCfg = opts.static || null;
  // A static page cannot know it is framed until the browser tells it, so it
  // always carries the header and scopes the embed skin under html.is-embed.
  const embed = !staticCfg && !!opts.embed;
  const data = JSON.stringify(JSON.stringify(snap)).replace(/<\//g, '<\\/');
  const span = JSON.stringify(String(opts.span || ''));

  const wanted = String(opts.location || '').trim().toLowerCase();
  const known = (snap && snap.locations) || [];
  let pinnedLocation = '';
  for (let i = 0; i < known.length && !pinnedLocation; i++) {
    if (String(known[i]).trim().toLowerCase() === wanted) pinnedLocation = known[i];
  }
  // THE SAME DOUBLE ESCAPE THE SNAPSHOT GETS, and for a sharper reason: this
  // one came off the URL. ?building=</script> is a page ended mid-sentence by
  // anybody who can type an address, so nothing here is ever interpolated raw.
  // ?q= is escaped harder still: every `<` becomes <, so no search term can
  // open a comment or close the script block.
  const embedding = JSON.stringify(JSON.stringify({
    embed,
    location: pinnedLocation,
    message: PUBLIC_CALENDAR_EMBED_MESSAGE,
    query: String(opts.query || ''),
    fit: publicCalendarFitRequested_({ fit: opts.fit }),
    clearUrl: PUBLIC_CALENDAR_SEARCH_HOME_URL
  })).replace(/</g, '\\u003c');

  return `
${publicEmbedStyles()}${staticCfg ? publicEmbedSkinStyles(true, true) : publicEmbedSkinStyles(embed)}
${publicDetailPanelStyles()}

<div class="wrap">
${embed ? '' : `  <header>
    <p class="eyebrow">Programs &amp; sign-ups</p>
    <h1 id="orgName">Programs &amp; Sign-Ups</h1>
    <p class="blurb" id="blurb">Everything coming up. Tap a program to see what it is, when it meets and how to sign up.</p>
    <p class="lines" id="contact"></p>
    <p class="places" id="places"></p>
  </header>
`}
  <div class="controls" id="controls">
    <div class="seg opt" role="group" aria-label="How to list them">
      <button type="button" id="lday" onclick="setLayout('day')">By day</button>
      <button type="button" id="lprogram" onclick="setLayout('program')">By program</button>
    </div>
    <div class="seg" role="group" aria-label="How far ahead">
      <button type="button" id="r7" onclick="setRange(7)">This week</button>
      <button type="button" id="r31" onclick="setRange(31)">This month</button>
      <button type="button" id="r0" onclick="setRange(0)">Everything</button>
    </div>
    <div class="locbar" id="locbar" role="group" aria-label="Location"></div>
    <div class="row2 opt">
      <input type="search" id="q" placeholder="Search programs" autocomplete="off"
             maxlength="100" oninput="onSearch()" aria-label="Search programs">
    </div>
    <div class="count">
      <span id="count"></span>
      <span class="cbtns">
        <button type="button" id="more" class="morebtn" onclick="toggleMore()" aria-expanded="false"
                aria-controls="controls">More choices</button>
        <button type="button" id="bigtext" onclick="toggleBigText()" aria-pressed="false">A+ Larger text</button>
        <button type="button" onclick="refresh(true)" id="refresh">Refresh</button>
      </span>
    </div>
  </div>

  <p class="callline" id="callline"></p>

  <div class="qbar" id="qbar" role="status"></div>

  <div id="list"></div>

  <footer id="foot"></footer>
</div>

<script>
  ${staticCfg ? publicStaticBootVars(staticCfg) : publicInlineBootVars(data, span, embedding)}
  /**
   * TIMES IN WORDS. The server writes "10:30 AM \u2013 11:30 AM"; a dash read
   * aloud by a screen reader, or by somebody squinting, is "10:30 AM minus".
   * "to" is what a person would say, so every session coming in is rewritten
   * once here and the rest of the page never sees a dash.
   */
  function readable(list) {
    (list || []).forEach(function (s) {
      if (s && typeof s.time === 'string') s.time = s.time.replace(/\\s*[\\u2013\\u2014-]\\s*/, ' to ');
    });
    return list || [];
  }
  var SESSIONS = readable((DATA && DATA.sessions) || []);
  var STORE_KEY = 'publicCalendarPrefs.v1';
  // How many dates a tile shows before it offers the rest. Six is two rows in
  // a half-width tile: enough to see the rhythm of a weekly class, short of
  // the wall of chips a daily one would otherwise be.
  var CHIP_LIMIT = 6;
  ${publicLocationColorScript()}

  /** The class carrying this building's colour, or the neutral outline. */
  function locClass(name) {
    return LOC_COLORS[String(name || '').trim().toLowerCase()] || '';
  }

  // The filter, and the whole of the page's state. Restored from this
  // browser's own storage so somebody who only ever wants Narberth is not
  // asked which building every single time they open the link.
  // The layout is 'day' (the default since Dec 2026 — dates as headings, every
  // session under the day it falls on) or 'program' (one tile per program).
  var view = { days: 7, location: '', q: '', layout: 'day' };
  try {
    var saved = JSON.parse(window.localStorage.getItem(STORE_KEY) || '{}');
    if (saved && typeof saved === 'object') {
      if (saved.days === 0 || saved.days === 7 || saved.days === 31) view.days = saved.days;
      if (typeof saved.location === 'string') view.location = saved.location;
      if (saved.layout === 'day' || saved.layout === 'program') view.layout = saved.layout;
    }
  } catch (err) { /* private browsing, or nothing stored yet */ }

  // THE LINK WINS OVER THE MEMORY, and only over the range. Somebody who
  // opened the weekly link asked for this week just now; what they chose on
  // some previous visit is the older answer of the two. Their BUILDING is
  // left alone — no printed link claims to know which one they want.
  if (SPAN === 'week') view.days = 7;
  else if (SPAN === 'month') view.days = 31;
  else if (SPAN === 'all') view.days = 0;

  // A SEARCH FROM THE HOST SITE (?q=) looks at everything, not just this week:
  // a visitor searching "tai chi" must not be told nothing matches because
  // the class starts next Monday. An explicit ?span= still wins, and nothing
  // is saved, so the next plain visit opens as it always did.
  if (EMBED.query) {
    view.q = EMBED.query;
    document.getElementById('q').value = EMBED.query;
    if (!SPAN) view.days = 0;
  }

  // AN EMBED'S BUILDING IS THE EXCEPTION, and it is a different kind of claim:
  // a printed link is handed to a person, but a pinned embed IS a page on the
  // website — the Narberth page shows Narberth to a visitor whose last visit
  // was to the flyer link and left Ashbridge in this browser's storage.
  if (EMBED.location) view.location = EMBED.location;

  function save() {
    // A PINNED PAGE REMEMBERS NOTHING. The embed and the printed link are the
    // same origin and share this key, so an embed that stored its own pin
    // would quietly re-open the flyer link on one building — a setting the
    // person who typed the URL made, applied to somebody who never saw it.
    if (EMBED.location) return;
    try {
      window.localStorage.setItem(STORE_KEY,
        JSON.stringify({ days: view.days, location: view.location, layout: view.layout }));
    } catch (err) { /* private browsing */ }
  }

  // --------------------------------------------------------------------
  // Dates. All comparison is on the 'yyyy-MM-dd' keys the server built, so
  // nothing here has to parse a date or know a timezone — a browser in
  // another one still agrees with the workbook about which day is Thursday.
  // --------------------------------------------------------------------
  function todayKey() { return (DATA && DATA.todayKey) || ''; }

  function keyPlusDays(key, days) {
    var p = String(key).split('-');
    var d = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
    d.setDate(d.getDate() + days);
    var m = String(d.getMonth() + 1), day = String(d.getDate());
    return d.getFullYear() + '-' + (m.length < 2 ? '0' + m : m) + '-' + (day.length < 2 ? '0' + day : day);
  }

  /** "Today" / "Tomorrow" for the two dates that earn a word instead of a date. */
  function relativeDay(key) {
    var t = todayKey();
    if (!t) return '';
    if (key === t) return 'Today';
    if (key === keyPlusDays(t, 1)) return 'Tomorrow';
    return '';
  }

  var PLURAL_DAYS = { Sun: 'Sundays', Mon: 'Mondays', Tue: 'Tuesdays', Wed: 'Wednesdays',
                      Thu: 'Thursdays', Fri: 'Fridays', Sat: 'Saturdays' };

  // --------------------------------------------------------------------
  // The filter — one pass, no allocation per keystroke beyond the result.
  // --------------------------------------------------------------------
  function visible() {
    // A SEARCH LOOKS AT EVERY DATE, whatever range is pressed (Dec 2026). The
    // page opens on this week, and a visitor typing "tai chi" in December was
    // told nothing matched January's classes because they were not this week.
    // The range buttons still decide what the page shows without a search.
    var last = view.days && !searchWords().length ? keyPlusDays(todayKey(), view.days - 1) : '';
    var out = [];
    for (var i = 0; i < SESSIONS.length; i++) {
      var s = SESSIONS[i];
      if (last && s.dateKey > last) break; // sorted by date: nothing after this matches either
      if (view.location && s.location !== view.location) continue;
      out.push(s);
    }
    return out;
  }

  /**
   * THE SEARCH, decided per PROGRAM rather than per date: every word of the
   * query must appear somewhere in the title, building, a weekday it meets on
   * (short, full and plural — "tue", "tuesday", "tuesdays") or its tags. A
   * matching program keeps all its dates. Only fields the public snapshot
   * already carries are searched; leaders and descriptions are not in it.
   */
  function groupHaystack(group) {
    var parts = [group.title, group.location];
    group.sessions.forEach(function (s) {
      parts.push(s.weekday, PLURAL_DAYS[s.weekday]);
    });
    if (group.club) parts.push('club');
    if (group.appointment) parts.push('by appointment appointment');
    if (group.lunch) parts.push('lunch');
    return parts.join(' ').toLowerCase();
  }

  function searchGroups(groups) {
    var words = searchWords();
    if (!words.length) return groups;
    return groups.filter(function (g) { return matchesSearch(groupHaystack(g), words); });
  }

  /**
   * THE GROUPING — sessions in date order, folded into programs in the order
   * their NEXT session falls, with LUNCH PINNED AHEAD OF ALL OF IT.
   *
   * The date ordering is free: the array is already sorted by date, so the
   * first time a program is seen is its next date. The pin is not about
   * dates at all — lunch runs nearly every weekday at both buildings and is
   * what the largest number of people come to this page for, and in date
   * order it lands wherever tomorrow happens to fall.
   */
  function programsFrom(rows) {
    var order = [], byKey = {};
    for (var i = 0; i < rows.length; i++) {
      var s = rows[i];
      var key = s.programKey || (s.title + '|' + s.location);
      var group = byKey[key];
      if (!group) {
        group = byKey[key] = {
          key: key, title: s.title, location: s.location,
          lunch: false, club: false, appointment: false, sessions: []
        };
        order.push(group);
      }
      group.sessions.push(s);
      group.lunch = group.lunch || !!s.lunch;
      group.club = group.club || !!s.club;
      group.appointment = group.appointment || !!s.appointment;
    }
    var lunch = [], rest = [];
    order.forEach(function (g) { (g.lunch ? lunch : rest).push(g); });
    return lunch.concat(rest);
  }

  // --------------------------------------------------------------------
  // Drawing. createElement and textContent throughout — see the banner.
  // --------------------------------------------------------------------
  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null && text !== '') node.textContent = text;
    return node;
  }

  function tag(text, kind) {
    return el('span', 'tag' + (kind ? ' ' + kind : ''), text);
  }

  /** The distinct values of one field, in the order they first appear. */
  function distinct(list, field) {
    var seen = {}, out = [];
    list.forEach(function (s) {
      var value = s[field] || '';
      if (!value || seen[value]) return;
      seen[value] = true;
      out.push(value);
    });
    return out;
  }

  /**
   * WHEN A PROGRAM RUNS, in one line — the sentence a tile is worth reading
   * for. A single date says the date; a rhythm says the rhythm ("Tuesdays &
   * Thursdays"); anything less regular than that says how many dates there
   * are, because naming five weekdays is not a rhythm, it is a list.
   */
  function scheduleLine(group) {
    var sessions = group.sessions;
    var times = distinct(sessions, 'time');
    var when = times.length === 1 ? times[0] : (times.length ? 'times vary' : '');
    var head;
    if (sessions.length === 1) {
      head = relativeDay(sessions[0].dateKey) || sessions[0].shortLabel || sessions[0].dayLabel;
    } else {
      var days = distinct(sessions, 'weekday').map(function (d) { return PLURAL_DAYS[d] || d; });
      head = (days.length && days.length <= 2)
        ? days.join(' & ')
        : sessions.length + ' dates';
    }
    return when ? head + ' · ' + when : head;
  }

  /** A date somebody can still take a place on, as opposed to join a queue for. */
  function isOpenSession(s) { return !!s.url && s.state !== 'waitlist'; }

  /**
   * WHAT THE TILE SAYS ABOUT SIGNING UP — decided across every date in view,
   * not off the next one.
   *
   * "Waiting list" is the label that costs somebody an afternoon when it is
   * wrong: a class with four open weeks and one full one is a class they can
   * come to, and a tile that says otherwise because its NEXT date is full
   * sends them away from something that was theirs. So the words follow the
   * FIRST DATE THEY CAN ACTUALLY HAVE, and only a program with no such date
   * left in view is called a waiting list.
   */
  function leadOf(group) {
    var sessions = group.sessions;
    for (var i = 0; i < sessions.length; i++) {
      if (isOpenSession(sessions[i])) return sessions[i];
    }
    for (var j = 0; j < sessions.length; j++) {
      if (sessions[j].url) return sessions[j];
    }
    return sessions[0];
  }

  /**
   * WHAT THE TILE SAYS IN PLACE OF A BUTTON — and for an ordinary open
   * program that is NOTHING. The whole tile is the button already, so a "Sign
   * up" pill inside it was a second target doing the same job. What is left
   * here is only the states a tap cannot answer: no sign-up taken, no form
   * yet, or a waiting list.
   */
  function ctaWords(lead, everyDateFull) {
    if (everyDateFull) return 'Join the waiting list';
    if (!lead) return '';
    if (lead.state === 'none') return 'No sign-up needed';
    if (lead.state === 'soon') return 'Sign-up opens soon';
    if (lead.state === 'waitlist') return 'Join the waiting list';
    return '';
  }

  /**
   * ONE DATE. A link when that session has a form behind it, and a plain chip
   * when it does not — so a date nothing can happen on never invites a tap.
   * A chip's click never reaches the tile underneath it: the tile opens the
   * next date somebody can have, and this one is a different answer.
   */
  function chipFor(s) {
    var label = relativeDay(s.dateKey) || s.shortLabel || s.dayLabel;
    var kind = s.state === 'waitlist' ? ' full'
      : (s.dateKey === todayKey() ? ' today' : (s.url ? '' : ' quiet'));
    if (!s.url) return el('span', 'chip' + kind, label);
    var node = el('a', 'chip' + kind, label);
    node.href = s.url;
    node.target = '_blank';
    node.rel = 'noopener';
    node.title = s.dayLabel + (s.time ? ', ' + s.time : '')
      + (s.state === 'waitlist' ? ' — full, the form joins the waiting list' : '');
    // OPTIMISTIC, AND HONEST ABOUT IT. The form is somebody else's page on
    // somebody else's network; what this page can answer for is that the tap
    // registered, so it says so in the same frame and lets the new tab take
    // as long as it takes.
    node.addEventListener('click', function (event) {
      event.stopPropagation();
      node.classList.add('opening');
      window.setTimeout(function () { node.classList.remove('opening'); }, 2500);
    });
    return node;
  }

  function cardFor(group) {
    var sessions = group.sessions;
    var lead = leadOf(group);
    var withForm = sessions.filter(function (s) { return !!s.url; });
    var fullDates = sessions.filter(function (s) { return s.state === 'waitlist'; });
    // Only a program every one of whose dates is spoken for is a waiting
    // list. A tile with nothing bookable on it at all (no forms yet, or no
    // registration taken) is neither — it is answered by the state words.
    var everyDateFull = withForm.length > 0 && fullDates.length === withForm.length;

    var colour = locClass(group.location);
    var card = el('div', 'prog' + (group.lunch ? ' full' : '') + (colour ? ' ' + colour : ''));
    // THE WHOLE RECTANGLE IS THE BUTTON — a div rather than an <a> because
    // the date chips inside it are links of their own, and a browser will
    // not honour an anchor nested in an anchor. Keyboard and screen readers
    // are given the same thing the mouse gets, by hand.
    //
    // IT OPENS THE DETAILS PANEL, NOT THE FORM (Nov 2026). A tap used to go
    // straight to the next date's form, which told a newcomer nothing about
    // what they were signing up for. Now it opens the program's panel in
    // place — what it is, where, who leads it, every date — with Sign up as
    // the panel's first button. The date chips still go straight to their
    // own forms, for the person who already knows. Every tile is a button
    // now, including one with no form behind it: its panel is the answer.
    card.setAttribute('role', 'button');
    card.tabIndex = 0;
    card.setAttribute('aria-expanded', openKey === panelKeyOf(group) ? 'true' : 'false');
    card.setAttribute('aria-controls', detailId(panelKeyOf(group)));
    if (openKey === panelKeyOf(group)) card.className += ' is-open';
    card.addEventListener('click', function () { toggleDetails(group, card); });
    card.addEventListener('keydown', function (event) {
      if (event.key === 'Enter' || event.key === ' ' || event.key === 'Spacebar') {
        event.preventDefault();
        toggleDetails(group, card);
      }
    });

    var head = el('div', 'head');
    head.appendChild(el('div', 'name', group.title));
    var words = ctaWords(lead, everyDateFull);
    if (words) {
      var kind = everyDateFull || (lead && lead.state === 'waitlist') ? 'warn' : '';
      head.appendChild(el('span', 'cta' + (kind ? ' ' + kind : ''), words));
    }
    card.appendChild(head);
    card.setAttribute('aria-label', group.title + (words ? ' — ' + words : '') + ' — show details');

    card.appendChild(el('div', 'when', scheduleLine(group)));

    var meta = el('div', 'meta');
    if (group.location) {
      meta.appendChild(tag(group.location, 'where' + (colour ? ' ' + colour : '')));
    }
    if (group.club) meta.appendChild(tag('Club'));
    if (group.appointment) meta.appendChild(tag('By appointment'));
    if (group.lunch) meta.appendChild(tag('Lunch'));
    // The seat sentence belongs to the date the tile would open, not to the
    // program — "3 seats left" about a date three weeks after the one being
    // offered is a number about the wrong afternoon.
    if (everyDateFull) meta.appendChild(tag('Every date full', 'warn'));
    else if (lead && lead.seats) {
      meta.appendChild(tag(lead.seats, lead.state === 'open' ? 'open' : 'warn'));
    }
    if (meta.childNodes.length) card.appendChild(meta);

    // A single date is already the whole of the line above, so a chip
    // repeating it would be the same fact twice — the tile itself is the tap
    // target there. Everything else gets its dates.
    if (sessions.length > 1) {
      var dates = el('div', 'dates');
      var shown = sessions.slice(0, CHIP_LIMIT);
      shown.forEach(function (s) { dates.appendChild(chipFor(s)); });
      var rest = sessions.length - shown.length;
      if (rest > 0) {
        var more = el('button', 'chip more', '+' + rest + ' more');
        more.type = 'button';
        more.addEventListener('click', function (event) {
          event.stopPropagation();
          dates.removeChild(more);
          sessions.slice(CHIP_LIMIT).forEach(function (s) { dates.appendChild(chipFor(s)); });
        });
        dates.appendChild(more);
      }
      card.appendChild(dates);
      // Said only where it is needed: a tile carrying both kinds of date is
      // the only place the colour has a question to answer.
      if (fullDates.length && !everyDateFull) {
        var legend = el('div', 'legend');
        legend.appendChild(el('b', '', 'Amber'));
        legend.appendChild(document.createTextNode(
          ' dates are full — that form joins the waiting list.'));
        card.appendChild(legend);
      }
    }
    return card;
  }

  // --------------------------------------------------------------------
  // THE DETAILS PANEL — one program, opened in place under its tile.
  //
  // One open at a time, remembered by program key so a filter tap or the
  // quiet background refresh redraws it still open. It is a sibling of the
  // tile in the grid, spanning the full width, rather than something inside
  // the tile: the tile is a button, and a panel full of links inside a
  // button is a panel nobody can tab through. Text is large, the buttons are
  // pills a thumb can hit, and Close, Escape or a second tap on the tile all
  // put it away and hand focus back to the tile.
  // --------------------------------------------------------------------
  var openKey = '';

  /**
   * WHICH PANEL A TILE OR ROW OWNS. A program tile owns its program's panel;
   * a row in the day list owns a panel of its own, because the same weekly
   * class is a row under every day it meets and only the row tapped opens.
   */
  function panelKeyOf(group) { return group.panelKey || group.key; }

  function detailId(key) {
    var h = 0;
    for (var i = 0; i < key.length; i++) h = ((h << 5) - h + key.charCodeAt(i)) | 0;
    return 'detail-' + (h >>> 0).toString(36);
  }

  function detailsFor(key) {
    return (DATA && DATA.details && DATA.details[key]) || {};
  }

  /** Every date this program has in the whole window, not just the filter. */
  function allSessionsOf(group) {
    var all = SESSIONS.filter(function (s) {
      return (s.programKey || (s.title + '|' + s.location)) === group.key;
    });
    return all.length ? all : group.sessions;
  }

  // --------------------------------------------------------------------
  // A FRAME THE WEBSITE CUTS OFF (?fit=750 — the home page). There the
  // frame is as tall as the page but the website shows only its top 750px,
  // with a fade over the last 80, so a panel opened below a tile was drawn
  // where nobody could see it. In that one case the panel FLOATS: over the
  // tiles, beside the one tapped, kept inside the visible part, and
  // scrolling inside itself when it is longer than that. A shade behind it
  // closes it on a tap. Every other embed opens it in place, as before.
  // --------------------------------------------------------------------
  var FIT = EMBED.embed && EMBED.fit > 0 ? EMBED.fit : 0;
  var FIT_FADE_PX = 80;

  function removeFloating() {
    ['.detail.is-floating', '.detail-shade'].forEach(function (sel) {
      var node = document.querySelector(sel);
      if (node) node.parentNode.removeChild(node);
    });
    var wrap = document.querySelector('.wrap');
    if (wrap) wrap.style.minHeight = '';
  }

  function placeDetail(group, card) {
    var panel = detailPanel(group);
    if (!FIT) {
      card.parentNode.insertBefore(panel, card.nextSibling);
      return panel;
    }
    removeFloating();
    var wrap = document.querySelector('.wrap');
    // A short schedule still gets the whole visible box to float in.
    if (wrap) wrap.style.minHeight = FIT + 'px';
    var bottom = FIT - FIT_FADE_PX;
    panel.className += ' is-floating';
    panel.style.maxHeight = Math.max(200, bottom - 16) + 'px';
    var shade = el('div', 'detail-shade');
    shade.style.height = Math.max(FIT, document.documentElement.scrollHeight) + 'px';
    shade.addEventListener('click', function () { closeDetails(true); });
    document.body.appendChild(shade);
    document.body.appendChild(panel);
    var x = window.pageXOffset || 0, y = window.pageYOffset || 0;
    var area = document.getElementById('list').getBoundingClientRect();
    var tile = card.getBoundingClientRect();
    var top = Math.min(tile.top + y, bottom - panel.offsetHeight - 8);
    panel.style.top = Math.max(8, top) + 'px';
    panel.style.left = (area.left + x) + 'px';
    panel.style.width = area.width + 'px';
    return panel;
  }

  function closeDetails(returnFocus) {
    var panel = document.querySelector('.detail');
    var card = openKey ? document.querySelector('[aria-controls="' + detailId(openKey) + '"]') : null;
    if (panel) panel.parentNode.removeChild(panel);
    removeFloating();
    if (card) {
      card.setAttribute('aria-expanded', 'false');
      card.classList.remove('is-open');
      if (returnFocus) card.focus();
    }
    openKey = '';
  }

  function toggleDetails(group, card) {
    if (openKey === panelKeyOf(group)) { closeDetails(true); return; }
    closeDetails(false);
    openKey = panelKeyOf(group);
    card.setAttribute('aria-expanded', 'true');
    card.classList.add('is-open');
    var panel = placeDetail(group, card);
    // NOT IN A CUT-OFF FRAME. scrollIntoView scrolls every box around the
    // frame too, and the website's fixed-height box is overflow: hidden —
    // so it scrolled inside it, cutting off the row above and pulling the
    // fade up across the panel. The floating panel is already placed beside
    // the tile that was tapped, so there is nothing to scroll to.
    if (!FIT) {
      try { panel.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (err) { /* old browser */ }
    }
    panel.focus({ preventScroll: true });
  }

  function detailPanel(group) {
    var info = detailsFor(group.key);
    var sessions = allSessionsOf(group);
    var lead = leadOf({ sessions: sessions });
    var withForm = sessions.filter(function (s) { return !!s.url; });
    var fullDates = sessions.filter(function (s) { return s.state === 'waitlist'; });
    var everyDateFull = withForm.length > 0 && fullDates.length === withForm.length;
    var id = detailId(panelKeyOf(group));
    var colour = locClass(group.location);

    var panel = el('section', 'detail full' + (colour ? ' ' + colour : ''));
    panel.id = id;
    panel.tabIndex = -1;
    panel.setAttribute('aria-labelledby', id + '-h');

    var head = el('div', 'dhead');
    var h = el('h2', '', group.title);
    h.id = id + '-h';
    head.appendChild(h);
    var close = el('button', 'dclose', 'Close');
    close.type = 'button';
    close.setAttribute('aria-label', 'Close details for ' + group.title);
    close.addEventListener('click', function () { closeDetails(true); });
    head.appendChild(close);
    panel.appendChild(head);

    panel.appendChild(el('p', 'dwhen', scheduleLine({ sessions: sessions })));

    var facts = el('dl', 'dfacts');
    var fact = function (label, value) {
      if (!value) return;
      facts.appendChild(el('dt', '', label));
      facts.appendChild(el('dd', '', value));
    };
    fact('Where', [group.location, info.room].filter(Boolean).join(' · '));
    fact(info.leaders && info.leaders.length > 1 ? 'Led by' : 'Leader',
      info.leaders && info.leaders.length ? info.leaders.join(', ') : '');
    if (lead && lead.seats) fact('Next date', (lead.shortLabel || lead.dayLabel) + ' · ' + lead.seats);
    if (facts.childNodes.length) panel.appendChild(facts);

    if (info.description) panel.appendChild(el('p', 'ddesc', info.description));

    var acts = el('div', 'dacts');
    if (lead && lead.url) {
      var signup = el('a', 'dbtn primary', everyDateFull ? 'Join the waiting list' : 'Sign up');
      signup.href = lead.url;
      signup.target = '_blank';
      signup.rel = 'noopener';
      signup.setAttribute('aria-label', (everyDateFull ? 'Join the waiting list for ' : 'Sign up for ')
        + group.title + ', ' + (lead.dayLabel || lead.shortLabel));
      signup.addEventListener('click', function () {
        signup.classList.add('opening');
        window.setTimeout(function () { signup.classList.remove('opening'); }, 2500);
      });
      acts.appendChild(signup);
    }
    if (info.interestUrl) {
      var join = el('a', 'dbtn', 'Join the interest list');
      join.href = info.interestUrl;
      join.target = '_blank';
      join.rel = 'noopener';
      acts.appendChild(join);
    }
    if (acts.childNodes.length) panel.appendChild(acts);

    // One plain sentence under the buttons, saying what Sign up will do —
    // or, with no form behind the program, why there is no button at all.
    var note = '';
    if (!lead || !lead.url) {
      note = lead && lead.state === 'none' ? 'No sign-up needed. Just come along.'
        : 'Sign-up for these dates opens soon.';
    } else if (everyDateFull) {
      note = 'Every date is full right now. The form puts you on the waiting list.';
    } else {
      note = 'Sign up opens the form for ' + (lead.dayLabel || lead.shortLabel)
        + (sessions.length > 1 ? '. Tap a date below to pick a different one.' : '.');
    }
    if (note) panel.appendChild(el('p', 'dnote', note));

    if (sessions.length > 1) {
      panel.appendChild(el('h3', 'dsub', 'All dates (' + sessions.length + ')'));
      var dates = el('div', 'dates');
      sessions.forEach(function (s) { dates.appendChild(chipFor(s)); });
      panel.appendChild(dates);
      if (fullDates.length && !everyDateFull) {
        var legend = el('div', 'legend');
        legend.appendChild(el('b', '', 'Amber'));
        legend.appendChild(document.createTextNode(
          ' dates are full — that form joins the waiting list.'));
        panel.appendChild(legend);
      }
    }

    var intro = (DATA && DATA.intro) || {};
    if (intro.phone) {
      var call = el('p', 'dcall');
      call.appendChild(document.createTextNode('Questions about this program? Call '));
      var tel = el('a', '', intro.phone);
      tel.href = 'tel:' + String(intro.phone).replace(/[^0-9+]/g, '');
      call.appendChild(tel);
      call.appendChild(document.createTextNode('.'));
      panel.appendChild(call);
    }

    panel.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' || event.key === 'Esc') {
        event.preventDefault();
        closeDetails(true);
      }
    });
    return panel;
  }

  // --------------------------------------------------------------------
  // THE DAY LIST (Dec 2026) — the page's default way of reading.
  //
  // "What is on Thursday?" is the question most people bring, so each day is
  // a heading with its sessions under it in time order, one plain row each:
  // the time, the program, the building, and on the right the one thing to
  // press for THAT date. The row itself opens the same details panel a
  // program tile does, under the row. The sign-up link on a row is the very
  // url the tile's date chip carries — no new link, no new route.
  // --------------------------------------------------------------------

  /** A one-session group, so the tile's own helpers answer for a row. */
  function rowGroup(s) {
    var key = s.programKey || (s.title + '|' + s.location);
    return {
      key: key, panelKey: key + '@' + s.dateKey, title: s.title, location: s.location,
      lunch: !!s.lunch, club: !!s.club, appointment: !!s.appointment, sessions: [s]
    };
  }

  /** The sessions in view, each day's in time order, as [{ key, label, sessions }]. */
  function daysFrom(groups) {
    var wanted = {};
    groups.forEach(function (g) { g.sessions.forEach(function (s) { wanted[s.id || (s.dateKey + '|' + s.title + '|' + s.time)] = true; }); });
    var days = [], byKey = {};
    // SESSIONS is already in date-then-time order (comparePublicSessions_ in
    // 86), so walking it keeps both orders without a sort here.
    visible().forEach(function (s) {
      if (!wanted[s.id || (s.dateKey + '|' + s.title + '|' + s.time)]) return;
      var day = byKey[s.dateKey];
      if (!day) {
        day = byKey[s.dateKey] = { key: s.dateKey, label: s.dayLabel || s.shortLabel, sessions: [] };
        days.push(day);
      }
      day.sessions.push(s);
    });
    return days;
  }

  function dayRowFor(s) {
    var group = rowGroup(s);
    var colour = locClass(s.location);
    var row = el('div', 'drow' + (colour ? ' ' + colour : ''));
    row.setAttribute('role', 'button');
    row.tabIndex = 0;
    row.setAttribute('aria-expanded', openKey === group.panelKey ? 'true' : 'false');
    row.setAttribute('aria-controls', detailId(group.panelKey));
    if (openKey === group.panelKey) row.className += ' is-open';
    row.addEventListener('click', function () { toggleDetails(group, row); });
    row.addEventListener('keydown', function (event) {
      if (event.target !== row) return;
      if (event.key === 'Enter' || event.key === ' ' || event.key === 'Spacebar') {
        event.preventDefault();
        toggleDetails(group, row);
      }
    });

    row.appendChild(el('div', 'dtime', s.time || ''));

    var body = el('div', 'dbody');
    body.appendChild(el('div', 'name', s.title));
    var meta = el('div', 'meta');
    if (s.location) meta.appendChild(tag(s.location, 'where' + (colour ? ' ' + colour : '')));
    if (s.club) meta.appendChild(tag('Club'));
    if (s.appointment) meta.appendChild(tag('By appointment'));
    if (s.state === 'waitlist') meta.appendChild(tag('Full, waiting list only', 'warn'));
    else if (s.seats) meta.appendChild(tag(s.seats, s.state === 'open' ? 'open' : 'warn'));
    body.appendChild(meta);
    row.appendChild(body);

    var act = el('div', 'dact');
    var words = '';
    if (s.url) {
      var full = s.state === 'waitlist';
      var link = el('a', 'dgo' + (full ? ' warn' : ''), full ? 'Join waiting list' : 'Sign up');
      link.href = s.url;
      link.target = '_blank';
      link.rel = 'noopener';
      link.setAttribute('aria-label', (full ? 'Join the waiting list for ' : 'Sign up for ')
        + s.title + ', ' + (s.dayLabel || s.shortLabel) + (s.time ? ', ' + s.time : ''));
      link.addEventListener('click', function (event) {
        event.stopPropagation();
        link.classList.add('opening');
        window.setTimeout(function () { link.classList.remove('opening'); }, 2500);
      });
      act.appendChild(link);
    } else {
      words = s.state === 'none' ? 'No sign-up needed, just come' : (s.state === 'soon' ? 'Sign-up opens soon' : '');
      if (words) act.appendChild(el('span', 'dsay', words));
    }
    row.appendChild(act);
    row.setAttribute('aria-label', s.title + (s.time ? ', ' + s.time : '')
      + (s.location ? ', ' + s.location : '') + (words ? ' — ' + words : '') + ' — show details');
    return row;
  }

  /** Draws the day list into the list; returns the open row's { group, card } when FIT must float it. */
  function drawDays(list, groups) {
    var floatAgain = null, stillThere = false;
    daysFrom(groups).forEach(function (day) {
      var block = el('section', 'dayblock full');
      var head = el('h2', 'dayhead');
      var rel = relativeDay(day.key);
      if (rel) head.appendChild(el('span', 'rel', rel));
      head.appendChild(document.createTextNode(day.label));
      block.appendChild(head);
      var rows = el('div', 'drows');
      day.sessions.forEach(function (s) {
        var row = dayRowFor(s);
        rows.appendChild(row);
        var group = rowGroup(s);
        if (openKey === group.panelKey) {
          stillThere = true;
          if (FIT) floatAgain = { group: group, card: row };
          else rows.appendChild(detailPanel(group));
        }
      });
      block.appendChild(rows);
      list.appendChild(block);
    });
    if (!stillThere) openKey = '';
    return floatAgain;
  }

  function drawIntro() {
    // THE HEADER IS NOT ON THE PAGE AT ALL WHEN IT IS EMBEDDED (see the embed
    // stylesheet), so there is nothing here to write into — and the host site
    // has already said whose calendar this is, in its own typeface.
    if (EMBED.embed) return;
    var intro = (DATA && DATA.intro) || {};
    if (intro.name) document.getElementById('orgName').textContent = intro.name;
    if (intro.blurb) document.getElementById('blurb').textContent = intro.blurb;

    var contact = document.getElementById('contact');
    contact.textContent = '';
    if (intro.phone) {
      contact.appendChild(document.createTextNode('Questions, or rather sign up by phone? '));
      var tel = el('a', '', intro.phone);
      // Dialled by a thumb on the phone the page is being read on — which is
      // the whole point of the number being here rather than in a footer.
      tel.href = 'tel:' + String(intro.phone).replace(/[^0-9+]/g, '');
      contact.appendChild(tel);
    }
    if (intro.email) {
      contact.appendChild(document.createTextNode(intro.phone ? '  ·  ' : ''));
      var mail = el('a', '', intro.email);
      mail.href = 'mailto:' + intro.email;
      contact.appendChild(mail);
    }
    document.getElementById('places').textContent =
      (intro.places && intro.places.length) ? intro.places.join('   ·   ') : '';
  }

  function draw() {
    if (LOADING) { drawLoading(); return; }
    var list = document.getElementById('list');
    var groups = searchGroups(programsFrom(visible()));
    var rows = [];
    groups.forEach(function (g) { rows = rows.concat(g.sessions); });

    list.textContent = '';
    removeFloating();
    if (!DATA || DATA.ok === false) {
      var warn = el('div', 'notice full', DATA && DATA.message
        ? DATA.message
        : 'We could not read the program calendar just now. Please try again shortly.');
      list.appendChild(warn);
    } else if (!groups.length && view.q.trim()) {
      list.appendChild(noMatchBox());
    } else if (!groups.length) {
      var none = el('div', 'empty full');
      none.appendChild(el('b', '', 'Nothing here yet'));
      none.appendChild(el('div', '', 'Nothing is scheduled in this date range. Try a longer one.'));
      list.appendChild(none);
    } else if (view.layout === 'day') {
      var floatDay = drawDays(list, groups);
      if (floatDay) placeDetail(floatDay.group, floatDay.card);
    } else {
      var stillThere = false;
      var floatAgain = null;
      groups.forEach(function (group) {
        var card = cardFor(group);
        list.appendChild(card);
        // The open panel is drawn again under its tile, so a filter tap or
        // a background refresh never closes it under somebody reading it.
        if (openKey === panelKeyOf(group)) {
          stillThere = true;
          if (FIT) floatAgain = { group: group, card: card };
          else list.appendChild(detailPanel(group));
        }
      });
      if (!stillThere) openKey = '';
      if (floatAgain) placeDetail(floatAgain.group, floatAgain.card);
    }

    var dayCount = distinct(rows, 'dateKey').length;
    document.getElementById('count').textContent = !groups.length ? ''
      : view.layout === 'day'
        ? (dayCount === 1 ? '1 day' : dayCount + ' days')
          + ' · ' + (rows.length === 1 ? '1 event' : rows.length + ' events')
        : (groups.length === 1 ? '1 program' : groups.length + ' programs')
          + ' · ' + (rows.length === 1 ? '1 date' : rows.length + ' dates');
    document.getElementById('foot').textContent = DATA && DATA.generatedAt
      ? 'Updated ' + DATA.generatedAt + '. Seats are checked again when you open a form.'
      : '';
    [7, 31, 0].forEach(function (d) {
      document.getElementById('r' + d).setAttribute('aria-pressed', view.days === d ? 'true' : 'false');
    });
    ['day', 'program'].forEach(function (l) {
      document.getElementById('l' + l).setAttribute('aria-pressed', view.layout === l ? 'true' : 'false');
    });
    list.className = view.layout === 'day' ? 'by-day' : '';
    syncMore();
    drawCallLine();
    drawSearchBar(groups.length, 'on every upcoming date');
    postHeight();
  }

  /**
   * THE BUILDING FILTER, AS PILLS. It was a <select>, which on a colored
   * website block read as decoration and hid the answer to the second
   * question every caller asks. Pills say both things at once: which
   * buildings have anything on, and which one is being shown.
   */
  function drawLocations() {
    var bar = document.getElementById('locbar');
    var locations = (DATA && DATA.locations) || [];
    // A remembered building that has nothing on any more is dropped rather
    // than left selected, which would be an empty page nobody could explain.
    if (view.location && locations.indexOf(view.location) === -1) view.location = '';
    bar.textContent = '';
    // ONE BUILDING IS NOT A CHOICE, and neither is a pinned one: an embed
    // that says Narberth is a page about Narberth, and a filter on it is an
    // invitation to make the host site's own page say something else.
    if (EMBED.location || locations.length < 2) { bar.style.display = 'none'; return; }
    bar.style.display = '';
    bar.appendChild(locationPill('', 'All locations'));
    locations.forEach(function (name) { bar.appendChild(locationPill(name, name)); });
  }

  function locationPill(value, label) {
    var button = el('button', '', '');
    button.type = 'button';
    if (value) button.appendChild(el('span', 'pin', '\u25CF'));
    button.appendChild(document.createTextNode(label));
    button.setAttribute('aria-pressed', view.location === value ? 'true' : 'false');
    button.addEventListener('click', function () {
      view.location = value; save(); drawLocations(); draw();
    });
    return button;
  }

  // --------------------------------------------------------------------
  // The controls. Every one of these redraws from memory — nothing here
  // asks the server anything.
  // --------------------------------------------------------------------
  function setRange(days) { view.days = days; save(); draw(); }

  /**
   * MORE CHOICES (phones). On a narrow screen the layout buttons and the
   * search box fold away behind one button, so the first thing under a thumb
   * is today's events rather than four rows of controls. It opens by itself
   * whenever something folded away is in use, so nobody is left with a
   * search or the program grid on and no way to see why.
   */
  var moreOpen = false;
  function syncMore() {
    var on = moreOpen || !!view.q.trim() || view.layout !== 'day';
    var box = document.getElementById('controls');
    box.className = 'controls' + (on ? ' show-more' : '');
    var b = document.getElementById('more');
    b.setAttribute('aria-expanded', on ? 'true' : 'false');
    b.textContent = on ? 'Fewer choices' : 'More choices';
  }
  function toggleMore() { moreOpen = !document.getElementById('controls').classList.contains('show-more'); syncMore(); postHeight(); }

  /**
   * LARGER TEXT. A reader's own setting, so it is kept under its own key and
   * kept even on a pinned embed (unlike the filters, which belong to whoever
   * wrote the embed). It scales the page as a whole, so every line and button
   * grows together and nothing has to be re-laid by hand.
   */
  var TEXT_KEY = 'publicCalendarText.v1';
  var bigText = false;
  try { bigText = window.localStorage.getItem(TEXT_KEY) === 'big'; } catch (err) { /* private browsing */ }
  function syncBigText() {
    document.documentElement.classList.toggle('big-text', bigText);
    var b = document.getElementById('bigtext');
    b.setAttribute('aria-pressed', bigText ? 'true' : 'false');
    b.textContent = bigText ? 'A\u2212 Smaller text' : 'A+ Larger text';
  }
  function toggleBigText() {
    bigText = !bigText;
    try { window.localStorage.setItem(TEXT_KEY, bigText ? 'big' : ''); } catch (err) { /* private browsing */ }
    syncBigText();
    postHeight();
  }
  syncBigText();

  /**
   * THE PHONE NUMBER, WHERE THE HEADER IS NOT. An embed has no header, so
   * on the website the calendar said nothing about how to ask a person. One
   * line above the list, a tap to dial.
   */
  function drawCallLine() {
    var line = document.getElementById('callline');
    line.textContent = '';
    var intro = (DATA && DATA.intro) || {};
    if (!intro.phone || !isEmbedded()) { line.style.display = 'none'; return; }
    line.style.display = '';
    line.appendChild(document.createTextNode('Questions? Call '));
    var tel = el('a', '', intro.phone);
    tel.href = 'tel:' + String(intro.phone).replace(/[^0-9+]/g, '');
    line.appendChild(tel);
  }
  function isEmbedded() {
    return !!EMBED.embed || document.documentElement.classList.contains('is-embed');
  }
  function setLayout(layout) { view.layout = layout; closeDetails(false); save(); draw(); }

  var searchTimer = null;
  function onSearch() {
    // Redrawn on the next frame rather than inside the keystroke: on a long
    // window that is the difference between typing smoothly and typing into
    // treacle, and nobody can perceive one frame.
    if (searchTimer) window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(function () {
      view.q = document.getElementById('q').value;
      draw();
    }, 40);
  }

  /**
   * THE QUIET RE-READ. Runs once after the first paint, and on the Refresh
   * control. The inlined snapshot is up to five minutes old (see the cache
   * note in 86) and seats move; asking again after the page is already on
   * screen costs the person nothing and keeps the numbers honest.
   */
  function refresh(force) {
    if (STATIC_MODE) {
      refreshStatic(force, function (res) {
        SESSIONS = readable(res.sessions);
        drawIntro(); drawLocations(); draw();
      });
      return;
    }
    var button = document.getElementById('refresh');
    if (force) button.textContent = 'Refreshing…';
    google.script.run
      .withSuccessHandler(function (res) {
        button.textContent = 'Refresh';
        if (!res || res.ok === false) {
          if (force) { DATA = res || DATA; draw(); }
          return;
        }
        // THE SNAPSHOT IS BUILT AHEAD (99y), so the answer is usually the
        // one already on screen. Redraw only when it is not — a redraw under
        // somebody's finger for nothing is the thing to avoid.
        if (DATA && DATA.builtAt && res.builtAt === DATA.builtAt) return;
        DATA = res;
        SESSIONS = readable(res.sessions);
        redrawKeepingPlace(function () { drawIntro(); drawLocations(); draw(); });
      })
      .withFailureHandler(function () {
        // A failed background read changes nothing on screen: what is drawn
        // is real, it is just a few minutes old, and an error banner over a
        // working calendar would be the page's own worst moment.
        button.textContent = 'Refresh';
      })
      .getScheduleSnapshot(JSON.stringify({ mode: 'public', fresh: !!force }));
  }

  // --------------------------------------------------------------------
  // THE FRAME'S HEIGHT, WHICH IS THE WHOLE OF WHAT AN EMBED SAYS TO ITS HOST.
  //
  // An iframe's height is fixed and this page's is not, and the two disagree
  // as a scrollbar INSIDE the frame — which on a phone is the gesture where
  // somebody scrolls the calendar when they meant to scroll the website and
  // decides the site is broken. So the page measures itself after every draw
  // and posts the number out to the WEBSITE (window.top — see
  // publicEmbedHeightScript in 91 for why not window.parent); the listener in
  // the snippet (publicCalendarEmbedSnippet) grows the frame to match.
  //
  // The target origin is '*' on purpose: the host is somebody else's website
  // and this page is not told its address. What is published to it is a
  // number of pixels and a mode — nothing anybody may not see.
  // --------------------------------------------------------------------
${publicEmbedHeightScript('public')}
${publicSearchScript()}
${staticCfg ? publicStaticLoaderScript() : ''}

  // On load, on every draw (draw() calls postHeight), and whenever the
  // content itself changes size — a tile expanded, a font settled.
  if (STATIC_MODE) {
    // The fetch was started in <head>; until it lands the page says so, and
    // everything else (intro, buildings, tiles) is drawn from what arrives.
    watchHeight();
    draw();
    loadStatic(function () {
      SESSIONS = readable((DATA && DATA.sessions) || []);
      applyPinned();
      drawIntro();
      drawLocations();
      draw();
      window.setTimeout(function () { refresh(false); }, 400);
    });
  } else {
    drawIntro();
    drawLocations();
    draw();
    watchHeight();
    window.setTimeout(function () { refresh(false); }, 400);
  }
</script>
`;
}

/**
 * THE DETAILS PANEL'S LOOK — its own block rather than a stanza in `91`'s
 * shared sheet, because only this page draws it. On the shared variables, so
 * it is the same white card, black pill and building stripe as the tiles.
 * Large type on purpose: it is the one place on the page somebody READS
 * rather than scans. `dense` packs the grid so the tiles beside an open one
 * close up above the panel instead of leaving a hole.
 */
function publicDetailPanelStyles() {
  return `<style>
  #list { grid-auto-flow: row dense; }
  .prog.is-open { border-color: var(--brand); box-shadow: 0 0 0 2px var(--brand); }
  .detail { background: var(--card); border: 1px solid var(--brand); border-radius: var(--radius);
            padding: 18px 20px 16px 20px; box-shadow: var(--shadow); color: var(--ink); }
  .detail:focus { outline: none; }
  .detail.is-floating { position: absolute; z-index: 20; margin: 0; box-sizing: border-box;
    overflow-y: auto; -webkit-overflow-scrolling: touch; box-shadow: 0 14px 44px rgba(0,0,0,.28); }
  .detail-shade { position: absolute; left: 0; top: 0; right: 0; z-index: 19; background: rgba(0,0,0,.18); }
  .detail:focus-visible { outline: 3px solid var(--brand); outline-offset: 2px; }
  .detail.loc-green { border-left: 7px solid var(--loc-green); }
  .detail.loc-yellow { border-left: 7px solid var(--loc-yellow); }
  .detail .dhead { display: flex; gap: 12px; align-items: flex-start; }
  .detail h2 { margin: 0; flex: 1; min-width: 0; font-size: 23px; line-height: 1.2; letter-spacing: -.015em; }
  .detail .dclose { flex: 0 0 auto; border: 1px solid var(--line); background: var(--card); color: var(--ink);
                    font: inherit; font-size: 15px; font-weight: 600; padding: 9px 16px;
                    border-radius: 999px; cursor: pointer; }
  .detail .dclose:hover { border-color: var(--brand); }
  .detail .dwhen { margin: 6px 0 0 0; font-size: 17px; color: var(--muted); }
  .detail .dfacts { display: grid; grid-template-columns: max-content 1fr; gap: 6px 14px;
                    margin: 14px 0 0 0; font-size: 17px; }
  .detail .dfacts dt { font-weight: 700; }
  .detail .dfacts dd { margin: 0; }
  .detail .ddesc { margin: 14px 0 0 0; font-size: 17px; line-height: 1.55; white-space: pre-line;
                   max-width: 70ch; }
  .detail .dacts { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 18px; }
  .detail .dbtn { display: inline-block; text-decoration: none; font-size: 17px; font-weight: 700;
                  padding: 13px 22px; border-radius: 999px; border: 2px solid var(--brand);
                  background: var(--card); color: var(--ink); }
  .detail .dbtn.primary { background: var(--brand); color: var(--brand-ink); }
  .detail .dbtn.opening { opacity: .6; }
  .detail .dnote { margin: 10px 0 0 0; font-size: 15px; color: var(--muted); }
  .detail .dsub { margin: 18px 0 0 0; font-size: 15px; font-weight: 700; }
  .detail .dates { margin-top: 8px; }
  .detail .chip { font-size: 15px; padding: 9px 14px; }
  .detail .dcall { margin: 16px 0 0 0; font-size: 15px; }
  .detail .dcall a { color: var(--ink); font-weight: 700; text-decoration: underline; }
  /* THE DAY LIST: one column, a heading per day, a plain row per session. */
  #list.by-day { grid-template-columns: 1fr; gap: 18px; }
  .dayblock { margin: 0; }
  .dayhead { margin: 0 0 8px 0; font-size: 20px; font-weight: 700; letter-spacing: -.01em;
             display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
  .dayhead .rel { background: var(--brand); color: var(--brand-ink); border-radius: 999px;
                  font-size: 13px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase;
                  padding: 5px 12px; }
  .drows { display: flex; flex-direction: column; gap: 8px; }
  .drow { display: grid; grid-template-columns: 150px minmax(0, 1fr) auto; gap: 14px; align-items: center;
          background: var(--card); border: 1px solid var(--line); border-radius: var(--radius);
          padding: 12px 16px; box-shadow: var(--shadow); cursor: pointer; }
  .drow:hover { border-color: var(--brand); }
  .drow:focus-visible { outline: 3px solid var(--brand); outline-offset: 2px; }
  .drow.is-open { border-color: var(--brand); box-shadow: 0 0 0 2px var(--brand); }
  .drow.loc-green { border-left: 7px solid var(--loc-green); }
  .drow.loc-yellow { border-left: 7px solid var(--loc-yellow); }
  .drow .dtime { font-size: 16px; font-weight: 700; color: var(--ink); }
  .drow .name { font-size: 18px; font-weight: 600; letter-spacing: -.01em; }
  .drow .meta { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
  .drow .dgo { display: inline-block; text-decoration: none; white-space: nowrap; font-size: 16px;
               font-weight: 700; padding: 10px 18px; border-radius: 999px;
               background: var(--brand); color: var(--brand-ink); border: 2px solid var(--brand); }
  .drow .dgo.warn { background: var(--warn-bg); color: var(--warn); border-color: var(--warn-bg); }
  .drow .dgo.opening { opacity: .6; }
  .drow .dsay { font-size: 14px; color: var(--muted); white-space: nowrap; }
  @media (max-width: 640px) {
    .drow { grid-template-columns: minmax(0, 1fr) auto; gap: 4px 12px; padding: 12px 14px; }
    .drow .dtime { grid-column: 1 / -1; font-size: 15px; }
    .drow .dsay { white-space: normal; text-align: right; }
  }
  @media (max-width: 640px) {
    .detail { padding: 16px 14px 14px 16px; }
    .detail .dfacts { grid-template-columns: 1fr; gap: 0; }
    .detail .dfacts dd { margin-bottom: 8px; }
    .detail .dbtn { flex: 1 1 100%; text-align: center; }
  }

  /* ---------------------------------------------------------------------
     READ AT ARM'S LENGTH (Dec 2026). The people this page is for read it on
     a phone, often with reading glasses somewhere else. Three rules, kept
     here rather than in 91's shared sheet so the other public pages keep
     their own sizes:
       1. NO TEXT UNDER 16px. Tags, chips, the count line and the footer were
          12 to 13px, which is the size people zoom the whole page to read.
       2. EVERY TAP TARGET AT LEAST 48px TALL, the size a thumb can hit
          without hitting its neighbour.
       3. ON A PHONE, EVENTS FIRST: the layout buttons and the search box fold
          behind "More choices", the bar stops sticking to the top (it would
          hold a third of the screen), and the DAY HEADING sticks instead, so
          a reader halfway down Thursday still sees that it is Thursday.
     --------------------------------------------------------------------- */
  body { font-size: 18px; }
  header .eyebrow { font-size: 16px; }
  header p.blurb { font-size: 18px; }
  header p.lines { font-size: 17px; }
  header p.places { font-size: 16px; }
  .seg button { font-size: 17px; min-height: 48px; }
  .locbar button { font-size: 17px; min-height: 48px; padding: 10px 16px; }
  .locbar button .pin { font-size: 12px; }
  .row2 input { font-size: 17px; min-height: 48px; }
  .count { font-size: 16px; flex-wrap: wrap; }
  .count .cbtns { display: flex; flex-wrap: wrap; gap: 8px; }
  .count button { font-size: 16px; min-height: 48px; padding: 8px 16px; }
  .count .morebtn { display: none; }
  .tag { font-size: 16px; padding: 5px 12px; }
  .chip { font-size: 16px; min-height: 44px; display: inline-flex; align-items: center; }
  .legend, .qbar, footer { font-size: 16px; }
  .prog .cta, .prog .when { font-size: 16px; }
  .callline { margin: 12px 0 0 0; font-size: 18px; font-weight: 600; }
  .callline a { color: var(--ink); text-decoration: underline; white-space: nowrap; }
  .dayhead { font-size: 23px; }
  .dayhead .rel { font-size: 16px; letter-spacing: 0; text-transform: none; }
  .drow { padding: 14px 18px; grid-template-columns: 190px minmax(0, 1fr) auto; }
  .drow .dtime { font-size: 19px; }
  .drow .name { font-size: 20px; }
  .drow .dgo { font-size: 18px; min-height: 48px; display: inline-flex; align-items: center;
               justify-content: center; padding: 10px 22px; }
  .drow .dsay { font-size: 16px; }
  .detail h2 { font-size: 25px; }
  .detail .dclose, .detail .dnote, .detail .dsub, .detail .dcall { font-size: 17px; }
  .detail .dclose { min-height: 48px; }
  .detail .dwhen, .detail .dfacts, .detail .ddesc, .detail .dbtn { font-size: 18px; }
  .detail .dbtn { min-height: 52px; }
  html.big-text body { zoom: 1.25; }
  @media (max-width: 640px) {
    .controls { position: static; }
    .controls .opt { display: none; }
    .controls.show-more .opt { display: flex; }
    .controls .seg.opt { margin-bottom: 8px; }
    .count .morebtn { display: inline-flex; align-items: center; }
    .drow { grid-template-columns: minmax(0, 1fr); gap: 6px; padding: 14px 16px; }
    .drow .dtime { grid-column: auto; font-size: 18px; }
    .drow .dact { width: 100%; }
    .drow .dgo { display: flex; width: 100%; }
    .drow .dsay { white-space: normal; text-align: left; display: block; }
    .dayhead { position: sticky; top: 0; z-index: 3; background: var(--page);
               padding: 8px 4px; margin: 0 -4px 6px -4px; }
    html.is-embed .dayhead { position: static; background: transparent; }
  }
</style>`;
}
