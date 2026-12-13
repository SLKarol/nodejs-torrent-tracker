import { getBrowserContext } from "./browser.js";

async function manualLogin() {
  // Передаем false, чтобы открылось обычное окно браузера
  const context = await getBrowserContext(false);
  const page = await context.newPage();

  // Откройте нужный трекер (или просто перейдите в адресной строке руками)
  await page.goto("https://nnmclub.to/");

  console.log("🌐 Браузер открыт.");
  console.log("👉 Залогиньтесь на всех нужных трекерах, пройдите капчи.");
  console.log("👉 Когда закончите — просто закройте окно браузера.");

  // Скрипт будет висеть и ждать, пока вы сами не закроете браузер крестиком
  await new Promise<void>((resolve) => {
    context.on("close", () => resolve());
  });

  console.log("✅ Сессия успешно сохранена в профиль!");
}

manualLogin();
