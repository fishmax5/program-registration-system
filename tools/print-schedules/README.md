# Printed schedules: rendering step

`99zzs_print_schedules.gs` builds the monthly calendars and weekly flyers as
SVG and publishes them, with a `print.json` manifest and an `index.html`
gallery, under `print/` in the public pages repository (the same repository
and folder the 99zu publisher already uses). Apps Script can't draw pictures
or PDFs, so a GitHub Action in that repository does it.

## Installing the Action (in the GitHub Pages repository, not this one)

1. Copy `render_print.py` to `.github/render_print.py`.
2. Copy `render-print.yml` to `.github/workflows/render-print.yml`.
3. Commit. It runs whenever a `print/*.svg` file changes, and can be run by
   hand from the Actions tab.

It needs no secrets: it uses the workflow's own token to commit the PNG and
PDF files next to the SVGs and to ask GitHub Pages to rebuild. Until it has
run, the gallery shows the SVG versions only (it checks for each PNG and PDF
before linking to it).

## Turning the schedules on

In the sheet: Sign-In & Door → Printed Schedules on GitHub Pages… The public
pages publisher has to be set up first. The schedules rebuild at most once an
hour, with the 10-minute public pages run, and only files that changed are
pushed.

## Previews on your own machine

    node tools/print-schedules/preview.js EVENTS.json 2026-12-13 /tmp/prev
    python3 tools/print-schedules/render_print.py /tmp/prev

`EVENTS.json` is a list of `{cal, title, start, end, allDay, location}` with
`cal` one of Narberth, Ashbridge, Zoom and ISO start/end times (all-day events
use `yyyy-MM-dd`). Rendering needs `pip install cairosvg` and the Liberation
fonts.
