// A sequence must be explicit. Do not turn a list of unrelated facts into
// a process, invent missing steps or truncate a long instruction.
export function processSteps(narration: string): string[] | null {
  if (narration.length > 220) return null;
  const text = narration.trim().replace(/[.!]$/, "").replace(/\s+/g, " ");
  let labels: string[];
  if (/(?:→|->)/.test(text)) {
    labels = text.split(/\s*(?:→|->)\s*/);
  } else {
    const parts = text.split(/[.;,]\s+(?=(?:then|next|finally)\b)/i);
    if (!/^first\b/i.test(text) || !/^finally\b/i.test(parts.at(-1) ?? "")) return null;
    labels = parts.map((part, i) => {
      const marker =
        i === 0 ? /^first,? /i : i === parts.length - 1 ? /^finally,? /i : /^(?:then|next),? /i;
      return marker.test(part) ? part.replace(marker, "") : "";
    });
  }
  if (
    labels.length < 3 ||
    labels.length > 5 ||
    labels.some((s) => !/^[a-z]+(?:[ -][a-z]+)*$/i.test(s) || s.length > 19)
  )
    return null;
  return labels;
}
