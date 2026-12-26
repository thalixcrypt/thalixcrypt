# SPDX-License-Identifier: AGPL-3.0-only
# © 2026 thalixcrypt
# Countdown-Töne der Alarmanlage (19.12., Entwurf docs/entwuerfe/alarm-modi.png): gleicher schnarrender Digital-Ton wie ein.wav,
# nahtlos wiederholbar (das Add-on spielt sie in Schleife, bis die Zeit um ist).
# tick.wav = Zeit zum Rausgehen: ein kurzer Piep pro 1,5 s; tickfast.wav = Zeit zum Ausschalten beim Heimkommen: Doppel-Piep alle 0,5 s.
# Aufruf: python3 make-ticks.py && afconvert -f m4af -d aac tick.wav tick.m4a && afconvert -f m4af -d aac tickfast.wav tickfast.m4a
import importlib.util, os
HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('ms', os.path.join(HERE, 'make-sounds.py'))
ms = importlib.util.module_from_spec(spec)
src = open(os.path.join(HERE, 'make-sounds.py')).read().split('\nif __name__')[0]
exec(compile(src.split('\nsave(')[0], 'make-sounds.py', 'exec'), ms.__dict__)

tick = []
for _ in range(4):
    tick += ms.beep(0.12, 1500, 0.4) + ms.silence(1.38)
fast = []
for _ in range(12):
    fast += ms.beep(0.09, 1800, 0.45) + ms.silence(0.07) + ms.beep(0.09, 1800, 0.45) + ms.silence(0.25)
ms.save('tick.wav', tick)
ms.save('tickfast.wav', fast)
