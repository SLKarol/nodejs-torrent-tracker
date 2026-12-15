import type {
  ReleaseItem,
  ScrapeState,
  TrackerConfig,
  TrackerScrapeState,
  TrackerAdapter,
  StateStore,
  Clock,
} from "../../domain/index.js";

export interface ScrapeTrackerOptions {
  tracker: TrackerConfig;
  state: ScrapeState;
  stateStore: StateStore;
  adapter: TrackerAdapter;
  clock: Clock;
  /** URL следующей страницы при resume (null → с начала) */
  resumeFromUrl: string | null;
  /** Номер страницы для resume (1-based) */
  resumeFromPage: number;
  /** Логгер, чтобы не тащить console вглубь */
  log: (line: string) => void;
}

/**
 * Скрапит один трекер, обновляя state после каждой страницы.
 * Возвращает финальный статус трекера (done | error).
 */
export async function scrapeTrackerWithState(
  opts: ScrapeTrackerOptions,
): Promise<{ status: "done" | "error"; error: string | null }> {
  const {
    tracker,
    state,
    stateStore,
    adapter,
    clock,
    resumeFromUrl,
    resumeFromPage,
    log,
  } = opts;

  const since = clock.dateContextMoscow(state.days).since;

  const tState: TrackerScrapeState = state.perTracker[tracker.id] ?? {
    status: "pending",
    lastPage: 0,
    nextPageUrl: null,
    releases: [],
    verdicts: [],
    error: null,
  };
  state.perTracker[tracker.id] = tState;
  tState.status = "in_progress";
  tState.error = null;
  log(
    `   state: lastPage=${tState.lastPage} releases=${tState.releases.length} next=${tState.nextPageUrl ? "set" : "null"}`,
  );
  // Если resume — поднимаем уже собранное
  const existingIds = new Set(tState.releases.map((r) => r.id));

  const onPageComplete = async (
    pageNo: number,
    releases: ReleaseItem[],
    nextPageUrl: string | null,
  ): Promise<void> => {
    // Мержим без дублей (на resume первые страницы уже в state)
    for (const r of releases) {
      if (!existingIds.has(r.id)) {
        existingIds.add(r.id);
        tState.releases.push(r);
      }
    }
    tState.lastPage = Math.max(tState.lastPage, pageNo);
    tState.nextPageUrl = nextPageUrl;
    tState.status = "in_progress";
    await stateStore.save(state);
  };

  try {
    // Прогоняем adapter, чтобы он сам решал, что делать с onPageComplete;
    // здесь — только один раз на страницу (adapter вызывает колбэк).
    // Потребитель (for await) нам не нужен: релизы уже попали в state.
    for await (const _ of adapter.scrape(
      tracker,
      since,
      (progress) => {
        log(
          `📄 ${tracker.id} page ${progress.page}: ${progress.found} releases (total: ${progress.total})`,
        );
      },
      {
        startUrl: resumeFromUrl ?? undefined,
        startPage: resumeFromPage,
        onPageComplete,
      },
    )) {
      // релизы уже в state — молча дренируем итератор
    }

    // Если сюда дошли — пагинация завершилась естественно (sawOlder или next=null)
    tState.status = "done";
    tState.nextPageUrl = null;
    await stateStore.save(state);
    return { status: "done", error: null };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    tState.status = "error";
    tState.error = message;
    await stateStore.save(state);
    return { status: "error", error: message };
  }
}
