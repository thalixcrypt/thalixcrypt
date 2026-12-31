# SPDX-License-Identifier: AGPL-3.0-only
# © 2026 thalixcrypt
# Erzeugt die Notfall-Töne für Rauch/Feuer und Wasser (22.12.2026, User: „Alarme Wasser und Rauch über die Radios im Haus“).
# feuer.wav = Muster wie echte Rauchmelder (T3 nach ISO 8201: 3× 0,5 s Ton / 0,5 s Pause, dann 1,5 s Pause),
#             schriller Piezo-Klang um 3 kHz, 4 Durchgänge = 16 s, nahtlos wiederholbar.
# wasser.wav = deutlich anders als Feuer und Einbruch-Sirene: schnelle fallende Tonpaare („blubb-blubb“), 1,2 kHz → 700 Hz,
#             4 Paare, dann Pause – 12 s, nahtlos wiederholbar.
# Nur Python-Standard, selbst erzeugt = keine Rechte-Fragen. Aufruf: python3 make-notfall.py, danach in m4a umwandeln:
#   afconvert -f m4af -d aac feuer.wav feuer.m4a && afconvert -f m4af -d aac wasser.wav wasser.m4a
import math, os, struct, wave

RATE = 44100
HERE = os.path.dirname(os.path.abspath(__file__))


def env(i, n, fade):
    f = int(fade * RATE)
    if i < f:
        return i / f
    if i > n - f:
        return max(0.0, (n - i) / f)
    return 1.0


def silence(secs):
    return [0.0] * int(secs * RATE)


def piezo(secs, hz, vol=0.8):
    # Rechteck mit leichtem Flattern (±2 %), klingt wie der Piepser eines Rauchmelders
    n = int(secs * RATE)
    out, ph = [], 0.0
    for i in range(n):
        f = hz * (1 + 0.02 * math.sin(2 * math.pi * 9 * i / RATE))
        ph += f / RATE
        s = 1.0 if (ph % 1) < 0.5 else -1.0
        out.append(vol * 0.55 * env(i, n, 0.004) * s)
    return out


def glide(secs, f0, f1, vol=0.75):
    # Sinus mit Obertönen, Frequenz fällt von f0 auf f1 (phasen-stetig)
    n = int(secs * RATE)
    out, ph = [], 0.0
    for i in range(n):
        p = i / n
        f = f0 + (f1 - f0) * p
        ph += 2 * math.pi * f / RATE
        s = math.sin(ph) + 0.4 * math.sin(2 * ph) + 0.15 * math.sin(3 * ph)
        out.append(vol * env(i, n, 0.01) * s / 1.55)
    return out


def save(name, samples):
    with wave.open(os.path.join(HERE, name), 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes(b''.join(struct.pack('<h', int(max(-1, min(1, s)) * 32767)) for s in samples))


t3 = []
for _ in range(3):
    t3 += piezo(0.5, 3000) + silence(0.5)
t3 += silence(1.0)  # zusammen mit der letzten 0,5 s Pause = 1,5 s
save('feuer.wav', t3 * 4)

pair = glide(0.22, 1200, 700) + silence(0.08) + glide(0.22, 1200, 700) + silence(0.35)
water = pair * 4 + silence(0.9)
save('wasser.wav', water * 3)
print('fertig')
