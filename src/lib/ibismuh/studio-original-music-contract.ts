export { ORIGINAL_MUSIC_MOODS, ORIGINAL_MUSIC_ENERGIES, defaultOriginalMusicEnergy, parseOriginalMusicControls, buildOriginalMusicRecipe } from "./original-music-recipe";
export type { OriginalMusicControls, OriginalMusicMood, OriginalMusicEnergy, OriginalMusicRecipe } from "./original-music-recipe";
import type { OriginalMusicControls } from "./original-music-recipe";
export interface OriginalMusicRequestDTO {
  jobId:string;
  status:"queued"|"running"|"ready"|"approved"|"cancelled"|"failed";
  controls:OriginalMusicControls;
  recipeFingerprint:string;
  progress:number|null;
  trackId:string|null;
  storageFingerprint:string|null;
  durationSec:number|null;
  integratedLufs:number|null;
  truePeakDbtp:number|null;
  auditionUrl:string|null;
  error:string|null;
}
