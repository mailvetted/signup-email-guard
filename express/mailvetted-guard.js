// Express middleware: reject fake, mistyped and disposable emails before your signup handler runs.
//   app.post("/signup", express.urlencoded({ extended: false }), mailvettedGuard(), createUser)
import { checkEmail } from "./mailvetted-check.js";

export function mailvettedGuard(options = {}) {
  const field = options.field || "email";
  const apiKey = options.apiKey ?? process.env.MAILVETTED_API_KEY;
  return async function guard(req, res, next) {
    const email = req.body?.[field];
    if (!email) return next(); // missing field: leave it to your own validation
    try {
      const verdict = await checkEmail(String(email), { apiKey, ...options });
      req.mailvetted = verdict;
      if (verdict.ok) return next();
      if (options.onReject) return options.onReject(req, res, verdict);
      return res.status(422).json({
        error: { field, reason: verdict.reason, message: verdict.message, suggestion: verdict.suggestion },
      });
    } catch {
      return next(); // never block a signup because of us
    }
  };
}
