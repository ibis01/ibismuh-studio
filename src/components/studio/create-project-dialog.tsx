"use client";

// create-project-dialog.tsx — the create flow: lane picker grid + brief form.
// Aspect choices respect lane.supportedAspects (slides is pinned 9:16).

import { useEffect, useMemo, useRef, useState, type SetStateAction } from "react";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { BarChart3, Clapperboard, FileText, PenTool, PersonStanding, Presentation } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { CreateProjectBody, ProjectState } from "@/lib/ibismuh/api-dto";
import { VOICES, voicesForLane, isLocalNarrationVoiceId, supportsLocalNarrationVoiceForLane } from "@/lib/ibismuh/studio-catalogs";
import { LANE_ORDER, LANE_REGISTRY, LANE_UI_META, type VideoType } from "@/lib/ibismuh/studio-lanes";
import {useDraftField,type Controller} from "@/components/ibismuh/personal-creation-draft-provider";
import {PrivateCreationDraftStatus} from "@/components/ibismuh/private-creation-draft-status";
import {blankStudioBrief,type StudioBriefInput} from "@/lib/ibismuh/common-creation-draft-contract";
import { ApiClientError, createProject } from "./api-client";

const ICON_BY_NAME: Record<string, LucideIcon> = {
  FileText,
  Clapperboard,
  PenTool,
  BarChart3,
  PersonStanding,
  Presentation,
};

const TONES = ["informative", "energetic", "calm", "cinematic"] as const;

const SCRIPT_PLACEHOLDER: Record<VideoType, string> = {
  classic: "Paste your full narration script…",
  story: "Leave empty and the AI planner drafts scenes",
  whiteboard: "Leave empty and the AI planner drafts scenes",
  graphics2d: "Leave empty and the AI planner drafts scenes",
  character: "Leave empty and the AI planner drafts scenes",
  slides: "Leave empty and the AI planner drafts scenes",
  advertisement: "The product brief goes in the Ad Studio — leave empty here",
  podcast: "The conversation brief goes in the Podcast Studio — leave empty here",
};

interface CreateProjectDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultLane: VideoType | null;
  onCreated: (state: ProjectState) => void;
  draftController:Controller<StudioBriefInput>;
}

