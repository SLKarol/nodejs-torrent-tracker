import type { ScrapeState, TrackerScrapeState } from "../../domain/index.js";
import { SystemClock } from "../../infrastructure/clock/system-clock.js";
import { loadTrackersConfig } from "../../infrastructure/config/load-config.js";
import { PlaywrightTrackerAdapter } from "../../infrastructure/playwright/playwright-tracker-adapter.js";
import {
  JsonStateStore,
  makeRunId,
} from "../../infrastructure/state/json-state-store.js";
import { scrapeTrackerWithState } from "./scrape-tracker.js";

interface ScrapeCliOptions {
  trackerId: string | null;
  days: number;
  headed: boolean;
  maxPages: number | null;
  resume: boolean;
}

function parseScrapeArgs(
  args: string[],
): { ok: true; options: ScrapeCliOptions } | { ok: false; error: string } {
  let trackerId: string | null = null;
  let days = 2;
  let headed = false;
  let maxPages: number | null = null;
  let resume = false;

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
    } else if (arg === "--resume") {
      resume = true;
    }
  }

  return { ok: true, options: { trackerId, days, headed, maxPages, resume } };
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

  const stateStore = new JsonStateStore("state");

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

    // ── State: новый run или resume ─────────────────────────────
    let state: ScrapeState;
    if (options.resume) {
      const latestId = await stateStore.latest();
      if (!latestId) {
        console.error(
          "❌ no state to resume (state/latest.json отсутствует). Запустите без --resume.",
        );
        return 1;
      }
      const loaded = await stateStore.load(latestId);
      if (!loaded) {
        console.error(`❌ state file for runId='${latestId}' не найден`);
        return 1;
      }
      if (loaded.days !== options.days) {
        console.error(
          `❌ days mismatch: state=${loaded.days}, cli=${options.days}`,
        );
        return 1;
      }
      state = loaded;
      console.log(`♻️  resume run ${state.runId} (days=${state.days})`);
    } else {
      const now = clock.now();
      state = {
        runId: makeRunId(now),
        startedAt: now.toISOString(),
        days: options.days,
        perTracker: {},
      };
      await stateStore.save(state);
    }

    // ── Резолвим статус трекера на resume ────────────────────────
    const tState: TrackerScrapeState | undefined = state.perTracker[tracker.id];

    let resumeFromUrl: string | null = null;
    let resumeFromPage = 1;

    if (options.resume && tState) {
      if (tState.status === "done") {
        console.log(
          `⏭️  skip tracker ${tracker.id} (done, ${tState.releases.length} releases)`,
        );
        printReleases(tState.releases);
        return 0;
      }
      if (tState.status === "in_progress" && tState.nextPageUrl) {
        resumeFromUrl = tState.nextPageUrl;
        resumeFromPage = tState.lastPage + 1;
        console.log(
          `▶️  resume tracker ${tracker.id} from page ${resumeFromPage}`,
        );
      } else if (tState.status === "in_progress") {
        // Пагинация завершилась (nextPageUrl === null), но процесс умер
        // до финального "done". Не перекачиваем страницы — помечаем done.
        tState.status = "done";
        tState.nextPageUrl = null;
        await stateStore.save(state);
        console.log(
          `⏭️  skip tracker ${tracker.id} (done, ${tState.releases.length} releases)`,
        );
        printReleases(tState.releases);
        return 0;
      } else if (tState.status === "error") {
        console.log(
          `🔁 retry tracker ${tracker.id} from page 1 (previous error: ${tState.error})`,
        );
        // сбрасываем накопленное, чтобы не смешивать с упавшей попыткой
        tState.releases = [];
        tState.verdicts = [];
        tState.error = null;
        tState.lastPage = 0;
        tState.nextPageUrl = null;
      } else {
        console.log(`▶️  start tracker ${tracker.id} (pending)`);
      }
    } else {
      console.log(`▶️  start tracker ${tracker.id}`);
    }

    // ── SIGINT: короткое сообщение; state уже на диске ──────────
    const onSigint = (): void => {
      console.log(
        `\n🛑 interrupted. State сохранён на каждой странице. Resume: npm start -- scrape --tracker=${tracker.id} --days=${state.days} --resume`,
      );
      process.exit(130);
    };
    process.once("SIGINT", onSigint);

    const adapter = new PlaywrightTrackerAdapter({
      headless: options.headed ? false : null,
    });

    try {
      const result = await scrapeTrackerWithState({
        tracker,
        state,
        stateStore,
        adapter,
        clock,
        resumeFromUrl,
        resumeFromPage,
        log: (line) => console.log(line),
      });

      console.log("───────────────────────────────────────────────");

      const finalState = state.perTracker[tracker.id];
      printReleases(finalState?.releases ?? []);

      if (result.status === "error") {
        console.error(`❌ ${result.error}`);
        return 1;
      }

      console.log(
        `✅ Собрано: ${finalState?.releases.length ?? 0} раздач за ${options.days} дн.`,
      );
      return 0;
    } finally {
      process.removeListener("SIGINT", onSigint);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`❌ ${message}`);
    return 1;
  }
}

function printReleases(
  releases: {
    category: string;
    title: string;
    size: string;
    seeds: number;
    addedAt: string;
    url: string;
  }[],
): void {
  releases.forEach((item, index) => {
    const categoryLabel = item.category ? `[${item.category}] ` : "";
    console.log(
      `${index + 1}. ${categoryLabel}${item.title} | ${item.size} | 🌱 ${item.seeds} | ${item.addedAt}`,
    );
    console.log(`    ${item.url}`);
  });
}
