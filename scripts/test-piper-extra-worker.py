#!/usr/bin/env python3
"""Pure local worker contracts: synthetic bytes only, no model dependency/import/inference."""
import copy
import hashlib
import json
import os
from pathlib import Path
import runpy
import sys
import tempfile
import unittest

WORKER = runpy.run_path(str(Path(__file__).with_name("story-local-tts.py")))
MANIFEST = WORKER["EXTRA_PIPER_MANIFEST"]
IDS = ("en_US-mike-medium", "en_US-john-medium", "en_US-kristin-medium",
       "en_US-ljspeech-medium", "en_GB-alba-medium", "ar_JO-clartts-medium")


def sha(value):
    return hashlib.sha256(value).hexdigest()


class WorkerContracts(unittest.TestCase):
    def test_exact_ids_and_purpose(self):
        self.assertEqual(tuple(MANIFEST["voices"]), IDS)
        self.assertEqual(MANIFEST["revision"], "b35e8d70c72a6e090b48d2886a80bce91d8a9593")
        self.assertEqual(MANIFEST["sampleRate"], 22050)
        with tempfile.TemporaryDirectory() as tmp:
            request = Path(tmp) / "req.json"
            def check(voice, purpose=None):
                obj = {"voice": voice, "texts": ["fictional sample"]}
                if purpose is not None:
                    obj["purpose"] = purpose
                request.write_text(json.dumps(obj), encoding="utf8")
                return WORKER["checked_request"](request)
            for ident in IDS:
                voice = "piper:" + ident
                entry = MANIFEST["voices"][ident]
                self.assertEqual(set(entry["sha256"]), {"model", "config", "card"})
                self.assertTrue(all(len(digest) == 64 for digest in entry["sha256"].values()))
                for purpose in ("audition", "project"):
                    self.assertEqual(check(voice, purpose), (voice, ["fictional sample"], purpose))
                with self.assertRaises(ValueError):
                    check(voice)
            self.assertEqual(check("piper:en_US-joe-medium")[0], "piper:en_US-joe-medium")
            self.assertEqual(check("kokoro:am_michael")[0], "kokoro:am_michael")
            for invalid in ("PIPER:en_US-mike-medium", " piper:en_US-mike-medium",
                            "piper:../en_US-mike-medium", "piper:unknown", "piper:en_US-mike-medium/"):
                with self.assertRaises(ValueError):
                    check(invalid, "audition")

    def test_verified_copy_is_exclusive_bounded_and_regular(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "selected").mkdir()
            selected = root / "selected"
            content = b"synthetic bytes"
            (selected / "fixture").write_bytes(content)
            (selected / "empty").write_bytes(b"")
            (selected / "oversize").write_bytes(b"x" * 65)
            (selected / "link").symlink_to(selected / "fixture")
            os.mkfifo(selected / "fifo")
            fd = WORKER["open_model_dir"](root, "selected")
            try:
                dest = root / "copy"
                self.assertEqual(WORKER["copy_verified_model_file"](fd, "fixture", dest, sha(content), 64), sha(content))
                self.assertEqual(dest.read_bytes(), content)
                self.assertEqual(dest.stat().st_mode & 0o777, 0o600)
                (selected / "fixture").write_bytes(b"changed source")
                self.assertEqual(dest.read_bytes(), content)
                with self.assertRaises(FileExistsError):
                    WORKER["copy_verified_model_file"](fd, "fixture", dest, sha(b"changed source"), 64)
                for name in ("empty", "oversize", "link", "fifo", "../fixture"):
                    with self.assertRaises((ValueError, OSError)):
                        WORKER["copy_verified_model_file"](fd, name, root / ("failed-" + name.replace("/", "_")), sha(content), 64)
                with self.assertRaisesRegex(ValueError, "SHA-256"):
                    WORKER["copy_verified_model_file"](fd, "fixture", root / "mismatch", sha(content), 64)
                self.assertEqual(dest.read_bytes(), content)
            finally:
                os.close(fd)
            (root / "symlink-dir").symlink_to(selected, target_is_directory=True)
            for directory, relative in ((root / "symlink-dir", "selected"), (root, "symlink-dir"),
                                        (root, "../selected"), (Path("relative"), "selected")):
                with self.assertRaises((ValueError, OSError)):
                    WORKER["open_model_dir"](directory, relative)

    def test_actual_pin_fails_before_model_import_and_stub_proof_binds_copy(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            dst = root / "out"
            dst.mkdir()
            ident = IDS[0]
            voice = "piper:" + ident
            entry = MANIFEST["voices"][ident]
            directory = root / entry["relativeDir"]
            directory.mkdir(parents=True)
            values = {"model": b"synthetic onnx", "config": b'{"num_speakers":1,"audio":{"sample_rate":22050}}', "card": b"synthetic fixture card"}
            names = {"model": ident + ".onnx", "config": ident + ".onnx.json", "card": "MODEL_CARD"}
            for kind, value in values.items():
                (directory / names[kind]).write_bytes(value)
            with self.assertRaisesRegex(ValueError, "SHA-256"):
                WORKER["stage_extra_piper"](root, voice, dst)
            # Test only: exercise positive copy/report logic against synthetic
            # byte pins in this process. Production requests cannot set pins.
            stage = WORKER["stage_extra_piper"]
            original = stage.__globals__["EXTRA_PIPER_MANIFEST"]
            fixture = copy.deepcopy(original)
            fixture["voices"][ident]["sha256"] = {kind: sha(v) for kind, v in values.items()}
            stage.__globals__["EXTRA_PIPER_MANIFEST"] = fixture
            try:
                paths, report = stage(root, voice, dst)
                self.assertEqual(report, {"model": f"Piper/{ident}@{original['revision']}", "revision": original["revision"], "sha256": {kind: sha(v) for kind, v in values.items()}})
                for kind, path in paths.items():
                    self.assertEqual(path.read_bytes(), values[kind])
                    self.assertTrue(path.is_relative_to(dst))
                # Other five voices are not needed or copied.
                self.assertEqual(set(paths), {"model", "config", "card"})
                self.assertFalse((root / original["voices"][IDS[1]]["relativeDir"]).exists())
                self.assertNotIn("onnxruntime", sys.modules)
                self.assertNotIn("piper_tts", sys.modules)
            finally:
                stage.__globals__["EXTRA_PIPER_MANIFEST"] = original


if __name__ == "__main__":
    unittest.main(verbosity=2)
