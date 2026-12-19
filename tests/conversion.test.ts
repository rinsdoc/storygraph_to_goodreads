// Run with `npm test` (Node's built-in test runner, which strips the types).
import assert from 'node:assert/strict';
import { after, before, describe, it, mock } from 'node:test';

import {
  compareLibraries,
  convertDate,
  convertRating,
  detectSlashDateOrder,
  GOODREADS_HEADERS,
  lastNameFirst,
  normalizeIsbn,
  splitByStatus,
  splitAuthors,
  splitByYear,
  splitChunks,
  storygraphToGoodreads,
  TITLE_COLUMN_NOT_FOUND,
} from '../src/app/conversion.ts';
import type { CsvData, Row } from '../src/app/csv.ts';

// The clock is frozen at noon on this day, so the fallback date cannot change mid-test.
const TODAY = '2026/12/18';
const NOW = new Date(2026, 11, 18, 12);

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

  it('reads slash dates month first when the file is month first', () => {
    assert.equal(convertDate('03/04/2026', 'month-first'), '2026/03/04');
    assert.equal(convertDate('03/04/2026', 'day-first'), '2026/04/03');
    // A date that only makes sense the other way is still read that way
    assert.equal(convertDate('25/03/2026', 'month-first'), '2026/03/25');
  });

  it('accepts 29 February only in leap years', () => {
    assert.equal(convertDate('2028/02/29'), '2028/02/29');
    assert.equal(convertDate('2026/02/29'), '');
  });
});

describe('detectSlashDateOrder', () => {
  it('is day first by default and when nothing decides it', () => {
    assert.equal(detectSlashDateOrder([]), 'day-first');
    assert.equal(detectSlashDateOrder(['03/04/2026', '2026/03/25', '']), 'day-first');
  });

  it('is month first when some date only makes sense that way', () => {
    assert.equal(detectSlashDateOrder(['03/04/2026', ' 03/25/2026 ']), 'month-first');
  });

  it('stays day first when some date only makes sense day first', () => {
    assert.equal(detectSlashDateOrder(['03/25/2026', '25/03/2026']), 'day-first');
  });
});

describe('normalizeIsbn', () => {
  it('keeps ISBN-10 (with an X check digit) and ISBN-13 without separators', () => {
    assert.equal(normalizeIsbn('0-8044-2957-x'), '080442957X');
    assert.equal(normalizeIsbn('978 0 306 40615 7'), '9780306406157');
  });

  it('drops anything that is not an ISBN', () => {
    for (const value of ['B00ABC1234', '08044X2957', '12345', '']) {
      assert.equal(normalizeIsbn(value), '', value);
    }
  });
});

describe('splitAuthors', () => {
  it('splits on commas, skipping blanks and keeping suffixes with their author', () => {
    assert.deepEqual(splitAuthors(' A B , , C D, Sr., E F, III '), ['A B', 'C D Sr.', 'E F III']);
    assert.deepEqual(splitAuthors(''), []);
  });

  it('drops academic titles, after a comma or not', () => {
    assert.deepEqual(
      splitAuthors('Bessel van der Kolk, M.D., A B PhD, C D, Esq., E F, Jr., Ph.D.'),
      ['Bessel van der Kolk', 'A B', 'C D', 'E F Jr.'],
    );
  });

  it('keeps a lone academic title as written', () => {
    assert.deepEqual(splitAuthors('PhD'), ['PhD']);
  });

  it('keeps a leading suffix-like part as an author of its own', () => {
    assert.deepEqual(splitAuthors('Jr., A B'), ['Jr.', 'A B']);
  });
});

