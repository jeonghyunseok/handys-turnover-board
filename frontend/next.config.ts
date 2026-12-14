import type { NextConfig } from "next";

const ga = process.env.NEXT_PUBLIC_GA_ID
  ? " https://www.googletagmanager.com"
  : "";
const gaConnect = process.env.NEXT_PUBLIC_GA_ID
  ? " https://*.google-analytics.com https://*.analytics.google.com https://www.googletagmanager.com"
  : "";

const csp = [
  "default-src 'self'",

  `script-src 'self' 'unsafe-inline'${ga}${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self'",
  `img-src 'self' data:${gaConnect}`,
  `connect-src 'self'${gaConnect}`,
  "frame-ancestors 'self'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];

const mock = process.env.NEXT_PUBLIC_MOCK === "1";

const mockConfig: NextConfig = {
  output: "export",
  basePath: process.env.NEXT_PUBLIC_BASE_PATH || undefined,
  trailingSlash: true,
  images: { unoptimized: true },
};

const serverConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

const nextConfig = mock ? mockConfig : serverConfig;

export default nextConfig;
