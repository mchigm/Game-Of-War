import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = fileURLToPath(new URL('..', import.meta.url));

describe('developer-manual freshness mechanic', () => {
  it('is wired as a pre-commit hook', () => {
    const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as Record<string, unknown>;
    const hook = (pkg['simple-git-hooks'] as Record<string, string> | undefined)?.['pre-commit'];
    expect(hook).toContain('check-manual');
    expect((pkg.scripts as Record<string, string>)['check:manual']).toBeTruthy();
    expect(existsSync(join(root, 'tools', 'check-manual.mjs'))).toBe(true);
  });
});
