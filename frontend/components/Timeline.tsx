import type { Turnover } from "@/lib/types";
import { hhmm } from "@/lib/format";
import styles from "./Timeline.module.css";

const MIN = 60_000;

/**
 * 오늘의 흐름: 객실별로 퇴실 → (대기) → 작업 → 마감 → 다음 체크인을 한 줄에.
 * "지금 선" 오른쪽으로 작업 막대가 마감선을 넘는 방이 곧 늦을 방이다.
 */
export function Timeline({ turnovers, now, onSelect }: { turnovers: Turnover[]; now: string; onSelect: (t: Turnover) => void }) {
  if (turnovers.length === 0) return null;
  const rows = [...turnovers].sort((a, b) => a.room.number.localeCompare(b.room.number));
  const nowMs = new Date(now).getTime();

  const times = rows.flatMap((t) => [
    new Date(t.outbound.checkOutAt).getTime(),
    new Date(t.risk.projectedReadyAt).getTime(),
    ...(t.inbound ? [new Date(t.inbound.checkInAt).getTime()] : []),
  ]);
  const hour = 60 * MIN;
  const start = Math.floor(Math.min(...times, nowMs) / hour) * hour;
  const end = Math.ceil((Math.max(...times, nowMs) + 30 * MIN) / hour) * hour;
  const span = Math.max(end - start, hour);
  const x = (ms: number) => `${(((ms - start) / span) * 100).toFixed(3)}%`;
  const w = (from: number, to: number) => `${((Math.max(to - from, 0) / span) * 100).toFixed(3)}%`;
  const ticks: number[] = [];
  for (let t = start; t <= end; t += hour) ticks.push(t);

  return (
    <section className="card">
      <div className="card-head">
        <span className="material-symbols-outlined">view_timeline</span>
        <h2 className="card-title">오늘의 흐름</h2>
        <span className="muted">하우스키퍼 인원을 반영한 예상 작업 시간</span>
        <span className="spacer" />
        <Legend />
      </div>
      <div className={styles.wrap}>
        <div className={styles.grid}>
          <div className={styles.axisLabel} />
          <div className={styles.axis}>
            {ticks.map((t) => (
              <span key={t} style={{ left: x(t) }}>
                {hhmm(new Date(t).toISOString())}
              </span>
            ))}
          </div>
          {rows.map((t) => {
            const checkout = new Date(t.checkedOutAt ?? t.outbound.checkOutAt).getTime();
            const ready = new Date(t.readyAt ?? t.risk.projectedReadyAt).getTime();
            const workStart =
              t.status === "READY"
                ? new Date(t.cleaningStartedAt ?? t.checkedOutAt ?? t.outbound.checkOutAt).getTime()
                : ready - t.risk.remainingWorkMinutes * MIN;
            const deadline = t.risk.deadline ? new Date(t.risk.deadline).getTime() : null;
            const checkIn = t.inbound ? new Date(t.inbound.checkInAt).getTime() : null;
            return (
              <button key={t.id} className={styles.row} onClick={() => onSelect(t)} title={`${t.room.number} · ${t.risk.label}`}>
                <span className={styles.rowLabel}>
                  <strong>{t.room.number}</strong>
                  <span>{t.room.typeLabel}</span>
                </span>
                <span className={styles.track}>
                  {ticks.map((tick) => (
                    <i key={tick} className={styles.gridLine} style={{ left: x(tick) }} />
                  ))}
                  {/* 퇴실 → 작업 시작 사이 대기 */}
                  {workStart > checkout && <i className={styles.wait} style={{ left: x(checkout), width: w(checkout, workStart) }} />}
                  <i className={`${styles.work} ${styles[t.risk.level]}`} style={{ left: x(workStart), width: w(workStart, ready) }} />
                  <i className={styles.checkout} style={{ left: x(checkout) }} />
                  {deadline && <i className={styles.deadline} style={{ left: x(deadline) }} />}
                  {checkIn && <i className={styles.checkin} style={{ left: x(checkIn) }} />}
                </span>
              </button>
            );
          })}
          <div className={styles.nowLine} style={{ left: `calc(76px + (100% - 76px) * ${((nowMs - start) / span).toFixed(4)})` }}>
            <span>지금 {hhmm(now)}</span>
          </div>
        </div>
      </div>
    </section>
  );
}

function Legend() {
  return (
    <div className={styles.legend}>
      <span>
        <i className={styles.legendCheckout} />
        퇴실
      </span>
      <span>
        <i className={styles.legendWait} />
        인력 대기
      </span>
      <span>
        <i className={styles.legendWork} />
        작업(청소+점검)
      </span>
      <span>
        <i className={styles.legendDeadline} />
        마감
      </span>
      <span>
        <i className={styles.legendCheckin} />
        다음 체크인
      </span>
    </div>
  );
}
