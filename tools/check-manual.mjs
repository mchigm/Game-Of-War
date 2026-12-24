// Developer-manual freshness check.
//
// Warns (or, with MANUAL_STRICT=1, blocks) when a commit changes code/config
// but does not update the developer manual. Wired as a pre-commit hook via
// `simple-git-hooks` (see package.json), and runnable manually:
//
//   pnpm check:manual                    # check the currently staged files
//   node tools/check-manual.mjs --files src/sim/world.ts
//
// Exit 0 = ok (or a warning). Exit 1 = stale manual (strict mode).
import { execFileSync } from 'node:child_process';

// Files/dirs that count as "the manual/docs were updated".
const DOC_GLOBS = [/^docs\//, /^README\.md$/, /^AUTHORING\.md$/, /^AGENTS\.md$/];

// Everything else that represents a code/asset/config change.
const CODE_GLOBS = [
  /^src\//,
  /^tools\//,
  /^public\//,
  /^design\//,
  /^assets-src\//,
  /^pyxel-prototype\//,
  /^infra\//,
  /\.html$/,
  /^package\.json$/,
  /^pnpm-lock\.yaml$/,
  /^tsconfig\.json$/,
  /^vite\.config\.ts$/,
];

function changedFiles() {
  const index = process.argv.indexOf('--files');
  if (index !== -1) {
    return process.argv.slice(index + 1).filter((a) => !a.startsWith('--'));
  }
  try {
    return execFileSync('git', ['diff', '--cached', '--name-only'], { encoding: 'utf8' })
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

const changed = changedFiles();
const codeChanged = changed.some((f) => CODE_GLOBS.some((r) => r.test(f)));
const docsChanged = changed.some((f) => DOC_GLOBS.some((r) => r.test(f)));

if (codeChanged && !docsChanged) {
  const message =
    'Code changed without a developer-manual update — update docs/manual/ (or README/AGENTS/AUTHORING) and re-commit.';
  if (process.env.MANUAL_STRICT === '1') {
    console.error(`\x1b[31m✗ ${message}\x1b[0m`);
    process.exit(1);
  }
  console.warn(`\x1b[33m⚠ ${message}\x1b[0m`);
}

process.exit(0);
