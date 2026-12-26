#!/usr/bin/env python3
"""Patch the `format` haxelib's Deflate to use pako (zlib) on JS.

haxe.zip.Compress (zlib deflate) is not implemented on the JS target, which breaks
PNG *encoding* (hxd.Pixels.toPNG -> format.png.Writer -> format.tools.Deflate) used
by the tileset-panel thumbnails. This inserts a `#if js` branch that calls the
browser pako.deflate instead. Idempotent.

Usage: python3 patch-formatlib.py <format-lib-path>   (e.g. from `haxelib path format`)
"""
import sys

TARGET = 'format/tools/Deflate.hx'

OLD = (
    "\tpublic static function run( b : haxe.io.Bytes, ?level = 9 ) : haxe.io.Bytes {\n"
    "\t\t#if (haxe_ver >= 3.2)\n"
    "\n"
    "\t\treturn haxe.zip.Compress.run(b,level);\n"
)
NEW = (
    "\tpublic static function run( b : haxe.io.Bytes, ?level = 9 ) : haxe.io.Bytes {\n"
    "\t\t#if js\n"
    "\t\tvar out : js.lib.Uint8Array = js.Syntax.code(\"pako.deflate({0})\", b.getData());\n"
    "\t\treturn haxe.io.Bytes.ofData(out.buffer);\n"
    "\t\t#elseif (haxe_ver >= 3.2)\n"
    "\n"
    "\t\treturn haxe.zip.Compress.run(b,level);\n"
)


def main() -> int:
    if len(sys.argv) < 2:
        print("usage: patch-formatlib.py <format-lib-path>", file=sys.stderr)
        return 1
    base = sys.argv[1].rstrip('/')
    path = f"{base}/{TARGET}"
    with open(path, 'r', encoding='utf-8') as f:
        src = f.read()
    if 'pako.deflate' in src:
        print(f"already patched: {path}")
        return 0
    if OLD not in src:
        print(f"pattern not found in {path} (already patched or unexpected version)", file=sys.stderr)
        return 2
    src = src.replace(OLD, NEW, 1)
    with open(path, 'w', encoding='utf-8') as f:
        f.write(src)
    print(f"patched: {path}")
    return 0


if __name__ == '__main__':
    sys.exit(main())
