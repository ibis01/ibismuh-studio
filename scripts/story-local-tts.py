#!/usr/bin/env python3
"""Offline Story narration worker. Invoked by Node using fixed argv; no network or shell.
Model files are operator-provisioned outside the repository and hash-pinned before loading.
"""
import argparse
import hashlib
import importlib.metadata
import json
import math
import os
from pathlib import Path
import resource
import time
import wave

MODELS = {
    'kokoro:am_michael': {
        'kokoro-v1.0.onnx': 'beb0d1848dee9a49da392cc3df26958d46cfa35d321edf434f52949153f0df3a',
        'voices-v1.0.bin': 'bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d',
    },
    'piper:en_US-joe-medium': {
        'piper-joe.onnx': 'abf4b998e34045cbd00eaf050de2de620f81ded6eb8b85a24b022a1c2b3f08d2',
        'piper-joe.onnx.json': '9b91a652090ffa8a49e36569afa9acc8ead2b3a22a950e8e6ca11914f3e85d56',
    },
}
PACKAGES = {'kokoro-onnx': '0.7.0', 'piper-tts': '1.9.2', 'onnxruntime': '1.32.0'}
MAX_PARTS = 180
MAX_CHARS = 18000
MAX_PART_CHARS = 1000
MAX_SECONDS = 600


def checked_files(root, voice):
    result = {}
    for filename, expected in MODELS[voice].items():
        path = (root / filename).resolve(strict=True)
        if path.parent != root or not path.is_file():
            raise ValueError('model file must be inside configured model directory')
        with path.open('rb') as f:
            actual = hashlib.file_digest(f, 'sha256').hexdigest()
        if actual != expected:
            raise ValueError('model SHA-256 mismatch')
        result[filename] = path
    return result


def checked_request(path):
    if path.stat().st_size > 130000:
        raise ValueError('request too large')
    data = json.loads(path.read_text(encoding='utf8'))
    voice, texts = data.get('voice'), data.get('texts')
    if voice not in MODELS or not isinstance(texts, list) or not 1 <= len(texts) <= MAX_PARTS:
        raise ValueError('unsupported voice or number of narration parts')
    if not all(isinstance(t, str) and 0 < len(t.strip()) <= MAX_PART_CHARS for t in texts):
        raise ValueError('invalid narration part length')
    if sum(len(t) for t in texts) > MAX_CHARS:
        raise ValueError('narration too large')
    return voice, texts


def package_version(package):
    if importlib.metadata.version(package) != PACKAGES[package]:
        raise ValueError('local inference package version does not match the pinned runtime')


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--model-dir', required=True, type=Path)
    parser.add_argument('--request', required=True, type=Path)
    parser.add_argument('--out', required=True, type=Path)
    args = parser.parse_args()
    out = args.out.resolve(strict=True)
    error_path = out / 'error.json'
    phase = 'configuration'
    try:
        voice, texts = checked_request(args.request)
        root = args.model_dir.resolve(strict=True)
        if not root.is_dir():
            raise ValueError('local model directory unavailable')
        files = checked_files(root, voice)
        package_version('onnxruntime')
        phase = 'model-load'
        started = time.monotonic()
        if voice.startswith('kokoro:'):
            package_version('kokoro-onnx')
            import numpy as np
            import onnxruntime as ort
            from kokoro_onnx import Kokoro
            ort.disable_telemetry_events()
            options = ort.SessionOptions()
            options.intra_op_num_threads = 4
            options.inter_op_num_threads = 1
            session = ort.InferenceSession(str(files['kokoro-v1.0.onnx']), sess_options=options, providers=['CPUExecutionProvider'])
            if session.get_providers() != ['CPUExecutionProvider']:
                raise ValueError('unexpected inference provider')
            model = Kokoro.from_session(session, str(files['voices-v1.0.bin']))
            def synthesize(text, path):
                audio, sample_rate = model.create(text, voice='am_michael', speed=1.0, lang='en-us')
                if sample_rate != 24000 or audio.ndim != 1 or not np.all(np.isfinite(audio)) or not np.any(audio):
                    raise ValueError('invalid Kokoro audio')
                # Preserve amplitude below clipping; final Story mixer owns loudness normalization.
                samples = np.clip(audio, -1.0, 1.0)
                pcm = (samples * 32767).astype('<i2').tobytes()
                with wave.open(str(path), 'wb') as f:
                    f.setparams((1, 2, sample_rate, 0, 'NONE', 'not compressed'))
                    f.writeframes(pcm)
        else:
            package_version('piper-tts')
            import onnxruntime as ort
            from piper_tts import PiperVoice, SynthesisConfig
            ort.disable_telemetry_events()
            model = PiperVoice.load(files['piper-joe.onnx'], config_path=files['piper-joe.onnx.json'], use_cuda=False)
            config = SynthesisConfig(length_scale=1.2, sentence_silence=0.25)
            def synthesize(text, path):
                with wave.open(str(path), 'wb') as f:
                    model.synthesize_wav(text, f, syn_config=config)
        load_ms = round((time.monotonic() - started) * 1000)
        phase = 'synthesis'
        durations = []
        total_seconds = 0.0
        for i, text in enumerate(texts):
            path = out / f'{i:03d}.wav'
            started = time.monotonic()
            synthesize(text.strip(), path)
            with wave.open(str(path), 'rb') as f:
                samples = f.getnframes()
                sample_rate = f.getframerate()
                if f.getsampwidth() != 2 or f.getnchannels() != 1 or f.getcomptype() != 'NONE' or samples < 1:
                    raise ValueError('invalid worker WAV')
                seconds = samples / sample_rate
                if not math.isfinite(seconds) or not 0 < seconds <= 120:
                    raise ValueError('invalid narration duration')
                total_seconds += seconds
            if total_seconds > MAX_SECONDS:
                raise ValueError('narration exceeded duration budget')
            durations.append({'frames': samples, 'sampleRate': sample_rate, 'wallMs': round((time.monotonic() - started) * 1000)})
        (out / 'receipt.json').write_text(json.dumps({'voice': voice, 'modelLoadMs': load_ms, 'parts': durations, 'maxRssKiB': resource.getrusage(resource.RUSAGE_SELF).ru_maxrss}), encoding='utf8')
    except Exception:
        # Never expose narration text, executable paths, environment or model data.
        error_path.write_text(json.dumps({'phase': phase}), encoding='utf8')
        raise SystemExit(1)


if __name__ == '__main__':
    main()
