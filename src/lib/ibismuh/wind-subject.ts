// Explicit subjects only. A passing reference to wind, blades or power is
// not enough to decide what the viewer should see.
export function windSubject(text:string): "rotor" | "delivery" | null {
  if (!/\bwind[ -]turbines?\b/i.test(text)) return null;
  return /\b(?:homes?|houses?|grid|power lines?)\b/i.test(text) ? "delivery" : "rotor";
}
