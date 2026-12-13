import type { ReleaseItem } from "../../domain/index.js";
import { SystemClock } from "../../infrastructure/clock/system-clock.js";
import { loadTrackersConfig } from "../../infrastructure/config/load-config.js";
import { PlaywrightTrackerAdapter } from "../../infrastructure/playwright/playwright-tracker-adapter.js";

interface ScrapeCliOptions {
  trackerId: string | null;
  days: number;
  headed: boolean;
  pagesProvided: boolean;
}

function parseScrapeArgs(args: string[]): ScrapeCliOptions {
  let trackerId: string | null = null;
  let days = 2;
  let headed = false;
  let pagesProvided = false;

  for (const arg of args) {
    if (arg.startsWith("--tracker=")) {
      trackerId = arg.slice("--tracker=".length).trim() || null;
    } else if (arg.startsWith("--days=")) {
      const parsed = Number.parseInt(arg.slice("--days=".length), 10);
      if (!Number.isNaN(parsed) && parsed >= 0) {
        days = parsed;
      }
    } else if (arg === "--headed") {
      headed = true;
    } else if (arg === "--pages" || arg.startsWith("--pages=")) {
      pagesProvided = true;
    }
  }

  return { trackerId, days, headed, pagesProvided };
}

export async function scrape(args: string[]): Promise<number> {
  const options = parseScrapeArgs(args);

  if (options.pagesProvided) {
    console.warn("⚠️ --pages игнорируется (будет в шаге 4)");
  }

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
    for await (const release of adapter.scrape(tracker, since, () => {
      // Итоговый заголовок печатаем один раз перед списком
    })) {
      items.push(release);
    }

    console.log(`📄 Page 1: ${items.length} releases`);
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
