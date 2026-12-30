// Test-only recognition of the reviewed private draft delegation, not an
// exemption from tenant scope. No arbitrary factory names or route paths qualify.
import { createHash } from "node:crypto";

export const DRAFT_HANDLER_FILE = "src/lib/ibismuh/personal-creation-draft-http.ts";
const DELEGATES = {
  "src/app/api/projects/creation-draft/route.ts": [
    'import {STUDIO_BRIEF_KIND} from "@/lib/ibismuh/personal-creation-draft-kinds";',
    'import {studioBrief} from "@/lib/ibismuh/common-creation-draft";',
    "STUDIO_BRIEF_KIND,studioBrief.read,studioBrief.save",
  ],
  "src/app/api/videos/creation-draft/route.ts": [
    'import {COMMON_CREATION_KIND} from "@/lib/ibismuh/personal-creation-draft-kinds";',
    'import {commonCreation} from "@/lib/ibismuh/common-creation-draft";',
    "COMMON_CREATION_KIND,commonCreation.read,commonCreation.save",
  ],
  "src/app/api/videos/authored-slides/creation-draft/route.ts": [
    'import {readPersonalCreation,savePersonalCreation} from "@/lib/ibismuh/personal-creation-draft";',
    'import {PERSONAL_CREATION_KIND} from "@/lib/ibismuh/personal-creation-draft-kinds";',
    "PERSONAL_CREATION_KIND,readPersonalCreation,savePersonalCreation",
  ],
} as const;
export const DRAFT_DELEGATE_PATHS = Object.keys(DELEGATES);

// This deliberately pins the *entire* reviewed factory source (including
// imports and all handlers), not merely a regex matching guard-looking text.
// In particular:
//   authenticateDraftScope rejects Bearer/session failure, then checks
//   requireUser and actual membership role inside withCtx(result.ctx);
//   scope.run enters withCtx(ctx,fn), and its token binds kind/org/user/jti.
//   GET awaits authentication before scope.run(read); PUT authenticates,
//   validates scope token and parses the bounded input before scope.run(save).
// A changed factory requires a deliberate source review and pin update;
// the real DB/browser guard tests in test-personal-creation-drafts remain
// the authority for behavioral correctness.
const REVIEWED_FACTORY_SHA256 = "29a308204842951ea5e6545dc06e4a21b3e22fa20a3b949c8eedd4ce32aa7630";

export function isDraftDelegate(route: string): boolean {
  return Object.hasOwn(DELEGATES, route);
}

export function verifyDraftDelegate(route: string, source: string, factory: string): boolean {
  if (!isDraftDelegate(route)) return false;
  const [kindImport, callbackImport, args] = DELEGATES[route as keyof typeof DELEGATES];
  const expected = [
    'import {personalDraftHandlers} from "@/lib/ibismuh/personal-creation-draft-http";',
    kindImport,
    callbackImport,
    'export const dynamic="force-dynamic";',
    "export const {GET,PUT}=personalDraftHandlers(" + args + ");",
  ].join("\n");
  return source.trim() === expected &&
    createHash("sha256").update(factory, "utf8").digest("hex") === REVIEWED_FACTORY_SHA256;
}
