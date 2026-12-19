import { createHmac, timingSafeEqual } from "node:crypto";
import nodemailer from "nodemailer";
import { customerEmail, adminEmail } from "./email-templates.mjs";
export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
export const validId = (s) =>
  typeof s === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
export const statuses = ["new", "contacted", "scheduled", "closed"];
export function validateDemo(x) {
  if (
    !x ||
    typeof x !== "object" ||
    Array.isArray(x) ||
    x.website ||
    x.consent !== true
  )
    throw new ApiError(400, "Please complete the form and consent.");
  const name = typeof x.name === "string" ? x.name.trim() : "";
  let phone =
    typeof x.phone === "string" ? x.phone.replace(/[\s()-]/g, "") : "";
  if (/^03\d{9}$/.test(phone)) phone = "+92" + phone.slice(1);
  if (
    name.length < 2 ||
    name.length > 80 ||
    /[\x00-\x1f\x7f]/.test(name) ||
    !/^\+923\d{9}$/.test(phone) ||
    typeof x.business !== "string" ||
    x.business.trim().length < 2 ||
    x.business.length > 120 ||
    /[\x00-\x1f\x7f]/.test(x.business)
  )
    throw new ApiError(
      400,
      "Enter a valid name, Pakistani mobile number and business type.",
    );
  const email = typeof x.email === "string" ? x.email.trim().toLowerCase() : "";
  const marketing = x.marketing === true,
    plan = x.plan ?? "unsure";
  if (!["saas", "basic", "standard", "audit", "unsure"].includes(plan))
    throw new ApiError(400, "Invalid plan.");
  if (
    (marketing && !email) ||
    email.length > 254 ||
    (email && !/^[a-z0-9_+.-]+@[a-z0-9.-]+\.[a-z]{2,63}$/.test(email))
  )
    throw new ApiError(400, "Enter a valid email address.");
  const tags = {};
  for (const k of ["utm_source", "utm_medium", "utm_campaign", "utm_content"])
    if (typeof x[k] === "string" && /^[a-z0-9_. -]{1,80}$/i.test(x[k]))
      tags[k] = x[k];
  return {
    name,
    phone,
    business: x.business.trim(),
    email: email || null,
    marketing,
    plan,
    tags,
  };
}
export function services(c, transport = fetch, createMailer = nodemailer.createTransport) {
  async function sb(
    path,
    { method = "GET", body, token, service = false, prefer } = {},
  ) {
    if (!c.dbReady)
      throw new ApiError(
        503,
        "Database setup is not complete. No request was saved.",
      );
    const key = service ? c.secretKey : c.publicKey;
    const headers = { apikey: key, "Content-Type": "application/json" };
    if (token) headers.Authorization = "Bearer " + token;
    else if (key.startsWith("eyJ")) headers.Authorization = "Bearer " + key;
    if (prefer) headers.Prefer = prefer;
    let res;
    try {
      res = await transport(c.project + path, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(8000),
      });
    } catch {
      throw new ApiError(
        503,
        "Database or authentication service unavailable. Please try again.",
      );
    }
    if (!res.ok) {
      const status = [400, 401, 403, 422, 429].includes(res.status)
        ? res.status
        : 503;
      throw new ApiError(
        status,
        status === 429
          ? "Too many requests. Try later."
          : status === 503
            ? "Service temporarily unavailable."
            : "Request rejected by the service.",
      );
    }
    if (res.status === 204) return null;
    const raw = await res.text();
    return raw ? JSON.parse(raw) : null;
  }
  const auth = (path, opts) => sb("/auth/v1/" + path, opts);
  const rest = (path, opts) => sb("/rest/v1/" + path, opts);
  async function member(token) {
    if (!token) throw new ApiError(401, "Sign in required.");
    let user;
    try {
      user = await auth("user", { token });
    } catch (e) {
      if (e.status === 503) throw e;
      throw new ApiError(401, "Session expired. Please sign in again.");
    }
    const rows = await rest(
      "criticbill_admins?select=user_id&user_id=eq." +
        encodeURIComponent(user.id),
      { token },
    );
    if (!Array.isArray(rows) || rows.length !== 1)
      throw new ApiError(403, "Administrator access required.");
    return user;
  }
  async function admin(token) {
    await member(token);
    if (
      (await rest("rpc/criticbill_is_admin", {
        method: "POST",
        token,
        body: {},
      })) !== true
    )
      throw new ApiError(403, "Two-factor verification required.");
  }
  const sign = (id) =>
    createHmac("sha256", c.rateSecret)
      .update("marketing-v1:" + id)
      .digest("hex");
  async function resend(path, method = "GET", data, key) {
    const headers = {
      Authorization: "Bearer " + c.resendKey,
      "Content-Type": "application/json",
    };
    if (key) headers["Idempotency-Key"] = key;
    try {
      return await transport("https://api.resend.com/" + path, {
        method,
        headers,
        body: JSON.stringify(data),
        signal: AbortSignal.timeout(5000),
      });
    } catch {
      throw new ApiError(503, "Email service unavailable. Please retry.");
    }
  }
  async function email(to, subject, text, key) {
    if (!c.resendKey || !c.from || !to) return false;
    try {
      const r = await resend(
        "emails",
        "POST",
        { from: c.from, to: [to], subject, text },
        key,
      );
      return r.ok && Boolean((await r.json()).id);
    } catch {
      return false;
    }
  }
  async function transactionalEmail(to, subject, text, html) {
    const smtp = c.smtp;
    if (!smtp?.host || !smtp.user || !smtp.password || !smtp.from || !to)
      return false;

    try {
      const mailer = createMailer({
        host: smtp.host,
        port: smtp.port,
        secure: smtp.secure,
        requireTLS: !smtp.secure,
        auth: {
          user: smtp.user,
          pass: smtp.password,
        },
        connectionTimeout: 5000,
        greetingTimeout: 5000,
        socketTimeout: 10000,
      });

      const result = await mailer.sendMail({
        from: smtp.from,
        to,
        subject,
        text,
        html,
      });

      return result.accepted.length > 0;
    } catch {
      return false;
    }
  }

  async function notify(id, x) {
    const text = [
      "New demo request",
      "Name: " + x.name,
      "Phone: " + x.phone,
      "Email: " + (x.email || "Not provided"),
      "Business: " + x.business,
      "Plan: " + x.plan,
      "Campaign: " + JSON.stringify(x.tags),
      "Reference: " + id,
      c.origin + "/admin",
    ].join("\n");
    const [accepted, receiptAccepted] = await Promise.all([
      transactionalEmail(
        c.to,
        "New CriticBill demo request",
        text,
        adminEmail(c.origin, id, x),
      ),
      x.email
        ? transactionalEmail(
            x.email,
            "We received your CriticBill demo request",
            "Thank you for requesting a CriticBill demo. " +
            "Our team will contact you to arrange a suitable time. " +
            "Your appointment is not yet confirmed.\n\n" +
            "Reference: " + id + "\n\nTeam CriticBill",
            customerEmail(c.origin, id, x),
          )
        : Promise.resolve(null),
    ]);

    if (receiptAccepted === false)
      console.error("Customer confirmation email failed:", id);
    const invited = Boolean(
      x.marketing &&
      c.segment &&
      (await email(
        x.email,
        "Confirm your CriticBill email preferences",
        "Confirm within 24 hours to receive invoicing tips and CriticBill offers. Open this page and press Confirm subscription:\n" +
          c.origin +
          "/confirm#" +
          id +
          "." +
          sign(id) +
          "\nIf you did not request this, ignore this email.",
        "criticbill-invite/" + id,
      )),
    );
    try {
      await rest("criticbill_demo_requests?id=eq." + id, {
        method: "PATCH",
        service: true,
        body: {
          notification_status: accepted ? "accepted" : "failed",
          invite_status: x.marketing ? (invited ? "accepted" : "failed") : null,
        },
      });
    } catch {
      console.error("Notification status write failed for request", id);
    }
    return invited;
  }
  async function confirm({ id, signature }) {
    if (
      !validId(id) ||
      typeof signature !== "string" ||
      !/^[a-f0-9]{64}$/.test(signature) ||
      !timingSafeEqual(Buffer.from(sign(id)), Buffer.from(signature))
    )
      throw new ApiError(400, "Invalid confirmation link.");
    if (!c.segment || !c.resendKey)
      throw new ApiError(503, "Email setup incomplete.");
    const path = "criticbill_demo_requests?id=eq." + id;
    const [row] = await rest(path + "&select=email,marketing_at,confirmed_at", {
      service: true,
    });
    if (
      !row?.email ||
      !row.marketing_at ||
      !(Date.parse(row.marketing_at) > Date.now() - 86400000)
    )
      throw new ApiError(410, "Link expired or invalid.");
    if (row.confirmed_at) return;
    const failure = new ApiError(
      503,
      "Could not confirm your subscription. Please retry later.",
    );
    const existing = await resend("contacts/" + encodeURIComponent(row.email));
    if (existing.status === 404) {
      const created = await resend("contacts", "POST", {
        email: row.email,
        segments: [{ id: c.segment }],
      });
      if (!created.ok || !(await created.json()).id) throw failure;
    } else {
      if (!existing.ok) throw failure;
      const contact = await existing.json();
      if (contact.unsubscribed === true)
        throw new ApiError(
          409,
          "You previously unsubscribed. Your preference has been preserved.",
        );
      if (!validId(contact.id) || contact.unsubscribed !== false) throw failure;
      const added = await resend(
        "contacts/" + contact.id + "/segments/" + encodeURIComponent(c.segment),
        "POST",
      );
      if (!added.ok) throw failure;
    }
    await rest(path + "&confirmed_at=is.null", {
      method: "PATCH",
      service: true,
      body: { confirmed_at: new Date().toISOString() },
    });
  }
  return { auth, rest, member, admin, notify, confirm };
}
