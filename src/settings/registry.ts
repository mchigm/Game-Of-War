/**
 * Settings registry for the Text CLI — typed descriptors over the live
 * settings objects, with session-only overrides.
 *
 * `#set` mutates the live objects in memory and records the key as overridden;
 * it never persists. The Settings pane reads the same live objects, so it
 * shows the effective value. `resetAll()` restores every overridden key from
 * the persisted values (the caller wires `reset` to re-load from storage) and
 * is invoked when a new game starts.
 *
 * Pure module (no DOM/timers): the descriptors are injected by the caller so
 * tests can run it with fakes.
 */

export type SettingValue = boolean | number | string;

export type SettingType = 'boolean' | 'number' | 'enum';

export interface SettingDef {
  /** Dotted key, e.g. `view.sensitivity.overall`. */
  key: string;
  label: string;
  type: SettingType;
  /** Enum choices (type = 'enum'). */
  options?: string[];
  /** Clamp range (type = 'number'). */
  min?: number;
  max?: number;
  /** Current effective value (reads the live object). */
  get(): SettingValue;
  /** Apply to the live object; returns the actual (clamped/validated) value. */
  set(value: SettingValue): SettingValue;
  /** Restore this key's persisted value (re-load from storage). */
  reset(): void;
}

export type SetResult = { ok: true; value: SettingValue } | { ok: false; error: string };

export class SettingsRegistry {
  private readonly byKey = new Map<string, SettingDef>();
  private readonly overridden = new Set<string>();

  constructor(defs: SettingDef[]) {
    for (const def of defs) this.byKey.set(def.key, def);
  }

  get defs(): SettingDef[] {
    return [...this.byKey.values()];
  }

  def(key: string): SettingDef | undefined {
    return this.byKey.get(key);
  }

  /** Keys with active session overrides. */
  overriddenKeys(): string[] {
    return [...this.overridden];
  }

  /** Current value of a key (effective, with or without an override). */
  get(key: string): SettingValue | undefined {
    return this.byKey.get(key)?.get();
  }

  /** All keys matching a case-insensitive substring filter. */
  keys(filter = ''): string[] {
    const f = filter.toLowerCase();
    return this.defs
      .map((d) => d.key)
      .filter((k) => k.toLowerCase().includes(f))
      .sort();
  }

  /** Parse a raw CLI value for a def. */
  parseValue(def: SettingDef, raw: string): { ok: true; value: SettingValue } | { ok: false; error: string } {
    switch (def.type) {
      case 'boolean': {
        const v = raw.trim().toLowerCase();
        if (v === 'true' || v === '1' || v === 'on' || v === 'yes') return { ok: true, value: true };
        if (v === 'false' || v === '0' || v === 'off' || v === 'no') return { ok: true, value: false };
        return { ok: false, error: `expected true/false (got "${raw}")` };
      }
      case 'number': {
        const n = Number(raw);
        if (!Number.isFinite(n)) return { ok: false, error: `expected a number (got "${raw}")` };
        return { ok: true, value: n };
      }
      case 'enum': {
        const v = raw.trim().toLowerCase();
        if (!def.options?.includes(v)) return { ok: false, error: `expected one of ${def.options?.join('/')} (got "${raw}")` };
        return { ok: true, value: v };
      }
    }
  }

  /** Apply a session-only override; never persists. */
  set(key: string, raw: string): SetResult {
    const def = this.byKey.get(key);
    if (!def) return { ok: false, error: `unknown setting "${key}" — try #settings` };
    const parsed = this.parseValue(def, raw);
    if (!parsed.ok) return { ok: false, error: parsed.error };
    const value = def.set(parsed.value);
    this.overridden.add(key);
    return { ok: true, value };
  }

  /** Drop the override on one key and restore its persisted value. */
  unset(key: string): { ok: boolean; error?: string } {
    const def = this.byKey.get(key);
    if (!def) return { ok: false, error: `unknown setting "${key}"` };
    def.reset();
    this.overridden.delete(key);
    return { ok: true };
  }

  /** Restore every overridden key from persisted values. */
  resetAll(): number {
    const count = this.overridden.size;
    for (const key of this.overridden) this.byKey.get(key)?.reset();
    this.overridden.clear();
    return count;
  }
}
