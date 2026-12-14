"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { TurnoverDrawer } from "@/components/TurnoverDrawer";
import { Tour } from "./Tour";
import { Select, type SelectOption } from "@/components/ui/Select";
import { Tag } from "@/components/ui/Tag";
import { api } from "@/lib/api";
import { MOCK, asset } from "@/lib/runtime";
import { duration, hhmm } from "@/lib/format";
import { usePolling, useProperty } from "@/lib/hooks";
import {
  ACTOR_COOKIE,
  DEFAULT_ROLE,
  homeFor,
  isRole,
  MENU,
  ROLE_COOKIE,
  roleLabel,
  type Role,
  type Session,
} from "@/lib/roles";
import type { Board, Housekeeper, Property } from "@/lib/types";
import styles from "./AppShell.module.css";

interface Shell {
  role: Role;

  actor: string;
  actorName: string;
  properties: Property[];
  propertyId: number | null;

  date: string | null;
  today: string | null;
  setDate: (d: string | null) => void;

  board: Board | null;
  boardError: string | null;
  boardLoading: boolean;
  refreshBoard: () => void;
  refreshStaff: () => void;
  staff: Housekeeper[];

  openTurnover: (id: number) => void;
  startTour: () => void;
}

const ShellContext = createContext<Shell | null>(null);

export function useShell(): Shell {
  const ctx = useContext(ShellContext);
  if (!ctx) throw new Error("AppShell 안에서만 쓸 수 있습니다");
  return ctx;
}

const TEXT_SIZE_KEY = "erp.textSize";
const NAV_KEY = "erp.navCollapsed";
type TextSize = "sm" | "md" | "lg";

