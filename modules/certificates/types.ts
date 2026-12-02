// =============================================================================
// FILE: modules/certificates/types.ts — shared by the server and the designer in the browser
// =============================================================================
/** [key, label, two-letter code used inside certificate IDs] */
export const CERT_KINDS: [string, string, string][] = [
  ['participation', 'Certificate of Participation', 'PA'], ['achievement', 'Certificate of Achievement', 'AC'], ['volunteer', 'Volunteer Service Certificate', 'VS'],
  ['leadership', 'Outstanding Leadership Certificate', 'OL'], ['excellence', 'Certificate of Excellence', 'EX'], ['recognition', 'Special Recognition Certificate', 'SR'],
  ['completion', 'Certificate of Completion', 'CO'], ['partner', 'Certificate of Appreciation for Partners', 'AP'], ['award', 'Award', 'AW'],
];
export const kindLabel = (k: string) => CERT_KINDS.find((x) => x[0] === k)?.[1] ?? 'Certificate';
export const kindCode = (k: string) => CERT_KINDS.find((x) => x[0] === k)?.[2] ?? 'CE';

/** [key = file name without .ttf, label, style] */
export const FONTS: [string, string, 'script' | 'serif' | 'sans'][] = [
  ['great-vibes-400', 'Great Vibes', 'script'], ['allura-400', 'Allura', 'script'], ['pinyon-script-400', 'Pinyon Script', 'script'], ['dancing-script-700', 'Dancing Script Bold', 'script'],
  ['playfair-display-400', 'Playfair Display', 'serif'], ['playfair-display-700', 'Playfair Display Bold', 'serif'], ['cormorant-garamond-600', 'Cormorant Garamond', 'serif'], ['cinzel-700', 'Cinzel Bold', 'serif'], ['lora-400', 'Lora', 'serif'],
  ['montserrat-400', 'Montserrat', 'sans'], ['montserrat-600', 'Montserrat SemiBold', 'sans'], ['montserrat-700', 'Montserrat Bold', 'sans'], ['poppins-500', 'Poppins Medium', 'sans'],
];
export const isFont = (k: string) => FONTS.some((f) => f[0] === k);

/** x, y, w, h are fractions of the page (0–1), so a design survives a picture of another size. size = text height as a fraction of page height. */
export type Field = {
  id: string; type: 'text' | 'qr' | 'image'; x: number; y: number; w: number; h: number;
  text: string; font: string; size: number; color: string; align: 'left' | 'center' | 'right'; upper: boolean; wrap: boolean; hasImage: boolean;
};
export type Design = { fields: Field[] };

/** [placeholder, what it is, sample] — written in a text field as {name}, {cert_id}… */
export const PLACEHOLDERS: [string, string, string][] = [
  ['name', 'Recipient’s name', 'Ayesha Khan'], ['cert_id', 'Certificate ID', 'CCP-PA-00-SAMPLE'], ['event', 'Event / programme', 'Cyber Bootcamp 2026'], ['date', 'Event date', '1 November 2026'],
  ['issue_date', 'Issue date', '12 November 2026'], ['title', 'Certificate title', 'Certificate of Participation'], ['designation', 'Role / designation', 'Campus Captain'], ['ambassador_id', 'Ambassador ID', 'CCP-AMB-0001'],
];
export const LONG_NAME = 'Muhammad Abdullah Bin Tariq Mehmood Chaudhry';
export const fill = (text: string, values: Record<string, string>) => text.replace(/\{([a-z_]{2,20})\}/g, (m, k: string) => (k in values ? values[k] : m));
export const usedKeys = (d: Design) => [...new Set(d.fields.flatMap((f) => (f.type === 'text' ? [...f.text.matchAll(/\{([a-z_]{2,20})\}/g)].map((m) => m[1]) : [])))];
export const longDate = (d: Date) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Karachi' });
/** PDF page: A4-landscape width, height from the picture's shape. */
export const pageSize = (w: number, h: number) => ({ W: 841.89, H: w > 0 && h > 0 ? (841.89 * h) / w : 595.28 });

/**
 * One layout rule for the editor and the PDF: text is centred vertically in its box;
 * a single line shrinks until it fits the box width; "wrap" fields keep their size and break into lines.
 * `measure(text)` returns the width of the text at size 1.
 */
export function layoutText(text: string, f: Pick<Field, 'wrap'>, boxW: number, size: number, measure: (t: string) => number): { lines: string[]; size: number } {
  const t = text.replace(/\s+/g, ' ').trim();
  if (!t) return { lines: [], size };
  if (!f.wrap) { const w = measure(t) * size; return { lines: [t], size: w > boxW ? Math.max(size * 0.35, (size * boxW) / w) : size }; }
  const lines: string[] = []; let cur = '';
  for (const word of t.split(' ')) {
    const next = cur ? `${cur} ${word}` : word;
    if (cur && measure(next) * size > boxW) { lines.push(cur); cur = word; } else cur = next;
  }
  if (cur) lines.push(cur);
  return { lines: lines.slice(0, 8), size };
}
