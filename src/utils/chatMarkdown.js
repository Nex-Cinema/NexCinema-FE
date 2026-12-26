/**
 * Safe, zero-dependency Markdown tokenizer for Nex AI chat replies.
 * Never outputs raw HTML or executable links — renders only plain text tokens,
 * **bold**, *italic*, `code`, paragraphs, bullet lists, and numbered lists.
 */

const sanitizeInlineLinks = (line) =>
  line.replace(/\[([^\]]+)\]\(\s*(?:javascript|data|vbscript|file):[^)]*\)/gi, '$1');

export const parseInlineTokens = (raw) => {
  const text = sanitizeInlineLinks(String(raw ?? ''));
  const tokens = [];
  const pattern = /(\*\*([^*\n]+)\*\*|\*([^*\n]+)\*|`([^`\n]+)`)/g;
  let lastIndex = 0;
  let match;
  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ type: 'text', value: text.slice(lastIndex, match.index) });
    }
    if (match[2] !== undefined) {
      tokens.push({ type: 'strong', value: match[2] });
    } else if (match[3] !== undefined) {
      tokens.push({ type: 'em', value: match[3] });
    } else if (match[4] !== undefined) {
      tokens.push({ type: 'code', value: match[4] });
    }
    lastIndex = pattern.lastIndex;
  }
  if (lastIndex < text.length) {
    tokens.push({ type: 'text', value: text.slice(lastIndex) });
  }
  return tokens;
};

export const parseMarkdownBlocks = (raw) => {
  const source = String(raw ?? '').replace(/\r\n?/g, '\n');
  const lines = source.split('\n');
  const blocks = [];
  let listType = null;
  let listItems = [];
  let paragraphLines = [];

  const flushParagraph = () => {
    if (paragraphLines.length) {
      blocks.push({ type: 'paragraph', lines: paragraphLines.map(parseInlineTokens) });
      paragraphLines = [];
    }
  };
  const flushList = () => {
    if (listItems.length && listType) {
      blocks.push({ type: listType, items: listItems.map(parseInlineTokens) });
      listItems = [];
      listType = null;
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trimEnd();
    if (!line.trim()) {
      flushParagraph();
      flushList();
      continue;
    }
    const bulletMatch = line.match(/^\s*(?:[-*•])\s+(.+)$/);
    if (bulletMatch) {
      flushParagraph();
      if (listType !== 'ul') {
        flushList();
        listType = 'ul';
      }
      listItems.push(bulletMatch[1]);
      continue;
    }
    const orderedMatch = line.match(/^\s*\d+[.)]\s+(.+)$/);
    if (orderedMatch) {
      flushParagraph();
      if (listType !== 'ol') {
        flushList();
        listType = 'ol';
      }
      listItems.push(orderedMatch[1]);
      continue;
    }
    flushList();
    paragraphLines.push(line);
  }
  flushParagraph();
  flushList();
  return blocks;
};
