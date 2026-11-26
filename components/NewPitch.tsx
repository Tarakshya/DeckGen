'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { STAGES, type Pitch, type Stage } from '@/lib/pitch';
import { MAX_UPLOADS, RUN_COST_CAP, type Brief, type RunState, type Upload } from '@/lib/run-types';
import { readUpload, uploadSize } from '@/lib/upload-client';
import { assemble, newRun, nextStage, runOne, spent, upgradeRun } from '@/lib/runner';
import { deleteRun, getRun, listRuns, savePitch, saveRun } from '@/lib/store';
import { STAGE_NAMES } from './Trail';
import { Slides } from './Slides';

const KEY = 'thesis:passcode';
const getCode = () => { try { return localStorage.getItem(KEY) ?? ''; } catch { return ''; } };
const setCode = (v: string) => { try { if (v) localStorage.setItem(KEY, v); else localStorage.removeItem(KEY); } catch { /* private mode */ } };

function Unlock({ onOk }: { onOk: (code: string) => void }) {
  const [code, setC] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function go(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr(null);
    try {
      const res = await fetch('/api/unlock', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ passcode: code }) });
      const data = await res.json();
      if (data.ok) { setCode(code); onOk(code); } else setErr(data.message);
    } catch { setErr('No connection. Try again.'); } finally { setBusy(false); }
  }
  return (
    <form className="form" onSubmit={go}>
      <p className="muted" style={{ margin: 0 }}>Live runs use real research and cost a few dollars each, so they are for the owner only. Everyone else can browse the sample pitches.</p>
      <div className="field">
        <label htmlFor="pc">Passcode</label>
        <input id="pc" type="password" autoComplete="current-password" value={code} onChange={e => setC(e.target.value)} autoFocus />
        <small>Asked once on this device.</small>
      </div>
      {err ? <p className="err">{err}</p> : null}
      <div><button className="btn primary" disabled={busy || !code.trim()}>{busy ? 'Checking…' : 'Unlock'}</button></div>
    </form>
  );
}

const monthNow = () => new Date().toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });

function Files({ files, setFiles }: { files: Upload[]; setFiles: (f: Upload[]) => void }) {
  const [busy, setBusy] = useState(false);
  const [errs, setErrs] = useState<string[]>([]);
  const input = useRef<HTMLInputElement>(null);
  async function add(list: FileList | null) {
    if (!list?.length) return;
    setBusy(true);
    const next = [...files];
    const problems: string[] = [];
    for (const f of Array.from(list)) {
      if (next.length >= MAX_UPLOADS) { problems.push(`Up to ${MAX_UPLOADS} files; “${f.name}” wasn’t added.`); continue; }
      const r = await readUpload(f);
      if (typeof r === 'string') problems.push(r);
      else if (!next.some(x => x.name === r.name && x.data.length === r.data.length)) next.push(r);
    }
    setFiles(next);
    setErrs(problems);
    setBusy(false);
    if (input.current) input.current.value = '';
  }
  const kb = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
  return (
    <div className="field">
      <label htmlFor="up">Your own material <span className="muted">(optional)</span></label>
      <small>PDFs, or screenshots and photos of charts and tables, up to {MAX_UPLOADS} files, 3 MB each. Thesis reads each one and cites it as material you provided. Files are sent to Claude to be read, and are not stored.</small>
      {files.length ? (
        <ul className="files">
          {files.map((f, i) => (
            <li key={`${f.name}-${i}`}>
              <span className="ftype">{f.mediaType === 'application/pdf' ? 'PDF' : 'Image'}</span>
              <span className="fname">{f.name}</span>
              <span className="muted">{kb(uploadSize(f))}</span>
              <button type="button" className="close" aria-label={`Remove ${f.name}`} onClick={() => setFiles(files.filter((_, j) => j !== i))}>Remove</button>
            </li>
          ))}
        </ul>
      ) : null}
      {files.length < MAX_UPLOADS ? (
        <div>
          <input ref={input} id="up" type="file" multiple accept="application/pdf,.pdf,image/png,image/jpeg,image/webp,image/gif" onChange={e => void add(e.target.files)} className="sr-only" />
          <button type="button" className="btn" disabled={busy} onClick={() => input.current?.click()}>{busy ? 'Reading…' : files.length ? 'Add another file' : 'Add PDFs or chart images'}</button>
        </div>
      ) : null}
      {errs.map((e, i) => <p className="err" key={i} style={{ margin: 0 }}>{e}</p>)}
    </div>
  );
}

