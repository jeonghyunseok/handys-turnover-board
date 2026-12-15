"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { CallButton } from "@/components/ui/CallButton";
import { ChipGroup } from "@/components/ui/Chip";
import { Modal } from "@/components/ui/Modal";
import { Pagination } from "@/components/ui/Pagination";
import { Stat } from "@/components/ui/Stat";
import { Tag, type Tone } from "@/components/ui/Tag";
import { useFlip } from "@/lib/motion";
import styles from "./design.module.css";

const GRAYS = [
  { name: "ink", value: "#111111", use: "제목, 주 버튼" },
  { name: "text", value: "#25282A", use: "본문" },
  { name: "text-3", value: "#6B7280", use: "보조 글자" },
  { name: "line", value: "#E8EAEE", use: "카드 테두리, 행 구분" },
  { name: "fill", value: "#F5F7FB", use: "표 머리, 호버" },
  { name: "page", value: "#F2F3F7", use: "페이지 바탕" },
  { name: "nav", value: "#233040", use: "왼쪽 메뉴" },
  { name: "link", value: "#0669F7", use: "링크, 선택된 정렬" },
];

const TONES: { tone: Tone; use: string; examples: string[] }[] = [
  { tone: "danger", use: "사람이 바로 개입", examples: ["늦음", "마감 지남", "늦게 완료"] },
  { tone: "warn", use: "지금 시작해야 함", examples: ["빠듯함", "퇴실 지연"] },
  { tone: "info", use: "진행 중", examples: ["청소 중", "오늘 입실"] },
  { tone: "success", use: "끝남", examples: ["입실 가능", "정시 완료"] },
  { tone: "gray", use: "대기, 해당 없음", examples: ["퇴실 대기", "청소 대기", "여유"] },
];

const TYPE = [
  { size: 28, weight: 700, label: "요약 숫자" },
  { size: 24, weight: 700, label: "게스트 화면 제목" },
  { size: 18, weight: 700, label: "상단 바 제목" },
  { size: 15, weight: 500, label: "주 버튼" },
  { size: 14, weight: 400, label: "본문, 표" },
  { size: 13, weight: 600, label: "표 머리" },
  { size: 12, weight: 500, label: "태그, 캡션" },
];

const ROOMS = [
  { room: "802", slack: -40 },
  { room: "801", slack: -30 },
  { room: "501", slack: 25 },
  { room: "602", slack: 70 },
];

