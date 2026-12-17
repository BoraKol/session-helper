import { getEmailFromAddress, getResendApiKey, isResendConfigured } from './env.js';

const RESEND_ENDPOINT = 'https://api.resend.com/emails';
const RESEND_TIMEOUT_MS = 6_000;

export interface EmailSendResult {
  sent: boolean;
  id?: string;
  reason?: string;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export async function sendEmailViaResend(params: {
  to: string;
  subject: string;
  html: string;
  text: string;
}): Promise<EmailSendResult> {
  if (!isResendConfigured()) {
    return { sent: false, reason: 'RESEND_NOT_CONFIGURED' };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), RESEND_TIMEOUT_MS);
  try {
    const res = await fetch(RESEND_ENDPOINT, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${getResendApiKey()}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: getEmailFromAddress(),
        to: [params.to],
        subject: params.subject,
        html: params.html,
        text: params.text,
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(
        `Resend e-posta gönderimi başarısız (HTTP ${res.status}): ${errText.slice(0, 160)}`
      );
    }

    const data = (await res.json()) as { id?: string };
    return { sent: true, id: data.id };
  } finally {
    clearTimeout(timer);
  }
}

function wrapEmailLayout(title: string, bodyHtml: string): string {
  return `<!doctype html>
<html lang="tr">
  <body style="margin:0;padding:24px;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0f172a;">
    <div style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;">
      <div style="background:#0f172a;padding:20px 24px;color:#ffffff;">
        <div style="font-size:16px;font-weight:700;letter-spacing:-0.02em;">Session Helper</div>
        <div style="font-size:12px;color:#6ee7b7;margin-top:4px;">${escapeHtml(title)}</div>
      </div>
      <div style="padding:24px;font-size:14px;line-height:1.6;color:#334155;">
        ${bodyHtml}
      </div>
      <div style="padding:14px 24px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:11px;color:#64748b;">
        Bu e-posta Session Helper tarafından otomatik gönderilmiştir. Talebiniz yoksa dikkate almayınız.
      </div>
    </div>
  </body>
</html>`;
}

export async function sendPasswordResetEmail(params: {
  to: string;
  displayName: string;
  resetUrl: string;
}): Promise<EmailSendResult> {
  const safeName = escapeHtml(params.displayName || 'Kullanıcı');
  const safeUrl = escapeHtml(params.resetUrl);
  const html = wrapEmailLayout(
    'Şifre Sıfırlama Talebi',
    `<p style="margin-top:0;">Merhaba <strong>${safeName}</strong>,</p>
     <p>Hesabınız için şifre sıfırlama talebi aldık. Yeni şifrenizi belirlemek için aşağıdaki butona tıklayabilirsiniz (bağlantı 30 dakika geçerlidir):</p>
     <p style="margin:24px 0;">
       <a href="${safeUrl}" style="display:inline-block;padding:12px 24px;background:#10b981;color:#0f172a;text-decoration:none;border-radius:10px;font-weight:700;font-size:14px;">Şifremi Sıfırla</a>
     </p>
     <p style="font-size:12px;color:#64748b;">Buton açılmazsa <a href="${safeUrl}" style="color:#059669;font-weight:600;">buraya tıklayarak</a> şifre sıfırlama ekranına gidebilirsiniz.</p>`
  );
  const text = `Merhaba ${params.displayName},\n\nŞifrenizi sıfırlamak için 30 dakika içinde bu bağlantıyı açın:\n${params.resetUrl}\n\nTalebiniz yoksa bu e-postayı yok sayabilirsiniz.`;
  return sendEmailViaResend({
    to: params.to,
    subject: 'Session Helper — Şifre Sıfırlama Bağlantısı',
    html,
    text,
  });
}

export async function sendEmailVerificationEmail(params: {
  to: string;
  displayName: string;
  verifyUrl: string;
}): Promise<EmailSendResult> {
  const safeName = escapeHtml(params.displayName || 'Kullanıcı');
  const safeUrl = escapeHtml(params.verifyUrl);
  const html = wrapEmailLayout(
    'E-posta Adresinizi Doğrulayın',
    `<p style="margin-top:0;">Merhaba <strong>${safeName}</strong>,</p>
     <p>Session Helper hesabınızı güvenle kullanmaya devam etmek için aşağıdaki butona tıklayarak e-posta adresinizi doğrulayın (24 saat geçerlidir):</p>
     <p style="margin:24px 0;">
       <a href="${safeUrl}" style="display:inline-block;padding:12px 24px;background:#10b981;color:#0f172a;text-decoration:none;border-radius:10px;font-weight:700;font-size:14px;">E-postamı Doğrula</a>
     </p>
     <p style="font-size:12px;color:#64748b;">Buton açılmazsa <a href="${safeUrl}" style="color:#059669;font-weight:600;">buraya tıklayarak</a> doğrulamayı tamamlayabilirsiniz.</p>`
  );
  const text = `Merhaba ${params.displayName},\n\nE-posta adresinizi doğrulamak için bu bağlantıyı açın:\n${params.verifyUrl}`;
  return sendEmailViaResend({
    to: params.to,
    subject: 'Session Helper — E-posta Doğrulama',
    html,
    text,
  });
}

