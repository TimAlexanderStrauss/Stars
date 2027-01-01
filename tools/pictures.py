"""Rastert Motive für „Fernrohr“ und schreibt alle brauchbaren Bilder in eine Datei.
Welche davon ins Spiel kommen, entscheidet tools/pick-pictures.mjs nach dem Aufwand.

Quellen (npm): emoji-datasource-google (Bilder aus Noto Emoji, Google, Apache-Lizenz 2.0)
und emojibase-data (deutsche Namen, MIT). Beide Pakete entpacken und aufrufen:

    python3 tools/pictures.py <emoji-datasource-google> <emojibase-data> <vorschläge.json>
    node tools/pick-pictures.mjs <vorschläge.json>

Jedes Bild wird auf 8×8 bis 15×15 Felder verkleinert. Dunkle und kräftige Flächen
werden gefüllt, helle bleiben leer. Mit anderer Grenze zwischen hell und dunkel wird aus
demselben Motiv ein anderes, leichteres oder schwereres Rätsel. Es bleiben nur Bilder, die sich Zeile für Zeile
und Spalte für Spalte ohne Raten lösen lassen.
"""
import json
import random
import sys
from concurrent.futures import ProcessPoolExecutor
from functools import lru_cache
from pathlib import Path

import numpy as np
from PIL import Image

LEVELS = {'leicht': 8, 'mittel': 10, 'schwer': 12, 'experte': 15}
CATEGORIES = {'Animals & Nature', 'Food & Drink', 'Travel & Places', 'Objects', 'Activities', 'Smileys & Emotion'}
SKIP = {'time', 'place-map', 'emotion', 'mail', 'sound'}
B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'


def raster(path, n, size):
    """Farbe und Deckung je Feld; das Motiv ist höchstens size Felder groß."""
    a = np.asarray(Image.open(path).convert('RGBA')).astype(float)
    solid = a[..., 3] > 100
    if solid.sum() < 300:
        return None
    ys, xs = np.where(solid)
    y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    h, w = y1 - y0, x1 - x0
    rows, cols = max(1, round(size * h / max(h, w))), max(1, round(size * w / max(h, w)))
    top, left = (n - rows + 1) // 2, (n - cols) // 2
    color, cover = np.zeros((n, n, 3)), np.zeros((n, n))
    for r in range(rows):
        for c in range(cols):
            ya, yb = round(y0 + h * r / rows), round(y0 + h * (r + 1) / rows)
            xa, xb = round(x0 + w * c / cols), round(x0 + w * (c + 1) / cols)
            part = a[ya:max(ya + 1, yb), xa:max(xa + 1, xb)].reshape(-1, 4)
            cover[r + top, c + left] = part[:, 3].mean() / 255
            seen = part[part[:, 3] > 100][:, :3]
            if len(seen):
                color[r + top, c + left] = np.median(seen, axis=0)
    return cover > 0.5, color


def runs(line):
    out, k = [], 0
    for x in [*line, False]:
        if x:
            k += 1
        elif k:
            out.append(k)
            k = 0
    return tuple(out)


@lru_cache(maxsize=400000)
def patterns(clue, n):
    if not clue:
        return [0]
    k, rest = clue[0], clue[1:]
    out = []
    for s in range(n - sum(rest) - len(rest) - k + 1):
        block = ((1 << k) - 1) << s
        out += [block | (p << (s + k + 1)) for p in patterns(rest, n - s - k - 1)] if rest else [block]
    return out


