#!/usr/bin/env python3
"""Projex yayınlama hattı.

Yükleme kutusundaki (inbox/<id>/) her öğeyi denetler, dosyayı GitHub Releases'a
koyar ve data/projects.json'u günceller.

Kullanım: yayinla.py --inbox <yukleme-dalı>/inbox --site <main-dalı>

Güvenlik ilkeleri:
- Yönetici panelinden gelen hiçbir değere güvenilmez: her alan yeniden denetlenir.
- Kullanıcı değerleri hiçbir zaman kabuk komutuna metin olarak gömülmez
  (subprocess'e liste olarak verilir).
- Dosya türü uzantıdan değil, dosyanın gerçek imzasından (magic bytes) anlaşılır.
- Dosya adları yeniden kurulur; dizin dışına çıkma (../) mümkün değildir.
"""
import argparse
import datetime as dt
import hashlib
import json
import os
import re
import subprocess
import sys
import unicodedata
from pathlib import Path

REPO = os.environ.get("GITHUB_REPOSITORY", "Enskygr234/Projex")
KATEGORILER = {"oyun", "uygulama", "arac", "diger"}
ID_DESEN = re.compile(r"^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$")
EN_FAZLA_DOSYA = 95 * 1024 * 1024        # GitHub blob sınırı 100 MB
EN_FAZLA_KAPAK = 2 * 1024 * 1024
PLATFORM = {".apk": "android", ".exe": "windows"}
IMZA = {".apk": [b"PK\x03\x04"], ".exe": [b"MZ"]}
KAPAK_IMZA = {".png": [b"\x89PNG\r\n\x1a\n"], ".jpg": [b"\xff\xd8\xff"], ".jpeg": [b"\xff\xd8\xff"], ".webp": [b"RIFF"]}


class Red(Exception):
    """Bir yüklemenin reddedilme nedeni (yöneticiye gösterilir)."""


def simdi():
    return dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def temiz_metin(deger, alan, en_cok, bos_olabilir=False):
    if not isinstance(deger, str):
        raise Red(f"{alan} metin olmalı")
    deger = unicodedata.normalize("NFC", deger)
    # kontrol karakterlerini ve yön değiştirme işaretlerini at
    deger = "".join(c for c in deger if unicodedata.category(c)[0] != "C" or c == " ")
    deger = re.sub(r"\s+", " ", deger).strip()
    if not deger and not bos_olabilir:
        raise Red(f"{alan} boş olamaz")
    if len(deger) > en_cok:
        raise Red(f"{alan} en fazla {en_cok} karakter olabilir")
    return deger


def imza_dogru(yol, imzalar):
    with open(yol, "rb") as f:
        bas = f.read(16)
    if imzalar is KAPAK_IMZA[".webp"]:
        return bas[:4] == b"RIFF" and bas[8:12] == b"WEBP"
    return any(bas.startswith(i) for i in imzalar)


def guvenli_ad(ad, varsayilan):
    kok, uz = os.path.splitext(os.path.basename(ad))
    kok = re.sub(r"[^A-Za-z0-9._-]", "-", kok).strip(".-")[:60]
    return (kok or varsayilan) + uz.lower()


def gh(*args, kontrol=True):
    r = subprocess.run(["gh", *args], capture_output=True, text=True)
    if kontrol and r.returncode != 0:
        raise RuntimeError(f"gh {' '.join(args[:3])}: {r.stderr.strip()[:300]}")
    return r


def sha256(yol):
    h = hashlib.sha256()
    with open(yol, "rb") as f:
        for parca in iter(lambda: f.read(1 << 20), b""):
            h.update(parca)
    return h.hexdigest()


