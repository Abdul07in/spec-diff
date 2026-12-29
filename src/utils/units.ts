export type LengthUnit = 'px' | 'rem';

export const DEFAULT_REM_BASE = 16;

export function clampRemBase(raw: number): number {
  if (!Number.isFinite(raw)) return DEFAULT_REM_BASE;
  return Math.min(32, Math.max(8, Math.round(raw * 10) / 10));
}

function cleanZero(n: number): number {
  return Object.is(n, -0) || Math.abs(n) < 1e-9 ? 0 : n;
}

function formatTrimmed(n: number, maxDecimals: number): string {
  const safe = cleanZero(n);
  if (safe === 0) return '0';
  const factor = 10 ** maxDecimals;
  const rounded = cleanZero(Math.round(safe * factor) / factor);
  return rounded.toFixed(maxDecimals).replace(/\.?0+$/, '');
}

/**
 * Converts a pixel value to rem, rounded cleanly to avoid floating-point noise.
 */
export function pxToRemNumber(
  px: number,
  remBase = DEFAULT_REM_BASE,
  maxDecimals = 3,
): number {
  if (!Number.isFinite(px)) return 0;
  const base = clampRemBase(remBase);
  const factor = 10 ** maxDecimals;
  return cleanZero(Math.round((px / base) * factor) / factor);
}

/**
 * Formats a single pixel measurement in the active display unit (`px` or `rem`).
 */
export function formatLength(
  px: number,
  unit: LengthUnit,
  options: { remBase?: number; includeUnit?: boolean; roundPx?: boolean; maxDecimals?: number } = {},
): string {
  if (!Number.isFinite(px)) return options.includeUnit === false ? '0' : `0${unit}`;
  const {
    remBase = DEFAULT_REM_BASE,
    includeUnit = true,
    roundPx = true,
    maxDecimals = 3,
  } = options;

  if (unit === 'rem') {
    const val = formatTrimmed(px / clampRemBase(remBase), maxDecimals);
    return includeUnit ? `${val}rem` : val;
  }

  const num = roundPx ? Math.round(px) : Math.round(px * 10) / 10;
  const val = formatTrimmed(num, 1);
  return includeUnit ? `${val}px` : val;
}

/**
 * Formats a width × height pair in the active unit (e.g. `1280×760px` or `80×47.5rem`).
 */
export function formatPair(
  a: number,
  b: number,
  unit: LengthUnit,
  separator = '×',
  remBase = DEFAULT_REM_BASE,
  includeUnit = true,
): string {
  const first = formatLength(a, unit, { remBase, includeUnit: false });
  const second = formatLength(b, unit, { remBase, includeUnit: false });
  return includeUnit ? `${first}${separator}${second}${unit}` : `${first}${separator}${second}`;
}

/**
 * Formats an (x, y) coordinate pair (e.g. `x:640 y:194` or `x:40rem y:12.125rem`).
 */
export function formatCoords(
  x: number,
  y: number,
  unit: LengthUnit,
  remBase = DEFAULT_REM_BASE,
): string {
  if (unit === 'rem') {
    const fx = formatLength(x, 'rem', { remBase });
    const fy = formatLength(y, 'rem', { remBase });
    return `x:${fx} y:${fy}`;
  }
  return `x:${Math.round(x)} y:${Math.round(y)}`;
}

/**
 * Converts `<number>px` tokens inside a CSS value string to `rem` when `unit === 'rem'`.
 * Leaves colors, percentages, URLs, and already-relative units untouched.
 */
export function convertCssLengthValues(
  value: string,
  unit: LengthUnit,
  remBase = DEFAULT_REM_BASE,
): string {
  if (unit === 'px' || !value || !value.includes('px')) return value;
  const base = clampRemBase(remBase);
  return value.replace(/(-?\d*\.?\d+)px\b/g, (_match, rawNum: string) => {
    const num = Number(rawNum);
    if (!Number.isFinite(num)) return _match;
    if (num === 0) return '0';
    return `${formatTrimmed(num / base, 4)}rem`;
  });
}
