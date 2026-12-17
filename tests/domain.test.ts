import assert from 'node:assert/strict';
import test from 'node:test';
import type {
  BookingRecord,
  ChatSession,
  ReminderTemplate,
  SmsReminderRecord,
} from '../src/domain/entities';
import {
  buildBatchIcsContent,
  buildDayTimelineRows,
  buildGoogleCalendarTemplateUrl,
  buildIcsContent,
  buildKvkkConsentMessage,
  buildSample24hBookings,
  buildSms24hMessage,
  buildSmsReminderQueue,
  buildShowcaseSession,
  calculateClinicImpact,
  calculateSmsMetrics,
  computeAnnualSavings,
  computePractitionerMetrics,
  createZeroPiiBooking,
  DEFAULT_CALENDAR_SYNC_SETTINGS,
  detectSensitiveMedicalContent,
  extractIntentFromMessage,
  filterConfirmedUnsyncedBookings,
  formatCountdownTR,
  formatSlotRange,
  formatWorkingDaysLabelTR,
  formatZeroPiiCalendarTitle,
  generateShowcaseReply,
  getAvailableSlots,
  getDefaultReminderTemplates,
  isErasureCommand,
  isExplicitConsent,
  maskPhoneForDisplay,
  normalizeWhatsAppPhone,
  processConciergeMessage,
  renderReminderPreview,
  ROI_BOUNDS,
  sanitizeCalendarSyncSettings,
  sanitizeReminderTemplates,
  SECTOR_TEMPLATES,
  SHOWCASE_PROFILES,
  SHOWCASE_SECTOR_ORDER,
  smsReminderDocId,
  validateBusinessConfig,
  validateIntakeQuestionNonMedical,
  validateReminderTemplate,
  validateSmsMessageBody,
} from '../src/domain/services';

test('privacy: consent gate, erasure commands, and phone masking', () => {
  assert.equal(isExplicitConsent('ONAY'), true);
  assert.equal(isExplicitConsent('1'), true);
  assert.equal(isExplicitConsent('onaylıyorum'), true);
  assert.equal(isExplicitConsent('Merhaba randevu'), false);

  assert.equal(isErasureCommand('IPTAL'), true);
  assert.equal(isErasureCommand('STOP'), true);
  assert.equal(isErasureCommand('verilerimi sil'), true);
  assert.equal(isErasureCommand('Yarın 18:00'), false);

  assert.equal(maskPhoneForDisplay('905324198214'), '+90 532 *** ** 14');
  const kvkkText = buildKvkkConsentMessage('Test Klinik');
  assert.match(kvkkText, /Onaylıyorum/);
  assert.match(kvkkText, /Verilerimi sil/);
});

test('privacy: non-medical guardrail catches health/diagnosis details', () => {
  const med = detectSensitiveMedicalContent(
    'Panik atak ve depresyon için antidepresan ilaç kullanıyorum'
  );
  assert.equal(med.detected, true);
  assert.ok(med.matchedTerms.length >= 2);

  const safe = detectSensitiveMedicalContent(
    'Yarın akşam 18:30 için online ön görüşme rica ediyorum'
  );
  assert.equal(safe.detected, false);

  const badQuestion = validateIntakeQuestionNonMedical(
    'Kullandığınız ilaç ve tanı nedir?'
  );
  assert.equal(badQuestion.valid, false);
});

test('privacy: Zero-PII calendar title and intent extraction', () => {
  const title = formatZeroPiiCalendarTitle(
    'RNV-4821',
    'Online Ön Görüşme',
    'Online'
  );
  assert.equal(title, 'Online Ön Görüşme (Online) · İsim Gizli');
  assert.equal(title.includes('RNV-'), false);

  const extracted = extractIntentFromMessage(
    '[INTENT:ONLINE_ON_GORUSME] Merhaba saatleriniz nedir?'
  );
  assert.equal(extracted.intentCode, 'ONLINE_ON_GORUSME');
  assert.equal(extracted.cleanText, 'Merhaba saatleriniz nedir?');

  const natural = extractIntentFromMessage(
    'Merhaba, klinikteki QR koddan yazıyorum.'
  );
  assert.equal(natural.intentCode, 'KLINIK_QR_YUZ_YUZE');
});

