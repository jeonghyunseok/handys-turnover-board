"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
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
  const more =
    result.failed.length > 3 ? ` 외 ${result.failed.length - 3}실` : "";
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
  const [open, setOpen] = useState(false);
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
      if (result.failed.length === 0) {
        setWhy("");
        setOpen(false);
      } else {
        setMsg(failureText(result));
      }
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className={styles.bar}
      role="region"
      aria-label="선택한 객실 일괄 변경"
    >
      <strong className={styles.count}>{count}실 선택</strong>
      <Button
        variant="primary"
        onClick={() => {
          setMsg(null);
          setOpen(true);
        }}
      >
        상태 변경
      </Button>
      <Button variant="secondary" onClick={onClear}>
        선택 해제
      </Button>
      <Modal
        open={open}
        title={`${count}실 상태 변경`}
        onClose={() => !busy && setOpen(false)}
        footer={
          <>
            <Button onClick={() => setOpen(false)} disabled={busy}>
              취소
            </Button>
            <Button
              variant="primary"
              busy={busy}
              disabled={!why.trim()}
              onClick={apply}
            >
              변경
            </Button>
          </>
        }
      >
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
              ...staff.map((h) => ({
                value: h.code,
                label: h.name,
                hint: h.code,
              })),
            ]}
            onChange={setWho}
            variant="field"
          />
        )}
        <label className={styles.field}>
          <span>사유</span>
          <input
            className={styles.input}
            value={why}
            maxLength={100}
            placeholder="예: 도어락 기록 누락, 현장 확인"
            onChange={(e) => setWhy(reasonText(e.target.value))}
          />
        </label>
        <p className={styles.note}>
          방마다 따로 처리합니다. 실패한 방은 이유와 함께 선택에 남습니다.
        </p>
        {msg && (
          <p className={styles.msg} role="status">
            {msg}
          </p>
        )}
      </Modal>
    </div>
  );
}
