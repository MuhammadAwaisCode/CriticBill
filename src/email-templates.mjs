const escape = value => String(value ?? "").replace(
  /[&<>"']/g,
  char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;",
    '"': "&quot;", "'": "&#39;"
  })[char]
);

const plans = {
  saas: "Self-service software",
  basic: "Managed Basic Shield",
  standard: "Managed Standard",
  audit: "Audit support",
  unsure: "Not decided yet"
};

const paragraph = text =>
  '<p style="margin:0 0 18px;line-height:1.7;color:#525252;font-size:15px">' +
  text + '</p>';

const detail = (label, value) =>
  '<tr><td style="padding:12px;color:#666;border-bottom:1px solid #e5e5e5">' +
  escape(label) +
  '</td><td style="padding:12px;color:#171819;font-weight:bold;overflow-wrap:anywhere;border-bottom:1px solid #e5e5e5">' +
  escape(value) + '</td></tr>';

const details = rows =>
  '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f7f7f7;border-radius:10px;font-size:14px;margin:20px 0">' +
  rows.join("") + '</table>';

const button = (url, label) =>
  '<table role="presentation" cellspacing="0" cellpadding="0" style="margin:24px auto"><tr>' +
  '<td bgcolor="#F6C344" style="border-radius:8px">' +
  '<a href="' + escape(url) + '" style="display:inline-block;padding:16px 30px;color:#171819;text-decoration:none;font-weight:bold;font-size:15px">' +
  escape(label) + ' &rarr;</a></td></tr></table>';

function layout(origin, title, content) {
  const base = escape(origin);
  return '<!doctype html><html lang="en"><head>' +
    '<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>' + escape(title) + '</title></head>' +
    '<body style="margin:0;padding:0;background:#f0f0f0;font-family:Arial,Helvetica,sans-serif">' +
    '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#f0f0f0"><tr>' +
    '<td align="center" style="padding:24px 10px">' +
    '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:#fff;border-radius:16px;overflow:hidden">' +
    '<tr><td align="center" bgcolor="#171819" style="padding:32px 20px;border-bottom:4px solid #F6C344">' +
    '<img src="' + base + '/assets/logo.webp" width="150" alt="CriticBill" style="display:block;max-width:100%;height:auto;background:#fff;border-radius:8px;padding:8px">' +
    '<p style="color:#F6C344;font-size:12px;letter-spacing:2px;margin:18px 0 0">INVOICE. AUTOMATE. GROW.</p>' +
    '</td></tr><tr><td style="padding:32px 24px">' +
    '<h1 style="font-size:27px;line-height:1.3;color:#171819;margin:0 0 24px">' +
    escape(title) + '</h1>' + content +
    '</td></tr><tr><td align="center" bgcolor="#171819" style="padding:26px 20px">' +
    '<p style="color:#F6C344;font-weight:bold;margin:0 0 12px">Simplify your business invoicing.</p>' +
    '<p style="font-size:12px;color:#ccc;line-height:1.8">' +
    '&copy; ' + new Date().getFullYear() + ' CriticBill<br>' +
    '<a style="color:#ddd" href="' + base + '/privacy">Privacy Policy</a> &nbsp; | &nbsp; ' +
    '<a style="color:#ddd" href="' + base + '">Website</a></p>' +
    '</td></tr></table></td></tr></table></body></html>';
}

export function customerEmail(origin, id, x) {
  return layout(origin, "Your demo request is received!", 
    '<p style="color:#896600;font-size:13px;font-weight:bold;letter-spacing:1px">REQUEST RECEIVED</p>' +
    paragraph("Hi <strong>" + escape(x.name) + "</strong>,") +
    paragraph("Thank you for your interest in CriticBill. We have successfully received your personalized demo request.") +
    details([
      detail("Request status", "Received"),
      detail("Selected plan", plans[x.plan] || x.plan),
      detail("Reference ID", id)
    ]) +
    '<h2 style="font-size:19px;color:#171819">What happens next?</h2>' +
    paragraph("Our team will contact you to arrange a suitable time for your personalized demo.") +
    button(origin, "Explore CriticBill") +
    paragraph("No payment is required. Your appointment is not yet confirmed.") +
    paragraph("Best regards,<br><strong>Team CriticBill</strong>")
  );
}

export function adminEmail(origin, id, x) {
  return layout(origin, "New demo request",
    paragraph("A new customer inquiry has been received through the CriticBill website.") +
    details([
      detail("Customer", x.name),
      detail("Phone", x.phone),
      detail("Email", x.email || "Not provided"),
      detail("Business", x.business),
      detail("Plan", plans[x.plan] || x.plan),
      detail("Campaign", JSON.stringify(x.tags || {})),
      detail("Reference ID", id)
    ]) +
    button(origin + "/admin", "Open Admin Dashboard") +
    paragraph("Review the inquiry and contact the customer to arrange their demo.") +
    paragraph("This is an automated CriticBill notification.")
  );
}
