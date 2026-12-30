// Runs on Node 20+: node --test
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkEmail } from "../core/mailvetted-check.js";
import worker from "../cloudflare-worker/src/index.js";

const answers = {
  "ok@x.co": { state: "deliverable", category: "valid" },
  "no@x.co": { state: "undeliverable", category: "invalid", reason: "mailbox_not_found" },
  "jane@gmial.com": { state: "undeliverable", category: "invalid", reason: "typo_domain", did_you_mean: "jane@gmail.com" },
  "a@mailinator.com": { state: "undeliverable", category: "invalid", reason: "disposable", disposable: true },
  "info@x.co": { state: "undeliverable", category: "do_not_mail", reason: "role_based", role: true },
  "trap@x.co": { state: "undeliverable", category: "spam_trap", reason: "spam_trap" },
  "all@x.co": { state: "risky", category: "catch_all", accept_all: true },
};
const fake = (status) => async (url) => {
  if (status) return new Response("{}", { status });
  const email = new URL(url).searchParams.get("email");
  if (!email.includes("@")) return new Response("{}", { status: 422 });
  return Response.json({ email, ...answers[email] });
};
const opts = (extra = {}) => ({ apiKey: "ev_test_x", fetch: fake(), ...extra });

test("decisions", async () => {
  assert.equal((await checkEmail("ok@x.co", opts())).ok, true);
  assert.equal((await checkEmail("no@x.co", opts())).reason, "undeliverable");
  const typo = await checkEmail("jane@gmial.com", opts());
  assert.match(typo.message, /Did you mean jane@gmail\.com\?/);
  assert.equal((await checkEmail("a@mailinator.com", opts())).reason, "disposable");
  assert.equal((await checkEmail("a@mailinator.com", opts({ reject: { disposable: false } }))).ok, true);
  assert.equal((await checkEmail("info@x.co", opts())).ok, true);
  assert.equal((await checkEmail("info@x.co", opts({ reject: { role: true } }))).reason, "role");
  assert.equal((await checkEmail("trap@x.co", opts())).reason, "blocked");
  assert.equal((await checkEmail("all@x.co", opts())).ok, true);
  assert.equal((await checkEmail("all@x.co", opts({ reject: { catchAll: true } }))).reason, "catchAll");
  assert.equal((await checkEmail("nope", opts())).ok, false);
});

test("fails open", async () => {
  for (const s of [401, 402, 429, 500]) assert.equal((await checkEmail("no@x.co", opts({ fetch: fake(s) }))).ok, true);
  const down = await checkEmail("no@x.co", opts({ fetch: async () => { throw new Error("down"); } }));
  assert.equal(down.skipped, "unreachable");
  const slow = await checkEmail("no@x.co", opts({ timeoutMs: 50, fetch: (u, i) => new Promise((_, rej) => i.signal.addEventListener("abort", () => rej(new Error("abort")))) }));
  assert.equal(slow.ok, true);
  assert.equal((await checkEmail("no@x.co", { fetch: fake() })).skipped, "no_api_key");
});

test("worker guards only the signup POST and forwards good ones untouched", async () => {
  const seen = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input.url;
    if (url.includes("/api/v1/verify")) return fake()(url);
    seen.push(await input.text());
    return new Response("origin", { status: 201 });
  };
  try {
    const env = { MAILVETTED_API_KEY: "ev_test_x", PROTECTED_PATHS: "/signup" };
    const post = (email, headers = {}) => new Request("https://example.com/signup", {
      method: "POST", body: new URLSearchParams({ email, name: "Jane" }), headers,
    });
    let r = await worker.fetch(post("ok@x.co"), env);
    assert.equal(r.status, 201);
    assert.equal(seen.pop(), "email=ok%40x.co&name=Jane");
    r = await worker.fetch(post("jane@gmial.com"), env);
    assert.equal(r.status, 422);
    assert.equal((await r.json()).error.suggestion, "jane@gmail.com");
    r = await worker.fetch(post("no@x.co", { accept: "text/html", referer: "https://example.com/join?plan=pro" }), env);
    assert.equal(r.status, 303);
    assert.match(r.headers.get("location"), /^https:\/\/example\.com\/join\?plan=pro&email_error=/);
    r = await worker.fetch(new Request("https://example.com/other", { method: "POST", body: "email=no@x.co" }), env);
    assert.equal(r.status, 201);
  } finally {
    globalThis.fetch = realFetch;
  }
});
