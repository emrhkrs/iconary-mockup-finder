/** Plain, brand-consistent transactional email layout. No tracking pixels, no marketing content. */

export type EmailContent = {
  subject: string;
  heading: string;
  intro: string;
  action?: { label: string; url: string };
  details?: string[];
  footnote?: string;
};

function esc(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export function renderEmail(c: EmailContent) {
  const text = [
    c.heading, "", c.intro, "",
    ...(c.details ?? []).map((d) => `• ${d}`),
    ...(c.action ? ["", `${c.action.label}: ${c.action.url}`] : []),
    ...(c.footnote ? ["", c.footnote] : []),
    "", "— ICONARY · iconarymockup.com",
  ].join("\n");

  const html = `<!doctype html><html><body style="margin:0;background:#f6f4f0;font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#1c1b19">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:40px 16px">
<table role="presentation" width="100%" style="max-width:520px;background:#ffffff;border:1px solid #e6e1d8;border-radius:12px">
<tr><td style="padding:32px 32px 8px;font-size:13px;letter-spacing:.24em;font-weight:700">ICONARY</td></tr>
<tr><td style="padding:8px 32px 0"><h1 style="margin:0;font-size:22px;line-height:1.3;font-weight:600">${esc(c.heading)}</h1></td></tr>
<tr><td style="padding:16px 32px 0;font-size:15px;line-height:1.6;color:#4a4740">${esc(c.intro)}</td></tr>
${c.details?.length ? `<tr><td style="padding:16px 32px 0;font-size:14px;line-height:1.7;color:#4a4740">${c.details.map((d) => `• ${esc(d)}`).join("<br>")}</td></tr>` : ""}
${c.action ? `<tr><td style="padding:24px 32px 0"><a href="${esc(c.action.url)}" style="display:inline-block;background:#1c1b19;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:8px;font-size:14px;font-weight:600">${esc(c.action.label)}</a></td></tr>` : ""}
${c.footnote ? `<tr><td style="padding:24px 32px 0;font-size:12px;line-height:1.6;color:#8a857b">${esc(c.footnote)}</td></tr>` : ""}
<tr><td style="padding:32px;font-size:12px;color:#8a857b">ICONARY · Apparel mockups for print-on-demand sellers</td></tr>
</table></td></tr></table></body></html>`;

  return { subject: c.subject, text, html };
}