test('scheduling & ics: slot calculation, booking creation, batch .ics, and free Google Calendar URL', () => {
  const config = SECTOR_TEMPLATES.dietitian;
  const service = config.services[0];
  const date = '2026-12-15';

  const initialSlots = getAvailableSlots({
    config,
    date,
    durationMinutes: service.durationMinutes,
    existingBookings: [],
    afterTime: '18:00',
  });
  assert.ok(initialSlots.length > 0);
  assert.ok(initialSlots.every((s) => s.startTime >= '18:00'));

  const chosen = initialSlots[0];
  const booking = createZeroPiiBooking({
    config,
    service,
    mode: 'Online',
    date,
    startTime: chosen.startTime,
    sessionId: 'sess-1',
    hashedPhone: 'a'.repeat(64),
    localClientName: 'Elif Kaya',
    intakeAnswers: { Tercih: 'Online' },
  });

  assert.match(booking.bookingCode, /^RNV-\d{4}$/);
  assert.equal(booking.zeroPiiCalendarTitle.includes('Elif'), false);
  assert.ok(booking.meetingLink?.startsWith('https://meet.google.com/'));

  const afterSlots = getAvailableSlots({
    config,
    date,
    durationMinutes: service.durationMinutes,
    existingBookings: [booking],
    afterTime: '18:00',
  });
  assert.equal(
    afterSlots.some((s) => s.startTime === chosen.startTime),
    false
  );

  const ics = buildIcsContent(booking, config.businessName);
  assert.match(ics, /BEGIN:VCALENDAR/);
  assert.match(ics, /SUMMARY:Online Diyet Ön Görüşmesi \(Online\) · İsim Gizli/);
  assert.equal(ics.includes('Elif Kaya'), false);

  const batchIcs = buildBatchIcsContent([booking], config.businessName);
  assert.match(batchIcs, /BEGIN:VEVENT/);
  assert.equal(batchIcs.includes('Elif Kaya'), false);

  const gcalUrl = buildGoogleCalendarTemplateUrl(booking, config.businessName);
  assert.ok(gcalUrl.startsWith('https://calendar.google.com/calendar/render?'));
  assert.equal(gcalUrl.includes('Elif'), false);
});

test('concierge: full Turkish Chain-of-Responsibility flow (consent, medical guard, booking, erasure)', () => {
  const config = SECTOR_TEMPLATES.psychology;
  const baseSession: ChatSession = {
    sessionId: 'sess-test',
    hashedPhone: 'f'.repeat(64),
    displayPhoneMasked: '+90 532 *** ** 11',
    localClientName: 'Yeni Danışan',
    consentStatus: 'PENDING_CONSENT',
    humanTakeover: false,
    messages: [],
    intakeAnswers: {},
    updatedAt: '2026-12-12T10:00:00.000Z',
  };

  // 1. Blocked before consent
  const blocked = processConciergeMessage({
    config,
    session: baseSession,
    bookings: [],
    text: 'Yarın akşam 18:15 uygun mu?',
    nowISO: '2026-12-12T10:01:00.000Z',
  });
  assert.equal(blocked.sessionPatch.consentStatus, undefined);
  assert.equal(blocked.newMessages[1]?.kvkkGate, true);

  // 2. Grant explicit consent
  const consented = processConciergeMessage({
    config,
    session: baseSession,
    bookings: [],
    text: 'Onaylıyorum',
    nowISO: '2026-12-12T10:02:00.000Z',
  });
  assert.equal(consented.sessionPatch.consentStatus, 'CONSENT_GRANTED');

  const grantedSession: ChatSession = {
    ...baseSession,
    consentStatus: 'CONSENT_GRANTED',
  };

  // 3. Medical boundary guardrail blocks health disclosure
  const med = processConciergeMessage({
    config,
    session: grantedSession,
    bookings: [],
    text: 'Panik atak ve depresyon için antidepresan kullanıyorum',
    nowISO: '2026-12-12T10:03:00.000Z',
  });
  assert.equal(med.newMessages[1]?.medicalGuardrail, true);
  assert.equal(med.createdBooking, undefined);

  // 4. Evening availability lookup
  const avail = processConciergeMessage({
    config,
    session: grantedSession,
    bookings: [],
    text: 'Yarın akşam 18:00 sonrası online ön görüşme için yer var mı? Adım Zeynep Demir.',
    nowISO: '2026-12-12T10:04:00.000Z',
  });
  assert.equal(avail.sessionPatch.localClientName, 'Zeynep Demir');
  assert.match(avail.newMessages[1]?.text ?? '', /\d{2}:\d{2}/);

  // 5. Exact slot confirmation creates Zero-PII booking
  const booked = processConciergeMessage({
    config,
    session: { ...grantedSession, localClientName: 'Zeynep Demir' },
    bookings: [],
    text: 'Yarın 18:30 uygun, onaylıyorum.',
    nowISO: '2026-12-12T10:05:00.000Z',
  });
  assert.ok(booked.createdBooking);
  assert.equal(booked.createdBooking?.startTime, '18:30');
  assert.equal(booked.createdBooking?.localClientName, 'Zeynep Demir');
  assert.equal(booked.createdBooking?.zeroPiiCalendarTitle.includes('Zeynep'), false);

  // 6. Human takeover pauses assistant
  const paused = processConciergeMessage({
    config,
    session: { ...grantedSession, humanTakeover: true },
    bookings: [],
    text: 'Bir sorum var',
    nowISO: '2026-12-12T10:06:00.000Z',
  });
  assert.equal(paused.newMessages.length, 1); // Only client message recorded

  // 7. Right-to-Erasure immediately sets purged flag
  const erased = processConciergeMessage({
    config,
    session: grantedSession,
    bookings: [],
    text: 'Verilerimi sil',
    nowISO: '2026-12-12T10:07:00.000Z',
  });
  assert.equal(erased.purged, true);
});

