import test from 'node:test';
import assert from 'node:assert/strict';
import { parseInlineTokens, parseMarkdownBlocks } from '../src/utils/chatMarkdown.js';

test('parses safe bold, italic, code, paragraphs and bullet/numbered lists', () => {
  const blocks = parseMarkdownBlocks([
    'Chào bạn **Nex**!',
    '',
    '- Phim *Inception* rất cuốn',
    '- Giá `190.000đ`',
    '',
    '1. Chọn suất',
    '2. Giữ ghế',
  ].join('\n'));

  assert.equal(blocks.length, 3);
  assert.equal(blocks[0].type, 'paragraph');
  assert.deepEqual(blocks[0].lines[0], [
    { type: 'text', value: 'Chào bạn ' },
    { type: 'strong', value: 'Nex' },
    { type: 'text', value: '!' },
  ]);
  assert.equal(blocks[1].type, 'ul');
  assert.equal(blocks[1].items.length, 2);
  assert.deepEqual(blocks[1].items[0][1], { type: 'em', value: 'Inception' });
  assert.deepEqual(blocks[1].items[1][1], { type: 'code', value: '190.000đ' });
  assert.equal(blocks[2].type, 'ol');
  assert.equal(blocks[2].items.length, 2);
});

test('neutralizes XSS payloads and dangerous link schemes as plain text', () => {
  const xss = parseInlineTokens('<script>alert(1)</script> <img src=x onerror=alert(1)> [click](javascript:alert(1)) [data](data:text/html,hi)');
  const flat = xss.map(t => t.value).join('');
  assert.equal(xss.every(t => t.type === 'text'), true);
  assert.doesNotMatch(flat, /javascript:|data:text\/html/i);
  assert.match(flat, /click/);
  assert.match(flat, /<script>alert\(1\)<\/script>/);
});
