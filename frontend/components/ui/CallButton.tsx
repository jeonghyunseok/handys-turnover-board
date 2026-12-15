import { formatPhone } from "@/lib/inputRules";
import styles from "./CallButton.module.css";

export function CallButton({ name, phone }: { name: string; phone: string }) {
  return (
    <a
      className={styles.call}
      href={`tel:${phone}`}
      aria-label={`${name}에게 전화 ${formatPhone(phone)}`}
      title={`${name}에게 전화 ${formatPhone(phone)}`}
    >
      <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
        <path
          d="M5.3 1.8 6.6 4.6a1 1 0 0 1-.25 1.15L5.2 6.8a8.2 8.2 0 0 0 4 4l1.05-1.15a1 1 0 0 1 1.15-.25l2.8 1.3a1 1 0 0 1 .55 1.12l-.4 1.75a1 1 0 0 1-1 .78A12.6 12.6 0 0 1 1.65 2.65a1 1 0 0 1 .78-1l1.75-.4a1 1 0 0 1 1.12.55Z"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
      </svg>
    </a>
  );
}
