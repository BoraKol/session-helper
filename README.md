<div align="center">

# Session Helper

### Klinik ve Bireysel Uzmanlar İçin Gizlilik Öncelikli 7/24 Randevu ve Takvim Yönetim Platformu

[![Canlı Uygulama](https://img.shields.io/badge/Canl%C4%B1_Uygulama-session--helper.vercel.app-0F172A?style=flat-square&logo=vercel&logoColor=white)](https://session-helper.vercel.app)
![React 19](https://img.shields.io/badge/React-19.3-61DAFB?style=flat-square&logo=react&logoColor=0F172A)
![TypeScript 6](https://img.shields.io/badge/TypeScript-6.0-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Vite 8](https://img.shields.io/badge/Vite-8.4-646CFF?style=flat-square&logo=vite&logoColor=white)
![Tailwind CSS 4](https://img.shields.io/badge/Tailwind_CSS-4.3-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Neon-00E599?style=flat-square&logo=postgresql&logoColor=0F172A)
![Gemini AI](https://img.shields.io/badge/Gemini_AI-Adaptif_%E2%89%A5_3.5--Flash-8B5CF6?style=flat-square&logo=googlegemini&logoColor=white)
![Tests](https://img.shields.io/badge/Testler-36%2F36_Ge%C3%A7ti-10B981?style=flat-square)

Psikolojik danışmanlık, diyetisyenlik, fizyoterapi ve bireysel hizmet klinikleri için geliştirilmiş randevu asistanı ve takvim yönetim platformu. Danışanların 7/24 müsait saatleri görüntüleyip randevu oluşturmasını, uzmanların ise çalışma düzenini, hatırlatma akışlarını ve gizlilik standartlarını tek panelden yönetmesini sağlar.

</div>

---

## Öne Çıkan Özellikler

- **7/24 Herkese Açık Danışan Bilgi & Randevu Sayfası (`/?randevu=<kod>`):** Her klinik için giriş gerektirmeyen, kişisel veri sızdırmayan (Zero-PII) özel bir sayfa üretilir. Danışanlar çalışma günleri, öğle arası ve mevcut randevulara göre **10 günlük canlı boş saatleri** görüp doğrudan uzman paneline düşen randevu oluşturabilir.
- **Akıllı Randevu Asistanı & Simülatör:** Doğal Türkçe mesajları ve sesli not dökümlerini çözümleyerek çalışma günleri, mesai saatleri, öğle arası ve seans arası mola (buffer) kurallarına göre çakışmasız saat önerir ve randevu açar.
- **Esnek Klinik Takvimi (Çalışma Günleri & Öğle Arası):** Haftanın açık günlerini (`Pzt–Paz`) ve opsiyonel **Öğle Arası / Gün İçi Mola** aralığını tek ekrandan yönetin; kapalı günler ve mola saatleri simülatörde, manuel randevuda, 7/24 danışan sayfasında ve hatırlatma kuyruğunda otomatik olarak engellenir.
- **Canlı Uzman Paneli & Devralma (Human Takeover):** Randevuları uzman veya isimsiz takvim görünümünde yönetin, tek tıkla manuel randevu ekleyin, sohbeti canlı devralın, onay/iptal durumlarını güncelleyin ve gizlilik denetim günlüğünü izleyin.
- **4 Aktif Hatırlatma Şablonu & 24 Saatlik Kuyruk:**
  - `24 Saat Öncesi`, `2 Saat Öncesi`, `Randevu Onayı` ve `Cevapsız Çağrı Dönüşü` şablonlarını dinamik alanlarla (`{klinik_adi}`, `{uzman_adi}`, `{hizmet_adi}`, `{tarih}`, `{saat}`, `{gorusme_baglantisi}`) özelleştirin.
  - Danışan e-postası girilen onaylı randevular için planlı cron görevi üzerinden otomatik 24 saat öncesi hatırlatma e-postası gönderilir.
  - GSM-7 / UCS-2 segment hesabıyla cihazın yerleşik `sms:` veya `wa.me` uygulaması üzerinden tek tıkla gönderim yapılabilir.
- **Kurulum Sihirbazı, Masa QR Kartı & Takvim Aktarımı:** Çoklu klinik profili oluşturun, bekleme salonu için yüksek çözünürlüklü **PNG Masa QR Kartı** indirin, standart **RFC 5545 `.ics`** (tekil & toplu, `Europe/Istanbul` saat dilimli) veya **Google Takvim** bağlantıları oluşturun, sitenize tek satırlık `/widget.js` butonu ekleyin.
- **Hesap Yönetimi & İzole Demo Modu:**
  - **Bulut Hesaplar:** Kayıt Ol, E-posta Doğrulama, Giriş Yap, Şifremi Unuttum ve 30 dakikalık tek kullanımlık Şifre Sıfırlama akışları PostgreSQL + Resend üzerinde çalışır.
  - **Anında Demo Modu:** Tek tıkla açılır; bulut veritabanına dokunmadan tarayıcı içinde Web Crypto **AES-256-GCM** ile şifreli yerel depolamada izole çalışır.
- **Gizlilik ve KVKK Uyumlu Tasarım:** Sohbet öncesi zorunlu açık onay kapısı, deterministik tıbbi/sağlık sınırı koruması, harici takvimlerde **Sıfır-PII** başlıklar ve tek komutla **Unutulma Hakkı (KVKK Madde 7)** kalıcı silme akışı.
- **Responsive Arayüz & Modern Tipografi:** `Plus Jakarta Sans` + `Inter` tipografi, açık/koyu/sistem teması (FOUC olmadan), mobil (`320px+`), tablet ve masaüstü ekranlar için uyumlu tasarım.

---

## Modül Çalışma Kapsamı

| Özellik | Çalışma Biçimi | Açıklama |
| --- | --- | --- |
| **Bulut Hesaplar & Veri Kalıcılığı** | Canlı | Vercel Serverless + Neon PostgreSQL (`AES-256-GCM` şifreli JSONB) |
| **E-posta Doğrulama, Şifre Sıfırlama & 24s Hatırlatma** | Canlı | Resend API + günlük cron görevi (`/api/cron/reminders`) |
| **7/24 Herkese Açık Danışan Linki & Masa QR Kartı** | Canlı | `/?randevu=<kod>` canlı slotları hesaplar ve doğrudan çalışma alanına yazar |
| **Google Takvim & Apple/Outlook `.ics` Aktarımı** | Canlı | Sıfır-PII RFC 5545 `.ics` dosyası indirir ve Google Takvim etkinliği açar |
| **Web Sitesi İletişim Butonu** | Canlı | Statik `/widget.js` betiği herhangi bir web sitesine gömülebilir |
| **Telefondan SMS / WhatsApp Gönderimi** | Cihaz Entegrasyonu | `sms:` ve `wa.me` bağlantıları cihazdaki uygulamayı hazır metinle açar |
| **Panel İçi WhatsApp Sohbeti & Toplu SMS Testi** | Simülasyon | Harici operatör bağlantısı olmadan uçtan uca randevu ve kuyruk akışını test eder |
| **Meta WhatsApp Cloud API Webhook (`/api/webhooks/whatsapp`)** | Opsiyonel | Meta WhatsApp Business hesabı bağlandığında müşteri mesajlarına otomatik yanıt verir |

---

## Yazılım Mimarisi

Proje, bağımlılık yönü her zaman iç katmana (`Presentation → Application → Domain ← Infrastructure`) doğru olacak şekilde **Clean Architecture** ve **SOLID** prensipleriyle yapılandırılmıştır:

```text
session-helper/
├── api/                                 # Vercel Serverless API Uç Noktaları
│   ├── health.ts                        # GET /api/health — DB, Gemini, Resend & Webhook sağlık durumu
│   ├── workspace.ts                     # GET/PUT/DELETE /api/workspace — Sahip izoleli, şifreli çalışma alanı CRUD
│   ├── public.ts                        # GET/POST /api/public — Girişsiz 7/24 danışan asistanı & canlı randevu (10 gün)
│   ├── ai/chat.ts                       # POST /api/ai/chat — Sunucu tıbbi korumalı + adaptif Gemini (>= 3.5-flash)
│   ├── auth/                            # register, login, logout, me, password-reset, verify-email
│   ├── cron/reminders.ts                # GET /api/cron/reminders — Planlı 24s öncesi otomatik e-posta hatırlatma
│   └── webhooks/whatsapp.ts             # GET/POST /api/webhooks/whatsapp — Fail-closed HMAC Meta webhook
├── server/                              # Backend Çekirdek Katmanı
│   ├── gemini-router.ts                 # Yoğunluk ölçen (low/medium/high) adaptif model yönlendirici + Circuit Breaker
│   ├── gemini-service.ts                # @google/genai SDK + yapısal JSON çıktılı KVKK korumalı sohbet servisi
│   ├── email-service.ts                 # Resend REST API — doğrulama, sıfırlama, onay ve hatırlatma e-postaları
│   ├── public-scheduling.ts             # Zero-PII klinik DTO'su, 10 günlük çalışma günü/öğle arası slot motoru & tıbbi koruma
│   ├── rate-limit.ts                    # Bellek sınırlı IP/kullanıcı bazlı hız sınırlayıcı
│   ├── db.ts                            # @neondatabase/serverless istemcisi + otomatik idempotent tablo & indeks kurulumu
│   ├── crypto.ts                        # scrypt parola, HMAC-SHA256 çerez, AES-256-GCM PII şifreleme & key rotation
│   ├── http.ts                          # Web Standard Request/Response, CSRF/Sec-Fetch-Site, boyut sınırı & sır maskeleyen log
│   ├── repositories.ts                  # Parametreli (SQLi korumalı) PostgreSQL depoları & constant-time giriş koruması
│   └── env.ts                           # Ortam değişkenleri ve anahtar rotasyonu çözücü
├── db/
│   └── schema.sql                       # PostgreSQL şeması (CHECK kısıtları, CASCADE, indeksler)
├── public/
│   ├── favicon.svg                      # Vektörel uygulama ikonu
│   ├── theme-init.js                    # Strict CSP uyumlu (sıfır inline script) FOUC önleyici tema başlatıcı
│   └── widget.js                        # Statik CDN üzerinden servis edilen web sitesi iletişim butonu
├── src/
│   ├── domain/                          # Çekirdek İş Kuralları (React / DOM bağımlılığı yok)
│   │   ├── entities/                    # Workspace, Booking, Session, Reminder, Audit modelleri
│   │   ├── ports/                       # DIP arayüzleri (IAuthRepository, IWorkspaceRepository, IComputeEngine, ICryptoService, ILogger)
│   │   └── services/                    # Saf deterministik servisler (KVKK guard, takvim slotları, ICS, SMS, KPI, ROI, Türkçe concierge)
│   ├── application/                     # Kullanım Senaryoları ve Arka Plan Hesaplama Katmanı
│   │   ├── container.ts                 # Composition Root (Dependency Injection)
│   │   ├── workspace-initializer.ts     # İlk çalışma alanı ve 4 sektör şablonu
│   │   ├── use-cases/                   # Tüm iş akışlarını orkestre eden WorkspaceUseCases
│   │   └── workers/                     # UI thread'ini koruyan Dedicated Web Worker (compute.worker.ts + worker-client.ts)
│   ├── infrastructure/                  # Bulut (PostgreSQL API) + Şifreli Yerel Tarayıcı Adaptörleri
│   │   ├── api/                         # Cold-start toleranslı /api/health algılama ve tipli HTTP istemcisi
│   │   ├── browser/                     # Güvenli pano (clipboard) ve memory-safe Blob dosya indirme
│   │   ├── crypto/                      # Web Crypto API (AES-256-GCM, SHA-256, PBKDF2-SHA256)
│   │   ├── logging/                     # Sabit 200 kayıtlık ring buffer + otomatik PII sansürleyen yapısal Logger
│   │   └── storage/                     # HybridAuthRepository, HybridWorkspaceRepository & LocalWorkspaceRepository
│   └── presentation/                    # Dedike UI Katmanı
│       ├── context/                     # ThemeContext & WorkspaceContext
│       ├── hooks/                       # useWorkerDerived, useCopyFeedback, useDebouncedValue
│       ├── components/
│       │   ├── common/                  # Paylaşılan UI bileşenleri (Switch, MetricsBar, SearchInput, Toast, ConfirmDialog...)
│       │   ├── layout/                  # Responsive WorkspaceHeader & QuickStartBanner
│       │   ├── auth/                    # Kayıt, Giriş, E-posta Doğrulama, Şifre Sıfırlama & Demo erişimi
│       │   ├── landing/                 # Tanıtım sayfası, ROI hesaplayıcı ve canlı WhatsApp vitrini
│       │   ├── public/                  # Girişsiz 7/24 Danışan Bilgi & Randevu Sayfası (PublicBookingPage)
│       │   └── workspace/               # React.lazy ile kod bölünmüş 5 çalışma alanı sekmesi
│       └── App.tsx                      # Kök uygulama kabuğu & History API yönlendirici
├── tests/                               # Node native test runner ile 36 birim, iş akışı ve güvenlik testi
├── vercel.json                          # Strict CSP, HSTS, X-Frame-Options, /api no-store, cron & SPA rewrite
└── vite.config.ts                       # ES Worker & manuel vendor chunk optimizasyonu
```

### Dedike UI Thread ve Web Worker Modeli

Tarayıcının ana iş parçacığı (**Main Thread**) yalnızca React render döngüsüne, animasyonlara ve kullanıcı girdilerine ayrılmıştır:

```text
[ UI Main Thread (60fps) ]
   │  React 19 + startTransition + React.lazy
   │  (Yalnızca render, klavye/dokunma ve görsel akış)
   ▼  Typed RPC (postMessage)
[ Dedicated Compute Web Worker (compute.worker.ts) ]
   ├── Türkçe Concierge Niyet & Slot Çözümleyici (Chain of Responsibility)
   ├── Çalışma Günleri, Öğle Arası & Mola Duyarlı Takvim Hesaplama
   ├── Uzman Paneli KPI & Dönüşüm Metrikleri (Single-Pass O(n))
   └── 24 Saatlik SMS Kuyruğu & GSM-7 / UCS-2 Segment Analizi
```

### Yoğunluğa Duyarlı Adaptif Gemini Mimarisi (`≥ gemini-3.5-flash`)

Uygulama, anlık trafik ve gecikmeye göre model kademesini yöneten bir **Load-Aware Model Router + Circuit Breaker** ([server/gemini-router.ts](server/gemini-router.ts)) içerir:

| Yoğunluk Seviyesi | Tetikleyici Metrikler | Öncelikli Model Zinciri |
| --- | --- | --- |
| **Düşük (`low`)** | Eşzamanlı `< 2`, RPM `< 8`, ortalama gecikme `< 2000ms` | `gemini-4-neon` → `gemini-3.8-flash` → `gemini-3.6-flash` → `gemini-3.5-flash` |
| **Orta (`medium`)** | Eşzamanlı `2–3` veya RPM `8–17` veya gecikme `≥ 2000ms` | `gemini-3.8-flash` → `gemini-3.6-flash` → `gemini-3.5-flash` |
| **Yüksek (`high`)** | Eşzamanlı `≥ 4` veya RPM `≥ 18` veya gecikme `≥ 4000ms` veya `429/503` baskısı | `gemini-3.6-flash` → `gemini-3.5-flash` *(taban sınır)* |

- **Katı Taban Koruması:** `isAtLeastGemini35Flash()` kuralı gereği `gemini-3.5-flash` altındaki (`flash-lite`, `3.0`, `2.5`, `2.0`, `1.5`) modeller seçilmez.
- **Otomatik Kaskad & Kesintisiz Fallback:** Herhangi bir model `429`/`503`/`404` döndürürse soğumaya alınır ve aynı istek içinde sıradaki modele geçilir; API erişilemez durumdaysa sistem yerleşik **Web Worker Türkçe kural motoruna** düşer.
- **Çift Katmanlı KVKK & Halüsinasyon Koruması:** Hem istemcide hem sunucuda (`/api/ai/chat`, `/api/public`) zorunlu tıbbi sınır kontrolü çalışır; sağlık/tanı/ilaç içerikleri ve telefon numaraları yapay zekâ servisine gönderilmez; her önerilen saat deterministik takvim motoruyla doğrulanır.

### Tasarım Desenleri (Design Patterns)

| Desen | Uygulama Yeri | Amaç |
| --- | --- | --- |
| **Repository & Strategy** | `HybridAuthRepository`, `HybridWorkspaceRepository` | Demo oturumlarını yerel AES-256-GCM depolamaya, bulut hesaplarını PostgreSQL'e şeffaf biçimde yönlendirir. |
| **Chain of Responsibility** | `concierge-rules.ts` | Mesajları sırasıyla `Silme → Devralma → KVKK Onay → Sağlık Sınırı → Randevu Planlama` halkalarından geçirir. |
| **Circuit Breaker & Adaptive Router** | `server/gemini-router.ts` | Anlık trafik yoğunluğuna ve `429/503` hatalarına göre model kademesini dinamik olarak kaydırır. |
| **Facade & Composition Root** | `container.ts`, `worker-client.ts` | Web Worker iletişimi, zaman aşımı ve otomatik fallback mekanizmasını tek temiz arayüz arkasında gizler. |
| **Bounded Singleton** | `infrastructure/logging/logger.ts` | Sabit 200 kayıtlık dairesel tampon (ring buffer) ve otomatik PII maskeleme ile bellek taşmasını önler. |
| **Observer** | `BroadcastChannel`, `StorageEvent`, `ThemeContext` | Aynı tarayıcıda açık sekmeler arasında anlık çalışma alanı ve tema senkronizasyonu sağlar. |

---

## Güvenlik ve Veritabanı Koruma Mimarisi

### Veritabanı & Veri Şifreleme (PostgreSQL + Tarayıcı Deposu)
- **Tam Kapsamlı AES-256-GCM Şifreleme (At Rest):** `sh_workspaces.payload` (JSONB) ve tarayıcı `localStorage` içine yazılmadan önce tüm hassas danışan alanları (`localClientName`, `localClientPhone`, `localClientEmail`, `sessions[].messages[].text`, `messages[].voiceNote.transcript`, `sessions[].intakeAnswers`, `bookings[].intakeAnswers` ve `smsReminders[].messageBody`) benzersiz 12-bayt rastgele IV ile `AES-256-GCM` (`enc:s1:` / `enc:v1:`) şifrelenir.
- **Sıfır Kesintili Anahtar Rotasyonu:** `DATA_ENCRYPTION_KEY_PREVIOUS` desteği sayesinde şifreleme anahtarı değiştirildiğinde eski kayıtlar bozulmadan çözülüp yeni anahtarla otomatik güncellenir.
- **Parametreli SQL & Şema Kısıtları:** Tüm sorgular parametreli şablonlarla çalışır (`SQL Injection` korumalı). [db/schema.sql](db/schema.sql) üzerinde `CHECK` kısıtlamaları, `ON DELETE CASCADE` kademeli temizlik, `idx_sh_auth_tokens_expires_at` indeksi ve süresi geçmiş token'ların otomatik temizlenmesi tanımlıdır.
- **JSONB Prototype Pollution & Derinlik Koruması:** Veritabanına yazılmadan önce tüm nesnelerden `__proto__`, `constructor`, `prototype` anahtarları ve 12 seviye üstü aşırı derin yapılar temizlenir; koleksiyon üst sınırları ve `512 KB` gövde limiti depolama bütünlüğünü korur.
- **Kiracı İzolasyonu & Optimistic Locking:** Her `sh_workspaces` işlemi yalnızca doğrulanmış `HttpOnly` çerezdeki `session.sub` değerini kullanır; herkese açık randevular `version` kilidiyle eşzamanlı çakışmalara karşı korunur.

### Kimlik Doğrulama, API & Tarayıcı Güvenliği
- **Parola & Timing-Attack Koruması:** Kullanıcı başına 16 bayt rastgele salt + 64 bayt `Node scrypt` + `timingSafeEqual`; kayıtlı olmayan e-postalarda da sabit süreli sahte `scrypt` çalıştırılarak e-posta taraması (account enumeration) engellenir; `> 128` karakter parolalar reddedilir.
- **Tek Kullanımlık Tokenlar:** Şifre sıfırlama (30 dk) ve e-posta doğrulama (24 sa) bağlantılarının yalnızca `SHA-256` özeti saklanır; şifre sıfırlandığında hesaba ait bekleyen tüm sıfırlama token'ları anında iptal edilir.
- **Strict CSP, HSTS & CSRF Koruması:** [vercel.json](vercel.json) üzerinde sıfır inline script gerektiren `Content-Security-Policy` (`script-src 'self'`, `frame-ancestors 'none'`, `object-src 'none'`), `Strict-Transport-Security`, `X-Frame-Options: DENY` ve `/api/*` için `Cache-Control: no-store` uygulanır. Tüm yazma uç noktaları `Sec-Fetch-Site: cross-site` ve `Origin/Host` eşleşmesini zorunlu kılar.
- **Fail-Closed Webhook & Hız Sınırlama:** `/api/webhooks/whatsapp` uç noktası `WHATSAPP_APP_SECRET` ve `X-Hub-Signature-256` imzası olmadan tüm POST isteklerini `403` ile reddeder. Tüm auth, AI, public ve workspace uç noktaları hız sınırlayıcı (rate limiter) ile korunur.
- **Sır & PII Maskeleyen Sunucu Logları:** `sanitizeLogMessage`, olası bir hata durumunda `postgresql://` bağlantı dizelerini, `Bearer` token'larını, API anahtarlarını, e-posta ve telefonları sunucu loglarına yazmadan önce otomatik maskeler.

---

## Kurulum ve Yerel Geliştirme

### Gereksinimler
- **Node.js** `>= 20.19.0` (önerilen: Node 22 LTS veya 24)
- **npm** `>= 10`

### Hızlı Başlangıç

```bash
# 1. Depoyu klonlayın
git clone https://github.com/<kullanici-adiniz>/session-helper.git
cd session-helper

# 2. Bağımlılıkları kurun
npm install

# 3. İsteğe bağlı: .env.example dosyasını .env.local olarak kopyalayıp ortam değişkenlerini tanımlayın
# (Tanımlanmazsa uygulama yerel şifreli tarayıcı modunda hemen çalışır)

# 4. Geliştirme sunucusunu başlatın
npm run dev
```

Uygulama `http://localhost:5173` adresinde açılır. Doğrudan demo çalışma alanına girmek için `http://localhost:5173/?autostart=1`, herkese açık 7/24 danışan sayfasını görmek için `http://localhost:5173/?randevu=demo-preset-psychology` adresini kullanabilirsiniz.

### Kullanılabilir Komutlar

| Komut | Açıklama |
| --- | --- |
| `npm run dev` | Vite geliştirme sunucusunu HMR ile başlatır |
| `npm run build` | Strict TypeScript tip denetimi + üretim derlemesi (`dist/`) oluşturur |
| `npm run preview` | Üretim derlemesini yerel olarak önizler |
| `npm run typecheck` | Strict TypeScript (`tsc --noEmit`) kontrolü çalıştırır |
| `npm run lint` | ESLint (TypeScript + React Hooks kuralları) denetimi yapar |
| `npm test` | Domain, iş akışı, Gemini router, kripto, worker ve backend güvenlik testlerini (**36/36**) çalıştırır |
| `npm run clean` | `dist/` klasörünü platform bağımsız temizler |

---

## Dağıtım (Vercel + Neon PostgreSQL)

1. Depoyu GitHub'a gönderin (`.gitignore`, `.env*`, `node_modules/`, `dist/` ve `.vercel/` dosyalarını otomatik hariç tutar).
2. [Vercel](https://vercel.com) üzerinde projeyi içe aktarın (`vercel.json` ve `/api` uç noktaları otomatik algılanır).
3. **Neon PostgreSQL** veritabanını bağlayın (`DATABASE_URL` ortam değişkeni eklenir; tablolar ve indeksler ilk istekte otomatik oluşturulur).
4. **Project Settings → Environment Variables** üzerinden aşağıdaki değişkenleri tanımlayıp yeniden dağıtın.

### Ortam Değişkenleri ([.env.example](.env.example))

| Değişken | Zorunlu mu? | Açıklama |
| --- | --- | --- |
| `DATABASE_URL` | Bulut DB için evet | Neon PostgreSQL bağlantı adresi (`?sslmode=require` önerilir; `POSTGRES_URL` de desteklenir) |
| `SESSION_SECRET` | **Önerilir** | `HttpOnly` HMAC-SHA256 oturum çerezi imzalama anahtarı (`DATABASE_URL`'den bağımsız, 32+ rastgele hex karakter) |
| `DATA_ENCRYPTION_KEY` | **Önerilir** | JSONB içindeki tüm PII alanlarını şifreleyen `AES-256-GCM` anahtarı (`DATABASE_URL`'den bağımsız, 32+ hex karakter) |
| `DATA_ENCRYPTION_KEY_PREVIOUS` | Opsiyonel | Sıfır kesintili anahtar rotasyonu sırasında önceki `DATA_ENCRYPTION_KEY` değeri |
| `GEMINI_API_KEY` | AI modu için evet | Google AI Studio API anahtarı; yoksa yerleşik Web Worker motoru devreye girer |
| `GEMINI_MODEL_POOL` | Hayır | Özel model havuzu (yüksekten düşüğe virgülle ayrılmış; `gemini-3.5-flash` altı otomatik engellenir) |
| `RESEND_API_KEY` | E-posta akışları için | Resend API anahtarı — e-posta doğrulama, şifre sıfırlama, randevu onayı ve 24s hatırlatma |
| `EMAIL_FROM` | Hayır | Gönderici adresi (varsayılan `Session Helper <onboarding@resend.dev>`) |
| `CRON_SECRET` | Otomatik hatırlatma için | Günlük cron (`/api/cron/reminders`) yetkilendirme anahtarı (32 rastgele hex karakter) |
| `WHATSAPP_VERIFY_TOKEN` / `WHATSAPP_ACCESS_TOKEN` / `WHATSAPP_PHONE_NUMBER_ID` / `WHATSAPP_APP_SECRET` | Hayır | Opsiyonel Meta WhatsApp Cloud API bilgileri (`WHATSAPP_APP_SECRET` imzalı doğrulama için zorunludur) |
| `VITE_LOG_LEVEL` | Hayır | İstemci log seviyesi (`debug \| info \| warn \| error \| silent`, üretimde varsayılan `warn`) |

> **Rastgele 32-bayt anahtar üretme komutu:**
> ```bash
> node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
> ```

---

## Lisans

Bu proje MIT lisansı kapsamında geliştirilmiştir; kendi kliniğiniz veya projeleriniz için özelleştirip kullanabilirsiniz.
