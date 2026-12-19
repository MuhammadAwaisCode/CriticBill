import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "../src/server.mjs";
import { config } from "../src/config.mjs";
import { validateDemo } from "../src/services.mjs";
const id = "11111111-1111-4111-8111-111111111111",
  factor = "22222222-2222-4222-8222-222222222222";
const sample = {
  name: "Test Customer",
  phone: "0300 1234567",
  business: "Retail store",
  consent: true,
};
const c = {
  origin: "http://localhost:3000",
  secure: false,
  dbReady: true,
  project: "https://test.supabase.co",
  publicKey: "sb_publishable_mock",
  secretKey: "sb_secret_mock",
  rateSecret: "a".repeat(64),
  resendKey: "re_mock",
  from: "test@example.com",
  to: "admin@example.com",
  smtp: {
    host: "smtp.example.com",
    port: 465,
    secure: true,
    user: "test@example.com",
    password: "mock-password",
    from: "test@example.com",
  },
};
const ok = (data, status = 200) => Response.json(data, { status });
function mock({ failDb = false, failMail = false, nonAdmin = false } = {}) {
  let record,
    enrolled = false,
    verified = false,
    emails = 0;
  const calls = [];
  const transport = async (url, opt) => {
    const u = new URL(url),
      p = u.pathname,
      b = opt.body ? JSON.parse(opt.body) : null,
      token = opt.headers.Authorization;
    calls.push([p, opt.method, opt.headers.apikey]);
    if (u.host === "api.resend.com")
      throw Error("Unexpected Resend request");
    if (p.endsWith("/rpc/criticbill_submit_demo")) {
      assert.equal(opt.headers.apikey, c.secretKey);
      if (failDb) return ok({}, 500);
      if (record) return ok({ result: "duplicate" });
      record = {
        id,
        name: b.p_name,
        phone: b.p_phone,
        business: b.p_business,
        status: "new",
        notification_status: "pending",
        created_at: new Date().toISOString(),
      };
      return ok({ result: "created", id });
    }
    if (p.endsWith("/token"))
      return ok({ access_token: "aal1-token", expires_in: 3600 });
    if (p.endsWith("/user"))
      return token
        ? ok({
            id,
            factors: enrolled
              ? [
                  {
                    id: factor,
                    factor_type: "totp",
                    status: verified ? "verified" : "unverified",
                  },
                ]
              : [],
          })
        : ok({}, 401);
    if (p.endsWith("/criticbill_admins"))
      return ok(nonAdmin ? [] : [{ user_id: id }]);
    if (p.endsWith("/rpc/criticbill_is_admin"))
      return ok(token === "Bearer aal2-token");
    if (p.endsWith("/factors") && opt.method === "POST") {
      enrolled = true;
      return ok({ id: factor, totp: { secret: "TESTSECRET" } });
    }
    if (p.endsWith("/challenge")) return ok({ id: "challenge" });
    if (p.endsWith("/verify")) {
      if (b.code !== "123456") return ok({}, 400);
      verified = true;
      return ok({ access_token: "aal2-token", expires_in: 3600 });
    }
    if (p.endsWith("/criticbill_demo_requests")) {
      if (opt.method === "PATCH" && opt.headers.apikey === c.secretKey) {
        record.notification_status = b.notification_status;
        return new Response(null, { status: 204 });
      }
      if (token !== "Bearer aal2-token") return ok({}, 403);
      if (opt.method === "PATCH") {
        record.status = b.status;
        return ok([record]);
      }
      return ok(record ? [record] : []);
    }
    if (p.endsWith("/logout")) return new Response(null, { status: 204 });
    throw Error("Unexpected mock route " + p);
  };
  return {
    transport,
    createMailer: () => ({
      async sendMail(message) {
        assert.ok(record, "Lead must be saved before email");
        assert.equal(message.to, c.to);
        emails++;
        if (failMail) throw Error("SMTP mock failure");
        return { accepted: [message.to] };
      },
    }),
    calls,
    get record() {
      return record;
    },
    get emails() {
      return emails;
    },
  };
}
async function withServer(t, fn, opts = {}, conf = c) {
  const m = mock(opts),
    server = createServer(conf, m.transport, m.createMailer);
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => new Promise((r) => server.close(r)));
  const base = "http://127.0.0.1:" + server.address().port;
  let cookie = "";
  const req = async (path, method = "GET", data, origin = conf.origin) => {
    const res = await fetch(base + path, {
      method,
      headers: {
        Origin: origin,
        ...(cookie ? { Cookie: cookie } : {}),
        ...(data === undefined ? {} : { "Content-Type": "application/json" }),
      },
      body: data === undefined ? undefined : JSON.stringify(data),
    });
    const set = res.headers.get("set-cookie");
    if (set) cookie = set.split(";")[0];
    return res;
  };
  await fn(req, m);
}
test("normalization, consent, invalid phone", () => {
  assert.equal(validateDemo(sample).phone, "+923001234567");
  assert.throws(() => validateDemo({ ...sample, consent: false }));
  assert.throws(() => validateDemo({ ...sample, phone: "123" }));
});
test("config requires HTTPS outside loopback", () =>
  assert.throws(() => config({ APP_ORIGIN: "http://example.com" })));
