type PortDescription = {
  name: string;
  file: string;
  description: string;
};

const REGISTERED_PORTS: readonly PortDescription[] = [
  {
    name: "TrackerAdapter",
    file: "src/domain/ports/tracker-adapter.ts",
    description: "Потоковый скрапинг раздач трекера страница за страницей",
  },
  {
    name: "FilterService",
    file: "src/domain/ports/filter-service.ts",
    description: "Потоковая фильтрация раздач батчами через LLM с вердиктами",
  },
  {
    name: "StateStore",
    file: "src/domain/ports/state-store.ts",
    description: "Загрузка, сохранение и поиск последнего состояния запуска",
  },
  {
    name: "ReportBuilder",
    file: "src/domain/ports/report-builder.ts",
    description: "Сборка итогового HTML-отчёта по состоянию запуска",
  },
  {
    name: "ProgressReporter",
    file: "src/domain/ports/progress-reporter.ts",
    description: "Уведомления о старте трекера, страницах, завершении и сводке",
  },
  {
    name: "Clock",
    file: "src/domain/ports/clock.ts",
    description: "Текущее время и расчёт диапазона дат по МСК",
  },
];

export function printPorts(): void {
  for (const port of REGISTERED_PORTS) {
    console.log(`${port.name} (${port.file}) — ${port.description}`);
  }
}
