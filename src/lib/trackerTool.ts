import { tool } from "@openai/agents";
import { z } from "zod";
import { type BrowserContext } from "playwright";
import { fetchAndCleanPage, type ReleaseItem } from "./scraper.js";

export function createFetchPageTool(
  context: BrowserContext,
  collectedReleases: ReleaseItem[],
) {
  let pageCount = 0;

  return tool({
    name: "fetch_tracker_page",
    description:
      "Загружает одну страницу трекера, автоматически сохраняет найденные раздачи в итоговый отчёт и возвращает блок пагинации.",
    parameters: z.object({
      url: z.string().url().describe("Полный URL страницы для парсинга"),
      contentSelector: z.string().describe("CSS-селектор блока с раздачами"),
      paginationSelector: z
        .string()
        .optional()
        .describe("CSS-селектор блока со ссылками на страницы (1, 2, След.)"),
    }),
    execute: async ({ url, contentSelector, paginationSelector }) => {
      try {
        const { releases, pagination } = await fetchAndCleanPage(
          context,
          url,
          contentSelector,
          paginationSelector,
        );

        pageCount += 1;
        collectedReleases.push(...releases);

        // Для контроля агенту отдаём только превью первых 3 раздач и пагинацию
        const preview = releases
          .map(
            (r) => `- ${r.title} | ${r.added} | ${r.size} | сидов: ${r.seeds}`,
          )
          .join("\n");

        return [
          `Страница #${pageCount} успешно обработана (${url}).`,
          `Сохранено раздач с этой страницы: ${releases.length} (всего собрано: ${collectedReleases.length}).`,
          `Примеры со страницы:\n${preview}`,
          `\n=== PAGINATION ===\n${pagination}`,
        ].join("\n");
      } catch (err) {
        return `Ошибка загрузки ${url}: ${err instanceof Error ? err.message : String(err)}`;
      }
    },
  });
}
