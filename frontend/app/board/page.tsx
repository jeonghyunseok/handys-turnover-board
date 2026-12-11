"use client";

import { useEffect, useState } from "react";
import { AppHeader } from "@/components/AppHeader";
import { ExceptionQueue } from "@/components/ExceptionQueue";
import { StaffingBanner, SummaryTiles } from "@/components/SummaryTiles";
import { Timeline } from "@/components/Timeline";
import { TurnoverDrawer } from "@/components/TurnoverDrawer";
import { TurnoverTable } from "@/components/TurnoverTable";
import { api } from "@/lib/api";
import { longDate } from "@/lib/format";
import { usePolling, useProperty } from "@/lib/hooks";
import type { Housekeeper, Turnover } from "@/lib/types";

export default function BoardPage() {
  const { properties, propertyId, setPropertyId } = useProperty();
  const [date, setDate] = useState<string>("");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [housekeepers, setHousekeepers] = useState<Housekeeper[]>([]);
  const [actionError, setActionError] = useState<string | null>(null);

  const board = usePolling(
    async () => {
      if (!propertyId) return null;
      const b = await api.board(propertyId, date || undefined);
      const m = await api.metrics(propertyId, b.date, b.date);
      return { board: b, metrics: m };
    },
    [propertyId, date],
    10_000,
  );

  useEffect(() => {
    if (propertyId) api.housekeepers(propertyId).then(setHousekeepers).catch(() => setHousekeepers([]));
  }, [propertyId]);

  const data = board.data?.board;
  const selected = data?.turnovers.find((t) => t.id === selectedId) ?? null;

  async function assign(t: Turnover, name: string | null) {
    setActionError(null);
    try {
      await api.assign(t.id, name, "운영매니저");
      await board.refresh();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <>
      <AppHeader properties={properties} propertyId={propertyId} onPropertyChange={setPropertyId} now={data?.now} />
      <main className="container stack">
        <div className="row" style={{ flexWrap: "wrap" }}>
          <div>
            <h1 style={{ margin: 0, fontSize: "var(--text-2xl)", fontWeight: 800 }}>{data?.propertyName ?? "턴오버 보드"}</h1>
            <div className="secondary">{data ? `${longDate(data.date)} · 체크아웃 ${data.summary.total}실` : "불러오는 중…"}</div>
          </div>
          <span className="spacer" />
          <label className="row secondary">
            영업일
            <input type="date" className="input" value={date || data?.date || ""} onChange={(e) => setDate(e.target.value)} />
          </label>
          <button className="btn" onClick={() => board.refresh()}>
            <span className="material-symbols-outlined">refresh</span>새로고침
          </button>
        </div>

        {board.error && <div className="error-banner">데이터를 불러오지 못했습니다: {board.error}</div>}
        {actionError && <div className="error-banner">{actionError}</div>}

        {data && (
          <>
            <SummaryTiles summary={data.summary} metrics={board.data?.metrics ?? null} />
            <StaffingBanner summary={data.summary} />
            <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 5fr) minmax(0, 7fr)", gap: 16 }} className="board-grid">
              <ExceptionQueue items={data.exceptions} now={data.now} onSelect={(t) => setSelectedId(t.id)} />
              <Timeline turnovers={data.turnovers} now={data.now} onSelect={(t) => setSelectedId(t.id)} />
            </div>
            <TurnoverTable
              turnovers={data.turnovers}
              housekeepers={housekeepers}
              selectedId={selectedId}
              onSelect={(t) => setSelectedId(t.id)}
              onAssign={assign}
            />
          </>
        )}
      </main>
      {selected && data && (
        <TurnoverDrawer turnover={selected} now={data.now} onClose={() => setSelectedId(null)} onChanged={() => board.refresh()} />
      )}
      <style>{`@media (max-width: 1100px) { .board-grid { grid-template-columns: minmax(0, 1fr) !important; } }`}</style>
    </>
  );
}