test('roi: clamping, slot range, and annual savings', () => {
  const low = calculateClinicImpact(0, -10);
  assert.equal(low.dailySessions, ROI_BOUNDS.dailySessions.min);
  assert.equal(low.weeklyMissedMessages, ROI_BOUNDS.weeklyMissedMessages.min);

  const mid = calculateClinicImpact(7, 18);
  assert.equal(mid.weeklyHoursSaved, 3);
  assert.equal(mid.monthlyHoursSaved, 13);
  assert.equal(mid.monthlyRecoveredBookings, 17);

  assert.equal(formatSlotRange('18:15', 20), '18:15–18:35');
  assert.equal(formatSlotRange('18:15', 50), '18:15–19:05');
  assert.equal(computeAnnualSavings(1490, 1190), 3600);
  assert.equal(computeAnnualSavings(500, 600), 0);
});

test('showcase: 4 sector profiles and deterministic replies', () => {
  assert.deepEqual(SHOWCASE_SECTOR_ORDER, [
    'dental',
    'psychology',
    'dietitian',
    'physiotherapy',
  ]);
  for (const id of SHOWCASE_SECTOR_ORDER) {
    const profile = SHOWCASE_PROFILES[id];
    assert.ok(profile.scriptedMessages.length >= 8);
    const session = buildShowcaseSession(profile, profile.scriptedMessages);
    assert.equal(session.consentStatus, 'CONSENT_GRANTED');
  }
  const confirm = generateShowcaseReply(SHOWCASE_PROFILES.dental, 'Salı 10:00');
  assert.equal(confirm.bookingSummary?.slotLabel, 'Salı · 10:00');
});

test('metrics: single-pass deduplicated conversion rate and automation share', () => {
  const empty = computePractitionerMetrics([], []);
  assert.equal(empty.activeAppointments, 0);
  assert.equal(empty.conversionRate, 0);

  const sessions: ChatSession[] = [
    {
      sessionId: 's1',
      hashedPhone: 'h1',
      displayPhoneMasked: '+90 5** 01',
      localClientName: 'Zeynep',
      consentStatus: 'CONSENT_GRANTED',
      humanTakeover: false,
      messages: [],
      intakeAnswers: {},
      updatedAt: '2026-12-12T00:00:00.000Z',
    },
    {
      sessionId: 's2',
      hashedPhone: 'h2',
      displayPhoneMasked: '+90 5** 02',
      localClientName: 'Kerem',
      consentStatus: 'CONSENT_GRANTED',
      humanTakeover: true,
      messages: [],
      intakeAnswers: {},
      updatedAt: '2026-12-12T00:00:00.000Z',
    },
    {
      sessionId: 's3',
      hashedPhone: 'h3',
      displayPhoneMasked: '+90 5** 03',
      localClientName: 'Elif',
      consentStatus: 'PENDING_CONSENT',
      humanTakeover: false,
      messages: [],
      intakeAnswers: {},
      updatedAt: '2026-12-12T00:00:00.000Z',
    },
    {
      sessionId: 's4',
      hashedPhone: 'h4',
      displayPhoneMasked: '+90 5** 04',
      localClientName: 'Silindi',
      consentStatus: 'PURGED',
      humanTakeover: false,
      messages: [],
      intakeAnswers: {},
      updatedAt: '2026-12-12T00:00:00.000Z',
    },
  ];

  const bookings: BookingRecord[] = [
    {
      id: 'b1',
      bookingCode: 'RNV-1001',
      sessionId: 's1',
      hashedPhone: 'h1',
      localClientName: 'Zeynep',
      serviceId: 'srv1',
      serviceName: 'Online Ön Görüşme',
      mode: 'Online',
      date: '2026-12-15',
      startTime: '18:15',
      endTime: '18:35',
      durationMinutes: 20,
      status: 'Onaylandı',
      zeroPiiCalendarTitle: 'Online Ön Görüşme (Online) · İsim Gizli',
      calendarProvider: 'Yerel Takvim (.ics)',
      intakeAnswers: {},
      createdAt: '2026-12-12T00:00:00.000Z',
    },
    {
      id: 'b2',
      bookingCode: 'RNV-1002',
      sessionId: 's1',
      hashedPhone: 'h1',
      localClientName: 'Zeynep',
      serviceId: 'srv2',
      serviceName: 'Bireysel Seans',
      mode: 'Yüz Yüze',
      date: '2026-12-16',
      startTime: '14:00',
      endTime: '14:50',
      durationMinutes: 50,
      status: 'Onaylandı',
      zeroPiiCalendarTitle: 'Bireysel Seans (Yüz Yüze) · İsim Gizli',
      calendarProvider: 'Yerel Takvim (.ics)',
      intakeAnswers: {},
      createdAt: '2026-12-12T00:00:00.000Z',
    },
    {
      id: 'b3',
      bookingCode: 'RNV-1003',
      sessionId: 's2',
      hashedPhone: 'h2',
      localClientName: 'Kerem',
      serviceId: 'srv1',
      serviceName: 'Online Ön Görüşme',
      mode: 'Online',
      date: '2026-12-16',
      startTime: '16:00',
      endTime: '16:20',
      durationMinutes: 20,
      status: 'Onaylandı',
      zeroPiiCalendarTitle: 'Online Ön Görüşme (Online) · İsim Gizli',
      calendarProvider: 'Yerel Takvim (.ics)',
      intakeAnswers: {},
      createdAt: '2026-12-12T00:00:00.000Z',
    },
  ];

  const stats = computePractitionerMetrics(sessions, bookings);
  assert.equal(stats.activeAppointments, 3);
  assert.equal(stats.totalSessions, 3);
  assert.equal(stats.convertedSessions, 2);
  assert.equal(stats.conversionRate, 67);
  assert.equal(stats.automationRate, 67);
  assert.equal(stats.humanTakeoverSessions, 1);
});

