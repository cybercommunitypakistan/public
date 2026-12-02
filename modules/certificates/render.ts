// =============================================================================
// FILE: modules/certificates/render.ts — picture + fields + values → PDF
// Text and the QR code are drawn as vectors, so the PDF stays sharp at any zoom
// and the name can be selected and searched.
// =============================================================================
import 'server-only';
import { PDFDocument, rgb, type PDFFont } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import QRCode from 'qrcode';
import { fontBytes } from './fonts';
import { FONTS, fill, layoutText, pageSize, type Design } from './types';

type Img = { data: Buffer; type: string };
const hex = (c: string) => { const m = /^#([0-9a-f]{6})$/i.exec(c); const n = m ? parseInt(m[1], 16) : 0x0b1b2b; return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255); };

export async function renderCertificate(o: { background: Img | null; w: number; h: number; design: Design; values: Record<string, string>; images: Record<string, Img>; title: string; qrUrl: string }): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  pdf.setTitle(o.title); pdf.setAuthor('Cyber Community Pakistan'); pdf.setCreator('CCP Certificates'); pdf.setSubject(o.values.cert_id ?? '');
  const { W, H } = pageSize(o.w, o.h);
  const page = pdf.addPage([W, H]);
  const embed = async (i: Img) => (i.type === 'image/png' ? pdf.embedPng(i.data) : pdf.embedJpg(i.data));
  if (o.background) page.drawImage(await embed(o.background), { x: 0, y: 0, width: W, height: H });

  const fonts = new Map<string, PDFFont>();
  const font = async (key: string) => {
    const k = FONTS.some((f) => f[0] === key) ? key : 'montserrat-400';
    // subset:false — subsetting drops glyphs of some script fonts; kerning/ligatures off so widths match the editor
    if (!fonts.has(k)) fonts.set(k, await pdf.embedFont(await fontBytes(k), { subset: false, features: { kern: false, liga: false } } as never));
    return fonts.get(k)!;
  };

  for (const f of o.design.fields) {
    const bx = f.x * W, bw = f.w * W, bh = f.h * H, by = H - f.y * H - bh;   // PDF origin is bottom-left
    if (f.type === 'text') {
      const fnt = await font(f.font);
      let text = fill(f.text, o.values);
      if (f.upper) text = text.toUpperCase();
      // characters the font has no glyph for would print as boxes: drop them
      const set = new Set(fnt.getCharacterSet());
      text = [...text].filter((ch) => ch === ' ' || set.has(ch.codePointAt(0)!)).join('');
      const { lines, size } = layoutText(text, f, bw, f.size * H, (t) => fnt.widthOfTextAtSize(t, 1));
      const lh = size * 1.25, total = lines.length * lh;
      lines.forEach((line, i) => {
        const lw = fnt.widthOfTextAtSize(line, size);
        const x = f.align === 'left' ? bx : f.align === 'right' ? bx + bw - lw : bx + (bw - lw) / 2;
        const y = by + bh / 2 + total / 2 - lh * i - lh / 2 - size * 0.32;
        page.drawText(line, { x, y, size, font: fnt, color: hex(f.color) });
      });
    } else if (f.type === 'qr') {
      const side = Math.min(bw, bh), qx = bx + (bw - side) / 2, qy = by + (bh - side) / 2;
      const qr = QRCode.create(o.qrUrl, { errorCorrectionLevel: 'M' });
      const n = qr.modules.size, quiet = 2, cell = side / (n + quiet * 2);
      page.drawRectangle({ x: qx, y: qy, width: side, height: side, color: rgb(1, 1, 1) });
      for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.modules.get(r, c)) page.drawRectangle({ x: qx + (c + quiet) * cell, y: qy + side - (r + quiet + 1) * cell, width: cell + 0.05, height: cell + 0.05, color: rgb(0, 0, 0) });
    } else if (f.type === 'image' && o.images[f.id]) {
      const img = await embed(o.images[f.id]);
      const s = Math.min(bw / img.width, bh / img.height), iw = img.width * s, ih = img.height * s;
      page.drawImage(img, { x: bx + (bw - iw) / 2, y: by + (bh - ih) / 2, width: iw, height: ih });
    }
  }
  return pdf.save();
}
