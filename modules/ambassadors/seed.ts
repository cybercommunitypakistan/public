// =============================================================================
// FILE: modules/ambassadors/seed.ts
//   pnpm amb:seed          → designations, the "ambassador" role, Pakistan + provinces. Safe to run again: never overwrites.
//   pnpm amb:seed --demo   → ALSO adds clearly-labelled demo people and a demo campus so you can click around.
//   pnpm amb:seed --undemo → removes everything the demo created.
// Demo records are marked "[DEMO]" and use @example.com addresses. Do not use --demo on the live database.
// =============================================================================
import 'dotenv/config';
import mongoose from 'mongoose';
import { Role, User } from '../../lib/models';
import { DEFAULT_ROLES } from '../../lib/auth/permissions';
import { DEFAULT_DESIGNATIONS, PROVINCES } from './config';
import { Activity, Announcement, Application, Appointment, Designation, Member, MemberNote, Notification, OrgUnit, PointsEntry, Proposal, Recognition, Report, Task, TaskWork } from './models';
import { appoint, createMember, createUnit, getSettings, tempPassword } from './service';
import { hashPassword } from '../../lib/auth/password';

const slug = (s: string) => s.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const demo = process.argv.includes('--demo'), undemo = process.argv.includes('--undemo');

async function removeDemo() {
  const members = await Member.find({ email: /@example\.com$/, name: /^\[DEMO\]/ }).select('_id user').lean();
  const ids = members.map((m) => m._id);
  const tasks = await Task.find({ title: /^\[DEMO\]/ }).select('_id').lean();
  await Promise.all([
    Appointment.deleteMany({ member: { $in: ids } }), TaskWork.deleteMany({ $or: [{ member: { $in: ids } }, { task: { $in: tasks.map((t) => t._id) } }] }), Task.deleteMany({ _id: { $in: tasks.map((t) => t._id) } }),
    Activity.deleteMany({ member: { $in: ids } }), Report.deleteMany({ member: { $in: ids } }), Proposal.deleteMany({ member: { $in: ids } }), PointsEntry.deleteMany({ member: { $in: ids } }),
    Notification.deleteMany({ member: { $in: ids } }), MemberNote.deleteMany({ member: { $in: ids } }), Recognition.deleteMany({ member: { $in: ids } }),
    Announcement.deleteMany({ title: /^\[DEMO\]/ }), Application.deleteMany({ email: /@example\.com$/, name: /^\[DEMO\]/ }),
    User.deleteMany({ _id: { $in: members.map((m) => m.user) }, email: /@example\.com$/ }), Member.deleteMany({ _id: { $in: ids } }),
  ]);
  const units = await OrgUnit.find({ name: /^\[DEMO\]/ }).select('_id').lean();
  await OrgUnit.deleteMany({ $or: [{ _id: { $in: units.map((u) => u._id) } }, { ancestors: { $in: units.map((u) => u._id) } }] });
  console.log(`  ✓ removed ${members.length} demo member(s), ${units.length} demo unit(s), ${tasks.length} demo task(s)`);
}

