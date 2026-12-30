# Local Story narration (KB-04 follow-up)

The Story project Voice selector carries two explicit opt-in IDs: `kokoro:am_michael` (selected for the bridge benchmark) and `piper:en_US-joe-medium` (lighter alternative). Old Story projects and every other lane retain the existing voice default and provider behavior. A local choice cannot silently fall back to Flite or any remote service. With no setup, generation fails with a clear 503. The option label says operator setup is required.

## Operator provisioning (local machine; no paid inference)

Create a Python 3.12 virtual environment **outside** this repo, and install exact tested inference packages:

```sh
python3 -m venv /your/local/venv
/your/local/venv/bin/pip install kokoro-onnx==0.7.0 piper-tts==1.9.2 onnxruntime==1.32.0
```

Provision the following downloadable model files to an absolute directory outside the repo. These are direct public model downloads, not inference API calls. No model binaries or generated media are bundled into Studio.

| Filename in model directory | Versioned source | SHA-256 |
| --- | --- | --- |
| `kokoro-v1.0.onnx` | [Kokoro ONNX release model-files-v1.1](https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.1) | `beb0d1848dee9a49da392cc3df26958d46cfa35d321edf434f52949153f0df3a` |
| `voices-v1.0.bin` | [Kokoro ONNX release model-files-v1.1](https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.1) | `bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d` |
| `piper-joe.onnx` | [en_US-joe-medium.onnx at pinned source rev](https://huggingface.co/rhasspy/piper-voices/blob/6992629d6fdfcf57cbf19cae34e747a532a390f6/en/en_US/joe/medium/en_US-joe-medium.onnx) | `abf4b998e34045cbd00eaf050de2de620f81ded6eb8b85a24b022a1c2b3f08d2` |
| `piper-joe.onnx.json` | [en_US-joe-medium.onnx.json at pinned source rev](https://huggingface.co/rhasspy/piper-voices/blob/6992629d6fdfcf57cbf19cae34e747a532a390f6/en/en_US/joe/medium/en_US-joe-medium.onnx.json) | `9b91a652090ffa8a49e36569afa9acc8ead2b3a22a950e8e6ca11914f3e85d56` |

Set `IBISMUH_LOCAL_TTS_PYTHON` to that environment's absolute Python executable and `IBISMUH_LOCAL_TTS_MODEL_DIR` to the directory holding those exact filenames. Hashes are checked before every model load; only CPU inference is selected. Kokoro 82M weights and voices are Apache-2.0 per [upstream model card](https://huggingface.co/hexgrad/Kokoro-82M). Piper engine is [GPL-3.0](https://github.com/OHF-Voice/piper1-gpl), a separately provisioned process; its Joe model is distributed in the MIT-tagged model repository and the [voice-specific model card](https://huggingface.co/rhasspy/piper-voices/blob/6992629d6fdfcf57cbf19cae34e747a532a390f6/en/en_US/joe/medium/MODEL_CARD) declares CC0 source and base training data. Distribution of a bundled runtime requires reviewing its full license obligations; this repo does not distribute it. Models use stock named synthetic voices, not voice cloning.

Create or edit a Story project through the normal Voice selector, compile, and run Generate narration. One Python process loads the verified model once for a bounded batch of sentence-level PCM WAVs. Every measured span is derived from cumulative PCM sample count; no word timestamps are fabricated. Audio receipts pin the audio bytes, voice/model and canonical source narration hash; editing voice or text cannot reuse a stale local receipt. The existing Story final mix owns loudness normalization. Rendering still requires measured narration for the chosen local voice. Local synthesis is limited to 180 nonempty parts, 1,000 characters/part, 18,000 characters overall, ten minutes of output, 25-minute process deadline, and one active batch per Node process. The subprocess uses fixed arguments, a private temporary request/output directory, a restricted environment without remote provider credentials, and bounded output. The operator should allow sufficient CPU/RAM and configure host ingress/request timeout for long narration jobs; no production deployment or hosted voice service is claimed.

## Local provider-adapter bench (two sentence batch)

On Dot's CPU sandbox, the exact pinned models produced real PCM WAVs from “A bridge connects two banks.” and “An arch spreads weight into its foundations.” Kokoro model + bank 353.7 MB; Piper model + config 63.2 MB. Same-process second sentence reused the loaded model. The timings are sample-dependent and machine-dependent, not a promise of deployment speed.

| Voice | Model load | First sentence | Warm second sentence | Peak RSS | Measured WAV durations |
| --- | ---: | ---: | ---: | ---: | --- |
| Kokoro Michael | 7.184s | 7.715s | 15.894s | 524244 KiB | 1.984s, 2.795s @24kHz mono |
| Piper Joe | 8.452s | 3.258s | 1.942s | 218932 KiB | 2.299s, 3.309s @22.05kHz mono |

These are the production provider adapter's measured outputs, not outside audio clips. Contract tests validate voice selection, no configured-cloud fallback, stale text/voice rejection, and exact PCM boundaries without downloading models on CI. Full Story workflow evidence is recorded separately.

## Direct Voice Studio stock auditions (audition-only expansion)

The installed **same** `kokoro-v1.0.onnx` and `voices-v1.0.bin` (the SHA-256 pins above) support the 13 existing Studio stock names. The owner's installed bank was inspected read-only: exact bank SHA-256 matched, NPZ format, 54 entries, all 13 allowed names present with shape `(510, 1, 256)`; no embeddings or audio copied, no synthesis executed. The [upstream voice table](https://huggingface.co/hexgrad/Kokoro-82M/blob/c3327e9bac3dbe55779397bfa82de0f8806fb3bc/VOICES.md) differentiates American and British voices. The installed worker selects only:

- American English (`en-us`): Heart, Bella, Nicole, Sky, Sarah, Adam, Michael, Echo, Eric.
- British English (`en-gb`): Emma, Isabella, George, Lewis.

In **Voice Studio**, search a name and choose the row marked **Direct local**, rather than the separate HTTP server row. A name with **Files found · test needed** means only the operator runtime and pinned filenames are present; the selected voice's actual bank membership, shape, model hash, package versions and PCM receipt are verified on audition. No auto-play or batch generation. Each request is limited to one text of at most 300 characters, fixed native pace, one active local worker, 45-second deadline and no HTTP or paid fallback. Each distinct stock identity has an exact worker model name; no cloning or voice blending. No new packages, models, or setup path required if the existing pinned installation is verified. Other bank entries are intentionally not exposed. Piper Joe remains the only implemented direct Piper voice; other Piper voices would require separate model and config files plus review.

In the initial audition-only expansion, the twelve new Kokoro voices were **audition only**. At that milestone, project narration choices (Story, local Classic and authored Slides), voice receipts and already-produced outputs remain limited to the existing Michael/Joe behavior. Full-scene narration expansion is documented separately below. Synthetic worker/browser checks verify routing and guardrails, not actual voice quality. The user can explicitly audition each stock voice after updating the accepted application; no automatic multi-voice test is needed.

## Native stock narration selection: Story and authored Slides only

The 13 verified Kokoro names and existing Piper Joe now share the same explicit project stock registry for native Story and authored Slides V4–V6. All new IDs remain namespaced; no default is changed and no HTTP provider choice or legacy lane is widened. Classic retains its existing two local voices (Michael and Joe), until a separate verified expansion. The existing immutable authored deck fingerprint, measured sample-window receipt, selected model identity and explicit narration approval govern Slides; changing voice creates a new revision without inheriting the previous voice's approval. New Story stock narration uses hash-addressed measured PCM plus the existing admission/plan CAS guards so it cannot overwrite a prior take or publish an out-of-date selection. Existing Story Michael/Joe and local Classic storage/receipt behavior are retained. Unknown local namespace or unsupported lane refuses rather than selecting a cloud default. The existing pinned CPU worker validates every new project stock voice's actual bank entry and explicit project-purpose receipt, with the same bounded batch/lock and no paid fallback. This change adds no model or package.

The synthetic native fixture proves persisted source voice, exact receipt/model/sample count, voice-change invalidation, immutable Story bytes and authored Slides durable lease/explicit approval using fictional PCM. Hosted UI tests select and persist voices without generating any real speech. Actual subjective voice quality and user narration-slot fit remain dependent on explicitly generated real narration and creator audition.

Optional independently installed Piper stock extras use the exact manifest and separate revision root documented in [direct-voice configuration](../voice-direct/README.md#optional-six-additional-installed-piper-voices-separate-root). They do not alter the existing Joe/Michael proof or default. No local voice is ready merely because files are present.
