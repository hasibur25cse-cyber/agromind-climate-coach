# Local LLM benchmark — measured on this VM (2026-12-12)

Real runs, not estimates. **Production AgroMind stays on Gemini**; this
benchmark only evaluates the opt-in local provider (`docs/local-llm.md`).

## Environment (important for reading the numbers)

- VM: 4 vCPU, 7.8 GiB RAM total, shared with other parallel work — often
  under 2 GiB was actually available during these runs, and the CPU quota
  is shared. Speeds below are therefore a **lower bound** for a normal
  laptop/office PC with the model resident in free RAM, not a typical value.
- Ollama **0.40.22**, user-space install under `~/workspace/tools/ollama`
  (official `ollama-linux-amd64.tar.zst` release archive, 1,681,162,041
  bytes; CUDA/ROCm runner libraries skipped during extraction — CPU only).
  Server: `OLLAMA_HOST=127.0.0.1:11434`, `OLLAMA_NUM_PARALLEL=1`,
  `OLLAMA_MAX_LOADED_MODELS=1`. Models run one at a time and unloaded
  between runs.
- llama.cpp **b12977** (llama-server 1.1.1-dev, commit 1579b0254),
  prebuilt `llama-b12977-bin-ubuntu-x64.tar.gz` (23 MB), `-c 2048 -t 4`.
- Settings for every question: temperature 0.2, max 200 output tokens,
  context 2048, Bangla system instruction (answer briefly in simple Bangla,
  no pesticide names/doses). **Every answer hit the 200-token cap** — the
  models did not stop on their own; wall time is dominated by that cap.
- Gemma 2's chat template has no system role (Ollama returned HTTP 500 with
  one), so for Gemma the instruction was folded into the user turn.

### Model download note (honest record)

`ollama pull qwen2.5:3b` and `POST /api/pull` were tried three times on
this VM and never got past `{"status":"pulling manifest"}` (25 s, 110 s and
several-minute attempts), even though the registry manifest URL itself
answered a direct `curl` HEAD request with HTTP 200. So the same models
were fetched as GGUF from Hugging Face and registered with
`ollama create <name> -f Modelfile` (`FROM ./<file>.gguf`):

- `qwen2.5:3b` ← `Qwen/Qwen2.5-3B-Instruct-GGUF`,
  `qwen2.5-3b-instruct-q4_k_m.gguf`, 2,104,932,768 bytes, Q4_K_M.
  Ollama reports family `qwen2`, 3.4B parameters.
- `gemma2:2b` ← `bartowski/gemma-2-2b-it-GGUF`,
  `gemma-2-2b-it-Q4_K_M.gguf`, 1,708,582,752 bytes, Q4_K_M.
  Ollama reports family `gemma2`, 2.6B parameters.

On a normal network `ollama pull qwen2.5:3b` / `ollama pull gemma2:2b`
gives the same models; the AgroMind code only talks to `/api/chat` and
does not care how the model got there.

## Results — Ollama, qwen2.5:3b (Qwen 2.5 3B Instruct, Q4_K_M)

| # | Question | Wall time | Output tokens | Speed |
|---|---|---|---|---|
| 1 | ধানের ব্লাস্ট রোগের লক্ষণ কী কী? সংক্ষেপে বলুন। | 58.11 s | 200 | 3.48 tok/s |
| 2 | বোরো ধানে ইউরিয়া সার কখন কখন প্রয়োগ করতে হয়? | 59.98 s | 200 | 3.65 tok/s |
| 3 | আলু চাষে কোন সময়ে সেচ দেওয়া সবচেয়ে জরুরি? | 60.2 s | 200 | 3.62 tok/s |
| 4 | পেঁয়াজের জমিতে আগাছা দমনের সহজ উপায় কী? | 59.99 s | 200 | 3.64 tok/s |
| 5 | বর্ষায় সবজি ক্ষেতে পানি জমলে কী করা উচিত? | 56.64 s | 200 | 3.86 tok/s |

Average 58.98 s per 200-token answer,
~3.65 tok/s. First-ever call (cold, 300-token cap,
includes model load): 134.82 s at 3.43 tok/s.

Verbatim samples (unedited):

**Q: ধানের ব্লাস্ট রোগের লক্ষণ কী কী? সংক্ষেপে বলুন।** (58.11 s)

> ধানের ব্লাস্ট রোগের লক্ষণ হলো ধানের বৃদ্ধি হয় না এবং তাদের শীর্ষে একটি বড় বড় রং উঠে যায় যা সামান্য রং থেকে বড়। এর ফলে ধানের বৃদ্ধি হয় না এবং ধানের মাংস এবং পাতার সামান্য বিভিন্ন

