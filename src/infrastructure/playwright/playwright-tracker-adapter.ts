import { createHash } from "node:crypto";
import type { Page } from "playwright";
import type {
  ReleaseItem,
  ScrapeOptions,
  ScrapePageProgress,
  TrackerAdapter,
} from "../../domain/index.js";
import type { TrackerConfig } from "../../domain/tracker-config.js";
import {
  openPersistentContext,
  type BrowserChannel,
} from "./browser-context.js";
import { parseMoscowDate } from "./parse-moscow-date.js";

export class AuthRequiredError extends Error {
  constructor(trackerId: string) {
    super(
      `tracker ${trackerId}: требуется авторизация. Запустите npm run siteAuth`,
    );
    this.name = "AuthRequiredError";
  }
}

export interface PlaywrightTrackerAdapterOptions {
  /** Override: true/false — принудительно; null — брать из TrackerConfig.headless */
  headless?: boolean | null;
  channel?: BrowserChannel;
}

interface RawRow {
  title: string;
  href: string;
  category: string;
  size: string;
  seedsText: string;
  rawAdded: string;
}

interface RawPage {
  rows: RawRow[];
  nextHref: string | null;
}

function parseSeeds(text: string): number {
  const digits = text.replace(/[^\d]/g, "");
  if (digits === "") return 0;
  const value = Number.parseInt(digits, 10);
  return Number.isNaN(value) ? 0 : value;
}

function buildReleaseId(trackerId: string, absoluteUrl: string): string {
  return createHash("sha1")
    .update(`${trackerId}\n${absoluteUrl}`)
    .digest("hex")
    .slice(0, 16);
}

async function hasLoginMarker(page: Page): Promise<boolean> {
  const loginLocator = page.locator(
    'form[action*="login"], input[type="password"]',
  );
  return (await loginLocator.count()) > 0;
}

async function waitForListReady(
  page: Page,
  config: TrackerConfig,
): Promise<void> {
  if (config.authRequired) {
    if (await hasLoginMarker(page)) {
      throw new AuthRequiredError(config.id);
    }
    try {
      await page.waitForSelector(config.selectors.table, { timeout: 5_000 });
    } catch {
      throw new AuthRequiredError(config.id);
    }
  } else {
    await page.waitForSelector(config.selectors.table, { timeout: 15_000 });
  }
}

async function extractPage(
  page: Page,
  config: TrackerConfig,
): Promise<RawPage> {
  return page.evaluate(
    ({ selectors }): RawPage => {
      // Ссылка «След.»/«Вперёд»/«→» в контейнере пагинации
      const nextRe = /^\s*(след|вперёд|next|›|»|→|>)/i;

      const table = document.querySelector(selectors.table);
      if (!table) {
        return { rows: [], nextHref: null };
      }

      const rows = Array.from(table.querySelectorAll("tbody tr"));
      const sizeIdx = selectors.sizeColumn - 1;
      const seedsIdx = selectors.seedsColumn - 1;
      const addedIdx = selectors.addedColumn - 1;

      const extracted: RawRow[] = [];
      for (const row of rows) {
        const titleEl = row.querySelector<HTMLAnchorElement>(
          selectors.titleLink,
        );
        if (!titleEl) continue;

        const href = titleEl.getAttribute("href")?.trim() ?? "";
        const title = titleEl.textContent?.replace(/\s+/g, " ").trim() ?? "";
        if (!href || !title) continue;

        const categoryEl = selectors.categoryLink
          ? row.querySelector(selectors.categoryLink)
          : null;
        const category =
          categoryEl?.textContent?.replace(/\s+/g, " ").trim() ?? "";

        const cells = Array.from(row.querySelectorAll("td"));

        // size: ячейка вида "<u>1425013680</u> 1.33 GB" → вытаскиваем "1.33 GB"
        const sizeCell = sizeIdx >= 0 ? cells[sizeIdx] : undefined;
        const sizeRaw =
          sizeCell?.textContent?.replace(/\s+/g, " ").trim() ?? "";
        const sizeMatch = sizeRaw.match(/(\d+(?:[.,]\d+)?\s*[KMGTP]?i?B)/i);
        const size = sizeMatch
          ? sizeMatch[1].replace(",", ".").trim()
          : sizeRaw;

        const seedsText =
          seedsIdx >= 0
            ? (cells[seedsIdx]?.textContent?.replace(/\s+/g, " ").trim() ?? "")
            : "";

        // added: primary — Unix-секунды из <u>, fallback — весь текст ячейки
        const addedCell = addedIdx >= 0 ? cells[addedIdx] : undefined;
        let rawAdded = "";
        if (addedCell) {
          const u = addedCell.querySelector("u");
          const uText = u?.textContent?.trim() ?? "";
          if (/^\d{9,11}$/.test(uText)) {
            rawAdded = uText;
          } else {
            rawAdded = addedCell.textContent?.replace(/\s+/g, " ").trim() ?? "";
          }
        }

        extracted.push({ title, href, category, size, seedsText, rawAdded });
      }

      // Пагинация: ищем в контейнере nextPage <a> с текстом «След.»
      let nextHref: string | null = null;
      if (selectors.nextPage) {
        const container = document.querySelector(selectors.nextPage);
        if (container) {
          const links = Array.from(container.querySelectorAll("a"));
          const nextLink = links.find((a) =>
            nextRe.test((a.textContent ?? "").trim()),
          );
          if (nextLink) {
            nextHref = nextLink.getAttribute("href")?.trim() || null;
          }
        }
      }

      return { rows: extracted, nextHref };
    },
    { selectors: config.selectors },
  );
}

