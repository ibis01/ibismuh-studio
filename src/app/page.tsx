"use client";

import { useEffect, useState, type ComponentType } from "react";
import dynamic from "next/dynamic";
import {
  useAppStore,
  restoreViewFromHash,
  viewToHash,
  isWorkspaceArea,
  type ViewId,
} from "@/lib/store";
import {
  AppSidebar,
  MOBILE_NAV_ITEMS,
  NAV_ITEMS,
  activeNavId,
} from "@/components/ibismuh/app-sidebar";
import { AuthGate } from "@/components/ibismuh/auth-gate";
import { PersonalCreationDraftProvider } from "@/components/ibismuh/personal-creation-draft-provider";
import { DashboardView } from "@/components/ibismuh/views/dashboard-view";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetTrigger,
  SheetTitle,
} from "@/components/ui/sheet";
import { Loader2, Menu, Search } from "lucide-react";
import { IbismuhLogo, IbismuhWordmark } from "@/components/ibismuh/logo";
import { CommandPalette } from "@/components/ibismuh/command-palette";

// Code splitting (boot-payload fix, 2026-11): statically importing every
// view forced every phone to download the whole studio (~10 MB gz in dev)
// before the AuthGate could resolve, leaving the splash on screen for
// minutes on a slow link. The dashboard — the landing view — stays eager;
// every other view streams in on first visit and is cached afterwards.
function ViewFallback() {
  return (
    <div
      className="min-h-[50vh] flex items-center justify-center"
      role="status"
      aria-label="Loading view"
    >
      <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
    </div>
  );
}

const lazyView = (loader: () => Promise<{ default: ComponentType }>) =>
  dynamic(loader, { ssr: false, loading: () => <ViewFallback /> });

// Every view file uses a named export (no `default`), so the loader must
// unwrap the named export into the `{ default: Component }` shape that
// next/dynamic expects — otherwise React.lazy receives the bare module
// namespace and throws "Lazy element type must resolve to a class or
// function" the first time the view is visited.
const AnalyticsView = lazyView(
  () =>
    import("@/components/ibismuh/views/analytics-view").then((m) => ({
      default: m.AnalyticsView,
    })),
);
const ResearchView = lazyView(
  () =>
    import("@/components/ibismuh/views/research-view").then((m) => ({
      default: m.ResearchView,
    })),
);
const CreateView = lazyView(
  () =>
    import("@/components/ibismuh/views/create-view").then((m) => ({
      default: m.CreateView,
    })),
);
const LibraryView = lazyView(
  () =>
    import("@/components/ibismuh/views/library-view").then((m) => ({
      default: m.LibraryView,
    })),
);
const CastView = lazyView(
  () =>
    import("@/components/ibismuh/views/cast-view").then((m) => ({
      default: m.CastView,
    })),
);
const WorldView = lazyView(
  () =>
    import("@/components/ibismuh/views/world-view").then((m) => ({
      default: m.WorldView,
    })),
);
const VoiceView = lazyView(
  () =>
    import("@/components/ibismuh/views/voice-view").then((m) => ({
      default: m.VoiceView,
    })),
);
const MusicView = lazyView(
  () =>
    import("@/components/ibismuh/views/music-view").then((m) => ({
      default: m.MusicView,
    })),
);
const CalendarView = lazyView(
  () =>
    import("@/components/ibismuh/views/calendar-view").then((m) => ({
      default: m.CalendarView,
    })),
);
const ChannelsView = lazyView(
  () =>
    import("@/components/ibismuh/views/channels-view").then((m) => ({
      default: m.ChannelsView,
    })),
);
const SettingsView = lazyView(
  () =>
    import("@/components/ibismuh/views/settings-view").then((m) => ({
      default: m.SettingsView,
    })),
);
const WorkspaceView: ComponentType<{ area: ViewId }> = dynamic(
  () =>
    import("@/components/ibismuh/views/workspace-view").then((m) => ({
      default: m.WorkspaceView,
    })),
  { ssr: false, loading: () => <ViewFallback /> }
);