async function main() {
  const uri = process.env.MONGODB_URI || '';
  if (!uri) throw new Error('MONGODB_URI is not set');
  await mongoose.connect(uri);
  console.log('Ambassador module seed →', uri.replace(/\/\/[^@]+@/, '//***@'));
  if (undemo) { await removeDemo(); return; }

  for (const r of DEFAULT_ROLES.filter((x) => ['ambassador', 'programme-manager'].includes(x.slug))) {
    const res = await Role.updateOne({ slug: r.slug }, { $setOnInsert: { ...r, system: r.slug === 'ambassador' } }, { upsert: true });
    console.log(res.upsertedCount ? `  ✓ role: ${r.name}` : `  · role ${r.name}: kept`);
  }
  // owners get the new permissions of this update (an owner always has everything)
  const all = DEFAULT_ROLES.find((r) => r.slug === 'owner')?.permissions ?? [];
  if (all.length) await Role.updateOne({ slug: 'owner' }, { $addToSet: { permissions: { $each: all } } });

  let made = 0;
  for (const [i, d] of DEFAULT_DESIGNATIONS.entries()) {
    if (await Designation.exists({ slug: slug(d.name) })) continue;
    await Designation.create({ name: d.name, slug: slug(d.name), tier: d.tier, unitTypes: d.unitTypes, wing: d.wing ?? 'ccp', isLead: Boolean(d.isLead), capabilities: d.caps, responsibilities: d.responsibilities, order: (i + 1) * 10 });
    made++;
  }
  // older rows written without the list fields get them, so every reader can rely on arrays being there
  await Designation.updateMany({ unitTypes: { $exists: false } }, { $set: { unitTypes: [] } });
  await Designation.updateMany({ capabilities: { $exists: false } }, { $set: { capabilities: [] } });
  console.log(`  ✓ designations: ${made} created, ${DEFAULT_DESIGNATIONS.length - made} kept`);
  await getSettings();

  let pk = await OrgUnit.findOne({ type: 'national' }).lean();
  if (!pk) { pk = (await createUnit({ name: 'Pakistan', type: 'national', code: 'PK' })).toObject(); console.log('  ✓ unit: Pakistan'); }
  let provinces = 0;
  for (const p of PROVINCES) if (!(await OrgUnit.exists({ type: 'province', name: p }))) { await createUnit({ name: p, type: 'province', parent: String(pk._id), province: p }); provinces++; }
  console.log(`  ✓ provinces: ${provinces} created, ${PROVINCES.length - provinces} kept`);

  if (!demo) { console.log('\nDone. Add cities and institutions under Admin → Ambassador programme, or import them from a sheet.'); return; }

  // ----------------------------- demo data (clearly labelled) -----------------------------
  if (await Member.exists({ name: /^\[DEMO\]/ })) { console.log('  · demo data already present (remove it with --undemo)'); return; }
  const punjab = await OrgUnit.findOne({ type: 'province', name: 'Punjab' }).lean();
  const city = await createUnit({ name: '[DEMO] Lahore', type: 'city', parent: String(punjab!._id), city: 'Lahore' });
  const uni = await createUnit({ name: '[DEMO] Example University', type: 'institution', parent: String(city._id), meta: { institutionType: 'University', campus: 'Main campus', focalName: 'Demo Focal Person', mou: 'In discussion', students: 12000 } });
  const uni2 = await createUnit({ name: '[DEMO] Sample College', type: 'institution', parent: String(city._id), meta: { institutionType: 'College' } });
  const D = async (n: string) => String((await Designation.findOne({ slug: slug(n) }).lean())!._id);
  const people: [string, string, string, boolean][] = [
    ['Director', 'Director of CAR', String(pk._id), false], ['Province Head', 'Provincial Ambassador Head', String(punjab!._id), false], ['City Head', 'City Ambassador Head', String(city._id), false],
    ['Campus Captain', 'Campus Captain', String(uni._id), false], ['Community Builder', 'Community Builder', String(uni._id), true], ['Ambassador One', 'Ambassador', String(uni._id), false],
    ['Ambassador Two', 'Ambassador', String(uni._id), true], ['Ambassador Three', 'Ambassador', String(uni2._id), false], ['SecureHer City Rep', 'City SecureHer Representative', String(city._id), true],
  ];
  const password = tempPassword(), hash = await hashPassword(password);
  for (const [name, desig, unit, sh] of people) {
    const email = `demo-${slug(name)}@example.com`;
    const r = await createMember({ name: `[DEMO] ${name}`, email, city: 'Lahore', province: 'Punjab', institutionName: 'Example University', secureHer: sh, sendEmail: false }, 'seed');
    if (!r.ok) { console.log(`  ! ${name}: ${r.error}`); continue; }
    await User.updateOne({ email }, { $set: { passwordHash: hash } });
    const a = await appoint({ member: String(r.member._id), designation: await D(desig), unit, primary: true, actor: 'seed' });
    console.log(`  ✓ ${r.member.ambassadorId}  ${email}  ${a.ok ? a.label : a.error}`);
  }
  await Application.insertMany([1, 2, 3].map((n) => ({ name: `[DEMO] Applicant ${n}`, email: `demo-applicant-${n}@example.com`, phone: '+92 300 0000000', country: 'Pakistan', city: 'Rawalpindi', educationStatus: 'University Student', institution: 'Example University',
    fieldOfStudy: 'Computer Science', level: 'Learner', domain: 'Offensive Security', contribution: 'Demo answer.', motivation: 'Demo answer.', plan30: 'Demo answer.', initiative: 'Demo answer.', secureHer: n === 1, confirmed: true, source: 'manual' })));
  console.log(`\nDemo accounts all use this temporary password (each must change it at first sign-in):\n\n    ${password}\n\nSign in at /portal/login, e.g. demo-campus-captain@example.com. Remove all demo data with: pnpm amb:seed --undemo`);
}

main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => mongoose.disconnect());
