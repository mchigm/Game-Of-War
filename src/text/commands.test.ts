import { describe, expect, it } from 'vitest';
import { runCommand, COMMANDS, completeSettingValue, type CommandContext } from './commands.ts';
import { SettingsRegistry, type SettingDef, type SettingValue } from '../settings/registry.ts';

function fakeSettings(): { registry: SettingsRegistry; live: Record<string, SettingValue>; saved: Record<string, SettingValue> } {
  const saved = { 'view.invertX': false, 'items.afterSpecial': 'holster' } as Record<string, SettingValue>;
  const live = { ...saved };
  const defs: SettingDef[] = [
    {
      key: 'view.invertX',
      label: 'view.invertX',
      type: 'boolean',
      get: () => live['view.invertX']!,
      set: (v) => {
        live['view.invertX'] = v === true;
        return live['view.invertX']!;
      },
      reset: () => {
        live['view.invertX'] = saved['view.invertX']!;
      },
    },
    {
      key: 'items.afterSpecial',
      label: 'items.afterSpecial',
      type: 'enum',
      options: ['holster', 'restore'],
      get: () => live['items.afterSpecial']!,
      set: (v) => {
        live['items.afterSpecial'] = v;
        return v;
      },
      reset: () => {
        live['items.afterSpecial'] = saved['items.afterSpecial']!;
      },
    },
    {
      key: 'debug.showCollision',
      label: 'debug.showCollision',
      type: 'boolean',
      get: () => live['debug.showCollision']!,
      set: (v) => {
        live['debug.showCollision'] = v === true;
        return live['debug.showCollision']!;
      },
      reset: () => {
        live['debug.showCollision'] = saved['debug.showCollision']!;
      },
    },
  ];
  return { registry: new SettingsRegistry(defs), live, saved };
}

function mkCtx(overrides: Partial<CommandContext> = {}): { ctx: CommandContext; lines: string[] } {
  const lines: string[] = [];
  const settings = overrides.settings ?? fakeSettings().registry;
  const base: CommandContext = {
    log: (line, _kind) => lines.push(line),
    clearLog: () => {
      lines.push('<cleared>');
    },
    sendChat: () => undefined,
    mode: () => 'local',
    selfPlayerId: () => 0,
    peerRoster: () => [{ playerId: 0, label: 'you' }],
    settings,
  };
  return { ctx: { ...base, ...overrides, settings }, lines };
}

