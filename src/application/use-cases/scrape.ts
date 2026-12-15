import type { ReleaseItem } from "../../domain/index.js";
import { SystemClock } from "../../infrastructure/clock/system-clock.js";
import { loadTrackersConfig } from "../../infrastructure/config/load-config.js";
import { PlaywrightTrackerAdapter } from "../../infrastructure/playwright/playwright-tracker-adapter.js";

interface ScrapeCliOptions {
  trackerId: string | null;
  days: number;
  headed: boolean;
  maxPages: number | null;
}

function parseScrapeArgs(
  args: string[],
): { ok: true; options: ScrapeCliOptions } | { ok: false; error: string } {
  let trackerId: string | null = null;
  let days = 2;
  let headed = false;
  let maxPages: number | null = null;

  for (const arg of args) {
    if (arg.startsWith("--tracker=")) {
      trackerId = arg.slice("--tracker=".length).trim() || null;
    } else if (arg.startsWith("--days=")) {
      const parsed = Number.parseInt(arg.slice("--days=".length), 10);
      if (Number.isNaN(parsed) || parsed < 0) {
        return { ok: false, error: "--days должно быть целым >= 0" };
      }
      days = parsed;
    } else if (arg === "--headed") {
      headed = true;
    } else if (arg.startsWith("--pages=")) {
      const parsed = Number.parseInt(arg.slice("--pages=".length), 10);
      if (Number.isNaN(parsed) || parsed < 1) {
        return { ok: false, error: "--pages должно быть целым >= 1" };
      }
      maxPages = parsed;
    } else if (arg === "--pages") {
      return { ok: false, error: "--pages требует значение: --pages=<N>" };
    }
  }

  return { ok: true, options: { trackerId, days, headed, maxPages } };
}

export async function scrape(args: string[]): Promise<number> {
  const parsed = parseScrapeArgs(args);
  if (parsed.ok === false) {
    console.error(`❌ ${parsed.error}`);
    return 1;
  }
  const options = parsed.options;

  if (!options.trackerId) {
    console.error("❌ Укажите --tracker=<id>");
    return 1;
  }

  try {
    const trackers = await loadTrackersConfig("config/trackers.json");
    const tracker = trackers.find((item) => item.id === options.trackerId);

    if (!tracker) {
      console.error(`❌ Tracker '${options.trackerId}' not found`);
      return 1;
    }

    if (!tracker.enabled) {
      console.warn(
        `⚠️ Tracker '${tracker.id}' disabled in config, but scrape runs anyway`,
      );
    }

    const clock = new SystemClock();
    const { since } = clock.dateContextMoscow(options.days);

    const adapter = new PlaywrightTrackerAdapter({
      headless: !options.headed,
    });

    const items: ReleaseItem[] = [];
    for await (const release of adapter.scrape(
      tracker,
      since,
      (progress) => {
        console.log(
          `📄 Page ${progress.page}: ${progress.found} releases (total: ${progress.total})`,
        );
      },
      { maxPages: options.maxPages ?? undefined },
    )) {
      items.push(release);
    }

    console.log("───────────────────────────────────────────────");

    items.forEach((item, index) => {
      const categoryLabel = item.category ? `[${item.category}] ` : "";
      console.log(
        `${index + 1}. ${categoryLabel}${item.title} | ${item.size} | 🌱 ${item.seeds} | ${item.addedAt}`,
      );
      console.log(`    ${item.url}`);
    });

    console.log(`✅ Собрано: ${items.length} раздач за ${options.days} дн.`);
    return 0;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`❌ ${message}`);
    return 1;
  }
}
