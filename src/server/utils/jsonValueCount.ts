const QUOTE = 0x22;
const COMMA = 0x2c;
const OPEN_LIST = 0x5b;
const BACKSLASH = 0x5c;
const OPEN_OBJECT = 0x7b;

/**
 * About how many values a JSON text has, without parsing it: its commas and opening brackets outside of
 * strings. Stops soon after `max`.
 */
export const countJsonValues = (json: Buffer, max: number): number => {
  let count = 0;
  for (let index = 0; index < json.length && count <= max; index += 1) {
    const byte = json[index];
    if (byte === QUOTE) {
      index += 1;
      while (index < json.length && json[index] !== QUOTE) index += json[index] === BACKSLASH ? 2 : 1;
    } else if (byte === COMMA || byte === OPEN_LIST || byte === OPEN_OBJECT) count += 1;
  }
  return count;
};