describe('commands', () => {
  it('registers the planned commands and validates raw command lines', () => {
    expect(COMMANDS.map((c) => c.name)).toEqual([
      'help', 'clear', 'echo', 'whoami', 'players', 'settings', 'get', 'set', 'unset', 'reset',
      'cmds', 'about', 'state', 'fps', 'map', 'id', 'diag', 'net', 'hitbox',
    ]);
    const { ctx, lines } = mkCtx();
    runCommand('nonsense', ctx);
    expect(lines[0]).toContain('unknown command "nonsense"');
  });

  it('#help lists commands and explains one', () => {
    const { ctx, lines } = mkCtx();
    runCommand('help', ctx);
    expect(lines.length).toBe(COMMANDS.length);
    const single = mkCtx();
    runCommand('help set', single.ctx);
    expect(single.lines[0]).toContain('#set');
  });

  it('#echo / #whoami / #players / #clear use the context', () => {
    const { ctx, lines } = mkCtx();
    runCommand('echo hi there', ctx);
    expect(lines).toEqual(['hi there']);
    runCommand('whoami', ctx);
    expect(lines[1]).toBe('mode local · player 0');
    runCommand('players', ctx);
    expect(lines[2]).toBe('player 0 · you');
    runCommand('clear', ctx);
    expect(lines[3]).toBe('<cleared>');
  });

  it('#set/#get/#unset/#reset flow through the registry without persisting', () => {
    const settings = fakeSettings();
    const { ctx, lines } = mkCtx({ settings: settings.registry });
    runCommand('set view.invertX true', ctx);
    expect(lines[0]).toContain('view.invertX = true');
    expect(settings.saved['view.invertX']).toBe(false); // not persisted
    expect(settings.live['view.invertX']).toBe(true);
    runCommand('get view.invertX', ctx);
    expect(lines[1]).toBe('view.invertX = true  (session override)');
    runCommand('unset view.invertX', ctx);
    expect(settings.live['view.invertX']).toBe(false);
    runCommand('set items.afterSpecial restore', ctx);
    runCommand('reset', ctx);
    expect(lines[lines.length - 1]).toContain('session settings reset (1');
  });

  it('reports errors for bad keys/values', () => {
    const { ctx, lines } = mkCtx();
    runCommand('set nope 1', ctx);
    expect(lines[0]).toContain('unknown setting');
    runCommand('set view.invertX maybe', ctx);
    expect(lines[1]).toContain('expected true/false');
    runCommand('get', ctx);
    expect(lines[2]).toContain('#get: usage');
  });

  it('completeSettingValue suggests booleans and enum options', () => {
    const settings = fakeSettings();
    expect(completeSettingValue({ settings: settings.registry } as CommandContext, 'view.invertX', 't')).toEqual(['true']);
    expect(completeSettingValue({ settings: settings.registry } as CommandContext, 'items.afterSpecial', '')).toEqual(['holster', 'restore']);
    expect(completeSettingValue({ settings: settings.registry } as CommandContext, 'missing', '')).toEqual([]);
  });

  it('#cmds / #about / #state helpers output without extra hooks', () => {
    const { ctx, lines } = mkCtx();
    runCommand('cmds', ctx);
    expect(lines.length).toBe(COMMANDS.length);
    const about = mkCtx();
    runCommand('about', about.ctx);
    expect(about.lines.join(' ')).toContain('NetInfantryGame');
    const state = mkCtx();
    runCommand('state', state.ctx);
    expect(state.lines[0]).toBe('mode local · player 0');
  });

  it('#fps / #map / #id / #diag report graceful fallback when hooks are absent', () => {
    // No debug hooks → each degrades to a clear "unavailable" notice.
    const fps = mkCtx();
    runCommand('fps', fps.ctx);
    expect(fps.lines[0]).toContain('unavailable');
    const map = mkCtx();
    runCommand('map', map.ctx);
    expect(map.lines[0]).toContain('unavailable');
    const id = mkCtx();
    runCommand('id', id.ctx);
    expect(id.lines[0]).toContain('unavailable');
  });

  it('#fps / #map / #id / #diag use the injected debug hooks when present', () => {
    const ctx = mkCtx({
      fps: () => 60,
      mapId: () => 'demo',
      identity: () => 'abc123',
      sessionInfo: () => ['peers 2', 'host you'],
    }).ctx;
    const lines: string[] = [];
    const hooked: CommandContext = { ...ctx, log: (l) => lines.push(l) };
    runCommand('fps', hooked);
    expect(lines[0]).toBe('fps 60');
    runCommand('map', hooked);
    expect(lines[1]).toBe('map demo');
    runCommand('id', hooked);
    expect(lines[2]).toBe('identity abc123');
    runCommand('diag', hooked);
    expect(lines.slice(3).join(' ')).toContain('mode   local');
    expect(lines.slice(3).join(' ')).toContain('demo');
    expect(lines.slice(3).join(' ')).toContain('abc123');
    runCommand('net', hooked);
    expect(lines.slice(-1)[0]).toContain('host you');
    expect(lines.join(' ')).toContain('peers 2');
  });

  it('#hitbox toggles / sets / reports the debug.showCollision setting', () => {
    const settings = fakeSettings();
    settings.live['debug.showCollision'] = false;
    const { ctx, lines } = mkCtx({ settings: settings.registry });

    runCommand('hitbox', ctx); // no arg → toggle off→on
    expect(settings.live['debug.showCollision']).toBe(true);
    expect(lines[0]).toContain('debug.showCollision = true');

    runCommand('hitbox on', ctx); // explicit on (no-op)
    expect(settings.live['debug.showCollision']).toBe(true);

    runCommand('hitbox off', ctx);
    expect(settings.live['debug.showCollision']).toBe(false);
    expect(lines[2]).toContain('debug.showCollision = false');

    runCommand('hitbox maybe', ctx); // bad arg
    expect(lines[3]).toContain('usage: #hitbox');
  });
});
