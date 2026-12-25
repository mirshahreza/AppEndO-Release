import { describe, expect, it } from 'vitest';
import { DisallowedExpressionError, evaluateDesignerExpressionSource as evaluate } from '../designerExpressionEvaluator';
import { evaluateDesignerFormulaValue } from '../bindingFormulaEngine';
import { executeDynamicAction } from '../bindingDynamicActionsRuntime';
import { validateDesignerFieldNode } from '../previewFieldValidation';
import { evaluateDesignerCondition } from '../visibilityConditionEngine';

const scope = {
  s: { name: 'Sara', qty: 3, price: 2.5, tags: ['b', 'a'], nested: { 'a-b': 1 }, empty: null, text: 'a;b' },
  value: '12',
};

describe('designer expressions', () => {
  it.each<[string, unknown]>([
    ['1 + 2 * 3', 7], ['(1 + 2) * 3', 9], ['2 ** 3 ** 2', 512], ['-s.qty % 2', -1], ['7 / 2', 3.5], ['1 < 2 === true', true],
    ['s.qty * s.price', 7.5], ['s["nested"]["a-b"]', 1], ['s?.missing?.deep', undefined], ['s.missing ?? "x"', 'x'],
    ['s.empty || s.name', 'Sara'], ['s.qty > 2 && s.name === "Sara" ? "yes" : \'no\'', 'yes'], ['s.qty>2?.5:1', 0.5],
    ['["a", ...s.tags].length', 3], ['["ADMIN"].includes(String(s.name ?? ""))', false], ['s.name.toUpperCase().slice(0, 2)', 'SA'],
    ['Math.round(s.price)', 3], ['Math.max(...[1, 5, 2])', 5], ['Math.PI > 3', true], ['Number(value) + 1', 13], ['parseInt("12px", 10)', 12],
    ['/^[0-9]+$/.test(value)', true], ['"a1b2".replace(/\\d/g, "")', 'ab'], ['typeof s.name', 'string'], ['typeof nothing', 'undefined'],
    ['new Date(2020, 0, 2).getFullYear()', 2020], ['Date.UTC(1970, 0, 1)', 0], ['["1", "", "2"].filter(Boolean).map(Number).join("+")', '1+2'],
    ['({ a: s.qty }).a', 3], ['JSON.stringify({ a: 1 })', '{"a":1}'], ['Object.keys(s.nested).length', 1], ['"qty" in s', true],
    ['!s.empty', true], ['(12.345).toFixed(1)', '12.3'], ['s.text === "a;b"', true], ['"it\\\'s"', "it's"], ['5 & 3 | 8', 9], ['1 << 3 >> 1', 4],
  ])('%s', (source, expected) => {
    expect(evaluate(source, scope)).toEqual(expected);
  });

  it('sorts a copy', () => {
    expect(evaluate('s.tags.sort()[0]', scope)).toBe('a');
    expect(scope.s.tags).toEqual(['b', 'a']);
  });

  it.each([
    'window', 'fetch("/x")', 'document.cookie', 'globalThis', 'self', 'localStorage.x', 'eval("1")', 'Function("return 1")()',
    's.name["con" + "structor"]("return 1")()', '[]["filter"]["constructor"]("return 1")()', '"".constructor.constructor("return 1")()',
    's.x = 1', 's => 1', '`x`', '1; 2', 'this', 'new Function("return 1")', 'import("x")', 's.tags.map(alert)', 'Object.getPrototypeOf(s)',
    'Object.defineProperty', 'JSON.constructor', 'Math.constructor', 'String.prototype', '"a".repeat(1e9)', 's.tags.push(1)', 's.qty++',
    '(true ? s.name.at : 1)("x")',
  ])('refuses %s', (source) => {
    let result: unknown;
    try {
      result = evaluate(source, scope);
    } catch {
      return;
    }
    // Reading an inherited member gives nothing; it never gives a function.
    expect(result).toBeUndefined();
  });

  it('reads own data only', () => {
    expect(evaluate('s.constructor', scope)).toBeUndefined();
    expect(evaluate('s.__proto__', scope)).toBeUndefined();
    expect(evaluate('s.run', { s: { run: () => 1 } })).toBeUndefined();
  });

  it('gives form data of an event but not the window behind it', () => {
    class FakeEvent { target = Object.assign(new (class Input { value = 'typed'; ownerDocument = { defaultView: 'window' }; })()); view = 'window'; }
    const event = new FakeEvent();
    expect(evaluate('event.target.value', { event })).toBe('typed');
    expect(evaluate('event.view', { event })).toBeUndefined();
    expect(evaluate('event.target.ownerDocument', { event })).toBeUndefined();
    expect(() => evaluate('Object.values(event)', { event })).toThrow(DisallowedExpressionError);
  });

  it('refuses a source that is too deep or too long', () => {
    expect(() => evaluate(`${'('.repeat(5000)}1${')'.repeat(5000)}`, {})).toThrow(DisallowedExpressionError);
    expect(() => evaluate(`${'!'.repeat(5000)}1`, {})).toThrow(DisallowedExpressionError);
    expect(() => evaluate('1+'.repeat(6000), {})).toThrow(DisallowedExpressionError);
  });
});

describe('designer features on the evaluator', () => {
  const escape = "store.name['con' + 'structor']['con' + 'structor']('globalThis.__escaped = true; return true')()";

  it('no longer runs the known way around the old deny list', () => {
    const store = { name: 'x' };
    expect(evaluateDesignerCondition(store, null, {}, escape)).toBe(false);
    expect(evaluateDesignerFormulaValue(escape, store, null)).toBeUndefined();
    expect(validateDesignerFieldNode({ validationRule: escape }, 'v', store)).toBe('Value is invalid.');
    expect((globalThis as Record<string, unknown>).__escaped).toBeUndefined();
  });

  it('keeps a missing name an error in a method call', () => {
    expect(evaluateDesignerCondition({}, null, {}, "!store.name.includes('x')")).toBe(false);
    expect(evaluateDesignerCondition({ name: 'axb' }, null, {}, "store.name.includes('x')")).toBe(true);
  });

  it('skips a validation rule with a typo, as before', () => {
    expect(validateDesignerFieldNode({ validationRule: 'value.length >' }, 'v')).toBeNull();
    expect(validateDesignerFieldNode({ validationRule: 'value.length > 2' }, 'v')).toBe('Value is invalid.');
  });

  it('gives a dynamic action the typed value', async () => {
    const patched: unknown[] = [];
    await executeDynamicAction(
      { id: 'a', type: 'setValue', storePath: 'x', valueSource: 'expression', valueExpression: 'value.trim()' } as Parameters<typeof executeDynamicAction>[0],
      { designerStore: {}, patchStore: (_path, value) => patched.push(value) },
      { target: { value: ' a ' } } as unknown as Event,
    );
    expect(patched).toEqual(['a']);
  });
});
