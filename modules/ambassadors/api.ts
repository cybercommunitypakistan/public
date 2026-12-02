// =============================================================================
// FILE: modules/ambassadors/api.ts — file + export endpoints of the module
// The route files under app/api/amb/ only re-export these handlers.
// Every file is private: it is streamed through here after an access check,
// never served from a public bucket URL.
// =============================================================================
import 'server-only';
import { randomBytes } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { db } from '@/lib/db';
import { getCurrentUser } from '@/lib/auth/session';
import { can } from '@/lib/auth/guard';
import { audit } from '@/lib/audit';
import { rateLimit } from '@/lib/security/rateLimit';
import { csvResponse, toCsv } from '@/lib/csv';
import { getFile, imageSize, putFile, sniff, StorageError } from '@/lib/files/store';
import { isId } from '@/lib/admin/result';
import { getMe, inScope } from './access';
import { Activity, Application, Appointment, Asset, Member, OrgUnit, Report } from './models';
import { applicationFilter, memberFilter } from './query';

const json = (error: string, status: number) => NextResponse.json({ error }, { status });
const MAX = 4 * 1024 * 1024;

async function readUpload(req: NextRequest, images: boolean): Promise<{ buf: Buffer; kind: { ext: string; type: string }; name: string } | NextResponse> {
  if (Number(req.headers.get('content-length') ?? 0) > MAX + 100_000) return json('That file is larger than 4 MB.', 413);
  let file: unknown;
  try { file = (await req.formData()).get('file'); } catch { return json('Upload could not be read.', 400); }
  if (!(file instanceof File) || !file.size) return json('No file was sent.', 400);
  if (file.size > MAX) return json('That file is larger than 4 MB.', 413);
  const buf = Buffer.from(await file.arrayBuffer());
  const kind = sniff(buf);                           // decided by the file's real contents, not its name
  if (!kind || (images && kind.ext === 'pdf')) return json(images ? 'Use a JPG, PNG or WebP picture.' : 'Use a JPG, PNG, WebP picture or a PDF.', 415);
  return { buf, kind, name: file.name.replace(/[^\w. -]+/g, '').slice(0, 80) || `file.${kind.ext}` };
}
const send = (data: Buffer, type: string, name?: string, cache = 'private, max-age=300') => new NextResponse(new Uint8Array(data), { headers: {
  'content-type': type, 'cache-control': cache, 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; sandbox",
  ...(name ? { 'content-disposition': `${type === 'application/pdf' ? 'attachment' : 'inline'}; filename="${name.replace(/[^\w. -]+/g, '_')}"` } : {}) } });

// ---------- profile photo --------------------------------------------------------------
export async function photoUpload(req: NextRequest) {
  const r = await getMe();
  if (!r.me) return json('Sign in again.', 401);
  const rl = await rateLimit(`amb:photo:${r.me.user.id}`, 12, 900); if (!rl.ok) return json('Too many uploads. Try again in a few minutes.', 429);
  const up = await readUpload(req, true); if (up instanceof NextResponse) return up;
  if (up.kind.ext === 'webp') return json('Use a JPG or PNG picture.', 415);
  const size = imageSize(up.buf);
  if (!size || size.w < 200 || size.h < 200) return json('That picture is too small. Use one that is at least 200 × 200 pixels.', 400);
  const key = `amb/photo/${r.me.member._id}.${up.kind.ext}`;
  try { await putFile(key, up.buf, up.kind.type); } catch (e) { return json(e instanceof StorageError ? e.message : 'The photo could not be stored. Try again.', 502); }
  await Member.updateOne({ _id: r.me.member._id }, { $set: { photoKey: key }, $inc: { photoV: 1 } });
  return NextResponse.json({ ok: true, url: `/api/amb/photo/${r.me.member._id}?v=${r.me.member.photoV + 1}` });
}
/** Photos are visible to signed-in staff and ambassadors only. */
export async function photoGet(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user || !(can(user, 'amb.view') || can(user, 'portal.access'))) return json('Not found', 404);
  const { id } = await ctx.params;
  if (!isId(id)) return json('Not found', 404);
  const m = await Member.findById(id).select('photoKey').lean();
  const f = m?.photoKey ? await getFile(m.photoKey).catch(() => null) : null;
  if (!f) return json('Not found', 404);
  return send(f.data, f.type, undefined, 'private, max-age=86400, immutable');
}

