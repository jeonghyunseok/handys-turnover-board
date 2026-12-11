import type { NextConfig } from "next";

/**
 * 브라우저는 같은 오리진의 /api 만 호출한다. app/api/[...path]/route.ts(BFF)가 허용 목록을 확인하고
 * 서비스 토큰을 붙여 백엔드로 전달한다. 백엔드 주소와 토큰은 런타임 환경변수(API_BASE_URL, API_TOKEN)다.
 */

// 보안 헤더: 클릭재킹·MIME 스니핑·리퍼러 유출 방지, 외부 리소스는 Google Fonts(아이콘)만 허용
const csp = [
  "default-src 'self'",
  // Next 런타임 인라인 스크립트. nonce 도입 시 제거. 개발 서버(HMR)만 eval 허용
  `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data:",
  "connect-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
