// Stage A read authority only. No existing audio path uses this resolver yet.
import { db } from "./tenant-db";
import { assertCtx } from "./tenant";
import { parseLegacyNarrationTake } from "./legacy-narration-take-contract";

export async function resolveLegacyNarrationTake(videoId:string,expectedSourceSha256?:string){
 const ctx=assertCtx("resolveLegacyNarrationTake");
 const video=await db.video.findUnique({where:{id:videoId,organizationId:ctx.organizationId},select:{id:true,organizationId:true,currentLegacyNarrationTakeId:true}});
 if(!video)return {kind:"not-found" as const};
 if(!video.currentLegacyNarrationTakeId)return {kind:"historical-fixed-keys" as const};
 const take=await db.legacyNarrationTake.findFirst({where:{id:video.currentLegacyNarrationTakeId,videoId:video.id,organizationId:ctx.organizationId}});
 if(!take)throw Error("Bound legacy take not found; never fall back to fixed keys");
 if(!expectedSourceSha256||take.sourceSha256!==expectedSourceSha256)throw Error("Legacy take source is absent or stale; never fall back to fixed keys");
 const m=parseLegacyNarrationTake(take.manifestJson,take.manifestSha256);
 if(m.takeId!==take.id||m.videoId!==take.videoId||m.organizationId!==take.organizationId||m.sourceSha256!==take.sourceSha256||m.parentTakeId!==take.parentTakeId||m.jobId!==take.jobId||m.createdBy!==take.createdBy)throw Error("Legacy take row identity differs from immutable manifest");
 // Metadata-only verification. Stage B verifies actual bytes, Stage C reads
 // the verified payload; this result is not a claim that storage is healthy.
 return {kind:"immutable-metadata" as const,manifestSha256:take.manifestSha256,manifest:m};
}
