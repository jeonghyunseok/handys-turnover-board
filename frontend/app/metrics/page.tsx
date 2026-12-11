"use client";

import { useState } from "react";
import { AppHeader } from "@/components/AppHeader";
import { api } from "@/lib/api";
import { duration, percent } from "@/lib/format";
import { usePolling, useProperty } from "@/lib/hooks";
import styles from "./metrics.module.css";

/** SLA 지표: 정시 준비율 추이와, 표준시간 보정 근거가 되는 청소 실측 */
export default function MetricsPage() {
  const { properties, propertyId, setPropertyId } = useProperty();
  const [days, setDays] = useState(7);

  const metrics = usePolling(
    async () => {
      if (!propertyId) return null;
      const board = await api.board(propertyId);
      const to = board.date;
      const from = new Date(new Date(`${to}T12:00:00+09:00`).getTime() - (days - 1) * 86_400_000).toISOString().slice(0, 10);
      return api.metrics(propertyId, from, to);
    },
    [propertyId, days],
    30_000,
  );
  const m = metrics.data;
  const maxRate = 1;

  return (
    <>
      <AppHeader properties={properties} propertyId={propertyId} onPropertyChange={setPropertyId} />
      <main className="container stack">
        <div className="row">
          <h1 style={{ margin: 0, fontSize: "var(--text-2xl)", fontWeight: 800 }}>SLA 지표</h1>
          <span className="spacer" />
          <select className="select" value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="기간">
            <option value={1}>오늘</option>
            <option value={7}>최근 7일</option>
            <option value={30}>최근 30일</option>
          </select>
        </div>
        {metrics.error && <div className="error-banner">{metrics.error}</div>}
        {m && (
          <>
            <div className={styles.kpis}>
              <Kpi label="정시 준비율" value={percent(m.onTimeRate)} sub={`${m.onTime}/${m.decided}건 · 북극성 지표`} strong />
              <Kpi label="SLA 위반" value={`${m.late}건`} sub="마감 후 준비 또는 미준비" />
              <Kpi label="조기 경보 리드타임" value={duration(m.avgEarlyWarningLeadMinutes)} sub="최초 경보 → 마감, 평균" />
              <Kpi label="퇴실 → 입실 가능" value={duration(m.avgCheckoutToReadyMinutes)} sub="평균 턴오버 소요" />
              <Kpi label="점검 반려 · 이슈" value={`${m.inspectionRejects} · ${m.issuesReported}`} sub="품질·시설 신호" />
            </div>

            <section className="card">
              <div className="card-head">
                <h2 className="card-title">일별 정시 준비율</h2>
                <span className="muted">
                  {m.from} ~ {m.to}
                </span>
              </div>
              <div className={styles.chart}>
                {m.daily.map((d) => (
                  <div key={d.date} className={styles.barCol} title={`${d.date}: ${percent(d.onTimeRate)} (${d.onTime}/${d.decided})`}>
                    <span className={styles.barValue}>{d.onTimeRate === null ? "기록 없음" : percent(d.onTimeRate, 0)}</span>
                    <div className={styles.barTrack}>
                      {d.onTimeRate !== null && <div
                        className={styles.bar}
                        style={{
                          height: `${((d.onTimeRate ?? 0) / maxRate) * 100}%`,
                          background: d.onTimeRate !== null && d.onTimeRate < 0.9 ? "var(--color-accent)" : "var(--color-primary-500)",
                        }}
                      />}
                    </div>
                    <span className={styles.barLabel}>{d.date.slice(5)}</span>
                  </div>
                ))}
              </div>
              <div className={styles.note}>목표선 90% 미만인 날은 주황색으로 표시</div>
            </section>

            <section className="card">
              <div className="card-head">
                <h2 className="card-title">청소 실측 vs 표준</h2>
                <span className="muted">표준시간이 현실과 다르면 위험도 계산이 틀어진다 → 보정 근거</span>
              </div>
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>객실 타입</th>
                      <th>표준</th>
                      <th>실측 평균</th>
                      <th>차이</th>
                      <th>표본</th>
                    </tr>
                  </thead>
                  <tbody>
                    {m.cleanTimeByType.map((c) => {
                      const diff = c.actualAvgMinutes === null ? null : (c.actualAvgMinutes - c.standardMinutes) / c.standardMinutes;
                      return (
                        <tr key={c.roomType} style={{ cursor: "default" }}>
                          <td>{c.label}</td>
                          <td className="num">{c.standardMinutes}분</td>
                          <td className="num">{c.actualAvgMinutes === null ? "-" : `${c.actualAvgMinutes.toFixed(0)}분`}</td>
                          <td className="num" style={{ color: diff !== null && Math.abs(diff) >= 0.15 ? "var(--color-accent)" : undefined }}>
                            {diff === null ? "-" : `${diff > 0 ? "+" : ""}${(diff * 100).toFixed(0)}%`}
                          </td>
                          <td className="num">{c.samples}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}
      </main>
    </>
  );
}

function Kpi({ label, value, sub, strong }: { label: string; value: string; sub: string; strong?: boolean }) {
  return (
    <div className={`card ${styles.kpi} ${strong ? styles.strong : ""}`}>
      <div className={styles.kpiLabel}>{label}</div>
      <div className={styles.kpiValue}>{value}</div>
      <div className={styles.kpiSub}>{sub}</div>
    </div>
  );
}
