// Stage 2 first-owner claim — runs inside POST /api/auth/register.
//
// A legacy single-user install parks its data after the schema transition:
//   * content rows sit under the bootstrap organization 'default'
//   * the old Setting rows live in LegacySetting (renamed, never dropped)
//
// The FIRST person to register claims all of it — but only after proving the
// OLD studio password (when one was configured). Without that proof a
// stranger could register first and walk away with the previous owner's
// YouTube refresh token and provider keys. Everything happens in ONE
// transaction: either the whole claim lands or the registration fails.
//
// What the claim migrates (see ROADMAP Stage 2 / R-CRIT-2):
//   auth.password / auth.enabled / ytOAuthState  -> consumed (model replaced)
//   ytClientId / ytClientSecret                  -> UserSetting yt.clientId/Secret
//   ytRefreshToken + channel title/thumb         -> YouTubeAccount (token encrypted;
//                                                   placeholder channelId until reconnect)
//   ytPrivacyStatus / ytCategoryId               -> UserSetting (publish defaults)
//   ai.chat/tts/image/video JSON blobs           -> UserSetting (minus apiKey)
//                                                   + ProviderCredential (key, encrypted)
//   aiProvider/aiBaseUrl/aiModel + aiApiKey      -> UserSetting + ProviderCredential("chat")
//   ttsApiKey                                    -> ProviderCredential("tts")
//                                                  (the old ttsProvider/ttsBaseUrl/
//                                                   ttsModel/ttsVoice preference rows
//                                                   are consumed, NOT migrated — their
//                                                   only reader was the legacy tts
//                                                   module S25 buried; the live voice
//                                                   engine config is the registry-driven
//                                                   /api/settings/ai surface)
//   stock.pexelsKey / stock.pixabayKey           -> ProviderCredential("stock", …)
//   zai.* (platform SDK continuity)              -> UserSetting verbatim
//   every other row (music.*, sfx.*, quality*, budgets, defaults, …)
//                                                -> UserSetting verbatim
//   content rows under organization 'default'    -> moved to the claimer's org
//
// A successful claim drops LegacySetting inside the same transaction. The
// bootstrap organization remains inert (no cascading deletion of later data).

import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { rawDatabase as rawDb } from "./raw-db/queue-recovery";
import { withCtxNull, verifyPassword } from "./tenant";
import { encryptSecret } from "./crypto";
import { isLocalSqliteUrl, resolveDatabaseUrl } from "./datasource-url.mjs";

export const BOOTSTRAP_ORG_ID = "default";

const CONTENT_TABLES = [
  "video", "channel", "character", "activity", "researchSession",
  "scheduleSlot", "videoStat", "voiceProfile", "musicTrack", "job",
] as const;
const legacyModels = new Set<string>(CONTENT_TABLES);
// JSON capability blobs split into the non-secret selection and encrypted key.
const CAPABILITY_BLOB_KEYS = ["ai.chat", "ai.tts", "ai.image", "ai.video", "ai.asr"] as const;
type Tx = Prisma.TransactionClient;
type LegacyRow = {key:string;value:string};
type LegacySnapshot = {present:boolean;rows:LegacyRow[]};
export interface ClaimResult {claimed:boolean;rowsMigrated:number;contentTransferred:number;}
export class RegistrationRefusal extends Error {
 constructor(readonly reason:"duplicate-email"|"legacy-password-required"|"legacy-password-wrong"|"legacy-review-required"){super(reason);}
}
const reviewRequired=():never=>{throw new RegistrationRefusal("legacy-review-required");};
type LegacyClaim=(userId:string,organizationId:string)=>Promise<ClaimResult|null>;

/** Read only the expected unmanaged legacy table. Absence is normal; never
 * interpret a permission, query, schema or DDL failure as "no password". */