**Q: বোরো ধানে ইউরিয়া সার কখন কখন প্রয়োগ করতে হয়?** (59.98 s)

> ইউরিয়া সার বোরো ধানের কৃষির জন্য একটি গুরুত্বপূর্ণ কৃষি মাধ্যমের একটি প্রকল্প। এটি সাধারণত বোরো ধানের প্রতিবেশী কুকুর বা কুকুর সংখ্যা কমিতে সহায়তা করে।
> 
> ইউরিয়া সার প্রয়োগ করা হয

## Results — Ollama, gemma2:2b (Gemma 2 2B IT, Q4_K_M)

| # | Question | Wall time | Output tokens | Speed |
|---|---|---|---|---|
| 1 | ধানের ব্লাস্ট রোগের লক্ষণ কী কী? সংক্ষেপে বলুন। | 57.72 s | 200 | 3.91 tok/s |
| 2 | বোরো ধানে ইউরিয়া সার কখন কখন প্রয়োগ করতে হয়? | 64.67 s | 200 | 3.44 tok/s |
| 3 | আলু চাষে কোন সময়ে সেচ দেওয়া সবচেয়ে জরুরি? | 62.69 s | 200 | 3.6 tok/s |
| 4 | পেঁয়াজের জমিতে আগাছা দমনের সহজ উপায় কী? | 55.23 s | 200 | 4.12 tok/s |
| 5 | বর্ষায় সবজি ক্ষেতে পানি জমলে কী করা উচিত? | 55.4 s | 200 | 4.13 tok/s |

Average 59.14 s per 200-token answer,
~3.84 tok/s — no faster than the 3B Qwen here;
the bottleneck on this VM is memory/CPU sharing, not parameter count.

Verbatim samples (unedited):

**Q: ধানের ব্লাস্ট রোগের লক্ষণ কী কী? সংক্ষেপে বলুন।** (57.72 s)

> ধানের ব্লাস্ট রোগের লক্ষণ হল:
> 
> * **বালিগুলো বেঁচে থাকা এবং বেঁচে থাকা বালিগুলোর উপর লম্বা, লাল রঙের বৃদ্ধি।**
> * **ধানের কাঠের উপর লম্বা, লাল রঙের বৃদ্ধি।**
> * **ধানের কাঠের উপর লম্বা, লাল রঙের বৃদ্ধি।**

**Q: বোরো ধানে ইউরিয়া সার কখন কখন প্রয়োগ করতে হয়?** (64.67 s)

> বোরো ধানে ইউরিয়া সার কখন কখন প্রয়োগ করা হয়, সেটা নির্ভর করে ধানের বড়তা, এবং বোরো ধানের রোগের ধরণ। 
> 
> **সাধারণতঃ**
> 
> * **প্রথম প্রয়োগ:**  বোরো ধানের শেষের দিকে, বা 
> * **বোরো ধানের রোগ প্রতিরোধ:**  বোরো ধানের রোগ প্রতিরোধে ইউরিয়া সার প্রয়োগ করা হয়। 
> 
> **উপরের তথ্যের উপর ভিত্তি করে, আপনার ক্ষেত্রে কিছু কিছু সিদ্ধান্ত নেওয়া উচিত।** 
> 
> * **ধানের বড়তা:**  বোরো ধান

## Results — llama.cpp llama-server, same Qwen2.5-3B Q4_K_M GGUF

| # | Question | Wall time | Output tokens | Speed |
|---|---|---|---|---|
| 1 | ধানের ব্লাস্ট রোগের লক্ষণ কী কী? সংক্ষেপে বলুন। | 65.86 s | 200 | 3.72 tok/s |
| 2 | বোরো ধানে ইউরিয়া সার কখন কখন প্রয়োগ করতে হয়? | 66.75 s | 200 | 3.24 tok/s |
| 3 | আলু চাষে কোন সময়ে সেচ দেওয়া সবচেয়ে জরুরি? | 62.45 s | 200 | 3.5 tok/s |

Average 65.02 s per 200-token answer,
~3.49 tok/s. Model load to `/health` ok: ~23 s
(server log timestamps 0.19 s → 22.89 s). Same speed class as Ollama,
which is expected — Ollama's runner is llama.cpp-based.

Verbatim sample (unedited):

**Q: ধানের ব্লাস্ট রোগের লক্ষণ কী কী? সংক্ষেপে বলুন।** (65.86 s)

> ধানের ব্লাস্ট রোগের লক্ষণ হলো:
> 
> 1. ধানের পাতা বা পাতাগুলিতে সামান্য বা বিশাল রোগামূলের দেখা।
> 2. রোগামূল সামান্য বা বিশাল হতে থাকে পাতার মাধ্যমে।
> 3. পাতার মাধ্যমে রোগামূল প্রবেশ করে এবং পাতার স

