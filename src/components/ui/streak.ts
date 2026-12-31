export type StreakUnit = 'day' | 'week';

export function streakLabel(streak: number, unit: StreakUnit): string | undefined {
  return streak > 1 ? `${streak}-${unit} streak` : undefined;
}

export function streakHeadingLabel(title: string, streak: string | undefined): string {
  return streak ? `${title}, ${streak}` : title;
}