// ---------- evidence + assets ----------------------------------------------------------
export async function fileUpload(req: NextRequest) {
  const purpose = req.nextUrl.searchParams.get('for');
  if (purpose === 'asset') {
    const user = await getCurrentUser();
    if (!user || !can(user, 'amb.review')) return json('Not allowed.', 403);
    const up = await readUpload(req, false); if (up instanceof NextResponse) return up;
    const key = `amb/asset/${randomBytes(12).toString('hex')}.${up.kind.ext}`;
    try { await putFile(key, up.buf, up.kind.type); } catch (e) { return json(e instanceof StorageError ? e.message : 'The file could not be stored.', 502); }
    return NextResponse.json({ ok: true, key, name: up.name });
  }
  const r = await getMe();
  if (!r.me) return json('Sign in again.', 401);
  const rl = await rateLimit(`amb:upload:${r.me.user.id}`, 30, 3600); if (!rl.ok) return json('Too many uploads in the last hour.', 429);
  const up = await readUpload(req, false); if (up instanceof NextResponse) return up;
  const key = `amb/ev/${r.me.member._id}/${randomBytes(10).toString('hex')}.${up.kind.ext}`;
  try { await putFile(key, up.buf, up.kind.type); } catch (e) { return json(e instanceof StorageError ? e.message : 'The file could not be stored.', 502); }
  return NextResponse.json({ ok: true, key, name: up.name });
}
export async function fileGet(req: NextRequest) {
  const key = req.nextUrl.searchParams.get('key') ?? '';
  const user = await getCurrentUser();
  if (!user) return json('Not found', 404);
  const staff = can(user, 'amb.view');
  let name = 'file';
  const ev = /^amb\/ev\/([a-f0-9]{24})\/[a-f0-9]{20}\.(pdf|png|jpg|webp)$/.exec(key);
  if (ev) {
    const r = await getMe();
    const own = r.me && String(r.me.member._id) === ev[1];
    // a leader may open evidence of people whose work or reports they are allowed to review
    if (!staff && !own && !(r.me && ((await inScope('work.review', ev[1])) || (await inScope('report.review', ev[1]))))) return json('Not found', 404);
    name = `evidence.${ev[2]}`;
  } else if (/^amb\/asset\/[a-f0-9]{24}\.(pdf|png|jpg|webp)$/.test(key)) {
    const asset = await Asset.findOne({ fileKey: key }).select('audience fileName').lean();
    if (!asset) return json('Not found', 404);
    if (!staff) {
      const r = await getMe();
      if (!r.me || (asset.audience === 'leaders' && !r.me.isLeader) || (asset.audience === 'secureher' && !r.me.member.secureHer)) return json('Not found', 404);
    }
    name = asset.fileName || 'asset';
  } else return json('Not found', 404);
  const f = await getFile(key).catch(() => null);
  if (!f) return json('This file is no longer available.', 404);
  return send(f.data, f.type, name);
}

