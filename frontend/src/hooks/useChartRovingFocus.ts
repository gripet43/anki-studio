import { useCallback, useEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { getClosestFromTarget } from '../utils/domTarget';

export function stepRovingIndex(
  current: number,
  key: string,
  count: number,
  isRtl = false,
): number | null {
  if (count <= 0) return null;
  const clamped = Math.max(0, Math.min(count - 1, current));
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  if (key === 'ArrowRight') {
    const delta = isRtl ? -1 : 1;
    return Math.max(0, Math.min(count - 1, clamped + delta));
  }
  if (key === 'ArrowLeft') {
    const delta = isRtl ? 1 : -1;
    return Math.max(0, Math.min(count - 1, clamped + delta));
  }
  return null;
}

export interface UseChartRovingFocusOptions {
  count: number;
  initialIndex?: number;
  onFocusMove?: (index: number, element: (HTMLElement | SVGElement) | null) => void;
}

export function useChartRovingFocus<T extends HTMLElement | SVGElement = HTMLElement>({
  count,
  initialIndex = 0,
  onFocusMove,
}: UseChartRovingFocusOptions) {
  const [activeIndex, setActiveIndex] = useState<number>(() =>
    count > 0 ? Math.max(0, Math.min(count - 1, initialIndex)) : 0,
  );
  const itemRefs = useRef<Array<T | null>>([]);
  const refCallbacksRef = useRef<Array<(el: T | null) => void>>([]);
  const userInteractedRef = useRef(false);

  useEffect(() => {
    itemRefs.current.length = count;
    refCallbacksRef.current.length = count;
    setActiveIndex((prev) => {
      if (count <= 0) return 0;
      if (!userInteractedRef.current) {
        return Math.max(0, Math.min(count - 1, initialIndex));
      }
      return Math.max(0, Math.min(count - 1, prev));
    });
  }, [count, initialIndex]);

  const safeActiveIndex = count > 0 ? Math.max(0, Math.min(count - 1, activeIndex)) : 0;

  const setItemRef = useCallback(
    (index: number) => {
      if (!refCallbacksRef.current[index]) {
        refCallbacksRef.current[index] = (el: T | null) => {
          itemRefs.current[index] = el;
        };
      }
      return refCallbacksRef.current[index];
    },
    [],
  );

  const handleKeyDown = useCallback(
    (index: number, event: KeyboardEvent<T>) => {
      const explicitDirEl = getClosestFromTarget(event.currentTarget, '[dir]');
      const explicitDir = explicitDirEl?.getAttribute('dir');
      let isRtl = false;
      if (explicitDir === 'rtl' || explicitDir === 'ltr') {
        isRtl = explicitDir === 'rtl';
      } else if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
        isRtl = window.getComputedStyle(event.currentTarget).direction === 'rtl';
      } else if (typeof document !== 'undefined') {
        isRtl = document.documentElement.getAttribute('dir') === 'rtl';
      }
      const next = stepRovingIndex(index, event.key, count, isRtl);
      if (next === null) return;
      event.preventDefault();
      if (next === index) return;
      userInteractedRef.current = true;
      setActiveIndex(next);
      const target = itemRefs.current[next] ?? null;
      if (target && typeof target.focus === 'function') {
        target.focus();
      }
      onFocusMove?.(next, target);
    },
    [count, onFocusMove],
  );

  const getTabIndex = useCallback(
    (index: number) => (index === safeActiveIndex ? 0 : -1),
    [safeActiveIndex],
  );

  return {
    activeIndex: safeActiveIndex,
    setActiveIndex,
    setItemRef,
    handleKeyDown,
    getTabIndex,
  };
}
