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
import stat
import tempfile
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
# Only these stock names were checked in the pinned v1.0 bank. The other
# bank entries are deliberately not executable Studio voices.
KOKORO_AUDITION_LANG = {
    'af_heart': 'en-us', 'af_bella': 'en-us', 'af_nicole': 'en-us',
    'af_sky': 'en-us', 'af_sarah': 'en-us', 'am_adam': 'en-us',
    'am_michael': 'en-us', 'am_echo': 'en-us', 'am_eric': 'en-us',
    'bf_emma': 'en-gb', 'bf_isabella': 'en-gb', 'bm_george': 'en-gb', 'bm_lewis': 'en-gb',
}
PACKAGES = {'kokoro-onnx': '0.7.0', 'piper-tts': '1.9.2', 'onnxruntime': '1.32.0'}
MAX_PARTS = 180
MAX_CHARS = 18000
MAX_PART_CHARS = 1000
MAX_SECONDS = 600

# The same checked-in pin manifest is imported by Studio's stock catalog.
# No request can set a model path, hash, locale or inference parameters.
EXTRA_PIPER_MANIFEST = json.loads(Path(__file__).with_name('local-piper-extra-manifest.json').read_text(encoding='utf8'))
if EXTRA_PIPER_MANIFEST.get('schemaVersion') != 1:
    raise ValueError('unsupported extra Piper manifest')


def extra_piper(voice):
    if not isinstance(voice, str) or not voice.startswith('piper:'):
        return None
    return EXTRA_PIPER_MANIFEST['voices'].get(voice[6:])


def open_model_dir(root, relative):
    # Open path components from the root directory, never resolving or
    # following symlinks. Use dir_fd for the selected, pinned relative path.
    if not root.is_absolute() or any(p in ('.', '..') for p in root.parts[1:]):
        raise ValueError('extra Piper directory must be an absolute path')
    suffix = relative.split('/')
    if any(not part or part in ('.', '..') for part in suffix):
        raise ValueError('invalid pinned Piper directory')
    flags = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW
    fd = os.open(root.anchor, flags)
    try:
        for component in [*root.parts[1:], *suffix]:
            child = os.open(component, flags, dir_fd=fd)
            os.close(fd)
            fd = child
        return fd
    except Exception:
        os.close(fd)
        raise


