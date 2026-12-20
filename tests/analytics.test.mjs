import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import { collectAnalytics } from "../src/analytics.mjs";

const read = file => readFile(new URL(file, import.meta.url), "utf8");

test("collector rebuilds the Google payload exclusively from approved fields", async () => {
  const calls = [];
  const transport = (...args) => calls.push(args);
  const event = {
    client: "123.456", name: "generate_lead", session_id: 1234567890, engagement_time_msec: 250, email: "private@example.test",
    campaign: { source: "meta", medium: "private@example.test", content: "secret", id: "token" },
  };
  await collectAnalytics(event, "test", transport);
  assert.equal(calls.length, 1);
  const [url, options] = calls[0];
  assert.equal(url.origin, "https://www.google-analytics.com");
  assert.deepEqual(JSON.parse(options.body), {
    client_id: "123.456", consent: { ad_user_data: "DENIED", ad_personalization: "DENIED" },
    events: [{ name: "generate_lead", params: { page_location: "https://criticbill.vercel.app/", session_id: 1234567890, engagement_time_msec: 250, source: "meta" } }],
  });
  await collectAnalytics({ ...event, name: "login" }, "test", transport);
  await collectAnalytics(event, "", transport);
  await collectAnalytics(null, "test", transport);
  await collectAnalytics({ ...event, session_id: "private" }, "test", transport);
  await collectAnalytics({ ...event, engagement_time_msec: 1800001 }, "test", transport);
  assert.equal(calls.length, 1);
});

test("landing consent gates visits, CTA clicks and successful new leads", async () => {
  const button = value => ({ value, addEventListener(type, fn) { this[type] = fn; } });
  const accept = button("accepted"), decline = button("declined"), link = button(), form = button();
  const summary = { focus() {} };
  const control = { querySelectorAll: () => [accept, decline], querySelector: () => summary };
  form.elements = { marketing: {}, email: {}, consent: {} };
  form.querySelector = () => ({});
  form.reset = () => {};
  const document = {
    addEventListener() {}, cookie: "", querySelectorAll: sel => sel.includes("#demo") ? [link] : [],
    querySelector: sel => ({ "#analytics-consent": control, "#demo-form": form }[sel] || {}),
  };
  const calls = [], store = new Map();
  let status, tick = 0;
  let metaLeads = 0;
  const context = vm.createContext({
    document, URLSearchParams, crypto, performance: { now: () => tick }, location: { pathname: "/", search: "?utm_source=meta&utm_content=secret&email=private" },
    localStorage: { getItem: k => store.get(k), setItem: (k,v) => store.set(k,v), removeItem: k => store.delete(k) },
    window: { addEventListener() {}, trackMetaLead() { metaLeads++; } }, matchMedia: () => ({ matches: true }),
    FormData: class extends Map { constructor() { super([["name","Private"],["phone","03001234567"]]); } },
    fetch: async (url, opts) => {
      if (url === "/api/analytics") calls.push(JSON.parse(opts.body));
      if (status === 0 && url === "/api/demo") throw Error("Failed to fetch");
      return { status, ok: status >= 200 && status < 300, json: async () => ({ message: "Private" }) };
    },
  });
  const analytics = await read("../public/analytics.js");
  vm.runInContext(analytics, context);
  vm.runInContext(await read("../public/app.js"), context);
  link.click();
  decline.click();
  vm.runInContext(analytics, context);
  link.click();
  assert.equal(calls.length, 0);
  assert.equal(store.has("criticbill.analytics.session"), false);
  accept.click();
  tick = 250;
  link.click();
  assert.equal(calls[1].engagement_time_msec, 250);
  assert.equal(calls[1].session_id, calls[0].session_id);
  for (status of [201, 200, 400, 500, 0]) await form.submit({ preventDefault() {} });
  assert.equal(metaLeads, 1);
  assert.deepEqual(calls.map(c => c.name), ["page_view", "demo_cta_click", "generate_lead"]);
  for (const c of calls) {
    assert.deepEqual(Object.keys(c).sort(), ["campaign", "client", "engagement_time_msec", "name", "session_id"]);
    assert.deepEqual(c.campaign, { source: "meta" });
    assert.match(c.client, /^\d+\.\d+$/);
  }
  const expired = { id: calls[0].session_id - 1801, last: Date.now() - 1800001 };
  store.set("criticbill.analytics.session", JSON.stringify(expired));
  link.click();
  assert.ok(calls[3].session_id > expired.id);
  decline.click();
  assert.equal(store.has("criticbill.analytics.session"), false);
  assert.match(document.cookie, /Max-Age=0/);
  link.click();
  status = 201;
  await form.submit({ preventDefault() {} });
  assert.equal(calls.length, 4);
});