// UI/UX plan §5 — ONE navigation map. The sidebar lists every destination
// DIRECTLY (the 2026-11 law), so the B1 hub strips (HubTabs) are retired:
// no page renders a second navigation row anymore. The legacy hub ViewIds
// ("assets"/"insights") stay in the store's type only to normalize old deep
// links at the door (setView + restoreViewFromHash map them to their first
// destination); the VIEW_META entries below remain only because the record
// covers every ViewId — those two are unreachable aliases now.

const VIEW_META: Record<ViewId, { kicker: string; title: string; subtitle: string }> = {
  dashboard: {
    kicker: "Studio",
    title: "Home",
    subtitle: "Your studio at a glance",
  },
  assets: {
    kicker: "Studio",
    title: "Cast",
    subtitle: "Recurring characters with locked-in visual identity",
  },
  insights: {
    kicker: "Insights",
    title: "Analytics",
    subtitle: "Real YouTube performance feeding the Topic Radar",
  },
  analytics: {
    kicker: "Insights",
    title: "Analytics",
    subtitle: "Real YouTube performance feeding the Topic Radar",
  },
  research: {
    kicker: "Insights",
    title: "Topic Radar",
    subtitle: "AI keyword research — find what to make next",
  },
  create: {
    kicker: "Production",
    title: "New Project",
    subtitle: "Brief in — directed production out",
  },
  library: {
    kicker: "Production",
    title: "Projects",
    subtitle: "Every project in your studio — click to open",
  },
  workspace: {
    kicker: "Production",
    title: "Workspace",
    subtitle: "Direct the production — scene by scene, stage by stage",
  },
  // 2026-11 law — the five workspace areas are first-class pages with bold
  // headers of their own ("every feature must have its page").
  director: {
    kicker: "Production",
    title: "Director",
    subtitle: "The brief, script beats and emotional pacing — the story takes shape here",
  },
  storyboard: {
    kicker: "Production",
    title: "Storyboard",
    subtitle: "Every scene's frame — generate, review and re-roll the shots",
  },
  canvas: {
    kicker: "Production",
    title: "Canvas",
    subtitle: "Scene-by-scene editing — repaint, re-voice and refine each shot",
  },
  timeline: {
    kicker: "Production",
    title: "Timeline Studio",
    subtitle: "Assemble the cut — lanes, live preview, render and ship",
  },
  inspector: {
    kicker: "Production",
    title: "Inspector",
    subtitle: "QC scorecard, voice, publishing — the ship gate",
  },
  cast: {
    kicker: "Assets",
    title: "Cast",
    subtitle: "Recurring characters with locked-in visual identity",
  },
  world: {
    kicker: "Assets",
    title: "World",
    subtitle: "Recurring places & things for set continuity",
  },
  voice: {
    kicker: "Assets",
    title: "Voice Studio",
    subtitle: "Narration voices, clones and the default narrator",
  },
  music: {
    kicker: "Assets",
    title: "Music Library",
    subtitle: "Background music tracks & free license-verified acquisition",
  },
  calendar: {
    kicker: "Insights",
    title: "Publishing Calendar",
    subtitle: "Plan, schedule and ship uploads without gaps",
  },
  channels: {
    kicker: "Insights",
    title: "Channels",
    subtitle: "Manage your channel lineup",
  },
  settings: {
    kicker: "Studio",
    title: "Settings",
    subtitle: "Preferences, providers & integrations",
  },
};

