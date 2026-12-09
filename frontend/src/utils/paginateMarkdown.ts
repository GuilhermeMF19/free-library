import DOMPurify from 'dompurify';
import { marked } from 'marked';

export interface PageHeading {
  level: number;
  text: string;
}

export interface TocEntry {
  level: number;
  text: string;
  pageIndex: number;
}

export interface BookPage {
  pageNumber: number;
  markdown: string;
  html: string;
  plainText: string;
  headings: PageHeading[];
}

const DEFAULT_CHARS_PER_PAGE = 1100;

/**
 * Render Markdown to sanitized HTML using `marked` + `DOMPurify`.
 * Strips dangerous tags (`<script>`, `<iframe>`, etc.), event handlers (`onerror=`),
 * and `javascript:` URLs.
 */
export function renderSafeMarkdown(md: string): string {
  const source = md ?? '';
  const rawHtml = marked.parse(source, {
    async: false,
    gfm: true,
    breaks: true,
  }) as string;

  return DOMPurify.sanitize(rawHtml, {
    FORBID_TAGS: ['script', 'style', 'iframe', 'object', 'embed', 'form', 'input', 'textarea'],
    FORBID_ATTR: [
      'onerror',
      'onload',
      'onclick',
      'onmouseover',
      'onfocus',
      'onblur',
      'onsubmit',
    ],
    ALLOW_UNKNOWN_PROTOCOLS: false,
  });
}

function normalizeForMatch(text: string): string {
  return text
    .replace(/<[^>]+>/g, ' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractHeadingsFromMarkdown(md: string): PageHeading[] {
  const headings: PageHeading[] = [];
  const lines = md.split(/\r?\n/);
  let inFence = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('```') || trimmed.startsWith('~~~')) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;

    const match = /^(#{1,6})\s+(.+?)\s*#*$/.exec(trimmed);
    if (match) {
      headings.push({
        level: match[1].length,
        text: match[2].trim(),
      });
    }
  }

  return headings;
}

/**
 * Split Markdown by explicit page break markers (`---`, `<!-- pagebreak -->`, `\f`)
 * outside fenced code blocks, dropping empty sections.
 */
function splitByExplicitPageBreaks(md: string): string[] {
  const lines = md.split(/\r?\n/);
  const sections: string[] = [];
  let current: string[] = [];
  let fencePrefix: '```' | '~~~' | null = null;

  const flush = () => {
    const joined = current.join('\n').trim();
    if (joined) {
      sections.push(joined);
    }
    current = [];
  };

  for (const line of lines) {
    const trimmed = line.trim();

    if (fencePrefix) {
      current.push(line);
      if (trimmed.startsWith(fencePrefix)) {
        fencePrefix = null;
      }
      continue;
    }

    if (trimmed.startsWith('```')) {
      fencePrefix = '```';
      current.push(line);
      continue;
    }

    if (trimmed.startsWith('~~~')) {
      fencePrefix = '~~~';
      current.push(line);
      continue;
    }

    if (trimmed === '---' || /^<!--\s*pagebreak\s*-->$/i.test(trimmed)) {
      flush();
      continue;
    }

    if (line.includes('\f')) {
      const parts = line.split('\f');
      parts.forEach((part, idx) => {
        if (part) {
          current.push(part);
        }
        if (idx < parts.length - 1) {
          flush();
        }
      });
      continue;
    }

    current.push(line);
  }

  flush();
  return sections;
}

/**
 * Split Markdown into logical blocks while keeping fenced code blocks intact.
 */
function splitMarkdownBlocks(md: string): string[] {
  const lines = md.split(/\r?\n/);
  const blocks: string[] = [];
  let current: string[] = [];
  let inFence = false;

  const flush = () => {
    const joined = current.join('\n').trim();
    if (joined) {
      blocks.push(joined);
    }
    current = [];
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('```') || trimmed.startsWith('~~~')) {
      inFence = !inFence;
      current.push(line);
      continue;
    }

    if (!inFence && trimmed === '') {
      flush();
      continue;
    }

    // Start a new block before a top-level heading so headings stay with their following content
    if (!inFence && /^#{1,3}\s+/.test(trimmed) && current.length > 0) {
      flush();
    }

    current.push(line);
  }

  flush();
  return blocks;
}

