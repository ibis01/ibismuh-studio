#!/usr/bin/env python3
"""UX-02-FI-R3 WP11 — receipt integrity checker.

Recomputes every derived field of a UX-02-FI-A test receipt from its raw
assertion rows and journey outcomes and verifies internal consistency,
using exactly the honesty gates implemented by the runner
(ux-02-fia-browser-tests.py, WP5):

  * assertions_total / _passed / _failed match the `results` rows
  * journeys_executed counts every ATTEMPTED journey — i.e. all keys of
    `journey_outcomes`, whose statuses are 'executed' or 'exception'
  * missing_journeys == REQUIRED_JOURNEYS minus attempted journey names
  * success / exit_code follow the runner's gate:
      failed == 0 and results non-empty and no unexpected errors
      and no missing journeys and no 'exception' outcomes
      and no launch/receipt-write problems
  * runner_checksum_sha256 matches the SHA-256 of the runner file that
    produced the receipt (pass the runner path via --runner)
  * revision is present and non-empty

A receipt that is internally INCONSISTENT is treated as fabricated and
fails the check, regardless of whether its headline says PASS or FAIL.
A receipt that is internally consistent but records a FAIL outcome is
honest evidence (used by the three-revision regression set) and passes
the consistency check, reported as `consistent (outcome=FAIL)`.

Usage:
  python3 receipt-integrity-check.py --runner ux-02-fia-browser-tests.py \
      receipt1.json [receipt2.json ...]

Exit codes: 0 = all receipts consistent; 1 = at least one inconsistent
or unreadable.
"""

import argparse
import hashlib
import json
import sys


def check_receipt(path, runner_path):
    problems = []
    try:
        with open(path, "r", encoding="utf-8") as fh:
            r = json.load(fh)
    except (OSError, ValueError) as exc:
        return None, ["unreadable receipt (%s): %s" % (path, exc)]

    results = r.get("results") or []
    total = len(results)
    passed = sum(1 for row in results if row.get("pass") is True)
    failed = total - passed

    if r.get("assertions_total") != total:
        problems.append("assertions_total=%r but results has %d rows"
                        % (r.get("assertions_total"), total))
    if r.get("assertions_passed") != passed:
        problems.append("assertions_passed=%r but %d rows pass"
                        % (r.get("assertions_passed"), passed))
    if r.get("assertions_failed") != failed:
        problems.append("assertions_failed=%r but %d rows fail"
                        % (r.get("assertions_failed"), failed))

    outcomes = r.get("journey_outcomes") or {}
    attempted = set(outcomes.keys())
    exceptions = sorted(k for k, v in outcomes.items() if v == "exception")
    unknown = sorted(v for v in set(outcomes.values())
                     if v not in ("executed", "exception"))
    if unknown:
        problems.append("journey_outcomes carry unknown statuses: %r"
                        % unknown)
    if r.get("journeys_executed") != len(attempted):
        problems.append("journeys_executed=%r but %d journeys were attempted"
                        % (r.get("journeys_executed"), len(attempted)))

    required = set(r.get("required_journeys") or [])
    recomputed_missing = sorted(required - attempted)
    if sorted(r.get("missing_journeys") or []) != recomputed_missing:
        problems.append("missing_journeys=%r does not match recomputed %r"
                        % (r.get("missing_journeys"), recomputed_missing))
    if r.get("journeys_required") != len(required):
        problems.append("journeys_required=%r but required_journeys has %d"
                        % (r.get("journeys_required"), len(required)))

    recomputed_success = (
        failed == 0
        and total > 0
        and not (r.get("unexpected_errors") or [])
        and not recomputed_missing
        and not exceptions
        and not r.get("launch_failure")
        and not r.get("receipt_write_problem")
    )
    if r.get("success") is not recomputed_success:
        problems.append("success=%r is inconsistent with the runner's "
                        "honesty gates (recomputed %r)"
                        % (r.get("success"), recomputed_success))
    if r.get("exit_code") != (0 if recomputed_success else 1):
        problems.append("exit_code=%r is inconsistent with the honesty "
                        "gates (recomputed %d)"
                        % (r.get("exit_code"), 0 if recomputed_success else 1))

    if not r.get("revision"):
        problems.append("revision field missing or empty")

    if runner_path:
        try:
            with open(runner_path, "rb") as fh:
                digest = hashlib.sha256(fh.read()).hexdigest()
            if r.get("runner_checksum_sha256") != digest:
                problems.append("runner_checksum_sha256 does not match "
                                "%s (%s...)" % (runner_path, digest[:16]))
        except OSError as exc:
            problems.append("cannot hash runner (%s): %s" % (runner_path, exc))

    outcome = "PASS" if recomputed_success else "FAIL"
    return outcome, problems


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[1])
    ap.add_argument("receipts", nargs="+")
    ap.add_argument("--runner", default=None,
                    help="runner .py file the receipts must checksum-match")
    args = ap.parse_args()

    any_bad = False
    for path in args.receipts:
        outcome, problems = check_receipt(path, args.runner)
        if problems:
            any_bad = True
            print("INCONSISTENT  %s" % path)
            for p in problems:
                print("    - %s" % p)
        else:
            print("consistent (outcome=%s)  %s" % (outcome, path))

    if any_bad:
        print("verdict: FABRICATION OR CORRUPTION DETECTED")
        return 1
    print("verdict: all receipts internally consistent")
    return 0


if __name__ == "__main__":
    sys.exit(main())
