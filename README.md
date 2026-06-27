# Claude Sessions Hub

Tüm workspace'lerdeki **Claude Code oturumlarını tek panelde** gör, önizle ve doğru workspace'i **yeni pencerede açıp devam et**.

Çok sayıda şirket/proje workspace'i ile çalışırken "hangi oturum hangi workspace'teydi?" sorununu çözer. Copilot "Open in Agents" birleşik görünümü ile Claude'un yerel oturum modelini birleştirir.

## Özellikler (MVP)

- 🗂️ Activity Bar'da oturumların **workspace bazlı** listesi (oturum sayısı + son aktivite)
- 👁️ Oturuma tıkla → sağda **önizleme**: başlık, ilk prompt, dokunulan dosyalar, mesaj sayısı
- 🚀 **"Open in New Window & Resume"** → workspace'i yeni VSCode penceresinde açıp `claude --resume` çalıştırır
- 🔒 Tamamen **yerel**: ağ çağrısı yok, telemetri yok — yalnızca `~/.claude/projects` okunur

## Ön Koşullar

- VSCode ≥ 1.90
- `claude` CLI PATH'te kurulu (resume için)

## Geliştirme

```bash
npm install
npm run compile      # veya: npm run watch
# F5 → Extension Development Host
```

## Yapı

| Dosya | Görev |
|-------|-------|
| `src/extension.ts` | activate, komutlar, pencereler arası resume |
| `src/sessionTree.ts` | TreeDataProvider (workspace grupları → oturumlar) |
| `src/detailView.ts` | Webview önizleme paneli |
| `src/sessionReader.ts` | `~/.claude/projects` okuma + JSONL parse |

## Dokümanlar

Süreç dokümanları [`docs/`](docs/) altında: [BRD](docs/BRD.md) · [SDD](docs/SDD.md) · [TDD](docs/TDD.md) · [TASKS](docs/TASKS.md)

> Sıradaki iş: `docs/TASKS.md` → **Faz 2** (test altyapısı, hata durumları, README cilası).
