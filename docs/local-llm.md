# Local LLM (Ollama) — offline / on-device option

**Production stays on Gemini.** With no `LLM_*` environment variables set, the
server behaves exactly as before: `LLM_PROVIDER` defaults to `gemini` and the
cloud Gemini API is used. The local provider is an opt-in alternative for
offline or on-premise use — for example a district agriculture office machine
with no reliable internet, or local development without an API key.

## How it works

`server/src/services/llm.ts` has one provider switch:

| `LLM_PROVIDER` | Backend | Auth |
| --- | --- | --- |
| `gemini` (default, production) | Google Gemini `generateContent` API | `LLM_API_KEY` |
| `ollama` | Local [Ollama](https://ollama.com) server, `POST /api/chat` | none |

Both providers receive the **same grounded prompts** (verified source excerpts
only, strict JSON out) and their output goes through the **same validation**:
actions/answers must cite real chunk indexes, ungrounded output is rejected,
and any failure falls back to the source-only answer. Switching provider does
not weaken the grounding rules.

One honest limitation: **photo disease diagnosis is Gemini-only.** The local
text models below cannot see images, so with `LLM_PROVIDER=ollama` the
diagnosis endpoint returns `vision_not_supported_by_provider` instead of
pretending to diagnose a photo.

## Environment variables

```bash
# Production (default) — nothing to change:
LLM_PROVIDER=gemini
LLM_API_KEY=<gemini api key>
LLM_MODEL=gemini-1.5-flash

# Local / offline:
LLM_PROVIDER=ollama
OLLAMA_BASE_URL=http://127.0.0.1:11434   # default
OLLAMA_MODEL=qwen2.5:3b                  # default; any pulled Ollama model
```

`OLLAMA_BASE_URL` may point at another machine on the LAN (e.g.
`http://192.168.1.10:11434`) if the model runs on a stronger office PC while
the AgroMind server runs elsewhere. No API key is needed for Ollama.

Local CPU inference is much slower than the Gemini API, so the Ollama path
allows up to 120 s per request (Gemini keeps its 30 s timeout). If Ollama is
not running or the model is not pulled, requests fail honestly and the app
serves the source-only fallback, exactly as it does when Gemini is down.

## Run it locally

1. Install Ollama (https://ollama.com/download), then pull a small model:

   ```bash
   ollama pull qwen2.5:3b    # ~1.9 GB
   # or
   ollama pull gemma2:2b     # ~1.6 GB, lighter/faster
   ```

2. Make sure the Ollama server is running (`ollama serve`, or the desktop
   app). Check: `curl http://127.0.0.1:11434/api/tags`

3. Start the AgroMind server with the local provider:

   ```bash
   cd server
   LLM_PROVIDER=ollama OLLAMA_MODEL=qwen2.5:3b npm run dev
   ```

4. Ask a question in the AI Agriculture Assistant — answers now come from the
   local model, still grounded in the verified knowledge chunks. The admin
   dashboard shows the active provider and model.

## Which model?

See `docs/local-llm-benchmark.md` for measured latency and verbatim Bangla
answers from `qwen2.5:3b` and `gemma2:2b` (Ollama) and a GGUF model under
llama.cpp, run on a small 4-CPU VM, with honest quality notes. Short version:
free-running Bangla from both small models was poor and repetitive in our
measured runs; they are only usable inside AgroMind's grounded,
source-citing, validated path, and they were slow (~55-67 s/answer) on the
shared test VM. That is why production stays on Gemini and the grounding
validation stays on for every provider.
