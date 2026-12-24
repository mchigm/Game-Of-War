#!/usr/bin/env python
"""Compact a Pyxel .pyxres by reusing repeated sound content.

Two modes (the second is opt-in):

1. Exact dedup (default, safe — zero musical change):
   - Find sound slots whose notes/tones/volumes/effects/speed are identical.
   - Keep the first (canonical) copy, rewrite every music sequence to point
     at it, and clear the duplicate slots.

2. Phrase splitting (--split, restructures the music tracks):
   - Split every music-referenced sound into fixed-length phrases
     (--phrase N notes, default 32) and dedupe those phrases globally.
   - Music tracks are rebuilt as flattened phrase sequences, so shared bars
     become one slot referenced many times.

Pyxel has a hard 64-slot sound bank. If the unique phrase count (plus any
non-music sounds that must be preserved) exceeds 64, the script reports the
per-channel numbers and exits without writing anything.

Only sounds and music tracks are rewritten; images and tilemaps round-trip
untouched.

Run under the netinfantry-pyxel conda env:

    conda run -n netinfantry-pyxel python compact_pyxel.py INPUT.pyxres \
        [--split] [--phrase 32] [-o OUT.pyxres]
"""
import argparse
import os
import sys

import pyxel

NOTE_NAMES = ["c", "c#", "d", "d#", "e", "f", "f#", "g", "g#", "a", "a#", "b"]
TONE_CHARS = {0: "t", 1: "s", 2: "p", 3: "n"}
EFFECT_CHARS = {0: "n", 1: "s", 2: "v", 3: "f"}
MAX_SLOTS = 64


# ---------------------------------------------------------------------------
# Sound content <-> signature
# ---------------------------------------------------------------------------
def signature(sound, start=0, end=None):
    """Content signature of a sound (or a slice of one).

    Control lists are normalized to the slice length first: a 1-element
    constant (e.g. tones=[2]) applies to every note in the slice, and a
    short list is padded with its last value — otherwise slicing a constant
    list produces an empty tuple and two musically identical phrases fail
    to compare equal.
    """
    notes = sound.notes
    if end is None:
        end = len(notes)
    span = end - start

    def seg(values):
        if not values:
            return (0,) * span
        if len(values) == 1:
            return (values[0],) * span
        if len(values) >= end:
            return tuple(values[start:end])
        return tuple(values[start:end]) + (values[-1],) * (span - len(values[start:end]))

    return (tuple(notes[start:end]), seg(sound.tones), seg(sound.volumes),
            seg(sound.effects), sound.speed)


def is_empty(sound):
    return len(sound.notes) == 0


def note_to_mml(value):
    if value < 0:
        return "r"
    return f"{NOTE_NAMES[value % 12]}{value // 12}"


def padded(values, length):
    """Pad a per-note list (or a 1-element constant) to `length`."""
    if not values:
        return [0] * length
    if len(values) == 1:
        return values * length
    if len(values) >= length:
        return list(values[:length])
    return list(values) + [values[-1]] * (length - len(values))


def set_sound(sound, notes, tones, volumes, effects, speed):
    """Write note/control data into a sound slot via the public MML API."""
    n = len(notes)
    sound.set(
        " ".join(note_to_mml(v) for v in notes),
        "".join(TONE_CHARS.get(v, "t") for v in padded(tones, n)),
        "".join(str(v) for v in padded(volumes, n)),
        "".join(EFFECT_CHARS.get(v, "n") for v in padded(effects, n)),
        speed,
    )


def clear_sound(slot):
    pyxel.sounds[slot] = pyxel.Sound()


# ---------------------------------------------------------------------------
# Music helpers
# ---------------------------------------------------------------------------
def music_channels():
    """Yield (music_index, channel_index, seq_list) for every music track."""
    for m in range(len(pyxel.musics)):
        seqs = pyxel.musics[m].seqs
        for ch, seq in enumerate(seqs):
            if seq:
                yield m, ch, seq


def referenced_slots():
    refs = set()
    for _m, _ch, seq in music_channels():
        refs.update(seq)
    return refs


# ---------------------------------------------------------------------------
# Mode 1: exact dedup
# ---------------------------------------------------------------------------
def dedup_sounds():
    """Map duplicate slots to their canonical copy; clear duplicates."""
    canonical = {}
    remap = {}
    cleared = []
    for slot in range(MAX_SLOTS):
        sound = pyxel.sounds[slot]
        if is_empty(sound):
            continue
        sig = signature(sound)
        if sig in canonical:
            remap[slot] = canonical[sig]
            cleared.append((slot, canonical[sig]))
        else:
            canonical[sig] = slot
            remap[slot] = slot
    for slot, _ in cleared:
        clear_sound(slot)
    return remap, cleared


def rewrite_music(remap):
    for m, ch, seq in music_channels():
        pyxel.musics[m].seqs[ch][:] = [remap.get(slot, slot) for slot in seq]


