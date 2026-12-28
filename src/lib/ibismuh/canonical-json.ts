// Pure canonical JSON serializer shared by browser and server.
/**
 * Fixed-precision number formatting for the canonical form: integers stay
 * integers, everything else rounds to 6 decimals with negative-zero and
 * sub-microscopic magnitudes normalized to "0". Document geometry and
 * timing live at human scales (milliseconds, viewBox units), so exponent
 * forms never occur after rounding.
 */
export function canonicalNumber(n: number): string {
  if (!Number.isFinite(n)) throw new Error(`canonical: non-finite number ${n} cannot be serialized`);
  if (Number.isInteger(n)) return String(n);
  const r = Number(n.toFixed(6));
  if (Object.is(r, -0) || Math.abs(r) < 1e-6) return "0";
  return String(r);
}

/**
 * Deterministic JSON: object keys sorted, numbers through canonicalNumber.
 */
export function canonicalStringify(value: unknown): string {
  if (value === null || typeof value === "boolean") return JSON.stringify(value);
  if (typeof value === "number") return canonicalNumber(value);
  if (typeof value === "string") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalStringify).join(",")}]`;
  if (typeof value === "object") {
    const keys = Object.keys(value as Record<string, unknown>).sort();
    const body = keys
      .filter((k) => (value as Record<string, unknown>)[k] !== undefined)
      .map((k) => `${JSON.stringify(k)}:${canonicalStringify((value as Record<string, unknown>)[k])}`);
    return `{${body.join(",")}}`;
  }
  throw new Error(`canonical: value of type ${typeof value} cannot be serialized`);
}
