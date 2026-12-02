// FILE: app/api/cert/export/route.ts — CSV of issued certificates (same filters as the list)
import { NextResponse, type NextRequest } from 'next/server';
import { authorize } from '@/lib/auth/guard';
import { db } from '@/lib/db';
import { audit } from '@/lib/audit';
import { csvResponse, toCsv } from '@/lib/csv';
import { Certificate } from '@/modules/certificates/models';
import { certFilter } from '@/modules/certificates/query';
import { verifyUrl } from '@/modules/certificates/service';

export async function GET(req: NextRequest) {
  const auth = await authorize('certificates.view');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: 403 });
  await db.connect();
  const rows = await Certificate.find(certFilter(Object.fromEntries(req.nextUrl.searchParams))).sort({ createdAt: -1 }).limit(20000).lean();
  await audit(auth.user, 'cert.export', 'certificates', { rows: rows.length });
  return csvResponse('certificates', toCsv(
    ['certificate_id', 'name', 'email', 'title', 'type', 'event', 'issued_at', 'expires_at', 'status', 'emailed_at', 'verify_link', 'batch', 'issued_by'],
    rows.map((c) => [c.certId, c.recipientName, c.recipientEmail, c.title, c.kind, c.values?.event ?? '', c.issuedAt, c.expiresAt ?? '', c.status, c.emailedAt ?? '', verifyUrl(c.certId), c.batch, c.issuedBy]),
  ));
}
