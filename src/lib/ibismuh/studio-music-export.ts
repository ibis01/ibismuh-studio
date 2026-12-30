// Actual delivery credits describe the immutable ready artifact, never a
// draft selection or a currently disabled voice. Legacy off Classic manifests
// retain their existing shape. No current-rights lookup rewrites history.
import type { RenderJob } from "@prisma/client";
import { supportsStudioMusicControls } from "./studio-catalogs";
import { ORIGINAL_MUSIC_VERSION_V3 } from "./original-music-recipe";
import { parseApprovedMusic } from "./studio-music";

type Delivered = Pick<RenderJob,"id"|"outputSha256"|"planFingerprint"|"musicMixJson"|"musicMixFingerprint">;
export function shouldLoadDeliveredMusic(lane:string):boolean{return lane==="story"||lane==="classic";}
export function buildDeliveredMusicManifest(lane:string,voice:string,delivered:Delivered|null){
    const classic=lane==="classic",historicalClassic=classic&&!!delivered&&(delivered.musicMixJson!==null||delivered.musicMixFingerprint!==null);
    if(!supportsStudioMusicControls(lane,voice)&&!historicalClassic)return {};
    const approvedMusic=parseApprovedMusic(delivered?.musicMixJson);
    // Keep Story's historical V1/V2 validation exactly as before.
    if(approvedMusic&&approvedMusic.fingerprint!==delivered?.musicMixFingerprint)throw new Error("stored artifact music receipt is invalid");
    if(classic&&((approvedMusic?.fingerprint??null)!==(delivered?.musicMixFingerprint??null)||approvedMusic&&(approvedMusic.mode!=="track"||approvedMusic.originalVersion!==ORIGINAL_MUSIC_VERSION_V3||approvedMusic.mixRecipe!==undefined)))
      throw new Error("stored Classic artifact music receipt is invalid");
    return {deliveredMusic:delivered?{jobId:delivered.id,artifactSha256:delivered.outputSha256,planFingerprint:delivered.planFingerprint,mode:approvedMusic?.mode??"off",
      ...(approvedMusic?{mixFingerprint:approvedMusic.fingerprint,trackName:approvedMusic.trackName,
        ...(approvedMusic.mode==="cues"?{cues:approvedMusic.compiledCues,tracks:approvedMusic.trackReceipts}:{trackHash:approvedMusic.trackHash,licenseType:approvedMusic.licenseType,licenseUrl:approvedMusic.licenseUrl,attributionText:approvedMusic.attributionText,
           ...(classic?{composerVersion:approvedMusic.originalVersion}:{})}),
        ...(approvedMusic.mixRecipe?{mixRecipe:approvedMusic.mixRecipe}:{}),volume:approvedMusic.volume,fadeInSec:approvedMusic.fadeInSec,fadeOutSec:approvedMusic.fadeOutSec,duckIntensity:approvedMusic.duckIntensity,narrationHash:approvedMusic.narrationHash,durationMs:approvedMusic.durationMs}:{})}:null};
}
