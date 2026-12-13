import { MOCK } from "@/lib/runtime";
import styles from "./api.module.css";

export default function ApiDocsPage() {
  if (MOCK)
    return (
      <div className={styles.page}>
        <p className={styles.lead}>
          목업 화면에는 서버가 없어 API 문서를 열 수 없습니다. 저장소를 받아
          실행하면 이 자리에 Swagger 문서가 열립니다.
        </p>
      </div>
    );
  return (
    <div className={styles.page}>
      <p className={styles.lead}>
        여기서 보내는 요청은 화면과 같은 경로로 갑니다. 상단에서 고른 사용자의
        권한이 그대로 적용되고, 권한이 없는 API 는 403 으로 막힙니다.
      </p>
      <iframe
        className={styles.frame}
        src="/swagger-ui/index.html"
        title="API 문서"
      />
    </div>
  );
}
