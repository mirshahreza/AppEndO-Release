import { ISOLATE_CODEC_SOURCE } from './isolateCodec';

/**
 * Runs first inside every isolate context. It takes the raw host bridge off the global object and
 * leaves one `globalThis.__isolate` helper that the surface prelude (Server Function, edge domain
 * action, …) captures and deletes before user code runs. Only JSON text crosses the bridge.
 */
const ISOLATE_BASE_PRELUDE = String.raw`
(() => {
  const host = globalThis.__isolateHost;
  const rawData = globalThis.__isolateData;
  delete globalThis.__isolateHost;
  delete globalThis.__isolateData;
  ${ISOLATE_CODEC_SOURCE}
  globalThis.__isolate = {
    data: decode(rawData),
    encode,
    decode,
    call: (name, value) => host.call(String(name), encode(value)).then(decode),
    sync: (name, value) => {
      const reply = decode(host.sync(String(name), encode(value)));
      if (!reply.ok) throw new Error(reply.error);
      return reply.value;
    },
    log: (level, text) => host.log(String(level), String(text)),
  };
})();
`;

/**
 * Source of each pooled worker thread. The worker is only a host: user code never runs on its
 * V8 isolate. It runs inside QuickJS compiled to WebAssembly (quickjs-emscripten, sync variant),
 * which has no file system, network, process or `require` by construction. The wasm module loads
 * once per worker; every run gets a fresh runtime + context, so nothing is shared between runs.
 *
 * The worker source is a plain string run with `new Worker(source, { eval: true })` (there is no
 * real file path to import a TS module from), so the helpers it needs are written inline here.
 *
 * Worker-local sync capabilities (no main-thread round trip):
 * - `regexMatch` / `validateSchema` mirror src/server/utils/safeRegex.ts and jsonSchemaValidate.ts
 *   (same limits and error shapes; keep them in step if either changes).
 * - `resolveModule` reads developer-library source text from the run's `libsRoot` only (CommonJS
 *   resolution limited to that folder). The isolate gets source text, never file access.
 */
