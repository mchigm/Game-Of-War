/**
 * Text CLI: command registry + execution.
 *
 * Commands are pure data + a `run(ctx, args)` callback; the context is
 * injected by the host (main.ts) so this module has no DOM/timers and is
 * node-testable. `#…` lines never leave as chat.
 */

import { splitArgs } from './parse.ts';
import type { SettingsRegistry } from '../settings/registry.ts';

export interface PeerInfo {
  /** Player slot (0..9); -1 = spectator. */
  playerId: number;
  label: string;
}

export interface CommandContext {
  /** Append a line to the Text log. */
  log(line: string, kind?: 'out' | 'err' | 'sys'): void;
  /** Clear the Text log. */
  clearLog(): void;
  /** Send chat (used by `#say`-style commands later; plain chat never passes here). */
  sendChat(to: 'all' | number, body: string): void;
  /** Current network mode. */
  mode(): 'local' | 'host' | 'client';
  /** The local player slot (-1 = spectator). */
  selfPlayerId(): number;
  /** Room roster for `#players` and `@` completion. */
  peerRoster(): PeerInfo[];
  /** Settings registry for `#get/#set/#unset/#settings/#reset`. */
  settings: SettingsRegistry;

  // --- optional debug/helper hooks (injected by main.ts when available) ---
  /** Current render FPS (EMA), or undefined when unknown. */
  fps?(): number;
  /** Current map id, or undefined when unknown. */
  mapId?(): string;
  /** Device identity fingerprint (short), or undefined. */
  identity?(): string;
  /** Extra session info lines for `#diag`/`#net` (optional). */
  sessionInfo?(): string[];
}

export interface CommandDef {
  name: string;
  usage: string;
  help: string;
  run(ctx: CommandContext, args: string[]): void;
  /** Argument completions at arg index (0-based); `args` = tokens typed so far. */
  completeArg?(ctx: CommandContext, argIndex: number, prefix: string, args: string[]): string[];
}

const bools = ['true', 'false'];

