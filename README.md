<div align="center">

# Session Helper

### KVKK Uyumlu, Web Worker Destekli, %100 Ücretsiz WhatsApp Randevu Asistanı ve Takvim Yönetim Platformu

![React 19](https://img.shields.io/badge/React-19.3-61DAFB?style=flat-square&logo=react&logoColor=0F172A)
![TypeScript](https://img.shields.io/badge/TypeScript-6.0-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Vite 8](https://img.shields.io/badge/Vite-8.4-646CFF?style=flat-square&logo=vite&logoColor=white)
![Tailwind CSS 4](https://img.shields.io/badge/Tailwind_CSS-4.3-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)
![Zero Paid APIs](https://img.shields.io/badge/%C3%9Ccretsiz_Katman-Vercel_%2B_Neon_%2B_Gemini_Free-10B981?style=flat-square)
![Gemini Adaptive](https://img.shields.io/badge/Gemini_AI-Adaptif_%E2%89%A5_3.5--Flash-8B5CF6?style=flat-square&logo=googlegemini&logoColor=white)
![Neon PostgreSQL](https://img.shields.io/badge/Neon-Free_PostgreSQL-00E599?style=flat-square&logo=postgresql&logoColor=0F172A)
![Vercel Ready](https://img.shields.io/badge/Vercel-Serverless_%2B_Static-000000?style=flat-square&logo=vercel&logoColor=white)

Psikolojik danışmanlık, diyetisyen, fizyoterapi ve bireysel hizmet işletmeleri için geliştirilmiş; **Vercel Serverless (`/api`) + Neon Free PostgreSQL + Yoğunluğa Duyarlı Adaptif Gemini Free Tier (`>= gemini-3.5-flash`)** ile kredi kartı gerektirmeyen ücretsiz katmanlarda uçtan uca çalışan modern randevu ve gizlilik yönetim uygulaması.

</div>

---

## Öne Çıkan Özellikler

- **Akıllı Türkçe WhatsApp Randevu Simülatörü:** Doğal Türkçe mesajları ve sesli not transkriptlerini çözümleyerek çalışma saatlerine, seans sürelerine ve mola (buffer) kurallarına göre çakışmasız saat önerir ve randevu oluşturur.
- **KVKK ve Gizlilik Öncelikli Mimari:**
  - Sohbet öncesi zorunlu açık rıza kapısı (`Onaylıyorum` / `1`).
  - Deterministik tıbbi sınır koruması (tanı, ilaç, tahlil, semptom içerikleri sohbet dışında tutulur).
  - Harici takvim davetlerinde **Sıfır-PII (Zero-PII)** başlık formatı (`Online Ön Görüşme (Online) · İsim Gizli`).
  - Tek mesajla veya tek tıkla **Unutulma Hakkı (KVKK Madde 7)** — oturum, mesaj, randevu ve SMS kuyruğunun kalıcı silinmesi.
  - Tarayıcı içi **Web Crypto API (`AES-256-GCM`, `SHA-256`, `PBKDF2`)** ile yerel şifreleme.
- **Canlı Uzman Paneli ve Devralma (Human Takeover):** Randevuları uzman veya isimsiz takvim görünümünde filtreleyin, tek tuşla asistanı duraklatıp sohbeti canlı olarak devralın ve gizlilik denetim günlüğünü izleyin.
- **7/24 Herkese Açık Danışan Bilgi & Randevu Linki (Meta API Gerektirmez):** Her klinik için giriş gerektirmeyen, KVKK korumalı `/?randevu=<kod>` sayfası üretilir. Danışanlar seans bilgilerini ve canlı boş saatleri 7/24 öğrenip doğrudan uzman paneline düşen gerçek randevu oluşturabilir; standart ücretsiz WhatsApp Business "Dışarıda Mesajı" ve Masa QR Kartı ile kusursuz çalışır.
- **24 Saatlik Otomatik E-posta & Tek Tıkla SMS/WhatsApp Hatırlatma:** Danışan e-postası eklenen onaylı randevular için **Resend Ücretsiz Katman + Vercel Hobby Günlük Cron** ile arka planda insansız 24 saat öncesi KVKK uyumlu e-posta hatırlatması gönderir; ayrıca GSM-7 / UCS-2 segment hesabıyla cihazın yerleşik `sms:` veya `wa.me` uygulaması üzerinden ücretsiz tek tıkla gönderim sunar.
- **Şifremi Unuttum & E-posta Doğrulama:** Tek kullanımlık (SHA-256 özetli) 30 dakikalık şifre sıfırlama ve 24 saatlik e-posta doğrulama akışları Resend Ücretsiz Katman (ayda 3.000 e-posta) ile sıfır maliyetle çalışır.
- **Opsiyonel İnsansız WhatsApp Webhook'u (Meta Cloud API 24s Ücretsiz Pencere):** Kendi Meta WhatsApp Business hesabını bağlamak isteyen klinikler için müşteri başlatmalı mesajlara ücretsiz 24 saatlik servis penceresinde KVKK korumalı + Adaptif Gemini otomatik yanıt veren `/api/webhooks/whatsapp` uç noktası hazır gelir.
- **Özelleştirilebilir Mesaj Şablonları:** Dinamik değişkenlerle (`{klinik_adi}`, `{uzman_adi}`, `{hizmet_adi}`, `{tarih}`, `{saat}`, `{gorusme_baglantisi}`) WhatsApp hatırlatma metinlerini düzenleyin ve canlı önizleyin.
- **Kurulum Sihirbazı, Masa QR Kartı ve Statik Web Widget:** Çoklu klinik profili oluşturun, bekleme salonu için yüksek çözünürlüklü **PNG Masa QR Kartı** indirin, standart **RFC 5545 `.ics`** (tekil & toplu) veya ücretsiz **Google Takvim** bağlantıları oluşturun ve sitenize tek satırlık `/widget.js` butonu ekleyin.
- **Web ve Mobil Uyumlu Responsive Tasarım:** Mobil (`320px+`), tablet ve geniş masaüstü ekranlar için optimize edilmiş koyu/açık/sistem temalı modern arayüz.

---

## Yazılım Mimarisi ve Mühendislik İlkeleri

Proje, bağımlılık yönü her zaman iç katmana (`Presentation → Application → Domain ← Infrastructure`) doğru olacak şekilde **Clean Architecture** ve **SOLID** prensipleriyle yapılandırılmıştır:

```text
session-helper/
├── api/                                 # Ücretsiz Vercel Serverless API Uç Noktaları (12/12 fonksiyon — Hobby limiti: 12)
│   ├── health.ts                        # GET /api/health — Neon DB, Adaptif Gemini, Resend & WhatsApp durum kontrolü
│   ├── workspace.ts                     # GET/PUT/DELETE /api/workspace — Sahip izoleli, şifreli çalışma alanı CRUD
│   ├── public.ts                        # GET/POST /api/public — Girişsiz 7/24 danışan bilgi asistanı & canlı randevu kaydı (Zero-PII)
│   ├── ai/chat.ts                       # POST /api/ai/chat — Yoğunluk tabanlı adaptif Gemini (>= 3.5-flash) uç noktası
│   ├── auth/                            # register, login, logout, me, password-reset, verify-email (HttpOnly çerez + tek kullanımlık token)
│   ├── cron/reminders.ts                # GET /api/cron/reminders — Vercel Hobby günlük cron ile 24s öncesi otomatik e-posta hatırlatması
│   └── webhooks/whatsapp.ts             # GET/POST /api/webhooks/whatsapp — Meta Cloud API ücretsiz 24s müşteri yanıt webhook'u
├── server/                              # Backend Çekirdek Katmanı (Vercel'de endpoint olarak yayınlanmaz)
│   ├── gemini-router.ts                 # Yoğunluk ölçen (low/medium/high) adaptif model yönlendirici + Circuit Breaker (>= gemini-3.5-flash)
│   ├── gemini-service.ts                # Resmi @google/genai SDK + yapısal JSON çıktılı KVKK korumalı sohbet servisi
│   ├── email-service.ts                 # Resend REST API (sıfır ek paket) — şifre sıfırlama, doğrulama, randevu onayı ve 24s hatırlatma
│   ├── public-scheduling.ts             # Herkese açık 7/24 klinik DTO'su, 7 günlük canlı slot hesabı ve KVKK tıbbi sınır koruması
│   ├── rate-limit.ts                    # Bellek sınırlı IP bazlı hız sınırlayıcı (ücretsiz kota koruması)
│   ├── db.ts                            # @neondatabase/serverless istemcisi + otomatik idempotent tablo kurulumu
│   ├── crypto.ts                        # Node scrypt parola özetleme, HMAC-SHA256 oturum, AES-256-GCM DB PII şifreleme
│   ├── http.ts                          # Web Standard Request/Response, çerez, gövde boyut limiti ve CSRF koruması
│   ├── repositories.ts                  # Parametreli (SQLi korumalı) PostgreSQL kullanıcı, token, cron idempotency & çalışma alanı depoları
│   └── env.ts                           # Tüm ücretsiz katman ortam değişkenleri çözücü
├── db/
│   └── schema.sql                       # Neon PostgreSQL tablo şeması (ilk istekte otomatik de oluşturulur)
├── public/
│   ├── favicon.svg                      # Vektörel uygulama ikonu
│   └── widget.js                        # Statik CDN üzerinden servis edilen WhatsApp web butonu
├── src/
│   ├── domain/                          # Çekirdek İş Kuralları (React/DOM/Tarayıcı bağımlılığı YOK)
│   │   ├── entities/                    # Workspace, Booking, Session, Reminder, Audit veri modelleri
│   │   ├── ports/                       # DIP arayüzleri (IAuthRepository, IWorkspaceRepository, IComputeEngine, IBackendStatus, ICryptoService, ILogger)
│   │   └── services/                    # Saf deterministik servisler (KVKK guard, takvim slotları, ICS, SMS, KPI, ROI, Türkçe concierge)
│   ├── application/                     # Kullanım Senaryoları ve Arka Plan Hesaplama Katmanı
│   │   ├── container.ts                 # Composition Root (Dependency Injection)
│   │   ├── workspace-initializer.ts     # İlk çalışma alanı ve sektör ön tanımları
│   │   ├── use-cases/                   # İş akışlarını orkestre eden WorkspaceUseCases
│   │   └── workers/                     # UI thread'ini koruyan Dedicated Web Worker (compute.worker.ts + worker-client.ts)
│   ├── infrastructure/                  # Hibrit Bulut (Neon API) + Yerel Tarayıcı Adaptörleri (%100 Ücretsiz)
│   │   ├── api/                         # /api/health algılama ve tipli HTTP istemcisi (backend-client.ts)
│   │   ├── browser/                     # Güvenli pano (clipboard) ve memory-safe Blob dosya indirme
│   │   ├── crypto/                      # Web Crypto API (AES-256-GCM, SHA-256, PBKDF2-SHA256)
│   │   ├── logging/                     # Seviyeli, bellek sınırlı (ring buffer), PII maskeleyen yapısal Logger
│   │   └── storage/                     # HybridAuthRepository & HybridWorkspaceRepository (Neon bulut + yerel demo fallback)
│   └── presentation/                    # Dedike UI Katmanı (Yalnızca Görünüm ve Etkileşim)
│       ├── context/                     # ThemeContext & WorkspaceContext
│       ├── hooks/                       # useWorkerDerived, useCopyFeedback, useDebouncedValue
│       ├── components/
│       │   ├── common/                  # DRY paylaşılan UI bileşenleri (Switch, MetricsBar, SearchInput, AlertBanner, BrandMark...)
│       │   ├── layout/                  # Responsive WorkspaceHeader (Worker + Neon DB göstergesi) & QuickStartBanner
│       │   ├── auth/                    # Bulut/Yerel hesap girişi + tek tıkla ücretsiz demo kapısı
│       │   ├── landing/                 # Tanıtım sayfası, ROI hesaplayıcı ve canlı WhatsApp vitrini
│       │   └── workspace/               # React.lazy ile kod bölünmüş çalışma alanı sekmeleri
│       └── App.tsx                      # Hafif kök uygulama kabuğu
├── tests/                               # Node native test runner ile Domain, Infrastructure & Backend birim testleri
├── vercel.json                          # /api/* no-store, SPA yönlendirme, önbellek ve güvenlik başlıkları
└── vite.config.ts                       # ES Worker & manuel vendor chunk optimizasyonu
```

### Dedike UI Thread ve Web Worker Modeli

Tarayıcının ana iş parçacığı (**Main Thread**) yalnızca React render döngüsüne, animasyonlara ve kullanıcı girdilerine ayrılmıştır:

```text
[ UI Main Thread (60fps) ]
   │  React 19 + startTransition + React.lazy
   │  (Sadece render, klavye/dokunma ve görsel akış)
   ▼  Typed RPC (postMessage)
[ Dedicated Compute Web Worker (compute.worker.ts) ]
   ├── Türkçe Concierge Niyet & Slot Çözümleyici (Chain of Responsibility)
   ├── Çakışmasız Takvim Zaman Çizelgesi Hesaplama
   ├── Uzman Paneli KPI & Dönüşüm Metrikleri
   └── 24 Saatlik SMS Kuyruğu & GSM-7 / UCS-2 Segment Analizi
```

### Yoğunluğa Duyarlı Adaptif Gemini Mimarisi (`>= gemini-3.5-flash`)

Uygulama, Google AI Studio **Ücretsiz Katman (`GEMINI_API_KEY`)** ile çalışan akıllı bir **Load-Aware Model Router + Circuit Breaker** ([server/gemini-router.ts](server/gemini-router.ts)) içerir:

| Yoğunluk Seviyesi | Tetikleyici Metrikler | Öncelikli Model Zinciri |
| --- | --- | --- |
| **Düşük (`low`)** | Eşzamanlı `< 2`, RPM `< 8`, ortalama gecikme `< 2000ms` | `gemini-4-neon` → `gemini-3.8-flash` → `gemini-3.6-flash` → `gemini-3.5-flash` |
| **Orta (`medium`)** | Eşzamanlı `2–3` veya RPM `8–17` veya gecikme `≥ 2000ms` | `gemini-3.8-flash` → `gemini-3.6-flash` → `gemini-3.5-flash` |
| **Yüksek (`high`)** | Eşzamanlı `≥ 4` veya RPM `≥ 18` veya gecikme `≥ 4000ms` veya `429/503` baskısı | `gemini-3.6-flash` → `gemini-3.5-flash` *(taban sınır)* |

- **Katı Taban Koruması:** `isAtLeastGemini35Flash()` kuralı gereği `gemini-3.5-flash` altındaki (`flash-lite`, `3.0`, `2.5`, `2.0`, `1.5`) modeller asla seçilmez.
- **Otomatik Kaskad & Kesintisiz Fallback:** Herhangi bir model `429`/`503`/`404` döndürürse soğumaya alınır ve aynı istek içinde sıradaki modele geçilir; tüm ücretsiz kota dolarsa veya `GEMINI_API_KEY` yoksa sistem hatasız şekilde yerleşik **Web Worker Türkçe kural motoruna** düşer.
- **KVKK ve Halüsinasyon Koruması:** Rıza verilmemiş mesajlar, tıbbi/sağlık ifadeleri ve telefon numaraları asla Gemini API'ye gönderilmez; her randevu slotu deterministik takvim motoruyla doğrulanır.

### Kullanılan Tasarım Desenleri (Design Patterns)

| Desen | Uygulama Yeri | Amaç |
| --- | --- | --- |
| **Repository** | `IAuthRepository`, `IWorkspaceRepository` | Yerel depolamayı iş mantığından izole eder; ileride istenirse tek adaptörle buluta taşınabilir. |
| **Chain of Responsibility** | `concierge-rules.ts` | Mesajları sırasıyla `Silme → Devralma → KVKK Onay → Sağlık Sınırı → Randevu Planlama` halkalarından geçirir. |
| **Strategy** | `sector-templates.ts`, `reminder-service.ts`, `sms-queue-service.ts` | Sektöre özel şablonlar ve GSM-7 / UCS-2 kodlama stratejilerini `if/else` yığını olmadan yönetir. |
| **Facade & Composition Root** | `container.ts`, `worker-client.ts` | Web Worker iletişimi, zaman aşımı ve otomatik fallback mekanizmasını tek temiz arayüz arkasında gizler. |
| **Singleton (Bounded)** | `infrastructure/logging/logger.ts` | Sabit 200 kayıtlık dairesel tampon (ring buffer) ve otomatik PII sansürleme ile bellek taşmasını önler. |
| **Observer** | `LocalAuthRepository`, `LocalWorkspaceRepository`, `ThemeContext` | Aynı tarayıcıda açık sekmeler arasında anlık durum senkronizasyonu sağlar. |

### Performans ve Bellek Optimizasyonu

- **Kod Bölme (Code Splitting):** Tüm çalışma alanı sekmeleri `React.lazy` + `Suspense` ile yalnızca açıldığında yüklenir; `vite.config.ts` içinde React, ikonlar ve QR kütüphanesi ayrı uzun ömürlü önbellek chunk'larına bölünür.
- **Bellek Sızıntısı Önleme:** Tüm `setTimeout`, `EventListener`, `IntersectionObserver`, `URL.revokeObjectURL` ve `Worker.terminate()` kaynakları temizlenir (`useCopyFeedback`, `beforeunload`).
- **Tek Geçişli (Single-Pass) O(n) Hesaplamalar:** Metrik ve SMS özetleri ara dizi oluşturmadan tek döngüde hesaplanır; arama kutuları `useDebouncedValue` ile optimize edilir.
- **Sınırlı Bellek Yapıları:** Log tamponu (200), denetim günlüğü (60) ve oturum mesaj geçmişi (100) sabit üst sınırlarla korunur.

---

## Kurulum ve Yerel Geliştirme

### Gereksinimler

- **Node.js** `>= 20.19.0` (önerilen: Node 22 LTS veya 24)
- **npm** `>= 10`

### Adımlar

```bash
# 1. Depoyu klonlayın
git clone https://github.com/<kullanici-adiniz>/session-helper.git
cd session-helper

# 2. Bağımlılıkları kurun (sıfır çakışma, lockfile uyumlu)
npm install

# 3. Geliştirme sunucusunu başlatın
npm run dev
```

Uygulama varsayılan olarak `http://localhost:5173` adresinde açılır. Doğrudan demo çalışma alanına girmek için `http://localhost:5173/?autostart=1` adresini kullanabilirsiniz.

### Kullanılabilir Komutlar

| Komut | Açıklama |
| --- | --- |
| `npm run dev` | Vite geliştirme sunucusunu HMR ile başlatır |
| `npm run build` | TypeScript tip denetimi + üretim derlemesi (`dist/`) oluşturur |
| `npm run preview` | Üretim derlemesini yerel olarak önizler |
| `npm run typecheck` | Strict TypeScript (`tsc --noEmit`) kontrolü çalıştırır |
| `npm run lint` | ESLint (TypeScript + React Hooks kuralları) denetimi yapar |
| `npm test` | Tüm Domain, Concierge, Kripto, Logger ve Worker testlerini çalıştırır |
| `npm run clean` | `dist/` klasörünü platform bağımsız (Windows/macOS/Linux) temizler |

---

## %100 Ücretsiz GitHub, Vercel Serverless & Neon PostgreSQL Yayına Alma Rehberi

Bu proje **hiçbir ücretli LLM API'si veya ücretli sunucu gerektirmez**. Backend **Vercel Hobby (Ücretsiz) Serverless Functions (`/api/*`)** üzerinde, kalıcı veritabanı ise **Neon Free Tier (Ücretsiz PostgreSQL — otomatik uyanan serverless DB)** üzerinde çalışır.

- **Gerçek hesaplar (`Hesap Oluştur` / `Giriş Yap`):** Tüm cihazlardan erişilebilen **Neon PostgreSQL** veritabanında saklanır (`sh_users` + `sh_workspaces` tabloları ilk istekte otomatik oluşturulur).
- **Anında Demo Modu:** Veritabanını kirletmeden tarayıcı içinde şifreli yerel depolamada çalışır.
- **Yerel Geliştirme Fallback'i:** `DATABASE_URL` tanımlı değilken (`npm run dev`), uygulama otomatik olarak yerel şifreli tarayıcı depolamasına geçer.

### 1. GitHub'a Güvenle Gönderme

Projede hiçbir gizli anahtar bulunmaz ve `.gitignore` dosyası `.env*`, `node_modules/`, `dist/`, `.vercel/` gibi dosyaları otomatik olarak hariç tutar.

```bash
git init
git add .
git commit -m "feat: clean architecture, web worker, vercel serverless + neon postgres free backend"
git branch -M main
git remote add origin https://github.com/<kullanici-adiniz>/session-helper.git
git push -u origin main
```

### 2. Vercel + Ücretsiz Neon PostgreSQL Bağlama (Kredi Kartsız, ~1 Dakika)

1. [vercel.com](https://vercel.com) hesabınızla giriş yapın (**Hobby / Free** planı yeterlidir).
2. **Add New → Project** bölümünden GitHub deponuzu seçip ilk **Deploy** işlemini yapın (Vercel, `vercel.json` ve `api/` fonksiyonlarını otomatik algılar).
3. Proje panelinde **Storage → Create Database → Neon (Serverless Postgres) → Free Plan** adımlarını seçerek projenize bağlayın.
   - Vercel, `DATABASE_URL` (ve/veya `POSTGRES_URL`) ortam değişkenini projenize otomatik ekler!
   - *(Alternatif: [neon.tech](https://neon.tech) üzerinden ücretsiz hesap açıp aldığınız `postgresql://...` bağlantı adresini Vercel → **Settings → Environment Variables → `DATABASE_URL`** olarak yapıştırabilirsiniz.)*
4. **Ücretsiz Google Gemini API Anahtarı (`GEMINI_API_KEY`):**
   - [aistudio.google.com/apikey](https://aistudio.google.com/apikey) adresinden kredi kartı girmeden ücretsiz bir API anahtarı oluşturun ve Vercel → **Settings → Environment Variables → `GEMINI_API_KEY`** olarak ekleyin.
   - *(Opsiyonel)* `SESSION_SECRET` ve `DATA_ENCRYPTION_KEY` için rastgele iki 32-byte anahtar üretip ekleyin:
     `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`
5. **Redeploy** yaptığınızda tablolar (`db/schema.sql`) ilk istekte otomatik oluşturulur; üst çubukta **Neon DB** ve canlı seçilen adaptif Gemini modeli (`G-4-neon`, `G-3.8-flash`, `G-3.5-flash` vb.) görünür!

### Ortam Değişkenleri (`.env.example`)

| Değişken | Zorunlu mu? | Açıklama |
| --- | --- | --- |
| `DATABASE_URL` | Bulut DB için evet | Neon Free PostgreSQL bağlantı adresi (Vercel Storage entegrasyonu otomatik ekler; `POSTGRES_URL` de desteklenir) |
| `GEMINI_API_KEY` | AI modu için evet | Google AI Studio Ücretsiz Katman anahtarı (`aistudio.google.com/apikey`); yoksa Web Worker motoru devreye girer |
| `GEMINI_MODEL_POOL` | Hayır | Özel model havuzu (yüksekten düşüğe virgülle ayrılmış; `gemini-3.5-flash` altı otomatik engellenir) |
| `SESSION_SECRET` | Önerilen | `HttpOnly` HMAC-SHA256 oturum çerezi imzalama anahtarı (en az 32 hex karakter) |
| `DATA_ENCRYPTION_KEY` | Önerilen | Veritabanında `localClientName`, `localClientPhone`, `localClientEmail` PII alanları için sunucu tarafı `AES-256-GCM` anahtarı |
| `RESEND_API_KEY` | E-posta akışları için | [resend.com](https://resend.com) ücretsiz anahtarı (ayda 3.000 e-posta, kredi kartsız) — Şifremi Unuttum, E-posta Doğrulama ve 24s otomatik hatırlatma |
| `EMAIL_FROM` | Hayır | Gönderici adresi (varsayılan `Session Helper <onboarding@resend.dev>`; tüm alıcılara göndermek için Resend'de doğrulanmış alan adınızı girin) |
| `CRON_SECRET` | Otomatik hatırlatma için | Vercel Hobby günlük cron (`0 6 * * *` → `/api/cron/reminders`) yetkilendirme anahtarı (32 rastgele hex karakter) |
| `WHATSAPP_VERIFY_TOKEN` / `WHATSAPP_ACCESS_TOKEN` / `WHATSAPP_PHONE_NUMBER_ID` / `WHATSAPP_APP_SECRET` | Hayır | Opsiyonel Meta WhatsApp Cloud API bilgileri — müşteri başlatmalı ücretsiz 24 saat servis penceresinde otomatik yanıtı açar; boşsa pasif kalır |
| `VITE_LOG_LEVEL` | Hayır | İstemci log seviyesi (`debug \| info \| warn \| error \| silent`, üretimde varsayılan `warn`) |

> **₺0 Maliyet Şeffaflık Notu:** GSM operatörlerinin tamamı insansız SMS gönderimini ücretlendirdiği ve Meta işletme başlatmalı WhatsApp şablonlarını ücretlendirdiği için, arka planda **tamamen ücretsiz** çalışan insansız 24 saat hatırlatma kanalı **Resend Ücretsiz E-posta + Vercel Hobby Günlük Cron** olarak tasarlanmıştır. Ayrıca danışanın kendisinin mesaj attığı durumlarda Meta WhatsApp Cloud API'nin **ücretsiz 24 saatlik servis penceresi** `/api/webhooks/whatsapp` üzerinden desteklenir. Daha sık cron kontrolü isteyenler ücretsiz `cron-job.org` servisini `Authorization: Bearer <CRON_SECRET>` başlığıyla `/api/cron/reminders` adresine yönlendirebilir.

---

## Güvenlik ve Veri Koruma Özeti

- **Ücretli 3. Parti Sızıntı Yok:** Hiçbir danışan mesajı harici ücretli LLM/AI servislerine gönderilmez; Türkçe akıllı asistan tarayıcı içi Web Worker'da çalışır.
- **Güçlü Kimlik Doğrulama:** Sunucu tarafında rastgele tuzlu `Node scrypt` + `timingSafeEqual` parola doğrulaması, `HMAC-SHA256` imzalı `HttpOnly; SameSite=Lax; Secure` oturum çerezleri ve CSRF kaynak doğrulaması.
- **Veritabanında Şifreli PII (Defense-in-Depth):** Danışan adları (`localClientName`) Neon PostgreSQL `JSONB` alanına yazılmadan önce sunucuda `AES-256-GCM` ile şifrelenir; her istekte `owner_id` yalnızca doğrulanmış çerezden alınır.
- **HTTP Güvenlik Başlıkları & Boyut Sınırları:** `vercel.json` üzerinde güvenlik başlıkları + `/api/*` için `Cache-Control: no-store`; API gövde boyutu (512 KB) ve koleksiyon üst sınırları ücretsiz katman kotasını korur.
- **Log Hijyeni:** Yapısal logger telefon numaralarını ve şifreli tokenları otomatik olarak `[REDACTED]` şeklinde maskeler.

---

## Lisans

Bu proje eğitim, portföy ve ticari değerlendirme amaçlı olarak geliştirilmiştir. İstediğiniz gibi çatallayabilir (fork) ve kendi kliniğiniz için özelleştirebilirsiniz.
