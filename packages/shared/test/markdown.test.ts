import { describe, expect, it } from 'vitest';
import { isSafeHttpUrl, parseSafeMarkdown } from '../src/index';

describe('models/markdown', () => {
  describe('isSafeHttpUrl', () => {
    it('accepts http and https URLs and trims surrounding whitespace', () => {
      expect(isSafeHttpUrl('https://example.com/docs?q=1#top')).toBe(
        'https://example.com/docs?q=1#top',
      );
      expect(isSafeHttpUrl('  http://localhost:5173/path  ')).toBe('http://localhost:5173/path');
    });

    it('rejects empty strings, control chars, relative URLs, and unsafe schemes', () => {
      expect(isSafeHttpUrl('')).toBeNull();
      expect(isSafeHttpUrl('   ')).toBeNull();
      expect(isSafeHttpUrl('https://example.com/\u0000foo')).toBeNull();
      expect(isSafeHttpUrl('https://example.com/\nfoo')).toBeNull();
      expect(isSafeHttpUrl('https://example.com/\u007f')).toBeNull();
      expect(isSafeHttpUrl('/relative/path')).toBeNull();
      expect(isSafeHttpUrl('./relative')).toBeNull();
      expect(isSafeHttpUrl('//evil.example.com/script.js')).toBeNull();
      expect(isSafeHttpUrl('javascript:alert(1)')).toBeNull();
      expect(isSafeHttpUrl('JAVASCRIPT:alert(1)')).toBeNull();
      expect(isSafeHttpUrl('data:text/html,<script>alert(1)</script>')).toBeNull();
      expect(isSafeHttpUrl('vbscript:msgbox(1)')).toBeNull();
      expect(isSafeHttpUrl('file:///etc/passwd')).toBeNull();
      expect(isSafeHttpUrl('mailto:user@example.com')).toBeNull();
    });
  });

  describe('parseSafeMarkdown', () => {
    it('returns [] for empty or whitespace-only input', () => {
      expect(parseSafeMarkdown('')).toEqual([]);
      expect(parseSafeMarkdown('   \n\n  ')).toEqual([]);
    });

    it('parses headings, paragraphs, bullet lists, checklists, and inline formatting', () => {
      const md = [
        '# Main Title',
        '## Subtitle with **bold** and `code`',
        '### Third Level',
        '',
        'First line of paragraph',
        'second line with [Safe Link](https://example.com/guide).',
        '',
        '- Bullet one',
        '* Bullet **two**',
        '',
        '- [ ] Open step',
        '- [x] Done step',
        '* [X] Also done with `cmd`',
      ].join('\n');

      expect(parseSafeMarkdown(md)).toEqual([
        { type: 'heading', level: 1, inlines: [{ type: 'text', text: 'Main Title' }] },
        {
          type: 'heading',
          level: 2,
          inlines: [
            { type: 'text', text: 'Subtitle with ' },
            { type: 'bold', text: 'bold' },
            { type: 'text', text: ' and ' },
            { type: 'code', text: 'code' },
          ],
        },
        { type: 'heading', level: 3, inlines: [{ type: 'text', text: 'Third Level' }] },
        {
          type: 'paragraph',
          inlines: [
            { type: 'text', text: 'First line of paragraph second line with ' },
            { type: 'link', label: 'Safe Link', href: 'https://example.com/guide' },
            { type: 'text', text: '.' },
          ],
        },
        {
          type: 'bullet-list',
          items: [
            [{ type: 'text', text: 'Bullet one' }],
            [
              { type: 'text', text: 'Bullet ' },
              { type: 'bold', text: 'two' },
            ],
          ],
        },
        {
          type: 'checklist',
          items: [
            { checked: false, inlines: [{ type: 'text', text: 'Open step' }] },
            { checked: true, inlines: [{ type: 'text', text: 'Done step' }] },
            {
              checked: true,
              inlines: [
                { type: 'text', text: 'Also done with ' },
                { type: 'code', text: 'cmd' },
              ],
            },
          ],
        },
      ]);
    });

    it('keeps raw HTML as literal text and degrades unsafe link schemes without emitting link nodes', () => {
      const md = [
        '<script>alert(1)</script> and <img src=x onerror=alert(1)>',
        '',
        'Try [XSS](javascript:alert(1)), [Data](data:text/html,<b>hi</b>), [Rel](/admin), and [Proto](//evil.com).',
      ].join('\n');

      const blocks = parseSafeMarkdown(md);
      expect(blocks).toEqual([
        {
          type: 'paragraph',
          inlines: [
            { type: 'text', text: '<script>alert(1)</script> and <img src=x onerror=alert(1)>' },
          ],
        },
        {
          type: 'paragraph',
          inlines: [{ type: 'text', text: 'Try XSS, Data, Rel, and Proto.' }],
        },
      ]);
    });

    it('does not parse bold or link syntax inside inline code spans', () => {
      const blocks = parseSafeMarkdown('Use `**raw** and [x](https://a.com)` literally.');
      expect(blocks).toEqual([
        {
          type: 'paragraph',
          inlines: [
            { type: 'text', text: 'Use ' },
            { type: 'code', text: '**raw** and [x](https://a.com)' },
            { type: 'text', text: ' literally.' },
          ],
        },
      ]);
    });
  });
});
