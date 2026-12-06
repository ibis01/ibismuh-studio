# NVIDIA wan2.2-animate / Visual GenAI NIM — self-hosted container runbook (2026-12-06)

Status: ACTIVE · provider row `video/nvidia` ("NVIDIA NIM (self-hosted)",
`tier: "local"`) · adapter `src/lib/ibismuh/providers/video.ts`
(`nvidiaVideo`) · registry note live-verified 2026-12-05 against the hosted
catalog with a real `nvapi-` key · probe `src/app/api/settings/ai/route.ts`.

## Why self-hosted is the ONLY shape (the verified truth)

The hosted catalog (`https://integrate.api.nvidia.com/v1`) has **no
image-to-video route a free account can call** — verified live on 2026-12-05:

- `POST /v1/videos/generations` → plain edge-router **404** (the route does
  not exist at the hosted edge);
- `wan-ai/wan2.2-animate-2-14b` ships **only as a container** (its
  build.nvidia.com page documents a localhost deployment + a DRIVING VIDEO —
  it is an animate/pose-transfer model, not a hosted endpoint);
- the legacy `POST /v1/genai/stabilityai/stable-video-diffusion` route
  answers NVCF **"function not found for account"** (SVD and SDXL are both
  unprovisioned on free accounts).

The studio therefore refuses to advertise a hosted NVIDIA video lane. The
`video/nvidia` row is **tier `local`**: it talks to a Visual GenAI NIM
container YOU deploy. The Settings page's Test button says both failure
modes out loud instead of letting a call die as a bare 404.

## What you need

| Requirement | Detail |
|---|---|
| An NVIDIA GPU machine | The NIM containers are GPU-only. Anything from a single consumer card up. |
| Docker | With the NVIDIA container toolkit installed. |
| NGC API key | From `https://build.nvidia.com` (same key family as `nvapi-`; needed only to PULL the container, and optionally passed through at inference). |
| (wan2.2-animate only) a DRIVING VIDEO | The animate model transfers motion from a driving video onto your reference image. The whiteboard scene lane does NOT have one — this is why the pipeline honestly REFUSES `wan-ai/wan2.2-animate-2-14b` for scene animation rather than sending a guaranteed-failure call. Use `stabilityai/stable-video-diffusion` for plain image→video in the scene lane, or supply a driving video in your own dispatch. |

## 1. Deploy the container

Pull and run the Visual GenAI NIM (model name per the NGC catalog page —
`nvcr.io/nim/...`, e.g. the stable-video-diffusion or wan2.2-animate image):

```bash
export NGC_API_KEY=nvapi-...   # the key used to pull the container
docker run -d --gpus all \
  -p 8000:8000 \
  -e NGC_API_KEY \
  --name nim-visual-genai \
  nvcr.io/nim/<model-image>:latest
```

- Default port 8000 (the registry row's `defaultBaseUrl` is
  `http://localhost:8000` for exactly this reason).
- Health probe (what the studio's Test button calls):
  `GET http://localhost:8000/v1/health/ready` → HTTP 200 when ready.
- First start can pull model weights (minutes on a fast link) — watch
  `docker logs -f nim-visual-genai`.

## 2. Configure the studio

Settings → AI providers → **Video** → **NVIDIA NIM (self-hosted)**:

| Field | Value |
|---|---|
| Base URL | `http://localhost:8000` (or your container host) |
| API key | OPTIONAL — an `nvapi-` key rides along only when the hosted catalog ever provisions i2v for your account; the container itself does not require one at inference |
| Model | see the table below |

| Model id | What it does | Scene-lane behavior |
|---|---|---|
| `stabilityai/stable-video-diffusion` | image → video — **the only shape this lane can drive** | works end-to-end |
| `wan-ai/wan2.2-animate-2-14b` | animate: needs a driving video the scene lane doesn't have | **typed refusal** with the exact reason (never a doomed wire call) |

## 3. Allow the loopback (the security law)

The SSRF guard blocks private/loopback hosts by default. Pointing a provider
at `http://localhost:8000` is exactly that, so TWO steps are required — and
they are deliberate:

1. `IBISMUH_STUDIO_ALLOW_PRIVATE_HOSTS=1` in the server environment.
2. Add the host to the private-provider allowlist (the guard's explicit
   allowlist — an env flag alone is not the whole law).

Without both, the studio refuses the connection before any request leaves
the process. Do not disable the guard globally; allow only the specific
container host you deployed.

## 4. Verify with the Test button (the two failure branches, decoded)

Settings → Video → Test. The probe is honest about every failure mode:

| Probe result | Meaning | Fix |
|---|---|---|
| `✓ credential accepted / health ok` | `/v1/health/ready` answered 200 | none — run a render |
| `...answered 404 — that base URL is the hosted catalog, which has NO image-to-video route...` | you left the Base URL at the HOSTED endpoint (`https://integrate.api.nvidia.com/v1`) | deploy the container and point Base URL at it |
| `No NVIDIA NIM container answered at http://...` | nothing is listening at the Base URL (container down, wrong port, or the private-host guard fired) | deploy/start the container; set `IBISMUH_STUDIO_ALLOW_PRIVATE_HOSTS=1` + allowlist; check the port |
| `NVIDIA NIM health probe failed (HTTP <status>)` | the container answered with an error (still loading weights, GPU OOM, auth to pull) | check `docker logs nim-visual-genai` |

Video tests that actually generate a clip ask for a cost confirmation first
(the non-free-provider law) — the probe itself is free.

## 5. The wire shape (what the adapter sends)

`nvidiaVideo` posts to `{baseUrl}/v1/infer`:

```json
{
  "model": "stabilityai/stable-video-diffusion",
  "model_mode": "image2video",
  "prompt": "…",
  "image": "data:image/png;base64,…",
  "duration": 5
}
```

- A driving video would ride as an additional data URI — the scene lane
  omits it (hence the animate refusal above).
- The response is consumed in either documented NIM shape:
  `{"artifacts":[{"base64":"data:video/mp4;base64,…"}]}` (payload inline) or
  `{"data":[{"url":"…"}]}` (the adapter downloads it). Anything else fails
  with the response's first 300 chars — no silent guessing.

## Limitations and honest refusals (do not "fix" these away)

1. **No hosted NVIDIA video.** Do not re-point the row at
   `integrate.api.nvidia.com` — the 404 is structural, not transient. The
   registry note, the probe copy, and this runbook all state it.
2. **wan2.2-animate in the scene lane refuses by design.** Give the lane a
   driving video upstream, or use SVD for plain i2v. A typed refusal beats a
   guaranteed-failure HTTP call every time.
3. **NVIDIA TTS does not exist hosted** (containers only) — the TTS lane is
   NVIDIA-free BY LAW; the provider battery pins that absence. Transcription
   IS hosted (the omni chat model) — that's the ASR row, not this one.
4. **Hosted FLUX.1 image endpoints intermittently 504 under load** — the M4
   transport law already retries 5xx; nothing to fix client-side.
5. The sandbox/thin-egress machines may not pull the ~MB video payload in
   time even when the container accepted and processed the job — the render
   receipt belongs to the machine that can download it.