# ---------------------------------------------------------------------------
# Mode 2: phrase splitting
# ---------------------------------------------------------------------------
def split_and_resequence(phrase_len):
    """Split referenced sounds into phrases and rebuild the music tracks."""
    remap, _cleared = dedup_sounds()
    refs = referenced_slots()
    preserved = [i for i in range(MAX_SLOTS)
                 if not is_empty(pyxel.sounds[i]) and i not in refs]

    # READ-ONLY phase: chunk each referenced canonical sound into phrases.
    chunks = {}  # canonical slot -> list of phrase signatures
    for slot in sorted(refs):
        canonical = remap.get(slot, slot)
        if canonical in chunks:
            continue
        sound = pyxel.sounds[canonical]
        length = len(sound.notes)
        pieces = []
        for start in range(0, length, phrase_len):
            end = min(start + phrase_len, length)
            pieces.append(signature(sound, start, end))
        chunks[canonical] = pieces

    # First-appearance order across the music tracks.
    ordered = []
    for _m, _ch, seq in music_channels():
        for slot in seq:
            canonical = remap.get(slot, slot)
            if canonical in chunks and canonical not in ordered:
                ordered.append(canonical)

    # Feasibility FIRST: unique phrases + preserved sounds must fit 64 slots,
    # otherwise allocation below would exhaust the bank mid-way.
    unique_phrase_count = len({sig for canonical in ordered for sig in chunks[canonical]})
    needed = unique_phrase_count + len(preserved)
    if needed > MAX_SLOTS:
        print(
            f"[ABORT] phrase splitting needs {needed} slots "
            f"({unique_phrase_count} unique phrases + {len(preserved)} preserved), "
            f"but Pyxel has only {MAX_SLOTS}."
        )
        print("        Try a larger --phrase, or stick with exact dedup only.")
        return False

    # Assign each unique phrase the lowest free slot.
    phrase_to_slot = {}
    occupied = set(preserved)
    for canonical in ordered:
        for sig in chunks[canonical]:
            if sig in phrase_to_slot:
                continue
            free = next(i for i in range(MAX_SLOTS) if i not in occupied)
            occupied.add(free)
            phrase_to_slot[sig] = free

    # WRITE phase: phrase content into assigned slots; clear the rest.
    for sig, slot in phrase_to_slot.items():
        notes, tones, volumes, effects, speed = sig
        set_sound(pyxel.sounds[slot], notes, tones, volumes, effects, speed)
    for i in range(MAX_SLOTS):
        if i not in occupied:
            clear_sound(i)

    # Rebuild each channel from the precomputed maps (no reads of mutated slots).
    for m, ch, seq in music_channels():
        flat = []
        for slot in seq:
            canonical = remap.get(slot, slot)
            flat.extend(phrase_to_slot[sig] for sig in chunks[canonical])
        pyxel.musics[m].seqs[ch][:] = flat

    return True


# ---------------------------------------------------------------------------
# Report + save
# ---------------------------------------------------------------------------
def used_sound_count():
    return sum(1 for i in range(MAX_SLOTS) if not is_empty(pyxel.sounds[i]))


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("input", help="Input .pyxres file")
    parser.add_argument("-o", "--output", help="Output .pyxres (default: <input>_compact.pyxres)")
    parser.add_argument("--split", action="store_true",
                        help="Split music sounds into reusable phrases (--phrase)")
    parser.add_argument("--phrase", type=int, default=32,
                        help="Phrase length in notes for --split (default 32)")
    args = parser.parse_args()

    path = os.path.abspath(args.input)
    output = args.output or (os.path.splitext(path)[0] + "_compact.pyxres")

    before_bytes = os.path.getsize(path)
    pyxel.init(64, 64, headless=True)
    pyxel.load(path)

    before_sounds = used_sound_count()
    print(f"input : {path} ({before_bytes} bytes, {before_sounds} sounds used)")

    if args.split:
        ok = split_and_resequence(args.phrase)
        if not ok:
            sys.exit(1)
    else:
        remap, cleared = dedup_sounds()
        rewrite_music(remap)
        if cleared:
            for dup, canon in cleared:
                print(f"  dedup: sound {dup} == sound {canon} -> cleared")
        else:
            print("  dedup: no identical sounds found — nothing to reuse.")
            print("  (no changes; not writing an output file)")
            sys.exit(0)

    pyxel.save(output)
    after_bytes = os.path.getsize(output)
    saved = before_bytes - after_bytes
    print(f"output: {output} ({after_bytes} bytes, {used_sound_count()} sounds used)")
    if saved >= 0:
        print(f"saved : {saved} bytes ({saved / before_bytes:.1%})")
    else:
        print(f"note  : output grew by {-saved} bytes (dedup overhead) — "
              f"keep the original if that matters")


if __name__ == "__main__":
    main()
