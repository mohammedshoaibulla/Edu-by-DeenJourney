/**
 * Safe recursive-descent mathematical expression parser & evaluator.
 * Supports: +, -, *, /, ^, parentheses, implicit multiplication (2x, 3sin(x)),
 * variables (x), constants (pi, e), and functions (sin, cos, tan, sqrt, abs, log, ln, exp).
 * Never uses eval() or new Function().
 */

type Token =
  | { type: 'num'; value: number }
  | { type: 'ident'; value: string }
  | { type: 'op'; value: string }
  | { type: 'lparen' }
  | { type: 'rparen' };

function tokenize(expr: string): Token[] {
  const cleaned = expr
    .replace(/^y\s*=/i, '')
    .replace(/^f\s*\(\s*x\s*\)\s*=/i, '')
    .replace(/π/g, 'pi')
    .replace(/√/g, 'sqrt')
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/²/g, '^2')
    .replace(/³/g, '^3')
    .trim();

  const raw: Token[] = [];
  let i = 0;
  while (i < cleaned.length) {
    const ch = cleaned[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let numStr = '';
      while (i < cleaned.length && /[0-9.]/.test(cleaned[i])) {
        numStr += cleaned[i++];
      }
      const val = Number(numStr);
      if (Number.isNaN(val)) throw new Error(`Invalid number "${numStr}"`);
      raw.push({ type: 'num', value: val });
      continue;
    }
    if (/[a-zA-Z]/.test(ch)) {
      let id = '';
      while (i < cleaned.length && /[a-zA-Z]/.test(cleaned[i])) {
        id += cleaned[i++];
      }
      raw.push({ type: 'ident', value: id.toLowerCase() });
      continue;
    }
    if ('+-*/^'.includes(ch)) {
      raw.push({ type: 'op', value: ch });
      i++;
      continue;
    }
    if (ch === '(') {
      raw.push({ type: 'lparen' });
      i++;
      continue;
    }
    if (ch === ')') {
      raw.push({ type: 'rparen' });
      i++;
      continue;
    }
    throw new Error(`Unsupported character "${ch}"`);
  }

  // Insert implicit multiplication tokens (e.g. 2x -> 2*x, 2(x+1) -> 2*(x+1), x(x+1) -> x*(x+1))
  const funcs = new Set(['sin', 'cos', 'tan', 'sqrt', 'abs', 'log', 'ln', 'exp']);
  const tokens: Token[] = [];
  for (let idx = 0; idx < raw.length; idx++) {
    const cur = raw[idx];
    const prev = tokens[tokens.length - 1];
    if (prev) {
      const prevEndsValue =
        prev.type === 'num' ||
        prev.type === 'rparen' ||
        (prev.type === 'ident' && !funcs.has(prev.value));
      const curStartsValue = cur.type === 'ident' || cur.type === 'lparen' || cur.type === 'num';
      if (prevEndsValue && curStartsValue) {
        tokens.push({ type: 'op', value: '*' });
      }
    }
    tokens.push(cur);
  }
  return tokens;
}

export function evaluateMathExpression(expr: string, xVal: number): number {
  const tokens = tokenize(expr);
  let pos = 0;

  function peek(): Token | undefined {
    return tokens[pos];
  }
  function consume(): Token {
    return tokens[pos++];
  }

  function parseExpression(): number {
    let left = parseTerm();
    while (peek()?.type === 'op' && ((peek() as any).value === '+' || (peek() as any).value === '-')) {
      const op = (consume() as { type: 'op'; value: string }).value;
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }

  function parseTerm(): number {
    let left = parsePower();
    while (peek()?.type === 'op' && ((peek() as any).value === '*' || (peek() as any).value === '/')) {
      const op = (consume() as { type: 'op'; value: string }).value;
      const right = parsePower();
      left = op === '*' ? left * right : left / right;
    }
    return left;
  }

  function parsePower(): number {
    const base = parseUnary();
    if (peek()?.type === 'op' && (peek() as any).value === '^') {
      consume();
      const exp = parsePower(); // right-associative
      return Math.pow(base, exp);
    }
    return base;
  }

  function parseUnary(): number {
    if (peek()?.type === 'op' && (peek() as any).value === '-') {
      consume();
      return -parseUnary();
    }
    if (peek()?.type === 'op' && (peek() as any).value === '+') {
      consume();
      return parseUnary();
    }
    return parsePrimary();
  }

  function parsePrimary(): number {
    const tok = peek();
    if (!tok) throw new Error('Unexpected end of expression');

    if (tok.type === 'num') {
      consume();
      return tok.value;
    }
    if (tok.type === 'lparen') {
      consume();
      const val = parseExpression();
      if (peek()?.type !== 'rparen') throw new Error('Missing closing parenthesis');
      consume();
      return val;
    }
    if (tok.type === 'ident') {
      consume();
      const name = tok.value;
      if (name === 'x') return xVal;
      if (name === 'pi') return Math.PI;
      if (name === 'e') return Math.E;

      // Function call
      let arg: number;
      if (peek()?.type === 'lparen') {
        consume();
        arg = parseExpression();
        if (peek()?.type !== 'rparen') throw new Error(`Missing closing ) for ${name}`);
        consume();
      } else {
        arg = parseUnary();
      }

      switch (name) {
        case 'sin':
          return Math.sin(arg);
        case 'cos':
          return Math.cos(arg);
        case 'tan':
          return Math.tan(arg);
        case 'sqrt':
          return Math.sqrt(arg);
        case 'abs':
          return Math.abs(arg);
        case 'log':
          return Math.log10(arg);
        case 'ln':
          return Math.log(arg);
        case 'exp':
          return Math.exp(arg);
        default:
          throw new Error(`Unknown function or symbol "${name}"`);
      }
    }
    throw new Error('Invalid syntax in math expression');
  }

  const result = parseExpression();
  if (pos < tokens.length) {
    throw new Error('Unexpected trailing tokens in expression');
  }
  return result;
}

export function sampleGraphFunction(
  expr: string,
  xMin = -10,
  xMax = 10,
  steps = 220
): { x: number; y: number }[] {
  const samples: { x: number; y: number }[] = [];
  for (let i = 0; i <= steps; i++) {
    const x = xMin + ((xMax - xMin) * i) / steps;
    try {
      const y = evaluateMathExpression(expr, x);
      if (Number.isFinite(y) && Math.abs(y) < 1e4) {
        samples.push({ x, y });
      } else {
        samples.push({ x, y: Number.NaN });
      }
    } catch {
      samples.push({ x, y: Number.NaN });
    }
  }
  return samples;
}
