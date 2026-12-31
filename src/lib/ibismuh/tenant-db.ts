// Tenant-scoped Prisma client — THE multi-tenant data guard (R-CRIT-1).
//
// `db` exported here behaves exactly like the raw client EXCEPT: when a tenant
// context is active (requireUser() entered it, or a job body inherited it from
// the request that spawned it), every query on an ORGANIZATION-scoped model is
// transparently filtered by organizationId:
//
//   reads      (findUnique/findFirst/findMany/count/aggregate/groupBy)
//              -> where.organizationId = ctx.organizationId
//   creates    -> data.organizationId = ctx.organizationId (mismatch throws)
//   writes     (update/delete, incl. many-variants and upsert)
//              -> where.organizationId = ctx.organizationId
//   Activity/Job creates also stamp data.userId (audit trail).
//
// Without a context (auth bootstrap, scripts, boot recovery) it is a
// pass-through of the raw client — those paths are the explicit, audited
// exceptions (src/app/api/auth/** is allow-listed in the ESLint rule
// tf/no-raw-db-in-api; everything else under src/app MUST import from here).
//
// findUnique keeps its unique-key semantics: the extra non-unique
// organizationId filter rides along in the same where (Prisma extended where
// unique), so a guessed id from another tenant resolves to null — exactly the
// 404 behavior cross-tenant access must produce.

import { Prisma } from "@prisma/client";
import { db as rawDb } from "@/lib/db";
import { currentCtx } from "./tenant";

// Models whose rows belong to an organization (content + membership).
// T-4.14 regression fix: the $allOperations hook lowercases the Prisma model
// name before this lookup — the Stage 2 list carried camelCase entries
// ("researchSession", "scheduleSlot", "videoStat", "voiceProfile",
// "musicTrack") which NEVER matched, silently leaving those five models
// unscoped (cross-tenant leak caught by the Stage 4b sweep). The set is now
// lowercase-normalized at construction and pinned by a unit test.
export const ORG_SCOPED_MODELS = new Set(
  [
    "channel",
    "character",
    "video",
    "activity",
    "researchSession",
    "scheduleSlot",
    "videoStat",
    "voiceProfile",
    "musicTrack",
    "job",
    "membership",
    "characterAppearance", // Stage 5 — AI Director cast log
    "location", // Stage 5 module C — World library (set continuity)
    "prop",
    "legacynarrationtake", // LNT-A: immutable video/tenant-bound narration metadata
    "legacynarrationadmission", // LNT-B3a: private inactive durable hold metadata
    "sceneRevision", // S112 — scene revision history (scene-level editing)
    "sceneArtifact", // S113 — per-scene artifact provenance
    "sceneRepair", // S115 — the durable repair records
    "graphicsImport", // S126 — the import lane's rows carry organizationId; S136 added it here (the Stabilisation Gate's S1 finding: an oversight of exactly the T-4.14 class — the seam was safe, the defense-in-depth law was not)
    "whiteboardassetupload", // S69 — the whiteboard asset manifest is org content (indexed by organizationId); found by the S136 schema-scan pin the manual audit missed
    "whiteboardworkflow", // M1 whiteboard workflow — the persisted stage state machine is org content (one row per video)
    "whiteboardstagestate", // M1 whiteboard workflow — per-stage rows carry organizationId (defense in depth + the tenant law)
    // 2026-11-23 hardening: the schema-driven registry test (scripts/test-tenant-registry.mts)
    // found these five org-owned models missing. All were safe TODAY (billing
    // paths write them with explicit organizationId through rawDatabase;
    // Session is only read during auth bootstrap, which has no tenant ctx),
    // but the guard now covers any future request-scoped access.
    "session",
    "apiToken", // bound auth-bootstrap registry; never generic access
    "spendreservation",
    "storagereservation",
    "storageusage",
    "usagerecord",
    // The sandbox planner pipeline's rows (the /studio surface + the projects
    // API) carry organizationId and are org content like every other row.
    // Registered after the S136 schema-scan pin caught them unscoped on the
    // merged tree. Since the F-2 route guards started entering a real tenant
    // on the projects lane, the helpers scope by the caller's org (orgId())
    // and this guard is LIVE for ctx-entered callers — the same
    // defense-in-depth shape the graphicsImport + whiteboardAssetUpload
    // registrations bought.
    "studioproject",
    "planrevision",
    "assetrecord",
    "audioreceiptrecord",
    "renderjob",
    "storytransitionpreview",
    "qcreportrecord",
    "studioevent",
    // The 2026-12 review's ticket 7 — the media/rights ledger rows are org
    // content exactly like the assets they describe (registered WITH the
    // models, not after a scan caught them — the defense-in-depth law).
    "mediaasset",
    "scenemediadecision",
    // Phase 9 — the webhook dead-letter store (nullable organizationId: an
    // event may predate tenant resolution; the null-org rows are operator
    // surfaces — redrive — and are invisible to tenant-scoped reads, which is
    // the correct posture) and the per-tier render admission counters (org-
    // owned quota state). Both are written through the raw billing gateway by
    // tier-limits.ts / billing.ts; the registration keeps any FUTURE
    // request-scoped access inside the tenant guard (the S136 defense-in-
    // depth law).
    "webhookdeadletter",
    "tierrendercounter",
    // MD-3 (music director): the recommendation + approval records are
    // org-owned rows (the composite video scope rides the org filter).
    "musicdirectorpick",
    "personalcreationdraft",
  ].map((m) => m.toLowerCase())
);

