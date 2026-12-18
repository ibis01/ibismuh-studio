#!/usr/bin/env python3
"""UX-02-FI-R4 WP1 — hardened receipt integrity checker (replaces the R3 checker).

The R3 checker validated only internal arithmetic: a deliberately incomplete
synthetic receipt (one invented journey, one assertion, a fictional `1x1`
viewport, revision `not-a-real-revision`, correct runner checksum) returned
exit 0. This checker closes AC-01..AC-04/AC-10 by separating verification
into six independent layers with explicit, equivalent modes:

  structural   — strict schema + types + internal arithmetic consistency
                 + git-identity FORMAT. Reports structural validity only.
  regression   — structural + SOURCE PROVENANCE (runner checksum against the
                 actual runner file, revision exists in git) + MANDATED
                 COVERAGE (governed journey inventory, required viewports,
                 executed-journey assertion records). A consistent historical
                 FAIL receipt remains valid *regression evidence* here.
  acceptance   — regression + the acceptance gate: every governed journey
                 executed with every assertion passed, zero exceptions, zero
                 missing, zero unexpected errors, revision bound to the
                 implementation under test. The ONLY mode that may issue an
                 acceptance success verdict.
  artifacts    — screenshot-artifact integrity: manifest schema, required
                 screenshot inventory, file availability, SHA-256 match,
                 revision binding.

Acceptance requirements are NEVER taken from the receipt: the governed
acceptance manifest (acceptance-manifest.json) defines the mandatory journey
inventory per runner generation, the required viewports and the artifact
inventory. A runner checksum that matches no governed generation is rejected
— a receipt cannot invent its own requirements. A valid checksum is treated
as provenance of the runner bytes only; it is NEVER interpreted as proof
that a browser session genuinely occurred (that is what the assertion rows,
per-journey records and viewport coverage are for).

Usage:
  python3 receipt-integrity-check.py --mode regression \
      --runner ux-02-fia-browser-tests.py receipt.json [receipt2.json ...]
  python3 receipt-integrity-check.py --mode acceptance \
      --runner ux-02-fia-browser-tests.py --expect-revision <40-hex> receipt.json
  python3 receipt-integrity-check.py --mode artifacts --expect-revision <40-hex>

Exit codes: 0 = every checked artifact passed its mode; 1 = any failure.
"""

import argparse
import hashlib
import json
import os
import re
import subprocess
import sys

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))

RE_SHA40 = re.compile(r"^[0-9a-f]{40}$")      # git commit identity
RE_SHA64 = re.compile(r"^[0-9a-f]{64}$")      # SHA-256 checksums

# Strict receipt schema: field -> (python type, required)
RECEIPT_SCHEMA = {
    "suite": (str, True),
    "success": (bool, True),
    "revision": (str, True),
    "runner_checksum_sha256": (str, True),
    "browser": (dict, True),
    "playwright_version": (str, True),
    "python_version": (str, True),
    "platform": (str, True),
    "base_url": (str, True),
    "viewports": (list, True),
    "assertions_total": (int, True),
    "assertions_passed": (int, True),
    "assertions_failed": (int, True),
    "journeys_required": (int, True),
    "journeys_executed": (int, True),
    "journey_categories": (dict, True),
    "exit_code": (int, True),
    "unexpected_errors": (list, True),
    "launch_failure": (object, True),      # None or string
    "receipt_write_problem": (object, True),
    "required_journeys": (list, True),
    "journey_outcomes": (dict, True),
    "missing_journeys": (list, True),
    "results": (list, True),
    "generated_at": (str, True),
    "note": (str, False),
}
RESULT_ROW_SCHEMA = {"journey": str, "viewport": str, "name": str,
                     "pass": bool, "detail": str}

MANIFEST_SCHEMA = {
    "manifest_version": (int, True),
    "governance": (str, True),
    "inventories": (list, True),
    "required_viewports": (list, True),
    "required_browser": (str, True),
    "artifacts": (dict, True),
}

ISO_TS = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}")


def fail(problems, msg):
    problems.append(msg)


def sha256_file(path):
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 16), b""):
            h.update(chunk)
    return h.hexdigest()