export const COMMANDS: readonly CommandDef[] = [
  {
    name: 'help',
    usage: 'help [command]',
    help: 'list commands or explain one',
    run(ctx, args) {
      if (args.length > 0) {
        const cmd = findCommand(args[0]!);
        if (!cmd) {
          ctx.log(`unknown command "${args[0]}" — try #help`, 'err');
          return;
        }
        ctx.log(`#${cmd.name} — ${cmd.help}`);
        ctx.log(`usage: #${cmd.usage}`);
        return;
      }
      for (const c of COMMANDS) ctx.log(`#${c.name.padEnd(9)} ${c.help}`);
    },
    completeArg(_ctx, i, prefix) {
      if (i !== 0) return [];
      return COMMANDS.map((c) => c.name).filter((n) => n.startsWith(prefix));
    },
  },
  {
    name: 'clear',
    usage: 'clear',
    help: 'clear the Text log',
    run(ctx) {
      ctx.clearLog();
    },
  },
  {
    name: 'echo',
    usage: 'echo <text…>',
    help: 'echo text back (pipe test)',
    run(ctx, args) {
      ctx.log(args.join(' '));
    },
  },
  {
    name: 'whoami',
    usage: 'whoami',
    help: 'show your mode and player slot',
    run(ctx) {
      ctx.log(`mode ${ctx.mode()} · player ${ctx.selfPlayerId()}`);
    },
  },
  {
    name: 'players',
    usage: 'players',
    help: 'list the room roster (host shows slot↔peer mapping)',
    run(ctx) {
      const roster = ctx.peerRoster();
      if (roster.length === 0) {
        ctx.log('no peers — single-player (local) mode');
        return;
      }
      for (const p of roster) ctx.log(`player ${p.playerId} · ${p.label}`);
    },
  },
  {
    name: 'settings',
    usage: 'settings [filter]',
    help: 'list setting keys + values (session overrides marked *)',
    run(ctx, args) {
      const filter = args[0] ?? '';
      const keys = ctx.settings.keys(filter);
      if (keys.length === 0) {
        ctx.log(`no settings match "${filter}"`, 'err');
        return;
      }
      for (const key of keys) {
        const overridden = ctx.settings.overriddenKeys().includes(key);
        ctx.log(`${overridden ? '*' : ' '} ${key} = ${String(ctx.settings.get(key))}`);
      }
    },
    completeArg(ctx, i, prefix) {
      if (i !== 0) return [];
      return ctx.settings.keys().filter((k) => k.startsWith(prefix));
    },
  },
  {
    name: 'get',
    usage: 'get <key>',
    help: 'show a setting value (and whether it is a session override)',
    run(ctx, args) {
      const key = args[0];
      if (!key) throw new Error('usage: #get <key>');
      if (!ctx.settings.def(key)) {
        ctx.log(`unknown setting "${key}" — try #settings`, 'err');
        return;
      }
      const overridden = ctx.settings.overriddenKeys().includes(key);
      ctx.log(`${key} = ${String(ctx.settings.get(key))}${overridden ? '  (session override)' : ''}`);
    },
    completeArg(ctx, i, prefix) {
      if (i !== 0) return [];
      return ctx.settings.keys().filter((k) => k.startsWith(prefix));
    },
  },
  {
    name: 'set',
    usage: 'set <key> <value>',
    help: 'tune a setting for this session only (never saved; #reset restores)',
    run(ctx, args) {
      const key = args[0];
      if (!key) throw new Error('usage: #set <key> <value>');
      const raw = args.slice(1).join(' ');
      if (raw.length === 0) throw new Error(`usage: #set ${key} <value>`);
      const result = ctx.settings.set(key, raw);
      if (!result.ok) {
        ctx.log(result.error, 'err');
        return;
      }
      ctx.log(`${key} = ${String(result.value)}  (session only — your saved settings are unchanged)`);
    },
    completeArg(ctx, i, prefix, args) {
      if (i === 0) return ctx.settings.keys().filter((k) => k.startsWith(prefix));
      if (i === 1) return completeSettingValue(ctx, args[0] ?? '', prefix);
      return [];
    },
  },
  {
    name: 'unset',
    usage: 'unset <key>',
    help: 'drop the session override on one key (saved value returns)',
    run(ctx, args) {
      const key = args[0];
      if (!key) throw new Error('usage: #unset <key>');
      const result = ctx.settings.unset(key);
      if (!result.ok) {
        ctx.log(result.error ?? 'failed', 'err');
        return;
      }
      ctx.log(`${key}: session override dropped`);
    },
    completeArg(ctx, i, prefix) {
      if (i !== 0) return [];
      return ctx.settings.overriddenKeys().filter((k) => k.startsWith(prefix));
    },
  },
  {
    name: 'reset',
    usage: 'reset',
    help: 'restore every session-overridden setting to its saved value',
    run(ctx) {
      const count = ctx.settings.resetAll();
      ctx.log(count > 0 ? `session settings reset (${count} key${count === 1 ? '' : 's'} restored)` : 'no session overrides');
    },
  },
  // --- helpers ----------------------------------------------------------
  {
    name: 'cmds',
    usage: 'cmds',
    help: 'alias for #help',
    run(ctx) {
      for (const c of COMMANDS) ctx.log(`#${c.name.padEnd(9)} ${c.help}`);
    },
  },
  {
    name: 'about',
    usage: 'about',
    help: 'show the game name + build info',
    run(ctx) {
      ctx.log('NetInfantryGame — browser-only, peer-to-peer infantry game.');
      ctx.log('No accounts, no backend, no developer cost.');
      ctx.log('Try #help · #cmds · #state · #diag · #fps · #map · #id · #net');
    },
  },
  {
    name: 'state',
    usage: 'state',
    help: 'summarize mode, player slot, and room roster',
    run(ctx) {
      ctx.log(`mode ${ctx.mode()} · player ${ctx.selfPlayerId()}`);
      const roster = ctx.peerRoster();
      if (roster.length === 0) ctx.log('roster: (empty — single-player)');
      else for (const p of roster) ctx.log(`  player ${p.playerId} · ${p.label}`);
    },
  },
  // --- debug ------------------------------------------------------------
  {
    name: 'fps',
    usage: 'fps',
    help: 'show the current render FPS (Debug)',
    run(ctx) {
      if (!ctx.fps) {
        ctx.log('fps: unavailable (no debug hook)', 'err');
        return;
      }
      ctx.log(`fps ${ctx.fps().toFixed(0)}`);
    },
  },
  {
    name: 'map',
    usage: 'map',
    help: 'show the active map id (Debug)',
    run(ctx) {
      if (!ctx.mapId) {
        ctx.log('map: unavailable (no debug hook)', 'err');
        return;
      }
      ctx.log(`map ${ctx.mapId()}`);
    },
  },
  {
    name: 'id',
    usage: 'id',
    help: 'show your device identity fingerprint (Debug)',
    run(ctx) {
      if (!ctx.identity) {
        ctx.log('identity: unavailable (no debug hook)', 'err');
        return;
      }
      ctx.log(`identity ${ctx.identity()}`);
    },
  },
  {
    name: 'diag',
    usage: 'diag',
    help: 'dump mode/slot/peers/fps/map/identity in one block (Debug)',
    run(ctx) {
      ctx.log('--- diag ---', 'sys');
      ctx.log(`mode   ${ctx.mode()}`);
      ctx.log(`player ${ctx.selfPlayerId()}`);
      ctx.log(`fps    ${ctx.fps ? ctx.fps().toFixed(0) : '—'}`);
      ctx.log(`map    ${ctx.mapId ? ctx.mapId() : '—'}`);
      ctx.log(`id     ${ctx.identity ? ctx.identity() : '—'}`);
      ctx.log('---');
    },
  },
  {
    name: 'net',
    usage: 'net',
    help: 'show networking/session state (Debug)',
    run(ctx) {
      ctx.log(`mode ${ctx.mode()} · player ${ctx.selfPlayerId()}`);
      const roster = ctx.peerRoster();
      ctx.log(`peers ${roster.length}`);
      for (const p of roster) ctx.log(`  player ${p.playerId} · ${p.label}`);
      if (ctx.sessionInfo) for (const line of ctx.sessionInfo()) ctx.log(`  ${line}`);
    },
  },
  {
    name: 'hitbox',
    usage: 'hitbox [on|off]',
    help: 'toggle collision-box wireframes (Debug; same setting as Settings → Debug)',
    run(ctx, args) {
      const key = 'debug.showCollision';
      const arg = args[0]?.toLowerCase();
      const current = ctx.settings.get(key) === true;
      if (arg === 'on' || arg === 'off' || arg === undefined) {
        const next = arg === undefined ? !current : arg === 'on';
        const result = ctx.settings.set(key, String(next));
        if (!result.ok) {
          ctx.log(result.error, 'err');
          return;
        }
        ctx.log(`${key} = ${String(result.value)}  (session only — Settings → Debug persists it)`);
        return;
      }
      ctx.log('usage: #hitbox [on|off]', 'err');
    },
  },
];

