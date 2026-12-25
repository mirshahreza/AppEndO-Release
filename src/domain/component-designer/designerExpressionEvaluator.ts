/**
 * Runs the one-line expressions a page author types in the designer (visibility, formulas, row rules,
 * validation, action values). They run in every visitor's browser, so this is an allow-list: the grammar has
 * no assignment, function or template literal, names resolve only from the given scope and a few safe
 * globals, and objects give their own data only. Nothing here can reach `window`, `fetch` or `Function`.
 */

/** The expression asks for something that is not allowed (as opposed to a typo or a missing value). */
export class DisallowedExpressionError extends Error {}

type Node =
  | { type: 'literal'; value: unknown }
  | { type: 'regex'; pattern: string; flags: string }
  | { type: 'name'; name: string }
  | { type: 'member'; object: Node; key: Node; optional: boolean }
  | { type: 'call'; callee: Node; args: Node[]; optional: boolean }
  | { type: 'newDate'; args: Node[] }
  /** Where a short-circuited `?.` stops. */
  | { type: 'chain'; expression: Node }
  | { type: 'spread'; expression: Node }
  | { type: 'array'; items: Node[] }
  | { type: 'object'; entries: Array<[string, Node]> }
  | { type: 'unary'; operator: string; argument: Node }
  | { type: 'binary'; operator: string; left: Node; right: Node }
  | { type: 'conditional'; test: Node; yes: Node; no: Node };

type Token = { kind: 'number' | 'string' | 'name' | 'punct' | 'regex' | 'end'; text: string; value?: unknown };

const MAX_SOURCE_LENGTH = 10_000;
const MAX_DEPTH = 100;
const MAX_TEXT_LENGTH = 100_000;

