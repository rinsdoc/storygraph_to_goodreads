/**
 * Conversion logic ported from the original Python scripts:
 * storygraph_to_goodreads.py, compare_csv.py, split.py and year_splitter.py.
 */

import type { CsvData, Row } from './csv';

/** Exact headers of the Goodreads import format. */
export const GOODREADS_HEADERS = [
  'Book Id',
  'Title',
  'Author',
  'Author l-f',
  'Additional Authors',
  'ISBN',
  'ISBN13',
  'My Rating',
  'Average Rating',
  'Publisher',
  'Binding',
  'Number of Pages',
  'Year Published',
  'Original Publication Year',
  'Date Read',
  'Date Added',
  'Bookshelves',
  'Bookshelves with positions',
  'Exclusive Shelf',
  'My Review',
  'Spoiler',
  'Private Notes',
  'Read Count',
  'Owned Copies',
];

const MONTHS: Record<string, number> = {
  january: 1,
  february: 2,
  march: 3,
  april: 4,
  may: 5,
  june: 6,
  july: 7,
  august: 8,
  september: 9,
  october: 10,
  november: 11,
  december: 12,
};

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

/** Formats a date as YYYY/MM/DD, or returns '' if it does not exist (e.g. 2026/02/30). */
function formatDate(year: number, month: number, day: number): string {
  if (month < 1 || month > 12 || day < 1) {
    return '';
  }
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (day > daysInMonth) {
    return '';
  }
  return `${year}/${pad(month)}/${pad(day)}`;
}

/** Order of day and month in slash dates such as 03/04/2026. */
export type SlashDateOrder = 'day-first' | 'month-first';

const SLASH_DATE = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/;

/**
 * Decides the order of slash dates for a whole file: month first only when some
 * date makes sense that way alone (03/25/2026) and none only day first (25/03/2026).
 */
export function detectSlashDateOrder(dates: string[]): SlashDateOrder {
  let monthFirstOnly = false;
  for (const date of dates) {
    const m = date.trim().match(SLASH_DATE);
    if (!m) {
      continue;
    }
    const [first, second] = [+m[1], +m[2]];
    if (first > 12 && second <= 12) {
      return 'day-first';
    }
    if (first <= 12 && second > 12) {
      monthFirstOnly = true;
    }
  }
  return monthFirstOnly ? 'month-first' : 'day-first';
}

/**
 * Converts a StoryGraph date to the Goodreads YYYY/MM/DD format, or returns ''
 * when it cannot be read or does not exist. Partial dates (year/month or just
 * the year) become the first day of that month or year. Slash dates follow
 * `order`, unless only the other order makes sense for that date.
 */
export function convertDate(dateStr: string, order: SlashDateOrder = 'day-first'): string {
  const s = dateStr.trim();
  if (!s) {
    return '';
  }

  let m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (m) {
    return formatDate(+m[1], +m[2], +m[3]);
  }

  // StoryGraph may store partial reading dates (year/month or just year).
  m = s.match(/^(\d{4})[-/](\d{1,2})$/);
  if (m) {
    return formatDate(+m[1], +m[2], 1);
  }
  m = s.match(/^(\d{4})$/);
  if (m) {
    return formatDate(+m[1], 1, 1);
  }

  // Day and month order: as `order` says, unless only the other one makes sense.
  m = s.match(SLASH_DATE);
  if (m) {
    const [first, second, year] = [+m[1], +m[2], +m[3]];
    const isMonthFirst =
      order === 'month-first' ? !(first > 12 && second <= 12) : first <= 12 && second > 12;
    return isMonthFirst ? formatDate(year, first, second) : formatDate(year, second, first);
  }

  m = s.match(/^([A-Za-z]+) (\d{1,2}), (\d{4})$/);
  if (m) {
    const month = MONTHS[m[1].toLowerCase()];
    return month ? formatDate(+m[3], month, +m[2]) : '';
  }

  m = s.match(/^([A-Za-z]+) (\d{4})$/);
  if (m) {
    const month = MONTHS[m[1].toLowerCase()];
    return month ? formatDate(+m[2], month, 1) : '';
  }

  return '';
}

/**
 * Converts a StoryGraph star rating to Goodreads. Since October 2026 Goodreads
 * supports half and quarter stars, so by default the rating keeps its quarter
 * steps (`3.75` stays `3.75`), clamped to 0.25-5. With `wholeStars`, it is
 * rounded down to whole stars as before (`3.75` → `3`, but never below 1).
 * Whole ratings are written without decimals (`4`); '0' means unrated.
 */
