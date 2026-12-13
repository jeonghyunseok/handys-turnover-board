import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (process.env.DEMO_LOGIN === "false") return NextResponse.json([], { status: 404 });
  const propertyId = Number(new URL(req.url).searchParams.get("propertyId"));
  if (!Number.isInteger(propertyId) || propertyId <= 0) return NextResponse.json([]);
  const base = process.env.API_BASE_URL ?? "http://localhost:8080";
  const headers: Record<string, string> = { "x-actor-role": "MANAGER" };
  if (process.env.API_TOKEN) headers["x-api-token"] = process.env.API_TOKEN;
  try {
    const res = await fetch(`${base}/api/properties/${propertyId}/housekeepers`, { headers, cache: "no-store" });
    const list = res.ok ? ((await res.json()) as { id: number; code: string; name: string }[]) : [];
    return NextResponse.json(list.map((h) => ({ id: h.id, code: h.code, name: h.name })));
  } catch {
    return NextResponse.json([]);
  }
}
