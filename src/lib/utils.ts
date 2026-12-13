export function getDateContext(timeZone = "Europe/Moscow") {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });

  const now = new Date();
  const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);

  return {
    today: fmt.format(now),
    yesterday: fmt.format(yesterday),
  };
}