export function convertRating(ratingStr: string, wholeStars = false): string {
  const rating = parseFloat(ratingStr.trim().split(' ')[0].replace(',', '.'));
  if (!Number.isFinite(rating) || rating <= 0) {
    return '0';
  }
  const capped = Math.min(5, rating);
  if (wholeStars) {
    return String(Math.max(1, Math.trunc(capped)));
  }
  return String(Math.max(0.25, Math.round(capped * 4) / 4));
}

/**
 * Returns a 10-character ISBN (last one may be X) or a 13-digit ISBN with
 * hyphens and spaces removed, or '' when the value is neither (e.g. an ASIN).
 */
export function normalizeIsbn(value: string): string {
  const isbn = value.toUpperCase().replace(/[^0-9X]/g, '');
  return /^\d{9}[\dX]$/.test(isbn) || /^\d{13}$/.test(isbn) ? isbn : '';
}

/** Converts an ISBN-10 to its ISBN-13 form (978 prefix and new check digit). */
function isbn10To13(isbn10: string): string {
  const body = '978' + isbn10.slice(0, 9);
  const sum = [...body].reduce((acc, d, i) => acc + +d * (i % 2 ? 3 : 1), 0);
  return body + ((10 - (sum % 10)) % 10);
}

function todayGoodreads(): string {
  const d = new Date();
  return formatDate(d.getFullYear(), d.getMonth() + 1, d.getDate());
}

/** Goodreads shelf for a StoryGraph read status. */
function shelfFor(readStatus: string): string {
  if (readStatus === 'read') {
    return 'read';
  }
  if (readStatus === 'currently reading' || readStatus === 'currently-reading') {
    return 'currently-reading';
  }
  return 'to-read';
}

/** Generational suffixes, part of the name: "Martin Luther King, Jr." */
const NAME_SUFFIX = /^(?:jr|sr)\.?$|^(?:II|III|IV)$/i;

/** Academic titles, which Goodreads leaves out of the name: "Brené Brown, PhD". */
const ACADEMIC_TITLE = /^(?:esq|m\.?d|ph\.?d)\.?$/i;

/** Surname particles that belong with the surname ("Le Guin", "van Gogh"). */
const SURNAME_PARTICLES = new Set([
  'da',
  'das',
  'de',
  'del',
  'della',
  'der',
  'des',
  'di',
  'do',
  'dos',
  'du',
  'la',
  'le',
  'ten',
  'ter',
  'van',
  'von',
]);

/**
 * Splits a list of authors ("A, B") into names. A suffix such as "Jr." stays
 * with the author before it ("Martin Luther King, Jr." is one author), and
 * academic titles such as "PhD" or "M.D." are dropped, as Goodreads does.
 */
export function splitAuthors(value: string): string[] {
  const authors: string[] = [];
  for (const part of value.split(',')) {
    const words = part.trim().split(/\s+/).filter(Boolean);
    while (words.length > 1 && ACADEMIC_TITLE.test(words[words.length - 1])) {
      words.pop();
    }
    const name = words.join(' ');
    if (!name || (ACADEMIC_TITLE.test(name) && authors.length > 0)) {
      continue;
    }
    if (NAME_SUFFIX.test(name) && authors.length > 0) {
      authors[authors.length - 1] += ` ${name}`;
    } else {
      authors.push(name);
    }
  }
  return authors;
}

/**
 * The "last name, first names" form of an author: the surname is the last
 * word, with any particles before it and any suffix after it ("Le Guin,
 * Ursula K.", "King Jr., Martin Luther"). '' for one-word names.
 */
export function lastNameFirst(author: string): string {
  const words = author.split(/\s+/).filter(Boolean);
  const suffixes: string[] = [];
  while (words.length > 1 && NAME_SUFFIX.test(words[words.length - 1])) {
    suffixes.unshift(words.pop()!);
  }
  if (words.length < 2) {
    return '';
  }
  let start = words.length - 1;
  while (start > 1 && SURNAME_PARTICLES.has(words[start - 1].toLowerCase())) {
    start--;
  }
  const surname = [...words.slice(start), ...suffixes].join(' ');
  return `${surname}, ${words.slice(0, start).join(' ')}`;
}

export interface ConversionResult {
  data: CsvData;
  counts: Record<string, number>;
}

export interface ConversionOptions {
  /** Round ratings down to whole stars instead of keeping half and quarter stars. */
  wholeStars?: boolean;
}

