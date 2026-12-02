// =============================================================================
// FILE: modules/ambassadors/models.ts — every collection of the ambassador module
// All collections are prefixed "amb_" so the module's data is easy to move out.
//
//   AmbSettings   one document of programme settings
//   AmbCounter    atomic sequences (ambassador IDs never repeat or change)
//   OrgUnit       national / province / city / institution / department / project … (a tree)
//   Designation   job titles + what they may do in the portal (capabilities)
//   Member        the ambassador profile (one per account)
//   Appointment   member × designation × unit, with dates (history is kept)
//   Application   applications from the public form or a Google Forms import
//   Task/TaskWork work assigned to people and what each person handed in
//   Activity      self-reported activities (verified before points are given)
//   Report        periodic reports that travel up the reporting line
//   Proposal      ideas that need approval (events, campaigns, partnerships)
//   Announcement, Asset, Recognition, PointsEntry, Notification, MemberNote
// =============================================================================
import { Schema, type Types } from 'mongoose';
import { model } from '@/lib/models/_util';

const Id = Schema.Types.ObjectId;
type Oid = Types.ObjectId;
const ts = { timestamps: true } as const;
const text = (max: number, extra: object = {}) => ({ type: String, default: '', trim: true, maxlength: max, ...extra });

// ---------- settings + counters --------------------------------------------------------
export interface IAmbSettings {
  _id: Oid; applicationsOpen: boolean; applicationIntro: string; closedMessage: string; closesAt: Date | null;
  idPrefix: string; unitTypes: [string, string][]; institutionTypes: string[]; awards: string[];
  activityPoints: number; reportDay: string; welcomeNote: string; updatedAt: Date;
}
export const AmbSettings = model<IAmbSettings>('AmbSettings', new Schema<IAmbSettings>({
  applicationsOpen: { type: Boolean, default: false },
  applicationIntro: text(2000), closedMessage: text(500, { default: 'Applications are closed right now. Follow our channels to hear when the next intake opens.' }),
  closesAt: { type: Date, default: null },
  idPrefix: text(12, { default: 'CCP-AMB' }),
  unitTypes: { type: [{ key: String, label: String, _id: false }], default: [] } as never,   // stored as {key,label}; getSettings() hands out [key, label] pairs
  institutionTypes: { type: [String], default: [] }, awards: { type: [String], default: [] },
  activityPoints: { type: Number, default: 10 }, reportDay: text(40, { default: 'Monthly, by the 5th' }), welcomeNote: text(1000),
}, { ...ts, collection: 'amb_settings' }));

export const AmbCounter = model<{ _id: Oid; key: string; seq: number }>('AmbCounter', new Schema({ key: { type: String, unique: true, required: true }, seq: { type: Number, default: 0 } }, { collection: 'amb_counters' }));

// ---------- structure ------------------------------------------------------------------
export interface IOrgUnit {
  _id: Oid; name: string; type: string; parent: Oid | null; ancestors: Oid[]; code: string; status: 'active' | 'archived';
  province: string; city: string; objectives: string;
  meta: { institutionType?: string; campus?: string; address?: string; website?: string; focalName?: string; focalEmail?: string; focalPhone?: string; students?: number; mou?: string; notes?: string };
  createdAt: Date; updatedAt: Date;
}
const OrgUnitSchema = new Schema<IOrgUnit>({
  name: { type: String, required: true, trim: true, maxlength: 140 },
  type: { type: String, required: true, maxlength: 30, index: true },
  parent: { type: Id, ref: 'OrgUnit', default: null, index: true },
  ancestors: { type: [Id], default: [], index: true },      // root → parent, so "everything below X" is one query
  code: text(20), status: { type: String, enum: ['active', 'archived'], default: 'active' },
  province: text(60), city: text(80), objectives: text(1000),
  meta: { type: Schema.Types.Mixed, default: {} },
}, { ...ts, collection: 'amb_units', minimize: false });
OrgUnitSchema.index({ type: 1, name: 1 });
export const OrgUnit = model<IOrgUnit>('OrgUnit', OrgUnitSchema);

