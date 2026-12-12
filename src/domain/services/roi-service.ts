export interface ClinicImpactEstimate {
  dailySessions: number;
  weeklyMissedMessages: number;
  weeklyHoursSaved: number;
  monthlyHoursSaved: number;
  monthlyRecoveredBookings: number;
}

export const ROI_BOUNDS = {
  dailySessions: { min: 3, max: 14, defaultValue: 7 },
  weeklyMissedMessages: { min: 6, max: 50, defaultValue: 18 },
} as const;

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, Math.round(value)));
}

export function calculateClinicImpact(
  rawDailySessions: number,
  rawWeeklyMissedMessages: number
): ClinicImpactEstimate {
  const dailySessions = clamp(
    rawDailySessions,
    ROI_BOUNDS.dailySessions.min,
    ROI_BOUNDS.dailySessions.max
  );
  const weeklyMissedMessages = clamp(
    rawWeeklyMissedMessages,
    ROI_BOUNDS.weeklyMissedMessages.min,
    ROI_BOUNDS.weeklyMissedMessages.max
  );

  const weeklySchedulingThreads = dailySessions * 2.5 + weeklyMissedMessages;
  const weeklyHoursSaved = Number(((weeklySchedulingThreads * 5) / 60).toFixed(1));
  const monthlyHoursSaved = Math.round(weeklyHoursSaved * 4.3);
  const monthlyRecoveredBookings = Math.max(
    1,
    Math.round(weeklyMissedMessages * 4.3 * 0.22)
  );

  return {
    dailySessions,
    weeklyMissedMessages,
    weeklyHoursSaved,
    monthlyHoursSaved,
    monthlyRecoveredBookings,
  };
}

export function computeAnnualSavings(
  monthlyPriceTRY: number,
  annualMonthlyPriceTRY: number
): number {
  const diff = Math.max(0, monthlyPriceTRY - annualMonthlyPriceTRY);
  return Math.round(diff * 12);
}
