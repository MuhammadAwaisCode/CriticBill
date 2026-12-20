(() => {
  if (!["/", "/index.html"].includes(location.pathname)) return;
  const control = document.querySelector("#advertising-consent");
  const summary = control.querySelector("summary");
  const key = "criticbill.advertising";
  let declined = false;
  let viewed = false;

  function choice() {
    if (declined) return "declined";
    try { return localStorage.getItem(key); } catch { return null; }
  }

  // Image-only Pixel: no SDK, automatic events, matching, or form access.
  function send(event) {
    if (choice() !== "accepted") return;
    const pixel = new Image();
    pixel.referrerPolicy = "no-referrer";
    pixel.src = "https://www.facebook.com/tr/?id=2635532616874807&noscript=1&ev=" + event;
  }

  function sync() {
    const value = choice();
    control.open = value !== "accepted" && value !== "declined";
    summary.textContent = value === "accepted" ? "Advertising preferences (on)"
      : value === "declined" ? "Advertising preferences (off)" : "Advertising preferences";
    if (value === "accepted" && !viewed) {
      viewed = true;
      send("PageView");
    }
  }

  for (const button of control.querySelectorAll("button")) {
    button.addEventListener("click", () => {
      declined = button.value === "declined";
      try { localStorage.setItem(key, button.value); } catch { declined = true; }
      sync();
      summary.focus();
    });
  }
  window.addEventListener("storage", event => {
    if (event.key === key || event.key === null) {
      declined = false;
      sync();
    }
  });
  window.addEventListener("pageshow", sync);
  window.trackMetaLead = () => send("Lead");
  sync();
})();
