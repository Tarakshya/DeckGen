// A tiny, safe arithmetic evaluator. The Size stage asks Claude for each calculation as named
// inputs plus an expression such as `staff * cut * cost_per_exit`; Thesis re-runs it here, so every
// figure in a pitch is computed by code, not by the model's arithmetic. Supports + − × ÷, unary
// minus, parentheses, decimals and names; nothing else (no functions, no property access).

type Tok = { t: 'num'; v: number } | { t: 'name'; v: string } | { t: 'op'; v: string };

function lex(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    if (/[0-9.]/.test(c)) {
      const m = /^(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/i.exec(src.slice(i));
      if (!m) throw new Error(`Bad number at ${i}`);
      out.push({ t: 'num', v: Number(m[0]) });
      i += m[0].length;
      continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(i))!;
      out.push({ t: 'name', v: m[0] });
      i += m[0].length;
      continue;
    }
    if ('+-*/()×÷−'.includes(c)) {
      out.push({ t: 'op', v: c === '×' ? '*' : c === '÷' ? '/' : c === '−' ? '-' : c });
      i++;
      continue;
    }
    throw new Error(`Unexpected "${c}"`);
  }
  return out;
}

export function evaluate(src: string, vars: Record<string, number>): number {
  if (src.length > 400) throw new Error('Expression too long');
  const toks = lex(src);
  let p = 0;
  const peek = () => toks[p];
  const take = () => toks[p++];

  function primary(): number {
    const tk = take();
    if (!tk) throw new Error('Unexpected end');
    if (tk.t === 'num') return tk.v;
    if (tk.t === 'name') {
      if (!Object.prototype.hasOwnProperty.call(vars, tk.v)) throw new Error(`Unknown input "${tk.v}"`);
      return vars[tk.v];
    }
    if (tk.v === '(') {
      const v = sum();
      const close = take();
      if (!close || close.t !== 'op' || close.v !== ')') throw new Error('Missing )');
      return v;
    }
    if (tk.v === '-') return -primary();
    if (tk.v === '+') return primary();
    throw new Error(`Unexpected "${tk.v}"`);
  }
  function product(): number {
    let v = primary();
    for (let tk = peek(); tk && tk.t === 'op' && (tk.v === '*' || tk.v === '/'); tk = peek()) {
      take();
      const r = primary();
      if (tk.v === '/' && r === 0) throw new Error('Division by zero');
      v = tk.v === '*' ? v * r : v / r;
    }
    return v;
  }
  function sum(): number {
    let v = product();
    for (let tk = peek(); tk && tk.t === 'op' && (tk.v === '+' || tk.v === '-'); tk = peek()) {
      take();
      const r = product();
      v = tk.v === '+' ? v + r : v - r;
    }
    return v;
  }

  const v = sum();
  if (p !== toks.length) throw new Error('Unexpected input after the expression');
  if (!Number.isFinite(v)) throw new Error('Result is not a finite number');
  return v;
}

/** Whether two results agree to within a relative tolerance (default 0.5%). */
export const agrees = (a: number, b: number, tol = 0.005) =>
  a === b || Math.abs(a - b) <= tol * Math.max(Math.abs(a), Math.abs(b));
