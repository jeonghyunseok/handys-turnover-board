"use client";

import { usePathname, useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import styles from "./Tour.module.css";

interface TourStep {
  href: string;
  target: string;
  title: string;
  text: string;
}

const STEPS: TourStep[] = [
  {
    href: "/settings/architecture",
    target: "problem",
    title: "목표",
    text: "객실이 늘어도 일해야 하는 사람을 늘리지 않아도 되게 하는 것이 목표입니다. 그래서 기능은 하나, 방마다 입실 가능 시각을 예측하는 것만 남겼습니다.",
  },
  {
    href: "/board",
    target: "stats",
    title: "오늘 볼 것",
    text: "정시 준비율, 지연 예상, 미배정, 이른 입실 요청을 숫자로 봅니다. 카드를 누르면 그 객실만 표에 남습니다.",
  },
  {
    href: "/board",
    target: "table",
    title: "객실별 예측",
    text: "다음 입실 시각에서 준비 마감을 잡고, 인원과 청소 시간으로 예상 완료와 여유를 계산합니다. 행을 누르면 이유와 기록이 열리고, 체크한 방은 사유와 함께 상태를 한 번에 바꿉니다.",
  },
  {
    href: "/housekeeper",
    target: "tasks",
    title: "청소 배정",
    text: "날짜별로 하우스키퍼마다 치울 방이 순서대로 보입니다. 미배정 객실은 바로 담당을 정하거나 전날 담당에게 한 번에 맡깁니다. 기본은 사번으로 문을 열고 나오면 청소 시작과 완료가 기록되고, 빠진 기록은 하우스키퍼가 체크해서 직접 남깁니다. 끝낸 방은 20분 안에 되돌릴 수 있습니다.",
  },
  {
    href: "/history",
    target: "history",
    title: "변경 기록",
    text: "도어락 기록과 직접 바꾼 내용이 누가, 언제, 어떤 상태로, 왜 바꿨는지로 남습니다.",
  },
  {
    href: "/settings/architecture",
    target: "flow",
    title: "생각한 순서",
    text: "문제, 기능, 지표, 데이터, 구조, 검증 순서로 결정을 하나씩 정리했습니다. 단계를 누르면 근거가 열립니다.",
  },
];

type Rect = { top: number; left: number; width: number; height: number };

const SHEET_QUERY = "(max-width: 640px)";
const isSheet = () => window.matchMedia(SHEET_QUERY).matches;

export function Tour({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [index, setIndex] = useState(0);
  const [rect, setRect] = useState<Rect | null>(null);
  const card = useRef<HTMLDivElement>(null);
  const [cardPos, setCardPos] = useState<{ top: number; left: number } | null>(
    null,
  );
  const step = STEPS[index]!;

  useEffect(() => {
    if (open) setIndex(0);
  }, [open]);

  const measure = useCallback(() => {
    const el = document.querySelector<HTMLElement>(
      `[data-tour="${step.target}"]`,
    );
    if (!el) return false;
    const r = el.getBoundingClientRect();
    const pad = 8;
    const sheet = isSheet() ? (card.current?.offsetHeight ?? 0) : 0;
    const top = Math.max(r.top - pad, 8);
    const bottom = Math.min(r.bottom + pad, window.innerHeight - sheet - 8);
    setRect({
      top,
      left: r.left - pad,
      width: r.width + pad * 2,
      height: Math.max(bottom - top, 40),
    });
    return true;
  }, [step.target]);

  useEffect(() => {
    if (!open) return;
    setRect(null);
    if (pathname !== step.href) {
      router.push(step.href);
      return;
    }
    let tries = 0;
    const timer = window.setInterval(() => {
      const el = document.querySelector<HTMLElement>(
        `[data-tour="${step.target}"]`,
      );
      if (el || ++tries > 40) {
        window.clearInterval(timer);
        if (!el) return;
        el.scrollIntoView({
          block:
            isSheet() || el.offsetHeight > window.innerHeight * 0.6
              ? "start"
              : "center",
          behavior: "smooth",
        });
        window.setTimeout(measure, 350);
      }
    }, 100);
    return () => window.clearInterval(timer);
  }, [open, index, pathname, step.href, step.target, router, measure]);

  useEffect(() => {
    if (!open) return;
    const update = () => measure();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight")
        setIndex((i) => Math.min(i + 1, STEPS.length - 1));
      if (e.key === "ArrowLeft") setIndex((i) => Math.max(i - 1, 0));
    };
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    document.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
      document.removeEventListener("keydown", key);
    };
  }, [open, measure, onClose]);

  useLayoutEffect(() => {
    if (!card.current) return;
    if (isSheet()) return setCardPos(null);
    if (!rect) return setCardPos(null);
    const w = card.current.offsetWidth;
    const h = card.current.offsetHeight;
    const below = rect.top + rect.height + 12;
    const top =
      below + h < window.innerHeight - 8
        ? below
        : rect.top - h - 12 > 8
          ? rect.top - h - 12
          : window.innerHeight - h - 16;
    const left = Math.min(Math.max(rect.left, 8), window.innerWidth - w - 8);
    setCardPos({ top, left });
  }, [rect]);

  if (!open) return null;
  const last = index === STEPS.length - 1;
  return (
    <div
      className={styles.layer}
      role="dialog"
      aria-modal="true"
      aria-label="둘러보기"
    >
      {rect ? (
        <div className={styles.spot} style={rect} />
      ) : (
        <div className={styles.dim} />
      )}
      <div
        ref={card}
        className={styles.card}
        style={cardPos ?? undefined}
        key={index}
      >
        <div className={styles.cardHead}>
          <span>
            {index + 1} / {STEPS.length}
          </span>
          <button
            className={styles.close}
            onClick={onClose}
            aria-label="둘러보기 닫기"
          >
            <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden>
              <path
                d="M2 2l8 8M10 2l-8 8"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </div>
        <strong>{step.title}</strong>
        <p>{step.text}</p>
        <div className={styles.progress} aria-hidden>
          {STEPS.map((s, i) => (
            <span
              key={s.title}
              className={i <= index ? styles.on : undefined}
            />
          ))}
        </div>
        <div className={styles.actions}>
          <button
            className={styles.ghost}
            onClick={() => setIndex((i) => i - 1)}
            disabled={index === 0}
          >
            이전
          </button>
          <button
            className={styles.primary}
            onClick={() => (last ? onClose() : setIndex((i) => i + 1))}
          >
            {last ? "끝내기" : "다음"}
          </button>
        </div>
      </div>
    </div>
  );
}
