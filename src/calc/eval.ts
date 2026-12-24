/**
 * Calculator expression evaluator (pure, no DOM). Supports:
 *  - arithmetic (+ - * / ^ ! %), parentheses, unary minus
 *  - scientific notation (e.g. 1.5e-7)
 *  - complex numbers via `i` (arithmetic, sqrt/ln of negatives, re/im/arg/conj)
 *  - lists `{a, b, c}` and statistics (sum, product, length, mean, median,
 *    mode, variance, stddev, min, max)
 *  - logic (and or not xor, == != < <= > >=, & | bitwise)
 *  - constants pi, e, tau, i
 *  - functions: sin cos tan asin acos atan sinh cosh tanh ln log log10 sqrt
 *    cbrt abs exp floor ceil round sign min max mod gcd lcm
 *  - Wolfram-style input (Sin[x] → sin(x)) and LaTeX input
 *    (\frac{a}{b}, \sqrt{x}, \cdot, \times, \pi, \sin, …) via preprocess().
 */

export interface Complex {
  re: number;
  im: number;
}

export type CalcValue = number | Complex | number[];

/** A user-defined function: f(x, y) = <body> (lambda-style assignment). */
export interface FuncDef {
  __func: true;
  params: string[];
  body: string;
}

export interface CalcContext {
  /** Previous result (Ans). */
  ans?: CalcValue;
  /** User variables a–Z → values or function definitions. */
  vars?: Map<string, CalcValue | FuncDef>;
}

export function isFuncDef(v: CalcValue | FuncDef | undefined): v is FuncDef {
  return typeof v === 'object' && v !== null && !Array.isArray(v) && (v as FuncDef).__func === true;
}

type Token =
  | { kind: 'num'; value: number }
  | { kind: 'id'; name: string }
  | { kind: 'op'; op: string }
  | { kind: 'lp' } | { kind: 'rp' } | { kind: 'lb' } | { kind: 'rb' } | { kind: 'comma' };

