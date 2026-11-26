// One Claude call for one stage: runs the turn to completion (server tools can pause a long turn),
// totals the cost, and records what Claude searched and read, so the stage can (a) write the
// research trail and (b) reject any fact whose URL Claude never actually saw. Server-only.

import Anthropic from '@anthropic-ai/sdk';
import { PRICES, SEARCH_PRICE, type Usage } from '../run-types';

export const SONNET = process.env.THESIS_READ_MODEL ?? 'claude-sonnet-5-5';
export const OPUS = process.env.THESIS_THINK_MODEL ?? 'claude-opus-5-5';

export interface CallOpts {
  model: string;
  system: string;
  content: Anthropic.ContentBlockParam[];
  tools?: Anthropic.Messages.ToolUnion[];
  /** A JSON schema the answer must follow (structured outputs). Null for shapes too big for it, such as the six slides; those are checked in code instead. */
  schema: Record<string, unknown> | null;
  maxTokens: number;
  think?: boolean;
  effort?: 'low' | 'medium' | 'high';
  timeoutMs?: number;
  rounds?: number;
}

export interface CallResult {
  json: unknown;
  usage: Usage;
  searches: string[];                                   // queries, in order
  seen: Map<string, { title: string; date: string | null }>; // every URL in search results or fetched
  fetched: Map<string, string>;                         // URL → text Claude read in full
  stop: string | null;
}

export const normUrl = (u: string) => {
  try {
    const x = new URL(u.trim());
    x.hash = '';
    const s = x.toString();
    return s.endsWith('/') ? s.slice(0, -1) : s;
  } catch { return u.trim(); }
};

function lastJson(content: Anthropic.ContentBlock[]): unknown {
  const text = content.filter((b): b is Anthropic.TextBlock => b.type === 'text').map(b => b.text).join('').trim();
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  try { return JSON.parse(text.slice(start, end + 1)); } catch { return null; }
}

export function costOf(model: string, u: Anthropic.Usage): number {
  const p = PRICES[model] ?? PRICES['claude-opus-5-5'];
  const M = 1_000_000;
  return (u.input_tokens * p.in + u.output_tokens * p.out
    + (u.cache_read_input_tokens ?? 0) * p.cacheRead + (u.cache_creation_input_tokens ?? 0) * p.cacheWrite) / M
    + (u.server_tool_use?.web_search_requests ?? 0) * SEARCH_PRICE;
}

export async function callClaude(o: CallOpts): Promise<CallResult> {
  const started = Date.now();
  const client = new Anthropic({ timeout: o.timeoutMs ?? 240_000, maxRetries: 1 });
  const messages: Anthropic.MessageParam[] = [{ role: 'user', content: o.content }];
  const searches: string[] = [];
  const seen = new Map<string, { title: string; date: string | null }>();
  const fetched = new Map<string, string>();
  let cost = 0;
  let nSearch = 0;
  let msg: Anthropic.Message | null = null;

  for (let round = 0; round < (o.rounds ?? 4); round++) {
    msg = await client.messages.create({
      model: o.model,
      max_tokens: o.maxTokens,
      system: [{ type: 'text', text: o.system, cache_control: { type: 'ephemeral' } }],
      tools: o.tools,
      ...(o.think ? { thinking: { type: 'adaptive' as const } } : {}),
      output_config: { ...(o.schema ? { format: { type: 'json_schema' as const, schema: o.schema } } : {}), ...(o.effort ? { effort: o.effort } : {}) },
      messages,
    });
    cost += costOf(o.model, msg.usage);
    nSearch += msg.usage.server_tool_use?.web_search_requests ?? 0;
    for (const b of msg.content) {
      if (b.type === 'server_tool_use' && b.name === 'web_search') {
        const q = (b.input as { query?: unknown })?.query;
        if (typeof q === 'string') searches.push(q);
      }
      if (b.type === 'web_search_tool_result' && Array.isArray(b.content)) {
        for (const r of b.content) seen.set(normUrl(r.url), { title: r.title, date: r.page_age ?? null });
      }
      if (b.type === 'web_fetch_tool_result' && b.content.type === 'web_fetch_result') {
        const url = normUrl(b.content.url);
        const doc = b.content.content;
        seen.set(url, { title: doc.title ?? url, date: null });
        if (doc.source.type === 'text') fetched.set(url, doc.source.data);
      }
    }
    if (msg.stop_reason !== 'pause_turn') break;
    messages.push({ role: 'assistant', content: msg.content });
  }

  return {
    json: msg ? lastJson(msg.content) : null,
    usage: { costUsd: cost, seconds: (Date.now() - started) / 1000, searches: nSearch, model: o.model },
    searches,
    seen,
    fetched,
    stop: msg?.stop_reason ?? null,
  };
}

/** Whether a quote really appears in a page Claude fetched (whitespace and quote marks ignored). */
export function quoteFound(page: string | undefined, quote: string | null): boolean {
  if (!page || !quote) return false;
  const n = (s: string) => s.toLowerCase().replace(/[“”"‘’'`]/g, '').replace(/\s+/g, ' ').trim();
  const q = n(quote);
  return q.length >= 12 && n(page).includes(q.slice(0, 160));
}
