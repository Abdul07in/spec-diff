'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  clampRemBase,
  convertCssLengthValues,
  DEFAULT_REM_BASE,
  formatCoords,
  formatLength,
  formatPair,
  type LengthUnit,
} from '../utils/units';

const UNIT_STORAGE_KEY = 'specdiff-unit';
const REM_BASE_STORAGE_KEY = 'specdiff-rem-base';

interface UnitContextValue {
  unit: LengthUnit;
  remBase: number;
  setUnit: (next: LengthUnit) => void;
  toggleUnit: () => void;
  setRemBase: (next: number) => void;
  fmt: (px: number, options?: { includeUnit?: boolean; roundPx?: boolean; maxDecimals?: number }) => string;
  fmtPair: (a: number, b: number, separator?: string, includeUnit?: boolean) => string;
  fmtCoords: (x: number, y: number) => string;
  convertCss: (value: string) => string;
}

const UnitContext = createContext<UnitContextValue | null>(null);

export function UnitProvider({ children }: { children: ReactNode }) {
  const [unit, setUnitState] = useState<LengthUnit>('px');
  const [remBase, setRemBaseState] = useState<number>(DEFAULT_REM_BASE);

  // Hydrate saved unit preference from localStorage on mount
  useEffect(() => {
    try {
      const savedUnit = window.localStorage.getItem(UNIT_STORAGE_KEY);
      if (savedUnit === 'px' || savedUnit === 'rem') {
        setUnitState(savedUnit);
      }
      const savedBase = window.localStorage.getItem(REM_BASE_STORAGE_KEY);
      if (savedBase !== null) {
        const parsed = Number(savedBase);
        if (Number.isFinite(parsed)) {
          setRemBaseState(clampRemBase(parsed));
        }
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  // Keep multiple browser tabs synchronized
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === UNIT_STORAGE_KEY) {
        setUnitState(e.newValue === 'rem' ? 'rem' : 'px');
      } else if (e.key === REM_BASE_STORAGE_KEY && e.newValue !== null) {
        const parsed = Number(e.newValue);
        if (Number.isFinite(parsed)) {
          setRemBaseState(clampRemBase(parsed));
        }
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const setUnit = useCallback((next: LengthUnit) => {
    setUnitState(next);
    try {
      window.localStorage.setItem(UNIT_STORAGE_KEY, next);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const toggleUnit = useCallback(() => {
    setUnit(unit === 'px' ? 'rem' : 'px');
  }, [unit, setUnit]);

  const setRemBase = useCallback((next: number) => {
    const clamped = clampRemBase(next);
    setRemBaseState(clamped);
    try {
      window.localStorage.setItem(REM_BASE_STORAGE_KEY, String(clamped));
    } catch {
      // Ignore storage errors
    }
  }, []);

  const value = useMemo<UnitContextValue>(
    () => ({
      unit,
      remBase,
      setUnit,
      toggleUnit,
      setRemBase,
      fmt: (px, options) => formatLength(px, unit, { remBase, ...options }),
      fmtPair: (a, b, separator = '×', includeUnit = true) =>
        formatPair(a, b, unit, separator, remBase, includeUnit),
      fmtCoords: (x, y) => formatCoords(x, y, unit, remBase),
      convertCss: (cssValue) => convertCssLengthValues(cssValue, unit, remBase),
    }),
    [unit, remBase, setUnit, toggleUnit, setRemBase],
  );

  return <UnitContext.Provider value={value}>{children}</UnitContext.Provider>;
}

export function useUnit(): UnitContextValue {
  const ctx = useContext(UnitContext);
  if (!ctx) {
    return {
      unit: 'px',
      remBase: DEFAULT_REM_BASE,
      setUnit: () => {},
      toggleUnit: () => {},
      setRemBase: () => {},
      fmt: (px, options) => formatLength(px, 'px', options),
      fmtPair: (a, b, separator = '×', includeUnit = true) =>
        formatPair(a, b, 'px', separator, DEFAULT_REM_BASE, includeUnit),
      fmtCoords: (x, y) => formatCoords(x, y, 'px', DEFAULT_REM_BASE),
      convertCss: (cssValue) => cssValue,
    };
  }
  return ctx;
}
