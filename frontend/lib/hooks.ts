"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "./api";
import type { Property } from "./types";

/** 주기적으로 다시 불러오는 데이터. 탭이 백그라운드면 멈춘다. */
export function usePolling<T>(load: () => Promise<T>, deps: unknown[], intervalMs = 10_000) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const loadRef = useRef(load);
  loadRef.current = load;

  const refresh = useCallback(async () => {
    try {
      const next = await loadRef.current();
      setData(next);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setLoading(true);
    refresh();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") refresh();
    }, intervalMs);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, intervalMs, refresh]);

  return { data, error, loading, refresh };
}

const STORAGE_KEY = "turnover.propertyId";

/** 선택한 지점 (브라우저에 기억) */
export function useProperty() {
  const [properties, setProperties] = useState<Property[]>([]);
  const [propertyId, setPropertyIdState] = useState<number | null>(null);

  useEffect(() => {
    api
      .properties()
      .then((list) => {
        setProperties(list);
        let saved: number | null = null;
        try {
          saved = Number(localStorage.getItem(STORAGE_KEY)) || null;
        } catch {
          /* private mode 등 */
        }
        setPropertyIdState(list.find((p) => p.id === saved)?.id ?? list[0]?.id ?? null);
      })
      .catch(() => setProperties([]));
  }, []);

  const setPropertyId = (id: number) => {
    setPropertyIdState(id);
    try {
      localStorage.setItem(STORAGE_KEY, String(id));
    } catch {
      /* ignore */
    }
  };

  return { properties, propertyId, setPropertyId, property: properties.find((p) => p.id === propertyId) ?? null };
}
