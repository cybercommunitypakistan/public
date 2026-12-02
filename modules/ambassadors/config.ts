// =============================================================================
// FILE: modules/ambassadors/config.ts — vocabulary of the programme (shared by server + browser)
// Designations, unit types and award names below are only the STARTING set that
// the seed creates. After that they live in the database and are edited in
// Admin → Ambassador programme → Designations / Programme settings.
// =============================================================================

/** What a designation lets its holder do in the portal, inside the unit it was appointed to (and everything below it). */
export const CAPABILITIES = {
  'team.view': 'See members and their activity',
  'task.assign': 'Create and assign tasks',
  'work.review': 'Review task submissions and activities, award points',
  'report.review': 'Read and respond to reports',
  'proposal.review': 'Approve or decline proposals',
  'announce': 'Post announcements to their units',
  'recommend': 'Recommend members for awards and promotion',
} as const;
export type Capability = keyof typeof CAPABILITIES;
export const ALL_CAPS = Object.keys(CAPABILITIES) as Capability[];

export const UNIT_TYPES: [string, string][] = [
  ['national', 'National'], ['province', 'Province / territory'], ['city', 'City'], ['institution', 'Institution'],
  ['department', 'Department'], ['project', 'Project / campaign team'], ['team', 'Team'],
];
export const INSTITUTION_TYPES = ['University', 'College', 'School', 'Training institute', 'Technical institution', 'Other'];
export const PROVINCES = ['Punjab', 'Sindh', 'Khyber Pakhtunkhwa', 'Balochistan', 'Islamabad Capital Territory', 'Gilgit-Baltistan', 'Azad Jammu & Kashmir'];

type Seed = { name: string; tier: string; unitTypes: string[]; wing?: 'secureher'; isLead?: boolean; caps: Capability[]; responsibilities: string };
const LEAD: Capability[] = ['team.view', 'task.assign', 'work.review', 'report.review', 'proposal.review', 'announce', 'recommend'];
const COORD: Capability[] = ['team.view', 'task.assign', 'work.review', 'recommend'];
export const DEFAULT_DESIGNATIONS: Seed[] = [
  { name: 'Director of CAR', tier: 'Central leadership', unitTypes: ['national'], isLead: true, caps: LEAD, responsibilities: 'Leads the whole ambassador programme. Appoints national leadership, approves the structure and signs off recognition.' },
  { name: 'Deputy Director of CAR', tier: 'Central leadership', unitTypes: ['national'], caps: LEAD, responsibilities: 'Deputises for the Director of CAR. Handles escalations and the review of provincial reports.' },
  { name: 'National Ambassador Director', tier: 'National leadership', unitTypes: ['national'], caps: LEAD, responsibilities: 'Recruitment, onboarding and growth of ambassadors nationwide. Line manager of the Provincial Ambassador Heads.' },
  { name: 'National Operations Director', tier: 'National leadership', unitTypes: ['national'], caps: LEAD, responsibilities: 'Day-to-day operations: tasks, reporting cycles, assets, deadlines and data quality.' },
  { name: 'Provincial Ambassador Head', tier: 'Provincial leadership', unitTypes: ['province'], isLead: true, caps: LEAD, responsibilities: 'Runs the programme in one province. Supports City Ambassador Heads and reports to national leadership.' },
  { name: 'City Ambassador Head', tier: 'City leadership', unitTypes: ['city'], isLead: true, caps: LEAD, responsibilities: 'Runs the programme in one city. Supports Campus Captains, coordinates city events and reports to the Provincial Head.' },
  { name: 'Campus Captain', tier: 'University / campus leadership', unitTypes: ['institution'], isLead: true, caps: LEAD, responsibilities: 'Leads the campus team. Plans activities, assigns work, reviews submissions and files the campus report.' },
  { name: 'Community Builder', tier: 'University / campus leadership', unitTypes: ['institution'], caps: COORD, responsibilities: 'Grows and looks after the campus community: meetups, study circles, keeping members engaged.' },
  { name: 'Talent Scout', tier: 'University / campus leadership', unitTypes: ['institution'], caps: ['team.view', 'recommend'], responsibilities: 'Finds promising students, refers applicants and recommends members for opportunities.' },
  { name: 'Experience Curator', tier: 'University / campus leadership', unitTypes: ['institution'], caps: COORD, responsibilities: 'Designs and runs events, workshops and sessions on campus. Owns the attendee experience.' },
  { name: 'Brand & Outreach Lead', tier: 'University / campus leadership', unitTypes: ['institution'], caps: ['team.view', 'announce'], responsibilities: 'Represents CCP on campus: partnerships with societies, outreach and brand consistency.' },
  { name: 'Media & PR Lead', tier: 'University / campus leadership', unitTypes: ['institution'], caps: ['team.view', 'announce'], responsibilities: 'Coverage of campus activities: photos, posts, press and social media.' },
  { name: 'National SecureHer Coordinator', tier: 'SecureHer coordination', unitTypes: ['national'], wing: 'secureher', isLead: true, caps: LEAD, responsibilities: 'Leads SecureHer, the women’s wing of CCP, nationwide.' },
  { name: 'Provincial SecureHer Representative', tier: 'SecureHer coordination', unitTypes: ['province'], wing: 'secureher', caps: LEAD, responsibilities: 'Coordinates SecureHer members and activities in one province.' },
  { name: 'City SecureHer Representative', tier: 'SecureHer coordination', unitTypes: ['city'], wing: 'secureher', caps: LEAD, responsibilities: 'Coordinates SecureHer members and activities in one city.' },
  { name: 'SecureHer Campus Representative', tier: 'SecureHer coordination', unitTypes: ['institution'], wing: 'secureher', caps: COORD, responsibilities: 'First point of contact for SecureHer on campus. Runs women-focused sessions and support.' },
  { name: 'Ambassador', tier: 'Members', unitTypes: [], caps: [], responsibilities: 'Represents CCP, takes part in activities, completes assigned tasks and reports their work.' },
];

