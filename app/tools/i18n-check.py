#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-only
# Copyright (C) 2026 Djordje Pavlovic
# Prüfung (0.55): Welche t('…')-Texte haben noch keine englische Fassung? Und wo steht deutscher Text
# ohne t() in der Anzeige (JSX-Text oder title=/label=)? Nur Hinweise – Nachrichten an andere bleiben absichtlich deutsch.
#   python3 tools/i18n-check.py
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
en = json.loads(re.search(r'/\*JSON\*/(.*)/\*END\*/', (ROOT / 'src/lib/i18n.en.ts').read_text(), re.S).group(1))
uk = json.loads(re.search(r'/\*JSON\*/(.*)/\*END\*/', (ROOT / 'src/lib/i18n.uk.ts').read_text(), re.S).group(1))  # 0.101
lit = r"'((?:[^'\\]|\\.)*)'"
missing, raw = {}, []
GERMAN = re.compile(r'[äöüÄÖÜß]|\b(und|nicht|oder|der|die|das|ein|eine|mit|für|Nachricht|Chat|löschen|Abbrechen|Speichern|Kontakt)\b')
for f in sorted((ROOT / 'src').rglob('*.ts*')):
    if f.name.startswith('i18n') or '/legal/' in str(f):
        continue
    s = f.read_text()
    rel = f.relative_to(ROOT)
    for m in re.finditer(r'\bt\(\s*' + lit, s):
        k = m.group(1).replace("\\'", "'").replace('\\n', '\n').replace('\\\\', '\\')
        if k not in en or k not in uk:
            missing.setdefault(k, str(rel) + ('' if k in en else ' [en]') + ('' if k in uk else ' [uk]'))
    for n, line in enumerate(s.splitlines(), 1):
        for m in re.finditer(r'>([^<>{}]*[A-Za-zÄÖÜäöü][^<>{}]*)<', line):
            txt = m.group(1).strip()
            if txt and GERMAN.search(txt) and '=>' not in txt and '&&' not in txt:
                raw.append(f'{rel}:{n}  >{txt}<')
        # 24.10.: deutscher Text neben {…} im selben Text-Element (>möchte mit dir schreiben · {zeit}<) und in `…`-Vorlagen
        for m in re.finditer(r'(?:^|>|\})\s*([A-Za-zÄÖÜäöü][^<>{}`\'"]*?[äöüÄÖÜß][^<>{}`\'"]*?)\s*(?:\{|<|$)', line):
            txt = m.group(1).strip()
            code = line.split('//')[0]
            if str(rel).endswith('.tsx') and ' ' in txt and txt in code and not line.lstrip().startswith(('*', '/*')) and ('<Text' in line or line.strip().startswith(txt[:6])):
                raw.append(f'{rel}:{n}  ~{txt}')
        for m in re.finditer(r'`([^`]*[äöüÄÖÜß][^`]*)`', line.split('//')[0]):
            if str(rel).endswith('.tsx') and 'console' not in line and 'Error(' not in line:
                raw.append(f'{rel}:{n}  `{m.group(1)}`')
        # feste Texte in JSX-Eigenschaften mit "…" (21.10.: emptyText="Noch keine Chats …" war durchgerutscht)
        for m in re.finditer(r'\b([a-zA-Z]+)="([^"]*[A-Za-zÄÖÜäöü][^"]*)"', line):
            if ' ' in m.group(2) and GERMAN.search(m.group(2)):
                raw.append(f'{rel}:{n}  {m.group(1)}="{m.group(2)}"')
        for m in re.finditer(r'\b(title|label|placeholder|accessibilityLabel|text|message|emptyText|badge|statusLabel|lastMessage|subtitle|hint)[=:]\s*' + lit, line):
            if GERMAN.search(m.group(2)):
                raw.append(f'{rel}:{n}  {m.group(1)}={m.group(2)!r}')
print(f'{len(missing)} t()-Texte ohne Englisch:')
for k, f in missing.items():
    print(f'  {f}: {k}')
print(f'{len(raw)} mögliche Texte ohne t():')
for r in raw:
    print('  ' + r)