export function findCommand(name: string): CommandDef | undefined {
  return COMMANDS.find((c) => c.name === name);
}

/** Execute a `#…` line (already stripped of the leading `#`). */
export function runCommand(raw: string, ctx: CommandContext): void {
  const tokens = splitArgs(raw);
  const name = (tokens[0] ?? '').toLowerCase();
  if (!name) {
    ctx.log('usage: #command … (try #help)', 'err');
    return;
  }
  const cmd = findCommand(name);
  if (!cmd) {
    ctx.log(`unknown command "${name}" — try #help`, 'err');
    return;
  }
  try {
    cmd.run(ctx, tokens.slice(1));
  } catch (err) {
    ctx.log(`#${name}: ${err instanceof Error ? err.message : String(err)}`, 'err');
  }
}

/** Argument completion for a command (bridge to autocomplete.ts). */
export function completeCommandArg(
  ctx: CommandContext,
  name: string,
  argIndex: number,
  prefix: string,
  args: string[],
): string[] {
  const cmd = findCommand(name);
  if (!cmd?.completeArg) return [];
  return cmd.completeArg(ctx, argIndex, prefix, args);
}

/** Value completions for `#set <key> <value>` based on the setting's type. */
export function completeSettingValue(
  ctx: CommandContext,
  key: string,
  prefix: string,
): string[] {
  const def = ctx.settings.def(key);
  if (!def) return [];
  if (def.type === 'boolean') return bools.filter((b) => b.startsWith(prefix));
  if (def.type === 'enum') return (def.options ?? []).filter((o) => o.startsWith(prefix));
  return [];
}