def git_object_exists(revision):
    try:
        out = subprocess.run(
            ["git", "cat-file", "-e", revision + "^{commit}"],
            cwd=SCRIPT_DIR, capture_output=True, timeout=15)
        return out.returncode == 0
    except (OSError, subprocess.SubprocessError):
        return False


def git_repo_head():
    try:
        out = subprocess.run(
            ["git", "rev-parse", "HEAD"], cwd=SCRIPT_DIR,
            capture_output=True, text=True, timeout=15)
        if out.returncode == 0:
            return out.stdout.strip()
    except (OSError, subprocess.SubprocessError):
        pass
    return None


# ---------------------------------------------------------------------------
# Layer 1+2 — structural schema + arithmetic consistency
# ---------------------------------------------------------------------------

def check_structure(r, problems):
    """Strict schema, field types and internal arithmetic. Returns parsed
    facts used by later layers."""
    if not isinstance(r, dict):
        fail(problems, "receipt root is not a JSON object")
        return None
    for field, (typ, required) in RECEIPT_SCHEMA.items():
        if field not in r:
            if required:
                fail(problems, "schema: required field %r missing" % field)
            continue
        val = r[field]
        if typ is object:
            if val is not None and not isinstance(val, str):
                fail(problems, "schema: %s must be null or string, got %s"
                     % (field, type(val).__name__))
        elif not isinstance(val, typ) or isinstance(val, bool) != (typ is bool):
            fail(problems, "schema: %s must be %s, got %s"
                 % (field, typ.__name__, type(val).__name__))

    rev = r.get("revision")
    if isinstance(rev, str) and not RE_SHA40.match(rev):
        fail(problems, "revision %r is not a full 40-hex git commit identity"
             % rev)
    rcs = r.get("runner_checksum_sha256")
    if isinstance(rcs, str) and not RE_SHA64.match(rcs):
        fail(problems, "runner_checksum_sha256 %r is not a 64-hex SHA-256" % rcs)
    gen = r.get("generated_at")
    if isinstance(gen, str) and not ISO_TS.match(gen):
        fail(problems, "generated_at %r is not an ISO timestamp" % gen)

    results = r.get("results")
    if isinstance(results, list):
        for i, row in enumerate(results):
            if not isinstance(row, dict):
                fail(problems, "results[%d] is not an object" % i)
                continue
            for k, typ in RESULT_ROW_SCHEMA.items():
                if k not in row:
                    fail(problems, "results[%d] missing field %r" % (i, k))
                elif not isinstance(row[k], typ) or (
                        isinstance(row[k], bool) != (typ is bool)):
                    fail(problems, "results[%d].%s must be %s, got %s"
                         % (i, k, typ.__name__, type(row[k]).__name__))

    # Arithmetic — recompute every derived field from raw rows.
    total = passed = 0
    if isinstance(results, list):
        total = len(results)
        passed = sum(1 for row in results
                     if isinstance(row, dict) and row.get("pass") is True)
    failed = total - passed
    if r.get("assertions_total") != total:
        fail(problems, "assertions_total=%r but results has %d rows"
             % (r.get("assertions_total"), total))
    if r.get("assertions_passed") != passed:
        fail(problems, "assertions_passed=%r but %d rows pass"
             % (r.get("assertions_passed"), passed))
    if r.get("assertions_failed") != failed:
        fail(problems, "assertions_failed=%r but %d rows fail"
             % (r.get("assertions_failed"), failed))

    outcomes = r.get("journey_outcomes")
    attempted = set(outcomes) if isinstance(outcomes, dict) else set()
    if isinstance(outcomes, dict):
        unknown = sorted(v for v in set(outcomes.values())
                         if v not in ("executed", "exception"))
        if unknown:
            fail(problems, "journey_outcomes carry unknown statuses: %r"
                 % unknown)
    if r.get("journeys_executed") != len(attempted):
        fail(problems, "journeys_executed=%r but %d journeys were attempted"
             % (r.get("journeys_executed"), len(attempted)))

    req = r.get("required_journeys")
    if isinstance(req, list):
        if len(req) != len(set(req)):
            dupes = sorted({x for x in req if req.count(x) > 1})
            fail(problems, "required_journeys contains duplicate ids: %r"
                 % dupes)
        if r.get("journeys_required") != len(req):
            fail(problems, "journeys_required=%r but required_journeys has %d"
                 % (r.get("journeys_required"), len(req)))
        if isinstance(outcomes, dict):
            recomputed_missing = sorted(set(req) - attempted)
            if sorted(r.get("missing_journeys") or []) != recomputed_missing:
                fail(problems, "missing_journeys=%r does not match the "
                     "recomputed %r" % (r.get("missing_journeys"),
                                        recomputed_missing))

    # Duplicate inconsistent records: rows identical across ALL fields add
    # nothing but inflation. (The same assertion NAME may legitimately recur
    # when it exercises different inputs — those rows differ in detail.)
    if isinstance(results, list):
        seen = {}
        for row in results:
            if not isinstance(row, dict):
                continue
            key = (row.get("journey"), row.get("viewport"), row.get("name"),
                   row.get("pass"), row.get("detail"))
            seen[key] = seen.get(key, 0) + 1
        dupes = sorted({"%s@%s:%s" % k[:3] for k, n in seen.items() if n > 1})
        if dupes:
            fail(problems, "duplicate inconsistent assertion records "
                 "(identical rows): %r" % dupes[:5])

    # Executed journeys must carry real assertion records.
    if isinstance(outcomes, dict) and isinstance(results, list):
        rows_per_journey = {}
        for row in results:
            if isinstance(row, dict):
                rows_per_journey.setdefault(row.get("journey"), 0)
                rows_per_journey[row.get("journey")] += 1
        for jid, status in sorted(outcomes.items()):
            if status == "executed" and rows_per_journey.get(jid, 0) == 0:
                fail(problems, "journey %r is marked executed but has no "
                     "assertion record" % jid)

    # Honesty gate — success/exit_code must follow the runner semantics.
    ex_list = []
    if isinstance(outcomes, dict):
        ex_list = [k for k, v in outcomes.items() if v == "exception"]
    recomputed_success = (
        failed == 0 and total > 0
        and not (r.get("unexpected_errors") or [])
        and (isinstance(r.get("missing_journeys"), list)
             and not r["missing_journeys"])
        and not ex_list
        and not r.get("launch_failure")
        and not r.get("receipt_write_problem")
    )
    if r.get("success") is not recomputed_success:
        fail(problems, "success=%r contradicts the honesty gates "
             "(recomputed %r)" % (r.get("success"), recomputed_success))
    if r.get("exit_code") != (0 if recomputed_success else 1):
        fail(problems, "exit_code=%r contradicts the honesty gates "
             "(expected %d)" % (r.get("exit_code"),
                                0 if recomputed_success else 1))
    return {"total": total, "passed": passed, "failed": failed,
            "attempted": attempted,
            "exceptions": set(ex_list),
            "recomputed_success": recomputed_success}


