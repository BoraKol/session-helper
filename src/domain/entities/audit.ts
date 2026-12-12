export type AuditEventType =
  | 'KVKK_RIZASI_ISTENDI'
  | 'KVKK_RIZASI_ONAYLANDI'
  | 'PII_TOKENIZASYON'
  | 'TIBBI_SINIR_KORUMASI'
  | 'TAKVIM_SIFIR_PII'
  | 'UNUTULMA_HAKKI'
  | 'UZMAN_DEVRALMA'
  | 'INTENT_KANAL_GIRISI'
  | 'CONCIERGE_ARAC_CAGRISI'
  | 'SMS_HATIRLATMA_GONDERILDI';

export type AuditSeverity = 'info' | 'success' | 'warning' | 'danger';

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  eventType: AuditEventType;
  hashedSessionRef: string;
  summary: string;
  detail: string;
  severity: AuditSeverity;
}
