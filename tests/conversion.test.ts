// Run with `npm test` (Node's built-in test runner, which strips the types).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { convertDate, convertRating, storygraphToGoodreads } from '../src/app/conversion.ts';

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
