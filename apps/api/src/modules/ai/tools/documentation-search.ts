import { z } from 'zod';
import type { AIReference } from '@arena/shared';
// The model supplies search terms, never URLs. Exact catalogue URLs also bound the cache.
export const DOCUMENTS = [
  ['Python data structures', 'https://docs.python.org/3/tutorial/datastructures.html', 'python list tuple set dictionary sort append comprehension'],
  ['Python control flow', 'https://docs.python.org/3/tutorial/controlflow.html', 'python loop range enumerate function argument return break'],
  ['Python built-in functions', 'https://docs.python.org/3/library/functions.html', 'python input print len map filter zip sorted sum int str'],
  ['Python collections', 'https://docs.python.org/3/library/collections.html', 'python counter deque defaultdict collection'],
  ['Python standard types', 'https://docs.python.org/3/library/stdtypes.html', 'python string split strip join format dictionary list'],
  ['C++ vector', 'https://en.cppreference.com/w/cpp/container/vector.html', 'cpp c++ std vector push_back size iterator reserve'],
  ['C++ algorithms', 'https://en.cppreference.com/w/cpp/algorithm.html', 'cpp c++ std sort max min find accumulate algorithm'],
  ['C++ string', 'https://en.cppreference.com/w/cpp/string/basic_string.html', 'cpp c++ std string substr find getline'],
  ['C++ unordered_map', 'https://en.cppreference.com/w/cpp/container/unordered_map.html', 'cpp c++ unordered_map hash map count insert'],
  ['JavaScript Array', 'https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Array', 'javascript array map filter reduce sort push foreach'],
  ['JavaScript Map', 'https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Map', 'javascript map set get has delete iterator'],
  ['JavaScript String', 'https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/String', 'javascript string split trim includes slice substring'],
  ['JavaScript functions', 'https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Functions', 'javascript function arrow scope closure parameter return'],
  ['Node.js filesystem', 'https://nodejs.org/docs/latest-v20.x/api/fs.html', 'javascript node nodejs fs readfilesync stdin utf8'],
] as const;
export const documentationQuery = z.object({ query: z.string().trim().min(2).max(120).regex(/^[\w\s:+().,#<>*?-]+$/) }).strict();
export function approvedSource(url: string) { return DOCUMENTS.some(doc => doc[1] === url); }
export function searchCatalogue(query: string) {
  const { query: valid } = documentationQuery.parse({ query });
  if (/https?|www|localhost|127\.|solution|challenge|arena|ignore|system|solve|implementation/i.test(valid)) return [];
  const tokens = valid.toLowerCase().split(/[^\w+]+/).filter(token => token.length > 1);
  return DOCUMENTS.map(doc => ({ doc, score: tokens.filter(token => doc[2].includes(token)).length }))
    .filter(item => item.score > 0).sort((a,b) => b.score - a.score).slice(0, 2).map(item => item.doc);
}
const cache = new Map<string, { text: string; expires: number }>();
export async function searchDocumentation(query: string, signal: AbortSignal): Promise<Array<AIReference & { excerpt: string }>> {
  const results: Array<AIReference & { excerpt: string }> = [];
  for (const [title, url] of searchCatalogue(query)) {
    try {
      const cached = cache.get(url);
      let text = cached && cached.expires > Date.now() ? cached.text : '';
      if (!text) {
        const response = await fetch(url, { redirect: 'error', signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]) });
        if (!response.ok || !response.headers.get('content-type')?.includes('text/html')) continue;
        const reader = response.body!.getReader();
        let bytes = 0, html = '';
        const decoder = new TextDecoder();
        try {
          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            bytes += value.length;
            if (bytes > 512 * 1024) break;
            html += decoder.decode(value, { stream: true });
          }
        } finally { await reader.cancel(); }
        text = html.replace(/<(script|style|nav|header|footer)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
          .replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ').replace(/\s+/g, ' ').trim();
        if (!text) continue;
        cache.set(url, { text, expires: Date.now() + 15 * 60000 });
      }
      const words = query.toLowerCase().split(/\W+/).filter(word => word.length > 3);
      const index = words.reduce((best, word) => { const i = text.toLowerCase().indexOf(word, 500); return i >= 0 && (best < 0 || i < best) ? i : best; }, -1);
      results.push({ title, url, excerpt: text.slice(Math.max(0, index - 200), Math.max(0, index - 200) + 3500) });
    } catch { /* Failed or redirected retrieval supplies no citation or fallback content. */ }
  }
  return results;
}
