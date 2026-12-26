#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-only
# Copyright (C) 2026 Djordje Pavlovic
# Postleitzahl → Landkreis für die NINA-Warnungen (20.12.).
# Quelle: GeoNames Postal Codes DE (https://download.geonames.org/export/zip/DE.zip), Lizenz CC BY 4.0.
# Aufruf: python3 -I tools/nina-plz.py <pfad/zu/DE.txt>
# Schreibt src/data/ninaPlz.json (App) und ../server/nina-kreise.json (Server: alle Kreise, die er abfragt).
import collections, csv, json, os, re, sys

def clean(n):
    n = re.sub(r'^(Kreisfreie Stadt|Landkreis|Stadtkreis|Kreis) ', '', n)
    n = re.sub(r', (Stadt|kreisfreie Stadt|Landkreis|Freie und Hansestadt|Landeshauptstadt|Wissenschaftsstadt|Universitätsstadt)$', '', n)
    return n.strip()

names = collections.defaultdict(collections.Counter)
plz = collections.defaultdict(dict)  # plz -> {kreis: ort}
for r in csv.reader(open(sys.argv[1], encoding='utf8'), delimiter='\t'):
    p, ort, kname, code = r[1], r[2], r[7], r[8]
    if not (len(code) == 5 and code.isdigit() and len(p) == 5 and p.isdigit()):
        continue
    names[code][clean(kname)] += 1
    plz[p].setdefault(code, ort)

kreise = {c: min(cnt, key=lambda n: (len(n), n)) for c, cnt in sorted(names.items())}
# kompakt: g = Kreis → Postleitzahlen (Komma), m = Postleitzahlen in mehreren Kreisen → „Kreis:Ort|Kreis:Ort“
g = collections.defaultdict(list)
m = {}
for p in sorted(plz):
    ks = plz[p]
    if len(ks) == 1:
        g[next(iter(ks))].append(p)
    else:
        m[p] = '|'.join(f'{k}:{o}' for k, o in sorted(ks.items()))
out = {'g': {k: ','.join(v) for k, v in sorted(g.items())}, 'm': m}
here = os.path.dirname(os.path.abspath(__file__))
json.dump({'src': 'GeoNames (CC BY 4.0)', 'k': kreise, **out}, open(os.path.join(here, '../src/data/ninaPlz.json'), 'w', encoding='utf8'), ensure_ascii=False, separators=(',', ':'))
json.dump(kreise, open(os.path.join(here, '../../server/nina-kreise.json'), 'w', encoding='utf8'), ensure_ascii=False, indent=0)
print(len(kreise), 'Kreise,', len(plz), 'Postleitzahlen')
