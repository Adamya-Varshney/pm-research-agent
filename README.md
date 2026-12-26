# Research Agent

![Research Agent, AI user research for product managers: from a problem statement to evidence you can defend. X, Reddit and interview data flow into 263 posts classified, 28 real user voices and 3 defensible themes, then an insight card and a wireframe audit.](docs/cover.png)

Turn a problem statement into evidence you can defend, then check your designs against it.

1. **Brief**: an LLM drafts research questions, hypotheses, search queries and subreddits. You edit and approve them before any data is collected.
2. **Collect**: X (recent search, pay-per-use with a cost cap) and Reddit through their official APIs, plus uploads (CSV, JSON or pasted text) for Facebook groups, older posts, surveys and interview transcripts.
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

### X

1. In the [X Developer Console](https://console.x.com), create a project and app, buy usage credits, and copy the app's **Bearer Token** (Keys and tokens).
2. Set `X_BEARER_TOKEN`. Optional: `X_PRICE_PER_POST` (default `0.005` USD) for the cost estimate, if X's price changes.

The app calls **recent search** (`GET /2/tweets/search/recent`, posts from the last 7 days) with the brief's queries, excluding retweets, ads and, by default, replies. X bills pay-per-use **per post returned**, so the Collect step shows the estimated cost before each run and stops at a hard per-run cap (default 200 posts, max 1,000). It never requests user objects (billed separately, and handles aren't needed); authors are stored only as one-way hashes. For posts older than 7 days, upload an export.

**Promotion on X.** Topic searches on X return mostly marketing: in a live test of "late invoice", about 8 of 10 posts were templates, tips or product pitches. Two defences, in order:

- **At collection** (saves money): "Skip posts with links" is on by default (`-has:links`). It removes some promotion before you pay for it, but not most, because many promoters don't link.
- **At analysis** (the main guard): the classifier labels posts that talk *to* users rather than *as* one (pitches, tips, scripts, listicles, product announcements) as `promotional`, and they never count as evidence. The Insights step and the report show how many were excluded and each source's user-voice share. A source with 30%+ promotional posts is flagged as a limitation.

The brief also writes search phrases in first-person user language ("my app keeps crashing") rather than topic labels ("app stability"), which tend to find marketers, and every phrase must contain the problem's core noun. In two live studies, phrases with it ("my invoices are overdue") turned about 22–26% of their posts into evidence, against about 2% for generic phrases ("I lose money waiting"), which match long unrelated essays. The report's **yield by search phrase** table shows this per phrase, so you can drop the ones that cost money without adding user voice.

**Expect a small sample from X.** Recent search covers only 7 days. For a niche problem, five live runs found the same handful of genuine posts each week (4–9 per 100 read). Treat X as a quick pulse; get depth from uploads of older posts and from interviews.

### Reddit

1. Reddit now gates Data API access behind its **Responsible Builder Policy**: you must request access and be approved before you can create credentials. Third-party reports (not confirmed from Reddit's own pages) say new public API requests closed on 31 Oct 2026 and public access ends in March 2027; academic researchers are directed to the Reddit for Researchers program. Check Reddit's Data API Wiki for the current rules.
2. With an approved *script* app, put the client id and secret into `REDDIT_CLIENT_ID` and `REDDIT_CLIENT_SECRET`, and set a descriptive `REDDIT_USER_AGENT`.

The app uses app-only OAuth, respects Reddit's rate-limit headers and never scrapes HTML. Reddit's free API tier covers **personal, non-commercial use**; commercial use needs a separate agreement with Reddit. Without credentials, upload exports instead.

### Facebook groups and older posts

Meta removed its Groups API in 2024, so there is no permitted way to collect group posts automatically. Use exports you are allowed to use, or paste posts in by hand. CSV and JSON columns are matched flexibly: `text`/`body`/`content`, `author`/`username`, `url`/`link`, `date`/`created_at`, `channel`/`group`.

### Interview and survey notes

Upload notes with the source set to **Interview** or **Survey**. Put one quote or observation per paragraph (or separate them with `---`) and start each with the participant, using codes rather than names:

```
P1: I send three reminders before I even get a reply.

P1: I stopped taking clients who won't pay a deposit.

P2: We track invoices in a spreadsheet and it's always out of date.
```

Quotes with the same label count as one person, so a talkative interviewee can't inflate a theme. `Participant 2 –`, `Interviewee 3:` and `R4)` also work. In a CSV, use a `participant` (or `author`) column for the person and a `quote`, `note` or `text` column for what they said. Unlabelled paragraphs each count as a separate person.

## Deploy to Netlify

The repo is ready for Netlify: `netlify.toml` sets the build, and Netlify installs its Next.js adapter automatically.

1. In Netlify, choose **Add new project → Import an existing project → GitHub**, and pick this repository. Keep the detected build settings.
2. Under **Project configuration → Environment variables**, add:

   | Variable | Value | Notes |
   |---|---|---|
   | `OLLAMA_API_KEY` | your Ollama Cloud key | Mark it as a secret |
   | `APP_PASSWORD` | a password you choose | **Strongly recommended:** without it, anyone with the link can spend your Ollama and X credits |
   | `AUTHOR_SALT` | any long random string | Set once and keep it; changing it splits authors in existing studies |
   | `X_BEARER_TOKEN` | your X token | Optional; mark it as a secret. Only needed for collecting from X |

3. Deploy, open the site, and enter the password when the browser asks (any username works).

**How it differs from running locally**

- **Storage.** Netlify's functions can't keep files between requests, so studies and wireframes are saved in Netlify Blobs (store `studies`, visible under the project's **Blobs** tab). Studies from your own machine don't move across automatically; use the upload step to bring data in.
- **60 seconds per request.** Netlify stops any request after 60 seconds, so analysis runs in batches of 60 posts (about 15 seconds each with `gpt-oss:120b`) and the page shows progress. A slower model may need a smaller `CLASSIFY_CHUNK`.
- **Uploads up to about 6 MB** per file, Netlify's request limit. Split bigger exports into several files.

Storage is picked by `STORAGE` (`fs` or `blobs`); without it, Blobs is used on Netlify and files everywhere else.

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

Studies are saved as JSON under `data/studies/` (git-ignored); set `DATA_DIR` to store them elsewhere. On Netlify they go to Netlify Blobs instead (see above).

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
- On a slow local model, large studies can take several minutes to analyse.
