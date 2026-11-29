// Re-run the clone preview + audition through the app API (existing session).
import fs from "fs";
const BASE = "http://localhost:3000";
let cookie = "";

async function call(method, path, body) {
  const headers = { Cookie: cookie };
  if (body && !body.form) headers["Content-Type"] = "application/json";
  const res = await fetch(BASE + path, {
    method,
    headers,
    body: body && !body.form ? JSON.stringify(body) : body?.form,
  });
  const sc = res.headers.get("set-cookie");
  if (sc) cookie = sc.split(";")[0];
  return res;
}

let r = await call("POST", "/api/auth/login", {
  email: "voice-e2e-mx1u5evg@example.com",
  password: "VoiceE2e!2345",
});
console.log("login:", r.status);

r = await call("POST", "/api/settings/voices/preview", {
  voice: "voice_clone_sh_mx1u5f9s71a74d",
  text: "The cloned voice works end to end.",
});
const buf = Buffer.from(await r.arrayBuffer());
console.log("preview:", r.status, buf.length, "RIFF=" + (buf.slice(0, 4).toString() === "RIFF"));
if (r.status !== 200) console.log("body:", buf.toString().slice(0, 250));
else fs.writeFileSync("/tmp/fresh-preview.wav", buf);

r = await call("GET", "/api/voices/mx1u5f9v000ainkqi4w9h26x/audition");
const ab = Buffer.from(await r.arrayBuffer());
console.log("audition:", r.status, ab.length, "RIFF=" + (ab.slice(0, 4).toString() === "RIFF"));
if (r.status === 200 && ab.length > 44) fs.writeFileSync("/tmp/e2e-audition.wav", ab);
