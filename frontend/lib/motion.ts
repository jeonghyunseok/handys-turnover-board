"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

export function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function cssMs(name: string, fallback: number): number {
  if (typeof window === "undefined") return fallback;
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : fallback;
}

const EASE_OUT = "cubic-bezier(0.32, 0.72, 0, 1)";

export function useFlip<T extends HTMLElement>(deps: unknown[]) {
  const ref = useRef<T>(null);
  const positions = useRef(new Map<string, number>());

  useIsoLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    const items = Array.from(root.querySelectorAll<HTMLElement>("[data-flip-key]"));
    const next = new Map<string, number>();
    for (const el of items) next.set(el.dataset.flipKey!, el.getBoundingClientRect().top);

    const prev = positions.current;
    const animate = prev.size > 0 && !prefersReducedMotion();
    if (animate) {
      const duration = cssMs("--duration-move", 420);
      for (const el of items) {
        const key = el.dataset.flipKey!;
        const before = prev.get(key);
        const after = next.get(key)!;
        if (before === undefined) {
          el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: cssMs("--duration-base", 240), easing: EASE_OUT });
        } else if (Math.abs(before - after) > 1) {
          el.animate([{ transform: `translateY(${before - after}px)` }, { transform: "translateY(0)" }], {
            duration,
            easing: EASE_OUT,
          });
        }
      }
    }
    positions.current = next;
  }, deps);

  return ref;
}

export function useChanged(key: string): boolean {
  const prev = useRef<string | null>(null);
  const [changed, setChanged] = useState(false);
  useEffect(() => {
    if (prev.current !== null && prev.current !== key) {
      setChanged(true);
      const t = setTimeout(() => setChanged(false), cssMs("--duration-emphasis", 1200));
      prev.current = key;
      return () => clearTimeout(t);
    }
    prev.current = key;
  }, [key]);
  return changed;
}

export function useTweenedNumber(value: number, durationMs = 420): number {
  const [shown, setShown] = useState(value);
  const from = useRef(value);

  useEffect(() => {
    if (prefersReducedMotion() || from.current === value) {
      from.current = value;
      setShown(value);
      return;
    }
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / durationMs);
      const eased = 1 - Math.pow(1 - p, 3);
      setShown(a + (value - a) * eased);
      if (p < 1) raf = requestAnimationFrame(tick);
      else from.current = value;
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      from.current = value;
    };
  }, [value, durationMs]);

  return shown;
}
