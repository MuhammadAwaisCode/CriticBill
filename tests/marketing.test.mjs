import { test } from "node:test";
import assert from "node:assert/strict";
import { services, validateDemo } from "../src/services.mjs";
const id = "11111111-1111-4111-8111-111111111111";
const c = {
  origin: "https://example.com",
  dbReady: true,
  secretKey: "mock",
  project: "https://test.supabase.co",
  rateSecret: "b".repeat(64),
  segment: "segment-test",
  resendKey: "mock",
  from: "hello@example.com",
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
const demo = {
  name: "Test User",
  phone: "03001234567",
  business: "Shop",
  email: "visitor@example.com",
  marketing: true,
  consent: true,
  plan: "audit",
  utm_source: "meta",
};
function setup({ expired = false, unsubscribed = false } = {}) {
  const mail = [],
    transactional = [],
    contacts = [],
    changes = [];
  const transport = async (url, o) => {
    const u = new URL(url),
      data = o.body && JSON.parse(o.body);
    if (u.hostname === "test.supabase.co") {
      if (o.method === "PATCH") {
        changes.push(data);
        return new Response(null, { status: 204 });
      }
      return Response.json([
        {
          email: demo.email,
          marketing_at: new Date(
            Date.now() - (expired ? 90000000 : 0),
          ).toISOString(),
        },
      ]);
    }
    if (u.pathname === "/emails") {
      mail.push(data);
      return Response.json({ id });
    }
    if (o.method === "GET")
      return unsubscribed
        ? Response.json({ id, unsubscribed: true })
        : Response.json({}, { status: 404 });
    contacts.push(data);
    return Response.json({ id });
  };
  return {
    s: services(c, transport, () => ({
      async sendMail(message) {
        transactional.push(message);
        return { accepted: [message.to] };
      },
    })),
    transactional,
    mail,
    contacts,
    changes,
    link: () => ({
      id,
      signature: mail[0].text.split("#")[1].split(".")[1].split("\n")[0],
    }),
  };
}
test("email needed only for marketing, plan and UTM validation", () => {
  assert.throws(() => validateDemo({ ...demo, email: "" }));
  assert.throws(() => validateDemo({ ...demo, plan: "invalid" }));
  assert.equal(
    validateDemo({ ...demo, email: "", marketing: false }).email,
    null,
  );
  assert.deepEqual(validateDemo({ ...demo, utm_medium: "<bad>" }).tags, {
    utm_source: "meta",
  });
});
test("transactional emails do not subscribe customers to marketing", async () => {
  const { s, mail, transactional, contacts } = setup();
  await s.notify(id, validateDemo({ ...demo, marketing: false }));
  assert.equal(mail.length, 0);
  assert.equal(transactional.length, 2);
  assert.equal(transactional[0].to, c.to);
  assert.match(transactional[0].text, /visitor@example.com/);
  assert.match(transactional[0].text, /audit/);
  assert.equal(transactional[1].to, demo.email);
  assert.match(transactional[1].subject, /demo request/);
  assert.match(transactional[1].text, /not yet confirmed/);
  assert.equal(contacts.length, 0);
});

test("without customer email only admin receives notification", async () => {
  const { s, mail, transactional, contacts } = setup();
  await s.notify(id, validateDemo({
    ...demo, email: "", marketing: false
  }));
  assert.equal(transactional.length, 1);
  assert.equal(transactional[0].to, c.to);
  assert.equal(mail.length, 0);
  assert.equal(contacts.length, 0);
});
test("only a verified confirmation adds the email to the selected segment", async () => {
  const { s, mail, contacts, changes, link } = setup();
  await s.notify(id, validateDemo(demo));
  assert.equal(mail.length, 1);
  assert.deepEqual(mail[0].to, [demo.email]);
  assert.equal(contacts.length, 0);
  await assert.rejects(s.confirm({ id, signature: "0".repeat(64) }));
  assert.equal(contacts.length, 0);
  await s.confirm(link());
  assert.deepEqual(contacts, [
    { email: demo.email, segments: [{ id: c.segment }] },
  ]);
  assert.ok(changes[1].confirmed_at);
});
for (const flag of ["expired", "unsubscribed"])
  test(flag + " contacts are not added", async () => {
    const { s, contacts, link } = setup({ [flag]: true });
    await s.notify(id, validateDemo(demo));
    await assert.rejects(
      s.confirm(link()),
      (e) => e.status === (flag === "expired" ? 410 : 409),
    );
    assert.equal(contacts.length, 0);
  });
