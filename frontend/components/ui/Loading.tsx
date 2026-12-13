import styles from "./Loading.module.css";

export function Skeleton({ width = "100%", height = 14, radius = 6 }: { width?: number | string; height?: number; radius?: number }) {
  return <span className={styles.skeleton} style={{ width, height, borderRadius: radius }} aria-hidden />;
}

export function Spinner({ size = 16, label = "불러오는 중" }: { size?: number; label?: string }) {
  return <span className={styles.spinner} style={{ width: size, height: size }} role="status" aria-label={label} />;
}

export function BoardSkeleton() {
  return (
    <div className={styles.board} aria-busy="true" aria-label="불러오는 중">
      <div className={styles.cards}>
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className={styles.card}>
            <Skeleton width="45%" height={12} />
            <Skeleton width="35%" height={28} />
            <Skeleton width="70%" height={11} />
          </div>
        ))}
      </div>
      <div className={styles.table}>
        <div className={styles.toolbar}>
          {[64, 88, 72, 60].map((w, i) => (
            <Skeleton key={i} width={w} height={34} radius={999} />
          ))}
        </div>
        {Array.from({ length: 7 }, (_, i) => (
          <div key={i} className={styles.row}>
            <Skeleton width={70} />
            <Skeleton width={44} height={22} radius={4} />
            <Skeleton width={56} height={22} radius={4} />
            <Skeleton width={48} />
            <Skeleton width={48} />
            <Skeleton width={60} />
          </div>
        ))}
      </div>
    </div>
  );
}

export function ListSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className={styles.list} aria-busy="true" aria-label="불러오는 중">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className={styles.card}>
          <Skeleton width="30%" height={16} />
          <Skeleton width="80%" />
          <Skeleton width="60%" />
        </div>
      ))}
    </div>
  );
}