export default function Home() {
  const view = useAppStore((s) => s.view);
  const setView = useAppStore((s) => s.setView);
  const meta = VIEW_META[view];

  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [view]);

  // Global 401 watcher: when a session expires mid-use, every API call starts
  // answering 401 — reload once so the AuthGate takes over and shows the lock.
  useEffect(() => {
    const orig = window.fetch.bind(window);
    window.fetch = (async (...args: Parameters<typeof fetch>) => {
      const res = await orig(...args);
      if (res.status === 401 && !res.url.includes("/api/auth/"))
        window.location.reload();
      return res;
    }) as typeof fetch;
    return () => {
      window.fetch = orig;
    };
  }, []);

  // URL-anchored views (the reload law): the store is memory, the hash is the
  // persistence. Restore on boot — a reload, a signed-in return, or the 401
  // auto-reload above all land BACK on the surface the operator was on
  // (workspace restores with its project). Mirror every (view, focus) change
  // into the hash via replaceState — no history spam, no server round-trip —
  // and honor pasted deep links via hashchange. Home keeps the bare "/" URL.
  useEffect(() => {
    const writeHash = () => {
      const s = useAppStore.getState();
      const h = viewToHash(
        s.view,
        s.focusVideoId ?? s.activeVideoId
      );
      if (window.location.hash !== h)
        window.history.replaceState(null, "", `${window.location.pathname}${h}`);
    };
    restoreViewFromHash();
    writeHash();
    const unsub = useAppStore.subscribe(writeHash);
    const onHashChange = () => {
      restoreViewFromHash();
    };
    window.addEventListener("hashchange", onHashChange);
    return () => {
      unsub();
      window.removeEventListener("hashchange", onHashChange);
    };
  }, []);

  const handleNav = (v: ViewId) => {
    setView(v);
    setMobileNavOpen(false);
  };

  const setPaletteOpen = useAppStore((s) => s.setPaletteOpen);

  return (
    <AuthGate>
      <PersonalCreationDraftProvider>
      <CommandPalette />
      <div className="min-h-screen flex bg-background">
        {/* Desktop sidebar */}
        <AppSidebar />

        {/* Main column */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* Top bar */}
          <header className="sticky top-0 z-30 glass-strong">
            <div className="flex items-center gap-3 px-4 sm:px-6 h-16">
              {/* Mobile nav trigger */}
              <Sheet open={mobileNavOpen} onOpenChange={setMobileNavOpen}>
                <SheetTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="lg:hidden text-foreground hover:bg-white/10"
                    aria-label="Open navigation menu"
                  >
                    <Menu className="h-5 w-5" />
                  </Button>
                </SheetTrigger>
                <SheetContent
                  side="left"
                  className="w-64 p-0 tf-sidebar-surface border-white/10"
                >
                  <SheetTitle className="sr-only">Navigation</SheetTitle>
                  <MobileNavContent onNavigate={handleNav} view={view} />
                </SheetContent>
              </Sheet>

              <div className="min-w-0 flex-1">
                <p className="tf-kicker hidden sm:flex items-center gap-2">
                  <span aria-hidden className="h-1 w-1 rounded-full bg-primary glow-brand-soft" />
                  {meta.kicker}
                </p>
                {/* A3 — the page title breathes: one step up on desktop so the
                    kicker → title → subtitle stack reads as a proper masthead. */}
                <h1 className="text-base sm:text-xl font-semibold tracking-tight truncate">
                  {meta.title}
                </h1>
                <p className="text-xs text-muted-foreground truncate hidden sm:block">
                  {meta.subtitle}
                </p>
              </div>

              {/* ⌘K palette trigger (T-4.1) — also bound globally */}
              <button
                onClick={() => setPaletteOpen(true)}
                aria-label="Open command palette (Command K)"
                className="tf-focusable hidden md:flex items-center gap-2 h-9 px-3 rounded-lg border border-white/10 bg-white/3 hover:bg-white/6 text-xs text-white/45 hover:text-white/70 transition-colors"
              >
                <Search className="h-3.5 w-3.5" />
                <span>Search…</span>
                <kbd className="tf-kbd ml-1">⌘K</kbd>
              </button>

              {/* UI/UX plan §5 — the header carries view context, not global
                  navigation. "Start a project" lives in the sidebar map, the
                  ⌘K palette action, and Home's hero CTA — one meaning, no
                  duplicate button with an ambiguous accessible name. */}
            </div>
            {/* A2 — the header's lower edge fades at both ends instead of a flat border */}
            <div aria-hidden className="tf-hairline-fade absolute inset-x-0 bottom-0" />
          </header>

          {/* View content — A3: a touch more vertical air on desktop so the
              content column and the sticky header feel like two zones.
              2026-12 layout law: main is a flex column so a view whose whole
              content is an empty state can vertically CENTER it in the space
              the shell owns (EmptyState fill) instead of leaving a dead void
              down to the sticky footer. */}
          <main className="flex-1 px-4 sm:px-6 py-4 sm:py-6 w-full max-w-[1400px] mx-auto flex flex-col">
            {view === "dashboard" && <DashboardView />}
            {/* Every destination renders itself — no hub tab strips (the
                sidebar is the ONE navigation map; legacy hub ids normalize
                in the store before they can become the active view). */}
            {view === "cast" && <CastView />}
            {view === "world" && <WorldView />}
            {view === "voice" && <VoiceView />}
            {view === "music" && <MusicView />}
            {view === "analytics" && <AnalyticsView />}
            {view === "research" && <ResearchView />}
            {view === "calendar" && <CalendarView />}
            {view === "channels" && <ChannelsView />}
            {view === "create" && <CreateView />}
            {view === "library" && <LibraryView />}
            {/* The workspace and its five area pages host ONE component instance
                — the area prop steers which page fills the work area, so moving
                Director → Timeline → Inspector never remounts the engine. */}
            {(view === "workspace" || isWorkspaceArea(view)) && (
              <WorkspaceView area={view} />
            )}
            {view === "settings" && <SettingsView />}
          </main>

          {/* Sticky footer */}
          <footer className="mt-auto relative px-4 sm:px-6 py-3">
            <div aria-hidden className="tf-hairline-fade absolute inset-x-0 top-0" />
            <div className="max-w-[1400px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-muted-foreground">
              <p>
                <span className="text-gradient font-semibold">Ibismuh Studio</span> ·
                AI video production workspace
              </p>
              <p>Direct · Scene · Voice · Ship</p>
            </div>
          </footer>
        </div>
      </div>
      </PersonalCreationDraftProvider>
    </AuthGate>
  );
}

