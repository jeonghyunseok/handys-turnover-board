"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "./api";
import type { Property } from "./types";

export function usePolling<T>(
  load: () => Promise<T>,
  deps: unknown[],
  intervalMs = 10_000,
) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const loadRef = useRef(load);
  loadRef.current = load;

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const next = await loadRef.current();
      setData(next);
      setError(null);
      setUpdatedAt(new Date());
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
  }, [...deps, intervalMs, refresh]);

  return { data, error, loading, refresh, updatedAt };
}

const STORAGE_KEY = "turnover.propertyId";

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
        } catch {}
        setPropertyIdState(
          list.find((p) => p.id === saved)?.id ?? list[0]?.id ?? null,
        );
      })
      .catch(() => setProperties([]));
  }, []);

  const setPropertyId = (id: number) => {
    setPropertyIdState(id);
    try {
      localStorage.setItem(STORAGE_KEY, String(id));
    } catch {}
  };

  return {
    properties,
    propertyId,
    setPropertyId,
    property: properties.find((p) => p.id === propertyId) ?? null,
  };
}
