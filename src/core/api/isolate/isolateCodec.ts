/**
 * Data crosses the isolate boundary only as JSON text. Dates survive the trip as a tagged object
 * so code inside the isolate still gets a real `Date` (and the host gets one back). The same rules
 * run inside the isolate: see `ISOLATE_CODEC_SOURCE`, which must stay in step with these two
 * functions.
 */
export const ISOLATE_DATE_TAG = '__isolateDate';

function encodeReplacer(this: Record<string, unknown>, key: string, value: unknown): unknown {
  const raw = this[key];
  if (raw instanceof Date) {
    return { [ISOLATE_DATE_TAG]: Number.isNaN(raw.getTime()) ? null : raw.toISOString() };
  }
  if (typeof value === 'bigint') {
    return value.toString();
  }
  return value;
}

const decodeReviver = (_key: string, value: unknown): unknown => {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const record = value as Record<string, unknown>;
    const keys = Object.keys(record);
    if (keys.length === 1 && keys[0] === ISOLATE_DATE_TAG) {
      const iso = record[ISOLATE_DATE_TAG];
      return typeof iso === 'string' ? new Date(iso) : new Date(Number.NaN);
    }
  }
  return value;
};

/** Wraps the value so `undefined` survives as "no value" instead of failing to serialize. */
export const encodeIsolateValue = (value: unknown): string => JSON.stringify({ v: value }, encodeReplacer);

export const decodeIsolateValue = (text: string): unknown => {
  const parsed = JSON.parse(text, decodeReviver) as { v?: unknown };
  return parsed?.v;
};

/** Plain JavaScript run first inside every isolate: the same codec as above. */
export const ISOLATE_CODEC_SOURCE = String.raw`
const DATE_TAG = '${ISOLATE_DATE_TAG}';
const encode = (value) => JSON.stringify({ v: value }, function (key, current) {
  const raw = this[key];
  if (raw instanceof Date) {
    return { [DATE_TAG]: Number.isNaN(raw.getTime()) ? null : raw.toISOString() };
  }
  if (typeof current === 'bigint') return current.toString();
  return current;
});
const decode = (text) => JSON.parse(text, (key, current) => {
  if (current && typeof current === 'object' && !Array.isArray(current)) {
    const keys = Object.keys(current);
    if (keys.length === 1 && keys[0] === DATE_TAG) {
      return typeof current[DATE_TAG] === 'string' ? new Date(current[DATE_TAG]) : new Date(NaN);
    }
  }
  return current;
}).v;
`;
