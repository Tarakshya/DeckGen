// The sample pitches that ship inside the app. To add one: put its .pitch.json in /samples,
// import it here, and run `npm test` (every sample must pass the schema and the integrity check).

import { Pitch, type Pitch as PitchT } from './pitch';
import cvsOriginal from '@/samples/cvs-original.json';

const RAW: unknown[] = [cvsOriginal];

export const SAMPLES: PitchT[] = RAW.map(r => Pitch.parse(r));

export const sampleById = (id: string) => SAMPLES.find(s => s.id === id) ?? null;