test('reminders, calendar-sync, and sms-queue: validation, GSM-7/UCS-2, and stage ordering', () => {
  const defaults = getDefaultReminderTemplates({
    sector: 'psychology',
    businessName: 'Denge Danışmanlık',
    practitionerName: 'Psk. Selin Aydın',
  });
  assert.equal(defaults.length, 4);
  for (const tpl of defaults) {
    assert.equal(validateReminderTemplate(tpl).valid, true);
  }

  const preview = renderReminderPreview(defaults[1].body, {
    businessName: 'Denge Danışmanlık',
    practitionerName: 'Psk. Selin Aydın',
    serviceName: 'Online Ön Görüşme',
    dateLabel: '15 Aralık Salı',
    timeLabel: '18:15',
    mode: 'Online',
    meetingLink: 'https://meet.google.com/denge-seans',
  });
  assert.match(preview, /Denge Danışmanlık/);

  const badTpl: ReminderTemplate = {
    ...defaults[0],
    body: 'Merhaba, antidepresan ilaç dozunuzu paylaşır mısınız?',
  };
  assert.equal(validateReminderTemplate(badTpl).valid, false);
  assert.equal(sanitizeReminderTemplates(undefined, defaults).length, 4);

  const calDefaults = sanitizeCalendarSyncSettings(undefined);
  assert.deepEqual(calDefaults, DEFAULT_CALENDAR_SYNC_SETTINGS);

  const gsm = calculateSmsMetrics('Merhaba randevunuz yarin 18:00 saatindedir.');
  assert.equal(gsm.encoding, 'GSM-7');
  assert.equal(gsm.segmentCount, 1);

  const ucs2 = calculateSmsMetrics('İ'.repeat(140));
  assert.equal(ucs2.encoding, 'UCS-2');
  assert.equal(ucs2.segmentCount, 3);

  const fixedNow = new Date(2026, 11, 12, 12, 0, 0, 0);
  const { bookings, sessions } = buildSample24hBookings(
    SECTOR_TEMPLATES.psychology,
    fixedNow
  );
  const persisted: SmsReminderRecord[] = [
    {
      id: smsReminderDocId(bookings[1].id),
      clinicId: 'preset-psychology',
      bookingId: bookings[1].id,
      bookingCode: bookings[1].bookingCode,
      sessionId: bookings[1].sessionId,
      recipientMasked: sessions[1].displayPhoneMasked,
      localClientName: bookings[1].localClientName,
      serviceName: bookings[1].serviceName,
      appointmentDate: bookings[1].date,
      appointmentTime: bookings[1].startTime,
      scheduledFor: fixedNow.toISOString(),
      messageBody: buildSms24hMessage(bookings[1], SECTOR_TEMPLATES.psychology),
      segmentCount: 3,
      status: 'dispatched',
      dispatchMode: 'manual',
      dispatchedAt: fixedNow.toISOString(),
      createdAt: fixedNow.toISOString(),
      updatedAt: fixedNow.toISOString(),
    },
  ];

  const { items, summary } = buildSmsReminderQueue({
    bookings,
    sessions,
    config: SECTOR_TEMPLATES.psychology,
    persistedReminders: persisted,
    now: fixedNow,
  });

  assert.equal(items.length, 3);
  assert.equal(summary.dueNowCount, 1);
  assert.equal(summary.upcomingCount, 1);
  assert.equal(summary.dispatchedCount, 1);
  assert.match(formatCountdownTR(18), /18 sa kaldı/);
  assert.equal(validateSmsMessageBody(items[0].messageBody).valid, true);
  assert.equal(
    validateSmsMessageBody('Merhaba antidepresan dozunuz nedir?').valid,
    false
  );

  const unsynced = filterConfirmedUnsyncedBookings(bookings);
  assert.equal(unsynced.length, 3);
});

