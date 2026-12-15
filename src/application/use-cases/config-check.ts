import type { TrackerConfig } from "../../domain/tracker-config.js";
import type { Preferences } from "../../domain/preferences.js";

export interface ConfigCheckDeps {
  loadTrackers: (path: string) => Promise<TrackerConfig[]>;
  loadPreferences: (path: string) => Promise<Preferences>;
}

const DEFAULT_TRACKERS_PATH = "config/trackers.json";
const DEFAULT_PREFERENCES_PATH = "config/preferences.json";

function formatTable(headers: string[], rows: string[][]): string {
  const widths = headers.map((header, columnIndex) =>
    Math.max(
      header.length,
      ...rows.map((row) => (row[columnIndex] ?? "").length),
    ),
  );
  const renderRow = (cells: string[]): string =>
    cells.map((cell, index) => cell.padEnd(widths[index] ?? 0)).join(" | ");
  const separator = widths.map((width) => "-".repeat(width)).join("-+-");
  return [renderRow(headers), separator, ...rows.map(renderRow)].join("\n");
}

function isSelectorsFilled(tracker: TrackerConfig): boolean {
  const {
    table,
    titleLink,
    categoryLink,
    nextPage,
    sizeColumn,
    seedsColumn,
    addedColumn,
  } = tracker.selectors;
  return (
    table.trim().length > 0 &&
    titleLink.trim().length > 0 &&
    categoryLink.trim().length > 0 &&
    nextPage.trim().length > 0 &&
    sizeColumn >= 1 &&
    seedsColumn >= 1 &&
    addedColumn >= 1
  );
}

export async function configCheck(
  args: string[],
  deps: ConfigCheckDeps,
): Promise<number> {
  const trackersPath = args[0] ?? DEFAULT_TRACKERS_PATH;
  const preferencesPath = args[1] ?? DEFAULT_PREFERENCES_PATH;

  try {
    const [trackers, preferences] = await Promise.all([
      deps.loadTrackers(trackersPath),
      deps.loadPreferences(preferencesPath),
    ]);

    const trackerRows = trackers.map((tracker) => [
      tracker.id,
      tracker.name,
      String(tracker.enabled),
      String(tracker.nsfw),
      String(tracker.authRequired),
      `${tracker.rateLimit.pageDelayMs}/${tracker.rateLimit.trackerDelayMs}/${tracker.rateLimit.coldStartDelayMs}`,
      tracker.model ?? "null",
      tracker.selectors.table.trim().length > 0 ? "✓" : "—",
    ]);

    console.log("Трекеры:");
    console.log(
      formatTable(
        [
          "id",
          "name",
          "enabled",
          "nsfw",
          "auth",
          "rateLimit",
          "model",
          "selectors?",
        ],
        trackerRows,
      ),
    );
    console.log("");

    const prefRows = [
      ["threshold", String(preferences.threshold)],
      ["categories", preferences.categories.join(", ") || "—"],
      ["keywords", preferences.keywords.join(", ") || "—"],
      ["nsfwCategories", preferences.nsfwCategories.join(", ") || "—"],
      ["nsfwModel", preferences.nsfwModel ?? "null"],
    ];

    console.log("Предпочтения:");
    console.log(formatTable(["field", "value"], prefRows));
    console.log("");

    const enabledCount = trackers.filter((item) => item.enabled).length;
    const nsfwCount = trackers.filter((item) => item.nsfw).length;
    const authCount = trackers.filter((item) => item.authRequired).length;
    const readyCount = trackers.filter(
      (item) => item.enabled && isSelectorsFilled(item),
    ).length;

    console.log(
      `Всего трекеров: ${trackers.length} | Включено: ${enabledCount} | NSFW: ${nsfwCount} | Требуют авторизации: ${authCount} | Готовы к запуску (enabled && selectors заполнены): ${readyCount}`,
    );
    console.log("✅ Config OK");
    return 0;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`❌ Config error: ${message}`);
    return 1;
  }
}
