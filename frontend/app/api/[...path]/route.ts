import { NextRequest, NextResponse } from "next/server";
import { FORWARDED_REQUEST_HEADERS, FORWARDED_RESPONSE_HEADERS, isAllowed, isKnownPath, roleFrom } from "@/lib/proxyPolicy";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX_BODY_BYTES = 1024 * 1024;

async function proxy(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  let joined: string;
  try {
    joined = path.map((p) => encodeURIComponent(decodeURIComponent(p))).join("/");
  } catch {
    joined = "";
  }

  const role = roleFrom(req.cookies.get("role")?.value);
  if (!joined || !isAllowed(req.method, joined, role)) {
    if (joined && isKnownPath(req.method, joined)) {
      return NextResponse.json({ title: "forbidden", status: 403, detail: "이 권한으로는 쓸 수 없는 기능입니다." }, { status: 403 });
    }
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
  headers.set("x-actor-role", role);

  const actor = req.cookies.get("actor")?.value;
  headers.set("x-actor", actor && /^[\w%.-]{1,150}$/.test(actor) ? actor : encodeURIComponent(role === "MANAGER" ? "지점 매니저" : role));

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