async function readLegacyRows(db:Pick<Tx,"$queryRaw"|"$executeRaw">,sqlite:boolean,lock=false):Promise<LegacySnapshot>{
 const present=sqlite
  ?await db.$queryRaw<{name:string;kind:string}[]>`SELECT name, type AS kind FROM sqlite_master WHERE name='LegacySetting'`
  :await db.$queryRaw<{name:string;kind:string}[]>`SELECT c.relname AS name, c.relkind::text AS kind FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname='LegacySetting'`;
 if(present.length===0)return {present:false,rows:[]};
 if(present.length!==1||present[0].kind!==(sqlite?"table":"r"))reviewRequired();
 // PostgreSQL: hold ONLY the legacy relation during this registration claim.
 // This excludes concurrent writes/DDL until the transaction commits/rolls
 // back. SQLite already owns its single-writer reservation before this probe.
 if(lock&&!sqlite)await db.$executeRaw`LOCK TABLE public."LegacySetting" IN ACCESS EXCLUSIVE MODE`;
 const rows=sqlite
  ?await db.$queryRaw<LegacyRow[]>`SELECT "key", "value" FROM "LegacySetting"`
  :await db.$queryRaw<LegacyRow[]>`SELECT "key", "value" FROM public."LegacySetting"`;
 if(rows.some(r=>typeof r.key!=="string"||!r.key||typeof r.value!=="string")||new Set(rows.map(r=>r.key)).size!==rows.length)reviewRequired();
 return {present:true,rows};
}

/** Status only; the register route never treats this unlocked hint as proof. */
export async function pendingLegacyRows():Promise<{hasPassword:boolean;total:number}>{
 return withCtxNull(async()=>{const {rows}=await readLegacyRows(rawDb,isLocalSqliteUrl(resolveDatabaseUrl()));return {hasPassword:rows.some(r=>r.key==="auth.password"),total:rows.length};});
}

type OrgModel={count(args:{where:{organizationId:string}}):Promise<number>};
/** The migration only assigned the ten pre-Stage-2 content models. No new
 * org-scoped model may be silently transferred or cascade-deleted. Check the
 * actual generated schema so a later relation cannot escape this guard. */
async function inspectBootstrapContent(tx:Tx):Promise<number>{
 let total=0;
 const modelNames=Prisma.dmmf.datamodel.models.filter(model=>model.fields.some(field=>field.name==="organizationId")).map(model=>model.name[0].toLowerCase()+model.name.slice(1));
 const delegates=tx as unknown as Record<string,OrgModel>;
 for(const name of modelNames){
   const count=await delegates[name].count({where:{organizationId:BOOTSTRAP_ORG_ID}});
   if(legacyModels.has(name))total+=count;
   else if(count!==0)reviewRequired(); // existing later-stage or membership ownership is ambiguous
 }
 return total;
}

/** This is the only registration admission. The lock is acquired BEFORE any
 * first-user, duplicate-email or password read. The callback's account, org,
 * membership, session and claim must all commit together. PostgreSQL uses a
 * reserved transaction lock for registration only; read committed gives the
 * next claimant a new snapshot after waiting. SQLite's zero-row first UPDATE
 * reserves its existing single-writer lock before a deferred read (no change
 * to a real User row, no unsafe process-local mutex and no schema changes). */
