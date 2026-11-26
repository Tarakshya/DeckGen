# Architecture

## Shape

```
Browser (runs the 7 stages in order, keeps results in IndexedDB, builds the PowerPoint)
   │  POST /api/stage  { passcode, stage, brief, ledger, slides, spentUsd }
   ▼
Vercel function (checks passcode, runs ONE stage, ≤ 300 s)
   │
   ▼
Claude API (Sonnet 5.5 for reading, Opus 5.5 for judgment and writing; web search, web fetch, code execution)
```

There is no database. Vercel's Hobby plan caps a function at 300 seconds and a run takes 4–6
minutes, so each stage is its own call and the browser carries the state between them (the
"ledger": sources S1…, facts F1…, hypotheses, verdicts, calculations). The run is saved on the
device after every stage, so a closed tab resumes from the last finished stage.

## Stages (lib/engine/stages.ts, prompts in lib/engine/prompts.ts)

| Stage | Model | Tools | Output |
|---|---|---|---|
| Brief | Sonnet 5.5 | web fetch ×3, search ×2 | the seller's products |
| Your files | Sonnet 5.5, vision and PDF | — | facts from each uploaded PDF or chart image, one call per file |
| Scout | Sonnet 5.5 | search ×15, fetch ×6 | fact sheet, buyer, function |
| Hypothesize | Opus 5.5, adaptive thinking | — | six candidates A–F |
| Test | Opus 5.5, adaptive thinking | search ×10, fetch ×4 | verdicts, the H1→H2 chain |
| Size | Sonnet 5.5 | code execution | calculations C1… |
| Write | Opus 5.5, adaptive thinking | — | six slides (structured output) |
| Check | Sonnet 5.5, then Opus 5.5 to revise once | — | final slides, flags |

Reading is most of the tokens, so it runs on the cheaper model; the two steps a reader judges —
choosing hypotheses and writing — get the strongest one.

## Keeping numbers honest

1. **Seen-URL rule.** Every fact must cite a URL that appeared in Claude's own search results or
   fetched pages in that call (`keepSeen`). Facts citing anything else are set aside and noted in
   the trail. Quotes are marked verified when they appear word for word in a page Claude fetched.
2. **Arithmetic in code.** The Size stage returns each calculation as named inputs plus an
   expression. `lib/expr.ts` (a tiny evaluator: + − × ÷ and parentheses only) re-runs it; a result
   that disagrees with Claude's by more than 0.5% is replaced and noted.
3. **Structure checks.** Every footnote marker needs a footnote; every [S#]/[C#] must exist
   (`integrityProblems`).
4. **Number tracing.** Every number visible on a slide must match a fact, quote or calculation,
   allowing for rounding (`lib/trace.ts`).
5. **Check stage.** Claude reviews the draft against the research and the voice rules; problems from
   steps 3–5 go to one revision; anything left is shown as "Still to check".

## Uploaded files

The New pitch form takes up to 5 PDFs or images (screenshots or photos of charts and tables),
3 MB each. Large images are scaled down in the browser first (`lib/upload-client.ts`, longest side
2,400 px). Each file goes to `/api/stage` in its own request, so no request nears Vercel's 4.5 MB
body limit, and is read once by Sonnet in the "files" stage. Its facts join the ledger like any
other, cited to a source whose address is `upload:<file name>`; the slides and the PowerPoint show
it as "File provided", with no link. Chart readings are labelled approximate. The file's data is
dropped from the run as soon as it is read and is never stored on the server. Scout is told what the
files already cover so it looks for what they don't.

## Cost guards

Search caps per stage, a running cost meter (a run stops past $4), a best-effort daily cap of 10
runs, the passcode, and a monthly spend limit on the app's own API key.