export default function DesignPage() {
  const [chip, setChip] = useState("ALL");
  const [busy, setBusy] = useState(false);
  const [value, setValue] = useState(74.0);
  const [dir, setDir] = useState<1 | -1>(1);
  const sorted = [...ROOMS].sort((a, b) => (a.slack - b.slack) * dir);
  const flipRef = useFlip<HTMLTableSectionElement>([dir]);

  return (
    <div className={styles.page}>
      <section className={styles.intro}>
        <div>
          <h3>어반스테이 공식 사이트</h3>
          <p>Pretendard, 제목 700 / 본문 400, 검정 주 버튼 50px, 둥근 테두리 선택 칩, 연한 바탕 태그, 흰 카드 16px, 시트 곡선</p>
        </div>
        <div>
          <h3>운영 화면</h3>
          <p>왼쪽 어두운 메뉴 + 흰 상단 바, 연회색 머리의 데이터 표, 상태별 태그 체계, 대시보드 요약 카드</p>
        </div>
      </section>

      <Block title="색" note="색은 상태 태그와 링크에만. 숫자나 글자를 직접 칠하지 않는다.">
        <ul className={styles.colors}>
          {GRAYS.map((c) => (
            <li key={c.name}>
              <span className={styles.swatch} style={{ background: c.value }} />
              <strong>{c.name}</strong>
              <code>{c.value}</code>
              <span>{c.use}</span>
            </li>
          ))}
        </ul>
      </Block>

      <Block title="태그" note="연한 바탕 + 같은 계열 글자, 모서리 4px, 12px/500. 다섯 가지 의미만.">
        <table className={styles.spec}>
          <tbody>
            {TONES.map((t) => (
              <tr key={t.tone}>
                <td className={styles.specName}>{t.tone}</td>
                <td>{t.use}</td>
                <td>
                  <span className={styles.inline}>
                    {t.examples.map((e) => (
                      <Tag key={e} tone={t.tone}>
                        {e}
                      </Tag>
                    ))}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Block>

      <Block title="글자, Pretendard">
        <ul className={styles.type}>
          {TYPE.map((t) => (
            <li key={`${t.size}-${t.weight}`}>
              <span style={{ fontSize: t.size, fontWeight: t.weight }}>입실 가능 시각</span>
              <code>
                {t.size}/{t.weight}
              </code>
              <span>{t.label}</span>
            </li>
          ))}
        </ul>
      </Block>

      <div className={styles.grid}>
        <Block title="버튼" note="한 화면에 검정 버튼은 하나. 누르면 0.98로 눌리고, 요청 중엔 자리를 지킨 채 흐려진다.">
          <div className={styles.stack}>
            <Button
              variant="primary"
              size="lg"
              block
              busy={busy}
              onClick={() => {
                setBusy(true);
                setTimeout(() => setBusy(false), 900);
              }}
            >
              예약 찾기
            </Button>
            <div className={styles.inline}>
              <Button>보조</Button>
              <Button variant="ghost">고스트</Button>
              <Button variant="primary" size="sm" disabled>
                예약마감
              </Button>
            </div>
          </div>
        </Block>

        <Block title="필터 칩" note="고르면 검정. 개수를 같이 보여 준다.">
          <ChipGroup
            label="예시"
            options={[
              { value: "ALL", label: "전체", count: 12 },
              { value: "LATE", label: "늦음", count: 2 },
              { value: "DONE", label: "정시 완료", count: 5 },
            ]}
            value={chip}
            onChange={setChip}
          />
        </Block>

        <Block title="요약 카드" note="라벨 굵게, 숫자 크게, 오른쪽 위 점으로만 상태. 값이 바뀌면 굴러간다.">
          <Stat label="정시 준비율" value={value} unit="%" digits={1} tone={value > 80 ? "success" : "warn"} note="판정 끝난 방 기준" />
          <div className={styles.inline}>
            <Button size="sm" onClick={() => setValue((v) => (v > 80 ? 74.0 : 92.7))}>
              값 바꾸기
            </Button>
          </div>
        </Block>

        <Block title="페이지" note="표 아래. 현재 쪽은 검정 칸, 범위와 전체 개수 표시.">
          <PageDemo />
        </Block>
        <Block title="표, 정렬" note="연회색 머리, 흰 행, 호버. 머리를 누르면 정렬, 줄이 새 자리로 미끄러진다.">
          <table className={styles.table}>
            <thead>
              <tr>
                <th>객실</th>
                <th>판단</th>
                <th className={styles.num}>
                  <button className={styles.sortBtn} onClick={() => setDir((d) => (d === 1 ? -1 : 1))}>
                    여유 {dir === 1 ? "▲" : "▼"}
                  </button>
                </th>
              </tr>
            </thead>
            <tbody ref={flipRef}>
              {sorted.map((r) => (
                <tr key={r.room} data-flip-key={r.room}>
                  <td>
                    <strong>{r.room}</strong>
                  </td>
                  <td>
                    <Tag tone={r.slack < 0 ? "danger" : r.slack < 60 ? "warn" : "gray"}>{r.slack < 0 ? "늦음" : r.slack < 60 ? "빠듯함" : "여유"}</Tag>
                  </td>
                  <td className={styles.num}>{r.slack}분</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Block>
      </div>

      <Block title="전화 버튼" note="이름 옆에 둔다. 누르면 휴대폰은 바로 전화, 컴퓨터는 연결된 전화 앱을 연다. 번호는 매니저와 본사 화면에만.">
        <CallButton name="김하늘" phone="01012345678" />
      </Block>
      <Block title="팝업" note="입력이 여러 칸이면 팝업으로 연다. 제목, 입력, 아래 버튼 두 개. Esc와 바깥을 누르면 닫히고, 휴대폰에서는 아래에서 올라온다.">
        <ModalDemo />
      </Block>

      <Block title="레이아웃" note="1024px 아래에서 왼쪽 메뉴는 서랍으로 접히고, 게스트 화면은 430px 휴대폰 폭.">
        <div className={styles.layout} aria-hidden>
          <div className={styles.lNav}>메뉴 240</div>
          <div className={styles.lMain}>
            <div className={styles.lTop}>상단 바 64, 지점, 시각, 알림, 설정, 권한</div>
            <div className={styles.lBody}>
              <div className={styles.lCards}>
                <span />
                <span />
                <span />
                <span />
              </div>
              <div className={styles.lTable}>필터, 표</div>
            </div>
          </div>
        </div>
      </Block>

      <Block title="움직임" note="무언가 바뀌었을 때만. 움직임 줄이기 설정이면 모두 0.">
        <ul className={styles.motion}>
          <li>
            <code>150ms</code> 색, 배경, 테두리
          </li>
          <li>
            <code>240ms</code> 등장, 알림 배지, 말풍선
          </li>
          <li>
            <code>420ms</code> 표 재정렬, 메뉴 서랍, 대화 시트
          </li>
          <li>
            <code>1200ms</code> 상태가 바뀐 행 강조가 사라지는 시간
          </li>
          <li>
            <code>cubic-bezier(.32,.72,0,1)</code> 어반스테이 시트 곡선
          </li>
        </ul>
      </Block>
    </div>
  );
}

function Block({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className={styles.block}>
      <h2>{title}</h2>
      {note && <p className={styles.note}>{note}</p>}
      {children}
    </section>
  );
}

function ModalDemo() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>팝업 열기</Button>
      <Modal
        open={open}
        title="하우스키퍼 등록"
        onClose={() => setOpen(false)}
        footer={
          <>
            <Button onClick={() => setOpen(false)}>취소</Button>
            <Button variant="primary" onClick={() => setOpen(false)}>등록</Button>
          </>
        }
      >
        <p className={styles.note}>입력 칸이 여기에 들어갑니다.</p>
      </Modal>
    </>
  );
}

function PageDemo() {
  const [page, setPage] = useState(1);
  return <Pagination page={page} pages={3} total={26} size={10} onChange={setPage} />;
}
