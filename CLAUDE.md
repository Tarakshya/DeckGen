# Working on Thesis (repo: deckgen)

Thesis is a live portfolio app. Its production link is shared with recruiters, so it must never break.

## Release rule (set by the owner, T — not optional)

1. **Never commit or push directly to `main`.** `main` is what Vercel serves as the live app.
2. Every change goes on its own branch named `change/<short-description>`, pushed to GitHub.
3. Before handing over a preview, run `npm test`, `npm run typecheck` and `npm run build`; all must pass.
   Check the changed screens at phone width (390 px) and wide (1366 px), and that no slide overflows.
4. Also force-push the branch to `review`, so T's fixed review link always shows the newest version.
   Give T a plain-English summary of what changed and what to try.
5. **Stop and ask explicitly:** "Ready to make this live?" Only an explicit yes (e.g. "ship it") counts.
6. On approval: merge into `main`, push, confirm the production deployment is READY on the new commit,
   then delete the branch. If `review` is behind `main`, force-push `main` to `review`.
7. If a live release breaks something, revert `main` first, then fix on a branch.

## Orientation

- Spec: "Thesis — Presales Pitch Engine PRD" in T's Claude artifacts (https://claude.ai/artifact/2tRBAcXwC2F2HeRKm6rdrB).
- Read `README.md` and `docs/ARCHITECTURE.md` before changing anything.
- Sample pitches are files in `samples/`, registered in `lib/samples.ts`. `npm test` checks each one.
- No database, by decision: runs are saved on the device (IndexedDB); finished pitches download as `.pitch.json`.
- Explain things to T in plain language; T is a product person, not an engineer.
