const $ = (id) => document.getElementById(id);
let page = 0,
  factorId = null,
  loading = false;
function notice(text = "") {
  const el = $("notice");
  el.textContent = text;
  el.hidden = !text;
}
function show(panel, logged = false) {
  for (const id of ["login-panel", "mfa-panel", "dashboard"])
    $(id).hidden = id !== panel;
  $("logout").hidden = !logged;
  if (panel !== "mfa-panel") {
    $("secret").textContent = "";
    $("secret-box").hidden = true;
    factorId = null;
  }
  if (panel !== "dashboard") $("requests").replaceChildren();
}
async function api(path, method = "GET", body) {
  const res = await fetch("/api/admin/" + path, {
    method,
    headers: body === undefined ? {} : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const result = await res.json();
  if (!res.ok) {
    const e = new Error(result.message || "Request failed.");
    e.status = res.status;
    throw e;
  }
  return result;
}
async function guard(action, button) {
  if (button) button.disabled = true;
  notice();
  try {
    await action();
  } catch (e) {
    if (e.status === 401) {
      show("login-panel");
    }
    notice(e.message || "Connection unavailable.");
  } finally {
    if (button) button.disabled = false;
  }
}
async function restore() {
  try {
    const s = await api("session");
    if (s.ready) {
      show("dashboard", true);
      await load();
    } else {
      show("mfa-panel", true);
      factorId = s.factorId;
      $("secret-box").hidden = true;
      $("secret").textContent = "";
      $("enroll").hidden = Boolean(factorId);
      $("mfa-form").hidden = !factorId;
      $("mfa-help").textContent = factorId
        ? "Enter your six-digit authenticator code."
        : "Set up your authenticator once on a trusted device.";
    }
  } catch (e) {
    show("login-panel");
    if (e.status !== 401) notice(e.message);
  }
}
$("login-form").addEventListener("submit", (e) => {
  e.preventDefault();
  guard(async () => {
    try {
      await api("login", "POST", {
        email: $("email").value,
        password: $("password").value,
      });
    } finally {
      $("password").value = "";
    }
    await restore();
  }, e.currentTarget.querySelector("button"));
});
$("enroll").addEventListener("click", () =>
  guard(async () => {
    const s = await api("mfa/enroll", "POST", {});
    factorId = s.factorId;
    $("secret").textContent = s.secret;
    $("secret-box").hidden = false;
    $("enroll").hidden = true;
    $("mfa-form").hidden = false;
  }, $("enroll")),
);
$("mfa-form").addEventListener("submit", (e) => {
  e.preventDefault();
  guard(async () => {
    await api("mfa/verify", "POST", { factorId, code: $("code").value });
    $("code").value = "";
    await restore();
  }, e.currentTarget.querySelector("button"));
});
$("logout").addEventListener("click", () =>
  guard(async () => {
    await api("logout", "POST", {});
    show("login-panel");
    $("login-form").reset();
    notice("Signed out.");
  }, $("logout")),
);
const element = (tag, text, cls) => {
  const x = document.createElement(tag);
  if (text !== undefined) x.textContent = text;
  if (cls) x.className = cls;
  return x;
};
function row(r) {
  const card = element("article", undefined, "request"),
    info = element("div"),
    details = element("div"),
    form = element("div");
  info.append(element("strong", r.name), element("p", r.business));
  const link = element("a", r.phone);
  link.href = "tel:" + r.phone;
  info.append(
    link,
    element("p", r.email || "No email"),
    element("p", "Plan: " + r.plan),
    element(
      "p",
      "Campaign: " +
        (Object.values(r.attribution || {}).join(" / ") || "Untagged"),
    ),
    element(
      "p",
      "Marketing: " +
        (r.confirmed_at
          ? "Confirmed earlier"
          : r.marketing_at
            ? "Invitation " + (r.invite_status || "pending")
            : "Not requested"),
    ),
  );
  details.append(
    element(
      "p",
      "Received: " +
        new Date(r.created_at).toLocaleString("en-PK", {
          timeZone: "Asia/Karachi",
        }),
    ),
    element("p", "Email notification: " + r.notification_status),
    element("p", "Reference: " + r.id),
  );
  const label = element("label", "Request status"),
    select = element("select");
  for (const state of ["new", "contacted", "scheduled", "closed"]) {
    const opt = element("option", state[0].toUpperCase() + state.slice(1));
    opt.value = state;
    select.append(opt);
  }
  select.value = r.status;
  label.append(select);
  const button = element("button", "Save", "cta small");
  button.addEventListener("click", () =>
    guard(async () => {
      const result = await api("requests", "PATCH", {
        id: r.id,
        status: select.value,
      });
      card.replaceWith(row(result.row));
      notice("Status saved.");
    }, button),
  );
  form.append(label, button);
  card.append(info, details, form);
  return card;
}
async function load() {
  if (loading) return;
  loading = true;
  const list = $("requests");
  list.replaceChildren(element("p", "Loading requests…"));
  try {
    const s = await api(
      "requests?page=" +
        page +
        "&status=" +
        encodeURIComponent($("filter").value),
    );
    list.replaceChildren(
      ...(s.rows.length
        ? s.rows.map(row)
        : [element("p", "No requests found.")]),
    );
    $("page-number").textContent = "Page " + (page + 1);
    $("prev").disabled = page === 0;
    $("next").disabled = !s.more;
  } catch (e) {
    list.replaceChildren(element("p", "Could not load requests."));
    throw e;
  } finally {
    loading = false;
  }
}
$("filter").addEventListener("change", () => {
  page = 0;
  guard(load);
});
$("reload").addEventListener("click", () => guard(load, $("reload")));
$("prev").addEventListener("click", () => {
  if (!loading && page > 0) {
    page--;
    guard(load);
  }
});
$("next").addEventListener("click", () => {
  if (!loading) {
    page++;
    guard(load);
  }
});
restore();