function splitOversizedBlock(block: string, maxChars: number): string[] {
  if (block.length <= maxChars) return [block];
  if (block.trim().startsWith('```')) return [block];

  const words = block.split(/\s+/);
  const chunks: string[] = [];
  let current = '';

  for (const word of words) {
    if (current && current.length + 1 + word.length > maxChars) {
      chunks.push(current);
      current = word;
    } else {
      current = current ? `${current} ${word}` : word;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

function paginateSection(sectionMd: string, targetSize: number): string[] {
  const rawBlocks = splitMarkdownBlocks(sectionMd).flatMap((block) =>
    splitOversizedBlock(block, targetSize),
  );

  const pageMarkdowns: string[] = [];
  let currentParts: string[] = [];
  let currentLen = 0;

  for (const block of rawBlocks) {
    const isHeading = /^#{1,3}\s+/.test(block);
    const additionLen = block.length + (currentParts.length > 0 ? 2 : 0);

    // Push current page if adding this block would exceed budget,
    // or if we hit a major heading after already filling most of the page.
    if (
      currentParts.length > 0 &&
      (currentLen + additionLen > targetSize || (isHeading && currentLen > targetSize * 0.55))
    ) {
      pageMarkdowns.push(currentParts.join('\n\n'));
      currentParts = [block];
      currentLen = block.length;
    } else {
      currentParts.push(block);
      currentLen += additionLen;
    }
  }

  if (currentParts.length > 0) {
    pageMarkdowns.push(currentParts.join('\n\n'));
  }

  return pageMarkdowns;
}

/**
 * Paginate Markdown cleanly by explicit page breaks and blocks/headings into `BookPage[]`.
 */
export function paginateMarkdown(
  md: string,
  charsPerPage: number = DEFAULT_CHARS_PER_PAGE,
): BookPage[] {
  const trimmed = (md ?? '').trim();
  const sections = trimmed ? splitByExplicitPageBreaks(trimmed) : [];

  if (sections.length === 0) {
    return [
      {
        pageNumber: 1,
        markdown: '',
        html: '',
        plainText: '',
        headings: [],
      },
    ];
  }

  const targetSize = Math.max(150, charsPerPage);
  const pageMarkdowns = sections.flatMap((section) => paginateSection(section, targetSize));

  return pageMarkdowns.map((pageMd, index) => {
    const html = renderSafeMarkdown(pageMd);
    return {
      pageNumber: index + 1,
      markdown: pageMd,
      html,
      plainText: normalizeForMatch(html || pageMd),
      headings: extractHeadingsFromMarkdown(pageMd),
    };
  });
}

/**
 * Extract flat table of contents with page indices from paginated pages.
 */
export function extractToc(pages: BookPage[]): TocEntry[] {
  const toc: TocEntry[] = [];
  pages.forEach((page, pageIndex) => {
    for (const heading of page.headings) {
      toc.push({
        level: heading.level,
        text: heading.text,
        pageIndex,
      });
    }
  });
  return toc;
}

/**
 * Find the 0-based page index best matching a search snippet (normalizing `<mark>` tags,
 * accents, punctuation, and whitespace).
 */
export function findPageIndexForSnippet(pages: BookPage[], snippet: string): number {
  if (!pages.length || !snippet) return 0;

  const normalizedSnippet = normalizeForMatch(snippet);
  if (!normalizedSnippet) return 0;

  // 1. Exact substring match
  const exactIndex = pages.findIndex((page) => page.plainText.includes(normalizedSnippet));
  if (exactIndex >= 0) return exactIndex;

  // 2. Fallback: score token overlap (ignoring very short stop-words)
  const tokens = normalizedSnippet.split(' ').filter((token) => token.length >= 3);
  if (!tokens.length) return 0;

  let bestIndex = 0;
  let bestScore = 0;

  pages.forEach((page, index) => {
    let score = 0;
    for (const token of tokens) {
      if (page.plainText.includes(token)) {
        score += 1;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestIndex = index;
    }
  });

  return bestScore > 0 ? bestIndex : 0;
}