export function storygraphToGoodreads(
  sg: CsvData,
  options: ConversionOptions = {},
): ConversionResult {
  const counts: Record<string, number> = {};
  const fallbackDate = todayGoodreads();
  const dateOrder = detectSlashDateOrder(
    sg.rows.flatMap((row) => [row['Date Added'] ?? '', row['Last Date Read'] ?? '']),
  );

  const rows = sg.rows.map((sgRow) => {
    const gr: Row = Object.fromEntries(GOODREADS_HEADERS.map((h) => [h, '']));

    gr['Title'] = sgRow['Title'] ?? '';
    // StoryGraph lists every author ("A, B"); Goodreads wants the main one apart
    const [author = '', ...additional] = splitAuthors(sgRow['Authors'] ?? '');
    gr['Author'] = author;
    gr['Additional Authors'] = additional.join(', ');
    gr['Author l-f'] = lastNameFirst(author);

    const shelf = shelfFor((sgRow['Read Status'] ?? '').toLowerCase().trim());
    gr['Exclusive Shelf'] = shelf;
    gr['Bookshelves'] = shelf;
    gr['Bookshelves with positions'] = `${shelf} (#1)`;
    counts[shelf] = (counts[shelf] ?? 0) + 1;

    const dateAdded = convertDate(sgRow['Date Added'] ?? '', dateOrder);
    gr['Date Added'] = dateAdded || fallbackDate;
    if (shelf === 'read') {
      const dateRead = convertDate(sgRow['Last Date Read'] ?? '', dateOrder);
      gr['Date Read'] = dateRead || fallbackDate;
    }

    gr['My Rating'] = convertRating(sgRow['Star Rating'] ?? '', options.wholeStars);

    const isbn = normalizeIsbn(sgRow['ISBN/UID'] ?? '');
    if (isbn.length === 13) {
      gr['ISBN13'] = isbn;
    } else if (isbn.length === 10) {
      gr['ISBN'] = isbn;
    }

    gr['Binding'] = sgRow['Format'] ?? '';
    gr['My Review'] = sgRow['Review'] ?? '';

    const readCount = parseFloat(sgRow['Read Count'] ?? '0');
    gr['Read Count'] = Number.isFinite(readCount)
      ? String(Math.max(0, Math.trunc(readCount)))
      : '0';

    const owned = (sgRow['Owned?'] ?? '').toLowerCase();
    gr['Owned Copies'] = ['yes', 'true', 'y', '1'].includes(owned) ? '1' : '0';

    return gr;
  });

  return { data: { headers: GOODREADS_HEADERS, rows }, counts };
}

function findColumn(headers: string[], candidates: string[]): string | null {
  return candidates.find((c) => headers.includes(c)) ?? null;
}

const TITLE_COLS = ['Title', 'title'];
const AUTHOR_COLS = ['Authors', 'Author', 'authors', 'author'];
const ISBN_COLS = ['ISBN/UID', 'ISBN', 'isbn', 'ISBN13', 'isbn13'];

function cleanIsbn(value: string): string {
  return value.trim().replaceAll('-', '').replaceAll('="', '').replaceAll('"', '');
}

/**
 * Keys that identify a book by ISBN, from every ISBN column of the file. An
 * ISBN-10 also yields its ISBN-13, so both forms match each other. Other IDs
 * (StoryGraph UIDs, ASINs) are kept as they are.
 */
function isbnKeys(row: Row, cols: string[]): string[] {
  const keys: string[] = [];
  for (const col of cols) {
    const raw = cleanIsbn(row[col] ?? '');
    if (!raw) {
      continue;
    }
    const isbn = normalizeIsbn(raw);
    if (isbn.length === 10) {
      keys.push(isbn, isbn10To13(isbn));
    } else if (isbn) {
      keys.push(isbn);
    } else {
      keys.push(raw);
    }
  }
  return keys;
}

/**
 * Lower-cased first author: StoryGraph lists every author in `Authors`
 * ("A, B"), while Goodreads keeps only the main one in `Author`.
 */
function mainAuthor(value: string): string {
  return matchKey(splitAuthors(value)[0] ?? '');
}

/**
 * Key to compare titles and authors: lower-cased, in one Unicode form, with
 * curly quotes as straight ones and runs of whitespace as one space.
 */
function matchKey(value: string): string {
  return value
    .normalize('NFC')
    .replaceAll(/[\u2018\u2019]/g, "'")
    .replaceAll(/[\u201c\u201d]/g, '"')
    .trim()
    .replaceAll(/\s+/g, ' ')
    .toLowerCase();
}

/** Sentinel message so the UI can translate this known error. */
export const TITLE_COLUMN_NOT_FOUND = 'TITLE_COLUMN_NOT_FOUND';

interface LibraryColumns {
  title: string;
  author: string | null;
  isbns: string[];
}

/** Columns used to identify a book; throws if the file has no title column. */
function libraryColumns(headers: string[]): LibraryColumns {
  const title = findColumn(headers, TITLE_COLS);
  if (!title) {
    throw new Error(TITLE_COLUMN_NOT_FOUND);
  }
  return {
    title,
    author: findColumn(headers, AUTHOR_COLS),
    isbns: ISBN_COLS.filter((c) => headers.includes(c)),
  };
}

