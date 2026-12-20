(() => {
  if (!["/", "/index.html"].includes(location.pathname)) return;
  const control = document.querySelector("#analytics-consent");
  const key = "criticbill.analytics";
  const cookie = "cb_analytics";
  const sessionKey = key + ".session";
  const idle = 30 * 60 * 1000;
  let visibleSince = null, engaged = 0;
  function measure() {
    const now = performance.now();
    if (visibleSince !== null) engaged += Math.max(0, now - visibleSince);
    visibleSince = choice() === "accepted" && !document.hidden ? now : null;
  }
  function timing() {
    measure();
    const now = Date.now();
    let session;
    try { session = JSON.parse(localStorage.getItem(sessionKey)); } catch {}
    const resumed = Number.isSafeInteger(session?.id) && session.id > 0 &&
      Number.isSafeInteger(session.last) && now >= session.last &&
      now - session.last < idle;
    const session_id = resumed ? session.id : Math.floor(now / 1000);
    const engagement_time_msec = Math.max(1, Math.min(idle,
      Math.ceil(resumed ? engaged : Math.min(engaged, 1))));
    engaged = 0;
    try { localStorage.setItem(sessionKey, JSON.stringify({ id: session_id, last: now })); } catch {}
    return { session_id, engagement_time_msec };
  }
  const campaign = {};
  const query = new URLSearchParams(location.search);
  for (const [field, approved] of Object.entries({
    source: "meta", medium: "paid_social", campaign: "invoice_demo", content: "retail_a",
  })) {
    if (query.get("utm_" + field) === approved) campaign[field] = approved;
  }

  let locallyDeclined = false;
  function choice() {
    if (locallyDeclined) return "declined";
    try { return localStorage.getItem(key); } catch { return null; }
  }
  function setCookie(value, age) {
    document.cookie = cookie + "=" + value + "; Path=/; SameSite=Strict; Max-Age=" + age +
      (location.protocol === "https:" ? "; Secure" : "");
  }
  function track(name) {
    if (choice() !== "accepted" || !["page_view", "demo_cta_click", "generate_lead"].includes(name)) return;
    let client = document.cookie.match(/(?:^|; )cb_analytics=(\d{1,10}\.\d{1,10})(?:;|$)/)?.[1];
    if (!client) {
      client = crypto.getRandomValues(new Uint32Array(2)).join(".");
      setCookie(client, 90 * 86400);
    }
    fetch("/api/analytics", {
      method: "POST", credentials: "omit", referrerPolicy: "no-referrer",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, client, campaign, ...timing() }),
    }).catch(() => {});
  }
  let viewed = false;
  function sync() {
    const current = choice();
    control.open = current !== "accepted" && current !== "declined";
    control.querySelector("summary").textContent = current === "accepted"
      ? "Analytics preferences (on)" : current === "declined"
      ? "Analytics preferences (off)" : "Analytics preferences";
    measure();
    if (current === "accepted" && !viewed) {
      viewed = true;
      track("page_view");
    } else if (current !== "accepted") {
      setCookie("", 0);
      engaged = 0;
      visibleSince = null;
      try { localStorage.removeItem(sessionKey); } catch {}
    }
  }
  for (const button of control.querySelectorAll("button")) {
    button.addEventListener("click", () => {
      locallyDeclined = button.value === "declined";
      try { localStorage.setItem(key, button.value); } catch {
        locallyDeclined = true;
      }
      sync();
      control.querySelector("summary").focus();
    });
  }
  window.addEventListener("storage", event => {
    if (event.key !== key && event.key !== null) return;
    locallyDeclined = false;
    sync();
  });
  window.addEventListener("pageshow", sync);
  document.addEventListener("visibilitychange", measure);
  for (const link of document.querySelectorAll('a[href="#demo"]'))
    link.addEventListener("click", () => track("demo_cta_click"));
  window.trackLandingEvent = track;
  sync();
})();
