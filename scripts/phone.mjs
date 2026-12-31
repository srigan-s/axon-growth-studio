/**
 * Lets a phone on your Wi-Fi open the two pages customers see, and nothing else.
 *
 * This passes on requests for those pages, their files and their live updates. Your side of the app, its
 * sign-in and every other address get "not found". `npm run dev` starts it. On its own: node scripts/phone.mjs
 */
import { existsSync, readFileSync } from "node:fs";
import { createServer, request } from "node:http";
import { connect } from "node:net";
import { networkInterfaces } from "node:os";
import { pathToFileURL } from "node:url";

const OPEN = [
  /^\/(for|feedback)\/[\w-]+$/,
  /^\/_next\/static\/[\w./~()@[\]-]+$/,
  /^\/__nextjs_font\/[\w-]+\.woff2$/,
  /^\/film\/[\w-]+\.mp3$/,
  /^\/icon\.svg$/,
];
const LIVE = /^\/api\/[\w.-]+\/sync$/;
const DEV = /^\/_next\/hmr(\?|$)/;
const KEEP = [
  "accept",
  "accept-encoding",
  "accept-language",
  "if-modified-since",
  "if-none-match",
  "if-range",
  "range",
  "user-agent",
];

/** The address to pass on, or null. Dots and escapes are settled first, so what is checked is what is sent. */
export function passes(url) {
  try {
    const { pathname, search } = new URL(url, "http://phone");
    const path = decodeURIComponent(pathname);
    return !path.includes("..") && OPEN.some((p) => p.test(path)) ? pathname + search : null;
  } catch {
    return null;
  }
}

/** This computer on the Wi-Fi or a cable. Virtual networks, such as a VPN, don't reach a phone. */
const address = () =>
  Object.entries(networkInterfaces())
    .filter(([name]) => /^(en|eth|wl|wi-?fi)/i.test(name))
    .flatMap(([, list]) => list ?? [])
    .find((a) => a.family === "IPv4" && !a.internal && !a.address.startsWith("169.254."))?.address;

const isHere = (ip = "") => /^(::1|(::ffff:)?127\.)/.test(ip);

export function phoneServer({ app, backend }) {
  const server = createServer((req, res) => {
    const say = (status, text) =>
      res.writeHead(status, { "content-type": "text/plain; charset=utf-8" }).end(text);
    // The app asks this to learn which link and which code to show.
    if (req.url === "/" && isHere(req.socket.remoteAddress)) {
      const ip = address();
      return res
        .writeHead(200, { "content-type": "application/json" })
        .end(JSON.stringify({ app, url: ip ? `http://${ip}:${server.address().port}` : null }));
    }
    const path = passes(req.url);
    if (!path || !["GET", "HEAD"].includes(req.method)) return say(404, "Not found");
    const headers = Object.fromEntries(
      KEEP.flatMap((k) => (req.headers[k] ? [[k, req.headers[k]]] : [])),
    );
    const ask = request(
      { host: "localhost", port: app, path, method: req.method, headers },
      (reply) => {
        res.writeHead(reply.statusCode, reply.headers);
        reply.pipe(res);
      },
    );
    ask.on("error", () => (res.headersSent ? res.destroy() : say(502, "The app isn't running.")));
    res.on("close", () => ask.destroy());
    ask.end();
  });

  server.on("upgrade", (req, socket) => {
    const live = LIVE.test(req.url);
    socket.on("error", () => socket.destroy());
    if (!live && !DEV.test(req.url)) return socket.destroy();
    const { hostname, port, host } = new URL(live ? backend : `http://localhost:${app}`);
    const up = connect(Number(port), hostname, () => {
      const extra = Object.entries(req.headers).filter(([k]) => k.startsWith("sec-websocket-"));
      up.write(
        [
          `GET ${req.url} HTTP/1.1`,
          `Host: ${host}`,
          "Connection: Upgrade",
          "Upgrade: websocket",
          ...extra.map(([k, v]) => `${k}: ${v}`),
          "\r\n",
        ].join("\r\n"),
      );
      up.pipe(socket);
      // Next.js needs its development channel to start the page. A phone may listen to it, but not talk to it.
      if (live) socket.pipe(up);
      else socket.resume();
    });
    up.on("error", () => socket.destroy());
    up.on("close", () => socket.destroy());
    socket.on("close", () => up.destroy());
  });
  return server;
}

export function start() {
  const env = existsSync(".env.local") ? readFileSync(".env.local", "utf8") : "";
  const port = Number(process.env.PHONE_PORT ?? 3100);
  const app = Number(process.env.PORT ?? 3000);
  const server = phoneServer({
    app,
    backend:
      process.env.NEXT_PUBLIC_CONVEX_URL ??
      /^NEXT_PUBLIC_CONVEX_URL=([^\s#]+)/m.exec(env)?.[1] ??
      "http://127.0.0.1:3210",
  });
  server.on("error", async (e) => {
    // One that is already running for this app does the job.
    const there = await fetch(`http://127.0.0.1:${port}`)
      .then((reply) => reply.json())
      .catch(() => null);
    if (there?.app === app) return;
    const why = e.code === "EADDRINUSE" ? `port ${port} is taken` : e.message;
    process.stderr.write(`Customers' pages can't open on a phone: ${why}.\n`);
  });
  server.listen(port, "0.0.0.0", () => {
    const ip = address();
    process.stdout.write(
      ip
        ? `A phone on this Wi-Fi can open customers' pages at http://${ip}:${port}\n`
        : "Join a Wi-Fi network to open customers' pages on a phone.\n",
    );
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) start();