test('qr & scheduling regression: Turkish phone normalization, real Meet launcher, and custom working hours', () => {
  assert.equal(normalizeWhatsAppPhone('0532 123 45 67'), '905321234567');
  assert.equal(normalizeWhatsAppPhone('5321234567'), '905321234567');
  assert.equal(normalizeWhatsAppPhone('+90 532 123 45 67'), '905321234567');
  assert.equal(normalizeWhatsAppPhone('00905321234567'), '905321234567');
  assert.equal(normalizeWhatsAppPhone('123', '905321004500'), '905321004500');

  const morningOnlyClinic = {
    ...SECTOR_TEMPLATES.psychology,
    workStart: '08:00',
    workEnd: '12:00',
  };
  const morningRows = buildDayTimelineRows({
    config: morningOnlyClinic,
    bookings: [],
    dateISO: '2026-12-16',
    maxRows: 6,
  });
  assert.ok(morningRows.length >= 4, 'Morning-only clinic should render slots across 08:00-12:00');
  assert.ok(morningRows.every((r) => r.startTime >= '08:00' && r.endTime <= '12:00'));

  const onlineBooking = createZeroPiiBooking({
    config: morningOnlyClinic,
    service: morningOnlyClinic.services[0],
    mode: 'Online',
    date: '2026-12-16',
    startTime: '09:00',
    sessionId: 'sess-morning',
    hashedPhone: 'b'.repeat(64),
    localClientName: 'Can Kaya',
    localClientPhone: '05321234567',
    intakeAnswers: {},
  });
  assert.equal(onlineBooking.meetingLink, 'https://meet.google.com/new');

  // Public/manual booking without a ChatSession must still mask localClientPhone in SMS queue
  const queueWithoutSession = buildSmsReminderQueue({
    bookings: [onlineBooking],
    sessions: [],
    config: morningOnlyClinic,
    persistedReminders: [],
    now: new Date(2026, 11, 15, 12, 0, 0),
  });
  assert.equal(queueWithoutSession.items.length, 1);
  assert.equal(queueWithoutSession.items[0].recipientMasked, '+90 532 *** ** 67');
});

test('concierge workflow regressions: working hours, partial overlap+buffer, and Turkish weekday parsing', () => {
  const config = SECTOR_TEMPLATES.psychology; // workStart 09:30, workEnd 20:30, buffer 15
  // Base date: 2026-12-12 is Saturday (getDay() === 6)
  const nowISO = '2026-12-12T10:00:00.000Z';
  const session: ChatSession = {
    sessionId: 'sess-reg',
    hashedPhone: 'c'.repeat(64),
    displayPhoneMasked: '+90 532 *** ** 00',
    localClientName: 'Ali Demir',
    consentStatus: 'CONSENT_GRANTED',
    humanTakeover: false,
    messages: [],
    intakeAnswers: {},
    updatedAt: nowISO,
  };

  // 1. Out-of-working-hours booking ("03:00") must be rejected
  const outOfHours = processConciergeMessage({
    config,
    session,
    bookings: [],
    text: 'Yarın 03:00 için randevu alayım',
    nowISO,
  });
  assert.equal(outOfHours.createdBooking, undefined);
  assert.match(outOfHours.newMessages.at(-1)?.text ?? '', /09:30/);

  // 2. Partial overlap inside an existing 10:00-10:50 booking ("10:30") must be rejected
  const existing = createZeroPiiBooking({
    config,
    service: config.services[1], // 50 dk
    mode: 'Online',
    date: '2026-12-13',
    startTime: '10:00',
    sessionId: 'other',
    hashedPhone: 'd'.repeat(64),
    localClientName: 'Başka Danışan',
    intakeAnswers: {},
  });
  const partialOverlap = processConciergeMessage({
    config,
    session,
    bookings: [existing],
    text: 'Yarın 10:30 için online ön görüşme',
    nowISO,
  });
  assert.equal(partialOverlap.createdBooking, undefined);
  assert.match(partialOverlap.newMessages.at(-1)?.text ?? '', /çakışıyor/i);

  // 3. Turkish Unicode weekdays ("Salı" -> 2026-12-15, "Çarşamba" -> 2026-12-16)
  const tuesdayRes = processConciergeMessage({
    config,
    session,
    bookings: [],
    text: 'Salı 14:00 için online ön görüşme',
    nowISO,
  });
  assert.equal(tuesdayRes.createdBooking?.date, '2026-12-15');

  const wednesdayRes = processConciergeMessage({
    config,
    session,
    bookings: [],
    text: 'Çarşamba 15:00 için online ön görüşme',
    nowISO,
  });
  assert.equal(wednesdayRes.createdBooking?.date, '2026-12-16');
});