def isle(oge, site, veri):
    meta_yol = oge / "meta.json"
    if not meta_yol.is_file() or meta_yol.stat().st_size > 20_000:
        raise Red("meta.json yok ya da çok büyük")
    try:
        meta = json.loads(meta_yol.read_text(encoding="utf-8"))
    except Exception:
        raise Red("meta.json okunamadı")
    if not isinstance(meta, dict):
        raise Red("meta.json biçimi hatalı")

    pid = meta.get("id")
    if not isinstance(pid, str) or not ID_DESEN.match(pid) or pid != oge.name:
        raise Red("geçersiz proje kimliği")
    tag = f"p-{pid}"
    projeler = veri["projeler"]
    mevcut = next((p for p in projeler if p["id"] == pid), None)

    islem = meta.get("islem", "ekle")
    if islem == "sil":
        if not mevcut:
            raise Red("silinecek proje bulunamadı")
        gh("release", "delete", tag, "--yes", "--cleanup-tag", "-R", REPO, kontrol=False)
        if mevcut.get("kapak"):
            k = site / mevcut["kapak"]
            if k.is_file() and k.resolve().is_relative_to((site / "assets" / "kapak").resolve()):
                k.unlink()
        projeler.remove(mevcut)
        return f"silindi: {pid}"
    if islem != "ekle":
        raise Red("bilinmeyen işlem")

    ad = temiz_metin(meta.get("ad"), "Ad", 60)
    aciklama = temiz_metin(meta.get("aciklama", ""), "Açıklama", 400, bos_olabilir=True)
    kategori = meta.get("kategori")
    if kategori not in KATEGORILER:
        raise Red("geçersiz kategori")

    # yüklenen dosyaları uzantıya göre bul; başka hiçbir dosyayı kabul etme
    dosyalar, kapak = [], None
    for f in sorted(oge.iterdir()):
        if f.name == "meta.json":
            continue
        if f.is_symlink() or not f.is_file():
            raise Red("beklenmeyen dosya türü")
        uz = f.suffix.lower()
        if uz in PLATFORM:
            dosyalar.append(f)
        elif f.stem == "kapak" and uz in KAPAK_IMZA:
            kapak = f
        else:
            raise Red(f"izin verilmeyen dosya: yalnızca .apk, .exe ve kapak görseli")
    if not dosyalar and not mevcut:
        raise Red("yeni projede en az bir .apk ya da .exe olmalı")
    if len(dosyalar) > 2:
        raise Red("bir yüklemede en fazla iki dosya olabilir")

    yeni_dosyalar = []
    for f in dosyalar:
        uz = f.suffix.lower()
        boyut = f.stat().st_size
        if boyut == 0 or boyut > EN_FAZLA_DOSYA:
            raise Red(f"{f.name}: dosya boyutu 1 bayt ile 95 MB arasında olmalı")
        if not imza_dogru(f, IMZA[uz]):
            raise Red(f"{f.name}: dosyanın içi uzantısıyla uyuşmuyor (gerçek bir {uz} değil)")
        yeni_dosyalar.append((f, uz, guvenli_ad(f.name, pid), boyut))
    if len({PLATFORM[u] for _, u, _, _ in yeni_dosyalar}) != len(yeni_dosyalar):
        raise Red("aynı platform için iki dosya yüklenemez")

    if kapak is not None:
        uz = kapak.suffix.lower()
        if kapak.stat().st_size > EN_FAZLA_KAPAK:
            raise Red("kapak görseli en fazla 2 MB olabilir")
        if not imza_dogru(kapak, KAPAK_IMZA[uz]):
            raise Red("kapak görseli bozuk ya da uzantısıyla uyuşmuyor")

    # --- buraya kadar her şey denetlendi; şimdi yayınla ---
    var = gh("release", "view", tag, "-R", REPO, "--json", "assets", kontrol=False)
    eski_varliklar = [a["name"] for a in json.loads(var.stdout)["assets"]] if var.returncode == 0 else []
    if var.returncode != 0 and yeni_dosyalar:
        gh("release", "create", tag, "-R", REPO, "--title", ad, "--notes", "Projex üzerinden yayınlandı.", "--latest=false")

    kayit = mevcut or {"id": pid, "dosyalar": [], "kapak": None, "eklenme": simdi()}
    for f, uz, guvenli, boyut in yeni_dosyalar:
        hedef = f.with_name(guvenli)
        if hedef != f:
            f.rename(hedef)
        gh("release", "upload", tag, str(hedef), "--clobber", "-R", REPO)
        platform = PLATFORM[uz]
        for eski in [d for d in kayit["dosyalar"] if d["platform"] == platform]:
            if eski["ad"] != guvenli and eski["ad"] in eski_varliklar:
                gh("release", "delete-asset", tag, eski["ad"], "--yes", "-R", REPO, kontrol=False)
            kayit["dosyalar"].remove(eski)
        kayit["dosyalar"].append({
            "platform": platform, "ad": guvenli,
            "url": f"https://github.com/{REPO}/releases/download/{tag}/{guvenli}",
            "boyut": boyut, "sha256": sha256(hedef),
        })
    kayit["dosyalar"].sort(key=lambda d: d["platform"])

    if kapak is not None:
        klasor = site / "assets" / "kapak"
        klasor.mkdir(parents=True, exist_ok=True)
        for eski in klasor.glob(f"{pid}.*"):
            eski.unlink()
        hedef = klasor / f"{pid}{'.jpg' if kapak.suffix.lower() == '.jpeg' else kapak.suffix.lower()}"
        hedef.write_bytes(kapak.read_bytes())
        kayit["kapak"] = hedef.relative_to(site).as_posix()

    kayit.update({"ad": ad, "aciklama": aciklama, "kategori": kategori, "guncelleme": simdi()})
    if not mevcut:
        projeler.append(kayit)
    return f"{'güncellendi' if mevcut else 'eklendi'}: {pid} ({', '.join(d['platform'] for d in kayit['dosyalar'])})"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--inbox", required=True)
    ap.add_argument("--site", required=True)
    a = ap.parse_args()
    inbox, site = Path(a.inbox), Path(a.site)
    veri_yol = site / "data" / "projects.json"
    veri = json.loads(veri_yol.read_text(encoding="utf-8")) if veri_yol.is_file() else {"projeler": []}

    sonuc, redler = [], []
    ogeler = sorted(p for p in inbox.iterdir() if p.is_dir() and not p.is_symlink()) if inbox.is_dir() and not inbox.is_symlink() else []
    for oge in ogeler:
        try:
            sonuc.append(isle(oge, site, veri))
        except Red as e:
            redler.append(f"{oge.name}: {e}")
        except Exception as e:  # beklenmeyen hata: ayrıntıyı günlüğe yaz, yöneticiye kısa göster
            print(f"::error::{oge.name}: {e}", file=sys.stderr)
            redler.append(f"{oge.name}: yayınlanırken bir hata oldu, Actions günlüğüne bak")

    veri["projeler"].sort(key=lambda p: p.get("guncelleme", ""), reverse=True)
    veri["guncelleme"] = simdi()
    veri_yol.parent.mkdir(parents=True, exist_ok=True)
    veri_yol.write_text(json.dumps(veri, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    ozet = ["## Projex yayın sonucu", ""] + [f"- ✅ {s}" for s in sonuc] + [f"- ❌ {r}" for r in redler]
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as f:
            f.write("\n".join(ozet) + "\n")
    print("\n".join(ozet))
    Path(os.environ.get("RUNNER_TEMP", "/tmp"), "projex-red.txt").write_text("\n".join(redler), encoding="utf-8")


if __name__ == "__main__":
    main()
