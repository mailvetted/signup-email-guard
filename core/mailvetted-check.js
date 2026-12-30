// mailvetted-check.js — decide whether a signup email should be accepted.
// One dependency-free file that runs in Cloudflare Workers, Node 18+, Deno, Bun and Vercel/Netlify functions.
// Copy it next to your code; the examples in this repository all use this same file.
//
// Fail-open by design: on a timeout, network error, missing credits or any unexpected answer the email is
// ACCEPTED, so a problem on our side never costs you a real signup.

const DEFAULT_REJECT = {
  disposable: true, // mailinator.com and thousands of other throwaway inboxes
  role: false, // info@, sales@, support@ ...
  catchAll: false, // domains that accept every address, so the mailbox can't be confirmed
  risky: false, // full mailbox and other risk signals
  unknown: false, // the mail server did not answer in time
};

const MESSAGES = {
  undeliverable: "This email address does not exist. Please check it.",
  blocked: "This email address cannot be used here. Please use another one.",
  disposable: "Please use a permanent email address, not a disposable one.",
  role: "Please use a personal email address, not a shared one like info@.",
  catchAll: "We could not confirm this email address. Please use another one.",
  risky: "This email address looks risky. Please use another one.",
  unknown: "We could not check this email address right now. Please try another one.",
};

/**
 * @param {string} email
 * @param {{apiKey?: string, timeoutMs?: number, reject?: object, messages?: object, baseUrl?: string,
 *          fetch?: typeof fetch}} options
 * @returns {Promise<{ok: boolean, reason?: string, message?: string, suggestion?: string|null,
 *                    result?: object|null, skipped?: string}>}
 */
export async function checkEmail(email, options = {}) {
  const value = String(email ?? "").trim();
  const reject = { ...DEFAULT_REJECT, ...(options.reject || {}) };
  const messages = { ...MESSAGES, ...(options.messages || {}) };
  const fail = (reason, suggestion = null, result = null) => {
    let message = messages[reason];
    if (suggestion) message += ` Did you mean ${suggestion}?`;
    return { ok: false, reason, message, suggestion, result };
  };

  if (!value || !value.includes("@") || value.length > 254) return fail("undeliverable");
  if (!options.apiKey) return { ok: true, skipped: "no_api_key" };

  const base = (options.baseUrl || "https://mailvetted.com").replace(/\/+$/, "");
  const doFetch = options.fetch || fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 6000);
  let res;
  try {
    res = await doFetch(`${base}/api/v1/verify?email=${encodeURIComponent(value)}`, {
      headers: {
        Authorization: `Bearer ${options.apiKey}`,
        Accept: "application/json",
        "X-Client": "mailvetted-signup-guard/1.0.0",
      },
      signal: controller.signal,
    });
  } catch {
    return { ok: true, skipped: "unreachable" };
  } finally {
    clearTimeout(timer);
  }

  if (res.status === 422) return fail("undeliverable"); // not an email address at all
  if (res.status !== 200) return { ok: true, skipped: `http_${res.status}` }; // 401/402/429/5xx: never block a person for it

  let r;
  try {
    r = await res.json();
  } catch {
    return { ok: true, skipped: "bad_response" };
  }

  const suggestion = r.did_you_mean || null;
  // Disposable and role addresses come back as "undeliverable" without the mail server being asked,
  // so they follow their own switches instead of being treated as non-existent.
  if (r.disposable || r.reason === "disposable") return reject.disposable ? fail("disposable", suggestion, r) : { ok: true, result: r };
  if (r.role || r.reason === "role_based") return reject.role ? fail("role", suggestion, r) : { ok: true, result: r };
  if (r.state === "undeliverable") {
    const hard = ["do_not_mail", "spam_trap", "abuse"].includes(r.category);
    return fail(hard ? "blocked" : "undeliverable", suggestion, r);
  }
  if ((r.accept_all || r.category === "catch_all") && reject.catchAll) return fail("catchAll", suggestion, r);
  if (r.state === "risky" && reject.risky) return fail("risky", suggestion, r);
  if (r.state === "unknown" && reject.unknown) return fail("unknown", suggestion, r);
  return { ok: true, result: r };
}

export { DEFAULT_REJECT, MESSAGES };
