import type { Turnover } from "@/lib/types";
import { hhmm, riskReasons } from "@/lib/format";
import { RiskBadge, StatusBadge } from "./Badges";
import styles from "./ExceptionQueue.module.css";

/** 예외 큐: 사람이 지금 개입해야 하는 방만. 등급과 함께 "왜"를 보여준다. */
export function ExceptionQueue({ items, now, onSelect }: { items: Turnover[]; now: string; onSelect: (t: Turnover) => void }) {
  return (
    <section className="card">
      <div className="card-head">
        <span className="material-symbols-outlined" style={{ color: "var(--color-accent)" }}>
          notification_important
        </span>
        <h2 className="card-title">예외 큐</h2>
        <span className="muted">위험도가 주의 이상인 방 · 급한 순</span>
        <span className="spacer" />
        <span className={`badge ${items.length ? "risk-CRITICAL" : "risk-ON_TRACK"}`}>{items.length}건</span>
      </div>
      {items.length === 0 ? (
        <div className="empty">
          <span className="material-symbols-outlined" style={{ fontSize: 28, color: "var(--risk-on-track)" }}>
            verified
          </span>
          <div>지금 개입이 필요한 방이 없습니다.</div>
        </div>
      ) : (
        <ul className={styles.list}>
          {items.map((t) => (
            <li key={t.id}>
              <button className={`${styles.item} ${styles[t.risk.level]}`} onClick={() => onSelect(t)}>
                <div className={styles.room}>
                  <span className={styles.number}>{t.room.number}</span>
                  <span className={styles.type}>{t.room.typeLabel}</span>
                </div>
                <div className={styles.body}>
                  <div className="row" style={{ flexWrap: "wrap" }}>
                    <RiskBadge level={t.risk.level} label={t.risk.label} />
                    <StatusBadge status={t.status} label={t.statusLabel} />
                    {t.inbound && (
                      <span className="secondary">
                        다음 게스트 <strong className="num">{hhmm(t.inbound.checkInAt)}</strong> 체크인
                      </span>
                    )}
                    <span className="spacer" />
                    <span className="muted">{t.assignee ?? "미배정"}</span>
                  </div>
                  <ul className={styles.reasons}>
                    {riskReasons(t, now).map((r) => (
                      <li key={r}>{r}</li>
                    ))}
                  </ul>
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
