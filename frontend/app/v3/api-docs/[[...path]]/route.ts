import { passThrough } from "@/lib/backendProxy";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ path?: string[] }> }) {
  const { path = [] } = await params;
  if (path.some((p) => p === ".." || p.includes("/"))) return new Response(null, { status: 400 });
  return passThrough(`/v3/api-docs${path.length ? `/${path.join("/")}` : ""}`, new URL(req.url).search);
}