export class PlaywrightTrackerAdapter implements TrackerAdapter {
  private readonly headlessOverride: boolean | null;
  private readonly channel: BrowserChannel;

  constructor(options: PlaywrightTrackerAdapterOptions = {}) {
    this.headlessOverride = options.headless ?? null;
    this.channel = options.channel ?? "chrome";
  }

  async *scrape(
    config: TrackerConfig,
    sinceISO: string,
    onProgress: (progress: ScrapePageProgress) => void,
    options: ScrapeOptions = {},
  ): AsyncIterable<ReleaseItem> {
    const headless = this.headlessOverride ?? config.headless ?? true;

    const context = await openPersistentContext(
      config.profileDir,
      headless,
      this.channel,
    );

    try {
      const page = context.pages()[0] ?? (await context.newPage());

      const sinceMs = Date.parse(sinceISO);
      if (Number.isNaN(sinceMs)) {
        throw new Error(`invalid sinceISO: ${sinceISO}`);
      }

      // maxPages: жёсткий предел поверх maxPagesSafety
      const safetyMax =
        options.maxPages !== undefined
          ? Math.min(options.maxPages, config.maxPagesSafety)
          : config.maxPagesSafety;

      let hitSafetyLimit = false;
      let sawOlder = false;
      let finalNextHref: string | null = null;

      // Resume: стартуем с переданного URL и номера страницы
      let nextUrl: string | null = options.startUrl ?? config.listUrl;
      let pageNo = (options.startPage ?? 1) - 1; // дальше pageNo += 1 → startPage
      let total = 0;

      while (nextUrl !== null) {
        if (pageNo >= safetyMax) {
          hitSafetyLimit = true;
          break;
        }

        // Rate limit между страницами (первый goto — без паузы)
        if (pageNo > (options.startPage ?? 1) - 1) {
          await page.waitForTimeout(config.rateLimit.pageDelayMs);
        }

        await page.goto(nextUrl, { waitUntil: "domcontentloaded" });
        await waitForListReady(page, config);

        pageNo += 1;

        const { rows, nextHref } = await extractPage(page, config);
        const pageUrl = page.url();
        finalNextHref = nextHref;

        if (rows.length === 0) {
          if (pageNo === 1) {
            onProgress({ page: 1, found: 0, total: 0 });
            throw new Error(
              `tracker ${config.id}: страница 1 пуста — проверьте селекторы`,
            );
          }
          onProgress({ page: pageNo, found: 0, total });
          console.warn(
            `⚠️ ${config.id}: страница ${pageNo} пуста, останавливаем пагинацию`,
          );
          // Сообщаем state, что дальше идти некуда
          if (options.onPageComplete) {
            await options.onPageComplete(pageNo, [], null);
          }
          break;
        }

        const releases: ReleaseItem[] = rows.map((row) => {
          const absoluteUrl = new URL(row.href, pageUrl).toString();
          return {
            id: buildReleaseId(config.id, absoluteUrl),
            trackerId: config.id,
            category: row.category,
            title: row.title,
            url: absoluteUrl,
            size: row.size,
            seeds: parseSeeds(row.seedsText),
            addedAt: parseMoscowDate(row.rawAdded),
            rawAdded: row.rawAdded,
          };
        });

        // Стоп-правило: на этой странице встретилась раздача старше since?
        for (const r of releases) {
          if (Date.parse(r.addedAt) < sinceMs) {
            sawOlder = true;
            break;
          }
        }

        total += releases.length;
        onProgress({ page: pageNo, found: releases.length, total });

        // Куда идти дальше (для state и для следующей итерации)
        const resolvedNextUrl: string | null =
          sawOlder || !nextHref ? null : new URL(nextHref, pageUrl).toString();

        // Персистентность: страница полностью обработана → отдаём наружу
        if (options.onPageComplete) {
          await options.onPageComplete(pageNo, releases, resolvedNextUrl);
        }

        for (const r of releases) {
          yield r;
        }

        // Пограничная страница — все строки включили, дальше не идём
        if (sawOlder) break;

        nextUrl = resolvedNextUrl;
      }

      if (hitSafetyLimit) {
        console.warn(
          `⚠️ ${config.id}: достигнут предел страниц (${safetyMax}), пагинация остановлена`,
        );
      } else if (
        !sawOlder &&
        pageNo === 1 &&
        total > 0 &&
        !finalNextHref &&
        (options.startPage ?? 1) === 1
      ) {
        console.warn(
          `⚠️ ${config.id}: пагинация не найдена после страницы 1 — проверьте селектор nextPage`,
        );
      }
    } finally {
      await context.close();
    }
  }
}
