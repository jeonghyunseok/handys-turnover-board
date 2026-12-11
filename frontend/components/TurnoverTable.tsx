import type { Housekeeper, Turnover } from "@/lib/types";
import { duration, hhmm } from "@/lib/format";
import { RiskBadge, StatusBadge } from "./Badges";

export function TurnoverTable({
  turnovers,
  housekeepers,
  selectedId,
  onSelect,
  onAssign,
}: {
  turnovers: Turnover[];
  housekeepers: Housekeeper[];
  selectedId: number | null;
  onSelect: (t: Turnover) => void;
  onAssign: (t: Turnover, name: string | null) => void;
}) {
  return (
    <section className="card">
      <div className="card-head">
        <span className="material-symbols-outlined">format_list_bulleted</span>
        <h2 className="card-title">전체 턴오버</h2>
        <span className="muted">위험 순 · 순번은 현장 작업 순서</span>
      </div>
      {turnovers.length === 0 ? (
        <div className="empty">이 날짜에 체크아웃 예정인 객실이 없습니다. PMS 예약을 적재해 주세요.</div>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>객실</th>
                <th>위험도</th>
                <th>상태</th>
                <th title="현장 작업 순서 (인력 경합 반영)">순번</th>
                <th>퇴실</th>
                <th>다음 체크인</th>
                <th>마감</th>
                <th>예상 완료</th>
                <th>여유</th>
                <th>담당</th>
              </tr>
            </thead>
            <tbody>
              {turnovers.map((t) => (
                <tr key={t.id} className={t.id === selectedId ? "selected" : ""} onClick={() => onSelect(t)}>
                  <td>
                    <strong className="num">{t.room.number}</strong> <span className="muted">{t.room.typeLabel}</span>
                  </td>
                  <td>
                    <RiskBadge level={t.risk.level} label={t.risk.label} />
                  </td>
                  <td>
                    <StatusBadge status={t.status} label={t.statusLabel} />
                  </td>
                  <td className="num">
                    {t.priority ?? <span className="muted">-</span>}
                    {t.deferred && (
                      <span className="material-symbols-outlined" title="후순위로 조정됨" style={{ color: "var(--color-accent)", marginLeft: 2 }}>
                        south
                      </span>
                    )}
                  </td>
                  <td className="num">
                    {hhmm(t.checkedOutAt ?? t.outbound.checkOutAt)}
                    {!t.checkedOutAt && <span className="muted"> 예정</span>}
                    {t.risk.checkoutOverdue && (
                      <span className="material-symbols-outlined" title="퇴실 지연" style={{ color: "var(--risk-at-risk)", marginLeft: 2 }}>
                        schedule
                      </span>
                    )}
                  </td>
                  <td className="num">{t.inbound ? hhmm(t.inbound.checkInAt) : <span className="muted">없음</span>}</td>
                  <td className="num">{hhmm(t.risk.deadline)}</td>
                  <td className="num">{hhmm(t.readyAt ?? t.risk.projectedReadyAt)}</td>
                  <td className="num" style={{ color: t.risk.slackMinutes !== null && t.risk.slackMinutes < 0 ? "var(--risk-critical)" : undefined }}>
                    {t.status === "READY" ? "-" : duration(t.risk.slackMinutes)}
                  </td>
                  <td onClick={(e) => e.stopPropagation()}>
                    <select
                      className="select"
                      style={{ height: 30 }}
                      value={t.assignee ?? ""}
                      disabled={t.status === "READY"}
                      onChange={(e) => onAssign(t, e.target.value || null)}
                      aria-label={`${t.room.number} 담당자`}
                    >
                      <option value="">미배정</option>
                      {housekeepers.map((h) => (
                        <option key={h.id} value={h.name}>
                          {h.name}
                        </option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
