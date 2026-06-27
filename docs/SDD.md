# Claude Sessions Hub — SDD

> **İlgili BRD:** [BRD.md](BRD.md)
> **İlgili Issue:** [#1](<issue-url>)
> **Durum:** approved
> **Tarih:** 2026-06-27
> **Hazırlayan:** İsa Öztürk — Mimar

---

## 1. Çözüm Özeti

Claude Code oturumları `~/.claude/projects/<encoded-cwd>/<session-id>.jsonl` altında yerel JSONL dosyaları olarak saklanır. Eklenti bu dizini tarar, her klasörü bir "workspace grubu" olarak modelleyip Activity Bar'da bir `TreeView` ile gösterir. Oturuma tıklanınca dosyanın tamamı okunup bir `Webview` panelinde önizlenir. "Yeni pencerede aç" işlemi, hedef oturum bilgisini `globalState`'e yazıp `vscode.openFolder(..., {forceNewWindow:true})` çağırır; yeni pencere açılışında eklenti bu bilgiyi okuyup bir terminalde `claude --resume` çalıştırır. Tüm akış yereldir; ağ erişimi yoktur.

---

## 2. Etkilenen Servisler

| Servis | Rol | Değişiklik Türü |
|--------|-----|----------------|
| claude-sessions-hub | VSCode extension (tek bileşen) | Yeni |
| Claude Code CLI (`claude`) | Dış bağımlılık — resume hedefi | Yok (yalnızca çağrılır) |
| VSCode Extension API | Platform | Yok |

---

## 3. Sistem Mimarisi

**Mevcut akış (As-Is):**
```
Kullanıcı → her workspace ayrı VSCode penceresi
         → yerleşik session history (yalnız aktif workspace, Ctrl+A ile genişler)
         → hangi oturum nerede? belirsiz
```

**Yeni akış (To-Be):**
```
                    ┌─────────────────────────────────────┐
                    │  ~/.claude/projects/<cwd>/*.jsonl    │
                    └───────────────┬─────────────────────┘
                                    │ scan (lazy)
                    ┌───────────────▼─────────────────────┐
   Activity Bar →   │  SessionsTreeProvider                │
                    │   ├─ WorkspaceNode (grup)            │
                    │   └─ SessionNode (oturum) ──click──┐ │
                    └────────────────────────────────────┼─┘
                                                          ▼
                                          ┌──────────────────────────┐
                          Webview panel → │  detailView (önizleme)   │
                                          │  [Open in New Window]──┐  │
                                          └────────────────────────┼──┘
                                                                   ▼
                        globalState(pendingResume) + openFolder(newWindow)
                                                                   ▼
                        yeni pencere activate() → terminal: claude --resume <id>
```

---

## 4. Veri Akışı

```
1. activate(): TreeDataProvider kaydedilir; bekleyen resume kontrol edilir.
2. Kullanıcı grubu açar → listSessions(dir): her .jsonl için ucuz metadata (title, cwd, count, mtime).
3. Kullanıcı oturuma tıklar → readSessionDetail(file): tam okuma, filesTouched çıkarımı → Webview.
4. "Open in New Window" → globalState['pendingResume']={cwd,sessionId,createdAt} → openFolder(forceNewWindow).
5. Yeni pencere activate() → pending taze (<60sn) ve cwd eşleşiyorsa → terminal + claude --resume → state temizlenir.
```

---

## 5. Entegrasyon Noktaları

| Entegrasyon | Tip | Değişiklik |
|-------------|-----|-----------|
| `~/.claude/projects` dosya sistemi | Dosya okuma (fs/readline) | Salt-okunur tüketim |
| `claude` CLI | Terminal komutu | `claude --resume <id>` |
| VSCode `globalState` | Pencereler arası kalıcı durum | pendingResume taşıyıcısı |

---

## 6. Mimari Kararlar

| # | Karar | Seçenekler | Seçilen | Gerekçe |
|---|-------|-----------|---------|---------|
| AD-1 | Workspace yolu nasıl bulunur | Klasör adını decode et vs JSONL `cwd` alanını oku | `cwd` alanı (decode fallback) | Klasör adı kodlaması kayıplı (`/` ve `-` ayrımı yok); `cwd` gerçek yolu verir |
| AD-2 | Pencereler arası resume tetikleme | globalState polling vs custom IPC/socket vs URI handler | globalState + activate kontrolü | Ek bağımlılık yok; VSCode globalState pencereler arası kalıcı; TTL ile stale koruması |
| AD-3 | Oturum parse zamanlaması | Hepsini başta parse vs grup açılınca (lazy) | Lazy | Yüzlerce/büyük JSONL'de başlangıç gecikmesini önler |
| AD-4 | Önizleme yüzeyi | TreeItem tooltip vs Webview panel | Webview panel | Dosya listesi + buton + zengin biçim gerekiyor |
| AD-5 | Build araç zinciri | tsc (sade) vs esbuild/webpack bundle | tsc | Küçük kod tabanı; denetlenebilirlik; bağımlılık azlığı |

---

## 7. Risk ve Trade-off'lar

| Risk | Etki | Önlem |
|------|------|-------|
| globalState yazımı yeni pencere okumadan önce flush olmaz | Orta | `update()` await edilip sonra openFolder; TTL + cwd eşleşme kontrolü |
| Stale pendingResume yanlış pencerede tetiklenir | Düşük | 60sn TTL + `path.resolve` ile cwd karşılaştırma |
| Çok büyük JSONL tam okuması (detay) yavaş | Düşük | Yalnız tıklanan oturumda tam okuma; metadata streaming + erken çıkış |
| `claude` CLI PATH'te değil | Orta | Terminalde hata görünür; README'de ön koşul belirtilir |

---

## 8. Non-Functional Requirements

| NFR | Gereksinim | Nasıl Karşılanıyor |
|-----|-----------|-------------------|
| Performans | Akıcı ağaç | Lazy parse + grupta tek satır okuma (cwd), oturumda mtime sıralama |
| Güvenlik | Veri sızmaz | Yalnız `fs` okuma; ağ/telemetri kütüphanesi yok |
| Taşınabilirlik | OS bağımsız | `os.homedir()`, `path`, `CLAUDE_CONFIG_DIR` desteği |

---

## 9. Onay

| Rol | İsim | Durum | Tarih |
|-----|------|-------|-------|
| Mimar | İsa Öztürk | ✅ Onaylandı | 2026-06-27 |
| Teknik Lider | İsa Öztürk | ✅ Onaylandı | 2026-06-27 |
