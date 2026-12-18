// Run with `npm test` (Node's built-in test runner, which strips the types).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  compareLibraries,
  convertDate,
  convertRating,
  GOODREADS_HEADERS,
  splitByStatus,
  splitByYear,
  splitChunks,
  storygraphToGoodreads,
  TITLE_COLUMN_NOT_FOUND,
} from '../src/app/conversion.ts';
import type { CsvData, Row } from '../src/app/csv.ts';

function today(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())}`;
}

function csv(headers: string[], rows: Row[]): CsvData {
  return { headers, rows };
}

describe('convertRating', () => {
  it('keeps half and quarter stars', () => {
    assert.equal(convertRating('3.5'), '3.5');
    assert.equal(convertRating('3.75'), '3.75');
    assert.equal(convertRating('4.25'), '4.25');
  });

  it('writes whole ratings without decimals', () => {
    assert.equal(convertRating('4'), '4');
    assert.equal(convertRating('4.0'), '4');
  });

  it('snaps to the nearest quarter and clamps to 0.25-5', () => {
    assert.equal(convertRating('2.8'), '2.75');
    assert.equal(convertRating('5.5'), '5');
    assert.equal(convertRating('0.1'), '0.25');
  });

  it('reads a decimal comma and ignores trailing text', () => {
    assert.equal(convertRating('3,5'), '3.5');
    assert.equal(convertRating('3.5 stars'), '3.5');
  });

  it('returns 0 (unrated) for empty, zero, negative or unreadable values', () => {
    for (const value of ['', '0', '-1', 'abc']) {
      assert.equal(convertRating(value), '0');
    }
  });

  it('rounds down to whole stars when asked, never below 1', () => {
    assert.equal(convertRating('3.75', true), '3');
    assert.equal(convertRating('5', true), '5');
    assert.equal(convertRating('5.5', true), '5');
    assert.equal(convertRating('0.5', true), '1');
    assert.equal(convertRating('', true), '0');
  });
});

describe('convertDate', () => {
  it('reads full dates', () => {
    assert.equal(convertDate('2026/08/07'), '2026/08/07');
    assert.equal(convertDate('2026-8-7'), '2026/08/07');
    assert.equal(convertDate('August 7, 2026'), '2026/08/07');
    assert.equal(convertDate('  march 25, 2026  '), '2026/03/25');
  });

  it('turns partial dates into the first day of the month or year', () => {
    assert.equal(convertDate('2026/08'), '2026/08/01');
    assert.equal(convertDate('2026-8'), '2026/08/01');
    assert.equal(convertDate('August 2026'), '2026/08/01');
    assert.equal(convertDate('2026'), '2026/01/01');
  });

  it('reads slash dates day first unless only month first makes sense', () => {
    assert.equal(convertDate('07/08/2026'), '2026/08/07');
    assert.equal(convertDate('25/03/2026'), '2026/03/25');
    assert.equal(convertDate('03/25/2026'), '2026/03/25');
  });

  it('rejects dates that do not exist', () => {
    for (const value of [
      '2026/13',
      '2026/00',
      '2026/13/01',
      '2026/02/30',
      '32/01/2026',
      'Smarch 2026',
      'Smarch 7, 2026',
      '2026.08.07',
      'x',
      '',
    ]) {
      assert.equal(convertDate(value), '', value);
    }
  });

  it('accepts 29 February only in leap years', () => {
    assert.equal(convertDate('2028/02/29'), '2028/02/29');
    assert.equal(convertDate('2026/02/29'), '');
  });
});

describe('storygraphToGoodreads', () => {
  const sg = {
    headers: [],
    rows: [
      {
        Title: 'T',
        Authors: 'Ana Pérez',
        'Read Status': 'read',
        'Star Rating': '3.75',
        'Last Date Read': '2026/08',
        'ISBN/UID': '9781234567897',
      },
    ],
  };

  it('keeps quarter ratings and partial read dates by default', () => {
    const row = storygraphToGoodreads(sg).data.rows[0];
    assert.equal(row['My Rating'], '3.75');
    assert.equal(row['Date Read'], '2026/08/01');
    assert.equal(row['ISBN13'], '9781234567897');
    assert.equal(row['Author l-f'], 'Pérez, Ana');
  });

  it('rounds ratings down with the wholeStars option', () => {
    const row = storygraphToGoodreads(sg, { wholeStars: true }).data.rows[0];
    assert.equal(row['My Rating'], '3');
  });
});

describe('storygraphToGoodreads mapping', () => {
  const convertOne = (sgRow: Row) => storygraphToGoodreads(csv([], [sgRow])).data.rows[0];

  it('writes every Goodreads column, in order', () => {
    const { data } = storygraphToGoodreads(csv([], [{ Title: 'T' }]));
    assert.deepEqual(data.headers, GOODREADS_HEADERS);
    assert.deepEqual(Object.keys(data.rows[0]), GOODREADS_HEADERS);
  });

  it('maps read statuses to shelves and counts them', () => {
    const statuses = [
      'read',
      ' Read ',
      'currently reading',
      'currently-reading',
      'to-read',
      'did-not-finish',
      '',
    ];
    const result = storygraphToGoodreads(
      csv(
        [],
        statuses.map((s) => ({ 'Read Status': s })),
      ),
    );
    assert.deepEqual(
      result.data.rows.map((r) => r['Exclusive Shelf']),
      ['read', 'read', 'currently-reading', 'currently-reading', 'to-read', 'to-read', 'to-read'],
    );
    assert.deepEqual(result.counts, { read: 2, 'currently-reading': 2, 'to-read': 3 });
    const row = result.data.rows[2];
    assert.equal(row['Bookshelves'], 'currently-reading');
    assert.equal(row['Bookshelves with positions'], 'currently-reading (#1)');
  });

  it('fills missing values in an empty row with safe defaults', () => {
    const row = convertOne({});
    assert.equal(row['Title'], '');
    assert.equal(row['Author'], '');
    assert.equal(row['Author l-f'], '');
    assert.equal(row['Exclusive Shelf'], 'to-read');
    assert.equal(row['My Rating'], '0');
    assert.equal(row['Read Count'], '0');
    assert.equal(row['Owned Copies'], '0');
    assert.equal(row['Date Added'], today());
    assert.equal(row['Date Read'], '');
  });

  it('builds the last-name-first author only for several words', () => {
    assert.equal(
      convertOne({ Authors: '  Ursula K.  Le Guin ' })['Author l-f'],
      'Guin, Ursula K. Le',
    );
    assert.equal(convertOne({ Authors: '  Ursula K.  Le Guin ' })['Author'], 'Ursula K.  Le Guin');
    assert.equal(convertOne({ Authors: 'Homer' })['Author l-f'], '');
  });

  it('converts dates and uses today when they are missing or unreadable', () => {
    const row = convertOne({
      'Read Status': 'read',
      'Date Added': '2025-01-02',
      'Last Date Read': 'not a date',
    });
    assert.equal(row['Date Added'], '2025/01/02');
    assert.equal(row['Date Read'], today());
  });

  it('leaves Date Read empty for books not on the read shelf', () => {
    const row = convertOne({ 'Read Status': 'to-read', 'Last Date Read': '2025/01/02' });
    assert.equal(row['Date Read'], '');
  });

  it('puts the ISBN in ISBN or ISBN13 by length and drops other IDs', () => {
    assert.equal(convertOne({ 'ISBN/UID': '0-306-40615-2' })['ISBN'], '0306406152');
    assert.equal(convertOne({ 'ISBN/UID': '978-0-306-40615-7' })['ISBN13'], '9780306406157');
    const asin = convertOne({ 'ISBN/UID': 'B00ABC1234' });
    assert.equal(asin['ISBN'], '');
    assert.equal(asin['ISBN13'], '');
  });

  it('copies format and review as is', () => {
    const row = convertOne({ Format: 'paperback', Review: 'Loved it, "really"' });
    assert.equal(row['Binding'], 'paperback');
    assert.equal(row['My Review'], 'Loved it, "really"');
  });

  it('writes the read count as a whole, non-negative number', () => {
    assert.equal(convertOne({ 'Read Count': '2.9' })['Read Count'], '2');
    assert.equal(convertOne({ 'Read Count': '-3' })['Read Count'], '0');
    assert.equal(convertOne({ 'Read Count': 'many' })['Read Count'], '0');
  });

  it('marks owned copies from yes-like values', () => {
    for (const value of ['yes', 'Yes', 'TRUE', 'y', '1']) {
      assert.equal(convertOne({ 'Owned?': value })['Owned Copies'], '1', value);
    }
    for (const value of ['no', 'false', '0', '']) {
      assert.equal(convertOne({ 'Owned?': value })['Owned Copies'], '0', value);
    }
  });
});

describe('compareLibraries', () => {
  const existing = csv(
    ['Title', 'Author', 'ISBN13'],
    [
      { Title: 'Dune', Author: 'Frank Herbert', ISBN13: '="9780441013593"' },
      { Title: 'Emma', Author: 'Jane Austen', ISBN13: '' },
    ],
  );

  it('throws a known error when either file has no title column', () => {
    assert.throws(() => compareLibraries(csv(['Name'], []), existing), {
      message: TITLE_COLUMN_NOT_FOUND,
    });
    assert.throws(() => compareLibraries(existing, csv(['Name'], [])), {
      message: TITLE_COLUMN_NOT_FOUND,
    });
  });

  it('keeps only the new books, matching by ISBN or by title and author', () => {
    const newData = csv(
      ['Title', 'Authors', 'ISBN/UID'],
      [
        { Title: 'Dune (Deluxe)', Authors: 'Someone Else', 'ISBN/UID': '978-0441013593' },
        { Title: '  EMMA ', Authors: 'jane austen', 'ISBN/UID': '' },
        { Title: 'Emma', Authors: 'Another Author', 'ISBN/UID': '' },
        { Title: 'Persuasion', Authors: 'Jane Austen', 'ISBN/UID': '9780141439686' },
      ],
    );
    const result = compareLibraries(newData, existing);
    assert.deepEqual(result.headers, newData.headers);
    assert.deepEqual(
      result.rows.map((r) => `${r['Title']}|${r['Authors']}`),
      ['Emma|Another Author', 'Persuasion|Jane Austen'],
    );
  });

  it('matches by title alone when the existing library has no authors', () => {
    const titlesOnly = csv(['title'], [{ title: 'Dune' }]);
    const newData = csv(
      ['Title', 'Author'],
      [
        { Title: 'dune', Author: 'Frank Herbert' },
        { Title: 'Emma', Author: 'Jane Austen' },
      ],
    );
    assert.deepEqual(
      compareLibraries(newData, titlesOnly).rows.map((r) => r['Title']),
      ['Emma'],
    );
  });

  it('matches by title alone when the new file has no authors or ISBN', () => {
    const newData = csv(['Title'], [{ Title: 'Dune' }, { Title: 'Ulysses' }]);
    const existingTitles = csv(['Title'], [{ Title: 'Dune' }]);
    assert.deepEqual(
      compareLibraries(newData, existingTitles).rows.map((r) => r['Title']),
      ['Ulysses'],
    );
  });
});

describe('splitChunks', () => {
  const data = csv(
    ['n'],
    [1, 2, 3, 4, 5].map((n) => ({ n: String(n) })),
  );

  it('cuts rows into numbered parts of the given size', () => {
    const files = splitChunks(data, 2);
    assert.deepEqual(
      files.map((f) => [f.label, f.data.rows.map((r) => r['n'])]),
      [
        ['1', ['1', '2']],
        ['2', ['3', '4']],
        ['3', ['5']],
      ],
    );
    assert.ok(files.every((f) => f.data.headers === data.headers));
  });

  it('returns no parts for an empty file', () => {
    assert.deepEqual(splitChunks(csv(['n'], []), 10), []);
  });
});

describe('splitByStatus', () => {
  it('groups by Exclusive Shelf in order of appearance', () => {
    const data = csv(
      ['Title', 'Exclusive Shelf'],
      [
        { Title: 'A', 'Exclusive Shelf': 'read' },
        { Title: 'B', 'Exclusive Shelf': 'to-read' },
        { Title: 'C', 'Exclusive Shelf': ' read ' },
        { Title: 'D', 'Exclusive Shelf': '' },
      ],
    );
    assert.deepEqual(
      splitByStatus(data).map((f) => [f.label, f.data.rows.map((r) => r['Title'])]),
      [
        ['read', ['A', 'C']],
        ['to-read', ['B']],
        ['unknown', ['D']],
      ],
    );
  });

  it('falls back to Read Status and makes labels file-name friendly', () => {
    const data = csv(['Read Status'], [{ 'Read Status': 'Currently  Reading' }]);
    assert.deepEqual(
      splitByStatus(data).map((f) => f.label),
      ['currently-reading'],
    );
  });

  it('puts everything in unknown when there is no status column', () => {
    const data = csv(['Title'], [{ Title: 'A' }, { Title: 'B' }]);
    const files = splitByStatus(data);
    assert.equal(files.length, 1);
    assert.equal(files[0].label, 'unknown');
    assert.equal(files[0].data.rows.length, 2);
  });
});

describe('splitByYear', () => {
  const data = csv(
    ['Title', 'Date Added', 'Dates Read', 'Last Date Read'],
    [
      { Title: 'A', 'Date Added': '2024/05/01', 'Dates Read': '', 'Last Date Read': '' },
      {
        Title: 'B',
        'Date Added': '2023-01-01',
        'Dates Read': '2023/02/01, 2025/03/01',
        'Last Date Read': '2025/03/01',
      },
      { Title: 'C', 'Date Added': 'someday', 'Dates Read': '', 'Last Date Read': '' },
      { Title: 'D' },
    ],
  );

  it('puts each book in every year it touches, sorted by year', () => {
    assert.deepEqual(
      splitByYear(data).map((f) => [f.label, f.data.rows.map((r) => r['Title'])]),
      [
        ['2023', ['B']],
        ['2024', ['A']],
        ['2025', ['B']],
        ['unknown', ['C', 'D']],
      ],
    );
  });

  it('returns only the chosen year when filtered', () => {
    const files = splitByYear(data, 2025);
    assert.deepEqual(
      files.map((f) => [f.label, f.data.rows.map((r) => r['Title'])]),
      [['2025', ['B']]],
    );
    assert.deepEqual(files[0].data.headers, data.headers);
  });

  it('returns nothing when no book matches the chosen year', () => {
    assert.deepEqual(splitByYear(data, 1999), []);
  });
});
