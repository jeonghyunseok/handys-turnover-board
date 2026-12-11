import { NextRequest, NextResponse } from "next/server";
import { FORWARDED_REQUEST_HEADERS, FORWARDED_RESPONSE_HEADERS, isAllowed } from "@/lib/proxyPolicy";

/**
 * BFF 프록시: 브라우저 → (이 라우트) → 백엔드.
 * - 서비스 토큰(API_TOKEN)은 서버 환경변수로만 읽고 응답·번들에 절대 싣지 않는다
 * - 허용 목록에 없는 메서드·경로는 백엔드에 닿기 전에 404
 * - 백엔드 주소(API_BASE_URL)는 런타임 값이라 이미지 하나로 환경을 바꿀 수 있다
 */
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX_BODY_BYTES = 1024 * 1024;

async function proxy(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  let joined: string;
  try {
    joined = path.map((p) => encodeURIComponent(decodeURIComponent(p))).join("/");
  } catch {
    joined = ""; // 잘못된 퍼센트 인코딩
  }
  if (!joined || !isAllowed(req.method, joined)) {
    return NextResponse.json({ title: "not-found", status: 404 }, { status: 404 });
  }

  const base = process.env.API_BASE_URL ?? "http://localhost:8080";
  const target = new URL(`/api/${joined}`, base);
  target.search = req.nextUrl.search;

  const headers = new Headers();
  for (const name of FORWARDED_REQUEST_HEADERS) {
    const v = req.headers.get(name);
    if (v) headers.set(name, v);
  }
  const token = process.env.API_TOKEN;
  if (token) headers.set("x-api-token", token);

  let body: ArrayBuffer | undefined;
  if (req.method !== "GET" && req.method !== "HEAD") {
    body = await req.arrayBuffer();
    if (body.byteLength > MAX_BODY_BYTES) {
      return NextResponse.json({ title: "payload-too-large", status: 413 }, { status: 413 });
    }
  }

  let upstream: Response;
  try {
    upstream = await fetch(target, { method: req.method, headers, body, cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(15_000) });
  } catch {
    // 백엔드 주소·오류 내용은 브라우저에 노출하지 않는다
    return NextResponse.json({ title: "upstream-unavailable", status: 502, detail: "서버에 연결하지 못했습니다." }, { status: 502 });
  }

  const out = new Headers({ "cache-control": "no-store" });
  for (const name of FORWARDED_RESPONSE_HEADERS) {
    const v = upstream.headers.get(name);
    if (v) out.set(name, v);
  }
  return new NextResponse(upstream.body, { status: upstream.status, headers: out });
}

export { proxy as GET, proxy as POST, proxy as PUT, proxy as PATCH, proxy as DELETE };
