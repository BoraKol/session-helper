import { timingSafeEqual } from 'node:crypto';
import { sendAppointmentReminderEmail } from '../../server/email-service.js';
import {
  getCronSecret,
  isDatabaseConfigured,
  isResendConfigured,
} from '../../server/env.js';
import {
  errorResponse,
  jsonResponse,
  logServerError,
} from '../../server/http.js';
import {
  claimReminderDispatch,
  listWorkspacesForReminderCron,
  releaseReminderDispatch,
} from '../../server/repositories.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// 36h window on daily 06:00 UTC (09:00 TRT) run covers all next-day appointments through 21:00 TRT
const REMINDER_WINDOW_HOURS = 36;
const MAX_EMAILS_PER_RUN = 50;

function isAuthorizedCron(request: Request, expectedSecret: string): boolean {
  const auth = request.headers.get('authorization') || '';
  const expected = `Bearer ${expectedSecret}`;
  const a = Buffer.from(auth, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}

function parseBookingDateTimeMs(dateISO: string, startTime: string): number {
  const [y, m, d] = dateISO.split('-').map(Number);
  const [hh, mm] = startTime.split(':').map(Number);
  // Treat clinic times in Europe/Istanbul (UTC+3)
  return Date.UTC(
    y || 2026,
    (m || 1) - 1,
    d || 1,
    (hh || 9) - 3,
    mm || 0,
    0,
    0
  );
}

function formatDateLabelTR(dateISO: string): string {
  const [y, m, d] = dateISO.split('-').map(Number);
  const dt = new Date(Date.UTC(y || 2026, (m || 1) - 1, d || 1, 12, 0, 0));
  return dt.toLocaleDateString('tr-TR', {
    day: '2-digit',
    month: 'long',
    weekday: 'long',
    timeZone: 'Europe/Istanbul',
  });
}

/**
 * 100% Free Automated Unattended 24h Appointment Email Reminder Cron.
 * Triggered daily by Vercel Hobby Cron (or free external cron-job.org) with CRON_SECRET.
 */
export async function GET(request: Request): Promise<Response> {
  const cronSecret = getCronSecret();
  if (!cronSecret) {
    return jsonResponse({
      ok: true,
      skipped: true,
      reason: 'CRON_SECRET_NOT_CONFIGURED',
    });
  }

  if (!isAuthorizedCron(request, cronSecret)) {
    return errorResponse('Yetkisiz cron isteği.', 401, 'UNAUTHORIZED');
  }

  if (!isDatabaseConfigured() || !isResendConfigured()) {
    return jsonResponse({
      ok: true,
      skipped: true,
      reason: !isDatabaseConfigured()
        ? 'DB_NOT_CONFIGURED'
        : 'EMAIL_NOT_CONFIGURED',
    });
  }

  try {
    const nowMs = Date.now();
    // Stay safely inside Vercel Hobby's 10s serverless execution budget
    const deadlineMs = nowMs + 7_500;
    const workspaces = await listWorkspacesForReminderCron(100);
    let sentCount = 0;
    let skippedCount = 0;
    let failedCount = 0;
    let timeBudgetReached = false;

    for (const ws of workspaces) {
      if (sentCount >= MAX_EMAILS_PER_RUN || Date.now() >= deadlineMs) {
        if (Date.now() >= deadlineMs) timeBudgetReached = true;
        break;
      }

      const clinicsById = new Map<string, Record<string, unknown>>();
      for (const clinic of ws.snapshot.clinics ?? []) {
        if (typeof clinic.id === 'string') {
          clinicsById.set(clinic.id, clinic);
        }
      }

      for (const booking of ws.snapshot.bookings ?? []) {
        if (sentCount >= MAX_EMAILS_PER_RUN || Date.now() >= deadlineMs) {
          if (Date.now() >= deadlineMs) timeBudgetReached = true;
          break;
        }

        const id = typeof booking.id === 'string' ? booking.id : '';
        const status = typeof booking.status === 'string' ? booking.status : '';
        const date = typeof booking.date === 'string' ? booking.date : '';
        const startTime =
          typeof booking.startTime === 'string' ? booking.startTime : '';
        const clientEmail =
          typeof booking.localClientEmail === 'string'
            ? booking.localClientEmail.trim().toLowerCase()
            : '';

        if (
          !id ||
          status !== 'Onaylandı' ||
          !date ||
          !startTime ||
          !EMAIL_RE.test(clientEmail)
        ) {
          skippedCount += 1;
          continue;
        }

        const clinicId =
          typeof booking.clinicId === 'string' ? booking.clinicId : '';
        const clinic =
          clinicsById.get(clinicId) ?? ws.snapshot.clinics?.[0] ?? {};

        // Honor clinic's 24h automation toggle & timing window from Şablonlar / SMS Kuyruğu
        const rawTemplates = Array.isArray(clinic.reminderTemplates)
          ? (clinic.reminderTemplates as Array<Record<string, unknown>>)
          : [];
        const tpl24h = rawTemplates.find(
          (t) => t && t.trigger === 'reminder_24h'
        );
        if (tpl24h && tpl24h.enabled === false) {
          skippedCount += 1;
          continue;
        }
        const configuredHours =
          typeof tpl24h?.timingHours === 'number' &&
          Number.isFinite(tpl24h.timingHours) &&
          tpl24h.timingHours >= 1 &&
          tpl24h.timingHours <= 72
            ? tpl24h.timingHours
            : 24;
        const effectiveWindowHours = Math.max(
          REMINDER_WINDOW_HOURS,
          configuredHours + 12
        );

        const appointmentMs = parseBookingDateTimeMs(date, startTime);
        const hoursUntil = (appointmentMs - nowMs) / (1000 * 60 * 60);
        if (hoursUntil <= 0 || hoursUntil > effectiveWindowHours) {
          skippedCount += 1;
          continue;
        }

        // Atomic idempotency claim prevents duplicate emails across retries
        const claimed = await claimReminderDispatch(id, ws.ownerId, 'email');
        if (!claimed) {
          skippedCount += 1;
          continue;
        }

        const businessName =
          typeof clinic.businessName === 'string'
            ? clinic.businessName
            : 'Klinik';
        const practitionerName =
          typeof clinic.practitionerName === 'string'
            ? clinic.practitionerName
            : 'Uzman';

        try {
          const emailRes = await sendAppointmentReminderEmail({
            to: clientEmail,
            businessName,
            practitionerName,
            serviceName:
              typeof booking.serviceName === 'string'
                ? booking.serviceName
                : 'Randevu',
            dateLabel: formatDateLabelTR(date),
            startTime,
            mode: typeof booking.mode === 'string' ? booking.mode : 'Online',
            meetingLink:
              typeof booking.meetingLink === 'string'
                ? booking.meetingLink
                : undefined,
          });
          if (emailRes.sent) {
            sentCount += 1;
          } else {
            failedCount += 1;
            await releaseReminderDispatch(id).catch(() => {});
          }
        } catch (sendErr) {
          failedCount += 1;
          await releaseReminderDispatch(id).catch(() => {});
          logServerError('cron/reminders:send', sendErr);
        }
      }
    }

    return jsonResponse({
      ok: true,
      scannedWorkspaces: workspaces.length,
      sentCount,
      skippedCount,
      failedCount,
      timeBudgetReached,
    });
  } catch (err) {
    logServerError('cron/reminders', err);
    return errorResponse(
      'Otomatik hatırlatma görevi çalıştırılırken hata oluştu.',
      500
    );
  }
}
