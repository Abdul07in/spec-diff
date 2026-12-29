import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampRemBase,
  convertCssLengthValues,
  formatCoords,
  formatLength,
  formatPair,
  pxToRemNumber,
} from './units';

test('pxToRemNumber converts pixels cleanly and handles custom base and -0', () => {
  assert.equal(pxToRemNumber(16), 1);
  assert.equal(pxToRemNumber(24), 1.5);
  assert.equal(pxToRemNumber(0), 0);
  assert.equal(pxToRemNumber(-0), 0);
  assert.equal(pxToRemNumber(20, 10), 2);
  assert.equal(pxToRemNumber(194, 16), 12.125);
});

test('formatLength formats single values in px and rem', () => {
  assert.equal(formatLength(16, 'px'), '16px');
  assert.equal(formatLength(16.4, 'px'), '16px');
  assert.equal(formatLength(16.4, 'px', { roundPx: false }), '16.4px');
  assert.equal(formatLength(16, 'rem'), '1rem');
  assert.equal(formatLength(24, 'rem'), '1.5rem');
  assert.equal(formatLength(0, 'rem'), '0rem');
  assert.equal(formatLength(0, 'rem', { includeUnit: false }), '0');
  assert.equal(formatLength(20, 'rem', { remBase: 10 }), '2rem');
});

test('formatPair and formatCoords format dimensions and coordinates in px and rem', () => {
  assert.equal(formatPair(1280, 760, 'px'), '1280×760px');
  assert.equal(formatPair(1280, 760, 'rem'), '80×47.5rem');
  assert.equal(formatPair(640, 194, 'px', ' × ', 16, false), '640 × 194');
  assert.equal(formatCoords(640, 194, 'px'), 'x:640 y:194');
  assert.equal(formatCoords(640, 194, 'rem'), 'x:40rem y:12.125rem');
});

test('convertCssLengthValues converts px tokens to exact rem and leaves other units alone', () => {
  assert.equal(convertCssLengthValues('16px 24px', 'px'), '16px 24px');
  assert.equal(convertCssLengthValues('16px 24px', 'rem'), '1rem 1.5rem');
  assert.equal(convertCssLengthValues('1px solid rgb(15, 23, 42)', 'rem'), '0.0625rem solid rgb(15, 23, 42)');
  assert.equal(convertCssLengthValues('0px none', 'rem'), '0 none');
  assert.equal(convertCssLengthValues('100% auto 1.5em', 'rem'), '100% auto 1.5em');
  assert.equal(convertCssLengthValues('-8px 12px', 'rem'), '-0.5rem 0.75rem');
  assert.equal(convertCssLengthValues('20px', 'rem', 10), '2rem');
});

test('clampRemBase clamps to safe range', () => {
  assert.equal(clampRemBase(4), 8);
  assert.equal(clampRemBase(64), 32);
  assert.equal(clampRemBase(Number.NaN), 16);
  assert.equal(clampRemBase(14), 14);
});
