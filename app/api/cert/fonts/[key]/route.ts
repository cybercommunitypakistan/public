// FILE: app/api/cert/fonts/[key]/route.ts — the bundled certificate fonts, for the designer (staff only)
import { NextResponse, type NextRequest } from 'next/server';
import { authorize } from '@/lib/auth/guard';
import { fontBytes } from '@/modules/certificates/fonts';

export async function GET(_req: NextRequest, ctx: { params: Promise<{ key: string }> }) {
  const auth = await authorize('certificates.view'); if (!auth.ok) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  try {
    const data = await fontBytes((await ctx.params).key);
    return new NextResponse(new Uint8Array(data), { headers: { 'content-type': 'font/ttf', 'cache-control': 'private, max-age=31536000, immutable' } });
  } catch { return NextResponse.json({ error: 'Not found' }, { status: 404 }); }
}
