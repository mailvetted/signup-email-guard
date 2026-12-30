# Signup email guard

Stop fake, mistyped and disposable email addresses **at signup**, before they reach your database, with
one small file and no SDK. Ready-made for:

| Where your signup runs | Folder | What it does |
| --- | --- | --- |
| Anything behind **Cloudflare** | [`cloudflare-worker/`](cloudflare-worker) | A Worker on your signup path checks the email, then forwards the untouched request to your origin |
| **Supabase Auth** | [`supabase-hook/`](supabase-hook) | A "Before User Created" auth hook (email, OAuth and SSO signups) |
| **Node / Express** | [`express/`](express) | `mailvettedGuard()` middleware |
| Vercel, Netlify, Bun, Deno, Next.js route handlers... | [`core/mailvetted-check.js`](core/mailvetted-check.js) | Call `checkEmail(email, { apiKey })` yourself |

What the visitor sees:

* `jane@gmial.com` → *This email address does not exist. Please check it. Did you mean jane@gmail.com?*
* `x@mailinator.com` → *Please use a permanent email address, not a disposable one.*
* A real address → nothing; the signup goes through.

**It never costs you a real signup.** If the check times out, the API can't be reached, or your credits run
out, the email is accepted. Unknown results (the mail server didn't answer) are free and accepted by default.

## Get a key

Create a free account at [mailvetted.com](https://mailvetted.com/register?utm_source=github&utm_medium=signup-guard)
(100 free checks) and copy a key from Account → API. A **test key** (`ev_test_...`) returns sample results and
never uses credits: try `deliverable@example.com`, `undeliverable@example.com`, `disposable@example.com`.

## Cloudflare Worker

```sh
cd cloudflare-worker
# edit wrangler.toml: your domain in `routes`, your path in PROTECTED_PATHS, the form field in EMAIL_FIELD
npx wrangler secret put MAILVETTED_API_KEY
npx wrangler deploy
```

Only `POST` requests to the protected paths are checked; everything else passes straight through. A browser
form gets sent back to the page it came from with `?email_error=<message>`; a JSON client gets
`422 {"error": {"field", "reason", "message", "suggestion"}}`.

## Supabase Auth hook

```sh
cd supabase-hook
supabase functions deploy before-user-created --no-verify-jwt
supabase secrets set MAILVETTED_API_KEY=ev_live_... BEFORE_USER_CREATED_HOOK_SECRET='v1,whsec_...'
```

Then in the dashboard: **Authentication → Hooks → Before User Created → HTTPS**, point it at the function's URL
and generate the secret there. Every request's signature is verified (Standard Webhooks). Phone and anonymous
signups are allowed without a check. The check gives up after 3.5 seconds (Supabase allows hooks 5).
Rejections use Supabase's documented shape, `{"error": {"http_code": 400, "message": "..."}}`; try one signup
with a test key to see how your client shows the message.

## Express

```js
import { mailvettedGuard } from "./mailvetted-guard.js";

app.post("/signup", express.urlencoded({ extended: false }), mailvettedGuard(), createUser);
// options: { field: "email", apiKey, timeoutMs: 6000, reject: { role: true }, onReject(req, res, verdict) {...} }
```

## Options (all examples)

| Option | Default | |
| --- | --- | --- |
| `reject.disposable` | `true` | Throwaway inboxes |
| `reject.role` | `false` | `info@`, `sales@` and other shared addresses |
| `reject.catchAll` | `false` | Domains that accept everything, so the mailbox can't be confirmed |
| `reject.risky` | `false` | Full mailbox and other risk signals |
| `reject.unknown` | `false` | The mail server didn't answer |
| `messages` | English | Override any message, e.g. `{ disposable: "Lütfen kalıcı bir adres kullanın." }` |
| `timeoutMs` | `6000` | After this the email is accepted |

Addresses that don't exist, spam traps and abuse addresses are always rejected.

## Privacy

Only the email address is sent, to `https://mailvetted.com/api/v1/verify`. Mention it in your privacy policy
as an email verification service. [Terms](https://mailvetted.com/terms) · [Privacy](https://mailvetted.com/privacy)

## License

MIT
