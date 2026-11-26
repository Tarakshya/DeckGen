// POST /api/unlock — checks the passcode without spending anything. Body: { passcode }.

import { NextResponse } from 'next/server';
import { passcodeOk } from '@/lib/passcode';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  if (!process.env.PITCH_PASSCODE) return NextResponse.json({ ok: false, message: 'Live runs aren’t set up on this server yet.' }, { status: 503 });
  let passcode: unknown = null;
  try { passcode = (await req.json())?.passcode; } catch { /* fall through */ }
  // A small pause makes guessing slow.
  await new Promise(r => setTimeout(r, 400));
  return passcodeOk(passcode)
    ? NextResponse.json({ ok: true })
    : NextResponse.json({ ok: false, message: 'That passcode isn’t right.' }, { status: 401 });
}