export async function sendAppointmentReminderEmail(params: {
  to: string;
  businessName: string;
  practitionerName: string;
  serviceName: string;
  dateLabel: string;
  startTime: string;
  mode: string;
  meetingLink?: string;
}): Promise<EmailSendResult> {
  const safeClinic = escapeHtml(params.businessName);
  const safeService = escapeHtml(params.serviceName);
  const safePractitioner = escapeHtml(params.practitionerName || 'Uzman');
  const safeDate = escapeHtml(params.dateLabel);
  const safeTime = escapeHtml(params.startTime);
  const safeMode = escapeHtml(params.mode);
  const linkBlock =
    params.mode === 'Online' && params.meetingLink
      ? `<p style="margin:18px 0;"><a href="${escapeHtml(params.meetingLink)}" style="display:inline-block;padding:10px 18px;background:#10b981;color:#0f172a;text-decoration:none;border-radius:10px;font-weight:700;font-size:13px;">Online Görüşmeye Katıl</a></p>`
      : '';

  const html = wrapEmailLayout(
    `${params.businessName} · 24 Saat Öncesi Randevu Hatırlatması`,
    `<p style="margin-top:0;">Merhaba,</p>
     <p><strong>${safeClinic}</strong> (${safePractitioner}) ile yaklaşan randevunuzu hatırlatmak isteriz:</p>
     <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:14px 16px;margin:16px 0;">
       <div><strong>Hizmet:</strong> ${safeService} (${safeMode})</div>
       <div style="margin-top:4px;"><strong>Tarih &amp; Saat:</strong> ${safeDate} · ${safeTime}</div>
     </div>
     ${linkBlock}
     <p style="font-size:12px;color:#64748b;">Gizliliğiniz gereği bu hatırlatmada hiçbir sağlık veya seans detayı yer almaz. Değişiklik için kliniğinizle iletişime geçebilirsiniz.</p>`
  );

  const text = `Merhaba,\n\n${params.businessName} (${params.practitionerName}) randevu hatırlatması:\nHizmet: ${params.serviceName} (${params.mode})\nTarih & Saat: ${params.dateLabel} · ${params.startTime}${
    params.mode === 'Online' && params.meetingLink
      ? `\nGörüşme Bağlantısı: ${params.meetingLink}`
      : ''
  }`;

  return sendEmailViaResend({
    to: params.to,
    subject: `${params.businessName} — Randevu Hatırlatması (${params.dateLabel} ${params.startTime})`,
    html,
    text,
  });
}

export async function sendBookingConfirmationEmail(params: {
  to: string;
  businessName: string;
  practitionerName: string;
  serviceName: string;
  bookingCode: string;
  dateLabel: string;
  startTime: string;
  endTime: string;
  mode: string;
  meetingLink?: string;
}): Promise<EmailSendResult> {
  const safeClinic = escapeHtml(params.businessName);
  const safeService = escapeHtml(params.serviceName);
  const safePractitioner = escapeHtml(params.practitionerName || 'Uzman');
  const safeDate = escapeHtml(params.dateLabel);
  const safeTime = escapeHtml(`${params.startTime}–${params.endTime}`);
  const safeMode = escapeHtml(params.mode);
  const safeCode = escapeHtml(params.bookingCode);
  const linkBlock =
    params.mode === 'Online' && params.meetingLink
      ? `<p style="margin:18px 0;"><a href="${escapeHtml(params.meetingLink)}" style="display:inline-block;padding:10px 18px;background:#10b981;color:#0f172a;text-decoration:none;border-radius:10px;font-weight:700;font-size:13px;">Online Görüşme Bağlantısı</a></p>`
      : '';

  const html = wrapEmailLayout(
    `${params.businessName} · Randevunuz Onaylandı`,
    `<p style="margin-top:0;">Merhaba,</p>
     <p><strong>${safeClinic}</strong> (${safePractitioner}) ile randevunuz başarıyla oluşturuldu:</p>
     <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:14px 16px;margin:16px 0;">
       <div><strong>Randevu Kodu:</strong> ${safeCode}</div>
       <div style="margin-top:4px;"><strong>Hizmet:</strong> ${safeService} (${safeMode})</div>
       <div style="margin-top:4px;"><strong>Tarih &amp; Saat:</strong> ${safeDate} · ${safeTime}</div>
     </div>
     ${linkBlock}
     <p style="font-size:12px;color:#64748b;">Randevunuzdan 24 saat önce otomatik hatırlatma e-postası da alacaksınız. Gizliliğiniz gereği bu iletide hiçbir sağlık veya seans detayı yer almaz.</p>`
  );

  const text = `Merhaba,\n\n${params.businessName} (${params.practitionerName}) randevunuz onaylandı.\nRandevu Kodu: ${params.bookingCode}\nHizmet: ${params.serviceName} (${params.mode})\nTarih & Saat: ${params.dateLabel} · ${params.startTime}-${params.endTime}${
    params.mode === 'Online' && params.meetingLink
      ? `\nGörüşme Bağlantısı: ${params.meetingLink}`
      : ''
  }`;

  return sendEmailViaResend({
    to: params.to,
    subject: `${params.businessName} — Randevu Onayı (${params.bookingCode})`,
    html,
    text,
  });
}
