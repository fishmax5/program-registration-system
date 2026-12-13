#!/usr/bin/env python3
"""Render the printed schedules' SVGs to PNG and PDF.

    python3 render_print.py DIR [DIR ...]

For every *.svg in each DIR, writes NAME.png (2x, for screens and social
posts) and NAME.pdf (vector, at the SVG's own page size: 1056x816 px is
11x8.5 in, 816x1056 is letter, 1080x1350 is 11.25x14.06 in). A PNG/PDF that
is already newer than its SVG is left alone, so re-runs are cheap.

Needs cairosvg (pip) and the Liberation fonts (apt fonts-liberation), which
are metric-compatible with Arial — the widths 99zzs lays text out with.
"""
import os
import sys

import cairosvg
import cairosvg.surface

# Lay text out with the font's true advance widths. Cairo's default rounds them
# to whole pixels at small sizes, which makes lines a few percent wider than the
# builder measured, so a full line in a day cell can touch the grid line.
cairosvg.surface.TEXT_HINT_METRICS[None] = cairosvg.surface.cairo.HINT_METRICS_OFF


def stale(src, dst):
    return not os.path.exists(dst) or os.path.getmtime(dst) < os.path.getmtime(src)


def main(dirs):
    made = 0
    for folder in dirs:
        for name in sorted(os.listdir(folder)):
            if not name.endswith('.svg'):
                continue
            src = os.path.join(folder, name)
            base = src[:-4]
            if stale(src, base + '.png'):
                cairosvg.svg2png(url=src, write_to=base + '.png', scale=2)
                made += 1
            if stale(src, base + '.pdf'):
                # 96 px per inch, so a 1056x816 SVG is an 11x8.5 in page.
                cairosvg.svg2pdf(url=src, write_to=base + '.pdf', dpi=96)
                made += 1
    print(f'rendered {made} files')


if __name__ == '__main__':
    main(sys.argv[1:] or ['.'])