test('weekly workingDays & lunchBreak: blocks closed weekdays, skips lunch, and resumes cleanly after break', () => {
  const weekdayClinic = {
    ...SECTOR_TEMPLATES.psychology,
    workStart: '09:00',
    workEnd: '17:00',
    bufferMinutes: 15,
    workingDays: [1, 2, 3, 4, 5], // Mon-Fri only
    lunchBreak: { enabled: true, start: '12:30', end: '13:30' },
  };

  assert.equal(formatWorkingDaysLabelTR([1, 2, 3, 4, 5]), 'Hafta içi (Pzt–Cum)');
  assert.equal(formatWorkingDaysLabelTR([1, 2, 3, 4, 5, 6]), 'Pzt–Cmt');
  assert.equal(formatWorkingDaysLabelTR([1, 2, 3, 4, 5, 6, 0]), 'Her gün');

  // 2026-12-13 is Sunday -> must return 0 slots
  const sundaySlots = getAvailableSlots({
    config: weekdayClinic,
    date: '2026-12-13',
    durationMinutes: 45,
    existingBookings: [],
  });
  assert.equal(sundaySlots.length, 0);

  // 2026-12-14 is Monday -> 09:00, 10:00, 11:00 (12:00-12:45 overlaps 12:30 lunch -> resumes at 13:30!)
  const mondaySlots = getAvailableSlots({
    config: weekdayClinic,
    date: '2026-12-14',
    durationMinutes: 45,
    existingBookings: [],
  });
  const times = mondaySlots.map((s) => s.startTime);
  assert.ok(times.includes('09:00'));
  assert.ok(times.includes('11:00'));
  assert.equal(times.includes('12:00'), false, 'Slot overlapping 12:30 lunch must be blocked');
  assert.equal(times.includes('12:30'), false);
  assert.equal(times.includes('13:00'), false);
  assert.ok(times.includes('13:30'), 'Afternoon slots must resume right after lunch break at 13:30');

  const session: ChatSession = {
    sessionId: 'sess-lunch',
    hashedPhone: 'f'.repeat(64),
    displayPhoneMasked: '+90 532 *** ** 99',
    localClientName: 'Ece Aydın',
    consentStatus: 'CONSENT_GRANTED',
    humanTakeover: false,
    messages: [],
    intakeAnswers: {},
    updatedAt: '2026-12-12T10:00:00.000Z',
  };

  // Concierge booking during Sunday (closed) must be refused
  const closedDayMsg = processConciergeMessage({
    config: weekdayClinic,
    session,
    bookings: [],
    text: 'Pazar 10:00 için online ön görüşme',
    nowISO: '2026-12-12T10:00:00.000Z',
  });
  assert.equal(closedDayMsg.createdBooking, undefined);
  assert.match(closedDayMsg.newMessages.at(-1)?.text ?? '', /kapalı/i);

  // Concierge booking during lunch break ("Pazartesi 12:45") must be refused
  const lunchMsg = processConciergeMessage({
    config: weekdayClinic,
    session,
    bookings: [],
    text: 'Pazartesi 12:45 için online ön görüşme',
    nowISO: '2026-12-12T10:00:00.000Z',
  });
  assert.equal(lunchMsg.createdBooking, undefined);
  assert.match(lunchMsg.newMessages.at(-1)?.text ?? '', /öğle molamız/i);
});