# ---------------------------------------------------------------------------
# Layer 3 — source provenance
# ---------------------------------------------------------------------------

def check_provenance(r, runner_path, problems):
    runner_sha = None
    if runner_path:
        try:
            runner_sha = sha256_file(runner_path)
        except OSError as exc:
            fail(problems, "cannot hash runner %s: %s" % (runner_path, exc))
        if runner_sha and r.get("runner_checksum_sha256") != runner_sha:
            fail(problems, "runner_checksum_sha256 %s... does not match the "
                 "actual runner %s (%s...)"
                 % (str(r.get("runner_checksum_sha256"))[:12], runner_path,
                    runner_sha[:12]))
    rev = r.get("revision")
    if isinstance(rev, str) and RE_SHA40.match(rev):
        if not git_object_exists(rev):
            fail(problems, "revision %s does not exist in git history"
                 % rev)
    return runner_sha


# ---------------------------------------------------------------------------
# Layer 4 — mandated coverage (governed manifest, never the receipt)
# ---------------------------------------------------------------------------

def load_manifest(path, problems):
    try:
        with open(path, "r", encoding="utf-8") as fh:
            m = json.load(fh)
    except (OSError, ValueError) as exc:
        fail(problems, "cannot load acceptance manifest %s: %s" % (path, exc))
        return None
    if not isinstance(m, dict):
        fail(problems, "acceptance manifest root is not an object")
        return None
    for field, (typ, required) in MANIFEST_SCHEMA.items():
        if required and (field not in m or not isinstance(m[field], typ)):
            fail(problems, "manifest: %s must be %s"
                 % (field, typ.__name__))
    return m