export async function withRegistrationAdmission<T>(email:string,legacyPassword:string|undefined,create:(tx:Tx,claim:LegacyClaim)=>Promise<T>):Promise<T>{
 const sqlite=isLocalSqliteUrl(resolveDatabaseUrl());
 const options={timeout:60_000,maxWait:15_000,...(!sqlite?{isolationLevel:"ReadCommitted" as Prisma.TransactionIsolationLevel}:{})};
 return withCtxNull(()=>rawDb.$transaction(async tx=>{
   if(sqlite)await tx.$executeRaw`UPDATE "User" SET id=id WHERE 1=0`;
   else await tx.$queryRaw<{held:number}[]>`SELECT 1::int AS held FROM pg_advisory_xact_lock(1229080915,1129070921)`;
   if(await tx.user.findUnique({where:{email},select:{id:true}}))throw new RegistrationRefusal("duplicate-email");
   const userCount=await tx.user.count();
   const legacy=await readLegacyRows(tx,sqlite,true);
   const bootstrap=await tx.organization.findUnique({where:{id:BOOTSTRAP_ORG_ID},select:{id:true}});
   // Fast path after a completed claim on an ordinary multi-user database.
   const legacyContent=userCount===0||bootstrap||legacy.rows.length?await inspectBootstrapContent(tx):0;
   const pending=legacy.rows.length>0||legacyContent>0;
   if(pending&&(userCount!==0||legacyContent>0&&!bootstrap))reviewRequired();
   if(pending){
     const hash=legacy.rows.find(r=>r.key==="auth.password");
     if(hash){
       if(!legacyPassword)throw new RegistrationRefusal("legacy-password-required");
       if(!hash.value||!await verifyPassword(legacyPassword,hash.value))throw new RegistrationRefusal("legacy-password-wrong");
     }
   }
   let used=false;
   const claim:LegacyClaim=async(userId,organizationId)=>{
     if(used)throw Error("Registration claim already consumed");used=true;
     if(!pending)return null;
     if(await tx.user.count()!==1||organizationId===BOOTSTRAP_ORG_ID)reviewRequired();
     const owner=await tx.membership.findFirst({where:{userId,organizationId,role:"owner"},select:{id:true}});
     if(!owner)reviewRequired();
     return transferLegacy(tx,legacy,userId,organizationId,sqlite);
   };
   const created=await create(tx,claim);
   if(!used)throw Error("Registration claim was not resolved");
   return created;
 },options));
}