def copy_verified_model_file(directory_fd, filename, destination, expected, limit):
    # Hash the actual bytes loaded, not a path that can change after hashing.
    # O_NONBLOCK avoids waiting on an unexpected FIFO; fstat requires a file.
    if '/' in filename or filename in ('', '.', '..'):
        raise ValueError('invalid pinned Piper filename')
    fd = os.open(filename, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=directory_fd)
    try:
        info = os.fstat(fd)
        if not stat.S_ISREG(info.st_mode) or not 0 < info.st_size <= limit:
            raise ValueError('extra Piper file size or kind is invalid')
        count = 0
        digest = hashlib.sha256()
        target = os.open(destination, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
        with os.fdopen(target, 'wb') as out:
            while True:
                chunk = os.read(fd, min(1024 * 1024, limit - count + 1))
                if not chunk:
                    break
                count += len(chunk)
                if count > limit:
                    raise ValueError('extra Piper file exceeded bounds')
                digest.update(chunk)
                out.write(chunk)
        actual = digest.hexdigest()
        if count != info.st_size or actual != expected:
            raise ValueError('extra Piper SHA-256 or length mismatch')
        return actual
    finally:
        os.close(fd)


def stage_extra_piper(root, voice, private_out):
    entry = extra_piper(voice)
    if entry is None:
        raise ValueError('unknown extra Piper voice')
    ident = voice[6:]
    prefix = Path(tempfile.mkdtemp(prefix='piper-verified-', dir=private_out))
    filenames = {'model': ident + '.onnx', 'config': ident + '.onnx.json', 'card': 'MODEL_CARD'}
    staged = {}
    hashes = {}
    directory_fd = open_model_dir(root, entry['relativeDir'])
    try:
        for kind, filename in filenames.items():
            target = prefix / filename
            hashes[kind] = copy_verified_model_file(directory_fd, filename, target, entry['sha256'][kind], EXTRA_PIPER_MANIFEST['fileLimits'][kind])
            staged[kind] = target
    finally:
        os.close(directory_fd)
    config = json.loads(staged['config'].read_text(encoding='utf8'))
    if config.get('num_speakers') != 1 or config.get('audio', {}).get('sample_rate') != EXTRA_PIPER_MANIFEST['sampleRate']:
        raise ValueError('extra Piper config is not the pinned single speaker rate')
    revision = EXTRA_PIPER_MANIFEST['revision']
    return staged, {'model': f'Piper/{ident}@{revision}', 'revision': revision, 'sha256': hashes}


def checked_files(root, voice):
    result = {}
    # checked_request already required an allowed purpose and stock ID.
    model_key = 'kokoro:am_michael' if voice.startswith('kokoro:') else voice
    for filename, expected in MODELS[model_key].items():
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
    purpose = data.get('purpose')
    if purpose not in (None, 'audition', 'project') or not isinstance(voice, str):
        raise ValueError('unsupported voice purpose')
    allowed = voice in MODELS or (purpose in ('audition', 'project') and ((voice.startswith('kokoro:') and voice[7:] in KOKORO_AUDITION_LANG) or extra_piper(voice) is not None))
    if not allowed or not isinstance(texts, list) or not 1 <= len(texts) <= MAX_PARTS:
        raise ValueError('unsupported voice or number of narration parts')
    if not all(isinstance(t, str) and 0 < len(t.strip()) <= MAX_PART_CHARS for t in texts):
        raise ValueError('invalid narration part length')
    if sum(len(t) for t in texts) > MAX_CHARS:
        raise ValueError('narration too large')
    if purpose == 'audition' and (len(texts) != 1 or len(texts[0]) > 300):
        raise ValueError('audition exceeds bounds')
    return voice, texts, purpose


def kokoro_selection(voice):
    stock_id = voice[7:]
    return stock_id, KOKORO_AUDITION_LANG[stock_id]


def validate_stock_bank(bank, stock_id):
    if stock_id not in bank.files or bank[stock_id].shape != (510, 1, 256):
        raise ValueError('stock voice missing or invalid in pinned bank')


def create_kokoro_audio(model, text, voice):
    stock_id, lang = kokoro_selection(voice)
    return model.create(text, voice=stock_id, speed=1.0, lang=lang)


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
        voice, texts, purpose = checked_request(args.request)
        extra = extra_piper(voice)
        extra_proof = None
        if extra is not None:
            files, extra_proof = stage_extra_piper(args.model_dir, voice, out)
        else:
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
            stock_id, _ = kokoro_selection(voice)
            # Check the actual verified NPZ bank entry before inference. Never
            # accept a path, blend, custom vector or missing name as a voice.
            if purpose in ('audition', 'project'):
                with np.load(files['voices-v1.0.bin'], allow_pickle=False) as bank:
                    validate_stock_bank(bank, stock_id)
            model = Kokoro.from_session(session, str(files['voices-v1.0.bin']))
            def synthesize(text, path):
                audio, sample_rate = create_kokoro_audio(model, text, voice)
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
            if extra is not None:
                model = PiperVoice.load(files['model'], config_path=files['config'], use_cuda=False)
                config = SynthesisConfig(length_scale=1.0, noise_scale=extra['noiseScale'], noise_w_scale=extra['noiseWScale'], sentence_silence=0.25)
            else:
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
                if f.getsampwidth() != 2 or f.getnchannels() != 1 or f.getcomptype() != 'NONE' or samples < 1 or (extra is not None and sample_rate != EXTRA_PIPER_MANIFEST['sampleRate']):
                    raise ValueError('invalid worker WAV')
                seconds = samples / sample_rate
                if not math.isfinite(seconds) or not 0 < seconds <= 120:
                    raise ValueError('invalid narration duration')
                total_seconds += seconds
            if total_seconds > MAX_SECONDS:
                raise ValueError('narration exceeded duration budget')
            durations.append({'frames': samples, 'sampleRate': sample_rate, 'wallMs': round((time.monotonic() - started) * 1000)})
        (out / 'receipt.json').write_text(json.dumps({'voice': voice, **({'purpose': purpose} if purpose is not None else {}), **({'extraModel': extra_proof} if extra_proof is not None else {}), 'modelLoadMs': load_ms, 'parts': durations, 'maxRssKiB': resource.getrusage(resource.RUSAGE_SELF).ru_maxrss}), encoding='utf8')
    except Exception:
        # Never expose narration text, executable paths, environment or model data.
        error_path.write_text(json.dumps({'phase': phase}), encoding='utf8')
        raise SystemExit(1)


if __name__ == '__main__':
    main()
