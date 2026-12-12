import type { BookingRecord, ChatSession } from '../entities';
import type { PractitionerMetrics } from '../ports';

/**
 * Single-pass O(n) practitioner dashboard metrics computation (no intermediate filter arrays).
 */
export function computePractitionerMetrics(
  sessions: ChatSession[],
  bookings: BookingRecord[]
): PractitionerMetrics {
  const takeoverBySession = new Map<string, boolean>();
  let totalSessions = 0;
  let humanTakeoverSessions = 0;

  for (const s of sessions) {
    if (s.consentStatus === 'PURGED') continue;
    totalSessions += 1;
    const isTakeover = Boolean(s.humanTakeover);
    takeoverBySession.set(s.sessionId, isTakeover);
    if (isTakeover) humanTakeoverSessions += 1;
  }

  let activeAppointments = 0;
  let onlineAppointments = 0;
  let inPersonAppointments = 0;
  let autonomousBookings = 0;
  const convertedSessionIds = new Set<string>();

  for (const b of bookings) {
    if (b.status !== 'Onaylandı') continue;
    activeAppointments += 1;
    if (b.mode === 'Online') onlineAppointments += 1;
    else inPersonAppointments += 1;

    if (b.sessionId) {
      convertedSessionIds.add(b.sessionId);
    }
    if (!takeoverBySession.get(b.sessionId)) {
      autonomousBookings += 1;
    }
  }

  const convertedSessions = convertedSessionIds.size;
  const sessionBase = Math.max(totalSessions, convertedSessions);
  const conversionRate =
    sessionBase > 0
      ? Math.min(100, Math.round((convertedSessions / sessionBase) * 100))
      : 0;
  const automationRate =
    activeAppointments > 0
      ? Math.round((autonomousBookings / activeAppointments) * 100)
      : 0;

  return {
    activeAppointments,
    onlineAppointments,
    inPersonAppointments,
    totalSessions,
    sessionBase,
    convertedSessions,
    conversionRate,
    autonomousBookings,
    automationRate,
    humanTakeoverSessions,
  };
}
