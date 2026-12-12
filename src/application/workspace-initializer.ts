import type {
  AuditLogEntry,
  ChatSession,
  WorkspaceSnapshot,
} from '@/domain/entities';
import type { ICryptoService } from '@/domain/ports';
import {
  buildGreetingForConfig,
  buildSample24hBookings,
  createPresetClinics,
  maskPhoneForDisplay,
  presetClinicId,
  shortHashRef,
} from '@/domain/services';

export const WORKSPACE_SCHEMA_VERSION = 2;
export const DEMO_SESSION_ID = 'sess-demo-live';

function randomDemoPhone(): string {
  const tail = Math.floor(1000000 + Math.random() * 8999999);
  return `90532${tail}`;
}

export async function createInitialWorkspaceSnapshot(
  ownerId: string,
  crypto: ICryptoService
): Promise<WorkspaceSnapshot> {
  const now = new Date();
  const nowISO = now.toISOString();
  const presets = createPresetClinics();
  const primaryClinic = presets[0];

  const demoPhone = randomDemoPhone();
  const demoHash = await crypto.sha256Hex(`session-helper:${ownerId}:${demoPhone}`);
  const sample = buildSample24hBookings(primaryClinic, now);

  const liveSession: ChatSession = {
    sessionId: DEMO_SESSION_ID,
    clinicId: primaryClinic.id,
    hashedPhone: demoHash,
    displayPhoneMasked: maskPhoneForDisplay(demoPhone),
    localClientName: 'Zeynep Demir',
    consentStatus: 'PENDING_CONSENT',
    humanTakeover: false,
    intakeAnswers: {},
    updatedAt: nowISO,
    messages: [
      {
        id: 'msg-welcome-kvkk',
        sender: 'ai',
        text:
          primaryClinic.greetingMessage || buildGreetingForConfig(primaryClinic),
        timestamp: nowISO,
        kvkkGate: true,
      },
    ],
  };

  const sampleSessions: ChatSession[] = sample.sessions.map((s, idx) => ({
    sessionId: s.sessionId,
    clinicId: primaryClinic.id,
    hashedPhone: s.hashedPhone,
    displayPhoneMasked: s.displayPhoneMasked,
    localClientName: s.localClientName,
    consentStatus: 'CONSENT_GRANTED',
    consentTimestamp: new Date(
      now.getTime() - (idx + 1) * 45 * 60 * 1000
    ).toISOString(),
    humanTakeover: false,
    intakeAnswers: {
      'Görüşme Tercihi': idx === 1 ? 'Yüz yüze' : 'Online',
    },
    lastToolCall: 'create_appointment()',
    updatedAt: new Date(now.getTime() - (idx + 1) * 30 * 60 * 1000).toISOString(),
    messages: [
      {
        id: `seed-m-${idx}-1`,
        sender: 'client',
        text: 'Onaylıyorum. Uygun randevu saatlerini görebilir miyim?',
        timestamp: new Date(
          now.getTime() - (idx + 1) * 44 * 60 * 1000
        ).toISOString(),
      },
      {
        id: `seed-m-${idx}-2`,
        sender: 'ai',
        text: `${sample.bookings[idx]?.date} saat ${sample.bookings[idx]?.startTime} için ${sample.bookings[idx]?.serviceName} randevunuz onaylandı.`,
        timestamp: new Date(
          now.getTime() - (idx + 1) * 35 * 60 * 1000
        ).toISOString(),
      },
    ],
  }));

  const auditLogs: AuditLogEntry[] = [
    {
      id: 'log-init-1',
      timestamp: nowISO,
      eventType: 'KVKK_RIZASI_ISTENDI',
      hashedSessionRef: shortHashRef(demoHash),
      summary: 'Yeni görüşme için gizlilik onayı bekleniyor',
      detail: 'Sohbet başlatılmadan önce danışandan açık onay talep edildi.',
      severity: 'warning',
    },
    {
      id: 'log-init-2',
      timestamp: new Date(now.getTime() - 15 * 60 * 1000).toISOString(),
      eventType: 'TAKVIM_SIFIR_PII',
      hashedSessionRef: shortHashRef(sample.sessions[0].hashedPhone),
      summary: 'Onaylı randevular 24 saatlik hatırlatma kuyruğuna eklendi',
      detail: 'Danışan adları AES-256-GCM ile yerel olarak şifrelendi; telefon numaraları maskelendi.',
      severity: 'success',
    },
  ];

  return {
    version: WORKSPACE_SCHEMA_VERSION,
    ownerId,
    pointers: {
      activeClinicId: presetClinicId('psychology'),
      activeSessionId: DEMO_SESSION_ID,
    },
    clinics: presets,
    sessions: [liveSession, ...sampleSessions],
    bookings: sample.bookings,
    smsReminders: [],
    auditLogs,
    updatedAt: nowISO,
  };
}
