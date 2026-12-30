// Cloudflare Worker that sits in front of your existing signup endpoint.
// It reads the email from the submitted form (or JSON), checks it with Mailvetted and either
// answers with an error or passes the untouched request on to your origin.
//
// Deploy: route it to your signup path in wrangler.toml, then `wrangler secret put MAILVETTED_API_KEY`.
import { checkEmail } from "./mailvetted-check.js";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const paths = String(env.PROTECTED_PATHS || "/signup,/register").split(",").map((p) => p.trim()).filter(Boolean);
    if (request.method !== "POST" || !paths.includes(url.pathname)) return fetch(request);

    const field = env.EMAIL_FIELD || "email";
    const type = request.headers.get("content-type") || "";
    let email = "";
    try {
      const copy = request.clone(); // the original body still goes to your origin untouched
      if (type.includes("application/json")) email = (await copy.json())?.[field] ?? "";
      else if (type.includes("form")) email = (await copy.formData()).get(field) ?? "";
    } catch {
      return fetch(request); // a body we can't read is your origin's business, not ours
    }
    if (!email) return fetch(request);

    const verdict = await checkEmail(String(email), {
      apiKey: env.MAILVETTED_API_KEY,
      timeoutMs: Number(env.TIMEOUT_MS || 5000),
      reject: {
        disposable: env.REJECT_DISPOSABLE !== "false",
        role: env.REJECT_ROLE === "true",
        catchAll: env.REJECT_CATCH_ALL === "true",
      },
    });
    if (verdict.ok) return fetch(request);

    // A browser form post gets sent back to the form with the message; API clients get JSON.
    const accept = request.headers.get("accept") || "";
    const back = request.headers.get("referer");
    if (accept.includes("text/html") && back && new URL(back).origin === url.origin) {
      const to = new URL(back);
      to.searchParams.set("email_error", verdict.message);
      return Response.redirect(to.toString(), 303);
    }
    return Response.json(
      { error: { field, reason: verdict.reason, message: verdict.message, suggestion: verdict.suggestion } },
      { status: 422 },
    );
  },
};
