// deno test --allow-net --allow-env test/hook.test.ts
import { Webhook } from "https://esm.sh/standardwebhooks@1.0.0";
import { assertEquals } from "jsr:@std/assert@1";
import { handle } from "../supabase-hook/supabase/functions/before-user-created/index.ts";

const raw = btoa("0123456789abcdef0123456789abcdef");
const env = (k: string) => ({ BEFORE_USER_CREATED_HOOK_SECRET: `v1,whsec_${raw}`, MAILVETTED_API_KEY: "" } as Record<string, string>)[k];
const signed = (user: object, secret = raw) => {
  const body = JSON.stringify({ metadata: { name: "before-user-created" }, user });
  const id = "msg_1", ts = new Date();
  const sig = new Webhook(secret).sign(id, ts, body);
  return new Request("http://x/", { method: "POST", body, headers: { "webhook-id": id, "webhook-timestamp": String(Math.floor(ts.getTime() / 1000)), "webhook-signature": sig } });
};

Deno.test("bad signature is refused", async () => {
  const r = await handle(signed({ email: "a@b.co" }, btoa("another-secret-another-secret-12")), env);
  assertEquals(r.status, 401);
});
Deno.test("not an email is rejected in Supabase's error shape", async () => {
  const r = await handle(signed({ email: "nope" }), env);
  assertEquals(r.status, 400);
  assertEquals((await r.json()).error.http_code, 400);
});
Deno.test("no API key / phone signup: allowed", async () => {
  assertEquals(await (await handle(signed({ email: "a@b.co" }), env)).json(), {});
  assertEquals(await (await handle(signed({ email: "", phone: "+905550000000" }), env)).json(), {});
});