function BriefForm({ onStart }: { onStart: (b: Brief, files: Upload[]) => void }) {
  const [files, setFiles] = useState<Upload[]>([]);
  const [f, setF] = useState({ target: '', func: '', seller: 'Lyzr', sellerUrl: 'https://www.lyzr.ai', sellerNotes: '', buyer: '', preparedBy: 'Tarakshya Mehrish' });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  const [err, setErr] = useState<string | null>(null);
  function go(e: React.FormEvent) {
    e.preventDefault();
    let url: string | null = f.sellerUrl.trim() || null;
    if (url && !/^https?:\/\//.test(url)) url = `https://${url}`;
    try { if (url) new URL(url); } catch { setErr('The seller website doesn’t look like a web address.'); return; }
    if (!url && !f.sellerNotes.trim()) { setErr('Give the seller’s website or a few lines about what it sells.'); return; }
    onStart({
      target: f.target.trim(), func: f.func.trim() || null, seller: f.seller.trim(), sellerUrl: url,
      sellerNotes: f.sellerNotes.trim() || null, buyer: f.buyer.trim() || null, preparedBy: f.preparedBy.trim(), month: monthNow(),
    }, files);
  }
  return (
    <form className="form" onSubmit={go}>
      <div className="field"><label htmlFor="t">Target company</label><input id="t" value={f.target} onChange={set('target')} placeholder="e.g. CVS Health" required minLength={2} /></div>
      <div className="field"><label htmlFor="fn">Function <span className="muted">(optional)</span></label><input id="fn" value={f.func} onChange={set('func')} placeholder="e.g. Compensation, Claims, Procurement" /><small>Leave empty and Thesis picks the one where the evidence of pain is strongest.</small></div>
      <div className="field"><label htmlFor="s">Seller</label><input id="s" value={f.seller} onChange={set('seller')} required minLength={2} /></div>
      <div className="field"><label htmlFor="su">Seller website</label><input id="su" value={f.sellerUrl} onChange={set('sellerUrl')} inputMode="url" placeholder="https://" /></div>
      <div className="field"><label htmlFor="sn">Notes on the seller’s products <span className="muted">(optional)</span></label><textarea id="sn" value={f.sellerNotes} onChange={set('sellerNotes')} placeholder="Paste product names and what they do, if the website doesn’t say it well." /></div>
      <div className="field"><label htmlFor="b">Who it’s for <span className="muted">(optional)</span></label><input id="b" value={f.buyer} onChange={set('buyer')} placeholder="Found from filings if left empty" /></div>
      <Files files={files} setFiles={setFiles} />
      <div className="field"><label htmlFor="p">Prepared by</label><input id="p" value={f.preparedBy} onChange={set('preparedBy')} required minLength={2} /></div>
      {err ? <p className="err">{err}</p> : null}
      <div><button className="btn primary">Run the pitch</button> <span className="muted" style={{ fontSize: 13, marginLeft: 8 }}>About 4–6 minutes and $2–3. Stops itself at ${RUN_COST_CAP}.</span></div>
    </form>
  );
}

function Tracker({ run, current, onRetry }: { run: RunState; current: Stage | null; onRetry: (s: Stage) => void }) {
  return (
    <div className="tracker" aria-live="polite">
      {STAGES.map(s => {
        const st = run.stages[s];
        const state = st.status === 'done' ? 'done' : st.status === 'failed' ? 'failed' : current === s ? 'running' : 'pending';
        const last = st.trail.filter(e => e.kind !== 'search').slice(-1)[0];
        return (
          <div className={`tr-row ${state}`} key={s}>
            <span className="dot" aria-hidden />
            <div>
              <b style={{ fontWeight: 500 }}>{STAGE_NAMES[s].name}</b> <span className="muted">· {STAGE_NAMES[s].what}</span>
              {state === 'running' ? <small>Working… {s === 'scout' || s === 'test' ? 'searching and reading pages' : s === 'write' ? 'writing the slides' : s === 'files' ? `reading file ${run.uploadsDone + 1} of ${run.uploadNames.length}` : ''}</small> : null}
              {s === 'files' && state === 'pending' ? <small>{run.uploadNames.length ? `${run.uploadNames.length} file${run.uploadNames.length > 1 ? 's' : ''} to read` : 'None added; skipped'}</small> : null}
              {state === 'done' && last ? <small>{last.text}</small> : null}
              {state === 'failed' ? <small className="err">{st.error} <button className="btn" style={{ minHeight: 30, marginLeft: 6 }} onClick={() => onRetry(s)}>Try this step again</button></small> : null}
            </div>
            <div className="right">{st.usage ? <>{Math.round(st.usage.seconds)}s<br />${st.usage.costUsd.toFixed(2)}</> : null}</div>
          </div>
        );
      })}
      <div className="muted" style={{ fontSize: 13 }}>Spent so far: ${spent(run).toFixed(2)} · saved on this device after every step, so you can close this page and come back.</div>
    </div>
  );
}

export function NewPitch() {
  const router = useRouter();
  const params = useSearchParams();
  const [code, setC] = useState<string | null>(null);
  const [run, setRun] = useState<RunState | null>(null);
  const [current, setCurrent] = useState<Stage | null>(null);
  const [draft, setDraft] = useState<Pitch | null>(null);
  const [open, setOpen] = useState<RunState[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const going = useRef(false);

  useEffect(() => { setC(getCode()); listRuns().then(rs => setOpen(rs.filter(r => !r.pitchId).map(upgradeRun))); }, []);
  useEffect(() => {
    const id = params.get('run');
    if (id) getRun(id).then(r => { if (r) setRun(upgradeRun(r)); });
  }, [params]);

  const drive = useCallback(async (start: RunState, passcode: string) => {
    if (going.current) return;
    going.current = true;
    let r = start;
    try {
      for (let s = nextStage(r); s; s = nextStage(r)) {
        setCurrent(s);
        r = { ...r, stages: { ...r.stages, [s]: { ...r.stages[s], status: 'running', error: null } } };
        setRun(r);
        r = await runOne(r, s, passcode);
        await saveRun(r);
        setRun(r);
        if (r.stages[s].status === 'failed') {
          if (/passcode/i.test(r.stages[s].error ?? '')) { setCode(''); setC(''); }
          return;
        }
        if (s === 'write') { try { setDraft(assemble({ ...r, flags: [] })); } catch { /* shown after Check */ } }
      }
      const pitch = assemble(r);
      await savePitch(pitch);
      r = { ...r, pitchId: pitch.id };
      await saveRun(r);
      await deleteRun(r.id);
      router.push(`/yours?id=${encodeURIComponent(pitch.id)}`);
    } catch (e) {
      console.error(e);
      setErr('The finished pitch didn’t pass its final check. Try the Write step again.');
      r = { ...r, stages: { ...r.stages, write: { ...r.stages.write, status: 'failed', error: 'Try writing again.' }, check: { ...r.stages.check, status: 'pending' } } };
      await saveRun(r);
      setRun(r);
    } finally {
      setCurrent(null);
      going.current = false;
    }
  }, [router]);

  if (code === null) return null;
  if (!code) return <Unlock onOk={setC} />;

  if (!run) {
    return (
      <>
        {open.length ? (
          <div className="tracker">
            <div className="caps">Unfinished on this device</div>
            {open.map(r => (
              <div className="tr-row" key={r.id}>
                <span className="dot" aria-hidden />
                <div>{r.brief.seller} × {r.brief.target}<small>{STAGES.filter(s => r.stages[s].status === 'done').length} of {STAGES.length} steps done · ${spent(r).toFixed(2)}</small></div>
                <div className="right"><button className="btn" onClick={() => { setRun(r); void drive(r, code); }}>Resume</button></div>
              </div>
            ))}
          </div>
        ) : null}
        <BriefForm onStart={async (b, files) => { const r = newRun(b, files); await saveRun(r); setRun(r); void drive(r, code); }} />
      </>
    );
  }

  const failed = STAGES.find(s => run.stages[s].status === 'failed');
  return (
    <>
      <div className="caps" style={{ marginBottom: 8 }}>{run.brief.seller} × {run.brief.target}{run.ledger.func ? ` · ${run.ledger.func}` : ''}</div>
      <Tracker run={run} current={current} onRetry={s => {
        const r = { ...run, stages: { ...run.stages, [s]: { ...run.stages[s], status: 'pending' as const, error: null } } };
        setRun(r); void drive(r, code);
      }} />
      {!current && !failed && nextStage(run) ? <button className="btn primary" onClick={() => void drive(run, code)}>Continue</button> : null}
      {err ? <p className="err">{err}</p> : null}
      {draft && current === 'check' ? (
        <>
          <p className="muted">Draft slides, while the last check runs:</p>
          <Slides pitch={draft} open={() => {}} />
        </>
      ) : null}
    </>
  );
}
