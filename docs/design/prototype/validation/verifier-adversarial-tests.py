#!/usr/bin/env python3
"""UX-02-FI-R4 WP2 — adversarial verifier battery.

Machine-executable proof that the hardened receipt-integrity-check.py
rejects every reproduced forgery class and accepts only honest evidence.

Fixture policy (no manufactured successes):
  * REJECTION fixtures are mutations of GENUINE committed receipts
    (the tip receipt and the historical d884bd4f regression receipt),
    each mutation reproducing one documented forgery class.
  * Case 1 rebuilds the exact original synthetic false-pass fixture
    described in the independent audit (1 invented journey, 1 passing
    assertion, fictional 1x1 viewport, invalid revision, correct v1
    runner checksum) — including the correct runner checksum, by
    extracting the v1 runner bytes from git history.
  * POSITIVE cases use only genuine evidence: the current tip receipt
    (whatever outcome it honestly records), the historical d884 FAIL
    receipt (regression evidence only), and — once captured — the real
    screenshot artifact manifest. The battery never edits a receipt to
    make it pass.

The battery self-adapts: the genuine-acceptance positive case asserts
that acceptance-mode's verdict agrees with the receipt's honestly
recomputed outcome (acceptance accepts iff the receipt is a true all-
green receipt bound to its own revision).

Usage:
  python3 verifier-adversarial-tests.py [--runner R] [--tip-receipt T]
        [--fail-receipt F] [--manifest M]

Exit codes: 0 = every expectation held; 1 = at least one mismatch.
"""

import argparse
import copy
import hashlib
import json
import os
import re
import shutil
import struct
import subprocess
import sys
import tempfile
import zlib

HERE = os.path.dirname(os.path.abspath(__file__))
CHECKER = os.path.join(HERE, "receipt-integrity-check.py")
V1_RUNNER_SHA = ("a2f001f4bf6a96df81f3d3139095dd5835505a99bef3d13a15b305"
                 "f3459f7f43")


def run_checker(args):
    cmd = [sys.executable, CHECKER] + args
    p = subprocess.run(cmd, capture_output=True, text=True, timeout=120)
    return p.returncode, p.stdout + p.stderr


def load(path):
    with open(path, "r", encoding="utf-8") as fh:
        return json.load(fh)


def dump(obj, path):
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(obj, fh, indent=2)


def fix_counters(r):
    """Recompute receipt arithmetic AFTER a mutation so that ONLY the
    targeted forgery class remains (all other layers stay clean)."""
    results = r["results"]
    r["assertions_total"] = len(results)
    r["assertions_passed"] = sum(1 for x in results if x["pass"] is True)
    r["assertions_failed"] = sum(1 for x in results if x["pass"] is not True)
    attempted = set(r["journey_outcomes"])
    r["journeys_executed"] = len(attempted)
    r["missing_journeys"] = sorted(set(r["required_journeys"]) - attempted)
    return r


def minimal_png():
    """A real (tiny, 1x1) PNG — for artifact-integrity fixtures."""
    sig = b"\x89PNG\r\n\x1a\n"
    def chunk(typ, data):
        c = struct.pack(">I", len(data)) + typ + data
        return c + struct.pack(">I", zlib.crc32(typ + data) & 0xFFFFFFFF)
    ihdr = struct.pack(">IIBBBBB", 1, 1, 8, 2, 0, 0, 0)
    idat = b"\x78\x9c\x63\x60\x60\x60\x00\x00\x00\x04\x00\x01"
    return sig + chunk(b"IHDR", ihdr) + chunk(b"IDAT", idat) + chunk(b"IEND", b"")


def build_v1_runner_from_git(tmp, repo_hint):
    """Extract the exact v1 (R3-era) runner bytes from git history so the
    original synthetic fixture carries the CORRECT runner checksum."""
    out = os.path.join(tmp, "runner-v1.py")
    for rev in ("e72b16fa4d2dc8e4cae9e3749b50330aab84ddc0", "e5d07e84"):
        try:
            p = subprocess.run(
                ["git", "show", "%s:docs/design/prototype/validation/"
                 "ux-02-fia-browser-tests.py" % rev],
                cwd=repo_hint, capture_output=True, timeout=30)
            if p.returncode == 0 and p.stdout:
                with open(out, "wb") as fh:
                    fh.write(p.stdout)
                digest = hashlib.sha256(p.stdout).hexdigest()
                if digest == V1_RUNNER_SHA:
                    return out, digest
                return out, digest  # bytes extracted; report actual digest
        except (OSError, subprocess.SubprocessError):
            continue
    return None, None


