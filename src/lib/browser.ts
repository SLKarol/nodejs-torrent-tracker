import { chromium } from "playwright";
import path from "path";

const USER_DATA_DIR = path.resolve("./playwright-profile");

export async function getBrowserContext(headless = true) {
  const args = [
    "--disable-blink-features=AutomationControlled",
    "--no-sandbox",
  ];

  // Вместо стандартного headless: true используем новый безголовый режим самого Chrome
  if (headless) {
    args.push("--headless=new");
  }

  const context = await chromium.launchPersistentContext(USER_DATA_DIR, {
    headless,
    // 1. Используем настоящий установленный Google Chrome вместо встроенного тестового Chromium
    channel: "chrome",
    viewport: { width: 1280, height: 800 },
    // 2. Убираем флаг --enable-automation, который палит Playwright перед Cloudflare
    ignoreDefaultArgs: ["--enable-automation"],
    args,
  });

  // 3. Дополнительно затираем свойство webdriver в JS-окружении страницы
  await context.addInitScript(() => {
    Object.defineProperty(navigator, "webdriver", {
      get: () => undefined,
    });
  });

  return context;
}
