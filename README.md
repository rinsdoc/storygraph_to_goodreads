<div align="center">

# StoryGraph → Goodreads

**Move your book library from StoryGraph to Goodreads, right in your browser.**

### [Open the app](https://rinsdoc.github.io/storygraph_to_goodreads/)

Free · No account · Nothing leaves your computer

**English** · [Español](README.es.md)

</div>

<p align="center">
  <img src="docs/screenshots/en-home.png" alt="Home screen: the four tools listed like the contents of a book, with the headline highlighted in yellow">
</p>

A small web app that turns your [StoryGraph](https://thestorygraph.com) CSV export into a file [Goodreads](https://www.goodreads.com/review/import) can import, plus tools to compare libraries, split large files and sort your library by year.

No account, no install, no server: **every file is processed in your browser and never leaves your computer.**

## How to migrate your library

1. **Export from StoryGraph.** In your StoryGraph account, go to [Manage Data](https://app.thestorygraph.com/user-export) and download the CSV export.
2. **Convert it.** [Open the app](https://rinsdoc.github.io/storygraph_to_goodreads/), choose **Convert**, load the CSV, pick one file or several smaller ones, decide whether to keep half stars, and press _Convert_.
3. **Download the result.** You get `goodreads_import.csv`, or numbered parts if you chose several files.
4. **Import into Goodreads** at [goodreads.com/review/import](https://www.goodreads.com/review/import).

Already migrated once? Next time, run **Compare** with your new StoryGraph export and your current Goodreads export to import only the books you don't have yet.

## The four tools

| Tool        | What it does                                                                                                                                                                                                                                                                  |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Convert** | Turns a StoryGraph export into the Goodreads import format: shelves, dates, ratings, ISBN and reviews included. It can also split the result into smaller files.                                                                                                              |
| **Compare** | Keeps only the books from a new file that are _not_ in your existing library, matching by ISBN (an ISBN-10 matches its ISBN-13), or by title and main author (by title alone when either file has no author for the book). Works with StoryGraph and Goodreads exports alike. |
| **Split**   | Cuts a large CSV into parts of a fixed size, or into one file per reading status (`read`, `to-read`, `currently-reading`…).                                                                                                                                                   |
| **By year** | Creates one file per year of your library, or only the file for the year you choose.                                                                                                                                                                                          |

Each tool works the same way, one screen at a time: pick the file, choose the options, download the result.

## Screenshots

<p align="center">
  <img src="docs/screenshots/en-options.png" alt="Convert step with “Several smaller files” circled in pen and a handwritten margin note">
  <img src="docs/screenshots/en-result-dark.png" alt="Split result in dark mode: 12 files generated, a Download all button and the file list">
</p>

## What gets converted

| StoryGraph column | Goodreads column                             | Notes                                                                                                                                                                                                                                                                                                                |
| ----------------- | -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Title`           | `Title`                                      | As is                                                                                                                                                                                                                                                                                                                |
| `Authors`         | `Author`, `Author l-f`, `Additional Authors` | The first author is the main one and the rest go to _Additional Authors_; a suffix such as `, Jr.` stays with its author, and academic titles such as `PhD` or `M.D.` are left out. The _last name, first names_ form uses the last word as the surname, with particles such as _Le_ or _van_ (`Le Guin, Ursula K.`) |
| `Read Status`     | `Exclusive Shelf`, `Bookshelves`             | `read` and `currently-reading` keep their shelf; anything else goes to `to-read`                                                                                                                                                                                                                                     |
| `Date Added`      | `Date Added`                                 | Today's date if missing or unreadable                                                                                                                                                                                                                                                                                |
| `Last Date Read`  | `Date Read`                                  | Only for books on the `read` shelf; today's date if missing                                                                                                                                                                                                                                                          |
| `Star Rating`     | `My Rating`                                  | Keeps half and quarter stars (`3.75` → `3.75`), which Goodreads supports since October 2026: snapped to the nearest quarter, between 0.25 and 5. Optionally rounded down to whole stars (`3.75` → `3`, never below `1`)                                                                                              |
| `ISBN/UID`        | `ISBN` or `ISBN13`                           | Chosen by length (10 or 13 digits; an ISBN-10 may end in `X`); other IDs, such as ASINs, are left out                                                                                                                                                                                                                |
| `Format`          | `Binding`                                    | As is                                                                                                                                                                                                                                                                                                                |
| `Review`          | `My Review`                                  | As is                                                                                                                                                                                                                                                                                                                |
| `Read Count`      | `Read Count`                                 | Whole, non-negative number                                                                                                                                                                                                                                                                                           |
| `Owned?`          | `Owned Copies`                               | `yes`, `true`, `y` or `1` → `1`; anything else → `0`                                                                                                                                                                                                                                                                 |

Dates are read as `YYYY-MM-DD`, `YYYY/MM/DD`, `DD/MM/YYYY` or `Month D, YYYY`, and written in the `YYYY/MM/DD` format Goodreads expects. Partial dates (`YYYY/MM`, `Month YYYY` or just `YYYY`) become the first day of that month or year. Slash dates are read day first, unless some date in the file only makes sense month first (`03/25/2026`) and none only day first: then the whole file is read month first. Dates that do not exist, such as `2026/13/01`, count as missing.

## Questions

**Are my files uploaded anywhere?**
No. Your files are opened, converted and saved by your own browser: **they are never sent anywhere**. There is no server behind the app, no account and no tracking, and the page doesn't load anything from third parties, not even fonts. Once it has loaded, you could disconnect from the internet and it would keep working.

**Some of my read books show today's date in Goodreads.**
StoryGraph had no read date for them, so the conversion fills in the day you convert to keep them on the `read` shelf with a date. You can edit it in Goodreads afterwards.

**Goodreads has trouble with my large file.**
Split it and import the parts one by one: choose _Several smaller files_ in **Convert**, or use **Split** on a file you already have.

**How do I avoid duplicates when I migrate again?**
Use **Compare** with your new StoryGraph export as the new file and your Goodreads export as your current library. You get a CSV with only the missing books, ready to convert.

**Where does a book go in By year?**
In every year in which it was added or read, so it can appear in more than one file. Books with no dates at all go to `unknown`.

## About this project

I'm not connected to StoryGraph or Goodreads in any way. I built this because I wanted to move my own reading history from one to the other, and their names only appear here to explain what the app does.

---

Want to run it on your own computer or help improve it? See [DEVELOPMENT.md](DEVELOPMENT.md).