// ---------------------------------------------------------------------------
// Input preprocessing: Wolfram + LaTeX → evaluable syntax
// ---------------------------------------------------------------------------
export function preprocess(input: string): string {
  let s = input.trim();

  // LaTeX \frac{...}{...} → (a)/(b) (balanced braces).
  for (let i = 0; i < 20; i++) {
    const m = /\\frac\{/.exec(s);
    if (!m) break;
    const [a, endA] = readBraced(s, m.index + 5);
    if (endA < 0) break;
    const after = s.slice(endA);
    const bm = /^\{/.exec(after);
    if (!bm) break;
    const [b, endB] = readBraced(after, 0);
    if (endB < 0) break;
    s = `${s.slice(0, m.index)}(${a})/(${b})${after.slice(endB)}`;
  }

  // LaTeX \sqrt{...} → sqrt(a)
  s = s.replace(/\\sqrt\{([^{}]*)\}/g, 'sqrt($1)').replace(/\\sqrt/g, 'sqrt');
  // LaTeX named functions: \sin → sin (also with brace/space forms).
  s = s.replace(/\\(sin|cos|tan|asin|acos|atan|sinh|cosh|tanh|ln|log|exp|abs|sqrt|cbrt|floor|ceil|min|max|mod|gcd|lcm|arg|conj|re|im)\b/g, '$1');
  // LaTeX operators/constants.
  s = s.replace(/\\cdot/g, '*').replace(/\\times/g, '*').replace(/\\div/g, '/');
  s = s.replace(/\\pi/g, 'pi').replace(/\\tau/g, 'tau').replace(/\\infty/g, '1e9');
  s = s.replace(/\\left\(|\\right\)|\\left|\\right/g, '');
  s = s.replace(/\\,/g, '').replace(/\\;/g, '').replace(/\\ /g, ' ');
  // LaTeX superscript/subscript braces → plain.
  s = s.replace(/\^\{([^{}]*)\}/g, '^($1)');

  // Wolfram-style function brackets: Sin[x] → sin(x) for known names.
  s = s.replace(/(Sin|Cos|Tan|ArcSin|ArcCos|ArcTan|Sinh|Cosh|Tanh|Log|Ln|Exp|Sqrt|Abs|Floor|Ceil|Round|Min|Max|Mod|GCD|LCM)\[([^\[\]]*)\]/g, (_all, fn: string, arg: string) => `${fn.toLowerCase()}(${arg})`);
  s = s.replace(/Sqrt\[([^\[\]]*)\]/g, 'sqrt($1)');

  return s;
}

/** Read a balanced {…} group starting at `start` (which must be '{'). */
function readBraced(s: string, start: number): [string, number] {
  if (s[start] !== '{') return ['', -1];
  let depth = 0;
  for (let i = start; i < s.length; i++) {
    if (s[i] === '{') depth++;
    else if (s[i] === '}') {
      depth--;
      if (depth === 0) return [s.slice(start + 1, i), i + 1];
    }
  }
  return ['', -1];
}

// ---------------------------------------------------------------------------
// Tokenizer + parser
// ---------------------------------------------------------------------------
const FUNCS = new Set([
  'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'sinh', 'cosh', 'tanh',
  'ln', 'log', 'log10', 'sqrt', 'cbrt', 'abs', 'exp', 'floor', 'ceil', 'round',
  'sign', 'min', 'max', 'mod', 'gcd', 'lcm', 're', 'im', 'arg', 'conj',
  'sum', 'product', 'length', 'mean', 'median', 'mode', 'variance', 'stddev',
  'sstd',
]);

function tokenize(src: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  const NUM_RE = /(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/y;
  while (i < src.length) {
    const c = src[i]!;
    if (/\s/.test(c)) { i++; continue; }
    if (/[0-9.]/.test(c)) {
      NUM_RE.lastIndex = i;
      const m = NUM_RE.exec(src);
      if (!m) throw new Error(`bad number at "${src.slice(i)}"`);
      const v = Number(m[0]);
      if (!Number.isFinite(v)) throw new Error(`bad number "${m[0]}"`);
      tokens.push({ kind: 'num', value: v });
      i += m[0].length;
      continue;
    }
    if (/[a-zA-Z_]/.test(c)) {
      let j = i;
      while (j < src.length && /[a-zA-Z_]/.test(src[j]!)) j++;
      const raw = src.slice(i, j);
      // Preserve case for user variables (a–Z); builtins match case-insensitively.
      const name = raw.toLowerCase();
      // Logical operators are infix: keep them as op tokens.
      if (name === 'and' || name === 'or' || name === 'xor') tokens.push({ kind: 'op', op: name });
      else tokens.push({ kind: 'id', name: raw });
      i = j;
      continue;
    }
    const two = src.slice(i, i + 2);
    if (two === '==' || two === '!=' || two === '<=' || two === '>=' || two === '&&' || two === '||' || two === '<<' || two === '>>') {
      tokens.push({ kind: 'op', op: two });
      i += 2;
      continue;
    }
    if ('+-*/^!%<>=&|~'.includes(c)) { tokens.push({ kind: 'op', op: c }); i++; continue; }
    if (c === '(') { tokens.push({ kind: 'lp' }); i++; continue; }
    if (c === ')') { tokens.push({ kind: 'rp' }); i++; continue; }
    if (c === '{') { tokens.push({ kind: 'lb' }); i++; continue; }
    if (c === '}') { tokens.push({ kind: 'rb' }); i++; continue; }
    if (c === ',') { tokens.push({ kind: 'comma' }); i++; continue; }
    if (c === '[') { tokens.push({ kind: 'lp' }); i++; continue; }
    if (c === ']') { tokens.push({ kind: 'rp' }); i++; continue; }
    throw new Error(`unexpected character "${c}"`);
  }
  return insertImplicitMul(tokens);
}

/** Juxtaposition means multiplication: 3i, 2pi, (x)(y), 2{1,2} — but not `id(` (function call). */
function insertImplicitMul(tokens: Token[]): Token[] {
  const out: Token[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const a = tokens[i]!;
    out.push(a);
    const b = tokens[i + 1];
    if (!b) continue;
    const leftOk = a.kind === 'num' || a.kind === 'rp' || a.kind === 'rb';
    const rightOk = b.kind === 'num' || b.kind === 'id' || b.kind === 'lp' || b.kind === 'lb';
    if (leftOk && rightOk) out.push({ kind: 'op', op: '*' });
  }
  return out;
}

class Parser {
  private pos = 0;
  constructor(private readonly tokens: Token[], private readonly ctx?: CalcContext) {}

  parse(): CalcValue {
    const v = this.or();
    if (this.pos < this.tokens.length) {
      const t = this.tokens[this.pos]!;
      throw new Error(`unexpected "${t.kind === 'id' ? t.name : t.kind === 'op' ? t.op : ''}"`);
    }
    return v;
  }

  private peek(): Token | undefined { return this.tokens[this.pos]; }
  private next(): Token | undefined { return this.tokens[this.pos++]; }
  /** Next operator, if the next token is one. */
  private peekOp(): string | undefined {
    const t = this.peek();
    return t?.kind === 'op' ? t.op : undefined;
  }

  private or(): CalcValue {
    let v = this.xor();
    while (this.peekOp() === 'or') { this.next(); v = bool(this.truthy(v) || this.truthy(this.xor())); }
    return v;
  }
  private xor(): CalcValue {
    let v = this.and();
    while (this.peekOp() === 'xor') { this.next(); v = bool(this.truthy(v) !== this.truthy(this.and())); }
    return v;
  }
  private and(): CalcValue {
    let v = this.cmp();
    while (this.peekOp() === 'and') { this.next(); v = bool(this.truthy(v) && this.truthy(this.cmp())); }
    return v;
  }
  private cmp(): CalcValue {
    let v = this.add();
    for (;;) {
      const op = this.peekOp();
      if (!op || !['==', '!=', '<', '<=', '>', '>='].includes(op)) return v;
      this.next();
      const r = this.add();
      const a = num(v);
      const b = num(r);
      v = bool(op === '==' ? a === b : op === '!=' ? a !== b : op === '<' ? a < b : op === '<=' ? a <= b : op === '>' ? a > b : a >= b);
    }
  }
  private add(): CalcValue {
    let v = this.mul();
    for (;;) {
      const op = this.peekOp();
      if (op !== '+' && op !== '-') return v;
      this.next();
      const r = this.mul();
      v = op === '+' ? plus(v, r) : minus(v, r);
    }
  }
  private mul(): CalcValue {
    let v = this.unary();
    for (;;) {
      const op = this.peekOp();
      if (!op || !['*', '/', '%', '&', '|', '<<', '>>'].includes(op)) return v;
      this.next();
      const r = this.unary();
      if (op === '*') v = times(v, r);
      else if (op === '/') v = divide(v, r);
      else if (op === '%') v = num(v) % num(r);
      else if (op === '&') v = num(v) & num(r);
      else if (op === '|') v = num(v) | num(r);
      else if (op === '<<') v = num(v) << num(r);
      else v = num(v) >> num(r);
    }
  }
  private unary(): CalcValue {
    const t = this.peek();
    if (t?.kind === 'op' && (t.op === '-' || t.op === '+' || t.op === '!' || t.op === '~')) {
      this.next();
      const v = this.unary();
      if (t.op === '-') return neg(v);
      if (t.op === '+') return v;
      if (t.op === '~') return ~num(v);
      return bool(!this.truthy(v));
    }
    return this.pow();
  }
  private pow(): CalcValue {
    const base = this.postfix();
    if (this.peekOp() === '^') {
      this.next();
      return power(base, this.unary()); // right-associative
    }
    return base;
  }
  private postfix(): CalcValue {
    let v = this.primary();
    while (this.peekOp() === '!') {
      this.next();
      v = factorial(num(v));
    }
    return v;
  }
  private primary(): CalcValue {
    const t = this.next();
    if (!t) throw new Error('unexpected end of expression');
    if (t.kind === 'num') return t.value;
    if (t.kind === 'lp') { const v = this.or(); this.expect('rp'); return v; }
    if (t.kind === 'lb') return this.listBody();
    if (t.kind === 'id') {
      const lname = t.name.toLowerCase();
      if (lname === 'ans') {
        if (this.ctx?.ans !== undefined) return this.ctx.ans;
        throw new Error('Ans is empty — evaluate something first');
      }
      // User variables (a–Z, case-sensitive) — values or function definitions.
      const stored = this.ctx?.vars?.get(t.name);
      if (stored !== undefined) {
        if (isFuncDef(stored)) {
          if (this.peek()?.kind === 'lp') return this.callUserFunc(stored);
          throw new Error(`"${t.name}" is a function — call it as ${t.name}(…)`);
        }
        return stored;
      }
      if (lname === 'pi') return Math.PI;
      if (lname === 'e') return Math.E;
      if (lname === 'tau') return Math.PI * 2;
      if (lname === 'i') return { re: 0, im: 1 };
      if (lname === 'true') return 1;
      if (lname === 'false') return 0;
      if (lname === 'not') return bool(!this.truthy(this.unary()));
      if (FUNCS.has(lname) || this.peek()?.kind === 'lp') return this.call(lname, t.name);
      throw new Error(`unknown name "${t.name}"`);
    }
    throw new Error('unexpected token');
  }
  private callUserFunc(fn: FuncDef): CalcValue {
    this.next(); // consume '('
    return this.applyUserFunc(fn, this.parseArgs());
  }
  private parseArgs(): CalcValue[] {
    const args: CalcValue[] = [];
    if (this.peek()?.kind !== 'rp') {
      for (;;) {
        args.push(this.or());
        const t = this.next();
        if (t?.kind === 'rp') break;
        if (t?.kind !== 'comma') throw new Error('expected "," or ")"');
      }
    } else this.next();
    return args;
  }
  private applyUserFunc(fn: FuncDef, args: CalcValue[]): CalcValue {
    if (args.length !== fn.params.length) {
      throw new Error(`"${fn.params.join(',')}" expects ${fn.params.length} argument(s), got ${args.length}`);
    }
    const local = new Map(this.ctx?.vars);
    fn.params.forEach((p, i) => local.set(p, args[i]!));
    return evaluate(fn.body, { ...this.ctx, vars: local });
  }
  private listBody(): CalcValue {
    const items: number[] = [];
    if (this.peek()?.kind === 'rb') { this.next(); return items; }
    for (;;) {
      items.push(num(this.or()));
      const t = this.next();
      if (t?.kind === 'rb') return items;
      if (t?.kind !== 'comma') throw new Error('expected "," or "}"');
    }
  }
  private call(name: string, rawName: string): CalcValue {
    const lname = name.toLowerCase();
    const args: CalcValue[] = [];
    if (this.peek()?.kind === 'lp') {
      this.next();
      args.push(...this.parseArgs());
    }
    // Case-sensitive user function overrides a same-named builtin.
    const stored = this.ctx?.vars?.get(rawName);
    if (isFuncDef(stored)) return this.applyUserFunc(stored, args);
    return applyFunction(lname, args);
  }
  private expect(kind: Token['kind']): void {
    const t = this.next();
    if (t?.kind !== kind) throw new Error('expected matching bracket');
  }
  private truthy(v: CalcValue): boolean { return num(v) !== 0; }
}

/** Evaluate an expression string (after preprocess). */
export function evaluate(expression: string, ctx?: CalcContext): CalcValue {
  return new Parser(tokenize(expression), ctx).parse();
}

export interface EvalResult {
  value: CalcValue;
  /** Extra note for the display (e.g. "defined f(x)"). */
  note?: string;
}

const ASSIGN_RE = /^([a-zA-Z][a-zA-Z0-9]*)\s*=\s*(.+)$/;
const FUNC_DEF_RE = /^([a-zA-Z][a-zA-Z0-9]*)\s*\(([^)]*)\)\s*=\s*(.+)$/;

/** Evaluate with context: Ans, variables a–Z, assignments and function defs. */
export function evaluateWithContext(input: string, ctx: CalcContext = {}): EvalResult {
  const p = preprocess(input).trim();
  const fn = FUNC_DEF_RE.exec(p);
  if (fn && ctx.vars) {
    const name = fn[1]!;
    const params = fn[2]!.split(',').map((s) => s.trim()).filter(Boolean);
    if (params.length === 0) throw new Error('function needs at least one parameter');
    ctx.vars.set(name, { __func: true, params, body: preprocess(fn[3]!) });
    return { value: 1, note: `defined ${name}(${params.join(', ')})` };
  }
  const asg = ASSIGN_RE.exec(p);
  if (asg && ctx.vars) {
    const name = asg[1]!;
    const value = evaluate(asg[2]!, ctx);
    ctx.vars.set(name, value);
    return { value, note: `stored ${name}` };
  }
  return { value: evaluate(p, ctx) };
}

/** Evaluate with Wolfram/LaTeX preprocessing (stateless). */
export function evaluateInput(input: string): CalcValue {
  return evaluate(preprocess(input));
}

/** Format a value for the calculator display. */
export function formatValue(v: CalcValue): string {
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) return String(v);
    const abs = Math.abs(v);
    const sci = abs !== 0 && (abs < 1e-7 || abs >= 1e9);
    const s = sci ? v.toExponential(6).replace(/\.?0+e/, 'e') : String(Number(v.toPrecision(10)));
    return s;
  }
  if (Array.isArray(v)) return `{${v.map((n) => fmtNum(n)).join(', ')}}`;
  return `${fmtNum(v.re)} ${v.im < 0 ? '-' : '+'} ${fmtNum(Math.abs(v.im))}i`;
}

