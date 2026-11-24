# @ra/comments (server-only)

Turns an RA's free-text comment ("I prefer Wednesdays, right after Aaron's")
into structured rules for the admin to review (spec §6.2).

- **`createLlmParser()`**: one Claude API call per comment with a fixed prompt and
  structured (schema-checked) JSON output. Every suggested rule is then
  validated by plain code (`validateRule` in the engine): unknown rule types,
  names not on the roster, or dates outside the term become `note_only`, with
  the reason shown to the admin. (The web app no longer uses this: it scores
  comments directly with `createLlmScorer`, below. The sandbox CLI still does.)
- **`noneParser`**: no AI. The Comments page opens with empty rules and the
  admin builds them with dropdowns.
- **`createParserFromEnv()`**: picks the AI parser if `ANTHROPIC_API_KEY` is set,
  otherwise the no-AI parser.

Model: `claude-haiku-5-5` at low effort (override with the `COMMENT_PARSER_MODEL`
environment variable). If anything fails (no network, bad key, refusal), the
comment is kept as a note; parsing never blocks anything.

- **`createLlmScorer()` / `createScorerFromEnv()`**: what the web app uses. After
  generation, `claude-haiku-5-5` (override with `COMMENT_SCORER_MODEL`) reads each
  shortlisted schedule as 0/1 strings per RA and scores every comment 0–100 with
  an importance of 1–3 and a one-line reason; plain code turns that into points.

> **Never import this package from browser code.** It reads the API key from
> the server environment and throws if it is loaded in a browser.

## Getting an Anthropic API key (step by step)

1. Go to <https://platform.claude.com> and sign up or log in.
2. Add a payment method and buy a small amount of credit under **Billing**
   ($5 is plenty: parsing 16 comments costs roughly 25 cents per term with the
   default model).
3. Optional but recommended: under **Limits**, set a low monthly spend limit
   (e.g. $5) so a bug can never run up a bill.
4. Open **API Keys** → **Create Key**, name it `ra-scheduler`, and copy it.
   It starts with `sk-ant-` and is shown **only once**.
5. Keep it secret: don't paste it into chat, commit it to GitHub, or put it in
   any file under `apps/` that the browser loads. In Phase 8 it goes into
   Vercel's *Environment Variables* (server-side only; never with a
   `NEXT_PUBLIC_` prefix).

### Trying it from the simulator

macOS / Linux terminal:

```bash
export ANTHROPIC_API_KEY="sk-ant-...your key..."
npm run sim -- --ras 16 --seed 42 --parser llm --ms 5000
```

Windows PowerShell:

```powershell
$env:ANTHROPIC_API_KEY="sk-ant-...your key..."
npm run sim -- --ras 16 --seed 42 --parser llm --ms 5000
```

`--parser llm` parses the templated comments and prints how many intended
rules the AI recovered. `--llm-comments` first has the AI rewrite every
comment in casual wording, then parses that: a harder test. The key only
lives in that terminal window; close it and it's gone.