test("static page and secrets not exposed", async (t) =>
  withServer(t, async (req) => {
    const r = await req("/");
    assert.equal(r.status, 200);
    assert.match(await r.text(), /CriticBill/);
    assert.match(
      r.headers.get("content-security-policy"),
      /frame-ancestors 'none'/,
    );
    assert.equal((await req("/.env.local")).status, 404);
    assert.equal((await req("/src/config.mjs")).status, 404);
  }));
test("invalid origin and invalid form reject before storage", async (t) =>
  withServer(t, async (req, m) => {
    assert.equal(
      (await req("/api/demo", "POST", sample, "https://evil.example")).status,
      403,
    );
    assert.equal(
      (await req("/api/demo", "POST", { ...sample, consent: false })).status,
      400,
    );
    assert.equal(m.calls.length, 0);
  }));
test("real route writes first, notifies once, suppresses duplicate", async (t) =>
  withServer(t, async (req, m) => {
    assert.equal((await req("/api/demo", "POST", sample)).status, 201);
    assert.equal(m.record.phone, "+923001234567");
    assert.equal(m.record.notification_status, "accepted");
    assert.equal((await req("/api/demo", "POST", sample)).status, 200);
    assert.equal(m.emails, 1);
  }));
test("database failure is not success and does not send email", async (t) =>
  withServer(
    t,
    async (req, m) => {
      assert.equal((await req("/api/demo", "POST", sample)).status, 503);
      assert.equal(m.emails, 0);
    },
    { failDb: true },
  ));
test("SMTP failure does not erase persisted lead", async (t) =>
  withServer(
    t,
    async (req, m) => {
      assert.equal((await req("/api/demo", "POST", sample)).status, 201);
      assert.equal(m.record.notification_status, "failed");
    },
    { failMail: true },
  ));
test("no credentials means no fake submission", async (t) =>
  withServer(
    t,
    async (req) =>
      assert.equal((await req("/api/demo", "POST", sample)).status, 503),
    {},
    { ...c, dbReady: false },
  ));
test("admin access denied to unauthenticated and non-admin", async (t) =>
  withServer(
    t,
    async (req) => {
      assert.equal((await req("/api/admin/requests")).status, 401);
      assert.equal(
        (
          await req("/api/admin/login", "POST", {
            email: "test@example.com",
            password: "mock",
          })
        ).status,
        401,
      );
    },
    { nonAdmin: true },
  ));
test("password alone denied, MFA unlocks list and status update, logout denies", async (t) =>
  withServer(t, async (req, m) => {
    await req("/api/demo", "POST", sample);
    const login = await req("/api/admin/login", "POST", {
      email: "test@example.com",
      password: "mock",
    });
    assert.equal(login.status, 200);
    assert.match(login.headers.get("set-cookie"), /HttpOnly; SameSite=Strict/);
    assert.equal((await req("/api/admin/requests")).status, 403);
    const e = await req("/api/admin/mfa/enroll", "POST", {});
    assert.equal(e.status, 200);
    assert.equal(
      (
        await req("/api/admin/mfa/verify", "POST", {
          factorId: factor,
          code: "123456",
        })
      ).status,
      200,
    );
    const list = await req("/api/admin/requests");
    assert.equal(list.status, 200);
    assert.equal((await list.json()).rows.length, 1);
    assert.equal(
      (await req("/api/admin/requests", "PATCH", { id, status: "scheduled" }))
        .status,
      200,
    );
    assert.equal(m.record.status, "scheduled");
    assert.equal((await req("/api/admin/logout", "POST", {})).status, 200);
    assert.equal((await req("/api/admin/requests")).status, 401);
  }));