// Models whose creates also stamp the acting user (audit trail).
const USER_STAMPED_MODELS = new Set(["activity", "job"]);

const _READ_OPS = new Set([
  "findUnique",
  "findUniqueOrThrow",
  "findFirst",
  "findFirstOrThrow",
  "findMany",
  "count",
  "aggregate",
  "groupBy",
]);

/* eslint-disable @typescript-eslint/no-explicit-any */
function scopeRead(args: any, organizationId: string): void {
  args.where = { ...(args.where ?? {}), organizationId };
}

function scopeWrite(args: any, organizationId: string): void {
  args.where = { ...(args.where ?? {}), organizationId };
}

function scopeCreateData(data: any, organizationId: string, userId: string | undefined, model: string): void {
  if (data && typeof data === "object" && !Array.isArray(data)) {
    if (data.organizationId && data.organizationId !== organizationId) {
      throw new Error(
        `tenant-db: create carries organizationId=${String(data.organizationId)} but the acting tenant is ${organizationId} — refusing the cross-tenant write`
      );
    }
    data.organizationId = organizationId;
    if (userId && USER_STAMPED_MODELS.has(model) && !data.userId) data.userId = userId;
  }
}

function tenantMismatch(model: string, operation: string): Error {
  return new Error(
    `tenant-db: ${model}.${operation} carries a different organizationId than the acting tenant — refusing the cross-tenant write`
  );
}
/* eslint-enable @typescript-eslint/no-explicit-any */

// Only traverse plain Prisma input records/arrays, not Date, Buffer, Decimal,
// or other scalar values. A field explicitly assigned null (or a field
// operation object) is still a write; omitted fields remain historical.
function hasLegacyTakeWrite(value:unknown,seen=new WeakSet<object>(),keys:readonly string[]=["legacyNarrationTakes","currentLegacyNarrationTake","currentLegacyNarrationTakeId"]):boolean{
  if(!value||typeof value!=="object"||seen.has(value))return false;
  const proto=Object.getPrototypeOf(value);
  if(!Array.isArray(value)&&proto!==Object.prototype&&proto!==null)return false;
  seen.add(value);
  if(keys.some(key=>Object.prototype.hasOwnProperty.call(value,key)))return true;
  return Object.values(value).some(child=>hasLegacyTakeWrite(child,seen,keys));
}

// Prisma's implicit relation count expands to all list relations, including
// the private admission ledger on Video. Use actual generated relation
// metadata rather than assuming relation field names or blocking unrelated
// model counts. Query selectors can nest Video through any relation path.
const legacyAdmissionRelationTargets = new Map(
  Prisma.dmmf.datamodel.models.map(model=>[
    model.name.toLowerCase(),
    new Map(model.fields.filter(field=>field.kind==="object").map(field=>[field.name,field.type.toLowerCase()] as const)),
  ] as const)
);
function hasImplicitPrivateCount(model:string,args:unknown,privateModels:readonly string[],seen=new WeakMap<object,Set<string>>()):boolean{
  if(!args||typeof args!=="object"||Array.isArray(args))return false;
  const visited=seen.get(args)??new Set<string>();
  if(visited.has(model))return false;
  visited.add(model);seen.set(args,visited);
  const query=args as {select?:unknown;include?:unknown};
  for(const selection of [query.select,query.include]){
    if(!selection||typeof selection!=="object"||Array.isArray(selection))continue;
    const fields=selection as Record<string,unknown>;
    if(privateModels.includes(model)&&fields._count===true)return true;
    for(const [field,value] of Object.entries(fields)){
      const target=legacyAdmissionRelationTargets.get(model)?.get(field);
      if(target&&hasImplicitPrivateCount(target,value,privateModels,seen))return true;
    }
  }
  return false;
}

