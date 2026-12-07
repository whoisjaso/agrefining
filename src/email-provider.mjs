// One place that knows how an email leaves the site. The lead endpoint builds a message
// ({ to, subject, text, html, replyTo, bcc, idempotencyKey }) and calls sendEmail(); which service
// carries it is a setting, not code. Both services are plain HTTPS calls, so this runs the same on
// Vercel and on a Cloudflare Worker. No package, no SMTP.
//
// Settings (environment variables or Worker secrets):
//   AG_EMAIL_PROVIDER      "resend" (default) or "postmark"
//   RESEND_API_KEY         secret, when the provider is resend
//   POSTMARK_SERVER_TOKEN  secret, when the provider is postmark
//   AG_LEAD_FROM_EMAIL     the sender, on a domain verified with the provider
//   AG_LEAD_TO_EMAIL       where leads go (the owner)
//   AG_LEAD_BCC_EMAIL      optional comma-separated copy list

export const DEFAULT_TO_EMAIL = "dennis@agrefining.com";
export const DEFAULT_FROM_EMAIL = "AG Refining <website@agrefining.com>";

const isAddress = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

const PROVIDERS = {
  resend: {
    secret: "RESEND_API_KEY",
    request(key, message) {
      return {
        url: "https://api.resend.com/emails",
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
          ...(message.idempotencyKey ? { "Idempotency-Key": message.idempotencyKey } : {})
        },
        body: {
          from: message.from,
          to: [message.to],
          ...(message.bcc?.length ? { bcc: message.bcc } : {}),
          ...(message.replyTo ? { reply_to: message.replyTo } : {}),
          subject: message.subject,
          text: message.text,
          html: message.html
        }
      };
    }
  },
  postmark: {
    secret: "POSTMARK_SERVER_TOKEN",
    request(key, message) {
      return {
        url: "https://api.postmarkapp.com/email",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          "X-Postmark-Server-Token": key
        },
        body: {
          From: message.from,
          To: message.to,
          ...(message.bcc?.length ? { Bcc: message.bcc.join(",") } : {}),
          ...(message.replyTo ? { ReplyTo: message.replyTo } : {}),
          Subject: message.subject,
          TextBody: message.text,
          HtmlBody: message.html,
          MessageStream: "outbound"
        }
      };
    }
  }
};

// What the endpoint needs to know about delivery. Never returns a secret's value.
export function emailConfig(env = {}) {
  const name = String(env.AG_EMAIL_PROVIDER || "resend").trim().toLowerCase();
  const provider = PROVIDERS[name] ? name : "resend";
  const secret = PROVIDERS[provider].secret;
  const key = String(env[secret] || "").trim();
  return {
    provider,
    configured: Boolean(key),
    missing: key ? [] : [secret],
    from: env.AG_LEAD_FROM_EMAIL || DEFAULT_FROM_EMAIL,
    owner: env.AG_LEAD_TO_EMAIL || DEFAULT_TO_EMAIL,
    bcc: String(env.AG_LEAD_BCC_EMAIL || "").split(",").map((address) => address.trim()).filter(isAddress)
  };
}

// Sends one message. Resolves { configured: false } when no key is set, { configured: true } when
// the service accepted it, and throws when the service refused it.
export async function sendEmail(env, message) {
  const config = emailConfig(env);
  if (!config.configured) return { configured: false };
  const provider = PROVIDERS[config.provider];
  const { url, headers, body } = provider.request(String(env[provider.secret]).trim(), { from: config.from, ...message });
  const response = await fetch(url, { method: "POST", headers, body: JSON.stringify(body) });
  if (!response.ok) throw new Error("Email delivery failed");
  return { configured: true };
}
