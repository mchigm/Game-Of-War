/** Bounded append-only log for the Text window (pure, node-testable). */

export type LogKind = 'sys' | 'out' | 'err' | 'chat';

export interface LogEntry {
  kind: LogKind;
  text: string;
}

export class LogStore {
  private readonly lines: LogEntry[] = [];

  constructor(private readonly limit = 200) {}

  append(kind: LogKind, text: string): void {
    this.lines.push({ kind, text });
    if (this.lines.length > this.limit) {
      this.lines.splice(0, this.lines.length - this.limit);
    }
  }

  clear(): void {
    this.lines.length = 0;
  }

  entries(): LogEntry[] {
    return [...this.lines];
  }

  get size(): number {
    return this.lines.length;
  }
}
