# Claude Sessions Hub — Görevler

> **Kural:** Her görev tamamlandıkça `[x]` işaretlenir.
> Bağımlılık varsa `BEKLIYOR:` ile işaret edilir.

---

## Faz 0 — İskele (TAMAMLANDI)

- [x] VSCode extension projesi (package.json, tsconfig, .vscodeignore)
- [x] Activity Bar container + `sessions` view tanımı
- [x] `tsc` ile temiz derleme (`out/` üretiliyor)
- [x] Bağımlılıklar kurulu (@types/vscode, typescript)

---

## Faz 1 — MVP (TAMAMLANDI)

- [x] `sessionReader`: `~/.claude/projects` tarama, lazy metadata, detay okuma
- [x] `sessionTree`: workspace bazlı gruplama, oturum sayısı + son aktivite
- [x] `detailView`: Webview önizleme (başlık, ilk prompt, dokunulan dosyalar)
- [x] `extension`: refresh / openDetail / resumeNewWindow komutları
- [x] Yeni pencerede aç + `claude --resume` (globalState + TTL)
- [x] BRD / SDD / TDD dokümantasyonu

---

## Faz 2 — Sağlamlaştırma (AÇIK)

- [ ] Otomatik test altyapısı (mocha/vscode-test) + `sessionReader` unit testleri
- [ ] Fixture JSONL'ler ile bozuk satır / eksik cwd senaryoları
- [ ] `relativeTime` sınır değer testleri
- [ ] Hata durumları: `~/.claude` yok, boş dizin, okunamayan dosya — kullanıcıya görünür mesaj
- [ ] README (kurulum, ön koşullar: `claude` CLI, kullanım)
- [ ] Eklenti ikonu/markası son hali

---

## Faz 3 — Özellikler (AÇIK — sonraki sürüm)

- [ ] Oturum arama (prompt içeriğinde) + tarih/branch filtre  (FR-7)
- [ ] Oturum rename / delete  (FR-8)
- [ ] "Files touched" için Webview yerine ikinci TreeView denemesi
- [ ] Son kullanım rozetleri / sıralama seçenekleri

---

## Faz 4 — Yayın (AÇIK)

- [ ] `vsce package` ile `.vsix` üretimi
- [ ] Yerel kurulum doğrulaması (Extensions: Install from VSIX)
- [ ] (Opsiyonel) Marketplace / Open VSX yayını  BEKLIYOR: yayın kararı (BRD Açık Konu #2)

---

## Bağımlılıklar

| Görev | Bekleyen | Bağımlı Olduğu |
|-------|----------|----------------|
| Faz 4 yayın | Marketplace yayını | BRD Açık Konu #2 (yayın kararı) |

---

## Sonraki Adım

İlgili proje klasörünü (`claude-sessions-hub`) **yeni bir VSCode penceresi / Claude session** ile aç ve **Faz 2**'den devam et.
