import { isLoopbackRequest } from "../../../domain/localAuth";
import { localAuth } from "../../_lib/authMode";

export const dynamic = "force-dynamic";

/** Where a phone on the same Wi-Fi opens a customer's page, while the app runs on this computer (scripts/phone.mjs). */
export async function GET(req: Request) {
  const host = req.headers.get("host");
  if (!localAuth || !isLoopbackRequest(host, req.headers.get("origin")))
    return new Response(null, { status: 404 });
  const phone = await fetch(`http://127.0.0.1:${process.env.PHONE_PORT ?? 3100}/`, {
    cache: "no-store",
    signal: AbortSignal.timeout(1000),
  })
    .then((r) => r.json() as Promise<{ app?: number; url?: string | null }>)
    .catch(() => null);
  // Another copy of the app may be the one it serves.
  const ours = phone?.app === Number(host?.split(":").at(-1));
  return Response.json(
    { url: ours ? (phone?.url ?? null) : null },
    { headers: { "cache-control": "no-store" } },
  );
}
