import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/ibismuh/tenant";
import {
  playbookCatalogRows,
  PLAYBOOK_CURRENT_VERSION,
  PLAYBOOK_REGISTRY,
  assertPlaybookRegistry,
} from "@/lib/ibismuh/playbooks/registry";
import { ADAPTER_VERSION } from "@/lib/ibismuh/playbooks/adapter-whiteboard";

/**
 * WB-PLAYBOOKS Phase Two — the direction catalogue.
 *
 * GET — the curated direction cards (name, promise, best-for, avoid-when,
 *      support status, lanes, limitations, hard constraints, advisory,
 *      honest sample policy) + the registry's version map so clients can
 *      pin exact versions. Every row is registry truth — the catalogue
 *      never advertises a direction the registry does not publish.
 */
export async function GET(req: NextRequest) {
  const auth = await requireUser(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  auth.enter();

  assertPlaybookRegistry();
  return NextResponse.json({
    rows: playbookCatalogRows(),
    currentVersions: PLAYBOOK_CURRENT_VERSION,
    /** The full published id@version map (clients pin exact versions). */
    versions: Object.fromEntries(
      Object.entries(PLAYBOOK_REGISTRY).map(([id, versions]) => [
        id,
        Object.entries(versions).map(([version, record]) => ({
          version,
          status: record.status,
        })),
      ])
    ),
    adapterVersion: ADAPTER_VERSION,
  });
}

export const dynamic = "force-dynamic";
