import Resolver from '@forge/resolver';
import { fetchIssueBundle, searchIssues, addComment, normaliseIssueKey } from './jira.js';
import { buildTimeline, timelineForAgent, describeMetrics } from './timeline.js';
import { buildSimilarJql, rankSimilar } from './similar.js';
import { markdownToAdf } from './adf.js';

async function analyse(issueKey) {
  const { issue, changelog, comments } = await fetchIssueBundle(issueKey);
  return { issue, ...buildTimeline(issue, changelog, comments) };
}

async function similarTo(issue) {
  const jql = buildSimilarJql(issue);
  if (!jql) return { jql: null, matches: [] };
  const results = await searchIssues(jql);
  return { jql, matches: rankSimilar(issue, results) };
}

const friendlyError = err => ({
  error: err.status === 404 || err.status === 403
    ? 'That issue does not exist or you do not have permission to see it.'
    : `Hindsight could not read Jira: ${err.message}`,
});

// ----- Issue panel (UI Kit) -----
const resolver = new Resolver();

resolver.define('getAnalysis', async ({ context }) => {
  const issueKey = context.extension?.issue?.key;
  if (!issueKey) return { error: 'Open this panel from a Jira issue.' };
  try {
    const { issue, events, metrics } = await analyse(issueKey);
    const similar = await similarTo(issue).catch(() => ({ matches: [] }));
    return { issueKey, summary: describeMetrics(metrics), events, metrics, similar: similar.matches };
  } catch (err) {
    console.error(err.message, err.detail);
    return friendlyError(err);
  }
});

export const handler = resolver.getDefinitions();

// ----- Rovo actions (also exposed as MCP tools) -----
export async function getIncidentTimeline(payload) {
  const issueKey = normaliseIssueKey(payload.issueKey, payload.context);
  if (!issueKey) return { error: 'Please give a Jira issue key such as OPS-123.' };
  try {
    const { issue, events, metrics } = await analyse(issueKey);
    return timelineForAgent(issue, { events, metrics });
  } catch (err) {
    console.error(err.message, err.detail);
    return friendlyError(err);
  }
}

export async function findSimilarIncidents(payload) {
  const issueKey = normaliseIssueKey(payload.issueKey, payload.context);
  if (!issueKey) return { error: 'Please give a Jira issue key such as OPS-123.' };
  try {
    const { issue } = await fetchIssueBundle(issueKey);
    const { matches } = await similarTo(issue);
    return matches.length
      ? { issueKey, matches }
      : { issueKey, matches: [], note: 'No resolved issues in the last year share keywords, labels or components with this one.' };
  } catch (err) {
    console.error(err.message, err.detail);
    return friendlyError(err);
  }
}

export async function postPostmortem(payload) {
  const issueKey = normaliseIssueKey(payload.issueKey, payload.context);
  const text = String(payload.postmortem || '').trim();
  if (!issueKey) return { error: 'Please give a Jira issue key such as OPS-123.' };
  if (text.length < 40) return { error: 'The postmortem is empty or too short to post.' };
  try {
    const adf = markdownToAdf(`# Postmortem\n${text}\n\n_Drafted with Hindsight. Reviewed and posted by a human._`.replace(/_([^_]+)_/g, '$1'));
    const comment = await addComment(issueKey, adf);
    return { posted: true, issueKey, commentId: comment.id };
  } catch (err) {
    console.error(err.message, err.detail);
    return friendlyError(err);
  }
}