/** Lower-cased title, lower-cased main author ('' if none) and ISBN keys of a book. */
function bookKeys(row: Row, cols: LibraryColumns) {
  return {
    title: matchKey(row[cols.title] ?? ''),
    author: cols.author ? mainAuthor(row[cols.author] ?? '') : '',
    isbns: isbnKeys(row, cols.isbns),
  };
}

/**
 * Returns the books in `newData` that are not in `existingData`: a book is
 * already there when an ISBN matches, or the title and main author do. A title
 * alone is enough when either side has no author for the book; an untitled
 * book only matches by ISBN.
 */
export function compareLibraries(newData: CsvData, existingData: CsvData): CsvData {
  const existingCols = libraryColumns(existingData.headers);
  const newCols = libraryColumns(newData.headers);

  const isbns = new Set<string>();
  const titlesAndAuthors = new Set<string>();
  const titlesWithoutAuthor = new Set<string>();
  const titles = new Set<string>();
  for (const row of existingData.rows) {
    const book = bookKeys(row, existingCols);
    for (const key of book.isbns) {
      isbns.add(key);
    }
    // An untitled book can only match by ISBN
    if (!book.title) {
      continue;
    }
    titles.add(book.title);
    if (book.author) {
      titlesAndAuthors.add(`${book.title}|${book.author}`);
    } else {
      titlesWithoutAuthor.add(book.title);
    }
  }

  const rows = newData.rows.filter((row) => {
    const book = bookKeys(row, newCols);
    if (book.isbns.some((key) => isbns.has(key))) {
      return false;
    }
    if (!book.title) {
      return true;
    }
    if (!book.author) {
      return !titles.has(book.title);
    }
    return (
      !titlesAndAuthors.has(`${book.title}|${book.author}`) && !titlesWithoutAuthor.has(book.title)
    );
  });

  return { headers: newData.headers, rows };
}

export interface SplitFile {
  label: string;
  data: CsvData;
}

export function splitChunks(data: CsvData, chunkSize: number): SplitFile[] {
  const files: SplitFile[] = [];
  for (let i = 0; i < data.rows.length; i += chunkSize) {
    files.push({
      label: String(files.length + 1),
      data: { headers: data.headers, rows: data.rows.slice(i, i + chunkSize) },
    });
  }
  return files;
}

/** Adds `row` to the group `key`, creating the group the first time. */
function addToGroup(groups: Map<string, Row[]>, key: string, row: Row): void {
  const group = groups.get(key);
  if (group) {
    group.push(row);
  } else {
    groups.set(key, [row]);
  }
}

export function splitByStatus(data: CsvData): SplitFile[] {
  const statusCol = findColumn(data.headers, ['Exclusive Shelf', 'Read Status']);
  const groups = new Map<string, Row[]>();
  for (const row of data.rows) {
    const status = (statusCol ? row[statusCol] : '').trim() || 'unknown';
    addToGroup(groups, status, row);
  }
  return [...groups.entries()].map(([status, rows]) => ({
    label: status.toLowerCase().replaceAll(/\s+/g, '-'),
    data: { headers: data.headers, rows },
  }));
}

function extractYears(row: Row): Set<number> {
  const years = new Set<number>();
  const addYear = (dateStr: string) => {
    // convertDate reads every supported format; the prefix covers the rest (e.g. with a time)
    const m = (convertDate(dateStr) || dateStr.trim()).match(/^(\d{4})/);
    if (m) {
      years.add(+m[1]);
    }
  };
  addYear(row['Date Added'] ?? '');
  // A reading may be a range ("2023/12/28-2024/01/03"): the hyphen that starts a new date splits it
  for (const d of (row['Dates Read'] ?? '').split(/,|\s*-\s*(?=\d{4}[-/]|\d{1,2}\/)/)) {
    addYear(d);
  }
  addYear(row['Last Date Read'] ?? '');
  addYear(row['Date Read'] ?? ''); // Goodreads exports
  return years;
}

/**
 * Groups by year (Date Added, Dates Read, Last Date Read or Goodreads' Date Read). Without a
 * filter, a book may appear in several years; with `year`, only in that year.
 */
export function splitByYear(data: CsvData, year?: number): SplitFile[] {
  const groups = new Map<string, Row[]>();
  for (const row of data.rows) {
    const bookYears = extractYears(row);
    let labels: string[];
    if (year !== undefined) {
      if (!bookYears.has(year)) {
        continue;
      }
      labels = [String(year)];
    } else {
      labels = bookYears.size > 0 ? [...bookYears].map(String) : ['unknown'];
    }
    for (const label of labels) {
      addToGroup(groups, label, row);
    }
  }
  return [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([label, rows]) => ({ label, data: { headers: data.headers, rows } }));
}