function MobileNavContent({
  onNavigate,
  view,
}: {
  onNavigate: (v: ViewId) => void;
  view: ViewId;
}) {
  const active = activeNavId(view);
  return (
    <nav aria-label="Main navigation" className="p-3">
      <div className="flex items-center gap-2.5 px-3 py-4">
        <IbismuhLogo size={38} />
        <IbismuhWordmark />
      </div>
      <ul className="space-y-1">
        {MOBILE_NAV_ITEMS.map((item) => (
          <li key={item.id}>
            <button
              onClick={() => onNavigate(item.id)}
              // A11y parity with the desktop sidebar (app-sidebar.tsx): the
              // active destination announces itself as the current page, and
              // every destination carries the shared .tf-focusable ring
              // (globals.css) so keyboard focus reads identically across the
              // shell. The active LOOK is untouched — this only adds the
              // aria semantic + the :focus-visible outline.
              aria-current={active === item.id ? "page" : undefined}
              className={`tf-focusable w-full flex items-center gap-3 rounded-lg px-3 py-3 text-sm transition-colors min-h-[44px] ${
                active === item.id
                  ? "bg-primary/15 text-primary"
                  : "text-muted-foreground hover:bg-white/5 hover:text-foreground"
              }`}
            >
              <item.icon className="h-5 w-5 shrink-0" />
              {item.label}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}

// Re-export for tree-shaking friendliness
export { NAV_ITEMS };
