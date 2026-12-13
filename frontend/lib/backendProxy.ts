import { NextResponse } from "next/server";

const BASE = process.env.API_BASE_URL ?? "http://localhost:8080";

export async function passThrough(path: string, search: string): Promise<Response> {
  try {
    const res = await fetch(`${BASE}${path}${search}`, { cache: "no-store" });
    const headers = new Headers();
    const type = res.headers.get("content-type");
    if (type) headers.set("content-type", type);
    return new Response(res.body, { status: res.status, headers });
  } catch {
    return NextResponse.json({ message: "API 서버에 연결하지 못했습니다" }, { status: 502 });
  }
}