describe('lastNameFirst', () => {
  it('keeps surname particles and suffixes with the surname', () => {
    assert.equal(lastNameFirst('Ludwig van Beethoven'), 'van Beethoven, Ludwig');
    assert.equal(lastNameFirst('Mary de la Cruz'), 'de la Cruz, Mary');
    assert.equal(lastNameFirst('Martin Luther King Jr.'), 'King Jr., Martin Luther');
    assert.equal(lastNameFirst('John Smith Jr. III'), 'Smith Jr. III, John');
  });

  it('never leaves the first names empty', () => {
    assert.equal(lastNameFirst('Van Morrison'), 'Morrison, Van');
    assert.equal(lastNameFirst('Homer'), '');
    assert.equal(lastNameFirst('Homer Jr.'), '');
    assert.equal(lastNameFirst(''), '');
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
  before(() => mock.timers.enable({ apis: ['Date'], now: NOW }));
  after(() => mock.timers.reset());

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
    assert.equal(row['Date Added'], TODAY);
    assert.equal(row['Date Read'], '');
  });

  it('builds the last-name-first author only for several words', () => {
    assert.equal(
      convertOne({ Authors: '  Ursula K.  Le Guin ' })['Author l-f'],
      'Le Guin, Ursula K.',
    );
    assert.equal(convertOne({ Authors: '  Ursula K.  Le Guin ' })['Author'], 'Ursula K. Le Guin');
    assert.equal(convertOne({ Authors: 'Homer' })['Author l-f'], '');
  });

  it('keeps the first author as the main one and the rest as additional authors', () => {
    const row = convertOne({ Authors: 'Frank Herbert,  Brian Herbert , Kevin J. Anderson' });
    assert.equal(row['Author'], 'Frank Herbert');
    assert.equal(row['Author l-f'], 'Herbert, Frank');
    assert.equal(row['Additional Authors'], 'Brian Herbert, Kevin J. Anderson');
    assert.equal(convertOne({ Authors: 'Homer' })['Additional Authors'], '');
  });

  it('keeps a name suffix after a comma with its author', () => {
    const row = convertOne({ Authors: 'Martin Luther King, Jr., Coretta Scott King' });
    assert.equal(row['Author'], 'Martin Luther King Jr.');
    assert.equal(row['Author l-f'], 'King Jr., Martin Luther');
    assert.equal(row['Additional Authors'], 'Coretta Scott King');
  });

  it('converts dates and uses today when they are missing or unreadable', () => {
    const row = convertOne({
      'Read Status': 'read',
      'Date Added': '2025-01-02',
      'Last Date Read': 'not a date',
    });
    assert.equal(row['Date Added'], '2025/01/02');
    assert.equal(row['Date Read'], TODAY);
  });

  it('leaves Date Read empty for books not on the read shelf', () => {
    const row = convertOne({ 'Read Status': 'to-read', 'Last Date Read': '2025/01/02' });
    assert.equal(row['Date Read'], '');
  });

  it('reads every slash date of a file in the order the file uses', () => {
    const rows = storygraphToGoodreads(
      csv(
        [],
        [
          { 'Read Status': 'read', 'Date Added': '03/04/2026', 'Last Date Read': '03/05/2026' },
          { 'Date Added': '12/31/2025' },
        ],
      ),
    ).data.rows;
    assert.equal(rows[0]['Date Added'], '2026/03/04');
    assert.equal(rows[0]['Date Read'], '2026/03/05');
    assert.equal(rows[1]['Date Added'], '2025/12/31');
  });

  it('puts the ISBN in ISBN or ISBN13 by length and drops other IDs', () => {
    assert.equal(convertOne({ 'ISBN/UID': '0-306-40615-2' })['ISBN'], '0306406152');
    assert.equal(convertOne({ 'ISBN/UID': '080442957x' })['ISBN'], '080442957X');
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

  it('matches a StoryGraph ISBN-13 against a Goodreads ISBN-10 and first author', () => {
    const goodreads = csv(
      ['Title', 'Author', 'ISBN', 'ISBN13'],
      [{ Title: 'Dune', Author: 'Frank Herbert', ISBN: '="0441013597"', ISBN13: '=""' }],
    );
    const storygraph = csv(
      ['Title', 'Authors', 'ISBN/UID'],
      [
        { Title: 'Dune: Deluxe', Authors: 'Someone', 'ISBN/UID': '9780441013593' },
        { Title: 'dune', Authors: 'Frank Herbert, Brian Herbert', 'ISBN/UID': '' },
        { Title: 'Emma', Authors: 'Jane Austen', 'ISBN/UID': '9780141439587' },
      ],
    );
    assert.deepEqual(
      compareLibraries(storygraph, goodreads).rows.map((r) => r['Title']),
      ['Emma'],
    );
  });

  it('matches other IDs, such as StoryGraph UIDs, as they are', () => {
    const existingIds = csv(['Title', 'ISBN/UID'], [{ Title: 'A', 'ISBN/UID': 'sg-uid-1' }]);
    const newIds = csv(
      ['Title', 'ISBN/UID'],
      [
        { Title: 'Renamed A', 'ISBN/UID': 'sg-uid-1' },
        { Title: 'B', 'ISBN/UID': 'sg-uid-2' },
      ],
    );
    assert.deepEqual(
      compareLibraries(newIds, existingIds).rows.map((r) => r['Title']),
      ['B'],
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

  it('matches a suffix written with or without a comma', () => {
    const goodreads = csv(
      ['Title', 'Author'],
      [{ Title: 'Strength to Love', Author: 'Martin Luther King Jr.' }],
    );
    const storygraph = csv(
      ['Title', 'Authors'],
      [{ Title: 'Strength to Love', Authors: 'Martin Luther King, Jr.' }],
    );
    assert.equal(compareLibraries(storygraph, goodreads).rows.length, 0);
  });

  it('ignores academic titles in authors', () => {
    const goodreads = csv(
      ['Title', 'Author'],
      [{ Title: 'Daring Greatly', Author: 'Brené Brown' }],
    );
    const storygraph = csv(
      ['Title', 'Authors'],
      [{ Title: 'Daring Greatly', Authors: 'Brené Brown, PhD' }],
    );
    assert.equal(compareLibraries(storygraph, goodreads).rows.length, 0);
  });

  it('ignores curly quotes and Unicode forms in titles and authors', () => {
    const goodreads = csv(
      ['Title', 'Author'],
      [
        { Title: "Why We Can't Wait", Author: 'Martin Luther King Jr.' },
        { Title: 'Café', Author: 'Ana Pérez' },
      ],
    );
    const storygraph = csv(
      ['Title', 'Authors'],
      [
        { Title: 'Why We Can\u2019t Wait', Authors: 'Martin Luther King, Jr.' },
        { Title: 'Cafe\u0301', Authors: 'Ana Pe\u0301rez' },
      ],
    );
    assert.equal(compareLibraries(storygraph, goodreads).rows.length, 0);
  });

  it('ignores repeated or unusual spaces in titles and authors', () => {
    const goodreads = csv(
      ['Title', 'Author'],
      [{ Title: 'Dune Messiah', Author: 'Frank Herbert' }],
    );
    const storygraph = csv(
      ['Title', 'Authors'],
      [{ Title: 'Dune  Messiah', Authors: 'Frank\u00a0 Herbert' }],
    );
    assert.equal(compareLibraries(storygraph, goodreads).rows.length, 0);
  });

  it('matches untitled books only by ISBN', () => {
    const existingData = csv(
      ['Title', 'Author', 'ISBN13'],
      [{ Title: '', Author: 'Someone', ISBN13: '9780306406157' }],
    );
    const newData = csv(
      ['Title', 'ISBN13'],
      [
        { Title: '', ISBN13: '' },
        { Title: ' ', ISBN13: '9780306406157' },
      ],
    );
    assert.deepEqual(compareLibraries(newData, existingData).rows, [newData.rows[0]]);
  });

  it('matches by title alone when only the new file has no authors', () => {
    const newData = csv(['Title'], [{ Title: 'dune' }, { Title: 'Ulysses' }]);
    const withAuthors = csv(['Title', 'Author'], [{ Title: 'Dune', Author: 'Frank Herbert' }]);
    assert.deepEqual(
      compareLibraries(newData, withAuthors).rows.map((r) => r['Title']),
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

  it('reads both ends of a reading range in Dates Read', () => {
    const ranges = csv(
      ['Title', 'Dates Read'],
      [
        { Title: 'A', 'Dates Read': '2021/12/28-2022/01/03' },
        { Title: 'B', 'Dates Read': '2023-12-30 - 2024-01-02, 2025-05-01' },
        { Title: 'C', 'Dates Read': '30/12/2026-02/01/2027' },
      ],
    );
    assert.deepEqual(
      splitByYear(ranges).map((f) => [f.label, f.data.rows.map((r) => r['Title'])]),
      [
        ['2021', ['A']],
        ['2022', ['A']],
        ['2023', ['B']],
        ['2024', ['B']],
        ['2025', ['B']],
        ['2026', ['C']],
        ['2027', ['C']],
      ],
    );
  });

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

  it('reads the year from any supported date format and from Goodreads Date Read', () => {
    const goodreads = csv(
      ['Title', 'Date Added', 'Date Read'],
      [
        { Title: 'A', 'Date Added': 'August 7, 2024', 'Date Read': '2025/01/02' },
        { Title: 'B', 'Date Added': '07/08/2023', 'Date Read': '' },
        { Title: 'C', 'Date Added': '2022-05-01 10:30', 'Date Read': '' },
      ],
    );
    assert.deepEqual(
      splitByYear(goodreads).map((f) => [f.label, f.data.rows.map((r) => r['Title'])]),
      [
        ['2022', ['C']],
        ['2023', ['B']],
        ['2024', ['A']],
        ['2025', ['A']],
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
