'use client';

// On-device storage (IndexedDB) for T's own pitches and for runs in progress. There is no database:
// a run's stage results are saved here as each stage finishes, so closing the tab loses nothing and
// a reopened run carries on from the last finished stage.

import { Pitch, type Pitch as PitchT } from './pitch';
import type { RunState } from './run-types';

const DB = 'thesis';
const VERSION = 1;

function db(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, VERSION);
    req.onupgradeneeded = () => {
      const d = req.result;
      if (!d.objectStoreNames.contains('pitches')) d.createObjectStore('pitches', { keyPath: 'id' });
      if (!d.objectStoreNames.contains('runs')) d.createObjectStore('runs', { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(store: 'pitches' | 'runs', mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db();
  return new Promise((resolve, reject) => {
    const t = d.transaction(store, mode);
    const req = fn(t.objectStore(store));
    t.oncomplete = () => resolve(req.result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}

export async function listPitches(): Promise<PitchT[]> {
  try {
    const all = await tx<unknown[]>('pitches', 'readonly', s => s.getAll());
    return all.flatMap(x => { const r = Pitch.safeParse(x); return r.success ? [r.data] : []; })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch { return []; }
}
export async function getPitch(id: string): Promise<PitchT | null> {
  try {
    const r = Pitch.safeParse(await tx('pitches', 'readonly', s => s.get(id)));
    return r.success ? r.data : null;
  } catch { return null; }
}
export const savePitch = (p: PitchT) => tx('pitches', 'readwrite', s => s.put(p));
export const deletePitch = (id: string) => tx('pitches', 'readwrite', s => s.delete(id));

export async function listRuns(): Promise<RunState[]> {
  try { return (await tx<RunState[]>('runs', 'readonly', s => s.getAll())).sort((a, b) => b.startedAt.localeCompare(a.startedAt)); }
  catch { return []; }
}
export async function getRun(id: string): Promise<RunState | null> {
  try { return (await tx<RunState | undefined>('runs', 'readonly', s => s.get(id))) ?? null; } catch { return null; }
}
export const saveRun = (r: RunState) => tx('runs', 'readwrite', s => s.put(r));
export const deleteRun = (id: string) => tx('runs', 'readwrite', s => s.delete(id));