export const DEFAULT_AWARDS = ['Ambassador of the Month', 'Ambassador of the Year', 'Best Campus Team', 'Best Campus Captain', 'Community Impact Award', 'Rising Star Award', 'Outstanding Outreach Award', 'SecureHer Contribution Award'];

export const MEMBER_STATUSES: [string, string, 'green' | 'amber' | 'red' | 'blue' | 'neutral'][] = [
  ['onboarding', 'Onboarding', 'blue'], ['active', 'Active', 'green'], ['inactive', 'Inactive', 'amber'], ['on_leave', 'On leave', 'amber'],
  ['suspended', 'Suspended', 'red'], ['resigned', 'Resigned', 'neutral'], ['terminated', 'Terminated', 'red'], ['alumni', 'Alumni', 'neutral'],
];
/** Statuses that keep portal access. Everyone else is signed out and their account is disabled. */
export const ACCESS_STATUSES = ['onboarding', 'active', 'inactive', 'on_leave'];
export const APPLICATION_STATUSES: [string, string, 'green' | 'amber' | 'red' | 'blue' | 'neutral'][] = [
  ['new', 'New', 'blue'], ['review', 'Under review', 'amber'], ['shortlisted', 'Shortlisted', 'amber'], ['waitlist', 'Waitlist', 'neutral'], ['approved', 'Approved', 'green'], ['rejected', 'Not selected', 'red'],
];
export const statusMeta = (list: [string, string, 'green' | 'amber' | 'red' | 'blue' | 'neutral'][], v: string) => list.find((s) => s[0] === v) ?? [v, v, 'neutral' as const];

export const ACTIVITY_TYPES = ['Outreach session', 'University / campus visit', 'Community session', 'Workshop or training', 'Event support', 'Recruitment', 'Content / media', 'Partnership', 'Other'];
export const PROPOSAL_TYPES = ['Event', 'Workshop', 'Campaign', 'Partnership', 'Competition', 'Other'];
export const ASSET_CATEGORIES = ['Brand kit', 'Templates', 'Guides', 'Presentations', 'Social media', 'Letters & forms', 'Other'];
export const EDU_STATUSES = ['School Student', 'College Student', 'University Student', 'Graduate', 'Working Professional', 'Other'];
export const CYBER_LEVELS = ['Beginner', 'Learner', 'Intermediate', 'Practitioner', 'Professional'];
export const DOMAINS = ['Offensive Security', 'Defensive Security', 'GRC & Compliance', 'Digital Forensics', 'Cloud Security', 'Application Security', 'Network Security', 'Awareness & Training', 'Not sure yet'];
export const REVIEW_STATUSES: Record<string, [string, 'green' | 'amber' | 'red' | 'blue' | 'neutral']> = {
  todo: ['To do', 'neutral'], draft: ['Draft', 'neutral'], pending: ['Waiting for review', 'amber'], submitted: ['Waiting for review', 'amber'], review: ['Under review', 'amber'],
  approved: ['Approved', 'green'], reviewed: ['Reviewed', 'green'], changes: ['Changes requested', 'blue'], rejected: ['Not approved', 'red'],
};
