#!/usr/bin/env python3
"""Patch upstream LDtk source for the web build (idempotent).

1. App.isInAppDir -> false in the browser (no "application directory" concept),
   otherwise saving shows a "save somewhere else" dialog and never writes.
2. page.Editor @:expose("__ldtkEditor") so the editor is reachable from the page
   console (used by the CDP paint/save spike test).

Usage: python3 patch-upstream.py <upstream-path>
"""
import sys

OLD_ISINAPPDIR = (
    "\tpublic inline function isInAppDir(path:String, isFile:Bool) {\n"
    "\t\tif( path==null )\n"
    "\t\t\treturn false;\n"
    "\t\telse {\n"
    "\t\t\tvar fp = isFile ? dn.FilePath.fromFile(path) : dn.FilePath.fromDir(path);\n"
    "\t\t\tfp.useSlashes();\n"
    "\t\t\treturn fp.directory!=null && fp.directory.indexOf( JsTools.getExeDir() )==0;\n"
    "\t\t}\n"
    "\t}\n"
)
NEW_ISINAPPDIR = (
    "\tpublic inline function isInAppDir(path:String, isFile:Bool) {\n"
    "\t\t#if web\n"
    "\t\treturn false; // no \"application directory\" in a browser\n"
    "\t\t#else\n"
    "\t\tif( path==null )\n"
    "\t\t\treturn false;\n"
    "\t\telse {\n"
    "\t\t\tvar fp = isFile ? dn.FilePath.fromFile(path) : dn.FilePath.fromDir(path);\n"
    "\t\t\tfp.useSlashes();\n"
    "\t\t\treturn fp.directory!=null && fp.directory.indexOf( JsTools.getExeDir() )==0;\n"
    "\t\t}\n"
    "\t\t#end\n"
    "\t}\n"
)

OLD_EDITOR = "package page;\n\nclass Editor extends Page {\n"
NEW_EDITOR = "package page;\n\n#if js\n@:expose(\"__ldtkEditor\")\n#end\nclass Editor extends Page {\n"

TARGETS = [
    ('src/electron.renderer/App.hx', OLD_ISINAPPDIR, NEW_ISINAPPDIR),
    ('src/electron.renderer/page/Editor.hx', OLD_EDITOR, NEW_EDITOR),
]


def main() -> int:
    if len(sys.argv) < 2:
        print("usage: patch-upstream.py <upstream-path>", file=sys.stderr)
        return 1
    base = sys.argv[1].rstrip('/')
    for rel, old, new in TARGETS:
        path = f"{base}/{rel}"
        with open(path, 'r', encoding='utf-8') as f:
            src = f.read()
        if new in src:
            print(f"already patched: {rel}")
            continue
        if old not in src:
            print(f"pattern not found in {rel} (unexpected version)", file=sys.stderr)
            return 2
        src = src.replace(old, new, 1)
        with open(path, 'w', encoding='utf-8') as f:
            f.write(src)
        print(f"patched: {rel}")
    return 0


if __name__ == '__main__':
    sys.exit(main())
