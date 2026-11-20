export type AgeGroup = "0-5" | "6-11" | "12-17" | "18-29" | "30-59" | "60+";

export function ageDateRange(group: AgeGroup, now = new Date()): { gte?: Date; lt?: Date } {
  const today = new Date(now);
  today.setUTCHours(0, 0, 0, 0);
  const cutoff = (years: number) => {
    const value = new Date(today);
    value.setUTCFullYear(value.getUTCFullYear() - years);
    value.setUTCDate(value.getUTCDate() + 1);
    return value;
  };
  const ranges = { "0-5": [6, 0], "6-11": [12, 6], "12-17": [18, 12], "18-29": [30, 18], "30-59": [60, 30], "60+": [null, 60] } as const;
  const [oldest, youngest] = ranges[group];
  return { ...(oldest ? { gte: cutoff(oldest) } : {}), ...(youngest !== null ? { lt: cutoff(youngest) } : {}) };
}
