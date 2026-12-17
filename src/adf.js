// Convert the light Markdown an agent writes (headings, bullets, paragraphs, **bold**)
// into Atlassian Document Format so it renders properly as a Jira comment.

function inline(text) {
  const nodes = [];
  const re = /\*\*([^*]+)\*\*/g;
  let last = 0;
  let m;
  while ((m = re.exec(text))) {
    if (m.index > last) nodes.push({ type: 'text', text: text.slice(last, m.index) });
    nodes.push({ type: 'text', text: m[1], marks: [{ type: 'strong' }] });
    last = m.index + m[0].length;
  }
  if (last < text.length) nodes.push({ type: 'text', text: text.slice(last) });
  return nodes.length ? nodes : [{ type: 'text', text: ' ' }];
}

export function markdownToAdf(markdown) {
  const content = [];
  let list = null;
  const closeList = () => { if (list) content.push(list); list = null; };
  for (const raw of String(markdown).split(/\r?\n/)) {
    const line = raw.trimEnd();
    const heading = line.match(/^(#{1,6})\s+(.*)$/);
    const bullet = line.match(/^\s*[-*•]\s+(.*)$/);
    const numbered = line.match(/^\s*\d+[.)]\s+(.*)$/);
    if (heading) {
      closeList();
      content.push({ type: 'heading', attrs: { level: Math.min(heading[1].length + 1, 6) }, content: inline(heading[2]) });
    } else if (bullet || numbered) {
      const type = bullet ? 'bulletList' : 'orderedList';
      if (!list || list.type !== type) { closeList(); list = { type, content: [] }; }
      list.content.push({ type: 'listItem', content: [{ type: 'paragraph', content: inline((bullet || numbered)[1]) }] });
    } else if (!line.trim()) {
      closeList();
    } else {
      closeList();
      content.push({ type: 'paragraph', content: inline(line) });
    }
  }
  closeList();
  return { type: 'doc', version: 1, content: content.length ? content : [{ type: 'paragraph', content: inline(' ') }] };
}
