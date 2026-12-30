// Supabase "Before User Created" auth hook: refuse signups with fake, mistyped or disposable emails.
// Docs: https://supabase.com/docs/guides/auth/auth-hooks/before-user-created-hook
import { Webhook } from "https://esm.sh/standardwebhooks@1.0.0";
import { checkEmail } from "./mailvetted-check.js";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

export async function handle(req: Request, env: (name: string) => string | undefined = Deno.env.get): Promise<Response> {
  const secret = env("BEFORE_USER_CREATED_HOOK_SECRET")?.replace("v1,whsec_", "");
  if (!secret) return json({ error: { http_code: 500, message: "Hook secret is not set." } }, 500);

  const payload = await req.text();
  let user: { email?: string; is_anonymous?: boolean };
  try {
    ({ user } = new Webhook(secret).verify(payload, Object.fromEntries(req.headers)) as { user: typeof user });
  } catch {
    return json({ error: { http_code: 401, message: "Invalid signature." } }, 401);
  }

  const email = user?.email || "";
  if (!email || user?.is_anonymous) return json({}); // phone and anonymous signups have nothing to check

  // Supabase gives HTTP hooks about 5 seconds, so stay well inside it; on timeout the signup goes through.
  const verdict = await checkEmail(email, {
    apiKey: env("MAILVETTED_API_KEY"),
    timeoutMs: 3500,
    reject: { role: env("MAILVETTED_REJECT_ROLE") === "true", catchAll: env("MAILVETTED_REJECT_CATCH_ALL") === "true" },
  });
  if (verdict.ok) return json({});
  return json({ error: { http_code: 400, message: verdict.message } }, 400);
}

if (import.meta.main) Deno.serve((req) => handle(req));