const PUNCTUATION = [
  '===', '!==', '>>>', '...', '**', '==', '!=', '<=', '>=', '&&', '||', '??', '?.', '<<', '>>',
  '+', '-', '*', '/', '%', '<', '>', '!', '~', '&', '|', '^', '?', ':', '(', ')', '[', ']', '{', '}', ',', '.',
];
const NOT_ALLOWED = /^(?:=>|\+\+|--|&&=|\|\|=|\?\?=|\*\*=|<<=|>>>?=|[-+*/%&|^]=|=(?!=)|[;`#@])/;
const ESCAPES: Record<string, string> = { n: '\n', t: '\t', r: '\r', b: '\b', f: '\f', v: '\v', 0: '\0' };

function readString(source: string, start: number): { value: string; end: number } {
  const quote = source[start];
  let value = '';
  for (let at = start + 1; at < source.length; at += 1) {
    const char = source[at];
    if (char === quote) return { value, end: at + 1 };
    if (char === '\n') break;
    if (char !== '\\') {
      value += char;
      continue;
    }
    at += 1;
    const next = source[at] ?? '';
    const hex = next === 'u' ? /^[0-9a-fA-F]{4}/.exec(source.slice(at + 1)) : next === 'x' ? /^[0-9a-fA-F]{2}/.exec(source.slice(at + 1)) : null;
    if (hex) {
      value += String.fromCharCode(parseInt(hex[0], 16));
      at += hex[0].length;
    } else {
      value += ESCAPES[next] ?? next;
    }
  }
  throw new SyntaxError('Unclosed text.');
}

function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  let at = 0;
  while (at < source.length) {
    const rest = source.slice(at);
    const space = /^\s+/.exec(rest);
    if (space) {
      at += space[0].length;
      continue;
    }
    const char = source[at];
    if (char === '"' || char === "'") {
      const { value, end } = readString(source, at);
      tokens.push({ kind: 'string', text: source.slice(at, end), value });
      at = end;
      continue;
    }
    const number = /^(?:0[xX][0-9a-fA-F]+|(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)(?![A-Za-z0-9_$])/.exec(rest);
    if (number) {
      tokens.push({ kind: 'number', text: number[0], value: Number(number[0]) });
      at += number[0].length;
      continue;
    }
    const name = /^[\p{ID_Start}$_][\p{ID_Continue}$]*/u.exec(rest);
    if (name) {
      tokens.push({ kind: 'name', text: name[0] });
      at += name[0].length;
      continue;
    }
    const previous = tokens[tokens.length - 1];
    const afterValue = previous && (previous.kind !== 'punct' || [')', ']', '}'].includes(previous.text));
    const regex = char === '/' && !afterValue ? /^\/((?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\[\n])+)\/([a-z]*)/.exec(rest) : null;
    if (regex) {
      tokens.push({ kind: 'regex', text: regex[1], value: regex[2] });
      at += regex[0].length;
      continue;
    }
    if (NOT_ALLOWED.test(rest)) throw new DisallowedExpressionError(`"${char}" is not allowed in an expression.`);
    // `a?.5:b` is a condition, not a chain.
    const punct = /^\?\.\d/.test(rest) ? '?' : PUNCTUATION.find((item) => rest.startsWith(item));
    if (!punct) throw new SyntaxError(`Unexpected "${char}".`);
    tokens.push({ kind: 'punct', text: punct });
    at += punct.length;
  }
  tokens.push({ kind: 'end', text: '' });
  return tokens;
}

const BINARY_LEVELS: string[][] = [
  ['??', '||'], ['&&'], ['|'], ['^'], ['&'], ['===', '!==', '==', '!='], ['<', '>', '<=', '>=', 'in'],
  ['<<', '>>', '>>>'], ['+', '-'], ['*', '/', '%'],
];
const LITERAL_NAMES = new Map<string, unknown>([['true', true], ['false', false], ['null', null], ['undefined', undefined], ['NaN', NaN], ['Infinity', Infinity]]);
const RESERVED = new Set(['this', 'super', 'import', 'function', 'class', 'await', 'yield', 'delete', 'void', 'instanceof', 'let', 'const', 'var', 'return', 'async']);

function parse(source: string): Node {
  if (source.length > MAX_SOURCE_LENGTH) throw new DisallowedExpressionError('The expression is too long.');
  const tokens = tokenize(source);
  let position = 0;
  let depth = 0;

  const is = (text: string): boolean => {
    const token = tokens[position];
    return token.text === text && (token.kind === 'punct' || (token.kind === 'name' && text === 'in'));
  };
  const take = (text: string): boolean => {
    if (!is(text)) return false;
    position += 1;
    return true;
  };
  const expect = (text: string): void => {
    if (!take(text)) throw new SyntaxError(`Expected "${text}".`);
  };
  const list = (close: string): Node[] => {
    const items: Node[] = [];
    while (!take(close)) {
      items.push(take('...') ? { type: 'spread', expression: conditional() } : conditional());
      if (!is(close)) expect(',');
    }
    return items;
  };

  function conditional(): Node {
    depth += 1;
    if (depth > MAX_DEPTH) throw new DisallowedExpressionError('The expression is nested too deeply.');
    let node = binary(0);
    if (take('?')) {
      const yes = conditional();
      expect(':');
      node = { type: 'conditional', test: node, yes, no: conditional() };
    }
    depth -= 1;
    return node;
  }

  function binary(level: number): Node {
    if (level === BINARY_LEVELS.length) return power();
    let left = binary(level + 1);
    for (;;) {
      const operator = BINARY_LEVELS[level].find(is);
      if (!operator) return left;
      position += 1;
      left = { type: 'binary', operator, left, right: binary(level + 1) };
    }
  }

  function power(): Node {
    const left = unary();
    return take('**') ? { type: 'binary', operator: '**', left, right: power() } : left;
  }

  function unary(): Node {
    const token = tokens[position];
    if ((token.kind === 'punct' && ['!', '-', '+', '~'].includes(token.text)) || (token.kind === 'name' && token.text === 'typeof')) {
      position += 1;
      depth += 1;
      if (depth > MAX_DEPTH) throw new DisallowedExpressionError('The expression is nested too deeply.');
      const argument = unary();
      depth -= 1;
      return { type: 'unary', operator: token.text, argument };
    }
    return postfix();
  }

  function postfix(): Node {
    let node = primary();
    let hasOptional = false;
    for (;;) {
      const optional = take('?.');
      hasOptional ||= optional;
      if (take('(')) {
        node = { type: 'call', callee: node, args: list(')'), optional };
      } else if (take('[')) {
        const key = conditional();
        expect(']');
        node = { type: 'member', object: node, key, optional };
      } else if (optional || take('.')) {
        const token = tokens[position];
        if (token.kind !== 'name') throw new SyntaxError('Expected a name.');
        position += 1;
        node = { type: 'member', object: node, key: { type: 'literal', value: token.text }, optional };
      } else {
        return hasOptional ? { type: 'chain', expression: node } : node;
      }
    }
  }

  function primary(): Node {
    const token = tokens[position];
    position += 1;
    if (token.kind === 'number' || token.kind === 'string') return { type: 'literal', value: token.value };
    if (token.kind === 'regex') return { type: 'regex', pattern: token.text, flags: String(token.value) };
    if (token.kind === 'name') {
      if (LITERAL_NAMES.has(token.text)) return { type: 'literal', value: LITERAL_NAMES.get(token.text) };
      if (token.text === 'new') {
        const target = tokens[position];
        position += 1;
        if (target.kind !== 'name' || target.text !== 'Date') throw new DisallowedExpressionError('Only "new Date" is allowed.');
        return { type: 'newDate', args: take('(') ? list(')') : [] };
      }
      if (RESERVED.has(token.text)) throw new DisallowedExpressionError(`"${token.text}" is not allowed in an expression.`);
      return { type: 'name', name: token.text };
    }
    if (token.text === '(') {
      const node = conditional();
      expect(')');
      return node;
    }
    if (token.text === '[') return { type: 'array', items: list(']') };
    if (token.text === '{') {
      const entries: Array<[string, Node]> = [];
      while (!take('}')) {
        const key = tokens[position];
        if (key.kind !== 'name' && key.kind !== 'string' && key.kind !== 'number') throw new SyntaxError('Expected a key.');
        position += 1;
        expect(':');
        entries.push([key.kind === 'name' ? key.text : String(key.value), conditional()]);
        if (!is('}')) expect(',');
      }
      return { type: 'object', entries };
    }
    throw new SyntaxError(token.kind === 'end' ? 'The expression is not complete.' : `Unexpected "${token.text}".`);
  }

  const node = conditional();
  if (tokens[position].kind !== 'end') throw new SyntaxError(`Unexpected "${tokens[position].text}".`);
  return node;
}

// ---------- what an expression may touch ----------

type AnyFunction = (...args: unknown[]) => unknown;

const names = (text: string): ReadonlySet<string> => new Set(text.split(' '));

const STRING_METHODS = names('at charAt charCodeAt codePointAt concat endsWith includes indexOf lastIndexOf localeCompare match normalize padEnd padStart repeat replace replaceAll search slice split startsWith substr substring toLocaleLowerCase toLocaleUpperCase toLowerCase toString toUpperCase trim trimEnd trimStart valueOf');
const NUMBER_METHODS = names('toExponential toFixed toLocaleString toPrecision toString valueOf');
const ARRAY_METHODS = names('at concat every filter find findIndex flat includes indexOf join lastIndexOf map reverse slice some sort toString');
const DATE_METHODS = /^(?:get[A-Z]\w*|to(?:ISO|JSON|Locale|Date|Time|UTC)?\w*String|toJSON|valueOf)$/;
/** Data of browser events, form fields and files; everything else on such an object could lead to `window`. */
const HOST_PROPERTIES = names('altKey button category checked clientX clientY code ctrlKey currentTarget detail id key metaKey name selectedIndex seriesKey shiftKey size target textContent type value valueAsNumber');

const GLOBAL_FUNCTIONS = new Map<string, AnyFunction>(Object.entries({
  Boolean, Date, Number, String, decodeURIComponent, encodeURIComponent, isFinite, isNaN, parseFloat, parseInt,
} as unknown as Record<string, AnyFunction>));
const SAFE_FUNCTIONS = new Set<unknown>(GLOBAL_FUNCTIONS.values());

const pick = (source: object, keys: string[]): Map<string, unknown> =>
  new Map(keys.map((key) => [key, (source as Record<string, unknown>)[key]]));
const NAMESPACES = new Map<string, Map<string, unknown>>([
  ['Math', pick(Math, Object.getOwnPropertyNames(Math))],
  ['Number', pick(Number, ['EPSILON', 'MAX_SAFE_INTEGER', 'MAX_VALUE', 'MIN_SAFE_INTEGER', 'MIN_VALUE', 'isFinite', 'isInteger', 'isNaN', 'isSafeInteger', 'parseFloat', 'parseInt'])],
  ['Date', pick(Date, ['UTC', 'now', 'parse'])],
  ['JSON', pick(JSON, ['parse', 'stringify'])],
  ['Array', pick(Array, ['isArray', 'of'])],
  ['Object', pick(Object, ['entries', 'keys', 'values'])],
]);
for (const key of ['Math', 'Number', 'Array']) {
  for (const value of NAMESPACES.get(key)?.values() ?? []) if (typeof value === 'function') SAFE_FUNCTIONS.add(value);
}

/** Works for objects of another window too, where `Object.prototype` is a different object. */
const isPlainObject = (value: object): boolean => {
  const prototype = Object.getPrototypeOf(value) as object | null;
  return prototype === null || (Object.getPrototypeOf(prototype) === null && Object.prototype.hasOwnProperty.call(prototype, 'hasOwnProperty'));
};
const tagOf = (value: unknown): string => Object.prototype.toString.call(value);
const isDate = (value: unknown): value is Date => tagOf(value) === '[object Date]' && typeof (value as Date).getTime === 'function';
const isRegExp = (value: unknown): value is RegExp => value instanceof RegExp;

function readProperty(target: unknown, rawKey: unknown): unknown {
  if (target === null || target === undefined) throw new TypeError(`Cannot read "${String(rawKey)}" of ${String(target)}.`);
  if (typeof rawKey !== 'string' && typeof rawKey !== 'number') throw new DisallowedExpressionError('A property name must be text or a number.');
  const key = String(rawKey);
  if (typeof target === 'string') {
    return key === 'length' ? target.length : /^\d+$/.test(key) ? target[Number(key)] : undefined;
  }
  if (typeof target === 'function') throw new DisallowedExpressionError(`"${key}" is not allowed here.`);
  if (typeof target !== 'object') return undefined;
  const allowed = Array.isArray(target) || isPlainObject(target)
    ? Object.prototype.hasOwnProperty.call(target, key)
    : HOST_PROPERTIES.has(key);
  const value = allowed ? (target as Record<string, unknown>)[key] : undefined;
  return typeof value === 'function' ? undefined : value;
}

function checkArguments(args: unknown[]): unknown[] {
  if (args.some((arg) => typeof arg === 'function' && !SAFE_FUNCTIONS.has(arg))) {
    throw new DisallowedExpressionError('This function cannot be passed on.');
  }
  return args;
}

function callMethod(target: unknown, rawKey: unknown, args: unknown[]): unknown {
  if (target === null || target === undefined) throw new TypeError(`Cannot call "${String(rawKey)}" of ${String(target)}.`);
  if (typeof rawKey !== 'string') throw new DisallowedExpressionError('A method name must be text.');
  checkArguments(args);
  if (typeof target === 'string' && STRING_METHODS.has(rawKey)) {
    if (['repeat', 'padStart', 'padEnd'].includes(rawKey) && Number(args[0]) * (rawKey === 'repeat' ? target.length : 1) > MAX_TEXT_LENGTH) {
      throw new DisallowedExpressionError('The text would be too long.');
    }
    return (String.prototype as unknown as Record<string, AnyFunction>)[rawKey].apply(target, args);
  }
  if (typeof target === 'number' && NUMBER_METHODS.has(rawKey)) {
    return (Number.prototype as unknown as Record<string, AnyFunction>)[rawKey].apply(target, args);
  }
  if (typeof target === 'boolean' && rawKey === 'toString') return String(target);
  if (Array.isArray(target) && ARRAY_METHODS.has(rawKey)) {
    // A copy: sorting for display must not reorder the page's own data.
    return (Array.prototype as unknown as Record<string, AnyFunction>)[rawKey].apply([...target], args);
  }
  if (isDate(target) && DATE_METHODS.test(rawKey)) {
    const method = (Date.prototype as unknown as Record<string, AnyFunction | undefined>)[rawKey];
    if (method) return method.apply(target, args);
  }
  if (isRegExp(target) && rawKey === 'test') return RegExp.prototype.test.call(target, String(args[0]));
  if (typeof target === 'object' && isPlainObject(target) && rawKey === 'hasOwnProperty') {
    return Object.prototype.hasOwnProperty.call(target, String(args[0]));
  }
  throw new DisallowedExpressionError(`"${rawKey}()" is not allowed here.`);
}

function callNamespace(namespace: string, key: unknown, args: unknown[]): unknown {
  const method = typeof key === 'string' ? NAMESPACES.get(namespace)?.get(key) : undefined;
  if (typeof method !== 'function') throw new DisallowedExpressionError(`"${namespace}.${String(key)}()" is not allowed.`);
  checkArguments(args);
  const subject = args[0];
  if ((namespace === 'Object' || key === 'stringify') && typeof subject === 'object' && subject !== null
    && !Array.isArray(subject) && !isPlainObject(subject) && !isDate(subject)) {
    throw new DisallowedExpressionError(`"${namespace}.${String(key)}()" takes plain data only.`);
  }
  return (method as AnyFunction)(...args);
}

// ---------- evaluation ----------

const SHORT_CIRCUIT = Symbol('short-circuit');

type Scope = Readonly<Record<string, unknown>>;
const inScope = (scope: Scope, name: string): boolean => Object.prototype.hasOwnProperty.call(scope, name);

function binaryValue(operator: string, left: unknown, right: unknown): unknown {
  // The operators are the language's own; `any` only lets TypeScript apply them to unknown values.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const a = left as any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const b = right as any;
  switch (operator) {
    case '|': return a | b;
    case '^': return a ^ b;
    case '&': return a & b;
    case '===': return a === b;
    case '!==': return a !== b;
    // eslint-disable-next-line eqeqeq
    case '==': return a == b;
    // eslint-disable-next-line eqeqeq
    case '!=': return a != b;
    case '<': return a < b;
    case '>': return a > b;
    case '<=': return a <= b;
    case '>=': return a >= b;
    case '<<': return a << b;
    case '>>': return a >> b;
    case '>>>': return a >>> b;
    case '+': return a + b;
    case '-': return a - b;
    case '*': return a * b;
    case '/': return a / b;
    case '%': return a % b;
    case '**': return a ** b;
    case 'in':
      if (typeof b !== 'object' || b === null) throw new TypeError('"in" needs an object.');
      return Object.prototype.hasOwnProperty.call(b, String(a));
    default: throw new SyntaxError(`Unknown operator "${operator}".`);
  }
}

function run(node: Node, scope: Scope): unknown {
  switch (node.type) {
    case 'literal': return node.value;
    case 'regex': return new RegExp(node.pattern, node.flags);
    case 'name': {
      if (inScope(scope, node.name)) return scope[node.name];
      const known = GLOBAL_FUNCTIONS.get(node.name);
      if (known) return known;
      if (node.name in globalThis) throw new DisallowedExpressionError(`"${node.name}" is not available in an expression.`);
      throw new ReferenceError(`${node.name} is not defined.`);
    }
    case 'chain': {
      const value = run(node.expression, scope);
      return value === SHORT_CIRCUIT ? undefined : value;
    }
    case 'member': {
      if (node.object.type === 'name' && !inScope(scope, node.object.name) && NAMESPACES.has(node.object.name)) {
        const value = NAMESPACES.get(node.object.name)?.get(String(run(node.key, scope)));
        if (typeof value !== 'number' && !SAFE_FUNCTIONS.has(value)) throw new DisallowedExpressionError(`This part of "${node.object.name}" is not allowed.`);
        return value;
      }
      const target = run(node.object, scope);
      if (target === SHORT_CIRCUIT || (node.optional && (target === null || target === undefined))) return SHORT_CIRCUIT;
      return readProperty(target, run(node.key, scope));
    }
    case 'call': return runCall(node, scope);
    case 'newDate': return new Date(...(runList(node.args, scope) as [string]));
    case 'array': return runList(node.items, scope);
    case 'object': return Object.fromEntries(node.entries.map(([key, value]) => [key, run(value, scope)]));
    case 'spread': throw new SyntaxError('Unexpected "...".');
    case 'unary': {
      if (node.operator === 'typeof') {
        const { argument } = node;
        if (argument.type === 'name' && !inScope(scope, argument.name) && !GLOBAL_FUNCTIONS.has(argument.name)) return 'undefined';
        return typeof run(argument, scope);
      }
      const value = run(node.argument, scope);
      if (node.operator === '!') return !value;
      if (node.operator === '-') return -(value as number);
      if (node.operator === '~') return ~(value as number);
      return +(value as number);
    }
    case 'binary': {
      const left = run(node.left, scope);
      if (node.operator === '&&') return left ? run(node.right, scope) : left;
      if (node.operator === '||') return left || run(node.right, scope);
      if (node.operator === '??') return left ?? run(node.right, scope);
      return binaryValue(node.operator, left, run(node.right, scope));
    }
    case 'conditional': return run(node.test, scope) ? run(node.yes, scope) : run(node.no, scope);
  }
}

const runList = (items: Node[], scope: Scope): unknown[] => items.flatMap((item) => {
  if (item.type !== 'spread') return [run(item, scope)];
  const value = run(item.expression, scope);
  if (!Array.isArray(value) && typeof value !== 'string') throw new TypeError('Only a list can be spread.');
  return [...value];
});

function runCall(node: Extract<Node, { type: 'call' }>, scope: Scope): unknown {
  // `(store?.name?.includes)('x')` is still a method call on the name, but a missing name is an error there.
  const wrapped = node.callee.type === 'chain';
  const callee = node.callee.type === 'chain' ? node.callee.expression : node.callee;
  if (callee.type === 'name') {
    const target = run(callee, scope);
    if (node.optional && (target === null || target === undefined)) return SHORT_CIRCUIT;
    if (!SAFE_FUNCTIONS.has(target)) throw new DisallowedExpressionError(`"${callee.name}()" is not allowed.`);
    return (target as AnyFunction)(...checkArguments(runList(node.args, scope)));
  }
  if (callee.type !== 'member') throw new DisallowedExpressionError('Only a named function can be called.');
  if (callee.object.type === 'name' && !inScope(scope, callee.object.name) && NAMESPACES.has(callee.object.name)) {
    return callNamespace(callee.object.name, run(callee.key, scope), runList(node.args, scope));
  }
  const target = run(callee.object, scope);
  if (target === SHORT_CIRCUIT || (callee.optional && (target === null || target === undefined))) {
    if (!wrapped || node.optional) return SHORT_CIRCUIT;
    throw new TypeError('The value to call is missing.');
  }
  return callMethod(target, run(callee.key, scope), runList(node.args, scope));
}

const MAX_CACHED = 500;
const cache = new Map<string, Node>();

/** Throws {@link DisallowedExpressionError} for anything outside the allow-list, other errors for typos and missing values. */
export function evaluateDesignerExpressionSource(source: string, scope: Scope): unknown {
  let node = cache.get(source);
  if (!node) {
    node = parse(source);
    if (cache.size >= MAX_CACHED) cache.clear();
    cache.set(source, node);
  }
  const value = run(node, scope);
  return value === SHORT_CIRCUIT ? undefined : value;
}
