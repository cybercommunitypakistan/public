// =============================================================================
// FILE: modules/certificates/models.ts — cert_templates, certificates, cert_lookups
// =============================================================================
import { Schema, type Types } from 'mongoose';
import { model } from '@/lib/models/_util';
import type { Design } from './types';

export interface ICertTemplate {
  _id: Types.ObjectId; name: string; kind: string; title: string; idPrefix: string; signatory: string; validMonths: number; active: boolean;
  bgKey: string | null; bgType: string; bgV: number; w: number; h: number; design: Design; createdBy: string; createdAt: Date; updatedAt: Date;
}
export const CertTemplate = model<ICertTemplate>('CertTemplate', new Schema<ICertTemplate>({
  name: { type: String, required: true, trim: true, maxlength: 120 }, kind: { type: String, default: 'participation', maxlength: 20 }, title: { type: String, default: '', trim: true, maxlength: 120 },
  idPrefix: { type: String, default: 'CCP', maxlength: 8 }, signatory: { type: String, default: '', trim: true, maxlength: 160 }, validMonths: { type: Number, default: 0, min: 0, max: 240 }, active: { type: Boolean, default: true },
  bgKey: { type: String, default: null }, bgType: { type: String, default: '' }, bgV: { type: Number, default: 0 }, w: { type: Number, default: 0 }, h: { type: Number, default: 0 },
  design: { type: Schema.Types.Mixed, default: { fields: [] } }, createdBy: { type: String, default: '' },
}, { timestamps: true, collection: 'cert_templates', minimize: false }));

export interface ICertificate {
  _id: Types.ObjectId;
  certId: string;                       // public, unique, never reused
  template: Types.ObjectId | null;
  templateName: string;
  kind: string;
  title: string;
  recipientName: string;
  recipientEmail: string;
  /** link to an account in another module (e.g. ambassador member id). Plain string: no hard dependency. */
  memberRef: string;
  values: Record<string, string>;       // every placeholder value used when it was issued
  issuedAt: Date;
  expiresAt: Date | null;
  signatory: string;
  status: 'issued' | 'revoked';
  revokedReason: string; revokedAt: Date | null; revokedBy: string;
  fileKey: string | null;               // null = the PDF could not be stored; it is re-created on demand
  emailedAt: Date | null; emailError: string;
  batch: string; issuedBy: string; lookups: number;
  createdAt: Date; updatedAt: Date;
}
const CertificateSchema = new Schema<ICertificate>({
  certId: { type: String, required: true, unique: true, immutable: true }, template: { type: Schema.Types.ObjectId, ref: 'CertTemplate', default: null, index: true },
  templateName: { type: String, default: '' }, kind: { type: String, default: '', index: true }, title: { type: String, default: '' },
  recipientName: { type: String, required: true, trim: true, maxlength: 120 }, recipientEmail: { type: String, default: '', lowercase: true, trim: true, maxlength: 254, index: true },
  memberRef: { type: String, default: '', index: true }, values: { type: Schema.Types.Mixed, default: {} },
  issuedAt: { type: Date, default: () => new Date() }, expiresAt: { type: Date, default: null }, signatory: { type: String, default: '' },
  status: { type: String, enum: ['issued', 'revoked'], default: 'issued', index: true }, revokedReason: { type: String, default: '', maxlength: 300 }, revokedAt: { type: Date, default: null }, revokedBy: { type: String, default: '' },
  fileKey: { type: String, default: null }, emailedAt: { type: Date, default: null }, emailError: { type: String, default: '', maxlength: 300 },
  batch: { type: String, default: '', index: true }, issuedBy: { type: String, default: '' }, lookups: { type: Number, default: 0 },
}, { timestamps: true, collection: 'certificates', minimize: false });
CertificateSchema.index({ createdAt: -1 });
export const Certificate = model<ICertificate>('Certificate', CertificateSchema);

/** every use of the public verification page (kept 90 days): shows guessing attempts and how often a certificate is checked */
export interface ICertLookup { _id: Types.ObjectId; certId: string; found: boolean; ipHash: string; createdAt: Date }
const LookupSchema = new Schema<ICertLookup>({ certId: { type: String, default: '', maxlength: 40 }, found: { type: Boolean, default: false }, ipHash: { type: String, default: '', index: true } }, { timestamps: { createdAt: true, updatedAt: false }, collection: 'cert_lookups' });
LookupSchema.index({ createdAt: 1 }, { expireAfterSeconds: 90 * 86400 });
export const CertLookup = model<ICertLookup>('CertLookup', LookupSchema);
