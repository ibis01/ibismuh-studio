// Narrow legacy script failure contract, not a provider admission or retry policy.
export class ScriptResponseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ScriptResponseError";
  }
}

// OpenAI-compatible providers may disclose why generation stopped. An explicit
// incomplete/refusal finish must never be parsed as a finished script. Missing
// finish metadata remains supported for legacy compatible servers; the script
// parser still requires a complete top-level payload and validates its fields.
export function assertScriptCompletionReason(reason: unknown): void {
  if (reason === undefined || reason === null || reason === "stop") return;
  if (reason === "length")
    throw new ScriptResponseError("Model response reached its output-token limit — script was not saved. Use a smaller supported request or review the provider limit.");
  throw new ScriptResponseError("Model did not complete the script response — script was not saved. Review the selected provider and request.");
}
