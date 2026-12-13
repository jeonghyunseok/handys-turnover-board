"use client";

import { useEffect, useRef, useState } from "react";
import { useShell } from "@/components/shell/AppShell";
import { Button } from "@/components/ui/Button";
import { Tag } from "@/components/ui/Tag";
import { api, ApiError } from "@/lib/api";
import { hhmm } from "@/lib/format";
import type { Arrival } from "@/lib/types";
import styles from "./guest.module.css";

interface Message {
  id: number;
  from: "guest" | "bot";
  text: string;
}

const FIRST = "안녕하세요. 정규 체크인보다 일찍 들어오고 싶으시면 원하는 시각을 알려 주세요. 청소 일정을 보고 바로 답해 드려요.";

export default function GuestPage() {
  const { propertyId } = useShell();
  const [arrivals, setArrivals] = useState<Arrival[]>([]);
  const [booking, setBooking] = useState<Arrival | null>(null);
  const [chatOpen, setChatOpen] = useState(false);

  useEffect(() => {
    if (propertyId) api.demoArrivals(propertyId).then(setArrivals).catch(() => setArrivals([]));
  }, [propertyId]);

  useEffect(() => {
    const code = new URLSearchParams(window.location.search).get("code");
    const hit = code && arrivals.find((a) => a.reservationCode === code);
    if (hit) setBooking(hit);
  }, [arrivals]);

  return (
    <div className={styles.phone}>
      <div className={styles.screen}>
      {!booking ? (
        <section className={styles.sheet}>
          <h2 className={styles.h2}>내 예약</h2>
          <p className={styles.sub}>예약번호로 찾으면 일찍 들어올 수 있는지 바로 알려 드려요.</p>
          <Lookup arrivals={arrivals} onFound={setBooking} />
        </section>
      ) : (
        <>
          <article className={styles.card}>
            <div className={styles.cardHead}>
              <Tag tone="info">오늘 입실</Tag>
              <button className={styles.change} onClick={() => setBooking(null)}>
                다른 예약
              </button>
            </div>
            <h2 className={styles.roomTitle}>
              {booking.roomNumber}호 {booking.roomType}
            </h2>
            <p className={styles.times}>
              체크인 {hhmm(booking.checkInAt)}
              <span className={styles.bar} aria-hidden />
              예약번호 {booking.reservationCode}
            </p>
            <button className={styles.link} onClick={() => setChatOpen(true)}>
              일찍 들어갈 수 있나요? <span aria-hidden>›</span>
            </button>
          </article>
          <dl className={styles.info}>
            <div>
              <dt>입실 안내</dt>
              <dd>13:00에 출입 비밀번호를 보내 드려요</dd>
            </div>
            <div>
              <dt>이른 입실</dt>
              <dd>앞 손님 퇴실과 청소 일정을 보고 가능한 시각을 바로 답해요</dd>
            </div>
          </dl>

          <button className={`${styles.fab} ${chatOpen ? styles.fabHidden : ""}`} aria-label="이른 입실 문의 열기" onClick={() => setChatOpen(true)}>
            <svg width="26" height="26" viewBox="0 0 24 24" aria-hidden>
              <path d="M12 3C6.5 3 2 6.6 2 11c0 2.4 1.3 4.5 3.4 6L4.5 21l4.3-2.3c1 .3 2.1.4 3.2.4 5.5 0 10-3.6 10-8S17.5 3 12 3z" fill="#111" />
              <circle cx="8" cy="11" r="1.3" fill="#fff" />
              <circle cx="12" cy="11" r="1.3" fill="#fff" />
              <circle cx="16" cy="11" r="1.3" fill="#fff" />
            </svg>
          </button>

          <Chat code={booking.reservationCode} open={chatOpen} onClose={() => setChatOpen(false)} />
        </>
      )}
      </div>
    </div>
  );
}

