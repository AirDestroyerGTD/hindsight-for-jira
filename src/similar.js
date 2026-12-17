// Finding past incidents that look like this one: "have we seen this before, and how did we fix it?"
import { adfToText, formatDuration } from './timeline.js';

const STOPWORDS = new Set(('a an and are as at be but by can cannot could did does for from has have how in into is it its ' +
  'no not of on or our out so than that the their them then there these they this to too up us was we were what when ' +
  'where which while who why will with would you your after again all also any because been before being both down ' +
  'each few more most other over same should some such only own very just now error issue bug problem fails failed ' +
  'failing broken does doesnt dont getting get got still when user users').split(' '));

export function keywords(summary, max = 4) {
  const words = (summary || '').toLowerCase().match(/[a-z0-9][a-z0-9_-]{2,}/g) || [];
  const seen = new Set();
  return words.filter(w => !STOPWORDS.has(w) && !/^\d+$/.test(w) && !seen.has(w) && seen.add(w)).slice(0, max);
}

const jqlString = s => `"${String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;

export function buildSimilarJql(issue, { lookbackDays = 365 } = {}) {
  const f = issue.fields;
  const signals = [];
  const words = keywords(f.summary);
  if (words.length) signals.push(`text ~ ${jqlString(words.join(' '))}`);
  if (f.labels?.length) signals.push(`labels in (${f.labels.map(jqlString).join(', ')})`);
  if (f.components?.length) signals.push(`component in (${f.components.map(c => jqlString(c.name)).join(', ')})`);
  if (!signals.length) return null;
  const project = f.project?.key ? `project = ${jqlString(f.project.key)} AND ` : '';
  return `${project}key != ${jqlString(issue.key)} AND statusCategory = Done AND resolved >= -${lookbackDays}d AND (${signals.join(' OR ')}) ORDER BY resolved DESC`;
}

// Rank search results by how many signals they share with the current issue.
export function rankSimilar(issue, results, limit = 5) {
  const f = issue.fields;
  const words = new Set(keywords(f.summary, 8));
  const labels = new Set(f.labels || []);
  const comps = new Set((f.components || []).map(c => c.name));
  return results.map(r => {
    const rf = r.fields;
    const shared = {
      words: keywords(rf.summary, 8).filter(w => words.has(w)),
      labels: (rf.labels || []).filter(l => labels.has(l)),
      components: (rf.components || []).map(c => c.name).filter(c => comps.has(c)),
    };
    const score = shared.words.length + 2 * shared.labels.length + 2 * shared.components.length;
    const comments = rf.comment?.comments || [];
    const lastComment = comments.at(-1);
    return {
      key: r.key,
      summary: rf.summary,
      resolution: rf.resolution?.name || null,
      resolved: rf.resolutiondate || null,
      timeToResolve: rf.resolutiondate ? formatDuration(new Date(rf.resolutiondate) - new Date(rf.created)) : null,
      howItEnded: lastComment ? adfToText(lastComment.body).replace(/\s+/g, ' ').trim().slice(0, 240) : null,
      shared,
      score,
    };
  }).filter(r => r.score > 0).sort((a, b) => b.score - a.score).slice(0, limit);
}