test('sms-queue & templates workflow: dynamic window, split segments, working-hours samples, and live confirmation template', () => {
  // Saturday 20:05 when Sunday is closed — sample bookings must NEVER fall outside workStart..workEnd or on Sunday
  const satEvening = new Date(2026, 11, 12, 20, 5, 0, 0);
  const clinic = {
    ...SECTOR_TEMPLATES.psychology,
    workingDays: [1, 2, 3, 4, 5, 6],
    workStart: '09:30',
    workEnd: '20:30',
    lunchBreak: { enabled: true, start: '12:30', end: '13:30' },
  };
  const sample = buildSample24hBookings(clinic, satEvening);
  assert.equal(sample.bookings.length, 3);
  for (const b of sample.bookings) {
    assert.ok(
      b.startTime >= '09:30' && b.endTime <= '20:30',
      `Sample booking ${b.date} ${b.startTime}-${b.endTime} must stay inside 09:30-20:30`
    );
    const [y, m, d] = b.date.split('-').map(Number);
    const weekday = new Date(y, m - 1, d).getDay();
    assert.notEqual(weekday, 0, 'Sample booking must not land on closed Sunday');
  }

  // Dynamic 48h window from reminder_24h template + independent dueSegments vs upcomingSegments
  const defaults = getDefaultReminderTemplates({
    sector: clinic.sector,
    businessName: clinic.businessName,
    practitionerName: clinic.practitionerName,
  });
  const custom48hConfig = {
    ...clinic,
    reminderTemplates: defaults.map((t) =>
      t.trigger === 'reminder_24h'
        ? { ...t, timingHours: 48 }
        : t.trigger === 'confirmation'
          ? {
              ...t,
              body: 'Özel Onay: {klinik_adi} · {hizmet_adi} · {tarih} {saat}',
            }
          : t
    ),
  };

  const fixedNow = new Date(2026, 11, 14, 10, 0, 0, 0); // Monday 10:00
  const nearBooking: BookingRecord = {
    ...sample.bookings[0],
    id: 'bk-near',
    date: '2026-12-14',
    startTime: '11:30', // 1.5h ahead -> triggers reminder_2h
    endTime: '11:50',
  };
  const midBooking: BookingRecord = {
    ...sample.bookings[1],
    id: 'bk-mid',
    date: '2026-12-15',
    startTime: '16:00', // 30h ahead -> inside 48h window!
    endTime: '16:50',
  };

  const queue = buildSmsReminderQueue({
    bookings: [nearBooking, midBooking],
    sessions: sample.sessions,
    config: custom48hConfig,
    persistedReminders: [],
    now: fixedNow,
  });

  assert.equal(queue.summary.windowHours, 48);
  assert.equal(queue.summary.dueNowCount, 2);
  assert.equal(queue.summary.upcomingCount, 0);
  assert.equal(
    queue.summary.upcomingSegments,
    0,
    'upcomingSegments must be 0 when upcomingCount is 0'
  );
  assert.ok(queue.summary.dueSegments > 0);
  const nearItem = queue.items.find((i) => i.booking.id === 'bk-near');
  assert.equal(nearItem?.templateTrigger, 'reminder_2h');

  // Concierge confirmation uses customized confirmation template
  const session: ChatSession = {
    sessionId: 'sess-tpl-confirm',
    hashedPhone: 'a'.repeat(64),
    displayPhoneMasked: '+90 532 *** ** 11',
    localClientName: 'Mert Kaya',
    consentStatus: 'CONSENT_GRANTED',
    humanTakeover: false,
    messages: [],
    intakeAnswers: {},
    updatedAt: '2026-12-14T10:00:00.000Z',
  };
  const confirmed = processConciergeMessage({
    config: custom48hConfig,
    session,
    bookings: [],
    text: 'Yarın 14:00 için online ön görüşme onaylıyorum',
    nowISO: '2026-12-14T10:00:00.000Z',
  });
  assert.ok(confirmed.createdBooking);
  assert.match(confirmed.newMessages.at(-1)?.text ?? '', /Özel Onay:/);
});