## AgroMind integration smoke test (real, local)

The built server code (`dist/src/services/llm.js`) was run with
`LLM_PROVIDER=ollama OLLAMA_MODEL=qwen2.5:3b` and one verified chunk
("খরার সময় ধানক্ষেতে পানি ধরে রাখতে হবে এবং জমিতে আর্দ্রতা বজায় রাখতে হবে।").
`generateGroundedAnswer` returned in **59.6 s** (including model load):

```json
{"draft": {"answer": "খরার সময় ধানক্ষেতে পানি ধরে রাখতে এবং জমিতে আর্দ্রতা বজায় রাখতে হবে।", "sourceIndexes": [0]}, "failureReason": null}
```

So the JSON-mode grounded path works end to end against a local model,
and with a source excerpt to copy from, the answer was correct Bangla.

## Honest quality notes

- **Ungrounded Bangla from both small models is poor.** Answers are
  repetitive, grammatically broken, mix in English fragments, and contain
  nonsense (e.g. Qwen linking urea to dogs; Gemma repeating the same
  blast-symptom line). Neither model stopped before the token cap.
  Free-running, they are **not** safe to show farmers.
- **Grounded use is the only sane mode**, which is how AgroMind calls the
  LLM anyway: the model only rephrases verified excerpts, output must be
  strict JSON citing real chunk indexes, and anything ungrounded is
  rejected in favour of the source-only fallback. The smoke test above
  shows that path working; the free-running answers above show why the
  guardrails must stay on.
- **Latency on this shared VM (~55–67 s per answer) is far too slow for
  interactive use.** On an unloaded machine with free RAM these quantized
  models are typically much faster, but that was not measured here and is
  not claimed. The 120 s Ollama timeout in the server code exists because
  of exactly this CPU-inference reality.
- Conclusion stands: **production = Gemini**. Local Ollama/llama.cpp is a
  working offline fallback for grounded Q&A on a suitable machine, not a
  replacement, and photo diagnosis remains Gemini-only.

---

## Round 3 — Llama 3.2 3B + Phi-3-mini (2026-12-13)

Same VM, same Ollama 0.40.22 install, same 5 questions, same settings
(temperature 0.2, max 200 output tokens, context 2048, same Bangla
system instruction) as the 2026-12-12 runs above. Same fetch method,
because `ollama pull` is still not usable on this VM: GGUF from
Hugging Face + `ollama create <name> -f Modelfile` (`FROM ./<file>.gguf`):

- `llama3.2:3b` ← `bartowski/Llama-3.2-3B-Instruct-GGUF`,
  `Llama-3.2-3B-Instruct-Q4_K_M.gguf`, 2,019,377,696 bytes, Q4_K_M.
  Ollama reports family `llama`, 3.2B parameters.
- `phi3:mini` ← `bartowski/Phi-3-mini-4k-instruct-GGUF`,
  `Phi-3-mini-4k-instruct-Q4_K_M.gguf`, 2,393,231,360 bytes, Q4_K_M.
  Ollama reports family `phi3`, 3.8B parameters, autodetected `phi-3`
  chat template (system role accepted, no folding needed).

On a normal network `ollama pull llama3.2:3b` / `ollama pull phi3:mini`
gives the same models. Honest run conditions: the VM was shared with
other parallel work again, and the Llama run additionally overlapped
the Phi-3 GGUF download; its speed rose steadily through the run
(0.48 → 3.94 tok/s) as contention eased, so the early Llama numbers
measure VM contention more than the model. The final Llama answer
(55.9 s, 3.94 tok/s) is in the same class as Qwen/Gemma above.

### Results — Ollama, llama3.2:3b (Llama 3.2 3B Instruct, Q4_K_M)

| # | Question | Wall time | Output tokens | Speed |
|---|---|---|---|---|
| 1 | ধানের ব্লাস্ট রোগের লক্ষণ কী কী? সংক্ষেপে বলুন। | 425.59 s | 168 | 0.48 tok/s |
| 2 | বোরো ধানে ইউরিয়া সার কখন কখন প্রয়োগ করতে হয়? | 155.6 s | 200 | 1.39 tok/s |
| 3 | আলু চাষে কোন সময়ে সেচ দেওয়া সবচেয়ে জরুরি? | 216.39 s | 200 | 0.96 tok/s |
| 4 | পেঁয়াজের জমিতে আগাছা দমনের সহজ উপায় কী? | 113.77 s | 200 | 1.96 tok/s |
| 5 | বর্ষায় সবজি ক্ষেতে পানি জমলে কী করা উচিত? | 55.9 s | 200 | 3.94 tok/s |

