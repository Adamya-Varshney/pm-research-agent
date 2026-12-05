# Research Agent

Turn a problem statement into evidence you can defend, then check your designs against it.

1. **Brief**: an LLM drafts research questions, hypotheses, search queries and subreddits. You edit and approve them before any data is collected.
2. **Collect**: Reddit through its official Data API, plus uploads (CSV, JSON or pasted text) for X, Facebook groups, surveys and interview transcripts.
3. **Insights**: every post is classified (pain, workaround, feature request, willingness to pay, competitor mention, praise). Themes are scored by **distinct authors**, and every quote is **verified word for word** against its source.
4. **Primary kit**: an interview guide (Mom Test style), a screener and a survey aimed at what the secondary data can't answer.
5. **UI audit**: a vision model audits uploaded wireframes and mockups against Nielsen's heuristics **and** your research insights: which user pains the screen addresses, and which it misses.
6. **Final report**: a structured report in 12 sections: executive summary and recommendation, answers to each research question with confidence, a hypothesis scorecard, method and sample, every insight with evidence, "so what" and next step, an opportunity map (breadth × depth), jobs to be done, the UI/UX audit with an insight × screen coverage grid, the primary research plan, limitations, and an evidence appendix with the reasoning log. Open it at `/studies/<id>/report` to print or save as PDF, or download it as Markdown.

## Quick start

Requires Node.js 22+.

```bash
npm install
cp .env.example .env.local   # then fill it in (see below)
npm run dev                  # http://localhost:3000
```

### Models

The app talks to the [Ollama API](https://docs.ollama.com/api). The same code works with Ollama Cloud or a local Ollama; only the settings change.

| Setting | Ollama Cloud (default) | Local Ollama |
|---|---|---|
| `OLLAMA_HOST` | `https://ollama.com` | `http://localhost:11434` |
| `OLLAMA_API_KEY` | key from ollama.com > Settings > Keys | leave empty |
| `OLLAMA_MODEL` | `gpt-oss:120b` | e.g. `gemma3:4b` (`ollama pull gemma3:4b`) |
| `OLLAMA_VISION_MODEL` | a vision model, e.g. `gemma4:31b`, `kimi-k3`, `glm-5.4` | e.g. `gemma3:4b` |

Behind an HTTP proxy (corporate network, some cloud sandboxes), Node's `fetch` ignores `HTTPS_PROXY` unless you also set `NODE_USE_ENV_PROXY=1`.

Ollama Cloud returns HTTP 402 when the account has no usage credits; the app reports that clearly. Use **Test model connection** on the home page to check both models.

### Reddit

1. Sign in to Reddit and create an app at <https://www.reddit.com/prefs/apps> (type *script* is simplest). Reddit may ask you to register for API access first; follow its prompts.
2. Put the client id (under the app name) and secret into `REDDIT_CLIENT_ID` and `REDDIT_CLIENT_SECRET`, and set a descriptive `REDDIT_USER_AGENT`.

The app uses app-only OAuth, respects Reddit's rate-limit headers and never scrapes HTML. Reddit's free API tier covers **personal, non-commercial use**; commercial use needs a separate agreement with Reddit.

### X and Facebook groups

There is no free, permitted way to collect these automatically (Meta removed its Groups API in 2024; X's read API is paid). Use exports you are allowed to use, or paste posts in by hand. CSV and JSON columns are matched flexibly: `text`/`body`/`content`, `author`/`username`, `url`/`link`, `date`/`created_at`, `channel`/`group`.

## How the evidence stays honest

- **Verbatim quotes only.** The model must copy a sentence from the post; code checks it appears in the stored text (ignoring case and punctuation) and drops it if not.
- **Distinct authors, not post counts.** `score = distinct authors × average intensity (1–3) × recency weight`. Recency weight runs from 0.5 (old) to 1 (new).
- **Confidence labels.** High needs 8+ authors across 2+ communities; medium 4+; otherwise low. One subreddit is one echo chamber, so it caps at medium.
- **Every insight links to its posts**, and the reasoning log records what the agent did and why.
- **The report separates facts from narrative.** Counts, quotes, sources and limitations such as small samples or a single community are computed in code. The model writes only the narrative, every claim must cite insight ids, code drops ids that don't exist, and a claim left with none is shown as *uncited*. Answers and verdicts are pinned to the brief's own wording.
- **Privacy.** Author handles are stored only as salted one-way hashes; emails, phone numbers and @/u/ mentions are removed before storage or any model call.

## Project layout

```
src/lib/        types, storage, Ollama client, Reddit client, ingestion, agent steps, report
src/app/api/    route handlers, one per pipeline step
src/components/ the web UI (home, workspace and one component per step)
samples/        SYNTHETIC test data and a test wireframe: never real evidence
tests/          unit tests for quote checks, privacy, ingestion and scoring
```

Studies are saved as JSON under `data/studies/` (git-ignored). Set `DATA_DIR` to store them elsewhere.

## Scripts

```bash
npm run dev        # development server
npm run build      # production build
npm test           # unit tests
npm run typecheck  # route types + TypeScript
```

## Limitations

- Language models misclassify; spot-check the evidence behind any insight you act on.
- Reddit over-represents some groups and vocal users. Treat themes as hypotheses to test in the primary research.
- Analysis runs in a single request; on a slow local model, large studies can take several minutes.
