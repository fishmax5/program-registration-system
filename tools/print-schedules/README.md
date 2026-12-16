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
4. Commit. It runs whenever a `print/*.svg` file or `print/print.json`
   changes, and can be run by hand from the Actions tab. **Rebuild Printed
   Schedules Now** puts a new `renderAll` token in `print.json`, which redraws
   every picture and PDF even when no SVG changed.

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

## The gallery, set up for posting week by week

The gallery (`print/index.html`) shows the rendered pictures (PNG), not the
SVGs, because a browser draws an SVG without the build's fonts. It has four
parts, in this order:

1. **This week** and **Next week**: for each site, the phone slides as a strip
   of pictures and a **Save all N slides** button, then the weekly flyer with
   **For Instagram (PNG)** and **To print (letter PDF)**. On a phone, Save all
   opens the share sheet (Save Images puts the slides in Photos, in order);
   on a computer it downloads one zip. Each picture also saves on its own
   under a plain name, such as `NHSC Ashbridge week of Dec 14 - 01.png`.
2. **Monthly calendars**: picture, PDF and the compact versions.
3. **Links that never change**: a Copy link button for each fixed address
   (below), and the **For the website** code.
4. **More formats, for designers**: the SVGs and the see-through overlays.

Buttons show once the Action has made the files.

## Phone slides, large print

For each site, the builder makes a set of phone slides for this week and one
for next week (`phone-{site}-{monday}-NN.svg`, 1080 × 1350, PNG at exactly
that size) for people who read the calendar on a phone:

- Slide 1 is the week at a glance ("WEEK OF DEC 14"): closed days, weekend
  and evening events, and cancellations grouped by program with their days.
- Then each weekday, with light days sharing a slide and a day too long for
  one slide split in two.
- Program text is 34 px, solid dark on a plain light panel, with times on the
  left. Tags are in plain words ("open to all", "On Zoom", "In person + Zoom",
  "Glee Club is cancelled"), and evening times say PM.
- Every slide has the website, the phone number and "N of M".

A post holds at most 20 pictures; a longer week is noted in `manifest.tight`.
The Action also packs each set into a zip (`phone-{site}-{monday}.zip`, and
the fixed `phone-{site}-this-week.zip` / `-next-week.zip`), from the list in
`print.json` (`zips`).

## Weekly flyer

The weekly flyer follows Max's Canva flyers ("Week of Dec 14 2026" for the look,
"Week of Dec 21 2026" for the spacing): teal header with the template's sizes, a cream
page with a beige band on Tuesday and Thursday (`highlights.dayBand`, `#f1e6dc` by
default), times in Lato Bold right-aligned, and each day only as tall as its rows. A
closed day is one red line. It needs `fonts/Lato-Regular.ttf`, `fonts/Lato-Bold.ttf`
and `fonts/Lato-Black.ttf` (OFL) installed where the PNGs are drawn.

## Legibility and tags (Max's review, Dec 16)

- Every tag goes at the end of the title in square brackets, sign-up status first:
  `Intro to T'ai Chi [Waitlisting] [Week 14 of 15]`, `Chair Yoga w/ Roe [Offsite @ PALM]`.
  Tags are drawn in Lato Regular (gray on the weekly flyer) so the program name stands out.
- `[No Registration]` prints as `[Invite Only]`; `[Enrollment Closed]` prints as is (Friday T'ai Chi's calendar titles since Dec 16).
- The weekly flyer says Zoom in words (`[Zoom]`, `[Also on Zoom]`) instead of hollow and
  filled dots. The monthly keeps Max's `(Z)` / `(H)`, which its footer explains.
- A cancelled program ("No Glee Club") sits at its own time, not at the end of the day.
- Single calendar mode tags the other site as `[At Narberth]` and drops "in Narberth" from the title.
- Colors pass WCAG AA: day names `#6b5220`, tags `#4f5c5a`, the Zoom bar `#2f7a1f`, a white website line.
- Each QR code on the weekly flyer has a caption ("Annual Appeal", "All Our Links").
- `schedule-text.html` is a text version of every schedule (ids like `ashbridge-this-week`),
  linked from the gallery and from the website code; gallery pictures have alt text that says what they are.

## Changing the printed wording (Max, Dec 16)

**Admin ▸ Sign-In & Door ▸ Printed Schedule Wording…** opens the sheet *Printed Schedule Wording*
(made the first time, with example rows that stay off until column A has a Type). Each row
changes what every design says (weekly flyer, monthly calendar, phone slides, text version):

| Type | Find | Show instead | What it does |
|------|------|--------------|--------------|
| Title | words in a program's name | the new words | Changes just those words. `[Brackets]` in Show instead add a tag. Blank deletes the words. |
| Tag | `[Invite Only]`, `Zoom`, `(Z)` | `[Enrollment Closed]` | Renames the tag everywhere it prints. Blank removes it. |
| Label | a whole line of the design's own words | the new line | Tagline, key line, QR captions, footer lines, "No programs scheduled". Blank hides the line. |
| Hide | words in a program's name | | Leaves the program off the printed schedules. |

**Site** (Ashbridge, Narberth or blank for both) and **Date** (`2026-12-18`, or `2026-12-14 to 2026-12-31`)
narrow any row. The first matching row of each type wins. Changes show at the next build, or
straight away with **Rebuild Printed Schedules Now**. A row that changed nothing, or can't be read,
is listed in the notes on the schedules page. The calendar itself is never changed.

## For the website: links that never change

Every build also writes `monthly-narberth-this-month.svg`, `monthly-ashbridge-this-month.svg`
and the same with `next-month`. Their PNG and PDF keep the same address every
month, so a picture on the website that points at
`print/monthly-ashbridge-this-month.png` always shows the newest calendar, and
moves on to the new month by itself. The gallery's **For the website** section
shows the full address and a **Copy website code** button; paste that code once
into a Squarespace Code block.

The weekly flyer and phone slides have fixed addresses too, for sharing or
linking: `weekly-{site}-this-week.png` and `-next-week.png` (and `-letter.pdf`),
and `phone-{site}-this-week.zip` and `-next-week.zip`. They move on every
Monday by themselves. The gallery's **Links that never change** table copies
any of them. GitHub Pages may keep an old copy for up to ten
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
