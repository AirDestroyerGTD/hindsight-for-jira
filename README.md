# Hindsight

**Incident timelines, "have we seen this before?", and blameless postmortems, right inside Jira.**

When an incident is over, the story of what happened is scattered across status changes, reassignments, priority bumps and a long comment thread. Writing the postmortem means scrolling through all of it by hand, and the team rarely checks whether the same thing already happened last quarter.

Hindsight rebuilds that story automatically and puts it to work:

- **Issue panel:** a clean chronological timeline (status, owner and priority changes, reopenings, comments), plus the numbers that matter: time to first response, time to resolve, handoffs, reopenings, and a chart of where the time actually went.
- **Seen before?** It searches your resolved issues from the last year for the same keywords, labels and components, ranks them, and shows how each one ended. That is often the fix.
- **Hindsight Rovo agent:** ask "What happened on this incident?" or "Draft a blameless postmortem". The agent calls Hindsight's actions, writes the postmortem from real Jira facts, and posts it as a comment only after you approve it.
- **MCP tools:** the timeline and similar-incident actions are exposed through `rovo:mcp`, so your own Rovo Studio agents, or any MCP-compatible client, can use them too.

Built for Codegeist 2026, category *Apps for Software Teams*, and entered for the bonus prizes *Best Agents* and *Best app with Atlassian MCP*.

## How it works

```mermaid
flowchart LR
  subgraph Jira
    Panel[Issue panel - UI Kit]
    Chat[Rovo chat]
    Studio[Rovo Studio agents / MCP clients]
  end
  Panel -- invoke getAnalysis --> Resolver
  Chat --> Agent[Hindsight agent]
  Agent -- actions --> Actions
  Studio -- rovo:mcp tools --> Actions
  subgraph Forge app
    Resolver[Resolver]
    Actions[get-incident-timeline / find-similar-incidents / post-postmortem]
    Core[timeline.js + similar.js - pure, tested]
  end
  Resolver --> Core
  Actions --> Core
  Core -- asUser REST: issue, changelog, comments, JQL search --> JiraAPI[(Jira Cloud REST API)]
```

- All Jira calls run **as the current user** (`api.asUser()`), so people only ever see issues they already have permission to view.
- The analysis code (`src/timeline.js`, `src/similar.js`) is pure and covered by tests. The agent receives a compact, chronological payload with a note that timestamps are authoritative, and its prompt forbids inventing events or causes.
- `post-postmortem` is a `CREATE` action. The agent prompt requires showing the draft and getting explicit approval first. Automation-triggered agents can't call `CREATE` actions at all, so nothing is ever posted unattended.
- The postmortem is converted from Markdown to Atlassian Document Format, so it renders as real headings and lists.

## Try it

1. Install Hindsight on your Jira site using the installation link on the project page.
2. Open any issue that has some history (an incident, bug or support ticket) and expand the **Hindsight** panel.
3. Open Rovo chat, pick the **Hindsight** agent and try:
   - *What happened on this incident?*
   - *Where did we lose the most time?*
   - *Have we seen this problem before?*
   - *Draft a blameless postmortem for this issue*, then *Post it*.

Tip: Hindsight is most impressive on an issue with a few status changes, a reassignment, a reopen and a handful of comments. `scripts/seed-demo.md` has a script for creating one in a minute.

## Develop

```bash
npm install
npm test          # 14 tests, including validation of manifest.yml against the official Forge schema
forge register    # once, to get your own app id
forge deploy
forge install     # pick your Jira site
```

Scopes: `read:jira-work` (issues, changelog, comments, search) and `write:jira-work` (posting the approved postmortem comment).

## Project layout

| Path | What it is |
| --- | --- |
| `manifest.yml` | Issue panel, Rovo agent, three actions, MCP server |
| `src/index.js` | Resolver for the panel, and the action handlers |
| `src/jira.js` | Jira REST calls (as the user), with pagination |
| `src/timeline.js` | Timeline and metrics from issue + changelog + comments |
| `src/similar.js` | JQL builder and ranking for similar resolved incidents |
| `src/adf.js` | Markdown to Atlassian Document Format |
| `src/frontend/index.jsx` | UI Kit panel: stats, timeline table, time-in-status chart, similar incidents |
| `resources/agent/prompt.txt` | The agent's instructions and postmortem format |

## License

MIT
