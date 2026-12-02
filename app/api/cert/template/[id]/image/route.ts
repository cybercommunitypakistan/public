// FILE: app/api/cert/template/[id]/image/route.ts — the template picture and signature/logo images (staff only)
//   GET  ?field=<id>   → the image          POST ?field=<id> (multipart "file") → upload
import { NextResponse, type NextRequest } from 'next/server';
import { authorize } from '@/lib/auth/guard';
import { db } from '@/lib/db';
import { audit } from '@/lib/audit';
import { rateLimit } from '@/lib/security/rateLimit';
import { getFile, imageSize, putFile, sniff, StorageError } from '@/lib/files/store';
import { isId } from '@/lib/admin/result';
import { CertTemplate } from '@/modules/certificates/models';
import { bgKey, fieldImageKey } from '@/modules/certificates/service';

const json = (error: string, status: number) => NextResponse.json({ error }, { status });
type Ctx = { params: Promise<{ id: string }> };
const fieldId = (req: NextRequest) => { const f = req.nextUrl.searchParams.get('field') ?? ''; return /^[a-z0-9]{1,12}$/i.test(f) ? f : ''; };

export async function GET(req: NextRequest, ctx: Ctx) {
  const auth = await authorize('certificates.view'); if (!auth.ok) return json('Not found', 404);
  const { id } = await ctx.params; if (!isId(id)) return json('Not found', 404);
  await db.connect();
  const t = await CertTemplate.findById(id).select('bgKey').lean();
  const f = fieldId(req), key = f ? fieldImageKey(id, f) : t?.bgKey;
  const file = t && key ? await getFile(key).catch(() => null) : null;
  if (!file) return json('Not found', 404);
  return new NextResponse(new Uint8Array(file.data), { headers: { 'content-type': file.type, 'cache-control': 'private, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' } });
}

export async function POST(req: NextRequest, ctx: Ctx) {
  const auth = await authorize('certificates.manage'); if (!auth.ok) return json(auth.error, 403);
  const { id } = await ctx.params; if (!isId(id)) return json('Invalid template.', 400);
  const rl = await rateLimit(`cert:upload:${auth.user.id}`, 60, 3600); if (!rl.ok) return json('Too many uploads. Try again later.', 429);
  let file: unknown;
  try { file = (await req.formData()).get('file'); } catch { return json('The upload could not be read.', 400); }
  if (!(file instanceof File) || !file.size) return json('No file was sent.', 400);
  if (file.size > 4 * 1024 * 1024) return json('The picture is larger than 4 MB after preparing it. Use a smaller picture.', 413);
  const buf = Buffer.from(await file.arrayBuffer());
  const kind = sniff(buf), size = kind ? imageSize(buf) : null;
  if (!kind || (kind.ext !== 'jpg' && kind.ext !== 'png') || !size) return json('Use a JPG or PNG picture.', 415);
  await db.connect();
  const t = await CertTemplate.findById(id).select('name bgV').lean();
  if (!t) return json('Template not found.', 404);
  const f = fieldId(req);
  try {
    if (f) {
      if (size.w > 4000 || size.h > 4000) return json('That image is too large. 4000 pixels per side at most.', 400);
      await putFile(fieldImageKey(id, f), buf, kind.type);
      return NextResponse.json({ ok: true });
    }
    if (size.w < 800 || size.h < 500) return json(`That picture is only ${size.w} × ${size.h} pixels. Use one at least 800 pixels wide, or it will print blurry.`, 400);
    const key = bgKey(id, kind.ext);
    await putFile(key, buf, kind.type);
    await CertTemplate.updateOne({ _id: id }, { $set: { bgKey: key, bgType: kind.type, w: size.w, h: size.h }, $inc: { bgV: 1 } });
    await audit(auth.user, 'cert.template.picture', `template:${t.name}`, { w: size.w, h: size.h });
    return NextResponse.json({ ok: true, w: size.w, h: size.h, v: t.bgV + 1 });
  } catch (e) { return json(e instanceof StorageError ? e.message : 'The picture could not be stored. Try again.', 502); }
}