export interface IDesignation {
  _id: Oid; name: string; slug: string; tier: string; unitTypes: string[]; wing: 'ccp' | 'secureher'; isLead: boolean;
  capabilities: string[]; responsibilities: string; order: number; active: boolean; createdAt: Date; updatedAt: Date;
}
export const Designation = model<IDesignation>('Designation', new Schema<IDesignation>({
  name: { type: String, required: true, trim: true, maxlength: 80 }, slug: { type: String, required: true, unique: true, maxlength: 80 },
  tier: text(60, { default: 'Custom' }), unitTypes: { type: [String], default: [] }, wing: { type: String, enum: ['ccp', 'secureher'], default: 'ccp' },
  isLead: { type: Boolean, default: false }, capabilities: { type: [String], default: [] }, responsibilities: text(1200), order: { type: Number, default: 100 }, active: { type: Boolean, default: true },
}, { ...ts, collection: 'amb_designations' }));

// ---------- people ---------------------------------------------------------------------
export interface IMember {
  _id: Oid; user: Oid; ambassadorId: string; name: string; email: string; phone: string;
  photoKey: string | null; photoV: number; gender: string; country: string; province: string; city: string;
  institutionName: string; campus: string; educationStatus: string; fieldOfStudy: string; linkedin: string;
  level: string; domain: string; skills: string[]; interests: string; experience: string; leadership: string; bio: string;
  secureHer: boolean; status: string; statusNote: string; primaryUnit: Oid | null; units: Oid[]; manager: Oid | null;
  points: number; joinedAt: Date; profileCompletedAt: Date | null; application: Oid | null; lastSeenAt: Date | null;
  createdAt: Date; updatedAt: Date;
}
const MemberSchema = new Schema<IMember>({
  user: { type: Id, ref: 'User', required: true, unique: true },
  ambassadorId: { type: String, required: true, unique: true, immutable: true },   // permanent: never edited, never reused
  name: { type: String, required: true, trim: true, maxlength: 80 }, email: { type: String, required: true, lowercase: true, trim: true, maxlength: 254, index: true },
  phone: text(30), photoKey: { type: String, default: null }, photoV: { type: Number, default: 0 }, gender: text(20),
  country: text(60, { default: 'Pakistan' }), province: text(60), city: text(80, { index: true }),
  institutionName: text(160), campus: text(120), educationStatus: text(60), fieldOfStudy: text(120), linkedin: text(200),
  level: text(40), domain: text(60), skills: { type: [String], default: [] }, interests: text(600), experience: text(1500), leadership: text(1500), bio: text(600),
  secureHer: { type: Boolean, default: false, index: true },
  status: { type: String, default: 'onboarding', index: true }, statusNote: text(300),
  primaryUnit: { type: Id, ref: 'OrgUnit', default: null, index: true },
  units: { type: [Id], default: [], index: true },          // every unit the member holds an active appointment in (kept in step by syncMember)
  manager: { type: Id, ref: 'Member', default: null },
  points: { type: Number, default: 0 }, joinedAt: { type: Date, default: () => new Date() }, profileCompletedAt: { type: Date, default: null },
  application: { type: Id, ref: 'Application', default: null }, lastSeenAt: { type: Date, default: null },
}, { ...ts, collection: 'amb_members' });
MemberSchema.index({ name: 1 });
export const Member = model<IMember>('Member', MemberSchema);

