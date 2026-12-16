import type { ScrapeState, TrackerScrapeState } from "../../domain/index.js";
import { SystemClock } from "../../infrastructure/clock/system-clock.js";
import { loadTrackersConfig } from "../../infrastructure/config/load-config.js";
import { PlaywrightTrackerAdapter } from "../../infrastructure/playwright/playwright-tracker-adapter.js";
import {
  JsonStateStore,
  makeRunId,
} from "../../infrastructure/state/json-state-store.js";
import { scrapeTrackerWithState } from "./scrape-tracker.js";

interface FullCliOptions {
  days: number;
  headed: boolean;
  resume: boolean;
}

function parseFullArgs(
  args: string[],
): { ok: true; options: FullCliOptions } | { ok: false; error: string } {
  let days = 2;
  let headed = false;
  let resume = false;

  for (const arg of args) {
    if (arg.startsWith("--days=")) {
      const parsed = Number.parseInt(arg.slice("--days=".length), 10);
      if (Number.isNaN(parsed) || parsed < 0) {
        return { ok: false, error: "--days должно быть целым >= 0" };
      }
      days = parsed;
    } else if (arg === "--headed") {
      headed = true;
    } else if (arg === "--resume") {
      resume = true;
    }
  }
  return { ok: true, options: { days, headed, resume } };
}

export async function runFullCycle(args: string[]): Promise<number> {
  const parsed = parseFullArgs(args);
  if (parsed.ok === false) {
    console.error(`❌ ${parsed.error}`);
    return 1;
  }
  const options = parsed.options;

  const stateStore = new JsonStateStore("state");
  const clock = new SystemClock();

  try {
    const trackers = await loadTrackersConfig("config/trackers.json");
    const enabled = trackers.filter((t) => t.enabled);

    if (enabled.length === 0) {
      console.error("❌ Нет enabled-трекеров в config/trackers.json");
      return 1;
    }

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

    // ── SIGINT: короткое сообщение; state уже на диске ──────────
    const onSigint = (): void => {
      console.log(
        `\n🛑 interrupted. State сохранён на каждой странице. Resume: npm start -- --days=${state.days} --resume`,
      );
      process.exit(130);
    };
    process.once("SIGINT", onSigint);

    // headless: --headed явно форсит false; иначе null → уважаем config.headless (или true по умолчанию)
    const adapter = new PlaywrightTrackerAdapter({
      headless: options.headed ? false : null,
    });

    let errors = 0;
    try {
      for (const tracker of enabled) {
        const tState: TrackerScrapeState | undefined =
          state.perTracker[tracker.id];

        let resumeFromUrl: string | null = null;
        let resumeFromPage = 1;

        if (options.resume && tState) {
          if (tState.status === "done") {
            console.log(
              `⏭️  skip tracker ${tracker.id} (done, ${tState.releases.length} releases)`,
            );
            continue;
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
            continue;
          } else if (tState.status === "error") {
            console.log(
              `🔁 retry tracker ${tracker.id} from page 1 (previous error: ${tState.error})`,
            );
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

        if (result.status === "error") {
          errors += 1;
          console.error(`❌ ${tracker.id}: ${result.error}`);
        }
      }
    } finally {
      process.removeListener("SIGINT", onSigint);
    }

    console.log("───────────────────────────────────────────────");
    const total = Object.values(state.perTracker).reduce(
      (acc, t) => acc + t.releases.length,
      0,
    );
    console.log(
      `✅ Готово. Трекеров: ${enabled.length}, ошибок: ${errors}, раздач: ${total}`,
    );
    console.log(`   state: state/run-${state.runId}.json`);
    return errors > 0 ? 1 : 0;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`❌ ${message}`);
    return 1;
  }
}
