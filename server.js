// Node.js server for taxpayerjanataparty.org on Hostinger.
// Serves the static site and the visitor counter API at /api/visitor.
// Uses only Node built-ins, so there is nothing to install.

import http from "node:http";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;

// Stats live outside the deployed folder, because every deploy replaces that folder.
const DATA_FILE =
  process.env.VISITOR_DATA_FILE ||
  path.join(os.homedir(), "tjp-data", "visitor-stats.json");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".xml": "application/xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
};

// Files that exist in the repo but must not be downloadable.
const PRIVATE_FILES = new Set(["/server.js", "/package.json", "/package-lock.json"]);

/* ---------- visitor stats storage ---------- */

function defaultStats() {
  return { total: 0, byCountry: {}, recent: [] };
}

async function readStats() {
  try {
    const parsed = JSON.parse(await fs.readFile(DATA_FILE, "utf8"));
    return {
      total: Number(parsed.total) || 0,
      byCountry: parsed.byCountry || {},
      recent: Array.isArray(parsed.recent) ? parsed.recent : [],
    };
  } catch {
    return defaultStats();
  }
}

async function writeStats(stats) {
  await fs.mkdir(path.dirname(DATA_FILE), { recursive: true });
  const tmp = `${DATA_FILE}.${process.pid}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(stats));
  await fs.rename(tmp, DATA_FILE);
}

// Run updates one at a time so two visits arriving together don't overwrite each other.
let queue = Promise.resolve();
function serialized(task) {
  const run = queue.then(task, task);
  queue = run.catch(() => {});
  return run;
}

function topCountries(byCountry, limit = 8) {
  return Object.entries(byCountry)
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([code, count]) => ({ code, count }));
}

function publicView(stats) {
  return {
    total: stats.total,
    topCountries: topCountries(stats.byCountry),
    recent: stats.recent.slice(0, 10),
  };
}

/* ---------- geolocation ---------- */

function clientIp(req) {
  const forwarded = req.headers["x-forwarded-for"];
  const ip =
    (forwarded && String(forwarded).split(",")[0].trim()) ||
    req.headers["x-real-ip"] ||
    req.socket.remoteAddress ||
    "";
  return String(ip).replace(/^::ffff:/, "");
}

function isPrivateIp(ip) {
  return (
    !ip ||
    ip === "::1" ||
    /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|fc|fd|fe80)/i.test(ip)
  );
}

const UNKNOWN = { code: "XX", country: "Unknown", city: "Unknown", region: "" };

async function fetchJson(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(3000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

// Server-side lookups: no browser HTTPS limits apply here.
async function lookupGeo(ip) {
  if (isPrivateIp(ip)) return UNKNOWN;
  try {
    const d = await fetchJson(`https://ipwho.is/${encodeURIComponent(ip)}`);
    if (d.success && d.country_code) {
      return { code: d.country_code, country: d.country, city: d.city || "", region: d.region || "" };
    }
  } catch {
    /* try the next service */
  }
  try {
    const d = await fetchJson(
      `http://ip-api.com/json/${encodeURIComponent(ip)}?fields=status,country,countryCode,regionName,city`
    );
    if (d.status === "success") {
      return { code: d.countryCode, country: d.country, city: d.city || "", region: d.regionName || "" };
    }
  } catch {
    /* fall through */
  }
  return UNKNOWN;
}

/* ---------- HTTP handlers ---------- */

function sendJson(res, status, body) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(JSON.stringify(body));
}

async function handleVisitor(req, res) {
  if (req.method === "GET") {
    return sendJson(res, 200, publicView(await readStats()));
  }
  if (req.method === "POST") {
    const you = await lookupGeo(clientIp(req));
    const stats = await serialized(async () => {
      const s = await readStats();
      s.total += 1;
      s.byCountry[you.code] = (s.byCountry[you.code] || 0) + 1;
      s.recent.unshift({ ...you, at: new Date().toISOString() });
      s.recent = s.recent.slice(0, 20);
      await writeStats(s);
      return s;
    });
    return sendJson(res, 200, { ...publicView(stats), you });
  }
  res.writeHead(405, { Allow: "GET, POST" });
  res.end("Method not allowed");
}

async function sendFile(res, filePath, status = 200) {
  const body = await fs.readFile(filePath);
  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(status, {
    "Content-Type": MIME[ext] || "application/octet-stream",
    "Cache-Control": ext === ".html" ? "no-cache" : "public, max-age=3600",
  });
  res.end(body);
}

async function handleStatic(req, res) {
  let urlPath;
  try {
    urlPath = decodeURIComponent(new URL(req.url, "http://x").pathname);
  } catch {
    urlPath = "/";
  }
  if (urlPath.endsWith("/")) urlPath += "index.html";

  const filePath = path.join(ROOT, path.normalize(urlPath));
  const ext = path.extname(filePath).toLowerCase();
  const hidden = urlPath.split("/").some((part) => part.startsWith(".") || part === "node_modules");

  if (
    filePath.startsWith(ROOT + path.sep) &&
    !hidden &&
    !PRIVATE_FILES.has(urlPath) &&
    MIME[ext]
  ) {
    try {
      return await sendFile(res, filePath);
    } catch {
      /* not found, fall through */
    }
  }
  try {
    await sendFile(res, path.join(ROOT, "404.html"), 404);
  } catch {
    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end("Not found");
  }
}

const server = http.createServer(async (req, res) => {
  try {
    const { pathname } = new URL(req.url, "http://x");
    if (pathname === "/api/visitor") return await handleVisitor(req, res);
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.writeHead(405, { Allow: "GET, HEAD" });
      return res.end("Method not allowed");
    }
    await handleStatic(req, res);
  } catch (err) {
    console.error(err);
    if (!res.headersSent) sendJson(res, 500, { error: "server error" });
    else res.end();
  }
});

server.listen(PORT, () => {
  console.log(`Site running on port ${PORT}, visitor stats in ${DATA_FILE}`);
});