async function transferLegacy(tx:Tx,legacy:LegacySnapshot,userId:string,organizationId:string,sqlite:boolean):Promise<ClaimResult>{
    const rows=legacy.rows;
    const map = new Map(rows.map((r) => [r.key, r.value]));
    const val = (k: string) => map.get(k) ?? "";

    const userSettings=new Map<string,string>();
    const setSetting=(key:string,value:string)=>{const prior=userSettings.get(key);if(prior!==undefined&&prior!==value)reviewRequired();userSettings.set(key,value);};

    // ---- secrets -> ProviderCredential ----
    const creds: { capability: string; provider: string; baseUrl?: string; apiKey: string }[] = [];
    const llmProvider = val("aiProvider") === "openai" ? "openai" : "zai";
    // Never silently discard an unexpected stored credential for a provider
    // whose legacy mapping did not have a vault-backed key.
    if(val("aiApiKey").trim()&&llmProvider==="zai")reviewRequired();
    if (val("aiApiKey").trim() && llmProvider !== "zai") {
      creds.push({
        capability: "chat",
        provider: llmProvider,
        baseUrl: val("aiBaseUrl").trim().replace(/\/+$/, ""),
        apiKey: val("aiApiKey").trim(),
      });
    }
    const ttsProvider =
      val("ttsProvider") === "openai" || val("ttsProvider") === "elevenlabs" ? val("ttsProvider") : "zai";
    if(val("ttsApiKey").trim()&&ttsProvider==="zai")reviewRequired();
    if (val("ttsApiKey").trim() && ttsProvider !== "zai") {
      creds.push({
        capability: "tts",
        provider: ttsProvider,
        baseUrl: val("ttsBaseUrl").trim().replace(/\/+$/, ""),
        apiKey: val("ttsApiKey").trim(),
      });
    }
    for (const blobKey of CAPABILITY_BLOB_KEYS) {
      const raw = map.get(blobKey);
      if (!raw) continue;
      // Preserve the source table on a malformed or unrepresentable blob.
      // No corrupt JSON, unexpected field or secret is silently dropped.
      let decoded:unknown;
      try{decoded=JSON.parse(raw);}catch{reviewRequired();}
      if(!decoded||typeof decoded!=="object"||Array.isArray(decoded)||Object.entries(decoded).some(([k,v])=>!["provider","model","visionModel","baseUrl","apiKey"].includes(k)||typeof v!=="string"))reviewRequired();
      const parsed=decoded as Record<string,string|undefined>;
      const capability=blobKey.split(".")[1];
      const provider=parsed.provider;
      if(parsed.apiKey?.trim()){
        if(!provider||provider==="zai")throw new RegistrationRefusal("legacy-review-required");
        creds.push({capability,provider,baseUrl:parsed.baseUrl?.trim()??"",apiKey:parsed.apiKey.trim()});
      }
      if(capability!=="chat"&&parsed.visionModel)reviewRequired();
      // Preserve the explicitly supplied non-secret base URL even for a
      // legacy SDK selection. This is not a new dispatch or default policy.
      setSetting(blobKey,JSON.stringify({provider:provider??"zai",model:parsed.model??"",...(capability==="chat"?{visionModel:parsed.visionModel??""}:{}),...(parsed.baseUrl!==undefined?{baseUrl:parsed.baseUrl}:{})}));
    }
    if (val("stock.pexelsKey").trim())
      creds.push({ capability: "stock", provider: "pexels", apiKey: val("stock.pexelsKey").trim() });
    if (val("stock.pixabayKey").trim())
      creds.push({ capability: "stock", provider: "pixabay", apiKey: val("stock.pixabayKey").trim() });

    // ---- per-user preferences (verbatim rows) ----
    const CONSUMED = new Set([
      "auth.password",
      "auth.enabled",
      "ytOAuthState",
      "ytClientId",
      "ytClientSecret",
      "ytRefreshToken",
      "ytChannelTitle",
      "ytChannelThumb",
      "aiApiKey",
      "ttsApiKey",
      "stock.pexelsKey",
      "stock.pixabayKey",
      // S25: the legacy custom-TTS preference rows — their only reader was
      // src/lib/ibismuh/tts.ts, buried with /api/settings/tts. Migrating
      // them would write UserSetting rows nobody reads. The API KEY half
      // above still migrates: providers/tts.ts reads the credential.
      "ttsProvider",
      "ttsBaseUrl",
      "ttsModel",
      "ttsVoice",
      ...CAPABILITY_BLOB_KEYS,
    ]);
    for (const [key, value] of map) {
      if (!CONSUMED.has(key)) setSetting(key,value);
    }

    // ---- YouTube OAuth client (owner continuity) + publish defaults ----
    if (val("ytClientId").trim()) setSetting("yt.clientId",val("ytClientId").trim());
    if (val("ytClientSecret").trim()) setSetting("yt.clientSecret",val("ytClientSecret").trim());
    if (val("ytPrivacyStatus").trim()) userSettings.set("ytPrivacyStatus",val("ytPrivacyStatus").trim());
    if (val("ytCategoryId").trim()) userSettings.set("ytCategoryId",val("ytCategoryId").trim());

    // ---- YouTube connection (refresh token encrypted; channel id unknown pre-consent) ----
    const refreshToken = val("ytRefreshToken").trim();
    const youtubeAccount = refreshToken
      ? {
          userId,
          channelId: "legacy", // replaced with the real id on the next reconnect
          channelTitle: val("ytChannelTitle") || null,
          channelThumb: val("ytChannelThumb") || null,
          refreshToken: encryptSecret(refreshToken),
          privacyStatus: val("ytPrivacyStatus") || "unlisted",
          categoryId: val("ytCategoryId") || "27",
        }
      : null;

    // A duplicated identical historical scalar/blob credential is safe to
    // deduplicate; conflicting bytes must not overwrite either old key.
    const byCredential=new Map<string,(typeof creds)[number]>();
    for(const c of creds){
      const identity=JSON.stringify([c.capability,c.provider]),prior=byCredential.get(identity);
      if(prior&&(prior.apiKey!==c.apiKey||(prior.baseUrl??"")!==(c.baseUrl??"")))reviewRequired();
      byCredential.set(identity,c);
    }

    // Later tenant hardening made the three nullable Video links composite
    // foreign keys (id, organizationId). PostgreSQL cannot update either
    // endpoint first with immediate FK checks. Preserve the exact links,
    // detach them ONLY within this transaction, then restore them once both
    // endpoints have moved. Never disable constraints. Later authored/take
    // references or already inconsistent cross-tenant edges require review.
    const videos=await tx.video.findMany({where:{organizationId:BOOTSTRAP_ORG_ID},select:{
      id:true,channelId:true,characterId:true,musicTrackId:true,
      authoredSlideRootId:true,authoredSlideParentId:true,authoredSlideCurrentRootId:true,authoredSlideDeckJson:true,currentLegacyNarrationTakeId:true,
      channel:{select:{organizationId:true}},character:{select:{organizationId:true}},musicTrack:{select:{organizationId:true}},
    }});
    if(videos.some(v=>v.authoredSlideRootId!==null||v.authoredSlideParentId!==null||v.authoredSlideCurrentRootId!==null||v.authoredSlideDeckJson!==null||v.currentLegacyNarrationTakeId!==null||
      v.channelId!==null&&v.channel?.organizationId!==BOOTSTRAP_ORG_ID||v.characterId!==null&&v.character?.organizationId!==BOOTSTRAP_ORG_ID||v.musicTrackId!==null&&v.musicTrack?.organizationId!==BOOTSTRAP_ORG_ID))reviewRequired();
    const crossVideo={OR:[
      {organizationId:BOOTSTRAP_ORG_ID,video:{is:{organizationId:{not:BOOTSTRAP_ORG_ID}}}},
      {organizationId:{not:BOOTSTRAP_ORG_ID},video:{is:{organizationId:BOOTSTRAP_ORG_ID}}},
    ]};
    if(await tx.activity.count({where:crossVideo})||await tx.scheduleSlot.count({where:crossVideo})||await tx.videoStat.count({where:crossVideo}))reviewRequired();
    if(await tx.activity.count({where:{organizationId:BOOTSTRAP_ORG_ID,userId:{not:null}}})||await tx.job.count({where:{organizationId:BOOTSTRAP_ORG_ID,userId:{not:null}}}))reviewRequired();
    const linked=videos.filter(v=>v.channelId!==null||v.characterId!==null||v.musicTrackId!==null);
    if(linked.length){
      const detached=await tx.video.updateMany({where:{organizationId:BOOTSTRAP_ORG_ID,OR:[{channelId:{not:null}},{characterId:{not:null}},{musicTrackId:{not:null}}]},data:{channelId:null,characterId:null,musicTrackId:null}});
      if(detached.count!==linked.length)reviewRequired();
    }

    // All these operations use the SAME interactive transaction as the
    // owner account, membership, session and password proof.
    let contentTransferred=0;
    for(const table of CONTENT_TABLES){
      const res=await (tx as unknown as Record<typeof table,{updateMany(a:{where:{organizationId:string};data:{organizationId:string}}):Promise<{count:number}>}>)[table].updateMany({where:{organizationId:BOOTSTRAP_ORG_ID},data:{organizationId}});
      contentTransferred+=res.count;
    }
    for(const {id,channelId,characterId,musicTrackId} of linked){
      const restored=await tx.video.updateMany({where:{id,organizationId},data:{channelId,characterId,musicTrackId}});
      if(restored.count!==1)reviewRequired();
    }
    for(const [key,value] of userSettings)await tx.userSetting.create({data:{userId,key,value}});
    for(const c of byCredential.values()){
      await tx.providerCredential.create({data:{userId,capability:c.capability,provider:c.provider,baseUrl:c.baseUrl??null,apiKey:encryptSecret(c.apiKey),revisionToken:randomUUID()}});
    }
    if(youtubeAccount)await tx.youTubeAccount.create({data:youtubeAccount});
    // Transactional DROP: if DDL is denied or has a dependent relation,
    // the entire account/claim rolls back. Do not catch or drop CASCADE.
    if(await inspectBootstrapContent(tx)!==0)reviewRequired();
    if(legacy.present){
      if(sqlite)await tx.$executeRaw`DROP TABLE "LegacySetting"`;
      else await tx.$executeRaw`DROP TABLE public."LegacySetting"`;
    }
    // Intentionally retain the inert bootstrap organization instead of
    // cascade-deleting a relation added by a later schema or recovery tool.
    return {claimed:true,rowsMigrated:rows.length,contentTransferred};
}