export interface IAppointment {
  _id: Oid; member: Oid; designation: Oid; unit: Oid; startAt: Date; endAt: Date | null; acting: boolean;
  status: 'active' | 'ended' | 'suspended'; primary: boolean; appointedBy: string; note: string; endedReason: string; createdAt: Date; updatedAt: Date;
}
const AppointmentSchema = new Schema<IAppointment>({
  member: { type: Id, ref: 'Member', required: true, index: true }, designation: { type: Id, ref: 'Designation', required: true, index: true }, unit: { type: Id, ref: 'OrgUnit', required: true, index: true },
  startAt: { type: Date, default: () => new Date() }, endAt: { type: Date, default: null }, acting: { type: Boolean, default: false },
  status: { type: String, enum: ['active', 'ended', 'suspended'], default: 'active', index: true }, primary: { type: Boolean, default: false },
  appointedBy: text(254), note: text(300), endedReason: text(300),
}, { ...ts, collection: 'amb_appointments' });
export const Appointment = model<IAppointment>('Appointment', AppointmentSchema);

export interface IApplication {
  _id: Oid; name: string; email: string; phone: string; country: string; city: string; educationStatus: string; institution: string; fieldOfStudy: string; linkedin: string;
  level: string; domain: string; contribution: string; motivation: string; plan30: string; otherCommunities: string; initiative: string; anythingElse: string;
  secureHer: boolean; confirmed: boolean; status: string; score: number; notes: string; reviewedBy: string; reviewedAt: Date | null;
  source: 'public' | 'import' | 'manual'; submittedAt: Date; member: Oid | null; ipHash: string; createdAt: Date; updatedAt: Date;
}
const ApplicationSchema = new Schema<IApplication>({
  name: { type: String, required: true, trim: true, maxlength: 80 }, email: { type: String, required: true, lowercase: true, trim: true, maxlength: 254, index: true },
  phone: text(30), country: text(60), city: text(80, { index: true }), educationStatus: text(60), institution: text(160), fieldOfStudy: text(120), linkedin: text(200),
  level: text(40), domain: text(60), contribution: text(3000), motivation: text(3000), plan30: text(3000), otherCommunities: text(300), initiative: text(3000), anythingElse: text(2000),
  secureHer: { type: Boolean, default: false }, confirmed: { type: Boolean, default: false },
  status: { type: String, default: 'new', index: true }, score: { type: Number, default: 0, min: 0, max: 10 }, notes: text(2000), reviewedBy: text(254), reviewedAt: { type: Date, default: null },
  source: { type: String, enum: ['public', 'import', 'manual'], default: 'public' }, submittedAt: { type: Date, default: () => new Date() },
  member: { type: Id, ref: 'Member', default: null }, ipHash: text(40),
}, { ...ts, collection: 'amb_applications' });
ApplicationSchema.index({ submittedAt: -1 });
export const Application = model<IApplication>('Application', ApplicationSchema);

// ---------- work -----------------------------------------------------------------------
export interface ITask {
  _id: Oid; title: string; description: string; unit: Oid | null; priority: 'low' | 'normal' | 'high'; dueAt: Date | null; points: number;
  needsEvidence: boolean; status: 'open' | 'closed'; createdBy: string; createdByMember: Oid | null; assigned: number; createdAt: Date; updatedAt: Date;
}
export const Task = model<ITask>('AmbTask', new Schema<ITask>({
  title: { type: String, required: true, trim: true, maxlength: 160 }, description: text(4000), unit: { type: Id, ref: 'OrgUnit', default: null, index: true },
  priority: { type: String, enum: ['low', 'normal', 'high'], default: 'normal' }, dueAt: { type: Date, default: null }, points: { type: Number, default: 0, min: 0, max: 500 },
  needsEvidence: { type: Boolean, default: true }, status: { type: String, enum: ['open', 'closed'], default: 'open', index: true },
  createdBy: text(254), createdByMember: { type: Id, ref: 'Member', default: null }, assigned: { type: Number, default: 0 },
}, { ...ts, collection: 'amb_tasks' }));

export interface IEvidence { note: string; links: string[]; files: { key: string; name: string }[] }
const evidence = { note: text(3000), links: { type: [String], default: [] }, files: { type: [{ key: String, name: String, _id: false }], default: [] } };
const review = { feedback: text(1500), reviewedBy: text(120), reviewedAt: { type: Date, default: null } };

