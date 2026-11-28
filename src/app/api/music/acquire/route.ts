import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/ibismuh/tenant";
import { errorText } from "@/lib/ibismuh/redact";
import {
  ACQUISITION_CHANNELS,
  channelOrThrow,
  searchCommonsMusic,
  acquireCommonsAsset,
  AcquisitionError,
} from "@/lib/ibismuh/music-acquisition";

/**
 * Music Director V2.1 — the CONTROLLED ACQUISITION surface.
 *
 * THE LAW: search recommends (candidates carry machine-read license metadata
 * + the gate's verdict); acquire is the EXPLICIT act (one named asset, the
 * 10-step pipeline, the full receipt). Only ACTIVE channels run; blocked
 * and manual-only channels refuse BY NAME — never by silence. The free
 * path costs $0 (recorded in the provenance, never metered).
 *
 * GET  — the channel registry (what can be automated, what refuses and why).
 * POST — { action: "search",  query }                     → license-verified candidates
 *        { action: "acquire", channel, title }            → the 10-step pipeline + receipt
 */
export async function GET(req: NextRequest) {
  const auth = await requireUser(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  auth.enter();
  return NextResponse.json({ channels: Object.values(ACQUISITION_CHANNELS) });
}

export async function POST(req: NextRequest) {
  const auth = await requireUser(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  auth.enter();

  const body = (await req.json().catch(() => ({}))) as {
    action?: string;
    channel?: string;
    query?: string;
    title?: string;
  };

  try {
    if (body.action === "search") {
      const query = (body.query ?? "").trim();
      if (query.length < 2) return NextResponse.json({ error: "Search needs a query (2+ chars)" }, { status: 400 });
      // The search channel is the registry's first ACTIVE channel — a search
      // against a blocked channel is a refusal by name too.
      const channel = body.channel ?? "commons";
      channelOrThrow(channel);
      if (channel !== "commons") {
        return NextResponse.json({ error: `Search is wired for the commons channel only right now ("${channel}" has no automated lane)` }, { status: 400 });
      }
      const candidates = await searchCommonsMusic(query);
      return NextResponse.json({
        channel,
        query,
        candidates,
        costMicros: 0, // the free path — the acquisition is never metered
      });
    }

    if (body.action === "acquire") {
      if (!body.title) return NextResponse.json({ error: "acquire needs the asset title" }, { status: 400 });
      const channel = channelOrThrow(body.channel ?? "commons");
      if (channel.id !== "commons") {
        return NextResponse.json({ error: `the "${channel.label}" channel has no automated lane (manual curation only)` }, { status: 400 });
      }
      const receipt = await acquireCommonsAsset({
        title: body.title,
        orgId: auth.ctx.organizationId,
      });
      return NextResponse.json(receipt, { status: 201 });
    }

    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch (err) {
    if (err instanceof AcquisitionError) {
      // The 10-step receipt rides the refusal — every attempted step is
      // visible, the failing one names itself.
      return NextResponse.json({ error: errorText(err, "acquisition refused"), steps: err.steps }, { status: 409 });
    }
    const message = errorText(err, "Acquisition failed");
    // A blocked-channel refusal is a client-fixable state — 409 by name.
    if (/is (BLOCKED|MANUAL_ONLY|blocked|manual)/i.test(message) || /not activated/.test(message)) {
      return NextResponse.json({ error: message }, { status: 409 });
    }
    return NextResponse.json({ error: message }, { status: 502 });
  }
}

export const dynamic = "force-dynamic";
