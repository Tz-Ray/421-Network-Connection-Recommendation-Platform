import { normalizeProfileUrl } from '../../../lib/linkedinExport.ts';

/** Identical input and encoding to networkGraph.personKeyFor; never import its Firebase dependency. */
export async function personKeyForUrl(raw: string): Promise<string | null> {
  const url = normalizeProfileUrl(raw);
  if (!url) return null;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`url:${url}`));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}

export { normalizeProfileUrl };
