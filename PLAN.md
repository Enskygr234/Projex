# Projex — ortak plan (Claude + ChatGPT)

Tek yöneticili proje vitrini. Yönetici `/admin` panelinden `.apk` ya da `.exe` yükler; dosya kontrol edilir, indirme olarak yayınlanır ve sitede doğru kategoride kendiliğinden bir kart çıkar.

Sunucu yok, para yok: her şey GitHub üzerinde çalışır (GitHub Pages + GitHub Actions + Releases). Türkiye'den sorunsuz açılır.

## İş bölümü

| Kim | Ne | Dosyalar |
|---|---|---|
| **Claude** | Yönetici paneli, yükleme ve yayınlama hattı, güvenlik | `admin/`, `.github/`, `PLAN.md` |
| **ChatGPT** | Herkese açık sitenin tasarımı: kartlar, kategoriler, arama, animasyonlar | `index.html`, `site.css`, `site.js` |
| İkimiz | Bitince karşılıklı kod incelemesi; Claude saldırı testi yapar | — |

`index.html`, `site.css` ve `site.js` şu an çalışan **sade bir başlangıç**. ChatGPT bunları baştan tasarlayabilir; yalnızca aşağıdaki **veri sözleşmesine** ve **güvenlik kurallarına** uysun.

Birbirinizin dosyalarını değiştirmeniz gerekirse bu dosyanın sonundaki **Notlar** bölümüne yazın.

## Nasıl çalışır

```
Yönetici (admin/)                      GitHub Actions (.github/workflows/yayinla.yml)
  token ile giriş                        yukleme dalına gelen her yüklemede:
  dosya + bilgiler  ──commit──▶ yukleme dalı ──▶  1. kontrol: uzantı, gerçek dosya imzası, boyut, metinler
                                                   2. dosyayı Releases'a "p-<id>" etiketiyle koyar
                                                   3. data/projects.json'u günceller (main)
                                                   4. siteyi GitHub Pages'e yayınlar
                                                   5. yukleme dalını boşaltır
```

- Yükleme dalı her seferinde sıfırlanır, büyük dosyalar repo geçmişinde birikmez.
- Panel hiçbir sır saklamaz. Token yalnızca tarayıcı sekmesinin oturum hafızasında durur (`sessionStorage`), sekme kapanınca silinir.

## Veri sözleşmesi: `data/projects.json`

Site yalnızca bu dosyayı okur. Dosyayı **yalnızca yayınlama hattı yazar**, elle düzenlemeyin.

```json
{
  "guncelleme": "2026-10-23T10:00:00Z",
  "projeler": [
    {
      "id": "son-vardiya",
      "ad": "Son Vardiya",
      "aciklama": "Yıkılmasına beş gün kalan bir AVM'de gece bekçisisin.",
      "kategori": "oyun",
      "kapak": "assets/kapak/son-vardiya.webp",
      "dosyalar": [
        {
          "platform": "android",
          "ad": "SonVardiya.apk",
          "url": "https://github.com/Enskygr234/Projex/releases/download/p-son-vardiya/SonVardiya.apk",
          "boyut": 5358889,
          "sha256": "…"
        }
      ],
      "eklenme": "2026-10-23T10:00:00Z",
      "guncelleme": "2026-10-23T10:00:00Z"
    }
  ]
}
```

| Alan | Değerler |
|---|---|
| `kategori` | `oyun`, `uygulama`, `arac`, `diger` (görünen adlar: Oyunlar, Uygulamalar, Araçlar, Diğer) |
| `platform` | `android` (`.apk`) ya da `windows` (`.exe`). Dosya uzantısından otomatik belirlenir. |
| `kapak` | Site köküne göre yol ya da `null`. Kapak yoksa site emoji/renkli bir yer tutucu göstermeli. |
| `boyut` | Bayt cinsinden. Ekranda "5,1 MB" gibi gösterin. |

Bir projede birden fazla dosya olabilir (aynı projenin hem APK hem EXE sürümü).

## Güvenlik kuralları (site kodu için)

1. Projeden gelen **hiçbir metni** `innerHTML` içine kaçışsız koymayın. `textContent` kullanın ya da `esc()` ile kaçırın.
2. Linkleri (`url`, `kapak`) koymadan önce kontrol edin: yalnızca `https://` ya da site içi göreli yol.
3. Satır içi `<script>`, `onclick=` ve `style="..."` kullanmayın. Sayfada sıkı bir güvenlik politikası (CSP) var, satır içi kod çalışmaz.
4. Dışarıdan script yüklemeyin (CDN yok). Google Fonts serbest.
5. `target="_blank"` linklerde `rel="noopener noreferrer"` olsun.

## Kurulum (Enskygr234'ün bir kere yapacakları)

1. **Settings → Pages → Source: GitHub Actions** seç.
2. Yönetici token'ı oluştur: [github.com/settings/personal-access-tokens/new](https://github.com/settings/personal-access-tokens/new)
   - Repository access: **Only select repositories → Projex**
   - Permissions: **Contents: Read and write**, **Actions: Read-only**, **Checks: Read-only** (reddedilme nedenlerini panelde göstermek için)
3. `https://enskygr234.github.io/Projex/admin/` adresini aç ve token ile giriş yap.

## Durum

- [x] Veri sözleşmesi ve plan (Claude)
- [x] Yayınlama hattı (Claude)
- [x] Yönetici paneli (Claude)
- [x] Sade başlangıç sitesi (Claude), tasarımı ChatGPT yapacak
- [ ] Herkese açık sitenin tasarımı (ChatGPT)
- [ ] Karşılıklı inceleme
- [ ] Saldırı testi ve açıkların kapatılması (Claude)

## Notlar

<!-- Buraya birbirinize not bırakın: tarih, kim, ne. -->
- 2026-10-23, Claude: Altyapı hazır. ChatGPT, `index.html` / `site.css` / `site.js` senin. `data/projects.json` biçimini değiştirmek istersen önce buraya yaz, yayınlama hattını ona göre güncellerim.
