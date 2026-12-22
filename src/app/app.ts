import { DOCUMENT, NgTemplateOutlet, isPlatformBrowser } from '@angular/common';
import {
  Component,
  Injector,
  PLATFORM_ID,
  WritableSignal,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { TranslatePipe, TranslateService, TranslationObject } from '@ngx-translate/core';

import { CsvData, parseCsv, toCsv } from './csv';
import {
  SplitFile,
  TITLE_COLUMN_NOT_FOUND,
  compareLibraries,
  splitByStatus,
  splitByYear,
  splitChunks,
  storygraphToGoodreads,
} from './conversion';
import en from './i18n/en.json';
import es from './i18n/es.json';

/** Available languages; each one has its file in `src/app/i18n/`. */
const TRANSLATIONS = { es, en };

type AppLanguage = keyof typeof TRANSLATIONS;

interface LoadedFile {
  name: string;
  data: CsvData;
}

interface OutputFile {
  name: string;
  csv: string;
  count: number;
}

interface AppError {
  key: string;
  params?: Record<string, string>;
}

type Tool = 'convert' | 'compare' | 'split' | 'year';
type Theme = 'light' | 'dark';
type FileSlot = 'convert' | 'compareNew' | 'compareExisting' | 'split' | 'year';

/** Browser UI colour around the page: --paper in styles.css, also set in index.html. */
const THEME_COLORS: Record<Theme, string> = { light: '#f2f2ee', dark: '#10122a' };

/** Phase that Angular gives to the events it replays after hydration. */
const REPLAYED_EVENT = 101;

/** localStorage key, also read by an inline script of index.html. */
const THEME_KEY = 'theme';

/** Saved theme, or null if there is none or the browser blocks site data. */
function readSavedTheme(): string | null {
  try {
    return localStorage.getItem(THEME_KEY);
  } catch {
    return null;
  }
}

/** Saves the theme, or forgets it with null. Without site data it just lasts for this visit. */
function saveTheme(theme: Theme | null): void {
  try {
    if (theme === null) {
      localStorage.removeItem(THEME_KEY);
    } else {
      localStorage.setItem(THEME_KEY, theme);
    }
  } catch {
    // Nothing to do: the choice still applies to the open page
  }
}

function toTheme(value: string | null): Theme | null {
  return value === 'light' || value === 'dark' ? value : null;
}

function toOutput(name: string, data: CsvData): OutputFile {
  return { name, csv: toCsv(data), count: data.rows.length };
}

/** One output per part, named `<prefix>_<label>.csv`. */
function toOutputs(prefix: string, parts: SplitFile[]): OutputFile[] {
  return parts.map((p) => toOutput(`${prefix}_${p.label}.csv`, p.data));
}

function baseName(fileName: string): string {
  return fileName.replace(/\.csv$/i, '');
}

/** Every tool is a three-step flow: pick the file(s), set the options, get the result. */
const STEP_COUNT = 3;

/**
 * Hand-drawn circles around the chosen option (viewBox 320×70). A real pen never
 * draws the same loop twice, so each new choice takes the next one.
 */
const PEN_CIRCLES = [
  // Clockwise from the top left, closing past the start
  'M40 10 C 120 0, 270 2, 308 22 C 330 36, 296 62, 200 66 C 110 70, 14 62, 8 40 C 2 20, 50 6, 120 5',
  // Anticlockwise from the top right, a little tilted
  'M290 8 C 200 -2, 60 2, 18 20 C -6 34, 30 64, 150 66 C 260 68, 318 52, 312 32 C 306 14, 250 4, 180 6',
  // A looser loop that goes round once more at the top
  'M60 14 C 150 2, 290 4, 310 30 C 324 54, 230 68, 150 64 C 60 62, 4 52, 10 30 C 16 10, 110 2, 200 8 C 250 12, 290 18, 300 26',
];

@Component({
  selector: 'app-root',
  templateUrl: './app.html',
  styleUrl: './app.css',
  imports: [NgTemplateOutlet, TranslatePipe],
})
export class App {
  private readonly translate = inject(TranslateService);
  private readonly injector = inject(Injector);
  private readonly document = inject(DOCUMENT);
  /** False while the home screen is prerendered at build time, without browser APIs. */
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  protected readonly tools: Tool[] = ['convert', 'compare', 'split', 'year'];
  /** Languages with their own page: English at the root, Spanish in es/ (relative to <base>). */
  protected readonly languages: { code: AppLanguage; path: string }[] = [
    { code: 'es', path: 'es/' },
    { code: 'en', path: './' },
  ];

  /** Address of the open page, for the links to its own sections: <base> points to the root. */
  protected readonly pagePath = computed(
    () => this.languages.find((l) => l.code === this.lang())!.path,
  );

  /** Items of the guide below the tools; their texts are `guide.*` in the translations. */
  protected readonly guideSteps = [
    'https://app.thestorygraph.com/user-export',
    null,
    null,
    'https://www.goodreads.com/review/import',
  ];
  protected readonly guideFields = [0, 1, 2, 3, 4];
  protected readonly guideQuestions = [
    null,
    null,
    null,
    null,
    'https://github.com/rinsdoc/storygraph_to_goodreads',
  ];

  protected readonly stepIndexes = Array.from({ length: STEP_COUNT }, (_, i) => i);

  private readonly penTurn = signal(0);
  protected readonly penPath = computed(() => PEN_CIRCLES[this.penTurn() % PEN_CIRCLES.length]);

  /** Null while the home screen is shown. */
  protected readonly tool = signal<Tool | null>(null);
  protected readonly step = signal(0);
  protected readonly error = signal<AppError | null>(null);

  private readonly systemTheme = signal<Theme>('light');
  /** Theme picked against the system's, or null to follow the system. */
  private readonly themeOverride = signal<Theme | null>(null);
  protected readonly theme = computed(() => this.themeOverride() ?? this.systemTheme());
  protected readonly lang = signal<AppLanguage>(this.langFromUrl());

  /** File slot asked for on the current step, or null if the step has no file picker. */
  protected readonly pickerSlot = computed<FileSlot | null>(() => {
    const tool = this.tool();
    if (tool === 'compare') {
      return this.step() === 0 ? 'compareNew' : this.step() === 1 ? 'compareExisting' : null;
    }
    return tool && this.step() === 0 ? tool : null;
  });

  protected readonly pickedFile = computed(() => {
    const slot = this.pickerSlot();
    return slot ? this.fileSlots[slot].file() : null;
  });

  /** Files produced by the current tool, shown on its last step. */
  protected readonly outputs = computed<OutputFile[]>(() => {
    switch (this.tool()) {
      case 'convert':
        return this.convertOutputs();
      case 'compare': {
        const output = this.compareOutput();
        return output ? [output] : [];
      }
      case 'split':
        return this.splitOutputs();
      case 'year':
        return this.yearOutputs();
      default:
        return [];
    }
  });

  /** The big number on the result step. */
  protected readonly resultCount = computed(() => {
    switch (this.tool()) {
      case 'convert':
        return (this.convertCounts() ?? []).reduce((sum, [, n]) => sum + n, 0);
      case 'compare':
        return this.compareOutput()?.count ?? 0;
      default:
        return this.outputs().length;
    }
  });

  /**
   * Furthest step that can be opened from the step index: the options once the
   * first file is in, the result only while one exists. Changing a file or an
   * option clears the result (see clearResult), so a stale one is never offered.
   */
  protected readonly reachableStep = computed(() => {
    const tool = this.tool();
    if (!tool) {
      return 0;
    }
    if (this.outputs().length > 0) {
      return 2;
    }
    const firstSlot = tool === 'compare' ? 'compareNew' : tool;
    return this.fileSlots[firstSlot].file() ? 1 : 0;
  });

  // Convert
  protected readonly convertFile = signal<LoadedFile | null>(null);
  protected readonly convertSplit = signal(false);
  protected readonly convertChunkSize = signal(100);
  protected readonly convertWholeStars = signal(false);
  protected readonly convertCounts = signal<[string, number][] | null>(null);
  protected readonly convertOutputs = signal<OutputFile[]>([]);

  // Compare
  protected readonly compareNewFile = signal<LoadedFile | null>(null);
  protected readonly compareExistingFile = signal<LoadedFile | null>(null);
  protected readonly compareOutput = signal<OutputFile | null>(null);

  // Split
  protected readonly splitFile = signal<LoadedFile | null>(null);
  protected readonly splitMode = signal<'chunks' | 'status'>('chunks');
  protected readonly splitChunkSize = signal(50);
  protected readonly splitOutputs = signal<OutputFile[]>([]);

  // By year
  protected readonly yearFile = signal<LoadedFile | null>(null);
  protected readonly yearFilter = signal('');
  protected readonly yearOutputs = signal<OutputFile[]>([]);

  /** Where each file picker stores its file, which tool it feeds, and whether it moves on. */
  private readonly fileSlots: Record<
    FileSlot,
    { file: WritableSignal<LoadedFile | null>; tool: Tool; advance: boolean }
  > = {
    convert: { file: this.convertFile, tool: 'convert', advance: true },
    compareNew: { file: this.compareNewFile, tool: 'compare', advance: true },
    compareExisting: { file: this.compareExistingFile, tool: 'compare', advance: false },
    split: { file: this.splitFile, tool: 'split', advance: true },
    year: { file: this.yearFile, tool: 'year', advance: true },
  };

  /** Where each chunk size field stores its value. */
  private readonly chunkSizes = {
    convert: this.convertChunkSize,
    split: this.splitChunkSize,
  };

  constructor() {
    for (const [lang, translations] of Object.entries(TRANSLATIONS)) {
      this.translate.setTranslation(lang, translations as TranslationObject);
    }

    if (this.isBrowser) {
      this.followTheme();
      // Back and forward can cross a language switch, since the section links add to the history
      addEventListener('popstate', () => this.lang.set(this.langFromUrl()));
    }

    effect(() => {
      const lang = this.lang();
      this.translate.use(lang);
      this.document.documentElement.lang = lang;
      this.updateMetadata(lang);
    });

    // Declared after the language effect, so the title is already in the new language
    effect(() => {
      this.lang();
      const tool = this.tool();
      this.document.title = tool
        ? this.translate.instant('meta.stepTitle', {
            step: this.translate.instant(`${tool}.steps.${this.step()}.short`),
            tool: this.translate.instant(`tools.${tool}.label`),
          })
        : this.translate.instant('meta.homeTitle');
    });
  }

  /**
   * Keeps the page in the system theme, or in the one picked here. The choice goes in
   * <meta name="color-scheme">, which styles.css turns into the CSS color-scheme.
   */
  private followTheme(): void {
    const systemDark = matchMedia('(prefers-color-scheme: dark)');
    this.systemTheme.set(systemDark.matches ? 'dark' : 'light');
    systemDark.addEventListener('change', (e) =>
      this.systemTheme.set(e.matches ? 'dark' : 'light'),
    );

    this.themeOverride.set(toTheme(readSavedTheme()));
    // Changed from another tab; a null key means that all site data was cleared
    addEventListener('storage', (e) => {
      if (e.key === THEME_KEY || e.key === null) {
        this.themeOverride.set(toTheme(e.newValue));
      }
    });

    effect(() => {
      const override = this.themeOverride();
      this.setMeta('meta[name="color-scheme"]', override ?? 'light dark');
      for (const theme of ['light', 'dark'] as const) {
        this.setMeta(
          `meta[name="theme-color"][media*="${theme}"]`,
          THEME_COLORS[override ?? theme],
        );
      }
    });
  }

  private setMeta(selector: string, content: string): void {
    this.document.querySelector(selector)?.setAttribute('content', content);
  }

  /** Search and link-preview metadata of the page in `lang`; index.html carries the English one. */
  private updateMetadata(lang: AppLanguage): void {
    const pageUrl = (code: AppLanguage) =>
      this.document
        .querySelector(`link[rel="alternate"][hreflang="${code}"]`)
        ?.getAttribute('href') ?? '';
    const url = pageUrl(lang);
    const image = lang === 'en' ? 'og-image.png' : `og-image-${lang}.png`;
    const text = (key: string): string => this.translate.instant(`meta.${key}`);

    this.document.querySelector('link[rel="canonical"]')?.setAttribute('href', url);
    this.setMeta('meta[name="description"]', text('description'));
    this.setMeta('meta[property="og:title"]', text('shareTitle'));
    this.setMeta('meta[property="og:description"]', text('shareDescription'));
    this.setMeta('meta[property="og:url"]', url);
    this.setMeta('meta[property="og:locale"]', lang === 'es' ? 'es_ES' : 'en_US');
    this.setMeta('meta[property="og:image"]', pageUrl('en') + image);
    this.setMeta('meta[property="og:image:alt"]', text('shareImageAlt'));
  }

  /** The address decides the language; index.html sends Spanish readers from the root to es/. */
  private langFromUrl(): AppLanguage {
    return /\/es\/?$/.test(this.document.location.pathname) ? 'es' : 'en';
  }

  /**
   * The language links are real pages, but a plain click switches in place: loading
   * the other page would lose the chosen files. index.html saves the choice.
   */
  protected switchLanguage(event: MouseEvent, lang: AppLanguage): void {
    // A click made before the app started: the browser is already following the link
    if (event.eventPhase === REPLAYED_EVENT) {
      return;
    }
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) {
      return;
    }
    event.preventDefault();
    this.lang.set(lang);
    history.replaceState(history.state, '', (event.currentTarget as HTMLAnchorElement).href);
  }

  /** Switches to the theme not shown now; going back to the system's stops overriding it. */
  protected toggleTheme(): void {
    const target: Theme = this.theme() === 'dark' ? 'light' : 'dark';
    const override = target === this.systemTheme() ? null : target;
    this.themeOverride.set(override);
    saveTheme(override);
  }

  protected openTool(tool: Tool): void {
    this.tool.set(tool);
    this.step.set(0);
    this.error.set(null);
    this.focusHeading();
  }

  protected goHome(): void {
    this.tool.set(null);
    this.error.set(null);
    this.focusHeading();
  }

  protected goToStep(step: number): void {
    this.step.set(step);
    this.error.set(null);
    this.focusHeading();
  }

  /** A new option was picked: the next circle is drawn differently. */
  protected nextPenCircle(event: Event): void {
    // The number field inside the group also fires change; only radios count
    if ((event.target as HTMLInputElement).type === 'radio') {
      this.penTurn.update((turn) => turn + 1);
    }
  }

  /**
   * Each screen replaces the one with the focused control, so focus would fall
   * back to <body>. Moving it to the new heading keeps keyboard users in place
   * and makes screen readers announce the new step. The new screen starts at the top.
   */
  private focusHeading(): void {
    afterNextRender(
      () => {
        document.querySelector<HTMLElement>('main h1')?.focus({ preventScroll: true });
        scrollTo({ top: 0, behavior: 'instant' });
      },
      { injector: this.injector },
    );
  }

  private async readFile(event: Event): Promise<LoadedFile | null> {
    this.error.set(null);
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) {
      return null;
    }
    try {
      const data = parseCsv(await file.text());
      if (data.headers.length === 0) {
        this.error.set({ key: 'errors.emptyFile', params: { name: file.name } });
        return null;
      }
      return { name: file.name, data };
    } catch {
      this.error.set({ key: 'errors.readFile', params: { name: file.name } });
      return null;
    } finally {
      input.value = '';
    }
  }

  protected async onFile(event: Event, slot: FileSlot): Promise<void> {
    const { file, tool, advance } = this.fileSlots[slot];
    file.set(await this.readFile(event));
    this.clearResult(tool);
    // The first step moves on to the options as soon as its file is loaded
    if (advance && file()) {
      this.goToStep(1);
    }
  }

  /**
   * Forgets a tool's result. Called whenever a file or an option it was built
   * from changes, so the result step is only reachable with a matching result.
   */
  protected clearResult(tool: Tool): void {
    switch (tool) {
      case 'convert':
        this.convertCounts.set(null);
        this.convertOutputs.set([]);
        break;
      case 'compare':
        this.compareOutput.set(null);
        break;
      case 'split':
        this.splitOutputs.set([]);
        break;
      case 'year':
        this.yearOutputs.set([]);
        break;
    }
  }

  protected onNumberInput(event: Event, target: 'convert' | 'split'): void {
    const value = Math.max(1, Math.trunc(+(event.target as HTMLInputElement).value || 1));
    this.chunkSizes[target].set(value);
    this.clearResult(target);
  }

  protected onYearFilterInput(event: Event): void {
    this.yearFilter.set((event.target as HTMLInputElement).value.trim());
    this.clearResult('year');
  }

  private setCaughtError(key: string, e: unknown): void {
    if (e instanceof Error && e.message === TITLE_COLUMN_NOT_FOUND) {
      this.error.set({ key: 'errors.titleColumn' });
    } else {
      this.error.set({ key, params: { message: e instanceof Error ? e.message : String(e) } });
    }
  }

  protected runConvert(): void {
    const file = this.convertFile();
    if (!file) {
      return;
    }
    this.error.set(null);
    try {
      const { data, counts } = storygraphToGoodreads(file.data, {
        wholeStars: this.convertWholeStars(),
      });
      this.convertCounts.set(Object.entries(counts));
      if (this.convertSplit() && data.rows.length > this.convertChunkSize()) {
        this.convertOutputs.set(
          toOutputs('goodreads_import', splitChunks(data, this.convertChunkSize())),
        );
      } else {
        this.convertOutputs.set([toOutput('goodreads_import.csv', data)]);
      }
      this.goToStep(2);
    } catch (e) {
      this.setCaughtError('errors.convert', e);
    }
  }

  protected runCompare(): void {
    const newFile = this.compareNewFile();
    const existingFile = this.compareExistingFile();
    if (!newFile || !existingFile) {
      return;
    }
    this.error.set(null);
    try {
      const result = compareLibraries(newFile.data, existingFile.data);
      this.compareOutput.set(toOutput('libros_nuevos.csv', result));
      this.goToStep(2);
    } catch (e) {
      this.setCaughtError('errors.compare', e);
    }
  }

  protected runSplit(): void {
    const file = this.splitFile();
    if (!file) {
      return;
    }
    this.error.set(null);
    const parts =
      this.splitMode() === 'status'
        ? splitByStatus(file.data)
        : splitChunks(file.data, this.splitChunkSize());
    this.splitOutputs.set(toOutputs(baseName(file.name), parts));
    this.goToStep(2);
  }

  protected runYear(): void {
    const file = this.yearFile();
    if (!file) {
      return;
    }
    this.error.set(null);
    const filter = this.yearFilter();
    if (filter && !/^\d{4}$/.test(filter)) {
      this.error.set({ key: 'errors.yearFormat' });
      return;
    }
    const parts = splitByYear(file.data, filter ? +filter : undefined);
    if (parts.length === 0) {
      this.error.set({ key: 'errors.noBooksForYear', params: { year: filter } });
      return;
    }
    this.yearOutputs.set(toOutputs(baseName(file.name), parts));
    this.goToStep(2);
  }

  protected download(file: OutputFile): void {
    const blob = new Blob([file.csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = file.name;
    a.click();
    // Some browsers (Safari) still read the URL after click() returns
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  protected async downloadAll(files: OutputFile[]): Promise<void> {
    for (const file of files) {
      this.download(file);
      // Short pause so the browser doesn't block consecutive downloads
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
  }
}