def pick_inventory(manifest, receipt, problems):
    """Choose the governed journey inventory for this receipt's runner
    generation. The receipt cannot define its own inventory."""
    invs = manifest.get("inventories") or []
    by_sha = {}
    for inv in invs:
        if not isinstance(inv, dict):
            fail(problems, "manifest: inventory entries must be objects")
            continue
        for field in ("version", "runner_sha256", "required_journeys"):
            if field not in inv:
                fail(problems, "manifest: inventory missing %r" % field)
        sha = inv.get("runner_sha256")
        if sha in by_sha:
            fail(problems, "manifest: duplicate inventory runner sha %s" % sha)
        by_sha[sha] = inv
    rcs = receipt.get("runner_checksum_sha256")
    inv = by_sha.get(rcs)
    if inv is None:
        fail(problems, "runner checksum %s... matches NO governed inventory "
             "generation — the receipt cannot define its own acceptance "
             "requirements" % str(rcs)[:12])
        return None
    journeys = inv.get("required_journeys")
    if not isinstance(journeys, list) or not journeys:
        fail(problems, "manifest: inventory v%s has an empty journey list"
             % inv.get("version"))
        return None
    if len(journeys) != len(set(journeys)):
        fail(problems, "manifest: inventory v%s contains duplicate journey "
             "ids" % inv.get("version"))
    return inv


def check_coverage(r, manifest, inv, facts, problems):
    if inv is None:
        return
    governed = set(inv.get("required_journeys") or [])
    attempted = facts["attempted"]

    invented = sorted(attempted - governed)
    if invented:
        fail(problems, "INVENTED journey identifiers not in the governed "
             "inventory: %r" % invented[:8])
    req_field = r.get("required_journeys")
    if isinstance(req_field, list):
        if set(req_field) != governed:
            fail(problems, "receipt required_journeys (%d) do not equal the "
                 "governed inventory (%d journeys)" %
                 (len(set(req_field)), len(governed)))

    viewports = manifest.get("required_viewports") or []
    vp_set = set(viewports)
    if set(r.get("viewports") or []) != vp_set:
        fail(problems, "receipt viewports %r != required %r"
             % (sorted(r.get("viewports") or []), sorted(vp_set)))
    results = r.get("results") or []
    bad_vp = sorted({row.get("viewport") for row in results
                     if isinstance(row, dict) and row.get("viewport") not in vp_set})
    if bad_vp:
        fail(problems, "FICTIONAL/UNKNOWN viewport(s) in assertion rows: %r"
             % bad_vp)
    per_vp = {}
    for row in results:
        if isinstance(row, dict):
            per_vp.setdefault(row.get("viewport"), 0)
            per_vp[row.get("viewport")] += 1
    for vp in viewports:
        if per_vp.get(vp, 0) == 0:
            fail(problems, "no executed assertions recorded at required "
                 "viewport %s" % vp)

    browser = r.get("browser") or {}
    if isinstance(browser, dict):
        name = browser.get("name")
        if name != manifest.get("required_browser"):
            fail(problems, "browser.name=%r but manifest requires %r"
                 % (name, manifest.get("required_browser")))
        if not browser.get("version"):
            fail(problems, "browser.version missing — a real browser session "
                 "cannot be proven without it")
    pwv = r.get("playwright_version")
    if not pwv or not isinstance(pwv, str):
        fail(problems, "playwright_version missing or not a string")


# ---------------------------------------------------------------------------
# Layer 5 — acceptance outcome
# ---------------------------------------------------------------------------

