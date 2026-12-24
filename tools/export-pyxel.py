#!/usr/bin/env python
"""Exports Pyxel chiptune assets to WAV for the browser game.

Renders the pickup SFX and a background music loop to public/assets/audio/,
and saves the definitions into assets-src/pyxel/netinfantry.pyxres so you can
open them in the Pyxel editor (`pyxel edit`) and iterate.

Run via `pnpm assets` (or: conda run -n netinfantry-pyxel python tools/export-pyxel.py).
"""
import os
import sys

import pyxel

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
AUDIO_OUT = os.path.join(ROOT, "public", "assets", "audio")
PYXRES_OUT = os.path.join(ROOT, "assets-src", "pyxel")

os.makedirs(AUDIO_OUT, exist_ok=True)
os.makedirs(PYXRES_OUT, exist_ok=True)

# Headless init is enough to render WAVs (no window).
pyxel.init(64, 64, headless=True)

# 0: pickup SFX — quick ascending arpeggio.
pyxel.sounds[0].set("c2e2g2c3", "tttt", "7777", "nnnn", 8)

# 1: bass loop. 2: melody loop.
pyxel.sounds[1].set("c1g1c1g1", "ssss", "5544", "nnnn", 8)
pyxel.sounds[2].set("e2r g2r a2r b2r", "tttt", "6655", "nnnn", 8)

# Music 0: bass on channel 0, melody on channel 1.
pyxel.musics[0].set([1], [2])

# Save the editable resource file for `pyxel edit assets-src/pyxel/netinfantry.pyxres`.
pyxel.save(os.path.join(PYXRES_OUT, "netinfantry.pyxres"))

# Render WAVs for the browser game.
pyxel.sounds[0].save(os.path.join(AUDIO_OUT, "pickup.wav"), 0.6)
pyxel.musics[0].save(os.path.join(AUDIO_OUT, "music.wav"), 8.0)

print("wrote public/assets/audio/pickup.wav + music.wav")
print("wrote assets-src/pyxel/netinfantry.pyxres")
sys.exit(0)
