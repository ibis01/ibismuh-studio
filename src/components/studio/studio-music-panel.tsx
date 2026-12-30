"use client";

import { useEffect, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2, Music2, Volume2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CUE_MOODS, CUE_ENERGIES } from "@/lib/ibismuh/studio-music-cues";
import { STUDIO_MUSIC_OFF, SPEECH_FIRST_MIX_RECIPE, type StudioMusicControls, type StudioMusicState, type StudioMusicTrack } from "@/lib/ibismuh/studio-music-contract";
import { ApiClientError, approveStudioMusic, auditionStudioMusic } from "./api-client";

export const studioMusicQueryKey = (projectId: string) => ["studio-music", projectId] as const;
export const studioMusicSaveKey = (projectId: string) => ["studio-music-save", projectId] as const;
const inputClass = "min-h-11 w-full rounded border border-input bg-background px-2 text-zinc-200";

function controlsFrom(state: StudioMusicState): StudioMusicControls {
  const { mode, trackId, cues, volume, fadeInSec, fadeOutSec, duckIntensity, mixRecipe } = state.selection;
  return { mode, trackId, ...(mode === "cues" ? { cues } : {}), volume, fadeInSec, fadeOutSec, duckIntensity, ...(mixRecipe?{mixRecipe}:{}) };
}

/** Explicit user gesture fetches audio; native controls never auto-play.
 * Parent keys this component by approved fingerprint and unmounts it while
 * approval is stale or an active render is running. */
function MixAudition({ projectId, fingerprint, windows = [] }: { projectId: string; fingerprint: string; windows?: number[] }) {
  const [startSec,setStartSec] = useState(0);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const controllerRef = useRef<AbortController | null>(null);
  const urlRef = useRef<string | null>(null);
  useEffect(() => () => {
    controllerRef.current?.abort();
    controllerRef.current = null;
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = null;
  }, []);
  async function loadAudition() {
    controllerRef.current?.abort();
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = null;
    setAudioUrl(null);
    setMessage(null);
    const controller = new AbortController();
    controllerRef.current = controller;
    setBusy(true);
    try {
      const blob = await auditionStudioMusic(projectId, fingerprint, controller.signal, startSec);
      if (controller.signal.aborted || controllerRef.current !== controller) return;
      const url = URL.createObjectURL(blob);
      urlRef.current = url;
      setAudioUrl(url);
    } catch (err) {
      if (!controller.signal.aborted && controllerRef.current === controller) setMessage(err instanceof Error ? err.message : "Could not prepare music audition");
    } finally {
      if (controllerRef.current === controller) {
        controllerRef.current = null;
        setBusy(false);
      }
    }
  }
  return <div className="grid min-w-0 max-w-full grid-cols-[minmax(0,1fr)] gap-2 rounded border border-border p-3">
    {windows.length > 0 && <label className="grid gap-1 text-xs">Audition window<select aria-label="Music audition window" className={inputClass} disabled={busy} value={startSec} onChange={e => { setStartSec(Number(e.target.value)); setAudioUrl(null); if(urlRef.current) URL.revokeObjectURL(urlRef.current); urlRef.current=null; }}><option value={0}>Beginning</option>{windows.map(t=><option key={t} value={t}>Transition at {(t+1).toFixed(1)}s</option>)}</select></label>}
    <Button variant="outline" className="h-11 w-fit gap-2" disabled={busy} onClick={() => void loadAudition()} aria-label="Audition approved narration and background music">
      {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Volume2 className="h-4 w-4" aria-hidden />}
      {busy ? "Preparing mix…" : "Audition approved mix"}
    </Button>
    <p className="text-xs text-zinc-400">Up to 20 seconds of the approved, fully normalized mix. Use Play to listen.</p>
    {busy && <p role="status" className="text-xs text-zinc-400">Preparing the audio may take a moment.</p>}
    {audioUrl && <audio controls preload="metadata" src={audioUrl} className="w-full min-w-0 max-w-full" aria-label="Approved music and narration audition" />}
    {message && <p role="alert" className="text-xs text-red-300">{message}</p>}
  </div>;
}