def check_acceptance(r, facts, inv, expect_revision, problems):
    if facts is None:
        return
    if facts["failed"] != 0:
        fail(problems, "ACCEPTANCE: %d assertion(s) failed — a receipt with "
             "failed assertions is regression evidence, not acceptance" %
             facts["failed"])
    if facts["exceptions"]:
        fail(problems, "ACCEPTANCE: %d journey(s) raised: %r"
             % (len(facts["exceptions"]), sorted(facts["exceptions"])[:6]))
    if r.get("missing_journeys"):
        fail(problems, "ACCEPTANCE: mandatory journeys missing: %r"
             % (r.get("missing_journeys") or [])[:8])
    if inv is not None:
        governed = set(inv.get("required_journeys") or [])
        not_attempted = sorted(governed - facts["attempted"])
        if not_attempted:
            fail(problems, "ACCEPTANCE: governed journeys not attempted: %r"
                 % not_attempted[:8])
    if r.get("unexpected_errors"):
        fail(problems, "ACCEPTANCE: %d unexpected error(s): %r"
             % (len(r["unexpected_errors"]),
                r["unexpected_errors"][:3]))
    if r.get("launch_failure"):
        fail(problems, "ACCEPTANCE: launch failure recorded")
    if r.get("receipt_write_problem"):
        fail(problems, "ACCEPTANCE: receipt write problem recorded")
    if not facts["recomputed_success"]:
        fail(problems, "ACCEPTANCE: outcome is FAIL — not an acceptance pass")
    if expect_revision:
        if r.get("revision") != expect_revision:
            fail(problems, "ACCEPTANCE: receipt is bound to revision %s but "
                 "the implementation under test is %s — subsequent "
                 "executable changes invalidate this receipt"
                 % (r.get("revision"), expect_revision))


# ---------------------------------------------------------------------------
# Layer 6 — artifact integrity (screenshot manifest)
# ---------------------------------------------------------------------------

ARTIFACT_ENTRY_SCHEMA = {
    "id": str, "filename": str, "route": str, "viewport": str,
    "revision": str, "canonical_project": str, "browser": str,
    "interaction_state": str, "captured_at": str, "sha256": str,
}


def check_artifacts(manifest, manifest_path, expect_revision, problems):
    art = manifest.get("artifacts") or {}
    mpath = art.get("manifest")
    sdir = art.get("screenshot_dir")
    if not mpath or not sdir:
        fail(problems, "manifest.artifacts must declare 'manifest' and "
             "'screenshot_dir'")
        return
    # Artifact paths are relative to the GOVERNANCE manifest's own directory.
    base = os.path.dirname(os.path.abspath(manifest_path))
    mpath_abs = os.path.join(base, mpath)
    sdir_abs = os.path.join(base, sdir)
    try:
        with open(mpath_abs, "r", encoding="utf-8") as fh:
            am = json.load(fh)
    except (OSError, ValueError) as exc:
        fail(problems, "cannot load screenshot manifest %s: %s"
             % (mpath_abs, exc))
        return
    entries = am.get("screenshots") if isinstance(am, dict) else None
    if not isinstance(entries, list) or not entries:
        fail(problems, "screenshot manifest has no screenshots[] list")
        return
    if isinstance(am, dict) and am.get("revision") and expect_revision \
            and am.get("revision") != expect_revision:
        fail(problems, "screenshot manifest is bound to revision %s but the "
             "implementation under test is %s"
             % (am.get("revision"), expect_revision))

    required_ids = set(art.get("required_screenshots") or [])
    seen_ids, seen_files = set(), set()
    for i, e in enumerate(entries):
        if not isinstance(e, dict):
            fail(problems, "screenshots[%d] is not an object" % i)
            continue
        for k, typ in ARTIFACT_ENTRY_SCHEMA.items():
            if k not in e:
                fail(problems, "screenshots[%d] missing %r" % (i, k))
            elif not isinstance(e[k], typ):
                fail(problems, "screenshots[%d].%s must be %s"
                     % (i, k, typ.__name__))
        eid = e.get("id")
        if eid in seen_ids:
            fail(problems, "screenshot id %r duplicated" % eid)
        seen_ids.add(eid)
        fname = e.get("filename") or ""
        if fname in seen_files:
            fail(problems, "screenshot filename %r duplicated" % fname)
        seen_files.add(fname)
        if fname != os.path.basename(fname) or ".." in fname:
            fail(problems, "screenshot filename %r is not a safe relative "
                 "name" % fname)
            continue
        fpath = os.path.join(sdir_abs, fname)
        if not os.path.isfile(fpath) or os.path.getsize(fpath) == 0:
            fail(problems, "screenshot %s is MISSING or empty" % fname)
            continue
        actual = sha256_file(fpath)
        if e.get("sha256") != actual:
            fail(problems, "screenshot %s sha256 mismatch (manifest %s... "
                 "actual %s...)" % (fname, str(e.get("sha256"))[:12],
                                    actual[:12]))
        if expect_revision and e.get("revision") != expect_revision:
            fail(problems, "screenshot %s is bound to revision %s, not the "
                 "implementation under test %s"
                 % (fname, e.get("revision"), expect_revision))
    missing_ids = sorted(required_ids - seen_ids)
    if missing_ids:
        fail(problems, "REQUIRED screenshot(s) missing from manifest: %r"
             % missing_ids)


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

