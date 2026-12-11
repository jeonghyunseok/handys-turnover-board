"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { Property } from "@/lib/types";
import styles from "./AppHeader.module.css";

const NAV = [
  { href: "/board", label: "턴오버 보드", icon: "dashboard" },
  { href: "/housekeeper", label: "하우스키퍼", icon: "cleaning_services" },
  { href: "/metrics", label: "SLA 지표", icon: "monitoring" },
];

export function AppHeader({
  properties,
  propertyId,
  onPropertyChange,
  now,
}: {
  properties: Property[];
  propertyId: number | null;
  onPropertyChange: (id: number) => void;
  now?: string;
}) {
  const pathname = usePathname();
  return (
    <header className={styles.header}>
      <div className={styles.inner}>
        <Link href="/board" className={styles.brand} aria-label="핸디즈 턴오버 보드">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/handys-logo.svg" alt="handys" className={styles.logo} />
          <span className={styles.divider} />
          <span className={styles.product}>Turnover Board</span>
        </Link>
        <nav className={styles.nav}>
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className={`${styles.navItem} ${pathname?.startsWith(n.href) ? styles.active : ""}`}>
              <span className="material-symbols-outlined">{n.icon}</span>
              <span className={styles.navLabel}>{n.label}</span>
            </Link>
          ))}
        </nav>
        <div className={styles.right}>
          {now && (
            <span className={styles.clock} title="서버 기준 현재 시각 (데모 모드에서는 시뮬레이터 시각)">
              <span className="material-symbols-outlined">schedule</span>
              {new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(now))}
            </span>
          )}
          <select
            className={styles.select}
            value={propertyId ?? ""}
            onChange={(e) => onPropertyChange(Number(e.target.value))}
            aria-label="지점 선택"
          >
            {properties.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
      </div>
    </header>
  );
}
