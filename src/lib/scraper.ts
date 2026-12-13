import { type BrowserContext } from "playwright";
import { parse } from "node-html-parser";
import { NodeHtmlMarkdown } from "node-html-markdown";

export interface ReleaseItem {
  category: string;
  title: string;
  url: string;
  size: string | number;
  seeds: string;
  added: string;
}

// Превращает относительные ссылки (например, viewtopic.php?t=123) в полные URL
function resolveUrl(href: string, baseUrl: string): string {
  try {
    return new URL(href, baseUrl).toString();
  } catch {
    return href;
  }
}

// Компактное извлечение раздач из таблицы (вставляем сюда!)
function extractReleasesCompact(
  fullHtml: string,
  selector: string,
  baseUrl: string,
): ReleaseItem[] {
  const root = parse(fullHtml);
  const table = root.querySelector(selector);
  if (!table) return [];

  const rows = table.querySelectorAll("tbody tr");
  const items: ReleaseItem[] = [];

  for (const row of rows) {
    const titleLink = row.querySelector("a.genmed, a.topictitle");
    if (!titleLink) continue;

    const title = titleLink.text.trim().replace(/\s+/g, " ");
    const rawHref = titleLink.getAttribute("href") || "";
    const url = resolveUrl(rawHref, baseUrl);

    const formLink = row.querySelector("a.gen");
    const category = formLink?.text.trim().replace(/\s+/g, " ") ?? "";

    const cells = row.querySelectorAll("td");
    // Индексы колонок на nnmclub: обычно 5 — размер, 6 — сиды
    const sizeString = cells[4]?.text.trim().replace(/\s+/g, " ") || "—";
    const size = Number.parseInt(sizeString.trim().split(" ")[0], 10);
    const seeds = cells[6]?.text.trim().replace(/\s+/g, " ") || "0";

    const addedString = cells[8]?.text.trim().replace(/\s+/g, " ") || "—";
    const match = addedString.match(/\d{2}-\d{2}-\d{4} \d{2}:\d{2}/);
    let added = "";
    if (match) {
      const dateStr = match[0]; // "11-12-2026 16:43"

      // Парсим дату
      const date = new Date(dateStr);

      // Выводим в JSON-формате
      added = JSON.stringify(date);
    }

    items.push({ category, title, url, size, seeds, added });
  }

  return items;
}

// Извлечение блока пагинации с преобразованием относительных ссылок в полные
function extractPagination(
  fullHtml: string,
  selector: string,
  baseUrl: string,
): string {
  const root = parse(fullHtml);
  const target = root.querySelector(selector);
  if (!target) return "";

  // Превращаем все относительные href в пагинации в абсолютные URL,
  // чтобы агент не ошибался при следующем вызове инструмента
  for (const link of target.querySelectorAll("a")) {
    const href = link.getAttribute("href");
    if (href) {
      link.setAttribute("href", resolveUrl(href, baseUrl));
    }
  }

  return NodeHtmlMarkdown.translate(target.outerHTML, {
    ignore: ["img", "svg", "script", "style", "iframe"],
  });
}

export async function fetchAndCleanPage(
  context: BrowserContext,
  url: string,
  contentSelector: string,
  paginationSelector?: string,
) {
  const page = await context.newPage();
  try {
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 15000 });
    await page.waitForSelector(contentSelector, { timeout: 10000 });

    const finalUrl = page.url();
    const fullHtml = await page.content();

    const releases = extractReleasesCompact(
      fullHtml,
      contentSelector,
      finalUrl,
    );
    const pagination = paginationSelector
      ? extractPagination(fullHtml, paginationSelector, finalUrl)
      : "Селектор пагинации не передан";

    return { releases, pagination };
  } finally {
    await page.close();
  }
}