export const db = rawDb.$extends({
  query: {
    $allModels: {
      async $allOperations({ model, operation, args, query }) {
        const ctx = currentCtx();
        // Prisma passes the SCHEMA model name ("Video"), the client property
        // is camelCase ("video") — normalize so both conventions match.
        const modelKey = String(model).toLowerCase();
        // PROV02B account-level pseudonymous accounting is operator-only. It
        // deliberately has no org identifier and must never be reachable
        // through the normal request-scoped client, even without a context.
        if(modelKey==="apitoken"||hasLegacyTakeWrite(args,new WeakSet<object>(),["apiTokens"])||hasImplicitPrivateCount(modelKey,args,["user","membership"]))throw new Error("API token registry is auth-bootstrap only");
        if(modelKey==="providerspendretention"||modelKey==="groqdirectorgrant")throw new Error("Provider spend retention is operator-only");
        // This stage adds metadata only. Generic clients cannot directly access
        // the operation record or traverse its backrelation, even by nested
        // include/select/filter/count under another model.
        if(modelKey==="legacynarrationadmission"||hasLegacyTakeWrite(args,new WeakSet<object>(),["legacyNarrationAdmissions"])||hasImplicitPrivateCount(modelKey,args,["video"]))throw new Error("Legacy narration admission ledger is not active");
        if(modelKey==="legacynarrationtake"&&!ctx)throw new Error("Tenant context required for legacy narration take");
        if(modelKey==="legacynarrationtake"&&["create","createMany","createManyAndReturn","update","updateMany","updateManyAndReturn","upsert","delete","deleteMany"].includes(operation))throw new Error("Legacy narration takes are append-only; Stage A authorizes no runtime writers");
        if(["create","createMany","createManyAndReturn","update","updateMany","updateManyAndReturn","upsert"].includes(operation)){
          // A generic write must never publish OR clear a take pointer. Prisma
          // can nest Video edits under an owning relation, so guard the write
          // payload of every model, not only a top-level Video mutation.
          const a=args as {data?:unknown;create?:unknown;update?:unknown};
          if([a.data,a.create,a.update].some(value=>hasLegacyTakeWrite(value)))throw new Error("Legacy narration take pointer publication is not active");
        }
        // Private personal inputs need actor isolation as well as tenant isolation.
        if(modelKey==="personalcreationdraft"){
          if(!ctx)throw new Error("Personal creation draft requires actor scope");
          const a=args as {where?:Record<string,unknown>;data?:Record<string,unknown>},data=a.data;
          const exact=(v:Record<string,unknown>|undefined)=>v?.organizationId===ctx.organizationId&&v.userId===ctx.userId;
          if(operation==="create"){if(!exact(data)||data&&"membership" in data)throw tenantMismatch(model,operation);}
          else if(["findFirst","findMany","count","updateMany","deleteMany"].includes(operation)){
            if(!exact(a.where))throw tenantMismatch(model,operation);
            if(operation==="updateMany"&&data&&["organizationId","userId","kind","membership"].some(k=>k in data))throw tenantMismatch(model,operation);
          }else throw new Error("Unsupported personal creation draft operation");
        }
        if (ctx && ORG_SCOPED_MODELS.has(modelKey)) {
          /* eslint-disable @typescript-eslint/no-explicit-any */
          const a = args as any;
          switch (operation) {
            case "findUnique":
            case "findUniqueOrThrow":
            case "findFirst":
            case "findFirstOrThrow":
            case "findMany":
            case "count":
            case "aggregate":
            case "groupBy":
              scopeRead(a, ctx.organizationId);
              break;
            case "create":
              scopeCreateData(a.data, ctx.organizationId, ctx.userId, modelKey);
              break;
            case "createMany":
              if (Array.isArray(a.data)) {
                for (const row of a.data) scopeCreateData(row, ctx.organizationId, ctx.userId, modelKey);
              }
              break;
            case "update":
            case "updateMany":
            case "delete":
            case "deleteMany":
              if (
                a.where?.organizationId &&
                a.where.organizationId !== ctx.organizationId
              ) {
                throw tenantMismatch(model, operation);
              }
              scopeWrite(a, ctx.organizationId);
              break;
            case "upsert": {
              if (
                a.where?.organizationId &&
                a.where.organizationId !== ctx.organizationId
              ) {
                throw tenantMismatch(model, operation);
              }
              scopeWrite(a, ctx.organizationId);
              scopeCreateData(a.create, ctx.organizationId, ctx.userId, modelKey);
              break;
            }
            default:
              break;
          }
          /* eslint-enable @typescript-eslint/no-explicit-any */
        }
        return query(args);
      },
    },
  },
});

/** The un-scoped client — ONLY for auth bootstrap, scripts and boot recovery. */
export const rawDatabase = rawDb;

export type TenantDb = typeof db;