test('setup & calendar-sync regressions: online ICS link toggle, X-WR-TIMEZONE, and service/intake validation', () => {
  const onlineBooking = createZeroPiiBooking({
    config: SECTOR_TEMPLATES.psychology,
    service: SECTOR_TEMPLATES.psychology.services[0],
    mode: 'Online',
    date: '2026-12-16',
    startTime: '14:00',
    sessionId: 'sess-ics-online',
    hashedPhone: 'e'.repeat(64),
    localClientName: 'Caner Demir',
    intakeAnswers: {},
    nowISO: '2026-12-12T10:00:00.000Z',
  });

  // Online session with includeMeetingLink: false must NOT claim Yüz Yüze
  const icsHiddenLink = buildIcsContent(onlineBooking, 'Lumina Klinik', {
    includeMeetingLink: false,
    timeZone: 'Europe/Berlin',
    reminderMinutes: 15,
  });
  assert.match(icsHiddenLink, /X-WR-TIMEZONE:Europe\/Berlin/);
  assert.match(icsHiddenLink, /Online Görüşme \(Bağlantı uzman panelinde\)/);
  assert.equal(icsHiddenLink.includes('Klinik Yüz Yüze Görüşme'), false);
  assert.equal(icsHiddenLink.includes('meet.google.com'), false);

  const gcalHiddenLink = buildGoogleCalendarTemplateUrl(
    onlineBooking,
    'Lumina Klinik',
    { includeMeetingLink: false, timeZone: 'Europe/Berlin' }
  );
  const decodedGcal = decodeURIComponent(gcalHiddenLink);
  assert.match(decodedGcal, /Online/);
  assert.equal(decodedGcal.includes('Yüz Yüze'), false);

  // Empty service name & too-short intake question rejected cleanly
  assert.equal(
    validateBusinessConfig({
      ...SECTOR_TEMPLATES.psychology,
      services: [{ ...SECTOR_TEMPLATES.psychology.services[0], name: ' ' }],
    }).valid,
    false
  );
  assert.equal(
    validateBusinessConfig({
      ...SECTOR_TEMPLATES.psychology,
      intakeQuestions: [{ id: 'q-bad', prompt: 'ok' }],
    }).valid,
    false
  );
});

test('scheduling & concierge workflow edge cases: symmetrical buffer, closed-weekend smart link, and past-time guard', () => {
  const weekdayConfig = {
    ...SECTOR_TEMPLATES.psychology,
    workStart: '09:00',
    workEnd: '17:00',
    bufferMinutes: 15,
    workingDays: [1, 2, 3, 4, 5],
    services: [
      {
        id: 'srv-30',
        name: 'Görüşme',
        durationMinutes: 30,
        mode: 'Online' as const,
        intentTag: 'ONLINE_ON_GORUSME' as const,
      },
    ],
  };

  // Existing booking 10:15-10:45 with 15m buffer -> 09:45-10:15 has 0m gap and MUST be blocked!
  const existing = createZeroPiiBooking({
    config: weekdayConfig,
    service: weekdayConfig.services[0],
    mode: 'Online',
    date: '2026-12-14',
    startTime: '10:15',
    sessionId: 's-buf',
    hashedPhone: 'b'.repeat(64),
    localClientName: 'Mert',
    intakeAnswers: {},
  });
  const slots = getAvailableSlots({
    config: weekdayConfig,
    date: '2026-12-14',
    durationMinutes: 30,
    existingBookings: [existing],
  });
  assert.equal(
    slots.some((s) => s.startTime === '09:45'),
    false,
    'Slot ending right at next booking start with 0m buffer must be blocked'
  );
  assert.equal(
    slots.some((s) => s.startTime === '09:00'),
    true,
    '09:00-09:30 leaves 45m gap before 10:15 and must remain open'
  );

  // Smart link consent on Saturday evening for Mon-Fri clinic must skip closed Sunday and offer Monday slots!
  const smartSession: ChatSession = {
    sessionId: 's-weekend',
    hashedPhone: 'c'.repeat(64),
    displayPhoneMasked: '+90 532 *** ** 12',
    localClientName: 'Yeni Danışan',
    consentStatus: 'PENDING_CONSENT',
    activeIntent: 'ONLINE_ON_GORUSME',
    activeIntentLabel: 'Online Ön Görüşme',
    humanTakeover: false,
    messages: [],
    intakeAnswers: {},
    updatedAt: '2026-12-12T15:00:00.000Z',
  };
  const consentedWeekend = processConciergeMessage({
    config: weekdayConfig,
    session: smartSession,
    bookings: [],
    text: 'Onaylıyorum',
    nowISO: '2026-12-12T15:00:00.000Z', // Saturday -> Sunday closed -> Monday 14 Aralık open!
  });
  assert.match(consentedWeekend.newMessages.at(-1)?.text ?? '', /14 Aralık|09:00/);

  // Explicit request for already-elapsed clock time today must NOT book in the past
  const pastAttempt = processConciergeMessage({
    config: weekdayConfig,
    session: { ...smartSession, consentStatus: 'CONSENT_GRANTED' },
    bookings: [],
    text: 'Bugün 09:00 için onaylıyorum',
    nowISO: new Date(2026, 11, 14, 15, 0, 0).toISOString(), // Local Monday 15:00
  });
  assert.equal(pastAttempt.createdBooking, undefined);
  assert.match(pastAttempt.newMessages.at(-1)?.text ?? '', /geçmiş görünüyor/i);
});
