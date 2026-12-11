import type { NextConfig } from "next";

/**
 * 브라우저는 같은 오리진의 /api 만 호출하고, Next 서버가 백엔드로 프록시한다.
 * - 로컬: http://localhost:8080
 * - Vercel: API_BASE_URL 에 ECS(ALB) 주소를 넣는다
 * CORS 설정 없이 배포 환경을 바꿀 수 있고, 백엔드 주소가 클라이언트 번들에 노출되지 않는다.
 */
const apiBase = process.env.API_BASE_URL ?? "http://localhost:8080";

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${apiBase}/api/:path*` }];
  },
};

export default nextConfig;