def solve(grid):
    """Anzahl der Durchgänge, 0 falls das Bild so nicht lösbar ist."""
    n, full = len(grid), (1 << len(grid)) - 1
    lines = [[patterns(runs(line), n) for line in g] for g in (grid, grid.T)]
    known = [[[0, 0] for _ in range(n)] for _ in range(2)]
    for turn in range(1, 99):
        changed = False
        for axis in (0, 1):
            for i in range(n):
                on, off = known[axis][i]
                lines[axis][i] = fits = [p for p in lines[axis][i] if p & on == on and not p & off]
                a, o = full, 0
                for p in fits:
                    a &= p
                    o |= p
                if (a, full & ~o) == (on, off):
                    continue
                changed = True
                known[axis][i] = [a, full & ~o]
                for j in range(n):
                    if a >> j & 1:
                        known[1 - axis][j][0] |= 1 << i
                    if not o >> j & 1:
                        known[1 - axis][j][1] |= 1 << i
        if all(on | off == full for on, off in known[0]):
            return turn
        if not changed:
            return 0
    return 0


def variants(path, level):
    """Alle lösbaren Rätsel aus einem Motiv, die ansehnlichsten zuerst."""
    n = LEVELS[level]
    found, tried = [], set()
    for size in (n, n - 1):
        made = raster(path, n, size)
        if made is None:
            return []
        inside, color = made
        gray = color @ np.array([0.299, 0.587, 0.114])
        # Was zählt als dunkel? Nach Helligkeit, schwächstem Farbkanal oder je einem einzelnen Kanal
        for light in (gray, color.min(-1), color[..., 0], color[..., 1], color[..., 2]):
            for limit in [*range(30, 256, 3), 999]:
                grid = inside & (light < limit)
                key = grid.tobytes()
                if key in tried or not 0.3 <= grid.mean() <= 0.78:
                    continue
                tried.add(key)
                if min(grid.any(0).sum(), grid.any(1).sum()) < n * 0.6 or not solve(grid):
                    continue
                across = (grid[:, 1:] != grid[:, :-1])[inside[:, 1:] & inside[:, :-1]].sum()
                down = (grid[1:] != grid[:-1])[inside[1:] & inside[:-1]].sum()
                detail = min((across + down) / inside.sum(), 0.6) - 0.5 * abs(grid.sum() / inside.sum() - 0.72)
                found.append(dict(detail=round(float(detail), 3), code=encode(grid, inside, color)))
    return sorted(found, key=lambda v: -v['detail'])


def encode(grid, inside, color):
    """Palette (Anzahl, je Farbe vier Zeichen), dann je Feld ein Zeichen: gefüllt·32 + Farbe."""
    n = len(grid)
    row = Image.fromarray(color[inside].astype('uint8')[None])
    few = row.quantize(12, method=Image.MEDIANCUT, dither=Image.NONE)
    index = np.asarray(few)[0]
    palette = np.array(few.getpalette()[: 3 * (index.max() + 1)]).reshape(-1, 3)
    cells = np.zeros((n, n), int)
    cells[inside] = index + 1
    out = B64[len(palette)]
    for r, g, b in palette:
        rgb = int(r) << 16 | int(g) << 8 | int(b)
        out += ''.join(B64[rgb >> s & 63] for s in (18, 12, 6, 0))
    return out + ''.join(B64[32 * int(f) + int(c)] for f, c in zip(grid.ravel(), cells.ravel()))


def work(job):
    path, label, sub = job
    return [dict(v, level=level, label=label, sub=sub, file=path.name) for level in LEVELS for v in variants(path, level)]


def main(images, names, target):
    german = {x['hexcode']: x['label'] for x in json.loads((names / 'de/data.json').read_text())}
    jobs = []
    for x in json.loads((images / 'emoji.json').read_text()):
        label = german.get(x['unified']) or german.get(x['unified'].replace('-FE0F', ''))
        if x['category'] in CATEGORIES and x['subcategory'] not in SKIP and label:
            jobs.append((images / 'img/google/64' / x['image'], label, x['subcategory']))
    random.Random(7).shuffle(jobs)
    with ProcessPoolExecutor() as pool:
        found = [v for list_ in pool.map(work, jobs, chunksize=8) for v in list_]
    target.write_text(json.dumps(found, ensure_ascii=False))
    print(len(jobs), 'Motive,', len(found), 'Rätsel')


if __name__ == '__main__':
    main(*map(Path, sys.argv[1:4]))
