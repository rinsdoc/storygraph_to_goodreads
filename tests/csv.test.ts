// Run with `npm test` (Node's built-in test runner, which strips the types).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { parseCsv, toCsv } from '../src/app/csv.ts';

describe('parseCsv', () => {
  it('reads headers and rows', () => {
    assert.deepEqual(parseCsv('a,b\n1,2\n3,4\n'), {
      headers: ['a', 'b'],
      rows: [
        { a: '1', b: '2' },
        { a: '3', b: '4' },
      ],
    });
  });

  it('reads the last row without a trailing line break', () => {
    assert.deepEqual(parseCsv('a,b\n1,2').rows, [{ a: '1', b: '2' }]);
  });

  it('strips a leading BOM', () => {
    assert.deepEqual(parseCsv('﻿a,b\n1,2').headers, ['a', 'b']);
  });

  it('accepts CRLF and lone CR line breaks', () => {
    assert.deepEqual(parseCsv('a,b\r\n1,2\r3,4').rows, [
      { a: '1', b: '2' },
      { a: '3', b: '4' },
    ]);
  });

  it('reads quoted fields with commas, line breaks and escaped quotes', () => {
    const { rows } = parseCsv('a,b\n"x, y","line 1\nline 2"\n"say ""hi""",z\n');
    assert.deepEqual(rows, [
      { a: 'x, y', b: 'line 1\nline 2' },
      { a: 'say "hi"', b: 'z' },
    ]);
  });

  it('skips blank lines', () => {
    assert.deepEqual(parseCsv('a,b\n\n1,2\n   \n').rows, [{ a: '1', b: '2' }]);
  });

  it('fills missing fields with an empty string', () => {
    assert.deepEqual(parseCsv('a,b,c\n1\n').rows, [{ a: '1', b: '', c: '' }]);
  });

  it('keeps a trailing empty field', () => {
    assert.deepEqual(parseCsv('a,b\n1,').rows, [{ a: '1', b: '' }]);
  });

  it('returns no headers or rows for an empty or blank file', () => {
    for (const text of ['', '﻿', '\n\n', '  \r\n']) {
      assert.deepEqual(parseCsv(text), { headers: [], rows: [] }, JSON.stringify(text));
    }
  });

  it('returns headers and no rows for a header-only file', () => {
    assert.deepEqual(parseCsv('a,b\n'), { headers: ['a', 'b'], rows: [] });
  });
});

describe('toCsv', () => {
  it('writes headers and rows with CRLF line breaks', () => {
    const csv = toCsv({ headers: ['a', 'b'], rows: [{ a: '1', b: '2' }] });
    assert.equal(csv, 'a,b\r\n1,2\r\n');
  });

  it('quotes fields with commas, quotes or line breaks', () => {
    const csv = toCsv({
      headers: ['a', 'b', 'c', 'd'],
      rows: [{ a: 'x, y', b: 'say "hi"', c: 'l1\nl2', d: 'r\r' }],
    });
    assert.equal(csv, 'a,b,c,d\r\n"x, y","say ""hi""","l1\nl2","r\r"\r\n');
  });

  it('writes missing values as empty fields, in header order', () => {
    const csv = toCsv({ headers: ['b', 'a'], rows: [{ a: '1' }] });
    assert.equal(csv, 'b,a\r\n,1\r\n');
  });

  it('round-trips through parseCsv', () => {
    const data = {
      headers: ['Title', 'Review'],
      rows: [
        { Title: 'A, "B"', Review: 'Line 1\r\nLine 2' },
        { Title: 'Plain', Review: '' },
      ],
    };
    assert.deepEqual(parseCsv(toCsv(data)), data);
  });
});
