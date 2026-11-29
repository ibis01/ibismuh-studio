// Verify the cached audition endpoint for the newest clone profile.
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

const email = process.argv[2] || "voice-e2e-mx1uayiu@example.com";
const profileId = process.argv[3] || "cmx1uazhb000buxkqlpn7ntjm";
const r1 = await call("POST", "/api/auth/login", {
  email,
  password: "VoiceE2e!2345",
});
console.log("login:", r1.status);
const r = await call("GET", `/api/voices/${profileId}/audition`);
const ab = Buffer.from(await r.arrayBuffer());
console.log(
  "audition endpoint:",
  r.status,
  ab.length,
  "RIFF=" + (ab.slice(0, 4).toString() === "RIFF")
);
if (r.status === 200 && ab.length > 44) fs.writeFileSync("/tmp/e2e-audition.wav", ab);