function fmtNum(n: number): string {
  if (!Number.isFinite(n)) return String(n);
  const abs = Math.abs(n);
  const s = abs !== 0 && (abs < 1e-7 || abs >= 1e9) ? n.toExponential(5) : String(Number(n.toPrecision(8)));
  return s;
}

// ---------------------------------------------------------------------------
// Value helpers + arithmetic
// ---------------------------------------------------------------------------
const isCpx = (v: CalcValue): v is Complex => typeof v === 'object' && !Array.isArray(v);

function num(v: CalcValue): number {
  if (typeof v === 'number') return v;
  if (isCpx(v)) {
    if (Math.abs(v.im) < 1e-12) return v.re;
    throw new Error('expected a real number, got complex');
  }
  throw new Error('expected a number, got a list');
}

function bool(b: boolean): number { return b ? 1 : 0; }

function neg(v: CalcValue): CalcValue { return isCpx(v) ? { re: -v.re, im: -v.im } : typeof v === 'number' ? -v : v.map((n) => -n); }

function plus(a: CalcValue, b: CalcValue): CalcValue {
  if (typeof a === 'number' && typeof b === 'number') return a + b;
  if (isCpx(a) || isCpx(b)) {
    const x = isCpx(a) ? a : { re: num(a), im: 0 };
    const y = isCpx(b) ? b : { re: num(b), im: 0 };
    return { re: x.re + y.re, im: x.im + y.im };
  }
  throw new Error('cannot add lists');
}
function minus(a: CalcValue, b: CalcValue): CalcValue { return plus(a, neg(b)); }
function times(a: CalcValue, b: CalcValue): CalcValue {
  if (typeof a === 'number' && typeof b === 'number') return a * b;
  if (isCpx(a) || isCpx(b)) {
    const x = isCpx(a) ? a : { re: num(a), im: 0 };
    const y = isCpx(b) ? b : { re: num(b), im: 0 };
    return { re: x.re * y.re - x.im * y.im, im: x.re * y.im + x.im * y.re };
  }
  if (Array.isArray(a) && typeof b === 'number') return a.map((n) => n * b);
  if (Array.isArray(b) && typeof a === 'number') return b.map((n) => n * a);
  throw new Error('cannot multiply lists');
}
function divide(a: CalcValue, b: CalcValue): CalcValue {
  if (typeof a === 'number' && typeof b === 'number') {
    if (b === 0) throw new Error('division by zero');
    return a / b;
  }
  if (isCpx(a) || isCpx(b)) {
    const x = isCpx(a) ? a : { re: num(a), im: 0 };
    const y = isCpx(b) ? b : { re: num(b), im: 0 };
    const d = y.re * y.re + y.im * y.im;
    if (d === 0) throw new Error('division by zero');
    return { re: (x.re * y.re + x.im * y.im) / d, im: (x.im * y.re - x.re * y.im) / d };
  }
  if (Array.isArray(a) && typeof b === 'number') return a.map((n) => n / b);
  throw new Error('cannot divide lists');
}
function power(a: CalcValue, b: CalcValue): CalcValue {
  if (typeof a === 'number' && typeof b === 'number') {
    if (a < 0 && !Number.isInteger(b)) {
      // Principal complex branch for negative bases.
      const m = Math.pow(-a, b);
      return { re: m * Math.cos(Math.PI * b), im: m * Math.sin(Math.PI * b) };
    }
    return Math.pow(a, b);
  }
  if (isCpx(a) && typeof b === 'number') {
    const r = Math.hypot(a.re, a.im);
    const theta = Math.atan2(a.im, a.re);
    const m = Math.pow(r, b);
    return { re: m * Math.cos(theta * b), im: m * Math.sin(theta * b) };
  }
  throw new Error('unsupported exponent');
}
function factorial(n: number): number {
  if (n < 0 || !Number.isInteger(n)) throw new Error('factorial of non-integer');
  let r = 1;
  for (let i = 2; i <= n; i++) r *= i;
  return r;
}

