// =============================================================================
// FILE: app/api/cert/file/[certId]/route.ts — public PDF of a certificate
// Anyone who has the ID may open the certificate (that is what verifying means),
// but IDs are random and this route is rate limited, so they can't be harvested.
// Revoked certificates are never served. A missing file is re-created.
// =============================================================================
import { NextResponse, type NextRequest } from 'next/server';
import { db } from '@/lib/db';
import { rateLimit } from '@/lib/security/rateLimit';
import { isBlocked } from '@/lib/security/guard';
import { requestInfo } from '@/lib/security/request';
import { CERT_ID_RE, certificatePdf } from '@/modules/certificates/service';

const text = (msg: string, status: number) => new NextResponse(msg, { status, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });

export async function GET(req: NextRequest, ctx: { params: Promise<{ certId: string }> }) {
  const certId = (await ctx.params).certId.toUpperCase();
  if (!CERT_ID_RE.test(certId)) return text('Not found.', 404);
  try {
    await db.connect();
    const { ip } = await requestInfo();
    if (await isBlocked(ip)) return text('Not available.', 403);
    const rl = await rateLimit(`cert:file:${ip}`, 40, 600);
    if (!rl.ok) return text('Too many downloads. Try again in a few minutes.', 429);
    const r = await certificatePdf(certId);
    if (!r.ok) {
      if (r.reason === 'not_found') return text('Not found.', 404);
      if (r.reason === 'revoked') return text('This certificate has been revoked.', 410);
      return text('This certificate is genuine, but its file is not available right now. Please try again later or contact Cyber Community Pakistan.', 503);
    }
    const dl = req.nextUrl.searchParams.get('dl') === '1';
    return new NextResponse(new Uint8Array(r.pdf), { headers: {
      'content-type': 'application/pdf', 'content-disposition': `${dl ? 'attachment' : 'inline'}; filename="${certId}.pdf"`, 'cache-control': 'private, no-store', 'x-robots-tag': 'noindex', 'x-content-type-options': 'nosniff' } });
  } catch { return text('The certificate service is not available right now. Please try again later.', 503); }
}
