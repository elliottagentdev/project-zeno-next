import { NextRequest, NextResponse } from 'next/server';

export async function POST(request: NextRequest) {
  const body = await request.json();
  console.error('[MAP ERROR]', JSON.stringify(body));
  return NextResponse.json({ ok: true });
}
