const NON_BINDING_EXPORT_NAMES = new Set([
  'break', 'case', 'catch', 'class', 'const', 'continue', 'debugger', 'default', 'delete', 'do',
  'else', 'enum', 'export', 'extends', 'false', 'finally', 'for', 'function', 'if', 'implements',
  'import', 'in', 'instanceof', 'interface', 'let', 'new', 'null', 'package', 'private', 'protected',
  'public', 'return', 'static', 'super', 'switch', 'this', 'throw', 'true', 'try', 'typeof', 'var',
  'void', 'while', 'with', 'yield', 'await',
]);

function isLexicalExportName(name: string): boolean {
  return /^[A-Za-z_$][\w$]*$/.test(name) && !NON_BINDING_EXPORT_NAMES.has(name);
}

export function buildRuntimeReexportModule(runtimeKey: string, sourceModule: Record<string, unknown>): string {
  const namedExports = Object.keys(sourceModule).filter(isLexicalExportName).sort();
  const lines = [
    'const __runtime = globalThis.__APPENDO_PACKAGE_RUNTIME__;',
    `if (!__runtime?.${runtimeKey}) {`,
    "  throw new Error('Package UI runtime is not initialized. Reload the app and try again.');",
    '}',
    `const __mod = __runtime.${runtimeKey};`,
  ];
  if ('default' in sourceModule) {
    lines.push('export default __mod["default"];');
  }
  for (const name of namedExports) {
    lines.push(`export const ${name} = __mod[${JSON.stringify(name)}];`);
  }
  return lines.join('\n');
}

export const REACT_RUNTIME_SHIM = `
const __runtime = globalThis.__APPENDO_PACKAGE_RUNTIME__;
if (!__runtime?.React) {
  throw new Error('Package UI runtime is not initialized. Reload the app and try again.');
}
const React = __runtime.React;
export default React;
export const {
  Children,
  Component,
  Fragment,
  Profiler,
  PureComponent,
  StrictMode,
  Suspense,
  cloneElement,
  createContext,
  createElement,
  createFactory,
  createRef,
  forwardRef,
  isValidElement,
  lazy,
  memo,
  startTransition,
  useCallback,
  useContext,
  useDebugValue,
  useDeferredValue,
  useEffect,
  useId,
  useImperativeHandle,
  useInsertionEffect,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
  use,
  version,
} = React;
`.trim();

export const JSX_RUNTIME_SHIM = `
const __runtime = globalThis.__APPENDO_PACKAGE_RUNTIME__;
if (!__runtime?.ReactJSXRuntime) {
  throw new Error('Package UI JSX runtime is not initialized. Reload the app and try again.');
}
export const jsx = __runtime.ReactJSXRuntime.jsx;
export const jsxs = __runtime.ReactJSXRuntime.jsxs;
export const jsxDEV = __runtime.ReactJSXRuntime.jsxDEV;
export const Fragment = __runtime.ReactJSXRuntime.Fragment;
`.trim();

const RUNTIME_KEY_BY_SPECIFIER: Record<string, string> = {
  'react-dom': 'ReactDOM',
  'react-router-dom': 'ReactRouterDOM',
  '@heroui/react': 'HeroUIReact',
  '@tanstack/react-query': 'ReactQuery',
  'lucide-react': 'LucideReact',
};

const shimCache = new Map<string, string>();

export function isPackageRuntimeSpecifier(specifier: string): boolean {
  return specifier === 'react'
    || specifier === 'react/jsx-runtime'
    || specifier === 'react/jsx-dev-runtime'
    || specifier in RUNTIME_KEY_BY_SPECIFIER;
}

export async function packageRuntimeShimSource(specifier: string): Promise<string> {
  const cached = shimCache.get(specifier);
  if (cached) return cached;
  let source: string;
  if (specifier === 'react') {
    source = REACT_RUNTIME_SHIM;
  } else if (specifier === 'react/jsx-runtime' || specifier === 'react/jsx-dev-runtime') {
    source = JSX_RUNTIME_SHIM;
  } else {
    const runtimeKey = RUNTIME_KEY_BY_SPECIFIER[specifier];
    if (!runtimeKey) {
      throw new Error(`No package runtime slot for "${specifier}".`);
    }
    const imported = await import(specifier) as Record<string, unknown>;
    source = buildRuntimeReexportModule(runtimeKey, imported);
  }
  shimCache.set(specifier, source);
  return source;
}
