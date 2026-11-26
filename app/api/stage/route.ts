// POST /api/stage — runs ONE stage of a pitch. The browser calls this seven times in order, passing
// what it has gathered so far (the ledger), so no stage needs a database and none runs longer than
// Vercel's 5-minute limit. Body: { passcode, stage, brief, ledger, slides, upload, spentUsd }.

import Anthropic from '@anthropic-ai/sdk';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { STAGES } from '@/lib/pitch';
import { Brief, Ledger, RUN_COST_CAP, Upload, type StageError, type StageResponse } from '@/lib/run-types';
import { passcodeOk, takeRun, DAILY_RUNS } from '@/lib/passcode';
import { runStage, StageFail } from '@/lib/engine/stages';

export const runtime = 'nodejs';
export const maxDuration = 300;

const Body = z.object({
  passcode: z.string().max(200),
  stage: z.enum(STAGES),
  brief: Brief,
  ledger: Ledger,
  slides: z.unknown().optional(),
  upload: Upload.optional(),   // the "files" stage sends one file per call
  spentUsd: z.number().min(0).max(1000),
});

const fail = (status: number, message: string, retry = false) =>
  NextResponse.json({ ok: false, message, retry } satisfies StageError, { status });

export async function POST(req: Request) {
  if (!process.env.ANTHROPIC_API_KEY || !process.env.PITCH_PASSCODE) return fail(503, 'Live runs aren’t set up on this server yet.');
  let body: z.infer<typeof Body>;
  try {
    body = Body.parse(await req.json());
  } catch {
    return fail(400, 'Something about this request was off. Start the pitch again.');
  }
  if (!passcodeOk(body.passcode)) return fail(401, 'That passcode isn’t right.');
  if (body.spentUsd >= RUN_COST_CAP) return fail(402, `This run has reached its $${RUN_COST_CAP} limit, so it stopped. Nothing more will be spent.`);
  if (body.stage === 'brief' && !takeRun()) return fail(429, `That’s ${DAILY_RUNS} pitches today. Try again tomorrow.`);

  const started = Date.now();
  try {
    const r = await runStage(body.stage, body.brief, body.ledger, body.slides, body.upload);
    console.log(JSON.stringify({ event: 'stage', stage: body.stage, target: body.brief.target, ms: Date.now() - started, cost: r.usage.costUsd, searches: r.usage.searches }));
    return NextResponse.json({ ok: true, output: r.output, trail: r.trail, usage: r.usage } satisfies StageResponse);
  } catch (err) {
    console.error(JSON.stringify({ event: 'stage_error', stage: body.stage, ms: Date.now() - started, message: String(err) }));
    if (err instanceof StageFail) return fail(502, err.message, err.retry);
    if (err instanceof Anthropic.APIConnectionTimeoutError) return fail(504, 'This step took too long. Try it again.', true);
    if (err instanceof Anthropic.RateLimitError) return fail(429, 'Claude is busy right now. Wait a minute and try this step again.', true);
    if (err instanceof Anthropic.APIError && err.status === 400 && /credit|billing|spend/i.test(err.message)) return fail(402, 'The API key has hit its spend limit. Raise it in the Anthropic console, then try again.');
    return fail(502, 'This step didn’t work. Try it again.', true);
  }
}
