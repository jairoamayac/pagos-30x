// Servidor de pruebas: mismos handlers que app/api/** y mismas pantallas, sin Next.js.
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { build } from "esbuild";
import { handlers } from "../src/server/handlers";

const routes: [string, RegExp, (req: Request, p: Record<string, string>) => Promise<Response>][] = [
  ["GET", /^\/api\/dashboard$/, (r) => handlers.dashboard(r)],
  ["POST", /^\/api\/goals$/, (r) => handlers.createGoal(r)],
  ["POST", /^\/api\/goals\/suggest$/, (r) => handlers.suggestGoal(r)],
  ["POST", /^\/api\/goals\/(?<id>[^/]+)\/status$/, (r, p) => handlers.goalStatus(r, p)],
  ["GET", /^\/api\/goals\/(?<id>[^/]+)\/agent$/, (r, p) => handlers.goalAgent(r, p)],
  ["POST", /^\/api\/goals\/(?<id>[^/]+)\/mandate$/, (r, p) => handlers.goalMandate(r, p)],
  ["POST", /^\/api\/goals\/(?<id>[^/]+)\/switch$/, (r, p) => handlers.goalSwitch(r, p)],
  ["POST", /^\/api\/goals\/(?<id>[^/]+)\/withdraw$/, (r, p) => handlers.goalWithdraw(r, p)],
  ["GET", /^\/api\/grow$/, (r) => handlers.grow(r)],
  ["POST", /^\/api\/grow\/prize$/, (r) => handlers.prizeOptIn(r)],
  ["GET", /^\/api\/demo\/profile$/, (r) => handlers.currentProfile(r)],
  ["POST", /^\/api\/demo\/profile$/, (r) => handlers.profile(r)],
  ["POST", /^\/api\/credit$/, (r) => handlers.requestCredit(r)],
  ["POST", /^\/api\/credit\/pay$/, (r) => handlers.payInstallment(r)],
  ["POST", /^\/api\/statements$/, (r) => handlers.issueStatement(r)],
  ["GET", /^\/api\/statements\/(?<id>[^/]+)$/, (r, p) => handlers.getStatement(r, p)],
  ["POST", /^\/api\/statements\/(?<id>[^/]+)\/revoke$/, (r, p) => handlers.revokeStatement(r, p)],
  ["POST", /^\/api\/committee$/, (r) => handlers.committee(r)],
  ["POST", /^\/api\/appeals$/, (r) => handlers.appeal(r)],
  ["POST", /^\/api\/appeals\/(?<id>[^/]+)\/resolve$/, (r, p) => handlers.resolveAppeal(r, p)],
  ["POST", /^\/api\/verify$/, (r) => handlers.verify(r)],
  ["GET", /^\/api\/issuer-keys$/, (r) => handlers.issuerKeys(r)],
  ["POST", /^\/api\/demo\/advance$/, (r) => handlers.advance(r)],
  ["POST", /^\/api\/demo\/reset$/, (r) => handlers.reset(r)],
];

const bundle = await build({
  entryPoints: [new URL("./client.tsx", import.meta.url).pathname],
  bundle: true, write: false, format: "esm", jsx: "automatic", platform: "browser",
  nodePaths: ["/opt/npm-tools/node_modules"],
  alias: { qrcode: new URL("./qrcode-stub.ts", import.meta.url).pathname },
  define: { "process.env.NODE_ENV": '"development"' },
  logLevel: "warning",
});
const js = bundle.outputFiles[0].text;
const css = readFileSync(new URL("../app/globals.css", import.meta.url));
const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Pasaporte</title><link rel="stylesheet" href="/globals.css"></head><body><div id="root"></div><script type="module" src="/app.js"></script></body></html>`;

createServer(async (req, res) => {
  const url = new URL(req.url!, "http://localhost");
  const route = routes.find(([m, re]) => m === req.method && re.test(url.pathname));
  if (route) {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const r = new Request(url, { method: req.method, headers: req.headers as HeadersInit, body: req.method === "GET" ? undefined : Buffer.concat(chunks) });
    const out = await route[2](r, url.pathname.match(route[1])!.groups ?? {});
    res.writeHead(out.status, Object.fromEntries(out.headers));
    return res.end(Buffer.from(await out.arrayBuffer()));
  }
  if (url.pathname === "/app.js") { res.writeHead(200, { "content-type": "text/javascript" }); return res.end(js); }
  if (url.pathname === "/globals.css") { res.writeHead(200, { "content-type": "text/css" }); return res.end(css); }
  res.writeHead(200, { "content-type": "text/html" });
  res.end(html);
}).listen(Number(process.env.PORT ?? 3100), () => console.log("Servidor de pruebas en http://localhost:" + (process.env.PORT ?? 3100)));
