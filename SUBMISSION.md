# Codegeist 2026 submission — Hindsight

**Category:** Apps for Software Teams
**Bonus prizes:** Best Agents (Rovo/Assignable agents), Best app with Atlassian MCP
**Repository:** https://github.com/AirDestroyerGTD/hindsight-for-jira
**Installation link:** (to fill in after `forge deploy -e production` and *Start sharing your app*)

## Tagline
Turn any Jira incident into a timeline, a "have we seen this before?" answer, and a blameless postmortem.

## Inspiration
After every incident someone scrolls through dozens of status changes, reassignments and comments to piece together what happened, and the postmortem gets written late or not at all. Meanwhile, the same failure was often already fixed months ago, in an issue nobody remembered.

## What it does
- **Hindsight panel** on every Jira issue: a chronological timeline of status, owner and priority changes, reopenings and comments, with time to first response, time to resolve, handoffs, reopenings, and a chart of the time spent in each status.
- **Seen before?** It finds resolved issues from the past year with the same keywords, labels or components, ranks them by overlap, and shows how each one ended.
- **Hindsight Rovo agent:** "What happened?", "Where did we lose time?", "Have we seen this before?", "Draft a blameless postmortem". The agent works only from facts the actions return and posts the postmortem as a formatted comment only after the user approves.
- **MCP tools:** `get-incident-timeline` and `find-similar-incidents` are exposed via `rovo:mcp`, so teams can add them to their own Rovo Studio agents or connect them to external MCP clients.

## How we built it
- Forge, Node.js 22 runtime, UI Kit (`render: native`) issue panel with DynamicTable, Tabs and HorizontalBarChart.
- Three Rovo `action` modules shared between the `rovo:agent` and the `rovo:mcp` server, so one implementation serves both.
- Every Jira call runs `asUser()`: the timeline, the search and the comment all respect the viewer's permissions.
- A pure, unit-tested core turns the issue, changelog and comments into events and metrics. JQL for similar incidents is built from keywords, labels and components with safe quoting.
- The agent's payload is compact and marked authoritative. The prompt enforces blameless language, no invented events, and approval before posting.
- The manifest is validated in CI against the official Forge manifest schema.

## How it meets the main technology requirement
It is a Forge app (manifest with `jira:issuePanel`, `rovo:agent`, `action` and `rovo:mcp` modules) that integrates with Jira through the Jira Cloud REST API and with Rovo through an agent and MCP tools.

## Best Agents write-up
The Hindsight agent has a narrow, valuable job: running a blameless incident review. Its three actions give it ground truth (timeline and metrics), institutional memory (similar past incidents) and one carefully gated write (posting the approved postmortem, a `CREATE` action that automation-triggered agents cannot call). The prompt defines the postmortem structure, forbids inventing facts, labels root causes as hypotheses unless a comment states them, and requires explicit approval before posting.

## Best app with Atlassian MCP write-up
The `hindsight-mcp` server exposes `get-incident-timeline` and `find-similar-incidents` as tools. A team can drop them into their own Rovo Studio agents (an on-call assistant, a release-readiness agent), or an admin can enable them for external MCP clients at `https://mcp.atlassian.com/forge/<appId>`. The tools return compact JSON designed for LLM consumption, and they always run with the invoking user's permissions.

## Challenges
Reconstructing "time in status" correctly across reopenings; deciding what counts as the first response (a non-reporter comment, assignment or transition); and keeping agent output grounded, which we solved by giving the agent a pre-digested chronological payload instead of raw API JSON.

## What's next
Confluence page export for postmortems, Jira Service Management SLA context, and Teamwork Graph links to deployments and pull requests, so the timeline shows the deploy that caused the incident.

## Testing instructions for judges
1. Install with the link above on a Jira site.
2. Create a demo incident with the two-minute script in `scripts/seed-demo.md` (or open any issue with history).
3. Expand the Hindsight panel on the issue.
4. Open Rovo chat, choose the Hindsight agent, and ask: "Draft a blameless postmortem for this issue". Then say "Post it".

---

# Demo video script (under 5 minutes; aim for about 2:30)

| Time | On screen | Narration |
| --- | --- | --- |
| 0:00–0:15 | A long, messy Jira incident | "After every incident someone has to piece this together by hand." |
| 0:15–0:50 | Expand the Hindsight panel: stats, timeline | "Hindsight rebuilds the story: first response in 20 minutes, two handoffs, one reopen." |
| 0:50–1:10 | "Where time went" chart | "And it shows where the time actually went." |
| 1:10–1:35 | "Seen before?" tab with the past incident | "Most importantly: we've seen this before. Here's the issue from last quarter, and how it was fixed." |
| 1:35–2:20 | Rovo chat: "Draft a blameless postmortem" → draft → "Post it" → the comment on the issue | "The Hindsight agent drafts a blameless postmortem from Jira facts only, and posts it when you approve." |
| 2:20–2:40 | Rovo Studio: adding the Hindsight MCP tools to a custom agent | "The same tools are available over MCP for your own agents." |
| 2:40–2:50 | Architecture diagram | "Built on Forge, runs as the user, tested end to end." |