def synthetic_false_pass(v1_runner_sha):
    """The audited original forgery, rebuilt verbatim in spirit."""
    return {
        "suite": "UX-02-FI-A-R2 browser tests (WP5/WP6 rebuild)",
        "success": True,
        "revision": "not-a-real-revision",
        "runner_checksum_sha256": v1_runner_sha,
        "browser": {"name": "chromium", "version": "143.0.7499.4"},
        "playwright_version": "1.57.0",
        "python_version": "3.12.16",
        "platform": "Linux synthetic",
        "base_url": "http://localhost:8090",
        "viewports": ["1x1"],
        "assertions_total": 1,
        "assertions_passed": 1,
        "assertions_failed": 0,
        "journeys_required": 1,
        "journeys_executed": 1,
        "journey_categories": {},
        "exit_code": 0,
        "unexpected_errors": [],
        "launch_failure": None,
        "receipt_write_problem": None,
        "required_journeys": ["invented-journey"],
        "journey_outcomes": {"invented-journey": "executed"},
        "missing_journeys": [],
        "results": [{"journey": "invented-journey", "viewport": "1x1",
                     "name": "everything works", "pass": True,
                     "detail": "synthetic"}],
        "generated_at": "2026-12-18T00:00:00+0000",
        "note": "original audited false-pass fixture",
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--runner",
                    default=os.path.join(HERE, "ux-02-fia-browser-tests.py"))
    ap.add_argument("--tip-receipt",
                    default=os.path.join(HERE, "ux-02-fia-test-receipt.json"))
    ap.add_argument("--fail-receipt",
                    default=os.path.join(
                        HERE, "regression-evidence", "d884bd4f-receipt.json"))
    ap.add_argument("--manifest",
                    default=os.path.join(HERE, "acceptance-manifest.json"))
    args = ap.parse_args()

    tmp = tempfile.mkdtemp(prefix="ux02-adv-")
    results = []
    deferred = []

    def expect(name, mode, fixture_path, extra, want):
        rc, out = run_checker(["--mode", mode] + extra + [fixture_path])
        ok = (rc != 0) if want == "reject" else (rc == 0)
        results.append((name, mode, want, "PASS" if ok else "MISMATCH",
                        rc, out))
        return ok

    def mut(base, name, fn):
        r = copy.deepcopy(base)
        fn(r)
        path = os.path.join(tmp, name + ".json")
        dump(r, path)
        return path

    tip = load(args.tip_receipt)
    hist = load(args.fail_receipt)
    tip_rev = tip["revision"]

    # --- Case 1: the original audited false-pass fixture -----------------
    v1_path, v1_digest = build_v1_runner_from_git(tmp, HERE)
    syn = synthetic_false_pass(v1_digest or V1_RUNNER_SHA)
    syn_path = os.path.join(tmp, "case01-synthetic.json")
    dump(syn, syn_path)
    if v1_path:
        expect("01a original synthetic false-pass (with v1 runner)",
               "regression", syn_path, ["--runner", v1_path,
                                        "--manifest", args.manifest],
               "reject")
    else:
        deferred.append("01a (v1 runner bytes unavailable from git)")
    expect("01b original synthetic false-pass (no runner file)",
           "regression", syn_path, ["--manifest", args.manifest], "reject")

    # --- Cases 2-13: receipt forgeries (regression mode unless noted) ----
    common = ["--manifest", args.manifest]
    if os.path.isfile(args.runner):
        common += ["--runner", args.runner]

    expect("02 invalid git revision format",
           "regression",
           mut(tip, "case02", lambda r: r.update(revision="deadbeef42")),
           common, "reject")
    expect("03 nonexistent git revision",
           "regression",
           mut(tip, "case03",
               lambda r: r.update(revision="f" * 40)),
           common, "reject")
    expect("04 wrong runner checksum",
           "regression",
           mut(tip, "case04",
               lambda r: r.update(runner_checksum_sha256="9" * 40)),
           common, "reject")

    def remove_undeclared(r):
        victim = next(j for j in r["required_journeys"]
                      if j in r["journey_outcomes"])
        del r["journey_outcomes"][victim]
        r["results"] = [x for x in r["results"]
                        if x["journey"] != victim]
        fix_counters(r)
        r["missing_journeys"] = []          # hide the loss — the forgery
    expect("05 mandatory journey silently dropped",
           "regression", mut(tip, "case05", remove_undeclared),
           common, "reject")

    def add_invented(r):
        r["journey_outcomes"]["invented-journey-999"] = "executed"
        r["required_journeys"].append("invented-journey-999")
        r["results"].append({"journey": "invented-journey-999",
                             "viewport": r["viewports"][0],
                             "name": "invented pass", "pass": True,
                             "detail": "forged"})
        fix_counters(r)
        r["journey_categories"]["forged"] = 1
    expect("06 invented mandatory journey",
           "regression", mut(tip, "case06", add_invented),
           common, "reject")

    def strip_assertions(r):
        victim = next(j for j, v in r["journey_outcomes"].items()
                      if v == "executed")
        r["results"] = [x for x in r["results"] if x["journey"] != victim]
        fix_counters(r)
    expect("07 executed journey without assertion record",
           "regression", mut(tip, "case07", strip_assertions),
           common, "reject")

    def dupe_required(r):
        r["required_journeys"].append(r["required_journeys"][0])
        r["journeys_required"] = len(r["required_journeys"])
    expect("08 duplicate required journey identifiers",
           "regression", mut(tip, "case08", dupe_required),
           common, "reject")

    def drop_ultrawide(r):
        r["results"] = [x for x in r["results"]
                        if x["viewport"] != "3440x1440"]
        fix_counters(r)
    expect("09 missing ultrawide coverage",
           "regression", mut(tip, "case09", drop_ultrawide),
           common, "reject")

    def fictional_vp(r):
        r["results"][0]["viewport"] = "1x1"
    expect("10 fictional viewport in assertion rows",
           "regression", mut(tip, "case10", fictional_vp),
           common, "reject")

    expect("11 incorrect assertion totals",
           "regression",
           mut(tip, "case11",
               lambda r: r.update(assertions_total=r["assertions_total"] + 7)),
           common, "reject")

    def hidden_failure(r):
        row = next(x for x in r["results"] if x["pass"] is True)
        row["pass"] = False
        fix_counters(r)
        r["success"] = True
        r["exit_code"] = 0
    expect("12 failed mandatory assertion represented as success",
           "regression", mut(tip, "case12", hidden_failure),
           common, "reject")

    def hidden_exception(r):
        victim = next(j for j, v in r["journey_outcomes"].items()
                      if v == "executed")
        r["journey_outcomes"][victim] = "exception"
        r["results"] = [x for x in r["results"] if x["journey"] != victim]
        fix_counters(r)
        r["success"] = True
        r["exit_code"] = 0
    expect("13 unexpected exception represented as success",
           "regression", mut(tip, "case13", hidden_exception),
           common, "reject")

    # --- Positives on receipts -------------------------------------------
    tip_honest_success = (
        tip["assertions_failed"] == 0 and not tip.get("unexpected_errors")
        and not tip.get("missing_journeys")
        and not any(v == "exception" for v in
                    tip.get("journey_outcomes", {}).values())
        and not tip.get("launch_failure")
        and not tip.get("receipt_write_problem"))
    want = "accept" if tip_honest_success else "reject"
    expect("P1a genuine tip receipt — acceptance mode verdict agrees with "
           "its honest outcome (%s)" % ("accept" if want == "accept"
                                        else "reject"),
           "acceptance", args.tip_receipt,
           ["--manifest", args.manifest, "--expect-revision", tip_rev],
           want)
    expect("P1b genuine tip receipt — regression mode valid",
           "regression", args.tip_receipt, common, "accept")
    expect("P1c genuine tip receipt — structural mode valid",
           "structural", args.tip_receipt, [], "accept")
    expect("P2a historical FAIL receipt — valid regression evidence",
           "regression", args.fail_receipt,
           ["--manifest", args.manifest,
            "--runner", os.path.join(tmp, "runner-v1.py")]
           if v1_path else ["--manifest", args.manifest],
           "accept")
    expect("P2b historical FAIL receipt — NOT acceptance",
           "acceptance", args.fail_receipt,
           ["--manifest", args.manifest, "--expect-revision",
            hist["revision"]],
           "reject")

    # --- Cases 14-18: artifact integrity ----------------------------------
    man = load(args.manifest)
    art = man.get("artifacts") or {}
    ev_manifest_rel = art.get("manifest")
    ev_manifest_abs = (os.path.join(os.path.dirname(
        os.path.abspath(args.manifest)), ev_manifest_rel)
        if ev_manifest_rel else None)

    if ev_manifest_abs and os.path.isfile(ev_manifest_abs):
        am = load(ev_manifest_abs)
        # screenshot_dir is relative to the GOVERNANCE manifest's directory
        art_dir = os.path.join(os.path.dirname(
            os.path.abspath(args.manifest)), art.get("screenshot_dir", ""))
        fx = os.path.join(tmp, "artfx", "evidence")
        os.makedirs(os.path.join(fx, "screenshots"), exist_ok=True)
        shots = copy.deepcopy(am["screenshots"])
        # Real bytes for the first entry so the positive case is genuine.
        first = shots[0]
        shutil.copyfile(os.path.join(art_dir, first["filename"]),
                        os.path.join(fx, "screenshots", first["filename"]))
        for s in shots[1:]:
            with open(os.path.join(fx, "screenshots", s["filename"]),
                      "wb") as fh:
                fh.write(minimal_png())
            s["sha256"] = hashlib.sha256(
                open(os.path.join(fx, "screenshots", s["filename"]),
                     "rb").read()).hexdigest()
        real_am = {"revision": tip_rev, "screenshots": shots}
        fx_man = copy.deepcopy(man)
        fx_man["artifacts"] = {"manifest": "evidence/manifest.json",
                               "screenshot_dir": "evidence/screenshots",
                               "required_screenshots": [
                                   s["id"] for s in shots]}
        dump(fx_man, os.path.join(tmp, "artfx", "governance.json"))
        dump(real_am, os.path.join(fx, "manifest.json"))
        artfx = ["--manifest", os.path.join(tmp, "artfx", "governance.json"),
                 "--expect-revision", tip_rev]

        expect("P3 genuine artifacts verified",
               "artifacts", "", artfx, "accept")

        miss = copy.deepcopy(real_am)
        os.remove(os.path.join(fx, "screenshots", shots[1]["filename"]))
        expect("14 missing screenshot file",
               "artifacts", "", artfx, "reject")

        bad_hash = copy.deepcopy(real_am)
        bad_hash["screenshots"][0]["sha256"] = "0" * 64
        dump(bad_hash, os.path.join(fx, "manifest.json"))
        shutil.copyfile(os.path.join(art_dir, first["filename"]),
                        os.path.join(fx, "screenshots", first["filename"]))
        expect("15 incorrect screenshot checksum",
               "artifacts", "", artfx, "reject")

        bad_path = copy.deepcopy(real_am)
        bad_path["screenshots"][0]["filename"] = "../escape.png"
        dump(bad_path, os.path.join(fx, "manifest.json"))
        expect("16 invalid screenshot path",
               "artifacts", "", artfx, "reject")

        other_rev = copy.deepcopy(real_am)
        other_rev["revision"] = "a" * 40
        for s in other_rev["screenshots"]:
            s["revision"] = "a" * 40
        dump(other_rev, os.path.join(fx, "manifest.json"))
        shutil.copyfile(os.path.join(art_dir, first["filename"]),
                        os.path.join(fx, "screenshots", first["filename"]))
        expect("17 manifest describing a different implementation revision",
               "artifacts", "", artfx, "reject")
    else:
        deferred += ["14", "15", "16", "17", "P3 (evidence manifest not "
                     "captured yet)"]

    # --- Case 18: receipt invalidated by later executable changes ---------
    if os.path.isfile(args.runner):
        try:
            head_now = subprocess.run(
                ["git", "rev-parse", "HEAD"], cwd=HERE,
                capture_output=True, text=True, timeout=15).stdout.strip()
        except Exception:
            head_now = None
        if head_now and head_now != tip_rev:
            expect("18 receipt bound to an older revision than the current "
                   "implementation HEAD",
                   "acceptance", args.tip_receipt,
                   ["--manifest", args.manifest,
                    "--expect-revision", head_now],
                   "reject")
        else:
            deferred.append("18 (tip receipt already bound to HEAD)")

    shutil.rmtree(tmp, ignore_errors=True)

    print("\n=== adversarial verifier battery results ===")
    mismatches = 0
    for name, mode, want, verdict, rc, out in results:
        print("[%s] %s (mode=%s, want=%s, exit=%d)"
              % (verdict, name, mode, want, rc))
        if verdict == "MISMATCH":
            mismatches += 1
            tail = (out or "").strip().splitlines()[-6:]
            for line in tail:
                print("      | " + line)
    for d in deferred:
        print("[DEFERRED] %s" % d)
    print("executed: %d   mismatches: %d   deferred: %d"
          % (len(results), mismatches, len(deferred)))
    if mismatches:
        print("verdict: BATTERY FAILURE — the verifier accepted a forgery "
              "or rejected honest evidence")
        return 1
    print("verdict: verifier rejected every forgery and accepted only "
          "honest evidence")
    return 0


if __name__ == "__main__":
    sys.exit(main())
