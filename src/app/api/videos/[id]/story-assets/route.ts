import { NextRequest, NextResponse } from "next/server";

/** Fail closed: project route is the only policy-aware Story asset workflow. */
export async function GET(_req: NextRequest) {
  return NextResponse.json({ error: "legacy story-assets path is disabled; use /api/projects/:id/story-assets" }, { status: 410 });
}

export async function POST(_req: NextRequest) {
  return NextResponse.json({ error: "legacy story-assets path is disabled; use /api/projects/:id/story-assets" }, { status: 410 });
}