Average 193.45 s per answer under the contention described above —
not comparable to the 2026-12-12 averages; read Q5 as the least
contended sample. Q1 is the only answer in either batch that stopped
on its own before the 200-token cap (168 tokens; includes 39.52 s
model load).

Verbatim samples (unedited):

**Q: ধানের ব্লাস্ট রোগের লক্ষণ কী কী? সংক্ষেপে বলুন।** (425.59 s)

> ধানের ব্লাস্ট রোগের লক্ষণ হলো:
>
> - ব্লাস্ট ফাংস দেখা যায়
> - ধানের পাতা ক্ষয় হয়ে যায়
> - ধানের কাণ্ডা ক্ষয় হয়ে যায়
> - ধানের ফল ক্ষয় হয়ে যায়

**Q: বোরো ধানে ইউরিয়া সার কখন কখন প্রয়োগ করতে হয়?** (155.6 s)

> বোরো ধানে ইউরিয়া সার প্রয়োগের সময় নিম্নলিখিত পর্যায়ে পরিবর্তন করতে হয়:
>
> 1. বোরো ধানের বীজাক্তি সম্পন্ন হওয়ার পর
> 2. ধানের প্রতি প্রথম প্রজনন ফাস্টিভ প্রজননের পর
> 3. ধান

### Results — Ollama, phi3:mini (Phi-3-mini 3.8B Instruct, Q4_K_M)

| # | Question | Wall time | Output tokens | Speed |
|---|---|---|---|---|
| 1 | ধানের ব্লাস্ট রোগের লক্ষণ কী কী? সংক্ষেপে বলুন। | 105.92 s | 200 | 3.03 tok/s |
| 2 | বোরো ধানে ইউরিয়া সার কখন কখন প্রয়োগ করতে হয়? | 70.31 s | 200 | 3.13 tok/s |
| 3 | আলু চাষে কোন সময়ে সেচ দেওয়া সবচেয়ে জরুরি? | 68.39 s | 200 | 3.21 tok/s |
| 4 | পেঁয়াজের জমিতে আগাছা দমনের সহজ উপায় কী? | 69.8 s | 200 | 3.1 tok/s |
| 5 | বর্ষায় সবজি ক্ষেতে পানি জমলে কী করা উচিত? | 72.71 s | 200 | 2.99 tok/s |

Average 77.43 s per 200-token answer, ~3.09 tok/s (Q1 includes 23.77 s
model load). Every answer hit the 200-token cap.

Verbatim samples (unedited):

**Q: ধানের ব্লাস্ট রোগের লক্ষণ কী কী? সংক্ষেপে বলুন।** (105.92 s)

>  ধানের ব্ল্যাথিক রোগের লক্ষণ হয়েছে ১৫০৫ সালের মাত্রা দিন। এই ব্ল্যাথিক রোগের লক্ষণ হয়েছে একটি একটি প্রতিষ্ঠানের প্রতিষ্ঠানের একটি প্রতিষ্ঠানের প

**Q: বোরো ধানে ইউরিয়া সার কখন কখন প্রয়োগ করতে হয়?** (70.31 s)

>  Bangladesh has a rich tradition of rice cultivation, which is the staple food for the majority of the population. The country's rice production is a significant part of its agricultural sector, contributing to both the economy and food security. Bangladesh's rice cultivation is carried out in a variety of regions, with the majority of the production occurring in the fertile Ganges-Brahmaputra delta.
>
>
> The process of rice cultivation in Bangladesh begins with the preparation of the land, which i

### Honest quality notes (Round 3)

- **Llama 3.2 3B** produced the most Bangla-shaped answers of the four
  small models tested so far — short Bangla bullet lists, and it
  actually stopped once (Q1). But the content is still wrong or empty
  (blast "symptoms" are just "leaf/stem/fruit decays"; the urea answer
  invents stages and trails off), and Q5 repeated the same line three
  times. Better surface form, not safe agronomy.
- **Phi-3-mini was the worst in Bangla** despite steady speed: it
  answered Q2 entirely in English (generic essay, never answered the
  question), invented years ("১৫০৫ সাল", "১৯৬৫ সালে"), and degenerated
  into repetition loops. Not usable for Bangla farmer-facing text even
  with grounding guardrails doing heavy lifting.
- Conclusion unchanged: **production = Gemini**. All four local models
  (Qwen 2.5 3B, Gemma 2 2B, Llama 3.2 3B, Phi-3-mini) are only sane
  inside AgroMind's grounded, source-citing, validated path as an
  offline fallback; none is safe free-running in Bangla.
