// FILE: modules/certificates/fonts.ts — the bundled open-licence fonts (see fonts/licenses)
import 'server-only';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { isFont } from './types';

const DIR = path.join(process.cwd(), 'modules', 'certificates', 'fonts');
const cache = new Map<string, Promise<Buffer>>();
/** Throws for anything that is not one of our own font keys (no path can be smuggled in). */
export function fontBytes(key: string): Promise<Buffer> {
  if (!isFont(key)) return Promise.reject(new Error('Unknown font'));
  if (!cache.has(key)) cache.set(key, readFile(path.join(DIR, `${key}.ttf`)));
  return cache.get(key)!;
}
