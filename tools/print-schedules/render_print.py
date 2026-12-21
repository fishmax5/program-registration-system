#!/usr/bin/env python3
"""Render the printed schedules' SVGs to PNG and PDF.

    python3 render_print.py DIR [DIR ...]

For every *.svg in each DIR, writes NAME.png (2x; the weekly social flyer at
exactly 1080x1350 for Instagram; overlays keep a transparent background) and NAME.pdf (vector, at the SVG's own page size: 1056x816 px is
11x8.5 in, 816x1056 is letter, 1080x1350 is 11.25x14.06 in). A PNG/PDF that
already drawn from the same SVG, art and fonts is left alone, so re-runs are
cheap. That is judged by content, kept in DIR/render-stamps.json, not by file
times: a fresh checkout gives every file about the same time, so a time check
skipped new SVGs (Max, Dec 15: "rebuilds didnt work").

Then, for each zip listed in DIR/print.json ("zips": [{name, files: [[png,
name inside]]}]), writes the zip once every picture in it exists (each week's
phone slides as one download, Max, Dec 15). Stored, not compressed: PNGs are.

A monthly calendar listed under "extraPages" in DIR/print.json (Calendar
Extra Pages, Max, Dec 21) gets those PDFs' pages added after its own page in
NAME.pdf. Only plain names inside DIR's extra-pages/ folder are used. That
needs pypdf (pip); without it the PDF is the calendar alone, as before.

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

import hashlib
import json
import zipfile

import cairosvg
import cairosvg.surface

try:
    import pypdf
except ImportError:  # the extra pages are left off; the calendars still draw
    pypdf = None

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
SOCIAL = re.compile(r'^(?:weekly-[a-z]+-(?:\d{4}-\d{2}-\d{2}|this-week|next-week)|phone-[a-z]+-\d{4}-\d{2}-\d{2}(?:-\d{2})?)\.svg$')
SAFE_NAME = re.compile(r'^[A-Za-z0-9][A-Za-z0-9 ._-]*$')


def make_zips(folder, old=None):
    """The zips print.json lists; only plain names inside the folder. Returns
    (zips written, their stamps)."""
    old = old or {}
    stamps = {}
    path = os.path.join(folder, 'print.json')
    if not os.path.isfile(path):
        return 0, stamps
    with open(path, encoding='utf-8') as f:
        zips = json.load(f).get('zips') or []
    made = 0
    for z in zips:
        name, files = z.get('name', ''), z.get('files') or []
        if not SAFE_NAME.match(name) or not name.endswith('.zip') or not files:
            continue
        pairs = [(src, inside) for src, inside in files
                 if SAFE_NAME.match(src) and SAFE_NAME.match(inside)]
        srcs = [os.path.join(folder, src) for src, _ in pairs]
        if len(pairs) != len(files) or not all(os.path.isfile(p) for p in srcs):
            continue
        dst = os.path.join(folder, name)
        key = hashlib.sha256((digest_files(srcs) + '|'.join(i for _, i in pairs)).encode()).hexdigest()
        stamps[name] = key
        if old.get(name) == key and os.path.exists(dst):
            continue
        tmp = dst + '.tmp'
        with zipfile.ZipFile(tmp, 'w', zipfile.ZIP_STORED) as out:
            for (src, inside), p in zip(pairs, srcs):
                out.write(p, inside)
        os.replace(tmp, dst)
        made += 1
    return made, stamps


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


def digest_files(paths):
    """One hash over the names and bytes of PATHS."""
    h = hashlib.sha256()
    for p in sorted(paths):
        h.update(os.path.basename(p).encode() + b'\0')
        with open(p, 'rb') as f:
            h.update(f.read())
        h.update(b'\0')
    return h.hexdigest()


def folder_files(folder, exts=None):
    if not os.path.isdir(folder):
        return []
    return [os.path.join(folder, n) for n in os.listdir(folder)
            if os.path.isfile(os.path.join(folder, n)) and (not exts or n.lower().endswith(exts))]


EXTRA_NAME = re.compile(r'^extra-pages/[A-Za-z0-9_-]+\.pdf$')


def extra_pages_for(folder, names):
    """The extra-page PDFs for one calendar that exist in FOLDER/extra-pages/; plain names only."""
    if not names or not isinstance(names, list) or pypdf is None:
        return []
    found = []
    for n in names:
        if not isinstance(n, str) or not EXTRA_NAME.match(n):
            print(f'extra page skipped (not a plain name): {n!r}')
            continue
        path = os.path.join(folder, *n.split('/'))
        if os.path.isfile(path):
            found.append(path)
        else:
            print(f'extra page not found yet: {n}')
    return found


def append_pages(out, pages):
    """Every page of each PDF in PAGES, added after OUT's own page(s). A PDF that won't open is skipped."""
    writer = pypdf.PdfWriter()
    writer.append(out)
    for p in pages:
        try:
            writer.append(p)
        except Exception as err:  # noqa: BLE001 - one bad file must not stop the rest
            print(f'extra page skipped ({os.path.basename(p)}: {err})')
    tmp = out + '.tmp'
    with open(tmp, 'wb') as f:
        writer.write(f)
    os.replace(tmp, out)


FONTS = digest_files(folder_files(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'fonts'), ('.ttf', '.otf')))
STAMPS = 'render-stamps.json'


def main(dirs):
    made = 0
    for folder in dirs:
        fetch = fetcher_for(folder)
        art = digest_files(folder_files(os.path.join(folder, 'backgrounds')))
        stamp_path = os.path.join(folder, STAMPS)
        try:
            with open(stamp_path, encoding='utf-8') as f:
                old = json.load(f)
        except (OSError, ValueError):
            old = {}
        new = {}
        # Rebuild Printed Schedules Now puts a new token in print.json, which
        # redraws every picture even when no SVG changed.
        try:
            with open(os.path.join(folder, 'print.json'), encoding='utf-8') as f:
                manifest = json.load(f)
            redraw = str(manifest.get('renderAll') or '')
            extras = manifest.get('extraPages') or {}
            if not isinstance(extras, dict):
                extras = {}
        except (OSError, ValueError, AttributeError):
            redraw = ''
            extras = {}
        for name in sorted(os.listdir(folder)):
            if not name.endswith('.svg'):
                continue
            src = os.path.abspath(os.path.join(folder, name))
            base = src[:-4]
            # Overlays carry no background, so new art doesn't redraw them.
            extra = '' if name.endswith('-overlay.svg') else art
            key = hashlib.sha256((digest_files([src]) + extra + FONTS + (('redraw:' + redraw) if redraw else '')).encode()).hexdigest()
            pages = extra_pages_for(folder, extras.get(name))
            for ext in ('.png', '.pdf'):
                out = base + ext
                # The PDF's own key also covers its extra pages, so adding,
                # changing or removing one redraws that PDF (and not the picture).
                k = key if ext == '.png' else (hashlib.sha256((key + '|extra:' + digest_files(pages)).encode()).hexdigest() if pages else key)
                if old.get(name + ext) == k and os.path.exists(out):
                    new[name + ext] = k
                    continue
                if ext == '.png':
                    scale = 1 if SOCIAL.match(name) else 2
                    cairosvg.surface.PNGSurface.convert(url=src, write_to=out, scale=scale, url_fetcher=fetch)
                else:
                    # 96 px per inch, so a 1056x816 SVG is an 11x8.5 in page.
                    cairosvg.surface.PDFSurface.convert(url=src, write_to=out, dpi=96, url_fetcher=fetch)
                    if pages:
                        append_pages(out, pages)
                new[name + ext] = k
                made += 1
        z, zstamps = make_zips(folder, old)
        made += z
        new.update(zstamps)
        if new != old:
            with open(stamp_path, 'w', encoding='utf-8') as f:
                json.dump(new, f, indent=0, sort_keys=True)
    print(f'rendered {made} files')


if __name__ == '__main__':
    main(sys.argv[1:] or ['.'])
