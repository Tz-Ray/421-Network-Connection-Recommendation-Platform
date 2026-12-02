import { _analyzeTitle } from '../../../lib/search.ts';
import { LABELS } from './model.ts';
import type { Signal } from './model.ts';

const normalize = (text: string) => text.normalize('NFKC').replace(/[’‘]/g, "'").toLowerCase().replace(/\s+/g, ' ').trim();
const status = '(?:#opentowork\\b|open to (?:work|new opportunities)\\b|looking for (?:my next|a new) role\\b|seeking (?:a new role|new opportunities)\\b)';
const open = new RegExp(`^(?:(?:currently|actively) )?${status}|\\b(?:i am|i'm) (?:currently |actively )?${status}`);
const hiring = /^(?:#hiring\b|hiring\b(?! (?:freeze|paused|process))|join (?:my|our) team\b)|\b(?:we're|we are|i'm|i am|our (?:team|group|company) is) (?:actively |currently )?hiring\b/;
const starting = '(?:starting|beginning) (?:a |my )?new (?:position|role)\\b';
const change = new RegExp(`^${starting}|\\b(?:i am|i'm) ${starting}|^(?:excited|thrilled|happy) to (?:share|announce) (?:that )?i(?:'ve| have) joined\\b|^(?:my )?new role as\\b|\\bi can't wait to (?:begin|start) my new role as\\b`);

function announcements(text: string): { open: boolean; hiring: boolean; change: boolean } {
  const result = { open: false, hiring: false, change: false };
  // Retain question marks until interrogative context has been checked.
  for (const sentence of text.match(/[^.!?;\n]+\??/g) || []) {
    for (const part of sentence.split(/\bbut\b|\band\s+(?=(?:i|we)\b)|,\s*(?=(?:i|we|open|seeking|looking|starting)\b)/)) {
      const clause = part.trim();
      if (!clause || /\?|^(?:are|is|does|do|can|could|would|will|have|has)\b/.test(clause)) continue;
      if (/\b(?:tips|advice|guide|article|meaning) (?:on|about|for|to)\b/.test(clause)) continue;
      if (/\b(?:no longer|not) (?:true|available|applicable)\b/.test(clause)) continue;
      result.open ||= open.test(clause);
      result.hiring ||= hiring.test(clause) && !/\bhiring (?:freeze|paused)\b/.test(clause);
      result.change ||= change.test(clause) && !/\b(?:looking for|seeking|hoping|want(?:ing)?)\b.*new role as\b/.test(clause);
    }
  }
  return result;
}

/** Every headline segment supplies role evidence; employer tails cannot. */
export function matchingRoles(title: string, targets: string[]): string[] {
  const segments = normalize(title).split(/[|•]/).map(segment => segment.trim()).filter(segment => !/^(?:at|@|for)\s/.test(segment))
    .map(segment => segment.split(/\s+(?:at|@|for)\s+/)[0]);
  const analyzed = segments.map(segment => _analyzeTitle(segment.replace(/\bengineering\b/g, 'engineer')));
  const evidence = [...segments.map(segment => _analyzeTitle(segment)), ...analyzed].flatMap(item => item.evidence).filter(e => e.strength >= 0.7 && !e.modifier);
  return targets.filter(role => {
    const ask = _analyzeTitle(normalize(role).replace(/\bengineering\b/g, 'engineer'));
    const topics = ask.evidence.filter(e => e.strength >= 0.7 && !e.modifier);
    if (topics.length) return topics.every(wanted => evidence.some(actual => actual.topic === wanted.topic));
    return ask.words.length > 0 && analyzed.some(item => item.words.some((_, i) => ask.words.every((word, j) => item.words[i + j] === word)));
  });
}

export function detectSignals(text: string, title: string, targets: string[], openFrame = false, storedTitle = '', profile = false): { signals: Signal[]; roles: string[] } {
  const plain = text.slice(0, 30000).split(/[\r\n]+/).map(normalize).join('\n');
  const found = announcements(plain);
  const signals: Signal[] = [];
  if (openFrame || found.open || (profile && announcements(normalize(title)).open)) signals.push('open_to_work');
  if (found.hiring) signals.push('hiring');
  if (found.change) signals.push('job_change');
  let roles = matchingRoles(title.slice(0, 400), targets);
  if (!roles.length) roles = matchingRoles(storedTitle, targets);
  if (roles.length) signals.push('role_match');
  return { signals, roles };
}
export function badgeText(detection: { signals: Signal[]; roles: string[] }): string {
  return ['In your network', ...detection.signals.filter(s => s !== 'role_match').map(s => LABELS[s]),
    ...(detection.roles.length ? [`Matches: ${detection.roles.join(', ')}`] : [])].join(' · ');
}
