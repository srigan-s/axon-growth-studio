import { createPrivateKey, sign } from "node:crypto";
import {
  isLoopbackRequest,
  LOCAL_AUDIENCE,
  LOCAL_ISSUER,
  LOCAL_SUBJECT,
} from "../../../domain/localAuth";
import { localAuth } from "../../_lib/authMode";

export const dynamic = "force-dynamic";

const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");

/** Signs a one-hour token for the local operator. Answers 404 unless local mode is on in development. */
export function GET(req: Request) {
  const key = process.env.LOCAL_AUTH_PRIVATE_KEY;
  if (!localAuth || !key || !isLoopbackRequest(req.headers.get("host"), req.headers.get("origin")))
    return new Response(null, { status: 404 });
  const iat = Math.floor(Date.now() / 1000);
  const payload = `${encode({ alg: "ES256", typ: "JWT", kid: "local" })}.${encode({
    iss: LOCAL_ISSUER,
    sub: LOCAL_SUBJECT,
    aud: LOCAL_AUDIENCE,
    iat,
    exp: iat + 3600,
  })}`;
  const signature = sign("sha256", Buffer.from(payload), {
    key: createPrivateKey(Buffer.from(key, "base64")),
    dsaEncoding: "ieee-p1363",
  });
  return Response.json(
    { token: `${payload}.${signature.toString("base64url")}` },
    { headers: { "cache-control": "no-store" } },
  );
}