// ---------- CSV exports + sample files -------------------------------------------------
const SAMPLES: Record<string, [string[], string[][]]> = {
  'sample-members': [['name', 'email', 'phone', 'city', 'province', 'institution', 'designation', 'unit', 'secureher'], [['Example Person', 'person@example.com', '+92 300 0000000', 'Lahore', 'Punjab', 'Example University', 'Campus Captain', 'Example University', 'no']]],
  'sample-institutions': [['name', 'type', 'city', 'province', 'campus', 'address', 'website', 'focal person', 'focal email', 'focal phone', 'students', 'mou', 'notes'], [['Example University', 'University', 'Lahore', 'Punjab', 'Main campus', '1 Example Road', 'https://example.edu.pk', 'Dr Example', 'focal@example.edu.pk', '+92 42 0000000', '12000', 'Signed', '']]],
  'sample-applications': [['Timestamp', 'Full Name', 'Email Address', 'Whatsapp (with country code)', 'Country', 'City', 'Education or Professional Status', 'Institution/Organization Name', 'Current Field of Study or Work', 'Linkedin Profile URL', 'Which status describes your level in cybersecurity?', 'Your Primary Domain', 'What have you done so far to learn, contribute or help other?', 'Why you want to become a CCP Ambassador?', 'If Selected. How would you contribute to community in first 30 days?', 'Are you an Ambassador or member of Any Other community/company? If yes please write their name', 'Tell us about the time you took initiative, help someone or work with team', 'Anything else you want to let us know?', 'Do you also want to apply the same for CCP SecureHer', 'Please Confirm the following'],
    [['11/11/2026 10:00:00', 'Example Person', 'person@example.com', '+92 300 0000000', 'Pakistan', 'Rawalpindi', 'University Student', 'Example University', 'Computer Science', 'https://linkedin.com/in/example', 'Learner', 'Offensive Security', '…', '…', '…', 'No', '…', '', 'Yes', 'I confirm']]],
};
export async function exportCsv(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user || !can(user, 'amb.view')) return json('Not allowed.', 403);
  const sp = Object.fromEntries(req.nextUrl.searchParams), what = sp.what ?? '';
  if (SAMPLES[what]) return csvResponse(what, toCsv(...SAMPLES[what]));
  await db.connect();
  const unitNames = async () => new Map((await OrgUnit.find().select('name').lean()).map((u) => [String(u._id), u.name]));
  let csv = '';
  if (what === 'members') {
    const rows = await Member.find(await memberFilter(sp)).sort({ ambassadorId: 1 }).limit(20000).lean();
    const names = await unitNames();
    const appts = await Appointment.find({ status: 'active', member: { $in: rows.map((r) => r._id) } }).populate<{ designation: { name: string } }>('designation', 'name').lean();
    const roles = new Map<string, string[]>();
    for (const a of appts) roles.set(String(a.member), [...(roles.get(String(a.member)) ?? []), `${a.designation?.name ?? '?'} @ ${names.get(String(a.unit)) ?? '?'}`]);
    csv = toCsv(['ambassador_id', 'name', 'email', 'phone', 'status', 'secureher', 'city', 'province', 'institution', 'primary_unit', 'roles', 'points', 'joined', 'profile_completed', 'last_seen'],
      rows.map((m) => [m.ambassadorId, m.name, m.email, m.phone, m.status, m.secureHer, m.city, m.province, m.institutionName, names.get(String(m.primaryUnit)) ?? '', roles.get(String(m._id)) ?? [], m.points, m.joinedAt, m.profileCompletedAt ?? '', m.lastSeenAt ?? '']));
  } else if (what === 'applications') {
    if (!can(user, 'amb.applications')) return json('Not allowed.', 403);
    const rows = await Application.find(applicationFilter(sp)).sort({ submittedAt: -1 }).limit(20000).lean();
    csv = toCsv(['submitted_at', 'full name', 'email', 'whatsapp', 'country', 'city', 'education status', 'institution', 'field', 'linkedin', 'level', 'domain', 'contribution', 'motivation', 'plan30', 'other communities', 'initiative', 'anything else', 'secureher', 'status', 'score', 'notes', 'source'],
      rows.map((a) => [a.submittedAt, a.name, a.email, a.phone, a.country, a.city, a.educationStatus, a.institution, a.fieldOfStudy, a.linkedin, a.level, a.domain, a.contribution, a.motivation, a.plan30, a.otherCommunities, a.initiative, a.anythingElse, a.secureHer, a.status, a.score, a.notes, a.source]));
  } else if (what === 'institutions') {
    const rows = await OrgUnit.find({ type: 'institution' }).sort({ name: 1 }).lean();
    const counts = new Map((await Member.aggregate<{ _id: unknown; n: number }>([{ $unwind: '$units' }, { $group: { _id: '$units', n: { $sum: 1 } } }])).map((c) => [String(c._id), c.n]));
    csv = toCsv(['name', 'type', 'city', 'province', 'campus', 'address', 'website', 'focal person', 'focal email', 'focal phone', 'students', 'mou', 'notes', 'status', 'ambassadors'],
      rows.map((u) => [u.name, u.meta?.institutionType ?? '', u.city, u.province, u.meta?.campus ?? '', u.meta?.address ?? '', u.meta?.website ?? '', u.meta?.focalName ?? '', u.meta?.focalEmail ?? '', u.meta?.focalPhone ?? '', u.meta?.students ?? '', u.meta?.mou ?? '', u.meta?.notes ?? '', u.status, counts.get(String(u._id)) ?? 0]));
  } else if (what === 'activities' || what === 'reports') {
    const members = new Map((await Member.find().select('name ambassadorId').lean()).map((m) => [String(m._id), m]));
    const names = await unitNames();
    if (what === 'activities') {
      const rows = await Activity.find().sort({ date: -1 }).limit(20000).lean();
      csv = toCsv(['date', 'ambassador_id', 'name', 'unit', 'type', 'title', 'reach', 'status', 'points', 'reviewed_by', 'links'], rows.map((a) => [a.date, members.get(String(a.member))?.ambassadorId, members.get(String(a.member))?.name, names.get(String(a.unit)) ?? '', a.type, a.title, a.reach, a.status, a.points, a.reviewedBy, a.links]));
    } else {
      const rows = await Report.find().sort({ createdAt: -1 }).limit(20000).lean();
      csv = toCsv(['submitted', 'ambassador_id', 'name', 'unit', 'period', 'label', 'events', 'people_reached', 'recruited', 'status', 'summary', 'highlights', 'challenges', 'next_steps'], rows.map((r) => [r.createdAt, members.get(String(r.member))?.ambassadorId, members.get(String(r.member))?.name, names.get(String(r.unit)) ?? '', r.period, r.label, r.metrics.events, r.metrics.reached, r.metrics.recruited, r.status, r.summary, r.highlights, r.challenges, r.next]));
    }
  } else return json('Unknown export.', 400);
  await audit(user, 'amb.export', what);
  return csvResponse(`ambassador-${what}`, csv);
}
