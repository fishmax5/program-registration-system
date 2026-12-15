#!/usr/bin/env python3
"""Render the printed schedules' SVGs to PNG and PDF.

    python3 render_print.py DIR [DIR ...]

For every *.svg in each DIR, writes NAME.png (2x; the weekly social flyer at
exactly 1080x1350 for Instagram; overlays keep a transparent background) and NAME.pdf (vector, at the SVG's own page size: 1056x816 px is
11x8.5 in, 816x1056 is letter, 1080x1350 is 11.25x14.06 in). A PNG/PDF that
is already newer than its SVG is left alone, so re-runs are cheap.

Needs cairosvg (pip) and the Liberation fonts (apt fonts-liberation), which
are metric-compatible with Arial — the widths 99zzs lays text out with. The
fonts in fonts/ next to this script (Archivo Black, the face of Max's Canva
calendar header) are installed for the current user on every run.
"""
import os
import re
import shutil
import subprocess
import sys
import urllib.parse
import urllib.request

import cairosvg
import cairosvg.surface

# Lay text out with the font's true advance widths. Cairo's default rounds them
# to whole pixels at small sizes, which makes lines a few percent wider than the
# builder measured, so a full line in a day cell can touch the grid line.
cairosvg.surface.TEXT_HINT_METRICS[None] = cairosvg.surface.cairo.HINT_METRICS_OFF


def install_fonts():
    """Copy fonts/*.ttf next to this script into the user's font folder."""
    here = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'fonts')
    if not os.path.isdir(here):
        return
    dest = os.path.expanduser('~/.local/share/fonts')
    os.makedirs(dest, exist_ok=True)
    added = False
    for name in sorted(os.listdir(here)):
        if name.lower().endswith(('.ttf', '.otf')) and not os.path.exists(os.path.join(dest, name)):
            shutil.copy(os.path.join(here, name), dest)
            added = True
    if added and shutil.which('fc-cache'):
        subprocess.run(['fc-cache', '-f', dest], check=False)


install_fonts()


# The weekly social flyer and the phone slides are drawn at Instagram's own portrait size; everything
# else at 2x for sharp printing and zooming.
SOCIAL = re.compile(r'^(?:weekly-[a-z]+-\d{4}-\d{2}-\d{2}|phone-[a-z]+-\d{4}-\d{2}-\d{2})\.svg$')


def fetcher_for(folder):
    """The page itself and its art: files inside FOLDER, or https images."""
    allowed = os.path.realpath(folder) + os.sep

    def fetch(url, resource_type):
        parts = urllib.parse.urlparse(url)
        if parts.scheme == 'file':
            path = os.path.realpath(urllib.request.url2pathname(parts.path))
            if path.startswith(allowed) and os.path.isfile(path):
                with open(path, 'rb') as f:
                    return f.read()
        elif parts.scheme == 'https':
            req = urllib.request.Request(url, headers={'User-Agent': 'print-schedules'})
            with urllib.request.urlopen(req, timeout=30) as r:
                return r.read(25 * 1024 * 1024)
        # Anything else (or a missing file) draws as nothing.
        return b'<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"></svg>'
    return fetch


def newest_background(folder):
    bg = os.path.join(folder, 'backgrounds')
    if not os.path.isdir(bg):
        return 0
    return max([os.path.getmtime(os.path.join(bg, n)) for n in os.listdir(bg)] or [0])


def stale(src, dst, extra=0):
    return not os.path.exists(dst) or os.path.getmtime(dst) < max(os.path.getmtime(src), extra)


def main(dirs):
    made = 0
    for folder in dirs:
        fetch = fetcher_for(folder)
        art = newest_background(folder)
        for name in sorted(os.listdir(folder)):
            if not name.endswith('.svg'):
                continue
            src = os.path.abspath(os.path.join(folder, name))
            base = src[:-4]
            # Overlays carry no background, so new art doesn't redraw them.
            extra = 0 if name.endswith('-overlay.svg') else art
            if stale(src, base + '.png', extra):
                scale = 1 if SOCIAL.match(name) else 2
                cairosvg.surface.PNGSurface.convert(url=src, write_to=base + '.png', scale=scale, url_fetcher=fetch)
                made += 1
            if stale(src, base + '.pdf', extra):
                # 96 px per inch, so a 1056x816 SVG is an 11x8.5 in page.
                cairosvg.surface.PDFSurface.convert(url=src, write_to=base + '.pdf', dpi=96, url_fetcher=fetch)
                made += 1
    print(f'rendered {made} files')


if __name__ == '__main__':
    main(sys.argv[1:] or ['.'])
