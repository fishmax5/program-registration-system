#!/usr/bin/env python3
"""Draw the default monthly backgrounds (monthly-narberth.png, monthly-ashbridge.png).

These redraw Max's Canva design "Monthly Calendar Background (for the see-through
layer)" (DAHdovO2z4g) from its shapes, at the sizes and places Canva reports,
because Canva's download links can't be reached from the build machine. To use the
real Canva export instead, download each page as PNG and save it over these files
in print/backgrounds/ (same names); nothing else changes.

The grid panel sits exactly where the layer draws its weekday bar and day cells
(x 30-1025, y 166-742), the header art keeps the middle clear for the wordmark,
and the label cards (x 30-244 and 812-1026) and footer card sit on plain colour.

Usage: python3 make_backgrounds.py OUT_DIR
"""
import os
import sys

import cairosvg

W, H = 1056, 816
ARCH = 'M51 26C51 11.8382 39.3895 0 25.5 0 11.6105 0 0 11.8382 0 26L51 26Z'


def rect(x, y, w, h, fill):
    return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="{fill}"/>'


def arch(x, y, w, h, fill):
    return (f'<path d="{ARCH}" fill="{fill}" '
            f'transform="translate({x} {y}) scale({w / 51:.5f} {h / 26:.5f})"/>')


def wordmark():
    # Canva's wordmark font isn't available here; DejaVu Sans Bold, narrowed,
    # matches its size and placement.
    t = ('<g font-family="DejaVu Sans" font-weight="bold" font-size="55" fill="#000000" '
         'text-anchor="middle" transform="translate(528 0) scale(0.85 1)">'
         '<text x="0" y="87">NEW</text><text x="0" y="133">HORIZONS</text></g>')
    tag = ('<text x="528" y="151" text-anchor="middle" font-family="Liberation Sans" '
           'font-style="italic" font-size="14.6667" fill="#000000">'
           'a daytime community center for active adults</text>')
    return t + tag


# Back to front, as the shapes stack in Canva.
SITES = {
    'narberth': [
        rect(1023, 149, 49, 578, '#ffe083'),
        rect(0, 162, 1065, 657, '#ffe083'),
        rect(-1, -79, 1074, 245, '#f7bf6f'),
        arch(702.4, 1.8, 352.2, 163.9, '#ffe083'),
        arch(0.1, 1.3, 352.3, 163.9, '#ffe083'),
        arch(352.4, 1.3, 351.2, 163.9, '#ffe083'),
        rect(30, 166, 995, 576, '#fff9e8'),
    ],
    'ashbridge': [
        rect(29.9, 725.5, 1010.2, 90.8, '#d5ebc8'),
        rect(0, 156.9, 30.4, 659.1, '#d5ebc8'),
        rect(-1, 0, 1057, 164.1, '#b8db96'),
        arch(-1, 1.3, 354.4, 163.9, '#d5ebc8'),
        arch(353.4, 1.3, 352.3, 163.9, '#d5ebc8'),
        arch(705.7, 1.3, 352.3, 163.9, '#d5ebc8'),
        rect(1025.6, 164.1, 30.4, 659.1, '#d5ebc8'),
        rect(30, 166, 995, 576, '#fbfff8'),
    ],
}


def svg_for(site):
    body = rect(0, 0, W, H, '#ffffff') + ''.join(SITES[site]) + wordmark()
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" '
            f'viewBox="0 0 {W} {H}">{body}</svg>')


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    out = sys.argv[1]
    os.makedirs(out, exist_ok=True)
    for site in SITES:
        path = os.path.join(out, f'monthly-{site}.png')
        cairosvg.svg2png(bytestring=svg_for(site).encode(), write_to=path, scale=2)
        print(path)


if __name__ == '__main__':
    main()
