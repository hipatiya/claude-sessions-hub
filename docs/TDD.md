# Claude Sessions Hub — TDD

> **İlgili BRD:** [BRD.md](BRD.md)
> **İlgili SDD:** [SDD.md](SDD.md)
> **İlgili Issue:** [#1](<issue-url>)
> **Durum:** approved
> **Tarih:** 2026-06-27
> **Hazırlayan:** İsa Öztürk — Mimar

---

## 1. Mimari Özet

VSCode extension (TypeScript, commonjs, tsc derleme). Üç katman:

```
extension.ts        → activate/komut kaydı + pencereler arası resume orkestrasyonu
  ├─ sessionTree.ts → TreeDataProvider (WorkspaceNode / SessionNode)
  ├─ detailView.ts  → Webview önizleme paneli
  └─ sessionReader.ts → ~/.claude/projects okuma, JSONL parse, model üretimi
```

---

## 2. API Değişiklikleri

HTTP API yok. Bunun yerine **VSCode katkı noktaları (contributes)** ve **komutlar**:

| Komut | Açıklama |
|-------|----------|
| `claudeSessionsHub.refresh` | Ağacı yeniler |
| `claudeSessionsHub.openDetail` | Seçili oturum için Webview önizleme açar |
| `claudeSessionsHub.resumeNewWindow` | Workspace'i yeni pencerede açıp resume eder |

**View:** `claudeSessionsHub.sessions` (Activity Bar container: `claudeSessionsHub`).

**İç veri tipleri (sessionReader.ts):**
```ts
interface WorkspaceGroup { dirName; dirPath; cwd; label; sessionCount; lastActivity }
interface SessionMeta    { id; filePath; cwd; title; lastActivity; messageCount }
interface SessionDetail extends SessionMeta { filesTouched: string[]; firstPrompt }
```

Değişiklik yoksa harici API: `—`

---

## 3. DB / Schema Değişiklikleri

Veritabanı yok. Kalıcı durum yalnızca VSCode `globalState`:

```ts
key "claudeSessionsHub.pendingResume" = { cwd: string; sessionId: string; createdAt: number }
```
TTL: 60_000 ms. Okunup tüketildikten sonra `undefined` yapılır.

---

## 4. Etkilenen Modüller

| Proje | Dosya | Değişiklik |
|-------|-------|-----------|
| claude-sessions-hub | src/sessionReader.ts | JSONL tarama/parse, lazy metadata, detay okuma |
| claude-sessions-hub | src/sessionTree.ts | TreeDataProvider + node'lar + relativeTime |
| claude-sessions-hub | src/detailView.ts | Webview HTML + resume mesajı |
| claude-sessions-hub | src/extension.ts | activate, komutlar, pendingResume akışı |
| claude-sessions-hub | package.json | contributes (view, commands, menus) |

---

## 5. Mimari Kararlar

| Karar | Seçenek | Gerekçe |
|-------|---------|---------|
| Workspace yolu kaynağı | JSONL `cwd` vs klasör adı decode | `cwd` kayıpsız; decode yalnız fallback |
| Resume tetikleme | globalState vs IPC | Ek bağımlılık yok, pencereler arası kalıcı |
| Parse zamanı | lazy (grup açılınca) vs eager | Başlangıç performansı |

---

## 6. Test Stratejisi

- [ ] Unit: `sessionReader` — bozuk/boş satır, `cwd` yok, summary/title önceliği, filesTouched çıkarımı (fixture JSONL ile)
- [ ] Unit: `relativeTime` sınır değerleri (now/min/hour/day/month)
- [ ] Integration: geçici `CLAUDE_CONFIG_DIR` ile sahte projects ağacı → listWorkspaces/listSessions doğrulama
- [ ] Manuel: gerçek `~/.claude/projects` ile ağaç, önizleme, yeni pencerede resume akışı
- [ ] Manuel: stale/taze pendingResume davranışı (60sn TTL)

---

## 7. Kontrat Güncellemeleri

- [ ] Harici kontrat yok (contracts/ gerekmez)

---

## 8. Açık Teknik Konular

| # | Soru | Sahip |
|---|------|-------|
| 1 | `claude --resume <id>` yerine workspace-eşli resume için ek bayrak gerekir mi? | İsa |
| 2 | Webview yerine ikinci bir TreeView ile "dosyalar" paneli daha mı iyi? | İsa |

---

## 9. Onay

| Rol | İsim | Durum | Tarih |
|-----|------|-------|-------|
| Mimar | İsa Öztürk | ✅ Onaylandı | 2026-06-27 |
| Lead Developer | İsa Öztürk | ✅ Onaylandı | 2026-06-27 |
