# SPDX-License-Identifier: AGPL-3.0-only
# © 2026 thalixcrypt
# Erzeugt die Alarmanlagen-Töne (17.11., User-Wahl aus varianten/: „an-4-digital-mittel“ + „aus-digital-1s“):
# ein.wav (Beep Beep Beep, schnarrender Digital-Ton 1,5 kHz), aus.wav (gleicher Ton, ein Beeep 1 s),
# alarm.wav (Polizeisirene USA: Wail + Yelp, nahtlos wiederholbar). Nur Python-Standard, selbst erzeugt = keine Rechte-Fragen.
# Aufruf: python3 make-sounds.py  → Dateien neben diesem Skript. Die abgenommenen ein/aus.wav stammen 1:1 aus varianten/an3.py
# (dieses Skript erzeugt sie bis auf wenige ms Ein-/Ausblendung gleich).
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


def beep(secs, hz, vol=0.45):
    # Sägezahn = schnarrender Digital-Piepser wie die alte Alarmanlage des Users
    n = int(secs * RATE)
    return [vol * env(i, n, 0.006) * (2 * ((hz * i / RATE) % 1) - 1) for i in range(n)]


def silence(secs):
    return [0.0] * int(secs * RATE)


def siren(freq_at, secs, vol=0.85):
    # Phasen-stetig, mehrere Obertöne für den typischen „blechernen“ Sirenen-Klang
    n = int(secs * RATE)
    out, ph = [], 0.0
    for i in range(n):
        ph += 2 * math.pi * freq_at(i / RATE) / RATE
        s = math.sin(ph) + 0.45 * math.sin(2 * ph) + 0.25 * math.sin(3 * ph) + 0.12 * math.sin(5 * ph)
        out.append(vol * s / 1.82)
    return out


def wail(t):  # langsam rauf und runter, 650–1500 Hz, 5 s pro Runde
    p = (t % 5.0) / 5.0
    x = p * 2 if p < 0.5 else (1 - p) * 2
    return 650 + 850 * (0.5 - 0.5 * math.cos(math.pi * x))


def yelp(t):  # schnell rauf und runter, 0,3 s pro Runde
    p = (t % 0.3) / 0.3
    x = p * 2 if p < 0.5 else (1 - p) * 2
    return 700 + 800 * x


def save(name, samples):
    with wave.open(os.path.join(HERE, name), 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes(b''.join(struct.pack('<h', int(max(-1, min(1, s)) * 32767)) for s in samples))


b = beep(0.37, 1500)
LEAD = silence(2.0)  # User 18.11.: erster Beep wurde verschluckt – Radio ist bis PLAYING stumm, darum 2 s Stille vorweg
save('ein.wav', LEAD + b + silence(0.19) + b + silence(0.19) + b + silence(0.3))
save('aus.wav', LEAD + beep(1.8, 1500) + silence(0.3))  # User 18.11.: Aus-Beep etwas länger (1 s → 1,8 s)
alarm = siren(wail, 10.0) + siren(yelp, 6.0)
fade = int(0.02 * RATE)  # weiche Kanten, damit es beim Wiederholen nicht knackt
for i in range(fade):
    alarm[i] *= i / fade
    alarm[-1 - i] *= i / fade
save('alarm.wav', alarm)
print('fertig')