function TrackDetails({ track }: { track: StudioMusicTrack }) {
  return <span className="grid min-w-0 gap-1 break-words">
    <strong className="text-sm text-zinc-200">{track.name}</strong>
    <span className="text-xs text-zinc-400">{Math.round(track.durationSec)}s · {track.genre || "Genre unspecified"}{track.moods.length > 0 ? ` · ${track.moods.join(", ")}` : ""}</span>
    <span className="text-xs text-emerald-300">Rights: {track.licenseType}</span>
    {track.attributionText && <span className="text-xs text-zinc-400">Credit: {track.attributionText}</span>}
    {track.reasons.length > 0 && <span className="text-xs text-zinc-400">Why suggested: {track.reasons.join(" · ")}</span>}
  </span>;
}

interface StudioMusicPanelProps {
  projectId: string;
  state: StudioMusicState | undefined;
  loading: boolean;
  error: boolean;
  disabled: boolean;
  reload: () => void;
  classicSingleBed?: boolean;
}

export function StudioMusicPanel({ projectId, state, loading, error, disabled, reload, classicSingleBed=false }: StudioMusicPanelProps) {
  const queryClient = useQueryClient();
  // Draft is local until an explicit save. No auto-selected recommendation,
  // approval or music on initial load or when the user opens this card.
  const [draft, setDraft] = useState<StudioMusicControls | null>(null);
  const save = useMutation({
    mutationKey: studioMusicSaveKey(projectId),
    mutationFn: (controls: StudioMusicControls) => approveStudioMusic(projectId, controls),
    onSuccess: (next) => {
      queryClient.setQueryData(studioMusicQueryKey(projectId), next);
      setDraft(null);
      toast.success(next.selection.mode === "off" ? "Background music turned off" : "Background music approved");
      void queryClient.invalidateQueries({ queryKey: ["project", projectId] });
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Music approval failed", { description: err instanceof ApiClientError ? err.detail : undefined });
      void queryClient.invalidateQueries({ queryKey: studioMusicQueryKey(projectId) });
    },
  });
  const { fingerprint: _offFingerprint, ...off } = STUDIO_MUSIC_OFF;
  const saved = state ? controlsFrom(state) : off;
  const value = draft ?? saved;
  const selected = state?.tracks.find((t) => t.id === value.trackId);
  const locked = disabled || save.isPending;
  const canTrack = Boolean(state?.policyAllowsMusic && state.narrationReady);
  const update = (patch: Partial<StudioMusicControls>) => setDraft({ ...value, ...patch });
  const regions = state?.regions ?? [];
  const cueReady = !classicSingleBed && regions.length >= 2 && state?.tracks.length;
  const setCueCount = (count: number) => {
    const cues = Array.from({length: count},(_,i)=>({
      firstBeatId: regions[Math.floor(i*regions.length/count)].beatId,
      trackId: "", volume: 0.25, mood: "calm", energy: "low" as const,
    }));
    setDraft({...value, mode:"cues",trackId:null,cues,volume:1,mixRecipe:undefined});
  };
  const changeCue = (index:number, patch:Partial<NonNullable<StudioMusicControls["cues"]>[number]>) => update({cues:value.cues?.map((c,i)=>i===index?{...c,...patch}:c)});
  const cueValid = !!value.cues?.every((c,i,all)=> {
    const regionIndex=regions.findIndex(r=>r.beatId===c.firstBeatId);
    const nextIndex=i+1<all.length?regions.findIndex(r=>r.beatId===all[i+1].firstBeatId):regions.length;
    const span=regionIndex>=0&&nextIndex>regionIndex?regions[nextIndex-1].endSample-regions[regionIndex].startSample:0;
    return span>=96000 && (state?.tracks.find(t=>t.id===c.trackId)?.durationSec ?? 0)*48000 >= span+(i+1<all.length?24000:0);
  });
  const dirty = JSON.stringify(value) !== JSON.stringify(saved);
  return <Card className="studio-panel min-w-0 max-w-full border-border gap-3 py-4">
    <CardHeader className="px-4 pb-0 sm:px-5">
      <CardTitle className="flex items-center gap-2 text-sm text-zinc-200"><Music2 className="h-4 w-4 text-primary" aria-hidden />Background music — optional</CardTitle>
    </CardHeader>
    <CardContent className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 px-4 text-sm text-zinc-200 sm:px-5">
      {loading && <p role="status" className="text-xs text-zinc-400">Loading saved audio approval…</p>}
      {error && <div className="grid gap-2"><p role="alert" className="text-xs text-amber-300">Could not verify background music settings.</p><Button variant="outline" onClick={reload} className="h-11 w-fit">Reload music settings</Button></div>}
      {state && !error && <>
        <p className="text-xs text-zinc-400">Narration remains the lead. Music is off until you choose a verified library track and explicitly approve it.</p>
        <p className="rounded-md border border-border bg-background/40 p-2.5 text-xs" aria-live="polite">Saved: {state.selection.mode === "off" ? "Off — narration only" : state.stale ? "Stale — approve again or turn off" : state.selection.mode === "cues" ? `Approved — ${state.selection.cues?.length ?? 0} music cues` : `Approved — ${state.tracks.find((t) => t.id === state.selection.trackId)?.name ?? "saved track"}`}</p>
        {state.selection.mixRecipe===SPEECH_FIRST_MIX_RECIPE&&<p className="text-xs text-zinc-300">Saved mix recipe: Speech-first leveling (v1).</p>}
        {state.stale && <p role="alert" className="text-xs text-amber-300">The saved music approval is no longer valid for this plan, narration, policy or track. Review and approve again, or turn it off before rendering.</p>}
        {!state.policyAllowsMusic && <p role="status" className="rounded border border-input px-3 py-2 text-xs text-amber-300">Background music is disabled by this project&apos;s content policy. Narration-only remains available.</p>}
        {state.policyAllowsMusic && !state.narrationReady && <p role="status" className="text-xs text-zinc-400">Generate measured narration first to approve a music track.</p>}
        <fieldset disabled={locked} className="m-0 grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2 border-0 p-0 disabled:opacity-65">
          <legend className="mb-2 text-xs font-medium text-zinc-400">Choose audio mode</legend>
          <label className="flex min-h-11 items-center gap-2 rounded border border-input px-3 py-2">
            <input type="radio" name={`music-mode-${projectId}`} checked={value.mode === "off"} onChange={() => setDraft(off)} className="accent-primary" />
            <span>Off — narration only</span>
          </label>
          {canTrack && <>
            <p className="text-xs text-zinc-400">{classicSingleBed ? "Choose one rights-verified Studio V3 original track for this measured narration. Music is optional." : "Verified tracks, ranked by suitability for this story."}</p>
            {state.tracks.length === 0 ? <p className="text-xs text-zinc-400">No rights-verified tracks are available. You can continue without music or open the <a href="/#/music" target="_blank" rel="noreferrer" className="text-primary underline underline-offset-2">Music Library</a> in a new tab to manage tracks.</p> : <div className="studio-scroll grid gap-2 overflow-y-auto max-h-80" aria-label="Ranked music tracks">
              {state.tracks.map((track) => <label key={track.id} className={`flex min-h-11 cursor-pointer items-start gap-2 rounded border p-3 ${value.mode === "track" && value.trackId === track.id ? "border-primary bg-primary/10" : "border-border bg-background/40"}`}>
                <input type="radio" name={`music-mode-${projectId}`} checked={value.mode === "track" && value.trackId === track.id} onChange={() => update({ mode: "track", trackId: track.id, cues: undefined, volume: value.mode==="cues"?0.25:value.volume })} className="mt-1 accent-primary" aria-label={`Select music track ${track.name}`} />
                <TrackDetails track={track} />
              </label>)}
            </div>}
            {!!cueReady && <label className="flex min-h-11 items-center gap-2 rounded border border-input px-3 py-2"><input type="radio" name={`music-mode-${projectId}`} checked={value.mode==="cues"} onChange={()=>setCueCount(Math.min(2,regions.length))} className="accent-primary" />Scene-group soundtrack (2–3 cues)</label>}
            {!classicSingleBed && value.mode==="cues" && <div className="grid gap-2 rounded border border-border p-3">
              <label className="grid gap-1 text-xs">Cue count<select aria-label="Music cue count" className={inputClass} value={value.cues?.length ?? 2} onChange={e=>setCueCount(Number(e.target.value))}><option value={2}>2 cues</option>{regions.length>=3&&<option value={3}>3 cues</option>}</select></label>
              <p className="text-xs text-zinc-400">Choose measured scene groups and verified sources. Every transition has a 0.5s equal-power crossfade. Sources must cover the whole cue without looping.</p>
              {value.cues?.map((c,i)=><div key={i} className="grid min-w-0 gap-2 rounded border border-input p-2">
                <strong className="text-xs">Cue {i+1}</strong>
                <label className="grid min-w-0 gap-1 text-xs">Starts at scene<select aria-label={`Cue ${i+1} start scene`} className={inputClass} disabled={i===0} value={c.firstBeatId} onChange={e=>changeCue(i,{firstBeatId:e.target.value})}>{regions.map((r,j)=><option key={r.beatId} value={r.beatId}>Scene {j+1} · {(r.startSample/48000).toFixed(1)}s · {r.label}</option>)}</select></label>
                <label className="grid gap-1 text-xs">Mood<select aria-label={`Cue ${i+1} mood`} className={inputClass} value={c.mood} onChange={e=>changeCue(i,{mood:e.target.value})}>{CUE_MOODS.map(m=><option key={m}>{m}</option>)}</select></label>
                <label className="grid gap-1 text-xs">Desired energy<select aria-label={`Cue ${i+1} energy`} className={inputClass} value={c.energy} onChange={e=>changeCue(i,{energy:e.target.value as typeof c.energy})}>{CUE_ENERGIES.map(m=><option key={m}>{m}</option>)}</select></label>
                <label className="grid min-w-0 gap-1 text-xs">Verified music source<select aria-label={`Cue ${i+1} track`} className={inputClass} value={c.trackId} onChange={e=>changeCue(i,{trackId:e.target.value})}><option value="">Select a source</option>{[...state.tracks].sort((a,b)=>Number(b.moods.includes(c.mood))-Number(a.moods.includes(c.mood))).map(t=><option key={t.id} value={t.id}>{t.name} · {Math.round(t.durationSec)}s{t.moods.includes(c.mood)?" · mood match":""}</option>)}</select></label>
                <p className="text-xs text-zinc-400">Mood tags guide ordering; energy is your intent, not a measured track rating.</p>
                <label className="grid gap-1 text-xs">Cue volume · {Math.round(c.volume*100)}%<input aria-label={`Cue ${i+1} volume`} type="range" min="0.01" max="1" step="0.01" className="min-h-11 w-full accent-primary" value={c.volume} onChange={e=>changeCue(i,{volume:Number(e.target.value)})}/></label>
              </div>)}
              {!cueValid&&<p className="text-xs text-amber-300">Choose distinct ordered scene groups at least 2s long and sources long enough for each group plus its transition.</p>}
            </div>}
            {((value.mode === "track" && selected)||(!classicSingleBed&&value.mode==="cues")) && <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 rounded border border-border p-3 sm:grid-cols-2">
              {value.mode==="track"&&<label className="grid min-w-0 gap-1 text-xs text-zinc-300">Music volume · {Math.round(value.volume * 100)}%
                <input aria-label="Music volume" type="range" min="0.01" max="1" step="0.01" value={value.volume} onChange={(e) => update({ volume: Number(e.target.value) })} className="min-h-11 w-full accent-primary" />
              </label>}
              <label className="grid min-w-0 gap-1 text-xs text-zinc-300">Ducking under narration
                <select aria-label="Music ducking under narration" value={value.duckIntensity} onChange={(e) => update({ duckIntensity: e.target.value as StudioMusicControls["duckIntensity"], ...(e.target.value==="off"?{mixRecipe:undefined}:{}) })} className={inputClass}>
                  <option value="off">Off (constant level)</option><option value="subtle">Subtle</option><option value="standard">Standard</option><option value="strong">Strong</option>
                </select>
              </label>
              {!classicSingleBed&&value.mode==="track"&&value.duckIntensity!=="off"&&<label className="grid min-w-0 gap-1 text-xs text-zinc-300">Voice balance
                <select aria-label="Voice balance recipe" value={value.mixRecipe??"legacy"} onChange={e=>update({mixRecipe:e.target.value===SPEECH_FIRST_MIX_RECIPE?SPEECH_FIRST_MIX_RECIPE:undefined})} className={inputClass}>
                  <option value="legacy">Existing mix</option><option value={SPEECH_FIRST_MIX_RECIPE}>Speech-first leveling</option>
                </select>
                <span className="text-xs text-zinc-500">Speech-first levels measured narration before ducking. Review and approve explicitly; existing mixes stay unchanged.</span>
              </label>}
              <label className="grid min-w-0 gap-1 text-xs text-zinc-300">Fade in (seconds)
                <input aria-label="Music fade in seconds" type="range" min="0" max="10" step="0.5" value={value.fadeInSec} onChange={(e) => update({ fadeInSec: Number(e.target.value) })} className="min-h-11 w-full accent-primary" />{value.fadeInSec}s
              </label>
              <label className="grid min-w-0 gap-1 text-xs text-zinc-300">Fade out (seconds)
                <input aria-label="Music fade out seconds" type="range" min="0" max="10" step="0.5" value={value.fadeOutSec} onChange={(e) => update({ fadeOutSec: Number(e.target.value) })} className="min-h-11 w-full accent-primary" />{value.fadeOutSec}s
              </label>
            </div>}
          </>}
          {dirty && <p role="status" className="text-xs text-amber-300">Unsaved changes will not affect the render until approved.</p>}
          <div className="flex flex-wrap gap-2">
            <Button aria-label="Save music approval" className="h-11 bg-primary font-semibold text-primary-foreground hover:bg-primary/90" disabled={locked || (!dirty && !state.stale) || (value.mode === "track" && (!canTrack || !selected)) || (value.mode==="cues"&&(classicSingleBed||!canTrack||!cueValid))} onClick={() => save.mutate(value)}>
              {save.isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden />}{value.mode === "off" ? "Save narration only" : "Approve music selection"}
            </Button>
            {dirty && <Button variant="outline" className="h-11" onClick={() => setDraft(null)}>Discard changes</Button>}
          </div>
        </fieldset>
        {(state.selection.mode !== "off" && state.selection.fingerprint && !state.stale && canTrack && !locked && !dirty) && <MixAudition key={`${projectId}:${state.selection.fingerprint}`} projectId={projectId} fingerprint={state.selection.fingerprint} windows={state.selection.cues?.slice(1).map(c=>Math.max(0,(regions.find(r=>r.beatId===c.firstBeatId)?.startSample??0)/48000-1)).filter(t=>t>0)} />}
        {locked && <p className="text-xs text-zinc-500">Music settings are locked while the render or preparation action is active.</p>}
      </>}
    </CardContent>
  </Card>;
}
