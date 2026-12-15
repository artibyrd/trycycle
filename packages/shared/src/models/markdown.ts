export type MarkdownInlineNode =
  | { type: 'text'; text: string }
  | { type: 'bold'; text: string }
  | { type: 'code'; text: string }
  | { type: 'link'; label: string; href: string };

export interface ChecklistItem {
  checked: boolean;
  inlines: MarkdownInlineNode[];
}

export type MarkdownBlock =
  | { type: 'heading'; level: 1 | 2 | 3; inlines: MarkdownInlineNode[] }
  | { type: 'paragraph'; inlines: MarkdownInlineNode[] }
  | { type: 'bullet-list'; items: MarkdownInlineNode[][] }
  | { type: 'checklist'; items: ChecklistItem[] };

function hasControlChars(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) {
      return true;
    }
  }
  return false;
}

export function isSafeHttpUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (trimmed.length === 0 || hasControlChars(trimmed)) {
    return null;
  }

  try {
    const url = new URL(trimmed);
    if (url.protocol === 'http:' || url.protocol === 'https:') {
      return url.href;
    }
    return null;
  } catch {
    return null;
  }
}

function pushTextNode(nodes: MarkdownInlineNode[], text: string): void {
  if (text.length === 0) {
    return;
  }
  const last = nodes[nodes.length - 1];
  if (last && last.type === 'text') {
    last.text += text;
  } else {
    nodes.push({ type: 'text', text });
  }
}

function parseInlineMarkdown(text: string): MarkdownInlineNode[] {
  const nodes: MarkdownInlineNode[] = [];
  let textBuffer = '';
  let i = 0;

  const flushText = (): void => {
    if (textBuffer.length > 0) {
      pushTextNode(nodes, textBuffer);
      textBuffer = '';
    }
  };

  while (i < text.length) {
    const ch = text[i];

    if (ch === '`') {
      const closeIdx = text.indexOf('`', i + 1);
      if (closeIdx > i + 1) {
        flushText();
        nodes.push({ type: 'code', text: text.slice(i + 1, closeIdx) });
        i = closeIdx + 1;
        continue;
      }
    }

    if (ch === '*' && text[i + 1] === '*') {
      const closeIdx = text.indexOf('**', i + 2);
      if (closeIdx > i + 2) {
        flushText();
        nodes.push({ type: 'bold', text: text.slice(i + 2, closeIdx) });
        i = closeIdx + 2;
        continue;
      }
    }

    if (ch === '[') {
      let closeBracket = -1;
      for (let j = i + 1; j < text.length; j++) {
        if (text[j] === '[') {
          break;
        }
        if (text[j] === ']') {
          closeBracket = j;
          break;
        }
      }

      if (closeBracket > i + 1 && text[closeBracket + 1] === '(') {
        let depth = 1;
        let closeParen = -1;
        for (let k = closeBracket + 2; k < text.length; k++) {
          if (text[k] === '(') {
            depth++;
          } else if (text[k] === ')') {
            depth--;
            if (depth === 0) {
              closeParen = k;
              break;
            }
          }
        }

        if (closeParen !== -1) {
          const label = text.slice(i + 1, closeBracket);
          const rawUrl = text.slice(closeBracket + 2, closeParen);
          const safeHref = isSafeHttpUrl(rawUrl);

          flushText();
          if (safeHref !== null) {
            nodes.push({ type: 'link', label, href: safeHref });
          } else {
            pushTextNode(nodes, label);
          }
          i = closeParen + 1;
          continue;
        }
      }
    }

    textBuffer += ch;
    i++;
  }

  flushText();
  return nodes;
}

export function parseSafeMarkdown(input: string): MarkdownBlock[] {
  const normalized = input.replace(/\r\n?/g, '\n');
  const lines = normalized.split('\n');
  const blocks: MarkdownBlock[] = [];

  let paragraphLines: string[] = [];
  let bulletItems: MarkdownInlineNode[][] | null = null;
  let checklistItems: ChecklistItem[] | null = null;

  const flushParagraph = (): void => {
    if (paragraphLines.length > 0) {
      blocks.push({
        type: 'paragraph',
        inlines: parseInlineMarkdown(paragraphLines.join(' ')),
      });
      paragraphLines = [];
    }
  };

  const flushBulletList = (): void => {
    if (bulletItems !== null) {
      blocks.push({
        type: 'bullet-list',
        items: bulletItems,
      });
      bulletItems = null;
    }
  };

  const flushChecklist = (): void => {
    if (checklistItems !== null) {
      blocks.push({
        type: 'checklist',
        items: checklistItems,
      });
      checklistItems = null;
    }
  };

  const flushAll = (): void => {
    flushParagraph();
    flushBulletList();
    flushChecklist();
  };

  for (const rawLine of lines) {
    if (rawLine.trim().length === 0) {
      flushAll();
      continue;
    }

    const headingMatch = /^(#{1,3})\s+(.+)$/.exec(rawLine.trimStart());
    if (headingMatch && headingMatch[1] && headingMatch[2]) {
      flushAll();
      const level = headingMatch[1].length as 1 | 2 | 3;
      blocks.push({
        type: 'heading',
        level,
        inlines: parseInlineMarkdown(headingMatch[2].trim()),
      });
      continue;
    }

    const checklistMatch = /^\s*[-*]\s+\[([ xX])\](?:\s+(.*))?$/.exec(rawLine);
    if (checklistMatch && checklistMatch[1]) {
      flushParagraph();
      flushBulletList();
      if (checklistItems === null) {
        checklistItems = [];
      }
      const checked = checklistMatch[1].toLowerCase() === 'x';
      const itemText = (checklistMatch[2] ?? '').trim();
      checklistItems.push({
        checked,
        inlines: parseInlineMarkdown(itemText),
      });
      continue;
    }

    const bulletMatch = /^\s*[-*]\s+(.+)$/.exec(rawLine);
    if (bulletMatch && bulletMatch[1]) {
      flushParagraph();
      flushChecklist();
      if (bulletItems === null) {
        bulletItems = [];
      }
      bulletItems.push(parseInlineMarkdown(bulletMatch[1].trim()));
      continue;
    }

    flushBulletList();
    flushChecklist();
    paragraphLines.push(rawLine.trim());
  }

  flushAll();
  return blocks;
}
