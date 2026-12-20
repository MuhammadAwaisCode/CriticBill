import { collectAnalytics } from "./analytics.mjs";
import http from "node:http";
import { readFile } from "node:fs/promises";
import { createHmac } from "node:crypto";
import { isIP } from "node:net";
import { pathToFileURL } from "node:url";
import { config } from "./config.mjs";
import {
  services,
  ApiError,
  validateDemo,
  validId,
  statuses,
} from "./services.mjs";
const staticFiles = {
  "/robots.txt": ["robots.txt", "text/plain; charset=utf-8"],
  "/sitemap.xml": ["sitemap.xml", "application/xml; charset=utf-8"],
  "/": ["index.html", "text/html; charset=utf-8"],
  "/admin": ["admin.html", "text/html; charset=utf-8"],
  "/privacy": ["privacy.html", "text/html; charset=utf-8"],
  "/assets/site.css": ["assets/site.css", "text/css; charset=utf-8"],
  "/style.css": ["style.css", "text/css; charset=utf-8"],
  "/confirm": ["confirm.html", "text/html; charset=utf-8"],
  "/confirm.js": ["confirm.js", "text/javascript; charset=utf-8"],
  "/analytics.js": ["analytics.js", "text/javascript; charset=utf-8"],
  "/meta-pixel.js": ["meta-pixel.js", "text/javascript; charset=utf-8"],
  "/app.js": ["app.js", "text/javascript; charset=utf-8"],
  "/assets/admin.css": ["assets/admin.css", "text/css; charset=utf-8"],
  "/assets/admin.js": ["assets/admin.js", "text/javascript; charset=utf-8"],
  "/assets/logo.webp": ["assets/logo.webp", "image/webp"],
};
const headers = {
  "Content-Security-Policy":
    "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "X-Frame-Options": "DENY",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  "Cache-Control": "no-store",
};
function json(res, status, data) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(data));
}
async function body(req) {
  if (req.headers["content-type"]?.split(";")[0] !== "application/json")
    throw new ApiError(415, "JSON required.");
  if (Number(req.headers["content-length"]) > 4096)
    throw new ApiError(413, "Request too large.");
  if (req.body !== undefined) {
    const x = req.body;
    if (
      !x ||
      typeof x !== "object" ||
      Array.isArray(x) ||
      Buffer.isBuffer(x) ||
      Buffer.byteLength(JSON.stringify(x)) > 4096
    )
      throw new ApiError(400, "Invalid JSON body.");
    return x;
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 4096) throw new ApiError(413, "Request too large.");
    chunks.push(chunk);
  }
  try {
    const x = JSON.parse(Buffer.concat(chunks));
    if (!x || typeof x !== "object" || Array.isArray(x)) throw Error();
    return x;
  } catch {
    throw new ApiError(400, "Invalid JSON.");
  }
}
function getToken(req) {
  const raw = req.headers.cookie
    ?.split(";")
    .map((s) => s.trim())
    .find((s) => s.startsWith("cb_session="))
    ?.slice(11);
  return raw && /^[\w.-]{1,6000}$/.test(raw) ? raw : null;
}
function session(res, c, token = "", seconds = 0) {
  res.setHeader(
    "Set-Cookie",
    `cb_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${seconds}${c.secure ? "; Secure" : ""}`,
  );
}
function setSession(res, c, data) {
  if (!data?.access_token || !/^[\w.-]+$/.test(data.access_token))
    throw new ApiError(503, "Invalid authentication response.");
  session(
    res,
    c,
    data.access_token,
    Math.min(Number(data.expires_in) || 1800, 1800),
  );
}
export function createServer(c, transport = fetch, createMailer) {
  const s = services(c, transport, createMailer),
    limits = new Map();
  function rate(req, kind, max) {
    let ip = req.socket.remoteAddress || "unknown";
    if (c.trustProxy) {
      const forwarded = req.headers["x-forwarded-for"];
      if (typeof forwarded === "string" && isIP(forwarded.trim()))
        ip = forwarded.trim();
    }
    const key = kind + ":" + ip,
      now = Date.now();
    if (limits.size > 5000) {
      for (const [k, v] of limits) if (v.until <= now) limits.delete(k);
      if (limits.size > 5000 && !limits.has(key))
        throw new ApiError(429, "Try later.");
    }
    const entry = limits.get(key);
    if (!entry || entry.until <= now)
      limits.set(key, { count: 1, until: now + 60000 });
    else if (++entry.count > max)
      throw new ApiError(429, "Too many requests. Try again in a minute.");
    return ip;
  }
  return http.createServer(
    { requestTimeout: 15000, headersTimeout: 10000, maxHeaderSize: 16384 },
    async (req, res) => {
      for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
      if (c.secure)
        res.setHeader("Strict-Transport-Security", "max-age=31536000");
      try {
        const url = new URL(req.url, c.origin),
          path = url.pathname,
          method = req.method,
          token = getToken(req);
        if (
          (method === "GET" || method === "HEAD") &&
          Object.hasOwn(staticFiles, path)
        ) {
          const [file, type] = staticFiles[path];
          const data = await readFile(
            new URL("../public/" + file, import.meta.url),
          );
          if (file === "index.html")
            res.setHeader("Content-Security-Policy", headers["Content-Security-Policy"].replace(
              "connect-src 'self'", `connect-src ${c.origin}/api/demo ${c.origin}/api/analytics`,
            ).replace("img-src 'self'", "img-src 'self' https://www.facebook.com/tr/"));
          res.setHeader("Content-Type", type);
          res.setHeader("Content-Length", data.length);
          if (path.startsWith("/assets/"))
            res.setHeader("Cache-Control", "public, max-age=3600");
          res.writeHead(200);
          return res.end(method === "HEAD" ? undefined : data);
        }
        if (method === "POST" || method === "PATCH") {
          if (req.headers.origin !== c.origin)
            throw new ApiError(403, "Invalid request origin.");
        }
        if (path === "/api/analytics" && method === "POST") {
          rate(req, "analytics", 90);
          if (!c.analyticsSecret) throw new ApiError(503, "Analytics unavailable.");
          const event = await body(req);
          await collectAnalytics(event, c.analyticsSecret, transport);
          res.writeHead(204);
          return res.end();
        }
        if (path === "/api/confirm" && method === "POST") {
          rate(req, "confirm", 10);
          await s.confirm(await body(req));
          return json(res, 200, {
            message:
              "Confirmation recorded. Existing unsubscribe preferences remain in effect.",
          });
        }
        if (path === "/api/demo" && method === "POST") {
          const ip = rate(req, "demo", 12),
            x = validateDemo(await body(req));
          if (!c.dbReady)
            throw new ApiError(
              503,
              "Database setup is not complete. No request was saved.",
            );
          const data = await s.rest("rpc/criticbill_submit_demo", {
            method: "POST",
            service: true,
            body: {
              p_email: x.email,
              p_plan: x.plan,
              p_marketing: x.marketing,
              p_tags: x.tags,
              p_name: x.name,
              p_phone: x.phone,
              p_business: x.business,
              p_network: createHmac("sha256", c.rateSecret)
                .update(ip)
                .digest("hex"),
              p_consent: true,
            },
          });
          if (data?.result === "limited")
            throw new ApiError(429, "Too many requests. Please try later.");
          if (data?.result === "duplicate")
            return json(res, 200, {
              message:
                "Your demo request is already recorded or has just been received.",
            });
          if (data?.result !== "created" || !validId(data.id))
            throw new ApiError(
              503,
              "Unable to confirm your request. Please retry.",
            );
          const invited = await s.notify(data.id, x);
          return json(res, 201, {
            message:
              "Demo request saved." +
              (x.marketing
                ? invited
                  ? " Check your inbox to confirm marketing emails."
                  : " Marketing confirmation could not be verified."
                : " Our team can contact you to arrange your demo."),
          });
        }
        if (path === "/api/admin/login" && method === "POST") {
          rate(req, "login", 5);
          const { email, password } = await body(req);
          if (
            typeof email !== "string" ||
            email.length > 254 ||
            !email.includes("@") ||
            typeof password !== "string" ||
            password.length > 256 ||
            !password
          )
            throw new ApiError(400, "Enter your email and password.");
          let data;
          try {
            data = await s.auth("token?grant_type=password", {
              method: "POST",
              body: { email, password },
            });
            await s.member(data.access_token);
          } catch (e) {
            if (e.status === 503 || e.status === 429) throw e;
            throw new ApiError(401, "Sign-in failed.");
          }
          setSession(res, c, data);
          return json(res, 200, {
            message: "Password verified. Complete two-factor authentication.",
          });
        }
        if (path === "/api/admin/session" && method === "GET") {
          const user = await s.member(token),
            ready = await s.rest("rpc/criticbill_is_admin", {
              method: "POST",
              token,
              body: {},
            });
          const factor = user.factors?.find(
            (f) => f.factor_type === "totp" && f.status === "verified",
          );
          return json(res, 200, {
            ready: ready === true,
            factorId: factor?.id || null,
          });
        }
        if (path === "/api/admin/mfa/enroll" && method === "POST") {
          rate(req, "mfa", 5);
          await body(req);
          const user = await s.member(token);
          if (user.factors?.some((f) => f.status === "verified"))
            throw new ApiError(403, "A verified factor already exists.");
          // Remove abandoned, unverified TOTP factors before enrollment; no verified factors are removed.
          for (const f of user.factors || [])
            if (
              f.factor_type === "totp" &&
              f.status === "unverified" &&
              validId(f.id)
            )
              await s.auth("factors/" + f.id, { method: "DELETE", token });
          const data = await s.auth("factors", {
            method: "POST",
            token,
            body: {
              factor_type: "totp",
              friendly_name: "CriticBill",
              issuer: "CriticBill",
            },
          });
          if (!validId(data?.id) || !data.totp?.secret)
            throw new ApiError(503, "Unable to start two-factor setup.");
          return json(res, 200, {
            factorId: data.id,
            secret: data.totp.secret,
          });
        }
        if (path === "/api/admin/mfa/verify" && method === "POST") {
          rate(req, "mfa", 5);
          const user = await s.member(token),
            { factorId, code } = await body(req);
          if (
            !validId(factorId) ||
            typeof code !== "string" ||
            !/^\d{6}$/.test(code) ||
            !user.factors?.some(
              (f) => f.id === factorId && f.factor_type === "totp",
            )
          )
            throw new ApiError(400, "Invalid verification code or factor.");
          const challenge = await s.auth("factors/" + factorId + "/challenge", {
            method: "POST",
            token,
            body: {},
          });
          const data = await s.auth("factors/" + factorId + "/verify", {
            method: "POST",
            token,
            body: { challenge_id: challenge.id, code },
          });
          await s.admin(data.access_token);
          setSession(res, c, data);
          return json(res, 200, { message: "Verified." });
        }
        if (path === "/api/admin/logout" && method === "POST") {
          await body(req);
          session(res, c);
          if (token) {
            try {
              await s.auth("logout?scope=local", { method: "POST", token });
            } catch {
              /* local cookie removed; JWT expires automatically */
            }
          }
          return json(res, 200, { message: "Signed out locally." });
        }
        const columns =
          "id,name,phone,business,email,plan,attribution,marketing_at,confirmed_at,invite_status,status,notification_status,created_at,updated_at";
        if (path === "/api/admin/requests" && method === "GET") {
          await s.admin(token);
          const page = Number(url.searchParams.get("page") || 0);
          if (!Number.isSafeInteger(page) || page < 0 || page > 1000)
            throw new ApiError(400, "Invalid page.");
          const state = url.searchParams.get("status");
          if (state && !statuses.includes(state))
            throw new ApiError(400, "Invalid status.");
          const rows = await s.rest(
            `criticbill_demo_requests?select=${columns}&order=created_at.desc,id.desc&limit=26&offset=${page * 25}${state ? "&status=eq." + state : ""}`,
            { token },
          );
          return json(res, 200, {
            rows: rows.slice(0, 25),
            more: rows.length > 25,
          });
        }
        if (path === "/api/admin/requests" && method === "PATCH") {
          rate(req, "update", 40);
          await s.admin(token);
          const { id, status } = await body(req);
          if (!validId(id) || !statuses.includes(status))
            throw new ApiError(400, "Invalid request or status.");
          const rows = await s.rest(
            `criticbill_demo_requests?id=eq.${id}&select=${columns}`,
            {
              method: "PATCH",
              token,
              body: { status },
              prefer: "return=representation",
            },
          );
          if (rows?.length !== 1) throw new ApiError(404, "Request not found.");
          return json(res, 200, { row: rows[0] });
        }
        throw new ApiError(404, "Not found.");
      } catch (err) {
        if (res.headersSent) return res.end();
        if (!(err instanceof ApiError))
          console.error("Unexpected server error:", err.name);
        json(res, err instanceof ApiError ? err.status : 500, {
          message:
            err instanceof ApiError
              ? err.message
              : "Unexpected server error. Please retry.",
        });
      }
    },
  );
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const c = config();
  createServer(c).listen(c.port, c.host, () =>
    console.log(
      `CriticBill: ${c.origin} | database ${c.dbReady ? "configured (not verified)" : "not configured; preview only"}`,
    ),
  );
}
