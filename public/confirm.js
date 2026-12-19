const [id, signature] = location.hash.slice(1).split(".");
history.replaceState(null, "", "/confirm");
const button = document.querySelector("button"),
  statusLine = document.querySelector("[role=status]");
button.onclick = async () => {
  button.disabled = true;
  try {
    const response = await fetch("/api/confirm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, signature }),
    });
    statusLine.textContent = (await response.json()).message;
    button.disabled = response.ok;
  } catch {
    statusLine.textContent = "Please retry in a moment.";
    button.disabled = false;
  }
};