function Lookup({ arrivals, onFound }: { arrivals: Arrival[]; onFound: (a: Arrival) => void }) {
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const found = arrivals.find((a) => a.reservationCode === code.trim());
  return (
    <>
      <form
        className={styles.form}
        onSubmit={(e) => {
          e.preventDefault();
          if (found) onFound(found);
          else setError("오늘 입실하는 예약 중에 찾지 못했어요.");
        }}
      >
        <input
          className={styles.input}
          value={code}
          onChange={(e) => {
            setCode(e.target.value);
            setError(null);
          }}
          placeholder="예약번호"
          aria-label="예약번호"
          autoComplete="off"
        />
        <Button variant="primary" size="lg" block disabled={!code.trim()}>
          예약 찾기
        </Button>
        {error && <p className={styles.error}>{error}</p>}
      </form>
      {arrivals.length > 0 && (
        <div className={styles.demo}>
          <span>데모 예약, 오늘 앞 손님이 나가고 들어오는 방</span>
          <ul>
            {arrivals.slice(0, 6).map((a) => (
              <li key={a.reservationCode}>
                <button type="button" onClick={() => onFound(a)}>
                  <strong>{a.roomNumber}</strong>
                  <span>{a.roomType}</span>
                  <span className={styles.demoTime}>앞 손님 퇴실 {hhmm(a.previousCheckOutAt)}, 입실 {hhmm(a.checkInAt)}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}

function Chat({ code, open, onClose }: { code: string; open: boolean; onClose: () => void }) {
  const [messages, setMessages] = useState<Message[]>([{ id: 0, from: "bot", text: FIRST }]);
  const [suggestions, setSuggestions] = useState<string[]>(["1시에 들어가도 되나요?", "12시 반 가능해요?"]);
  const [input, setInput] = useState("");
  const [typing, setTyping] = useState(false);
  const logRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [messages, typing]);

  async function send(text: string) {
    const t = text.trim();
    if (!t || typing) return;
    setInput("");
    setMessages((m) => [...m, { id: m.length, from: "guest", text: t }]);
    setTyping(true);
    try {
      const r = await api.assistant(code, t);
      setMessages((m) => [...m, { id: m.length, from: "bot", text: r.text }]);
      setSuggestions(r.suggestions);
    } catch (e) {
      const msg = e instanceof ApiError ? e.message : "잠시 후 다시 시도해 주세요.";
      setMessages((m) => [...m, { id: m.length, from: "bot", text: msg }]);
    } finally {
      setTyping(false);
    }
  }

  return (
    <div className={`${styles.chatLayer} ${open ? styles.chatOpen : ""}`} aria-hidden={!open}>
      <button className={styles.chatScrim} aria-label="닫기" onClick={onClose} tabIndex={open ? 0 : -1} />
      <section className={styles.chat} role="dialog" aria-label="이른 입실 문의">
        <header className={styles.chatHead}>
          <strong>이른 입실 문의</strong>
          <button onClick={onClose} aria-label="닫기" tabIndex={open ? 0 : -1}>
            ✕
          </button>
        </header>
        <div ref={logRef} className={styles.log} aria-live="polite">
          {messages.map((m) => (
            <p key={m.id} className={`${styles.bubble} ${m.from === "guest" ? styles.guest : styles.bot}`}>
              {m.text}
            </p>
          ))}
          {typing && (
            <p className={`${styles.bubble} ${styles.bot} ${styles.typing}`} aria-label="답을 만드는 중">
              <span />
              <span />
              <span />
            </p>
          )}
        </div>
        <div className={styles.composer}>
          {suggestions.length > 0 && (
            <div className={styles.suggest}>
              {suggestions.map((s) => (
                <button key={s} type="button" onClick={() => send(s)} disabled={typing} tabIndex={open ? 0 : -1}>
                  {s}
                </button>
              ))}
            </div>
          )}
          <form
            className={styles.row}
            onSubmit={(e) => {
              e.preventDefault();
              send(input);
            }}
          >
            <input
              className={styles.input}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="예: 1시에 들어가도 되나요?"
              aria-label="메시지"
              maxLength={300}
              tabIndex={open ? 0 : -1}
            />
            <Button variant="primary" size="lg" disabled={!input.trim() || typing} tabIndex={open ? 0 : -1}>
              보내기
            </Button>
          </form>
        </div>
      </section>
    </div>
  );
}
