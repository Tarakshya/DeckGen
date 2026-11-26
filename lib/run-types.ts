// Types shared by the browser (which runs a pitch stage by stage) and the server (which runs one
// stage per call). The browser keeps the "ledger" of everything found so far: sources numbered S1,
// S2…, facts numbered F1, F2…, each fact tied to the source it came from.

import { z } from 'zod';
import type { Stage, TrailEvent } from './pitch';

export const Brief = z.object({
  target: z.string().trim().min(2).max(120),
  func: z.string().trim().max(80).nullable(),         // e.g. "Compensation"; null lets Scout pick
  seller: z.string().trim().min(2).max(80),
  sellerUrl: z.string().trim().url().max(300).nullable(),
  sellerNotes: z.string().trim().max(6000).nullable(), // pasted product notes
  buyer: z.string().trim().max(160).nullable(),        // optional: who the pitch is for
  preparedBy: z.string().trim().min(2).max(80),
  month: z.string().max(30),                           // "November 2026"
});
export type Brief = z.infer<typeof Brief>;

/**
 * A file the person added to the brief: a PDF, or a screenshot or photo of a chart. Each is sent to
 * the server on its own (Vercel accepts at most 4.5 MB per request), read once in the "files"
 * stage, and turned into facts. The file itself is never stored on the server.
 */
export const UPLOAD_TYPES = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'image/gif'] as const;
export const MAX_UPLOADS = 5;
export const MAX_UPLOAD_BYTES = 3 * 1024 * 1024; // before base64; keeps each request under Vercel's limit
export const Upload = z.object({
  name: z.string().trim().min(1).max(120),
  mediaType: z.enum(UPLOAD_TYPES),
  data: z.string().max(Math.ceil(MAX_UPLOAD_BYTES / 3) * 4 + 8), // base64
});
export type Upload = z.infer<typeof Upload>;

export const LedgerSource = z.object({
  id: z.string(), url: z.string().max(600), title: z.string().max(240), publisher: z.string().max(120), date: z.string().max(40).nullable(),
});
export type LedgerSource = z.infer<typeof LedgerSource>;

export const LedgerFact = z.object({
  id: z.string(), text: z.string().max(700), source: z.string(), quote: z.string().max(600).nullable(), verified: z.boolean(),
});
export type LedgerFact = z.infer<typeof LedgerFact>;

export const Product = z.object({ name: z.string().max(80), what: z.string().max(400), url: z.string().max(600).nullable() });
export const Seller = z.object({ name: z.string().max(80), summary: z.string().max(600), products: z.array(Product).max(12) });
export type Seller = z.infer<typeof Seller>;

export const Buyer = z.object({ name: z.string().max(100), title: z.string().max(160), source: z.string().nullable() });
export type Buyer = z.infer<typeof Buyer>;

export const Candidate = z.object({
  id: z.string().max(4), title: z.string().max(160), mechanism: z.string().max(600),
  support: z.string().max(600), kill: z.string().max(600), searchFor: z.string().max(300),
});
export type Candidate = z.infer<typeof Candidate>;

export const Verdict = z.object({
  id: z.string().max(4), verdict: z.enum(['kept', 'dropped']), confidence: z.enum(['low', 'medium', 'high']), reason: z.string().max(600),
});
export type Verdict = z.infer<typeof Verdict>;

export const Chain = z.object({ h1: z.string().max(4), h2: z.string().max(4), why: z.string().max(600) });

export const CalcOut = z.object({
  id: z.string(), label: z.string().max(160), formula: z.string().max(400), expr: z.string().max(400),
  inputs: z.array(z.object({ key: z.string().max(40), name: z.string().max(120), value: z.number(), display: z.string().max(60), source: z.string().nullable() })).max(10),
  value: z.number(), result: z.string().max(60),
});
export type CalcOut = z.infer<typeof CalcOut>;

/** Everything the browser has gathered; sent to each stage that needs it. */
export const Ledger = z.object({
  seller: Seller.nullable(),
  buyer: Buyer.nullable(),
  func: z.string().max(80).nullable(),
  sources: z.array(LedgerSource).max(60),
  facts: z.array(LedgerFact).max(120),
  candidates: z.array(Candidate).max(8),
  verdicts: z.array(Verdict).max(8),
  chain: Chain.nullable(),
  calcs: z.array(CalcOut).max(20),
});
export type Ledger = z.infer<typeof Ledger>;

export const emptyLedger = (): Ledger => ({
  seller: null, buyer: null, func: null, sources: [], facts: [], candidates: [], verdicts: [], chain: null, calcs: [],
});

/** What a stage found, before the browser numbers it into the ledger. Sources and facts carry URLs. */
export interface Found {
  sources: { url: string; title: string; publisher: string; date: string | null }[];
  facts: { text: string; url: string; quote: string | null; verified: boolean }[];
}

export interface Usage { costUsd: number; seconds: number; searches: number; model: string }

export type StageOutput =
  | { stage: 'brief'; seller: Seller; found: Found }
  | { stage: 'files'; found: Found }
  | { stage: 'scout'; buyer: Buyer & { url: string | null }; func: string; found: Found }
  | { stage: 'hypothesize'; candidates: Candidate[] }
  | { stage: 'test'; verdicts: Verdict[]; chain: z.infer<typeof Chain>; found: Found }
  | { stage: 'size'; calcs: CalcOut[] }
  | { stage: 'write'; slides: unknown }
  | { stage: 'check'; slides: unknown; flags: string[] };

export interface StageResponse { ok: true; output: StageOutput; trail: TrailEvent[]; usage: Usage }
export interface StageError { ok: false; message: string; retry: boolean }

export type StageStatus = 'pending' | 'running' | 'done' | 'failed';

export interface RunState {
  id: string;
  startedAt: string;
  brief: Brief;
  ledger: Ledger;
  slides: unknown | null;
  flags: string[];
  stages: Record<Stage, { status: StageStatus; error: string | null; usage: Usage | null; trail: TrailEvent[] }>;
  /** Files still to read. Emptied once the "files" stage has read them (their facts stay in the ledger). */
  uploads: Upload[];
  /** Names of every file added, kept for the record after the data is dropped. */
  uploadNames: string[];
  /** How many uploads the "files" stage has finished, so a retry carries on from the next one. */
  uploadsDone: number;
  pitchId: string | null;
}

export const PRICES: Record<string, { in: number; out: number; cacheRead: number; cacheWrite: number }> = {
  // US$ per million tokens.
  'claude-sonnet-5-5': { in: 2, out: 10, cacheRead: 0.2, cacheWrite: 2.5 },
  'claude-opus-5-5': { in: 4, out: 20, cacheRead: 0.2, cacheWrite: 5 },
};
export const SEARCH_PRICE = 0.01; // $10 per 1,000 searches
export const RUN_COST_CAP = 4;    // a run stops cleanly past this