export interface ITaskWork extends IEvidence {
  _id: Oid; task: Oid; member: Oid; status: 'todo' | 'submitted' | 'approved' | 'changes' | 'rejected'; submittedAt: Date | null;
  feedback: string; reviewedBy: string; reviewedAt: Date | null; extension: { reason: string; until: Date | null; status: '' | 'asked' | 'granted' | 'declined' }; createdAt: Date; updatedAt: Date;
}
const TaskWorkSchema = new Schema<ITaskWork>({
  task: { type: Id, ref: 'AmbTask', required: true, index: true }, member: { type: Id, ref: 'Member', required: true, index: true },
  status: { type: String, default: 'todo', index: true }, submittedAt: { type: Date, default: null }, ...evidence, ...review,
  extension: { reason: text(500), until: { type: Date, default: null }, status: { type: String, default: '' } },
}, { ...ts, collection: 'amb_task_work' });
TaskWorkSchema.index({ task: 1, member: 1 }, { unique: true });
export const TaskWork = model<ITaskWork>('AmbTaskWork', TaskWorkSchema);

export interface IActivity extends IEvidence {
  _id: Oid; member: Oid; unit: Oid | null; type: string; title: string; date: Date; reach: number; status: 'pending' | 'approved' | 'changes' | 'rejected'; points: number;
  feedback: string; reviewedBy: string; reviewedAt: Date | null; createdAt: Date; updatedAt: Date;
}
export const Activity = model<IActivity>('AmbActivity', new Schema<IActivity>({
  member: { type: Id, ref: 'Member', required: true, index: true }, unit: { type: Id, ref: 'OrgUnit', default: null, index: true },
  type: text(60), title: { type: String, required: true, trim: true, maxlength: 160 }, date: { type: Date, required: true }, reach: { type: Number, default: 0, min: 0, max: 1_000_000 },
  status: { type: String, default: 'pending', index: true }, points: { type: Number, default: 0 }, ...evidence, ...review,
}, { ...ts, collection: 'amb_activities' }));

export interface IReport {
  _id: Oid; member: Oid; unit: Oid | null; to: Oid | null; period: 'weekly' | 'monthly' | 'event' | 'other'; label: string;
  summary: string; highlights: string; challenges: string; next: string; metrics: { events: number; reached: number; recruited: number };
  status: 'submitted' | 'reviewed' | 'changes'; escalated: boolean; feedback: string; reviewedBy: string; reviewedAt: Date | null; createdAt: Date; updatedAt: Date;
}
export const Report = model<IReport>('AmbReport', new Schema<IReport>({
  member: { type: Id, ref: 'Member', required: true, index: true }, unit: { type: Id, ref: 'OrgUnit', default: null, index: true }, to: { type: Id, ref: 'Member', default: null, index: true },
  period: { type: String, default: 'monthly' }, label: text(80), summary: text(4000), highlights: text(3000), challenges: text(3000), next: text(3000),
  metrics: { events: { type: Number, default: 0 }, reached: { type: Number, default: 0 }, recruited: { type: Number, default: 0 } },
  status: { type: String, default: 'submitted', index: true }, escalated: { type: Boolean, default: false }, ...review,
}, { ...ts, collection: 'amb_reports' }));

export interface IProposal {
  _id: Oid; member: Oid; unit: Oid | null; title: string; kind: string; description: string; objectives: string; proposedDate: string; budget: string; needs: string;
  status: 'draft' | 'submitted' | 'approved' | 'changes' | 'rejected'; feedback: string; reviewedBy: string; reviewedAt: Date | null; createdAt: Date; updatedAt: Date;
}
export const Proposal = model<IProposal>('AmbProposal', new Schema<IProposal>({
  member: { type: Id, ref: 'Member', required: true, index: true }, unit: { type: Id, ref: 'OrgUnit', default: null, index: true },
  title: { type: String, required: true, trim: true, maxlength: 160 }, kind: text(40), description: text(5000), objectives: text(2000), proposedDate: text(60), budget: text(200), needs: text(2000),
  status: { type: String, default: 'submitted', index: true }, ...review,
}, { ...ts, collection: 'amb_proposals' }));