export const ISOLATE_WORKER_SOURCE = String.raw`
const { parentPort, workerData } = require('worker_threads');
const nodePath = require('path');
const nodeFs = require('fs');
const { builtinModules, createRequire } = require('module');
// An eval'd worker resolves packages from the current directory; resolve them from the host
// module's own location instead, so a changed working directory cannot break the engine.
const hostRequire = createRequire(workerData.moduleBase);
const { RE2 } = hostRequire('re2-wasm');
const Ajv = hostRequire('ajv').default;
const addFormats = hostRequire('ajv-formats').default;
const { newQuickJSWASMModuleFromVariant } = hostRequire('quickjs-emscripten-core');
const quickjsVariantExport = hostRequire('@jitl/quickjs-wasmfile-release-sync');
const quickjsVariant = quickjsVariantExport.default || quickjsVariantExport;

const BASE_PRELUDE = ${JSON.stringify(ISOLATE_BASE_PRELUDE)};
const DEFAULT_MAX_STACK_BYTES = 1024 * 1024;
const MAX_HOST_CALLS_PER_RUN = 10000;

${ISOLATE_CODEC_SOURCE}

const SAFE_REGEX_MAX_PATTERN_LENGTH = 500;
const SAFE_REGEX_MAX_SUBJECT_LENGTH = 100000;

const toSafeRegexMatch = (m) => {
  const namedGroups = {};
  const groupsObj = m.groups || {};
  Object.keys(groupsObj).forEach((key) => {
    if (groupsObj[key] !== undefined) namedGroups[key] = groupsObj[key];
  });
  return {
    match: m[0],
    index: m.index,
    groups: Array.from(m).slice(1).map((g) => (g === undefined ? null : g)),
    namedGroups,
  };
};

const regexMatch = (pattern, text, options) => {
  options = options || {};
  if (typeof pattern !== 'string' || typeof text !== 'string') {
    return { ok: false, errorCode: 'INVALID_PATTERN', message: 'pattern and text must be strings.' };
  }
  if (pattern.length > SAFE_REGEX_MAX_PATTERN_LENGTH) {
    return { ok: false, errorCode: 'PATTERN_TOO_LONG', message: 'Pattern exceeds ' + SAFE_REGEX_MAX_PATTERN_LENGTH + ' character limit.' };
  }
  if (text.length > SAFE_REGEX_MAX_SUBJECT_LENGTH) {
    return { ok: false, errorCode: 'SUBJECT_TOO_LONG', message: 'Subject exceeds ' + SAFE_REGEX_MAX_SUBJECT_LENGTH + ' character limit.' };
  }
  const requestedFlags = String(options.flags || '').replace(/[gu]/g, '');
  const wantsGlobal = options.global === true || String(options.flags || '').indexOf('g') !== -1;
  const re2Flags = requestedFlags + 'u' + (wantsGlobal ? 'g' : '');
  let re2;
  try {
    re2 = new RE2(pattern, re2Flags);
  } catch (error) {
    return { ok: false, errorCode: 'INVALID_PATTERN', message: (error && error.message) || 'Invalid regular expression.' };
  }
  const matches = [];
  if (!wantsGlobal) {
    const m = re2.exec(text);
    if (m) matches.push(toSafeRegexMatch(m));
    return { ok: true, matched: matches.length > 0, matches };
  }
  let m;
  let guard = 0;
  while ((m = re2.exec(text)) !== null) {
    matches.push(toSafeRegexMatch(m));
    if (m[0].length === 0) re2.lastIndex += 1;
    if (++guard > SAFE_REGEX_MAX_SUBJECT_LENGTH + 1) break;
  }
  return { ok: true, matched: matches.length > 0, matches };
};

const SCHEMA_CACHE_MAX = 50;
const schemaCache = new Map();

const canonicalJson = (value) => JSON.stringify(value, (_key, item) => (
  item && typeof item === 'object' && !Array.isArray(item)
    ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => (a < b ? -1 : 1)))
    : item
)) ?? 'undefined';

const compileSchema = (schema) => {
  const patterns = [];
  const regExp = Object.assign((pattern) => {
    const re2 = new RE2(pattern, 'u');
    patterns.push(re2);
    return re2;
  }, { code: 'new RE2' });
  const dispose = () => { for (const re2 of patterns) re2.wrapper.delete(); };
  try {
    const ajv = new Ajv({ strict: false, allErrors: true, code: { regExp } });
    addFormats(ajv);
    // Ajv compares every item with every other.
    ajv.removeKeyword('uniqueItems');
    ajv.addKeyword({
      keyword: 'uniqueItems',
      type: 'array',
      schemaType: 'boolean',
      validate: (isUnique, items) => !isUnique || new Set(items.map(canonicalJson)).size === items.length,
      error: { message: 'must NOT have duplicate items' },
    });
    return { validate: ajv.compile(schema), dispose };
  } catch (error) {
    dispose();
    throw error;
  }
};

const compiledSchema = (schema) => {
  const key = JSON.stringify(schema);
  const compiled = schemaCache.get(key) || compileSchema(schema);
  schemaCache.delete(key);
  schemaCache.set(key, compiled);
  if (schemaCache.size > SCHEMA_CACHE_MAX) {
    const [oldestKey, oldest] = schemaCache.entries().next().value;
    schemaCache.delete(oldestKey);
    oldest.dispose();
  }
  return compiled.validate;
};

const validateSchema = (schema, value) => {
  if (schema === null || typeof schema !== 'object' || Object.keys(schema).length === 0) {
    return { valid: true };
  }
  let validateFn;
  try {
    validateFn = compiledSchema(schema);
  } catch (error) {
    return { valid: false, errors: ['SCHEMA_INVALID: ' + ((error && error.message) || 'could not compile schema')] };
  }
  const ok = validateFn(value);
  if (ok) return { valid: true };
  return { valid: false, errors: (validateFn.errors || []).map((e) => ((e.instancePath || '/') + ' ' + (e.message || 'is invalid')).trim()) };
};

// ---- Developer libraries: CommonJS resolution limited to libsRoot -------------------------

const BUILTIN_MODULES = new Set(builtinModules);
const moduleSourceCache = new Map();
const MODULE_SOURCE_CACHE_MAX = 500;

const isInside = (root, target) => {
  const relative = nodePath.relative(root, target);
  return relative === '' || (!relative.startsWith('..') && !nodePath.isAbsolute(relative));
};
const statOrNull = (target) => {
  try { return nodeFs.statSync(target); } catch { return null; }
};
const isFile = (target) => Boolean(statOrNull(target)?.isFile());
const isDirectory = (target) => Boolean(statOrNull(target)?.isDirectory());
const readManifest = (directory) => {
  const manifestPath = nodePath.join(directory, 'package.json');
  if (!isFile(manifestPath)) return null;
  try { return JSON.parse(nodeFs.readFileSync(manifestPath, 'utf8')); } catch { return null; }
};
const tryFile = (target) => {
  for (const candidate of [target, target + '.js', target + '.cjs', target + '.json']) {
    if (isFile(candidate)) return candidate;
  }
  return null;
};
const tryDirectory = (directory) => {
  if (!isDirectory(directory)) return null;
  const manifest = readManifest(directory);
  if (manifest && typeof manifest.main === 'string') {
    const fromMain = tryFile(nodePath.join(directory, manifest.main))
      || tryFile(nodePath.join(directory, manifest.main, 'index'));
    if (fromMain) return fromMain;
  }
  return tryFile(nodePath.join(directory, 'index'));
};
const pickExportTarget = (entry) => {
  if (typeof entry === 'string') return entry;
  if (Array.isArray(entry)) {
    for (const item of entry) {
      const target = pickExportTarget(item);
      if (target) return target;
    }
    return null;
  }
  if (entry && typeof entry === 'object') {
    for (const condition of ['require', 'node', 'default']) {
      if (Object.prototype.hasOwnProperty.call(entry, condition)) {
        const target = pickExportTarget(entry[condition]);
        if (target) return target;
      }
    }
  }
  return null;
};
const resolvePackageEntry = (packageDirectory, subpath) => {
  const manifest = readManifest(packageDirectory);
  if (manifest && manifest.exports !== undefined && manifest.exports !== null) {
    const exportsField = manifest.exports;
    const isSubpathMap = typeof exportsField === 'object' && !Array.isArray(exportsField)
      && Object.keys(exportsField).some((key) => key.startsWith('.'));
    let target = null;
    if (!isSubpathMap) {
      target = subpath === '.' ? pickExportTarget(exportsField) : null;
    } else if (Object.prototype.hasOwnProperty.call(exportsField, subpath)) {
      target = pickExportTarget(exportsField[subpath]);
    } else {
      for (const key of Object.keys(exportsField)) {
        if (key.endsWith('*') && subpath.startsWith(key.slice(0, -1))) {
          const pattern = pickExportTarget(exportsField[key]);
          if (pattern) target = pattern.split('*').join(subpath.slice(key.length - 1));
          break;
        }
      }
    }
    return target ? tryFile(nodePath.join(packageDirectory, target)) : null;
  }
  if (subpath === '.') return tryDirectory(packageDirectory);
  const target = nodePath.join(packageDirectory, subpath);
  return tryFile(target) || tryDirectory(target);
};

const resolveModule = (libsRoot, fromId, specifier) => {
  if (typeof specifier !== 'string' || !specifier.trim()) {
    throw new Error('require() needs a module name.');
  }
  if (specifier.startsWith('node:')) {
    throw new Error('Module "' + specifier + '" is a Node.js built-in and is not available in the Server Function sandbox.');
  }
  const rootPath = nodePath.resolve(libsRoot);
  const root = statOrNull(rootPath) ? nodeFs.realpathSync(rootPath) : rootPath;
  const fromDirectory = typeof fromId === 'string' && fromId
    ? nodePath.dirname(nodePath.resolve(root, fromId))
    : root;
  let file = null;
  if (specifier === '.' || specifier === '..' || specifier.startsWith('./') || specifier.startsWith('../')) {
    const target = nodePath.resolve(fromDirectory, specifier);
    file = tryFile(target) || tryDirectory(target);
  } else if (nodePath.isAbsolute(specifier) || /^[A-Za-z]:/.test(specifier) || specifier.startsWith('\\')) {
    throw new Error('require() accepts library names or relative paths only, not "' + specifier + '".');
  } else {
    const segments = specifier.split('/');
    const packageName = specifier.startsWith('@') ? segments.slice(0, 2).join('/') : segments[0];
    const rest = segments.slice(specifier.startsWith('@') ? 2 : 1).join('/');
    const subpath = rest ? './' + rest : '.';
    let directory = fromDirectory;
    while (isInside(root, directory)) {
      const packageDirectory = nodePath.join(directory, 'node_modules', packageName);
      if (isDirectory(packageDirectory)) {
        file = resolvePackageEntry(packageDirectory, subpath);
        if (file) break;
      }
      const parent = nodePath.dirname(directory);
      if (parent === directory) break;
      directory = parent;
    }
    if (!file && BUILTIN_MODULES.has(packageName)) {
      throw new Error('Module "' + specifier + '" is a Node.js built-in and is not available in the Server Function sandbox.');
    }
  }
  if (!file) {
    throw new Error('Cannot find module "' + specifier + '" in the developer libraries.');
  }
  const realFile = nodeFs.realpathSync(file);
  if (!isInside(root, realFile)) {
    throw new Error('Module "' + specifier + '" resolves outside the developer libraries folder.');
  }
  let source = moduleSourceCache.get(realFile);
  if (source === undefined) {
    source = nodeFs.readFileSync(realFile, 'utf8');
    moduleSourceCache.set(realFile, source);
    if (moduleSourceCache.size > MODULE_SOURCE_CACHE_MAX) {
      moduleSourceCache.delete(moduleSourceCache.keys().next().value);
    }
  }
  return {
    id: nodePath.relative(root, realFile).split(nodePath.sep).join('/'),
    source,
    json: realFile.endsWith('.json'),
  };
};

const SYNC_HANDLERS = {
  regexMatch: (args) => regexMatch(args[0], args[1], args[2]),
  validateSchema: (args) => validateSchema(args[0], args[1]),
  resolveModule: (args, job) => {
    if (!job.libsRoot) throw new Error('Developer libraries are not available in this run.');
    return resolveModule(job.libsRoot, args[0], args[1]);
  },
};

// ---- Runs -----------------------------------------------------------------------------------

let quickjsModulePromise = null;
const getQuickJS = () => {
  if (!quickjsModulePromise) quickjsModulePromise = newQuickJSWASMModuleFromVariant(quickjsVariant);
  return quickjsModulePromise;
};

const readErrorDump = (context, handle) => {
  try {
    return context.dump(handle);
  } catch {
    return { name: 'Error', message: 'Unknown error' };
  } finally {
    try { handle.dispose(); } catch { /* ignore */ }
  }
};

const toFailure = (dumped, job, state) => {
  if (state.timedOut) {
    return { name: 'TimeoutError', message: job.label + ' timed out after ' + job.timeoutMs + 'ms.' };
  }
  const isObject = dumped && typeof dumped === 'object';
  const message = isObject && typeof dumped.message === 'string' ? dumped.message : String(dumped);
  const name = isObject && typeof dumped.name === 'string' ? dumped.name : 'Error';
  if (/out of memory/i.test(message)) {
    state.outOfMemory = true;
    return { name: 'MemoryLimitError', message: 'Memory limit exceeded (' + job.memoryLimitMb + 'MB).' };
  }
  const stack = isObject && typeof dumped.stack === 'string' ? dumped.stack : '';
  const stackLine = stack.split('\n').map((line) => line.trim()).find((line) => line.startsWith('at ')) || '';
  return { name, message, stackLine };
};

class RunFailure extends Error {
  constructor(failure) {
    super(failure.message);
    this.failure = failure;
  }
}

const runJob = async (job) => {
  const QuickJS = await getQuickJS();
  const state = { timedOut: false, outOfMemory: false };
  const runtime = QuickJS.newRuntime();
  runtime.setMemoryLimit(job.memoryLimitMb * 1024 * 1024);
  runtime.setMaxStackSize(job.maxStackBytes || DEFAULT_MAX_STACK_BYTES);
  let budgetMs = job.timeoutMs;
  let usedMs = 0;
  let sliceStart = Date.now();
  runtime.setInterruptHandler(() => {
    if (usedMs + (Date.now() - sliceStart) > budgetMs) {
      state.timedOut = true;
      return true;
    }
    return false;
  });
  const runSlice = (fn) => {
    sliceStart = Date.now();
    try {
      return fn();
    } finally {
      usedMs += Date.now() - sliceStart;
    }
  };

  const context = runtime.newContext();
  const pendingCalls = new Map();
  let nextCallId = 0;
  let wake = null;
  const wakeUp = () => {
    if (wake) {
      const resolveWake = wake;
      wake = null;
      resolveWake();
    }
  };

  const settleCall = (id, payload, errorMessage) => {
    const entry = pendingCalls.get(id);
    if (!entry) return;
    pendingCalls.delete(id);
    if (entry.timer) clearTimeout(entry.timer);
    runSlice(() => {
      if (typeof errorMessage === 'string') {
        const errorHandle = context.newError(errorMessage);
        entry.deferred.reject(errorHandle);
        errorHandle.dispose();
      } else {
        const valueHandle = context.newString(payload);
        entry.deferred.resolve(valueHandle);
        valueHandle.dispose();
      }
    });
    entry.deferred.dispose();
    wakeUp();
  };

  const onHostReply = (message) => {
    if (!message || message.type !== 'hostCallResult' || message.jobId !== job.jobId) return;
    settleCall(message.id, message.payload, message.error);
  };
  parentPort.on('message', onHostReply);

  let resultHandle = null;
  let retire = false;
  let reply;
  try {
    const hostObject = context.newObject();
    const callFn = context.newFunction('call', (nameHandle, payloadHandle) => {
      const name = context.getString(nameHandle);
      const payload = context.getString(payloadHandle);
      if (nextCallId >= MAX_HOST_CALLS_PER_RUN) {
        throw new Error(job.label + ' made more than ' + MAX_HOST_CALLS_PER_RUN + ' calls to the server.');
      }
      const id = ++nextCallId;
      const deferred = context.newPromise();
      const entry = { deferred, timer: null };
      pendingCalls.set(id, entry);
      const callTimeout = job.hostCallTimeouts && job.hostCallTimeouts[name];
      if (callTimeout) {
        entry.timer = setTimeout(() => settleCall(id, undefined, callTimeout.message), callTimeout.ms);
      }
      parentPort.postMessage({ type: 'hostCall', jobId: job.jobId, id, name, payload });
      return deferred.handle.dup();
    });
    const syncFn = context.newFunction('sync', (nameHandle, payloadHandle) => {
      const name = context.getString(nameHandle);
      let replyValue;
      try {
        const handler = Object.prototype.hasOwnProperty.call(SYNC_HANDLERS, name) ? SYNC_HANDLERS[name] : null;
        if (!handler) throw new Error('Unknown host function "' + name + '".');
        const args = decode(context.getString(payloadHandle));
        replyValue = { ok: true, value: handler(Array.isArray(args) ? args : [], job) };
      } catch (error) {
        replyValue = { ok: false, error: (error && error.message) || 'Host function failed.' };
      }
      return context.newString(encode(replyValue));
    });
    const logFn = context.newFunction('log', (levelHandle, textHandle) => {
      const level = context.getString(levelHandle);
      const text = context.getString(textHandle);
      if (level === 'error') console.error(text);
      else console.log(text);
    });
    context.setProp(hostObject, 'call', callFn);
    context.setProp(hostObject, 'sync', syncFn);
    context.setProp(hostObject, 'log', logFn);
    callFn.dispose();
    syncFn.dispose();
    logFn.dispose();
    context.setProp(context.global, '__isolateHost', hostObject);
    hostObject.dispose();
    const dataHandle = context.newString(job.data);
    context.setProp(context.global, '__isolateData', dataHandle);
    dataHandle.dispose();

    const evalStep = (source, filename) => {
      const result = runSlice(() => context.evalCode(source, filename));
      if (result.error) {
        throw new RunFailure(toFailure(readErrorDump(context, result.error), job, state));
      }
      return result.value;
    };

    evalStep(BASE_PRELUDE, 'isolate-base.js').dispose();
    evalStep(job.prelude, 'isolate-prelude.js').dispose();
    resultHandle = evalStep(job.code, job.filename);

    let stalled = false;
    for (;;) {
      const jobsResult = runSlice(() => runtime.executePendingJobs());
      if (jobsResult.error) {
        const failure = toFailure(readErrorDump(context, jobsResult.error), job, state);
        throw new RunFailure(failure);
      }
      const promiseState = context.getPromiseState(resultHandle);
      if (promiseState.type === 'fulfilled') {
        if (!promiseState.notAPromise) promiseState.value.dispose();
        break;
      }
      if (promiseState.type === 'rejected') {
        throw new RunFailure(toFailure(readErrorDump(context, promiseState.error), job, state));
      }
      if (pendingCalls.size === 0) {
        stalled = true;
        break;
      }
      await new Promise((resolveWake) => { wake = resolveWake; });
    }

    // Reading the captured output is host work, not user time: give it its own small budget.
    budgetMs = usedMs + 1000;
    const outputHandle = evalStep('typeof __isolateOutput === "function" ? __isolateOutput() : undefined', 'isolate-output.js');
    const output = context.typeof(outputHandle) === 'string' ? context.getString(outputHandle) : encode(undefined);
    outputHandle.dispose();
    reply = { ok: true, output, stalled };
  } catch (error) {
    const failure = error instanceof RunFailure
      ? error.failure
      : { name: 'Error', message: (error && error.message) || 'Isolate run failed.' };
    reply = { ok: false, error: failure.message, errorName: failure.name, errorStackLine: failure.stackLine || '' };
  } finally {
    parentPort.off('message', onHostReply);
    for (const entry of pendingCalls.values()) {
      if (entry.timer) clearTimeout(entry.timer);
      try { entry.deferred.dispose(); } catch { /* ignore */ }
    }
    pendingCalls.clear();
    try {
      if (resultHandle && resultHandle.alive) resultHandle.dispose();
      context.dispose();
      runtime.dispose();
    } catch {
      // A runtime that cannot be torn down cleanly (e.g. after running out of memory) may leave
      // the wasm module in a bad state: retire this worker instead of reusing it.
      retire = true;
    }
    if (state.outOfMemory) retire = true;
  }
  return Object.assign(reply, { retire });
};

parentPort.on('message', (message) => {
  if (!message || message.type !== 'run') return;
  runJob(message)
    .then((reply) => {
      parentPort.postMessage(Object.assign({ type: 'done', jobId: message.jobId }, reply));
    })
    .catch((error) => {
      parentPort.postMessage({
        type: 'done',
        jobId: message.jobId,
        ok: false,
        error: (error && error.message) || 'Isolate worker failed.',
        errorName: 'Error',
        errorStackLine: '',
        retire: true,
      });
    });
});

getQuickJS().then(
  () => parentPort.postMessage({ type: 'ready' }),
  (error) => parentPort.postMessage({ type: 'failed', error: (error && error.message) || 'Could not load QuickJS.' }),
);
`;
