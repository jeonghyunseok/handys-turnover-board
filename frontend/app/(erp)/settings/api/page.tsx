import styles from "./api.module.css";

export default function ApiDocsPage() {
  return (
    <div className={styles.page}>
      <p className={styles.lead}>
        여기서 보내는 요청은 화면과 같은 경로로 갑니다. 상단에서 고른 사용자의 권한이 그대로 적용되고, 권한이 없는 API 는 403 으로 막힙니다.
      </p>
      <iframe className={styles.frame} src="/swagger-ui/index.html" title="API 문서" />
    </div>
  );
}