export function CreateProjectDialog(props:CreateProjectDialogProps){
  const {open,onOpenChange,draftController}=props;
  if(!open)return null;
  if(!draftController.hydrated||draftController.phase==="loading")return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent><DialogHeader><DialogTitle>New project</DialogTitle><DialogDescription>Resume your private creation draft.</DialogDescription></DialogHeader><PrivateCreationDraftStatus controller={draftController} label="Private Studio creation draft"/></DialogContent></Dialog>;
  return <CreateProjectDialogBody key={draftController.generation} {...props}/>;
}
function CreateProjectDialogBody({open,onOpenChange,defaultLane,onCreated,draftController}:CreateProjectDialogProps){
  const fallbackLane=defaultLane??"classic";
  const seed=draftController.hasDraft?draftController.draft:{...blankStudioBrief(),lane:fallbackLane,aspect:LANE_REGISTRY[fallbackLane].supportedAspects[0] as StudioBriefInput["aspect"],voice:VOICES[0].id};
  const [brief,setBrief]=useDraftField(seed,next=>draftController.change(()=>next));
  const field=<K extends keyof StudioBriefInput>(key:K)=>(value:SetStateAction<StudioBriefInput[K]>)=>setBrief(old=>({...old,[key]:typeof value==="function"?(value as (v:StudioBriefInput[K])=>StudioBriefInput[K])(old[key]):value}));
  const {lane,title,titleTouched,topic,script,tone,aspect,voice,characterName,characterDescription}=brief;
  const setLane=field("lane"),setTitle=field("title"),setTitleTouched=field("titleTouched"),setTopic=field("topic"),setScript=field("script"),setTone=field("tone"),setVoice=field("voice"),setCharacterName=field("characterName"),setCharacterDescription=field("characterDescription");
  const setAspect=(a:string)=>field("aspect")(a as StudioBriefInput["aspect"]);
  const [submitting,setSubmitting]=useState(false);
  const alive=useRef(true);useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
  const draftBlocked=draftController.phase!=="saved";
  const contract=LANE_REGISTRY[lane],aspects=contract.supportedAspects;

  // default title: "<Lane title>: <topic trunc 24>" — DERIVED, never synced
  // into state: the input shows the untouched default until the user types.
  const defaultTitle = useMemo(() => {
    const t = topic.trim();
    if (!t) return "";
    return `${LANE_UI_META[lane].title}: ${t.slice(0, 24)}`;
  }, [topic, lane]);
  const titleValue = titleTouched ? title : defaultTitle;

  const submit = async () => {
    if (!topic.trim()) {
      toast.error("Topic is required", { description: "Describe what the video should say — the planner builds from it." });
      return;
    }
    const proof=draftBlocked?null:await draftController.verifyCurrent();
    if(!proof){toast.error("Review and save your draft first");return;}
    if(!alive.current||!draftController.isCurrent())return;
    setSubmitting(true);
    try {
      const body: CreateProjectBody = {
        lane,
        title: titleValue.trim() || defaultTitle || undefined,
        topic: topic.trim(),
        script: script.trim() || undefined,
        tone,
        aspect: (aspects.includes(aspect) ? aspect : aspects[0]) as "16:9" | "9:16" | "1:1",
        voice,
      };
      if (lane === "character") {
        if (characterName.trim()) body.characterName = characterName.trim();
        if (characterDescription.trim()) body.characterDescription = characterDescription.trim();
      }
      const state = await createProject(body,proof);
      if(!alive.current||!draftController.isCurrent())return;
      toast.success("Project created", { description: `${state.project.title} is ready in the ${LANE_UI_META[lane].title} lane.` });
      field("created")(true);
      onCreated(state);
      onOpenChange(false);
    } catch (err) {
      if (err instanceof ApiClientError) {
        toast.error(err.message, { description: err.detail });
      } else {
        toast.error("Create failed", { description: err instanceof Error ? err.message : "unknown error" });
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="studio-panel border-border max-w-2xl max-h-[90vh] overflow-y-auto studio-scroll">
        <DialogHeader>
          <DialogTitle>New project</DialogTitle>
          <DialogDescription>
            Pick a lane, write the brief — the lane planner turns it into a compiled plan you can preview and render.
          </DialogDescription>
        </DialogHeader>

        <PrivateCreationDraftStatus controller={draftController} label="Private Studio creation draft"/>
        {/* lane picker */}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Video lane">
          {LANE_ORDER.map((l) => {
            const meta = LANE_UI_META[l];
            const Icon = ICON_BY_NAME[meta.icon] ?? FileText;
            const selected = l === lane;
            return (
              <button
                key={l}
                type="button"
                role="radio"
                aria-checked={selected}
                className={`flex min-h-[72px] flex-col items-start gap-1 rounded-lg border p-3 text-left transition-colors ${
                  selected ? "border-primary/80 bg-primary/10" : "border-input bg-card/60 hover:border-primary"
                }`}
                onClick={() => {
                  setLane(l);
                  if (isLocalNarrationVoiceId(voice) && !supportsLocalNarrationVoiceForLane(l,voice)) setVoice(VOICES[0].id);
                  setAspect(LANE_REGISTRY[l].supportedAspects[0]);
                }}
              >
                <span className="flex items-center gap-1.5 text-[13px] font-medium text-zinc-100">
                  <Icon className="h-4 w-4 shrink-0" style={{ color: meta.accentHex }} aria-hidden />
                  {meta.title}
                </span>
                <span className="line-clamp-2 text-xs leading-snug text-zinc-500">{meta.desc}</span>
              </button>
            );
          })}
        </div>

        <div className="grid gap-3.5 pt-1">
          <div className="grid gap-1.5">
            <Label htmlFor="cp-title">Title</Label>
            <Input
              id="cp-title"
              value={titleValue}
              onChange={(e) => {
                setTitle(e.target.value);
                setTitleTouched(true);
              }}
              placeholder={defaultTitle || "Project title"}
              className="h-11 border-input bg-background/60"
            />
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="cp-topic">Topic — required</Label>
            <Textarea
              id="cp-topic"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="What should this video say? One or two sentences."
              rows={2}
              className="border-input bg-background/60 resize-none"
            />
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="cp-script">Script — optional</Label>
            <Textarea
              id="cp-script"
              value={script}
              onChange={(e) => setScript(e.target.value)}
              placeholder={SCRIPT_PLACEHOLDER[lane]}
              rows={4}
              className="border-input bg-background/60 resize-none"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="grid gap-1.5">
              <Label htmlFor="cp-tone">Tone</Label>
              <Select value={tone} onValueChange={setTone}>
                <SelectTrigger id="cp-tone" className="h-11 border-input bg-background/60" aria-label="Tone">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TONES.map((t) => (
                    <SelectItem key={t} value={t}>
                      {t}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid gap-1.5">
              <Label htmlFor="cp-voice">Voice</Label>
              <Select value={voice} onValueChange={setVoice}>
                <SelectTrigger id="cp-voice" className="h-11 border-input bg-background/60" aria-label="Voice">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {voicesForLane(lane).map((v) => (
                    <SelectItem key={v.id} value={v.id}>
                      {v.label} — {v.desc}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid gap-1.5">
              <Label>Aspect</Label>
              <RadioGroup value={aspect} onValueChange={setAspect} className="flex flex-row gap-2" aria-label="Aspect ratio">
                {aspects.map((a) => (
                  <label
                    key={a}
                    className={`flex min-h-11 cursor-pointer items-center gap-1.5 rounded-md border px-2.5 text-xs ${
                      aspect === a ? "border-primary/80 bg-primary/10 text-primary" : "border-input text-zinc-400"
                    }`}
                  >
                    <RadioGroupItem value={a} className="sr-only" />
                    {a}
                    {lane === "slides" && <span className="text-xs text-zinc-500">pinned</span>}
                  </label>
                ))}
              </RadioGroup>
              {lane === "slides" && (
                <p className="text-xs text-zinc-500">The keynote deck geometry is pinned to 9:16 — vertical video only.</p>
              )}
            </div>
          </div>

          {lane === "character" && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="cp-char-name">Character name</Label>
                <Input
                  id="cp-char-name"
                  value={characterName}
                  onChange={(e) => setCharacterName(e.target.value)}
                  placeholder="e.g. Nova the guide"
                  className="h-11 border-input bg-background/60"
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="cp-char-desc">Character description</Label>
                <Input
                  id="cp-char-desc"
                  value={characterDescription}
                  onChange={(e) => setCharacterDescription(e.target.value)}
                  placeholder="Include 'rigged' to attach the native rig channel"
                  className="h-11 border-input bg-background/60"
                />
              </div>
              <p className="text-xs text-zinc-500 sm:col-span-2">
                The native rig channel performs scenes pose-by-pose only when a valid rig is attached; otherwise storyboard art
                carries each scene (declared per scene, never silent).
              </p>
            </div>
          )}
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" className="h-11 border-input" onClick={() => onOpenChange(false)} disabled={submitting}>
            Cancel
          </Button>
          <Button
            className="h-11 bg-primary text-primary-foreground hover:bg-primary/90 font-semibold"
            onClick={() => void submit()}
            disabled={submitting||draftBlocked}
          >
            {submitting && <Loader2 className="h-4 w-4 mr-1.5 animate-spin" aria-hidden />}
            Create project
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
