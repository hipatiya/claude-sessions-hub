# Claude Sessions Hub — BRD

> **İlgili Issue:** [#1](<issue-url>)
> **Durum:** approved
> **Tarih:** 2026-06-27
> **Hazırlayan:** İsa Öztürk — Mimar
> **Onaylayan:** İsa Öztürk

---

## 1. Amaç ve Kapsam

### 1.1 Amaç
Çok sayıda şirket/proje workspace'i ile çalışan kullanıcı, her workspace'i ayrı bir VSCode penceresinde açıyor. Hangi Claude Code oturumunun hangi workspace'e ait olduğunu hatırlamak zorlaşıyor. Bu eklenti, tüm workspace'lerdeki Claude Code oturumlarını **tek bir panelde** toplayıp, oturuma tıklayınca **önizleme** gösterip, tek tıkla **doğru workspace'i yeni pencerede açıp oturumu devam ettirerek** bu sorunu çözer.

### 1.2 Kapsam
**Dahil:**
- `~/.claude/projects` altındaki tüm oturumların workspace bazlı listelenmesi
- Oturum önizlemesi (özet, ilk prompt, dokunulan dosyalar)
- Seçili oturumu yeni VSCode penceresinde `claude --resume` ile devam ettirme

**Hariç (bu sürümde):**
- Makineler arası / bulut senkronizasyonu (GitHub hesabı ile)
- Oturum içeriğinin tam transcript görüntüleyicisi
- Oturum arama, rename, delete (sonraki sürüm)

---

## 2. Mevcut Durum ve İhtiyaç Analizi

Bugün Claude Code'un yerleşik session history'si var ancak varsayılan olarak yalnızca **aktif workspace'i** gösteriyor; tüm workspace'leri görmek için picker açıkken `Ctrl+A` gerekiyor ve bu akış keşfedilebilir değil. Üçüncü parti "Claude Sessions Explorer" tüm oturumları listeliyor fakat "doğru workspace'i yeni pencerede aç + resume" akışını sunmuyor. İhtiyaç: Copilot "Open in Agents" benzeri birleşik panel + Claude'un yerel oturum modeli.

---

## 3. Kullanıcı Rolleri

| Rol | Açıklama |
|-----|----------|
| Geliştirici | Birden çok şirket workspace'i arasında geçiş yapan, Claude Code'u VSCode eklentisi olarak kullanan kullanıcı |

---

## 4. Fonksiyonel Gereksinimler

| # | Gereksinim | Öncelik |
|---|-----------|---------|
| FR-1 | Activity Bar'da, oturumları workspace'e göre gruplayan bir ağaç görünümü | P0 |
| FR-2 | Her grup için: workspace adı, oturum sayısı, son aktivite zamanı | P0 |
| FR-3 | Oturuma tıklayınca sağda önizleme paneli (başlık, ilk prompt, dokunulan dosyalar, mesaj sayısı) | P0 |
| FR-4 | "Yeni pencerede aç & devam et" → workspace'i yeni VSCode penceresinde açıp `claude --resume <id>` çalıştırma | P0 |
| FR-5 | Listeyi elle yenileme (refresh) | P1 |
| FR-6 | Oturum başlığını gerçek `cwd` üzerinden çözme (klasör adı kodlamasına güvenmeden) | P1 |
| FR-7 | Oturum arama ve filtre (tarih/branch) | P2 |
| FR-8 | Oturum rename / delete | P2 |

---

## 5. Etkilenen Projeler

| Proje | Değişiklik Türü | Tahmini Efor |
|-------|----------------|--------------|
| claude-sessions-hub (VSCode eklentisi) | Yeni | M |

---

## 6. Başarı Kriterleri

- [ ] Tek panelde birden fazla workspace'in oturumları görünüyor
- [ ] Bir oturuma tıklayınca önizleme < 1 sn içinde geliyor
- [ ] "Yeni pencerede aç" doğru klasörü açıp ilgili oturumu resume ediyor
- [ ] Hiçbir veri makine dışına çıkmıyor (tamamen yerel)

---

## 7. Non-Functional Requirements

| NFR | Gereksinim |
|-----|-----------|
| Performans | Yüzlerce oturumda bile ağaç açılışı akıcı; grup açılana kadar oturumlar parse edilmez (lazy) |
| Güvenlik | Yalnızca yerel dosya okuma; ağ çağrısı yok, telemetri yok |
| Taşınabilirlik | macOS/Linux/Windows; `CLAUDE_CONFIG_DIR` env değişkenine saygı |
| Uyumluluk | VSCode ≥ 1.90; `claude` CLI PATH'te kurulu olmalı |

---

## 8. Açık Konular

| # | Soru | Sahip | Hedef Tarih |
|---|------|-------|-------------|
| 1 | Çok pencereli resume için global state yerine daha sağlam IPC gerekir mi? | İsa | — |
| 2 | Marketplace'e mi yoksa yalnızca yerel (.vsix) mı yayınlanacak? | İsa | — |

---

## 9. Onay

| Rol | İsim | Durum | Tarih |
|-----|------|-------|-------|
| Ürün Sahibi | İsa Öztürk | ✅ Onaylandı | 2026-06-27 |
| Mimar | İsa Öztürk | ✅ Onaylandı | 2026-06-27 |
