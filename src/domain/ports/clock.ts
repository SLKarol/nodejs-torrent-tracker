export type MoscowDateContext = {
  since: string;
  until: string;
};

export interface Clock {
  now(): Date;
  todayMoscow(): string;
  dateContextMoscow(days: number): MoscowDateContext;
}
