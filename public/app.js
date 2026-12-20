const form = document.querySelector("#demo-form"),
  message = document.querySelector("#form-message");
form.elements.marketing.onchange = () => {
  form.elements.email.required = form.elements.marketing.checked;
};
form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const button = form.querySelector("button");
  button.disabled = true;
  message.textContent = "Sending your request…";
  const data = Object.fromEntries(new FormData(form));
  data.marketing = form.elements.marketing.checked;
  const params = new URLSearchParams(location.search);
  for (const key of ["utm_source", "utm_medium", "utm_campaign", "utm_content"])
    data[key] = params.get(key);
  data.consent = form.elements.consent.checked;
  try {
    const response = await fetch("/api/demo", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    const result = await response.json();
    if (!response.ok) throw Error(result.message || "Request failed.");
    if (response.status === 201) {
      window.trackLandingEvent?.("generate_lead");
      window.trackMetaLead?.();
    }
    message.textContent = result.message;
    form.reset();
    form.elements.email.required = false;
  } catch (e) {
    message.textContent =
      e.message === "Failed to fetch"
        ? "Unable to connect. Please try again."
        : e.message;
  } finally {
    button.disabled = false;
  }
});
for (const link of document.querySelectorAll("[data-plan]"))
  link.addEventListener("click", () => {
    form.elements.plan.value = link.dataset.plan;
  });
const tagline = document.querySelector("#tagline");
if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
  const original = tagline.textContent;
  tagline.setAttribute("aria-label", original);
  const phrases = ["Less paperwork. More control.", "Invoice. Automate. Grow."];
  const delay = (ms) => new Promise((r) => setTimeout(r, ms));
  async function animate() {
    await delay(2500);
    for (const phrase of phrases) {
      for (let i = tagline.textContent.length; i >= 0; i--) {
        if (
          document.hidden ||
          matchMedia("(prefers-reduced-motion: reduce)").matches
        ) {
          tagline.textContent = original;
          return;
        }
        tagline.textContent = tagline.textContent.slice(0, i);
        await delay(24);
      }
      for (let i = 1; i <= phrase.length; i++) {
        tagline.textContent = phrase.slice(0, i);
        await delay(38);
      }
      await delay(1900);
    }
  }
  window.addEventListener("load", animate, { once: true });
}
