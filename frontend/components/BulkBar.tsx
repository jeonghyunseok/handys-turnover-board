"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { reasonText } from "@/lib/inputRules";
import type { BulkResult, Housekeeper, TurnoverStatus } from "@/lib/types";
import styles from "./BulkBar.module.css";

const STATUSES: { value: TurnoverStatus; label: string }[] = [
  { value: "WAITING_CHECKOUT", label: "퇴실 대기" },
  { value: "DIRTY", label: "청소 대기" },
  { value: "CLEANING", label: "청소 중" },
  { value: "READY", label: "입실 가능" },
];

export function failureText(result: BulkResult) {
  const head = `${result.done.length}실 변경`;
  if (result.failed.length === 0) return head;
  const why = result.failed
    .slice(0, 3)
    .map((f) => `${f.roomNumber ?? f.id}호 ${f.message}`)
    .join(", ");
  const more = result.failed.length > 3 ? ` 외 ${result.failed.length - 3}실` : "";
  return `${head}, ${result.failed.length}실 실패: ${why}${more}`;
}

export function BulkStatusBar({
  count,
  staff,
  onApply,
  onClear,
}: {
  count: number;
  staff: Housekeeper[];
  onApply: (
    status: TurnoverStatus,
    reason: string,
    assigneeCode: string | null,
  ) => Promise<BulkResult>;
  onClear: () => void;
}) {
  const [status, setStatus] = useState<TurnoverStatus>("READY");
  const [who, setWho] = useState("");
  const [why, setWhy] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const needsOwner = status === "CLEANING" || status === "READY";

  async function apply() {
    setBusy(true);
    setMsg(null);
    try {
      const result = await onApply(
        status,
        why.trim(),
        needsOwner && who ? who : null,
      );
      setMsg(failureText(result));
      if (result.failed.length === 0) setWhy("");
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={styles.bar} role="region" aria-label="선택한 객실 일괄 변경">
      <strong className={styles.count}>{count}실 선택</strong>
      <Select
        label="바꿀 상태"
        value={status}
        options={STATUSES}
        onChange={setStatus}
        variant="field"
      />
      {needsOwner && (
        <Select
          label="담당"
          value={who}
          options={[
            { value: "", label: "담당 그대로" },
            ...staff.map((h) => ({ value: h.code, label: h.name, hint: h.code })),
          ]}
          onChange={setWho}
          variant="field"
        />
      )}
      <input
        className={styles.input}
        value={why}
        maxLength={100}
        placeholder="사유 (필수)"
        aria-label="변경 사유"
        onChange={(e) => setWhy(reasonText(e.target.value))}
      />
      <Button
        variant="primary"
        busy={busy}
        disabled={!why.trim()}
        onClick={apply}
      >
        일괄 변경
      </Button>
      <Button variant="secondary" onClick={onClear} disabled={busy}>
        선택 해제
      </Button>
      {msg && (
        <p className={styles.msg} role="status">
          {msg}
        </p>
      )}
    </div>
  );
}
