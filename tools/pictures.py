"""Rastert Motive für „Fernrohr“ und schreibt js/games/picture-pool.js.

Quellen (npm): emoji-datasource-google (Bilder aus Noto Emoji, Google, Apache-Lizenz 2.0)
und emojibase-data (deutsche Namen, MIT). Beide Pakete entpacken und aufrufen:

    python3 tools/pictures.py <emoji-datasource-google> <emojibase-data>

Jedes Bild wird auf 8×8 bis 15×15 Felder verkleinert. Dunkle und kräftige Flächen
werden gefüllt, helle bleiben leer. Es bleiben nur Bilder, die sich Zeile für Zeile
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
PASSES = {'leicht': (2, 4), 'mittel': (2, 6), 'schwer': (3, 9), 'experte': (4, 14)}
PER_LEVEL = 400
CATEGORIES = {'Animals & Nature', 'Food & Drink', 'Travel & Places', 'Objects', 'Activities', 'Smileys & Emotion'}
SKIP = {'time', 'place-map', 'emotion', 'mail', 'sound'}
FEW = {'heart': 5}  # sehr ähnliche Motive
FACES = 4  # je Untergruppe von Gesichtern
B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'


def raster(path, n):
    a = np.asarray(Image.open(path).convert('RGBA')).astype(float)
    solid = a[..., 3] > 100
    if solid.sum() < 300:
        return None
    ys, xs = np.where(solid)
    y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    h, w = y1 - y0, x1 - x0
    rows, cols = max(1, round(n * h / max(h, w))), max(1, round(n * w / max(h, w)))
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


def variant(path, level):
    n = LEVELS[level]
    made = raster(path, n)
    if made is None:
        return None
    inside, color = made
    light = color @ np.array([0.299, 0.587, 0.114])
    best, tried = None, set()
    for limit in [*range(90, 256, 6), 999]:
        grid = inside & (light < limit)
        key = grid.tobytes()
        if key in tried or not 0.3 <= grid.mean() <= 0.78:
            continue
        tried.add(key)
        if min(grid.any(0).sum(), grid.any(1).sum()) < n * 0.6:
            continue
        turns = solve(grid)
        if not PASSES[level][0] <= turns <= PASSES[level][1]:
            continue
        across = (grid[:, 1:] != grid[:, :-1])[inside[:, 1:] & inside[:, :-1]].sum()
        down = (grid[1:] != grid[:-1])[inside[1:] & inside[:-1]].sum()
        detail = min((across + down) / inside.sum(), 0.6) - 0.5 * abs(grid.sum() / inside.sum() - 0.72)
        if best is None or detail > best[0]:
            best = (detail, grid)
    if best is None:
        return None
    # Wie viel geht beim Verkleinern verloren?
    small = Image.fromarray(np.where(inside[..., None], color, 255).astype('uint8')).resize((64, 64), Image.NEAREST)
    im = Image.open(path).convert('RGBA')
    flat = Image.new('RGBA', im.size, 'white')
    flat.alpha_composite(im)
    loss = np.abs(np.asarray(small).astype(float) - np.asarray(flat.convert('RGB').resize((64, 64))).astype(float)).mean()
    return dict(level=level, grid=best[1], inside=inside, color=color, detail=best[0], loss=loss)


def encode(v):
    """Palette (Anzahl, je Farbe vier Zeichen), dann je Feld ein Zeichen: gefüllt·32 + Farbe."""
    n, inside = len(v['grid']), v['inside']
    row = Image.fromarray(v['color'][inside].astype('uint8')[None])
    few = row.quantize(12, method=Image.MEDIANCUT, dither=Image.NONE)
    index = np.asarray(few)[0]
    palette = np.array(few.getpalette()[: 3 * (index.max() + 1)]).reshape(-1, 3)
    cells = np.zeros((n, n), int)
    cells[inside] = index + 1
    out = B64[len(palette)]
    for r, g, b in palette:
        rgb = int(r) << 16 | int(g) << 8 | int(b)
        out += ''.join(B64[rgb >> s & 63] for s in (18, 12, 6, 0))
    return out + ''.join(B64[32 * int(f) + int(c)] for f, c in zip(v['grid'].ravel(), cells.ravel()))


def work(job):
    path, label, sub = job
    return [dict(v, label=label, sub=sub) for v in (variant(path, level) for level in LEVELS) if v]


def main(images, names):
    german = {x['hexcode']: x['label'] for x in json.loads((names / 'de/data.json').read_text())}
    jobs = []
    for x in json.loads((images / 'emoji.json').read_text()):
        label = german.get(x['unified']) or german.get(x['unified'].replace('-FE0F', ''))
        if x['category'] in CATEGORIES and x['subcategory'] not in SKIP and label:
            jobs.append((images / 'img/google/64' / x['image'], label, x['subcategory']))
    random.Random(7).shuffle(jobs)
    with ProcessPoolExecutor() as pool:
        found = list(pool.map(work, jobs, chunksize=8))

    used, chosen = {}, {level: [] for level in LEVELS}
    seen = set()
    for variants in found:
        if not variants:
            continue
        sub = variants[0]['sub']
        cap = FACES if 'face' in sub and sub not in ('cat-face', 'monkey-face') else FEW.get(sub, 999)
        if used.get(sub, 0) >= cap:
            continue
        used[sub] = used.get(sub, 0) + 1
        by = {v['level']: v for v in variants}
        # Jedes Motiv kommt höchstens einmal klein und einmal groß vor.
        for pair in (('leicht', 'mittel'), ('schwer', 'experte')):
            options = [by[l] for l in pair if l in by and by[l]['grid'].tobytes() not in seen]
            if options:
                v = min(options, key=lambda v: (len(chosen[v['level']]), v['loss']))
                seen.add(v['grid'].tobytes())
                chosen[v['level']].append(v)
    out = ['// Erzeugt mit tools/pictures.py. Motive aus Noto Emoji (Google, Apache-Lizenz 2.0), stark verkleinert.', 'export default {']
    for level, list_ in chosen.items():
        list_ = list_[:PER_LEVEL]
        random.Random(11).shuffle(list_)
        out.append(f'  {level}: [')
        out += [f"    {json.dumps(v['label'] + '|' + encode(v), ensure_ascii=False)}," for v in list_]
        out.append('  ],')
        print(level, len(list_))
    out.append('};\n')
    Path(__file__).parent.parent.joinpath('js/games/picture-pool.js').write_text('\n'.join(out))


if __name__ == '__main__':
    main(Path(sys.argv[1]), Path(sys.argv[2]))
