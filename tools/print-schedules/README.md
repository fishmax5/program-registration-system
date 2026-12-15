# Printed schedules: rendering step

`99zzs_print_schedules.gs` builds the monthly calendars and weekly flyers as
SVG and publishes them, with a `print.json` manifest and an `index.html`
gallery, under `print/` in the public pages repository (the same repository
and folder the 99zu publisher already uses). Apps Script can't draw pictures
or PDFs, so a GitHub Action in that repository does it.

## Installing the Action (in the GitHub Pages repository, not this one)

1. Copy `render_print.py` to `.github/render_print.py`, and the `fonts/`
   folder to `.github/fonts/` (Archivo Black, the face of the Canva header;
   the script installs it before rendering).
2. Copy `render-print.yml` to `.github/workflows/render-print.yml`.
3. Copy the two files in `backgrounds/` to `print/backgrounds/` (the default
   monthly backgrounds; see below).
4. Commit. It runs whenever a `print/*.svg` file changes, and can be run by
   hand from the Actions tab.

It needs no secrets: it uses the workflow's own token to commit the PNG and
PDF files next to the SVGs and to ask GitHub Pages to rebuild. Until it has
run, the gallery shows the SVG versions only (it checks for each PNG and PDF
before linking to it).

## Backgrounds and overlays

Every page is built twice:

- `NAME.svg` (and its PNG/PDF): the schedule on its background, ready to print
  or post. With no background set it is on white.
- `NAME-overlay.svg` (and its PNG): the text, grid, labels and tinted squares
  alone on a transparent page, to drop onto any design by hand.

The monthly pages use `monthly-{site}.png` by default: `monthly-narberth.png`
and `monthly-ashbridge.png` in `backgrounds/` here. They are Max's monthly
calendar from Canva with the dates and programs taken off ("Monthly Calendar
Background (for the see-through layer)", design DAHdovO2z4g), its grid panel
lined up with the layer's weekday bar and day squares (x 30 to 1025, y 166 to
742). `make_backgrounds.py` draws them from that design's shapes, because
Canva's download links can't be reached from the build machine. To use Canva's
own export instead, download each page as PNG and save it over the same name
in `print/backgrounds/`. Every page also has white under its background, so a
missing file prints on white instead of failing.

Put background art in the Pages repository under `print/backgrounds/`, at
these sizes (pixels, or the same shape larger):

| Layout | Size | Setting |
|---|---|---|
| Monthly calendar, letter landscape | 1056 × 816 | `monthly` |
| Weekly flyer, Instagram portrait | 1080 × 1350 | `weekly` |
| Weekly flyer, letter portrait | 816 × 1056 | `letter` |

Name the files in the menu's third step (for example `monthly month-{site}.png`;
`{site}` becomes `narberth` or `ashbridge`, `{layout}` becomes `full` or
`compact`). The monthly header's middle (about x 250 to 800, y 15 to 155) is
left clear for the art. The labels at the left (NEW HORIZONS, the site, the
month, CALENDAR) and right (address, phone, website) are drawn the way Max's
Canva calendar has them: no cards behind them, the same places and sizes,
brown at Narberth and green at Ashbridge, with Canva's letter spacing, in the
same face Canva uses there and for the NEW HORIZONS wordmark: Archivo Black
(SIL Open Font License, `fonts/OFL.txt`; its widths match the Canva page to
within about 1%). The small italic tagline stays in Liberation Sans, the
closest open match to Canva's own text face. Text is solid by default
(`textOpacity` 1).

Colors and see-through amounts can be changed without code by adding an
`overlay` object to the `PRINT_SCHEDULES_SETTINGS_V1` script property, for
example `"overlay": {"textOpacity": 0.92, "panel": "#ffffff 0.7",
"highlights": {"closed": "#ff2828 0.3", "everyWeek": "none"}}`. The keys are
in `PRINT_OVERLAY_DEFAULTS`.

## Ready to post

The gallery (`print/index.html`) opens with a row of big buttons, one per
picture: this week's and next week's flyers and the monthly calendars. Tapping
one saves the PNG under a plain name such as
`NHSC Ashbridge Week of December 14 – 18 2026.png`. The weekly flyer PNG is
exactly 1080 × 1350, Instagram's portrait size. The buttons show once the
Action has made the PNGs.

## Phone slides, large print

For each site and month the builder also makes a set of phone slides
(`phone-{site}-{YYYY-MM}-NN.svg`, 1080 × 1350, PNG at exactly that size) for
people who read the calendar on a phone:

- Slide 1 is the month at a glance: closed days, weekend and evening events,
  and cancellations grouped by program.
- Then each weekday, with the light days of one week sharing a slide and a
  day too long for one slide split in two. Weeks never mix.
- Program text is 34 px, solid dark on a plain light panel, with times on the
  left. Tags are in plain words ("open to all", "On Zoom", "In person + Zoom",
  "Glee Club is cancelled"), and evening times say PM.
- Every slide has the website, the phone number and "N of M".

The gallery lists each set under "Phone slides, large print", in order. A post
holds at most 20 pictures, so a longer month is shown as two posts.

## For the website: links that never change

Every build also writes `monthly-narberth-this-month.svg`, `monthly-ashbridge-this-month.svg`
and the same with `next-month`. Their PNG and PDF keep the same address every
month, so a picture on the website that points at
`print/monthly-ashbridge-this-month.png` always shows the newest calendar, and
moves on to the new month by itself. The gallery's **For the website** section
shows the full address and a **Copy website code** button; paste that code once
into a Squarespace Code block. GitHub Pages may keep an old copy for up to ten
minutes after a change.

## Turning the schedules on

In the sheet: Sign-In & Door → Printed Schedules on GitHub Pages… The public
pages publisher has to be set up first. The schedules rebuild:

- right after each calendar sync from the sheet (the daily 5 AM sync included);
- once each morning from 6 AM, if nothing has built yet that day;
- whenever someone picks Sign-In & Door → Rebuild Printed Schedules Now.

Only files that changed are pushed, and the picture Action runs after each
push.

## Previews on your own machine

    node tools/print-schedules/preview.js EVENTS.json 2026-12-13 /tmp/prev
    python3 tools/print-schedules/render_print.py /tmp/prev

`EVENTS.json` is a list of `{cal, title, start, end, allDay, location}` with
`cal` one of Narberth, Ashbridge, Zoom and ISO start/end times (all-day events
use `yyyy-MM-dd`). Rendering needs `pip install cairosvg` and the Liberation
fonts.
