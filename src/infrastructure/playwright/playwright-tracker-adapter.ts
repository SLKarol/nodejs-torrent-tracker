import { createHash } from "node:crypto";
import type { Page } from "playwright";
import type {
  ReleaseItem,
  ScrapePageProgress,
  TrackerAdapter,
} from "../../domain/index.js";
import type { TrackerConfig } from "../../domain/models.js";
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
  headless?: boolean;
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

function parseSeeds(text: string): number {
  const digits = text.replace(/[^\d]/g, "");
  if (digits === "") {
    return 0;
  }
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

export class PlaywrightTrackerAdapter implements TrackerAdapter {
  private readonly headless: boolean;
  private readonly channel: BrowserChannel;

  constructor(options: PlaywrightTrackerAdapterOptions = {}) {
    this.headless = options.headless ?? true;
    this.channel = options.channel ?? "chrome";
  }

  async *scrape(
    config: TrackerConfig,
    _sinceISO: string,
    onProgress: (progress: ScrapePageProgress) => void,
  ): AsyncIterable<ReleaseItem> {
    const context = await openPersistentContext(
      config.profileDir,
      this.headless,
      this.channel,
    );

    try {
      const page = context.pages()[0] ?? (await context.newPage());
      await page.goto(config.listUrl, { waitUntil: "domcontentloaded" });

      if (config.authRequired) {
        if (await hasLoginMarker(page)) {
          throw new AuthRequiredError(config.id);
        }
        try {
          await page.waitForSelector(config.selectors.table, {
            timeout: 5_000,
          });
        } catch {
          throw new AuthRequiredError(config.id);
        }
      } else {
        await page.waitForSelector(config.selectors.table, { timeout: 15_000 });
      }

      const rawRows = await page.evaluate(
        ({ selectors }): RawRow[] => {
          const table = document.querySelector(selectors.table);
          if (!table) {
            return [];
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
            if (!titleEl) {
              continue;
            }

            const href = titleEl.getAttribute("href")?.trim() ?? "";
            const title =
              titleEl.textContent?.replace(/\s+/g, " ").trim() ?? "";
            if (!href || !title) {
              continue;
            }

            const categoryEl = selectors.categoryLink
              ? row.querySelector(selectors.categoryLink)
              : null;
            const category =
              categoryEl?.textContent?.replace(/\s+/g, " ").trim() ?? "";

            const cells = Array.from(row.querySelectorAll("td"));
            const size =
              sizeIdx >= 0
                ? (cells[sizeIdx]?.textContent?.replace(/\s+/g, " ").trim() ??
                  "")
                : "";
            const seedsText =
              seedsIdx >= 0
                ? (cells[seedsIdx]?.textContent?.replace(/\s+/g, " ").trim() ??
                  "")
                : "";
            const rawAdded =
              addedIdx >= 0
                ? (cells[addedIdx]?.textContent?.replace(/\s+/g, " ").trim() ??
                  "")
                : "";

            extracted.push({
              title,
              href,
              category,
              size,
              seedsText,
              rawAdded,
            });
          }

          return extracted;
        },
        { selectors: config.selectors },
      );

      const releases: ReleaseItem[] = rawRows.map((row) => {
        const absoluteUrl = new URL(row.href, config.baseUrl).toString();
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

      onProgress({
        page: 1,
        found: releases.length,
        total: releases.length,
      });

      for (const release of releases) {
        yield release;
      }
    } finally {
      await context.close();
    }
  }
}