function readCookie(name: string): string | null {
  const m = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]+)`));
  return m?.[1] ?? null;
}
function writeCookie(name: string, value: string) {
  document.cookie = `${name}=${value}; path=/; max-age=31536000; samesite=lax`;
}

const REPO_URL = "https://github.com/jeonghyunseok/handys-turnover-board";

type UserKey = string;
const keyOf = (s: Session): UserKey =>
  s.role === "HOUSEKEEPER" ? `HOUSEKEEPER:${s.actor}` : s.role;

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [session, setSession] = useState<Session>({
    role: DEFAULT_ROLE,
    actor: roleLabel(DEFAULT_ROLE),
  });
  const [ready, setReady] = useState(false);
  const [navOpen, setNavOpen] = useState(false);

  const [collapsed, setCollapsed] = useState(false);
  const [drawerId, setDrawerId] = useState<number | null>(null);
  const [touring, setTouring] = useState(false);
  const [staff, setStaff] = useState<Housekeeper[]>([]);
  const [staffVersion, setStaffVersion] = useState(0);
  const { properties, propertyId, setPropertyId } = useProperty();
  const role = session.role;

  useEffect(() => {
    const r = readCookie(ROLE_COOKIE);
    const a = readCookie(ACTOR_COOKIE);
    const role = isRole(r) ? r : DEFAULT_ROLE;
    setSession({ role, actor: a ? decodeURIComponent(a) : roleLabel(role) });
    setReady(true);
    setCollapsed(localStorage.getItem(NAV_KEY) === "1");
    const saved = localStorage.getItem(TEXT_SIZE_KEY) as TextSize | null;
    document.documentElement.dataset.textSize = saved ?? "md";
  }, []);
  useEffect(() => setNavOpen(false), [pathname]);
  useEffect(() => {
    if (!propertyId) return;
    api
      .staff(propertyId)
      .then(setStaff)
      .catch(() => setStaff([]));
  }, [propertyId, staffVersion]);

  const seesBoard = role === "ADMIN" || role === "MANAGER";
  const [date, setDate] = useState<string | null>(null);
  const [today, setToday] = useState<string | null>(null);
  const board = usePolling(
    async () =>
      ready && seesBoard && propertyId
        ? api.board(propertyId, date ?? undefined)
        : null,
    [ready, seesBoard, propertyId, date],
    10_000,
  );
  useEffect(() => {
    if (board.data && date === null) setToday(board.data.date);
  }, [board.data, date]);

  function toggleNav() {
    if (window.matchMedia("(max-width: 1024px)").matches)
      return setNavOpen(true);
    setCollapsed((c) => {
      localStorage.setItem(NAV_KEY, c ? "0" : "1");
      return !c;
    });
  }

  function switchUser(key: UserKey) {
    const [r, name] = key.split(":");
    const next: Session = {
      role: r as Role,
      actor: name ?? roleLabel(r as Role),
    };
    writeCookie(ROLE_COOKIE, next.role);
    writeCookie(ACTOR_COOKIE, encodeURIComponent(next.actor));
    setSession(next);
    setDrawerId(null);
    const allowed =
      MENU.flatMap((g) => g.items)
        .find((i) => pathname.startsWith(i.href))
        ?.roles.includes(next.role) ?? true;
    if (!allowed) router.push(homeFor(next.role));
  }

  const users: SelectOption<UserKey>[] = [
    { value: "ADMIN", label: "본사 운영", group: "관리" },
    { value: "MANAGER", label: "지점 매니저", group: "관리" },
    ...staff.map((h) => ({
      value: `HOUSEKEEPER:${h.code}`,
      label: h.name,
      hint: h.code,
      group: "하우스키퍼",
    })),
  ];
  const actorName =
    role === "HOUSEKEEPER"
      ? (staff.find((h) => h.code === session.actor)?.name ?? session.actor)
      : session.actor;

  const menu = MENU.map((g) => ({
    ...g,
    items: g.items.filter((i) => i.roles.includes(role)),
  })).filter((g) => g.items.length);
  const current =
    MENU.flatMap((g) => g.items).find((i) => pathname.startsWith(i.href))
      ?.label ??
    (pathname.startsWith("/settings/design")
      ? "디자인 시스템"
      : pathname.startsWith("/settings/architecture")
        ? "서비스 구조"
        : pathname.startsWith("/settings/api")
          ? "API 문서"
          : "");

  return (
    <ShellContext.Provider
      value={{
        role,
        actor: session.actor,
        actorName,
        properties,
        propertyId,
        date,
        today,
        setDate: (d) => setDate(d === today ? null : d),
        board: board.data,
        boardError: board.error,
        boardLoading: board.loading,
        refreshBoard: board.refresh,
        refreshStaff: () => setStaffVersion((v) => v + 1),
        staff,
        openTurnover: setDrawerId,
        startTour: () => {
          if (role === "HOUSEKEEPER") switchUser("MANAGER" as UserKey);
          setTouring(true);
        },
      }}
    >
      <div className={`${styles.shell} ${collapsed ? styles.collapsed : ""}`}>
        <aside
          className={`${styles.sidebar} ${navOpen ? styles.sidebarOpen : ""}`}
          aria-label="메뉴"
        >
          <Link
            href={homeFor(role)}
            className={styles.logo}
            aria-label="핸디즈 홈"
          >
            <img
              src={asset("/brand/handys-logo.svg")}
              alt="handys"
              width={78}
              height={24}
            />
          </Link>
          <button
            className={styles.collapse}
            onClick={toggleNav}
            aria-label="메뉴 접기"
            title="메뉴 접기"
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden
            >
              <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
              <path d="M9.5 4.5v15M15.5 10l-2 2 2 2" />
            </svg>
          </button>
          <nav className={styles.menu}>
            {menu.map((g) => (
              <MenuGroup key={g.group} label={g.group}>
                {g.items.map((i) => (
                  <Link
                    key={i.href}
                    href={i.href}
                    className={`${styles.item} ${pathname.startsWith(i.href) ? styles.itemActive : ""}`}
                    aria-current={
                      pathname.startsWith(i.href) ? "page" : undefined
                    }
                  >
                    {i.label}
                  </Link>
                ))}
              </MenuGroup>
            ))}
            <SettingsMenu pathname={pathname} />
          </nav>
          <div className={styles.me}>
            {actorName !== roleLabel(role) && <span>{roleLabel(role)}</span>}
            <strong>{actorName}</strong>
          </div>
        </aside>
        {navOpen && (
          <button
            className={styles.scrim}
            aria-label="메뉴 닫기"
            onClick={() => setNavOpen(false)}
          />
        )}

        <div className={styles.main}>
          {MOCK && (
            <p className={styles.mockNotice}>
              <strong>목업</strong>
              <span>
                배포된 링크는 서버 없이 목업 데이터로 응답하고, 로컬에서
                도커로 띄우면 실제 백엔드와 DB가 응답합니다.
              </span>
              <a href={REPO_URL} target="_blank" rel="noreferrer">
                코드와 실행 방법
              </a>
            </p>
          )}
          <header className={styles.topbar}>
            <button
              className={`${styles.iconButton} ${styles.menuButton}`}
              aria-label="메뉴 열기"
              title="메뉴 열기"
              onClick={toggleNav}
            >
              <Icon name="menu" />
            </button>
            <h1 className={styles.title}>{current}</h1>
            {PURPOSE[current] && (
              <span className={styles.purpose}>{PURPOSE[current]}</span>
            )}

            <div className={styles.tools}>
              {properties.length > 0 && (
                <span className={styles.hideSm}>
                  <Select
                    label="지점"
                    value={propertyId}
                    options={properties.map((p) => ({
                      value: p.id,
                      label: p.name,
                      hint: `객실 ${p.roomCount}실`,
                    }))}
                    onChange={setPropertyId}
                    align="right"
                  />
                </span>
              )}
              {seesBoard && (
                <Alerts board={date ? null : board.data} onOpen={setDrawerId} />
              )}
              <Select
                label="사용자"
                value={keyOf(session)}
                options={users}
                onChange={switchUser}
                align="right"
              />
            </div>
          </header>

          <main
            key={`${pathname}-${keyOf(session)}`}
            className={`${styles.content} page-enter`}
          >
            {ready ? children : null}
          </main>
        </div>
      </div>
      <TurnoverDrawer
        id={drawerId}
        onClose={() => setDrawerId(null)}
        canAssign={seesBoard}
        staff={staff}
        onChanged={board.refresh}
      />
      <Tour open={touring} onClose={() => setTouring(false)} />
    </ShellContext.Provider>
  );
}

function Popover({
  label,
  icon,
  badge,
  children,
}: {
  label: string;
  icon: ReactNode;
  badge?: number;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (
        e instanceof KeyboardEvent
          ? e.key === "Escape"
          : !ref.current?.contains(e.target as Node)
      )
        setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);
  return (
    <div className={styles.popWrap} ref={ref}>
      <button
        className={styles.iconButton}
        aria-label={label}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        {icon}
        {badge ? <span className={styles.badge}>{badge}</span> : null}
      </button>
      <div
        className={`${styles.pop} ${open ? styles.popOpen : ""}`}
        role="dialog"
        aria-label={label}
        onClick={() => setOpen(false)}
      >
        {children}
      </div>
    </div>
  );
}

const PURPOSE: Record<string, string> = {
  "객실 준비 현황": "입실 시각까지 못 끝낼 객실을 미리 찾아 조치",
  "청소 배정": "하우스키퍼별 배정 목록과 치울 순서",
  "변경 기록": "누가 언제 무엇을 바꿨는지",
  "서비스 구조": "문제에서 AI 검토까지, 생각한 순서",
  "디자인 시스템": "화면에 쓰는 색, 글자, 컴포넌트",
  "API 문서": "백엔드 API를 직접 호출",
};

function Alerts({
  board,
  onOpen,
}: {
  board: Board | null;
  onOpen: (id: number) => void;
}) {
  const items: {
    key: string;
    tone: "danger" | "warn";
    tag: string;
    text: string;
    href: string;
    id?: number;
  }[] = [];
  for (const t of board?.turnovers ?? []) {
    if (t.risk.level === "BREACHED")
      items.push({
        key: `b${t.id}`,
        tone: "danger",
        tag: "마감 지남",
        text: `${t.room.number}호 마감 ${hhmm(t.risk.deadline)}이 지났습니다`,
        href: "/board",
        id: t.id,
      });
    else if (t.risk.level === "CRITICAL")
      items.push({
        key: `c${t.id}`,
        tone: "danger",
        tag: "늦음",
        text: `${t.room.number}호 ${duration(-(t.risk.slackMinutes ?? 0))} 늦을 예정 (예상 ${hhmm(t.risk.projectedReadyAt)})`,
        href: "/board",
        id: t.id,
      });
    else if (
      t.status === "CLEANING" &&
      t.cleaningStartedAt &&
      board &&
      (new Date(board.now).getTime() -
        new Date(t.cleaningStartedAt).getTime()) /
        60000 >
        t.room.cleanMinutes * 1.5
    )
      items.push({
        key: `l${t.id}`,
        tone: "warn",
        tag: "청소 지연",
        text: `${t.room.number}호 청소 ${Math.round((new Date(board.now).getTime() - new Date(t.cleaningStartedAt).getTime()) / 60000)}분째 (기준 ${t.room.cleanMinutes}분)`,
        href: "/board",
        id: t.id,
      });
    else if (t.risk.checkoutOverdue)
      items.push({
        key: `o${t.id}`,
        tone: "warn",
        tag: "퇴실 지연",
        text: `${t.room.number}호 퇴실 예정 ${hhmm(t.checkOutAt)} 지남`,
        href: "/board",
        id: t.id,
      });
  }

  return (
    <Popover
      label={`알림 ${items.length}건`}
      icon={<Icon name="bell" />}
      badge={items.length}
    >
      <div className={styles.popHead}>알림</div>
      {items.length === 0 ? (
        <p className={styles.popEmpty}>새 알림 없음</p>
      ) : (
        <ul className={styles.alertList}>
          {items.map((a) => (
            <li key={a.key}>
              {a.id ? (
                <button className={styles.alert} onClick={() => onOpen(a.id!)}>
                  <Tag tone={a.tone}>{a.tag}</Tag>
                  <span>{a.text}</span>
                </button>
              ) : (
                <Link href={a.href} className={styles.alert}>
                  <Tag tone={a.tone}>{a.tag}</Tag>
                  <span>{a.text}</span>
                </Link>
              )}
            </li>
          ))}
        </ul>
      )}
    </Popover>
  );
}

function SettingsMenu({ pathname }: { pathname: string }) {
  const [size, setSize] = useState<TextSize>("md");
  useEffect(
    () =>
      setSize((document.documentElement.dataset.textSize as TextSize) ?? "md"),
    [],
  );
  function apply(next: TextSize) {
    setSize(next);
    document.documentElement.dataset.textSize = next;
    localStorage.setItem(TEXT_SIZE_KEY, next);
  }
  const link = (href: string, label: string) => (
    <Link
      href={href}
      className={`${styles.item} ${pathname.startsWith(href) ? styles.itemActive : ""}`}
      aria-current={pathname.startsWith(href) ? "page" : undefined}
    >
      {label}
    </Link>
  );
  return (
    <MenuGroup label="설정">
      {link("/settings/architecture", "서비스 구조")}
      {link("/settings/design", "디자인 시스템")}
      {link("/settings/api", "API 문서 (Swagger)")}
      <div className={styles.navRow}>
        <span>글자 크기</span>
        <div
          className={styles.navSegment}
          role="radiogroup"
          aria-label="글자 크기"
        >
          {(["sm", "md", "lg"] as const).map((t) => (
            <button
              key={t}
              role="radio"
              aria-checked={size === t}
              className={size === t ? styles.navSegmentOn : ""}
              onClick={() => apply(t)}
            >
              {t === "sm" ? "작게" : t === "md" ? "보통" : "크게"}
            </button>
          ))}
        </div>
      </div>
    </MenuGroup>
  );
}

const GROUPS_KEY = "erp.closedGroups";

function MenuGroup({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(true);
  useEffect(() => {
    const closed: string[] = JSON.parse(
      localStorage.getItem(GROUPS_KEY) ?? "[]",
    );
    setOpen(!closed.includes(label));
  }, [label]);
  function toggle() {
    const closed = new Set<string>(
      JSON.parse(localStorage.getItem(GROUPS_KEY) ?? "[]"),
    );
    if (open) closed.add(label);
    else closed.delete(label);
    localStorage.setItem(GROUPS_KEY, JSON.stringify([...closed]));
    setOpen(!open);
  }
  return (
    <div className={styles.group}>
      <button
        className={styles.groupLabel}
        aria-expanded={open}
        onClick={toggle}
      >
        {label}
        <svg width="10" height="6" viewBox="0 0 10 6" aria-hidden>
          <path
            d="M1 1l4 4 4-4"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </svg>
      </button>
      <div className={`${styles.groupBody} ${open ? styles.groupOpen : ""}`}>
        <div>{children}</div>
      </div>
    </div>
  );
}

function Icon({ name }: { name: "bell" | "menu" }) {
  const common = {
    width: 20,
    height: 20,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.7,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };
  if (name === "bell")
    return (
      <svg {...common}>
        <path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15z" />
        <path d="M10 20.5a2 2 0 0 0 4 0" />
      </svg>
    );
  return (
    <svg {...common}>
      <path d="M4 7h16M4 12h16M4 17h16" />
    </svg>
  );
}