def verify_receipt(path, mode, runner_path, manifest_path, expect_revision):
    problems = []
    try:
        with open(path, "r", encoding="utf-8") as fh:
            r = json.load(fh)
    except (OSError, ValueError) as exc:
        return "unreadable", ["unreadable receipt (%s): %s" % (path, exc)]

    facts = check_structure(r, problems)          # layer 1+2
    if mode in ("regression", "acceptance"):
        check_provenance(r, runner_path, problems)   # layer 3
        m = load_manifest(manifest_path, problems)
        inv = None
        if m is not None:
            inv = pick_inventory(m, r, problems)     # layer 4a
            check_coverage(r, m, inv, facts or {}, problems)  # layer 4b
        if mode == "acceptance":
            exp = expect_revision or git_repo_head()
            check_acceptance(r, facts, inv, exp, problems)    # layer 5
    outcome = None
    if facts is not None:
        outcome = "PASS" if facts["recomputed_success"] else "FAIL"
    return outcome, problems


def main():
    ap = argparse.ArgumentParser(
        description="UX-02-FI-R4 WP1 hardened receipt integrity checker")
    ap.add_argument("receipts", nargs="*",
                    help="receipt JSON file(s) to verify")
    ap.add_argument("--mode", default="regression",
                    choices=["structural", "regression", "acceptance",
                             "artifacts"],
                    help="verification layer (default: regression)")
    ap.add_argument("--runner", default=None,
                    help="runner .py the receipts must checksum-match")
    ap.add_argument("--manifest", default=None,
                    help="governed acceptance manifest (default: "
                         "acceptance-manifest.json next to this script)")
    ap.add_argument("--expect-revision", default=None,
                    help="implementation revision the receipt/artifacts "
                         "must be bound to (acceptance/artifacts; default: "
                         "git HEAD)")
    args = ap.parse_args()

    manifest_path = args.manifest or os.path.join(
        SCRIPT_DIR, "acceptance-manifest.json")

    if args.mode == "artifacts":
        problems = []
        m = load_manifest(manifest_path, problems)
        if m is not None:
            check_artifacts(m, manifest_path,
                            args.expect_revision or git_repo_head(), problems)
        if problems:
            print("ARTIFACTS INVALID  (mode=artifacts)")
            for p in problems:
                print("    - %s" % p)
            print("verdict: ARTIFACT INTEGRITY FAILURE")
            return 1
        print("ARTIFACTS VERIFIED (mode=artifacts) — all required "
              "screenshots present, hashes match, revision binding holds")
        return 0

    if not args.receipts:
        ap.error("no receipt files given (artifacts mode takes none)")

    any_bad = False
    for path in args.receipts:
        outcome, problems = verify_receipt(
            path, args.mode, args.runner, manifest_path, args.expect_revision)
        if problems:
            any_bad = True
            print("REJECTED     [%s] %s" % (args.mode, path))
            for p in problems:
                print("    - %s" % p)
        else:
            if args.mode == "structural":
                print("STRUCTURAL OK  %s" % path)
            elif args.mode == "regression":
                print("REGRESSION EVIDENCE VALID (outcome=%s)  %s"
                      % (outcome, path))
            else:
                print("ACCEPTANCE VERIFIED (outcome=%s)  %s"
                      % (outcome, path))

    if any_bad:
        print("verdict: %s FAILURE — receipt rejected" % args.mode.upper())
        return 1
    if args.mode == "acceptance":
        print("verdict: ACCEPTANCE VERIFIED — receipt satisfies the governed "
              "acceptance manifest")
    else:
        print("verdict: all receipts valid at mode=%s" % args.mode)
    return 0


if __name__ == "__main__":
    sys.exit(main())