// ---------------------------------------------------------------------------
// Functions
// ---------------------------------------------------------------------------
function applyFunction(name: string, args: CalcValue[]): CalcValue {
  const one = (f: (x: number) => number): CalcValue => {
    if (args.length !== 1) throw new Error(`${name} takes 1 argument`);
    return f(num(args[0]!));
  };
  const two = (f: (a: number, b: number) => number): CalcValue => {
    if (args.length !== 2) throw new Error(`${name} takes 2 arguments`);
    return f(num(args[0]!), num(args[1]!));
  };
  const listFn = (f: (xs: number[]) => number): CalcValue => {
    const xs = args.length === 1 && Array.isArray(args[0]) ? args[0] : args.map(num);
    return f(xs);
  };

  switch (name) {
    case 'sin': return one(Math.sin);
    case 'cos': return one(Math.cos);
    case 'tan': return one(Math.tan);
    case 'asin': return one(Math.asin);
    case 'acos': return one(Math.acos);
    case 'atan': return args.length === 2 ? Math.atan2(num(args[0]!), num(args[1]!)) : one(Math.atan);
    case 'sinh': return one(Math.sinh);
    case 'cosh': return one(Math.cosh);
    case 'tanh': return one(Math.tanh);
    case 'ln':
    case 'log': {
      if (args.length !== 1) throw new Error(`${name} takes 1 argument`);
      const x = num(args[0]!);
      return x < 0 ? { re: Math.log(-x), im: Math.PI } : Math.log(x);
    }
    case 'log10': {
      if (args.length !== 1) throw new Error(`${name} takes 1 argument`);
      const x = num(args[0]!);
      return x < 0 ? { re: Math.log10(-x), im: Math.PI / Math.LN10 } : Math.log10(x);
    }
    case 'sqrt': {
      if (args.length !== 1) throw new Error(`${name} takes 1 argument`);
      const x = num(args[0]!);
      return x < 0 ? { re: 0, im: Math.sqrt(-x) } : Math.sqrt(x);
    }
    case 'cbrt': return one(Math.cbrt);
    case 'abs': return args[0] !== undefined && isCpx(args[0]) ? Math.hypot(args[0].re, args[0].im) : one(Math.abs);
    case 'exp': return one(Math.exp);
    case 'floor': return one(Math.floor);
    case 'ceil': return one(Math.ceil);
    case 'round': return one(Math.round);
    case 'sign': return one(Math.sign);
    case 'min': return listFn((xs) => Math.min(...xs));
    case 'max': return listFn((xs) => Math.max(...xs));
    case 'mod': return two((a, b) => a % b);
    case 'gcd': return two((a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) { const t = a % b; a = b; b = t; } return a; });
    case 'lcm': return two((a, b) => Math.abs(a * b) / (gcd(a, b) || 1));
    case 're': return args[0] !== undefined && isCpx(args[0]) ? args[0].re : one((x) => x);
    case 'im': return args[0] !== undefined && isCpx(args[0]) ? args[0].im : 0;
    case 'arg': return args[0] !== undefined && isCpx(args[0]) ? Math.atan2(args[0].im, args[0].re) : one((x) => (x < 0 ? Math.PI : 0));
    case 'conj': return args[0] !== undefined && isCpx(args[0]) ? { re: args[0].re, im: -args[0].im } : one((x) => x);
    case 'sum': return listFn((xs) => xs.reduce((a, b) => a + b, 0));
    case 'product': return listFn((xs) => xs.reduce((a, b) => a * b, 1));
    case 'length': return listFn((xs) => xs.length);
    case 'mean': return listFn((xs) => xs.reduce((a, b) => a + b, 0) / xs.length);
    case 'median': return listFn((xs) => { const s = [...xs].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2; });
    case 'mode': return listFn((xs) => { const counts = new Map<number, number>(); for (const x of xs) counts.set(x, (counts.get(x) ?? 0) + 1); let best = xs[0]!; let n = 0; for (const [k, c] of counts) if (c > n) { best = k; n = c; } return best; });
    case 'variance': return listFn((xs) => { const m = xs.reduce((a, b) => a + b, 0) / xs.length; return xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length; });
    case 'stddev': return listFn((xs) => { const m = xs.reduce((a, b) => a + b, 0) / xs.length; return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length); });
    case 'sstd': return listFn((xs) => {
      if (xs.length < 2) throw new Error('sample stddev needs ≥ 2 values');
      const m = xs.reduce((a, b) => a + b, 0) / xs.length;
      return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1));
    });
    default: throw new Error(`unknown function "${name}"`);
  }
}

function gcd(a: number, b: number): number {
  a = Math.abs(a); b = Math.abs(b);
  while (b) { const t = a % b; a = b; b = t; }
  return a;
}
