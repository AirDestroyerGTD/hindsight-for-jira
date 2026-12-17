// Thin Jira REST layer. Every call runs as the current user, so Hindsight only ever
// shows people what they are already allowed to see.
import api, { route } from '@forge/api';

const ISSUE_FIELDS = 'summary,status,priority,created,resolutiondate,resolution,assignee,reporter,labels,components,issuetype,issuelinks,project';
const ISSUE_KEY = /^[A-Z][A-Z0-9_]+-\d+$/;

export function normaliseIssueKey(input, context) {
  const fromInput = String(input || '').trim().toUpperCase();
  if (ISSUE_KEY.test(fromInput)) return fromInput;
  const fromContext = context?.jira?.issueKey;
  if (fromContext && ISSUE_KEY.test(String(fromContext))) return String(fromContext);
  return null;
}

async function getJson(res, what) {
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    const err = new Error(`${what} failed (${res.status})`);
    err.status = res.status;
    err.detail = detail.slice(0, 300);
    throw err;
  }
  return res.json();
}

export async function fetchIssueBundle(issueKey) {
  const jira = api.asUser();
  const [issue, changelog, comments] = await Promise.all([
    jira.requestJira(route`/rest/api/3/issue/${issueKey}?fields=${ISSUE_FIELDS}`).then(r => getJson(r, 'Reading the issue')),
    fetchAllPages(start => jira.requestJira(route`/rest/api/3/issue/${issueKey}/changelog?startAt=${start}&maxResults=100`), 'Reading the history'),
    fetchAllPages(start => jira.requestJira(route`/rest/api/3/issue/${issueKey}/comment?startAt=${start}&maxResults=100&orderBy=created`), 'Reading comments', 'comments'),
  ]);
  return { issue, changelog, comments };
}

async function fetchAllPages(request, what, listKey = 'values', maxPages = 5) {
  const all = [];
  let startAt = 0;
  for (let page = 0; page < maxPages; page++) {
    const body = await getJson(await request(startAt), what);
    const items = body[listKey] || [];
    all.push(...items);
    startAt += items.length;
    if (!items.length || startAt >= (body.total ?? 0)) break;
  }
  return all;
}

export async function searchIssues(jql, maxResults = 25) {
  const res = await api.asUser().requestJira(route`/rest/api/3/search/jql`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ jql, maxResults, fields: ['summary', 'resolution', 'resolutiondate', 'created', 'labels', 'components', 'comment'] }),
  });
  const body = await getJson(res, 'Searching for similar issues');
  return body.issues || [];
}

export async function addComment(issueKey, adfBody) {
  const res = await api.asUser().requestJira(route`/rest/api/3/issue/${issueKey}/comment`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ body: adfBody }),
  });
  return getJson(res, 'Adding the comment');
}
