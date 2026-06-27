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

## Faz 2 — Sağlamlaştırma (TAMAMLANDI)

- [x] Otomatik test altyapısı (`@vscode/test-cli` + mocha) + `sessionReader` unit testleri
- [x] Fixture JSONL'ler ile bozuk satır / eksik cwd senaryoları
- [x] `relativeTime` sınır değer testleri
- [x] Hata durumları: `~/.claude` yok, boş dizin, okunamayan dosya — ağaçta görünür mesaj
- [x] README (İngilizce; kurulum, ön koşullar: `claude` CLI, kullanım, ayarlar)
- [ ] Eklenti ikonu/markası son hali
- [ ] Ekran görüntüsü / GIF (README'de placeholder bırakıldı)

---

## Faz 3 — Özellikler

- [x] Firma bazlı gruplama (Firma → Proje → Oturum), `workspaceRoots` ayarı
- [x] Manuel etiketleme + etikete göre filtre (iki panelli Filter/Search webview)
- [x] Oturum arama: başlık + proje + firma + etiket (canlı, panel içi)  (FR-7 kısmi)
- [x] CLAUDE.md tabanlı proje keşfi (oturumsuz projeler "no sessions yet")
- [ ] Oturum içeriğinde (mesaj metni) derin arama  (FR-7 kalanı)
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

Faz 0–2 tamam; Faz 3'ten gruplama / etiket / arama / keşfi de eklendi. Kalanlar:
eklenti ikonu son hali + ekran görüntüsü, derin (mesaj içeriği) arama, rename/delete,
ve isteğe bağlı Marketplace/Open VSX yayını (Faz 4).
