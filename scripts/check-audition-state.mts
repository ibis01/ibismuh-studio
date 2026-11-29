// Check the newest VoiceProfile row's audition state (background synth path).
import { db } from "../src/lib/db.ts";

const users = await db.user.findMany({
  orderBy: { createdAt: "desc" },
  take: 1,
  select: { email: true },
});
console.log("newest user:", users[0]?.email);
const vp = await db.voiceProfile.findFirst({
  orderBy: { createdAt: "desc" },
  select: { id: true, auditionWav: true },
});
console.log(
  "profile:",
  vp?.id,
  "auditionWav bytes:",
  vp?.auditionWav ? vp.auditionWav.length : null
);
process.exit(0);