test("only landing HTML loads the consent script and receives a scoped connection policy", async () => {
  const config = JSON.parse(await read("../vercel.json"));
  const [common, landing, index] = config.headers;
  assert.deepEqual(config.headers.map(rule => rule.source), ["/(.*)", "/", "/index.html"]);
  const policy = group => group.headers.find(h => h.key === "Content-Security-Policy").value;
  assert.match(policy(common), /connect-src 'self';/);
  assert.match(policy(common), /img-src 'self';/);
  assert.equal(policy(index), policy(landing));
  assert.doesNotMatch(policy(common), /facebook/);
  assert.match(policy(landing), /img-src 'self' https:\/\/www\.facebook\.com\/tr\/;/);
  assert.match(policy(landing), /connect-src 'self'; script-src-attr 'none';/);
  for (const group of [common, landing]) assert.doesNotMatch(policy(group), /unsafe-|\*/);
  const html = await read("../public/index.html");
  assert.match(html, /src="\/meta-pixel\.js"/);
  assert.match(html, /content="index,follow"/);
  assert.doesNotMatch(html, /noindex/);
  for (const name of ["admin", "confirm"])
    assert.match(await read("../public/" + name + ".html"), /noindex,nofollow/);
  for (const name of ["admin", "confirm", "privacy"])
    assert.doesNotMatch(await read("../public/" + name + ".html"), /analytics\.js|meta-pixel\.js|facebook\.com/);
});

test("advertising consent gates image requests independently and omits sensitive data", async () => {
  const requests = [], store = new Map([["criticbill.analytics", "accepted"]]);
  const summary = { focus() {} };
  const buttons = ["accepted", "declined"].map(value => ({
    value, addEventListener(type, listener) { this[type] = listener; },
  }));
  const control = { querySelector: () => summary, querySelectorAll: () => buttons };
  const context = vm.createContext({
    document: { querySelector: () => control, referrer: "https://example.test/?token=secret" },
    window: { addEventListener(type, listener) { this[type] = listener; } },
    location: { pathname: "/admin", search: "?email=secret", hash: "#token" },
    localStorage: { getItem: key => store.get(key), setItem: (k,v) => store.set(k,v) },
    Image: class { set src(url) { requests.push([url, this.referrerPolicy]); } },
  });
  const script = await read("../public/meta-pixel.js");
  vm.runInContext(script, context);
  assert.equal(context.window.trackMetaLead, undefined);
  context.location.pathname = "/";
  vm.runInContext(script, context);
  context.window.trackMetaLead();
  assert.equal(requests.length, 0);
  buttons[0].click();
  context.window.pageshow();
  context.window.trackMetaLead();
  buttons[1].click();
  context.window.trackMetaLead();
  buttons[0].click();
  store.delete("criticbill.advertising");
  context.window.storage({ key: null });
  context.window.trackMetaLead();
  assert.deepEqual(requests, ["PageView", "Lead"].map(name => [
    "https://www.facebook.com/tr/?id=2635532616874807&noscript=1&ev=" + name, "no-referrer",
  ]));
  assert.equal(store.get("criticbill.analytics"), "accepted");
});
