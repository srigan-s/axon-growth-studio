import { createServer, type IncomingMessage, request, type Server } from "node:http";
import { type AddressInfo, connect } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
// @ts-expect-error: plain JavaScript, so that node runs it as it is.
import { phoneServer } from "../scripts/phone.mjs";

const TOKEN = "example-example_example-example1";
const seen: { to: string; url: string; headers: IncomingMessage["headers"] }[] = [];
const heard: string[] = [];
const servers: Server[] = [];
const port = (s: Server) => (s.address() as AddressInfo).port;
const listen = async (s: Server) => {
  await new Promise<void>((done) => s.listen(0, "127.0.0.1", done));
  servers.push(s);
  return s;
};

/** Stands in for the app and for the backend: notes what reaches it and greets every socket. */
const stand = (to: string) => {
  const s = createServer((req, res) => {
    seen.push({ to, url: `${req.method} ${req.url}`, headers: req.headers });
    res.end("ok");
  });
  s.on("upgrade", (req, socket) => {
    seen.push({ to, url: req.url ?? "", headers: req.headers });
    socket.write("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\n\r\nhello");
    socket.on("data", (d) => heard.push(String(d)));
    socket.on("error", () => socket.destroy());
  });
  return listen(s);
};

let phone: Server;
let app: Server;
beforeAll(async () => {
  app = await stand("app");
  const backend = await stand("backend");
  phone = await listen(
    phoneServer({ app: port(app), backend: `http://127.0.0.1:${port(backend)}` }),
  );
});
beforeEach(() => {
  seen.length = 0;
  heard.length = 0;
});
afterAll(() => {
  for (const s of servers) {
    s.closeAllConnections();
    s.close();
  }
});

/** `fetch` would tidy up the path before sending it. */
const ask = (path: string, method = "GET", headers = {}) =>
  new Promise<number>((done, fail) =>
    request({ port: port(phone), path, method, headers }, (res) => {
      res.resume();
      done(res.statusCode ?? 0);
    })
      .on("error", fail)
      .end(),
  );

/** Opens a socket at an address, says something once greeted, and returns all it got back. */
const open = (path: string) =>
  new Promise<string>((done) => {
    let got = "";
    const s = connect(port(phone), "127.0.0.1", () =>
      s.write(
        `GET ${path} HTTP/1.1\r\nHost: x\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nCookie: a=b\r\nSec-WebSocket-Key: k\r\n\r\n`,
      ),
    );
    s.on("data", (d) => {
      got += d;
      if (!got.endsWith("hello")) return;
      s.write("from the phone");
      setTimeout(() => s.destroy(), 100);
    });
    s.on("close", () => done(got));
  });

describe("what a phone on the same Wi-Fi can reach", () => {
  it.each([
    `/for/${TOKEN}`,
    `/for/${TOKEN}?preview`,
    `/feedback/${TOKEN}`,
    "/_next/static/chunks/app_for_%5Btoken%5D_page_tsx_12ab._.js",
    "/film/0104bf94.mp3",
    "/icon.svg?icon.12ab.svg",
  ])("opens %s", async (path) => {
    expect(await ask(path)).toBe(200);
    expect(seen.map((s) => s.url)).toEqual([`GET ${path}`]);
  });

  it.each([
    "/overview",
    "/organizations/abc?tab=outreach",
    "/api/local-token",
    "/api/phone",
    "/for",
    `/for/${TOKEN}/more`,
    `/for/${TOKEN}%2fmore`,
    "/for/../api/local-token",
    "/for/%2e%2e/api/local-token",
    "/_next/static/../../api/local-token",
    "/_next/static/..%2f..%2fapi/local-token",
    "/_next/static/%252e%252e/%252e%252e/api/local-token",
    "//localhost/api/local-token",
    "http://localhost/api/local-token",
    "/_next/mcp",
    "/%",
  ])("refuses %s", async (path) => {
    expect(await ask(path)).toBe(404);
    expect(seen).toEqual([]);
  });

  it("tells this computer which app it serves, without asking the app", async () => {
    const said = await fetch(`http://127.0.0.1:${port(phone)}/`).then((r) => r.json());
    expect(said).toMatchObject({ app: port(app) });
    expect(seen).toEqual([]);
  });

  it("only reads, and says nothing about who asks", async () => {
    expect(await ask(`/for/${TOKEN}`, "POST")).toBe(404);
    expect(seen).toEqual([]);
    await ask(`/for/${TOKEN}`, "GET", {
      cookie: "a=b",
      origin: "http://localhost",
      "x-forwarded-host": "localhost",
      range: "bytes=0-1",
    });
    expect(seen[0]?.headers).toEqual({
      host: `localhost:${port(app)}`,
      connection: expect.any(String),
      range: "bytes=0-1",
    });
  });

  it("passes live updates both ways, development updates one way, and no other socket", async () => {
    expect(await open("/api/1.51.2/sync")).toContain("hello");
    expect(seen).toEqual([expect.objectContaining({ to: "backend", url: "/api/1.51.2/sync" })]);
    expect(seen[0]?.headers).not.toHaveProperty("cookie");
    expect(heard).toEqual(["from the phone"]);

    heard.length = 0;
    expect(await open("/_next/hmr?id=1")).toContain("hello");
    expect(seen.at(-1)).toMatchObject({ to: "app", url: "/_next/hmr?id=1" });
    expect(heard).toEqual([]);

    seen.length = 0;
    expect(await open("/api/local-token")).toBe("");
    expect(await open("/api/1.51.2/sync/../../local-token")).toBe("");
    expect(seen).toEqual([]);
  });
});
