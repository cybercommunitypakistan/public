// FILE: app/api/cert/template/[id]/preview/route.ts — sample PDF of a template (staff only). ?long=1 uses a very long name.
import { NextResponse, type NextRequest } from 'next/server';
import { authorize } from '@/lib/auth/guard';
import { db } from '@/lib/db';
import { StorageError } from '@/lib/files/store';
import { isId } from '@/lib/admin/result';
import { CertTemplate, type ICertTemplate } from '@/modules/certificates/models';
import { previewPdf } from '@/modules/certificates/service';

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const auth = await authorize('certificates.view'); if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: 403 });
  const { id } = await ctx.params; if (!isId(id)) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  await db.connect();
  const tpl = await CertTemplate.findById(id).lean<ICertTemplate>();
  if (!tpl) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  if (!tpl.w) return new NextResponse('Upload the certificate picture first.', { status: 400 });
  try {
    const pdf = await previewPdf(tpl, req.nextUrl.searchParams.get('long') === '1');
    return new NextResponse(new Uint8Array(pdf), { headers: { 'content-type': 'application/pdf', 'content-disposition': 'inline; filename="preview.pdf"', 'cache-control': 'no-store' } });
  } catch (e) { return new NextResponse(e instanceof StorageError ? e.message : 'The preview could not be created.', { status: 500 }); }
}