// ---------- communication + recognition -------------------------------------------------
export interface IAnnouncement { _id: Oid; title: string; body: string; units: Oid[]; secureHerOnly: boolean; leadersOnly: boolean; pinned: boolean; author: string; createdAt: Date; updatedAt: Date }
export const Announcement = model<IAnnouncement>('AmbAnnouncement', new Schema<IAnnouncement>({
  title: { type: String, required: true, trim: true, maxlength: 160 }, body: text(5000), units: { type: [Id], default: [] },   // empty = everyone
  secureHerOnly: { type: Boolean, default: false }, leadersOnly: { type: Boolean, default: false }, pinned: { type: Boolean, default: false }, author: text(120),
}, { ...ts, collection: 'amb_announcements' }));

export interface IAsset { _id: Oid; title: string; description: string; category: string; url: string; fileKey: string | null; fileName: string; audience: 'all' | 'leaders' | 'secureher'; createdAt: Date; updatedAt: Date }
export const Asset = model<IAsset>('AmbAsset', new Schema<IAsset>({
  title: { type: String, required: true, trim: true, maxlength: 160 }, description: text(600), category: text(40), url: text(500), fileKey: { type: String, default: null }, fileName: text(160),
  audience: { type: String, enum: ['all', 'leaders', 'secureher'], default: 'all' },
}, { ...ts, collection: 'amb_assets' }));

export interface IRecognition { _id: Oid; member: Oid | null; unit: Oid | null; award: string; period: string; note: string; points: number; certId: string; by: string; createdAt: Date }
export const Recognition = model<IRecognition>('AmbRecognition', new Schema<IRecognition>({
  member: { type: Id, ref: 'Member', default: null, index: true }, unit: { type: Id, ref: 'OrgUnit', default: null }, award: { type: String, required: true, maxlength: 120 },
  period: text(60), note: text(600), points: { type: Number, default: 0 }, certId: text(40), by: text(120),
}, { timestamps: { createdAt: true, updatedAt: false }, collection: 'amb_recognitions' }));

export interface IPointsEntry { _id: Oid; member: Oid; points: number; reason: string; by: string; createdAt: Date }
export const PointsEntry = model<IPointsEntry>('AmbPoints', new Schema<IPointsEntry>({
  member: { type: Id, ref: 'Member', required: true, index: true }, points: { type: Number, required: true }, reason: text(200), by: text(120),
}, { timestamps: { createdAt: true, updatedAt: false }, collection: 'amb_points' }));

export interface INotification { _id: Oid; member: Oid; title: string; body: string; href: string; readAt: Date | null; createdAt: Date }
const NotificationSchema = new Schema<INotification>({
  member: { type: Id, ref: 'Member', required: true, index: true }, title: text(160), body: text(400), href: text(200), readAt: { type: Date, default: null },
}, { timestamps: { createdAt: true, updatedAt: false }, collection: 'amb_notifications' });
NotificationSchema.index({ createdAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 120 });
export const Notification = model<INotification>('AmbNotification', NotificationSchema);

export interface IMemberNote { _id: Oid; member: Oid; kind: 'note' | 'warning' | 'commendation' | 'recommendation'; text: string; by: string; createdAt: Date }
export const MemberNote = model<IMemberNote>('AmbMemberNote', new Schema<IMemberNote>({
  member: { type: Id, ref: 'Member', required: true, index: true }, kind: { type: String, default: 'note' }, text: text(1500), by: text(120),
}, { timestamps: { createdAt: true, updatedAt: false }, collection: 'amb_member_notes' }));
