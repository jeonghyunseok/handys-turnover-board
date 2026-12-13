import type { ButtonHTMLAttributes } from "react";
import { Spinner } from "./Loading";
import styles from "./ui.module.css";

type Variant = "primary" | "secondary" | "ghost";
type Size = "lg" | "md" | "sm";

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;

  busy?: boolean;
  block?: boolean;
}

export function Button({ variant = "secondary", size = "md", busy, block, className, disabled, children, ...rest }: Props) {
  return (
    <button
      {...rest}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      className={[styles.button, styles[variant], styles[size], block && styles.block, busy && styles.busy, className]
        .filter(Boolean)
        .join(" ")}
    >
      {busy && <Spinner size={14} label="처리 중" />}
      {children}
    </button>
  );
}
