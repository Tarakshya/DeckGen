# Thesis

A presales pitch engine. Give it a target company and a seller; it researches the company's filings,
results and news, proposes six hypotheses about where the buyer is losing people, money or time,
tests each against evidence, keeps the two that form a chain (a mechanism and its price), prices the
problem in code, and writes a six-slide executive pitch in which every number has a footnote, a
source and, where it is calculated, its formula.

Portfolio product 2 by Tarakshya Mehrish, built with Claude. The format and voice are T's, from a
pitch made by hand for Lyzr on CVS Health compensation (October 2026); that pitch ships as the
benchmark sample.

## What's in it

- **Sample pitches** (`samples/*.json`) open instantly for anyone, at no cost.
- **Live runs** (`/new`) are for the owner only, behind a passcode. A run takes 4–6 minutes and
  about $2–3 of API usage, and stops itself at $4.
- Every pitch shows its **research trail**: searches, sources opened, hypotheses kept and dropped
  (with reasons), calculations and the final check.
- **Your own material:** add up to 5 PDFs or chart screenshots to a run; their facts are cited as
  files you provided.
- **PowerPoint download**, built in the browser, plus the pitch as `.pitch.json`.

## Set up (about 10 minutes)

1. Import the repository into Vercel.
2. In Vercel → Settings → Environment Variables (all environments):
   - `ANTHROPIC_API_KEY` — a key for this app only, in its own workspace with a monthly limit.
   - `PITCH_PASSCODE` — a phrase only the owner knows. Case and stray spaces are ignored.
3. Switch on Analytics.

Optional: `THESIS_RUNS_PER_DAY` (default 10), `THESIS_READ_MODEL`, `THESIS_THINK_MODEL`.

## Develop

```
npm install
npm run dev        # http://localhost:3000
npm test           # schema, integrity and arithmetic tests
npm run typecheck
npm run build
```

See `docs/ARCHITECTURE.md` for how a run works, why each stage uses the model it does, and how
numbers are kept honest.
