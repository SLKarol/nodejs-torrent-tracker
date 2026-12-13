import { type BrowserContext } from "playwright";
import { parse } from "node-html-parser";
import { NodeHtmlMarkdown } from "node-html-markdown";
//! Дубль, удалить
// Вспомогательная функция: вырезает блок по селектору и переводит в чистый Markdown
function extractAsMarkdown(fullHtml: string, selector: string): string {
  const root = parse(fullHtml);
  const target = root.querySelector(selector);
  if (!target) return "";

  // Одна строчка вместо ручной чистки атрибутов
  return NodeHtmlMarkdown.translate(target.outerHTML, {
    ignore: ["img", "svg", "script", "style", "iframe"],
  });
}

// Та самая функция из Шага 1, которая вызывается внутри tool()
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

    const fullHtml = await page.content();

    const content = extractAsMarkdown(fullHtml, contentSelector);
    const pagination = paginationSelector
      ? extractAsMarkdown(fullHtml, paginationSelector)
      : "Селектор пагинации не передан";

    return { content, pagination };
  } finally {
    await page.close();
  }
}
