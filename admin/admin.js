"use strict";
/* Projex yönetim paneli.
   Sunucu yok: tarayıcı GitHub API'sine doğrudan konuşur. Yükleme "yukleme" dalına
   tek bir commit olarak gider, gerisini .github/workflows/yayinla.yml yapar.
   Güvenlik: token yalnızca sessionStorage'da; sayfadaki tüm dinamik metin textContent ile yazılır. */

const REPO = "Enskygr234/Projex";
const API = "https://api.github.com";
const DAL = "yukleme";
const EN_FAZLA = 95 * 1024 * 1024;
const KAPAK_EN_FAZLA = 2 * 1024 * 1024;
const KATEGORI = { oyun: "Oyunlar", uygulama: "Uygulamalar", arac: "Araçlar", diger: "Diğer" };
const PLATFORM = { apk: "android", exe: "windows" };
const PLATFORM_AD = { android: "Android", windows: "Windows" };

const $ = id => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const mb = b => (b / 1048576).toLocaleString("tr-TR", { maximumFractionDigits: 1 }) + " MB";

/* ---------- oturum ---------- */
let TOKEN = null;
try { TOKEN = sessionStorage.getItem("projex-token"); } catch (e) {}

async function gh(yol, secenek = {}) {
  const r = await fetch(API + yol, {
    ...secenek,
    headers: {
      "Authorization": "Bearer " + TOKEN,
      "Accept": "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      ...(secenek.body ? { "Content-Type": "application/json" } : {}),
    },
    cache: "no-store",
    referrerPolicy: "no-referrer",
  });
  if (r.status === 401) { cikis("Oturum geçersiz. Token'ın süresi dolmuş ya da silinmiş olabilir."); throw new Error("401"); }
  return r;
}

async function girisDene(t) {
  TOKEN = t;
  const r = await gh(`/repos/${REPO}`);
  if (!r.ok) throw new Error("Bu token Projex reposunu göremiyor. Repository access ayarında Projex seçili mi?");
  const repo = await r.json();
  if (!repo.permissions || !repo.permissions.push) throw new Error("Bu token'ın Projex'e yazma izni yok. Contents: Read and write olmalı.");
  try { sessionStorage.setItem("projex-token", t); } catch (e) {}
}

function cikis(mesaj) {
  TOKEN = null;
  try { sessionStorage.removeItem("projex-token"); } catch (e) {}
  $("uygulama").hidden = true; $("giris").hidden = false;
  $("token").value = ""; $("girisHata").textContent = mesaj || "";
}

$("girisForm").addEventListener("submit", async e => {
  e.preventDefault();
  const t = $("token").value.trim();
  $("girisHata").textContent = "";
  if (!/^(github_pat_|ghp_)[A-Za-z0-9_]{20,}$/.test(t)) { $("girisHata").textContent = "Bu bir GitHub token'ına benzemiyor."; return; }
  try { await girisDene(t); $("token").value = ""; ac(); }
  catch (err) { if (err.message !== "401") $("girisHata").textContent = err.message; TOKEN = null; }
});
$("cikis").addEventListener("click", () => cikis());

function ac() { $("giris").hidden = true; $("uygulama").hidden = false; listele(); }

/* ---------- yardımcılar ---------- */
const TR = { "ç": "c", "ğ": "g", "ı": "i", "i̇": "i", "ö": "o", "ş": "s", "ü": "u" };
function slug(s) {
  return s.toLocaleLowerCase("tr-TR").replace(/[çğıöşü]|i̇/g, c => TR[c] || c)
    .normalize("NFKD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/, "");
}
const gecerliId = s => /^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/.test(s);

async function imza(file, n = 12) { return new Uint8Array(await file.slice(0, n).arrayBuffer()); }
const basla = (b, dizi) => dizi.every((v, i) => b[i] === v);
async function dosyaDenetle(f) {
  const uz = (f.name.split(".").pop() || "").toLowerCase();
  if (!PLATFORM[uz]) return "Yalnızca .apk ve .exe yüklenebilir.";
  if (f.size === 0 || f.size > EN_FAZLA) return "Dosya en fazla 95 MB olabilir.";
  const b = await imza(f);
  if (uz === "apk" && !basla(b, [0x50, 0x4b, 0x03, 0x04])) return "Bu dosya gerçek bir APK değil.";
  if (uz === "exe" && !basla(b, [0x4d, 0x5a])) return "Bu dosya gerçek bir EXE değil.";
  return null;
}
async function kapakDenetle(f) {
  const uz = (f.name.split(".").pop() || "").toLowerCase();
  if (!["png", "jpg", "jpeg", "webp"].includes(uz)) return "Kapak PNG, JPG ya da WEBP olmalı.";
  if (f.size > KAPAK_EN_FAZLA) return "Kapak en fazla 2 MB olabilir.";
  const b = await imza(f);
  const ok = uz === "png" ? basla(b, [0x89, 0x50, 0x4e, 0x47]) : uz === "webp" ? basla(b, [0x52, 0x49, 0x46, 0x46]) && basla(b.slice(8), [0x57, 0x45, 0x42, 0x50]) : basla(b, [0xff, 0xd8, 0xff]);
  return ok ? null : "Kapak görseli bozuk ya da uzantısıyla uyuşmuyor.";
}
function base64(file) {
  return new Promise((ok, red) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result).split(",")[1] || "");
    r.onerror = () => red(new Error("Dosya okunamadı."));
    r.readAsDataURL(file);
  });
}
const utf8b64 = s => { const b = new TextEncoder().encode(s); let t = ""; for (let i = 0; i < b.length; i += 0x8000) t += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(t); };

/* ---------- form ---------- */
let secilenler = [], kapakDosya = null, idElle = false, projeler = [];

async function dosyalariAl(list) {
  const yeni = [...list].slice(0, 2);
  secilenler = [];
  const ul = $("secilen"); ul.replaceChildren();
  for (const f of yeni) {
    const hata = await dosyaDenetle(f);
    const uz = f.name.split(".").pop().toLowerCase();
    const li = el("li");
    const sol = el("span"); sol.append(el("span", "tag " + (PLATFORM[uz] || ""), PLATFORM_AD[PLATFORM[uz]] || "?"), document.createTextNode(" " + f.name));
    li.append(sol, el("span", hata ? "bad" : "muted", hata || mb(f.size)));
    ul.append(li);
    if (!hata) secilenler.push(f);
  }
  const plats = secilenler.map(f => PLATFORM[f.name.split(".").pop().toLowerCase()]);
  if (new Set(plats).size !== plats.length) { $("formHata").textContent = "Aynı platform için iki dosya seçtin; birini çıkar."; secilenler = []; }
  if (secilenler[0] && !$("ad").value) { $("ad").value = secilenler[0].name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").replace(/([a-zçğıöşü])([A-ZÇĞİÖŞÜ])/g, "$1 $2").slice(0, 60); adDegisti(); }
}
$("dosya").addEventListener("change", e => { $("formHata").textContent = ""; dosyalariAl(e.target.files); });
const drop = $("drop");
["dragenter", "dragover"].forEach(t => drop.addEventListener(t, () => drop.classList.add("ust")));
["dragleave", "drop"].forEach(t => drop.addEventListener(t, () => drop.classList.remove("ust")));

function adDegisti() {
  if (!idElle) $("pid").value = slug($("ad").value);
  guncelNot();
}
$("ad").addEventListener("input", adDegisti);
$("pid").addEventListener("input", () => { idElle = true; guncelNot(); });
$("aciklama").addEventListener("input", () => { $("sayac").textContent = $("aciklama").value.length; });
function guncelNot() {
  const p = projeler.find(x => x.id === $("pid").value);
  $("guncelNot").hidden = !p;
  if (p) $("guncelNot").textContent = `“${p.ad}” zaten yayında. Yayınlarsan bilgileri güncellenir; yeni dosya seçtiysen aynı platformdaki eski dosyanın yerini alır.`;
  $("formBaslik").textContent = p ? "Projeyi güncelle" : "Proje yayınla";
}
let kapakUrl = null;
$("kapak").addEventListener("change", async e => {
  const f = e.target.files[0]; kapakDosya = null; $("kapakOn").hidden = true; $("formHata").textContent = "";
  if (kapakUrl) { URL.revokeObjectURL(kapakUrl); kapakUrl = null; }
  if (!f) return;
  const h = await kapakDenetle(f);
  if (h) { $("formHata").textContent = h; e.target.value = ""; return; }
  kapakDosya = f; kapakUrl = URL.createObjectURL(f); $("kapakOn").src = kapakUrl; $("kapakOn").hidden = false;
});
function formuTemizle() {
  $("yukleForm").reset(); secilenler = []; kapakDosya = null; idElle = false;
  $("secilen").replaceChildren(); $("kapakOn").hidden = true; $("sayac").textContent = "0"; $("formHata").textContent = "";
  guncelNot();
}
$("temizleBtn").addEventListener("click", formuTemizle);

/* ---------- ilerleme ---------- */
function adimlar(liste) {
  const ol = $("adimlar"); ol.hidden = false; ol.replaceChildren(...liste.map(t => el("li", "", t)));
  return {
    set(i, durum, metin) { const li = ol.children[i]; li.className = durum; if (metin) li.textContent = metin; },
    ekle(metin, durum) { const li = el("li", durum || "", metin); ol.append(li); return li; },
  };
}

/* ---------- yükleme: tek commit ---------- */
async function commitAt(dosyalar, mesaj, ad) {
  for (let deneme = 0; deneme < 2; deneme++) {
    let r = await gh(`/repos/${REPO}/git/ref/heads/${DAL}`);
    let dalVar = r.ok, taban;
    if (dalVar) taban = (await r.json()).object.sha;
    else {
      r = await gh(`/repos/${REPO}/git/ref/heads/main`);
      if (!r.ok) throw new Error("main dalı bulunamadı.");
      taban = (await r.json()).object.sha;
    }
    const c = await (await gh(`/repos/${REPO}/git/commits/${taban}`)).json();
    const agac = [];
    for (const d of dosyalar) {
      ad && ad(d.yol);
      const b = await gh(`/repos/${REPO}/git/blobs`, { method: "POST", body: JSON.stringify({ content: d.icerik, encoding: "base64" }) });
      if (!b.ok) throw new Error(b.status === 422 ? "GitHub dosyayı kabul etmedi (çok büyük olabilir)." : "Dosya yüklenemedi (" + b.status + ").");
      agac.push({ path: d.yol, mode: "100644", type: "blob", sha: (await b.json()).sha });
    }
    const t = await gh(`/repos/${REPO}/git/trees`, { method: "POST", body: JSON.stringify({ base_tree: c.tree.sha, tree: agac }) });
    if (!t.ok) throw new Error("Dosya ağacı oluşturulamadı.");
    const yeni = await gh(`/repos/${REPO}/git/commits`, { method: "POST", body: JSON.stringify({ message: mesaj, tree: (await t.json()).sha, parents: [taban] }) });
    if (!yeni.ok) throw new Error("Commit oluşturulamadı.");
    const sha = (await yeni.json()).sha;
    const ref = dalVar
      ? await gh(`/repos/${REPO}/git/refs/heads/${DAL}`, { method: "PATCH", body: JSON.stringify({ sha, force: false }) })
      : await gh(`/repos/${REPO}/git/refs`, { method: "POST", body: JSON.stringify({ ref: `refs/heads/${DAL}`, sha }) });
    if (ref.ok) return sha;
    if (deneme === 1) throw new Error("Yükleme kaydedilemedi, tekrar dene.");
    // arada yayınlama hattı dalı boşalttı ya da başka yükleme geldi: baştan dene
  }
}

async function bekle(sha, ad) {
  const bitis = Date.now() + 15 * 60 * 1000;
  let run = null;
  while (Date.now() < bitis) {
    await new Promise(r => setTimeout(r, 4000));
    const r = await gh(`/repos/${REPO}/actions/runs?head_sha=${sha}&per_page=5`);
    if (!r.ok) continue;
    run = (await r.json()).workflow_runs.find(w => w.path.endsWith("yayinla.yml")) || null;
    if (!run) { ad("GitHub işi başlatıyor…"); continue; }
    if (run.status !== "completed") { ad(run.status === "queued" ? "Sırada bekliyor…" : "GitHub dosyayı denetliyor ve yayınlıyor…"); continue; }
    return run;
  }
  return run;
}

async function redNedenleri(run) {
  try {
    const j = await (await gh(`/repos/${REPO}/actions/runs/${run.id}/jobs`)).json();
    const nedenler = [];
    for (const job of j.jobs || []) {
      const a = await gh(`/repos/${REPO}/check-runs/${job.id}/annotations`);
      if (!a.ok) continue;
      for (const x of await a.json()) if (x.title === "Reddedildi" || x.annotation_level === "failure") nedenler.push(x.message);
    }
    return [...new Set(nedenler)].filter(m => m && !/Process completed with exit code/.test(m));
  } catch (e) { return []; }
}

async function gonder(meta, dosyalar, basliklar) {
  const btn = $("yayinlaBtn"); btn.disabled = true;
  const a = adimlar(basliklar);
  try {
    a.set(0, "calisiyor");
    const parcalar = [];
    for (const d of dosyalar) parcalar.push({ yol: d.yol, icerik: await base64(d.file) });
    parcalar.push({ yol: `inbox/${meta.id}/meta.json`, icerik: utf8b64(JSON.stringify(meta, null, 2)) });
    a.set(0, "tamam"); a.set(1, "calisiyor");
    const sha = await commitAt(parcalar, `Projex: ${meta.islem} ${meta.id}`, y => a.set(1, "calisiyor", "Yükleniyor: " + y.split("/").pop()));
    a.set(1, "tamam", "GitHub'a yüklendi"); a.set(2, "calisiyor");
    const run = await bekle(sha, t => a.set(2, "calisiyor", t));
    if (!run) { a.set(2, "hata", "GitHub zamanında yanıt vermedi. Actions sekmesinden kontrol et."); return false; }
    if (run.conclusion === "success") {
      a.set(2, "tamam", meta.islem === "sil" ? "Silindi" : "Yayınlandı");
      a.ekle("Site 1-2 dakika içinde güncellenir.", "tamam");
      return true;
    }
    a.set(2, "hata", "GitHub yüklemeyi reddetti.");
    const nedenler = await redNedenleri(run);
    nedenler.forEach(n => a.ekle(n, "hata"));
    const li = a.ekle("", "hata"); const link = el("a", "", "Ayrıntılar için Actions kaydını aç");
    link.href = run.html_url; link.target = "_blank"; link.rel = "noopener noreferrer"; li.append(link);
    return false;
  } catch (e) {
    if (e.message !== "401") a.ekle(e.message || "Bir şeyler ters gitti.", "hata");
    return false;
  } finally { btn.disabled = false; }
}

$("yukleForm").addEventListener("submit", async e => {
  e.preventDefault();
  $("formHata").textContent = "";
  const ad = $("ad").value.trim(), id = $("pid").value.trim(), mevcut = projeler.find(p => p.id === id);
  if (!secilenler.length && !mevcut) return $("formHata").textContent = "Bir .apk ya da .exe seç.";
  if (!ad) return $("formHata").textContent = "Projeye bir ad ver.";
  if (!gecerliId(id)) return $("formHata").textContent = "Proje kimliği yalnızca küçük harf, rakam ve tire içerebilir.";
  const meta = { islem: "ekle", id, ad, aciklama: $("aciklama").value.trim(), kategori: $("kategori").value };
  const dosyalar = secilenler.map(f => ({ yol: `inbox/${id}/${f.name.replace(/[^A-Za-z0-9._-]/g, "-")}`, file: f }));
  if (kapakDosya) dosyalar.push({ yol: `inbox/${id}/kapak.${kapakDosya.name.split(".").pop().toLowerCase()}`, file: kapakDosya });
  const ok = await gonder(meta, dosyalar, ["Dosyalar hazırlanıyor", "GitHub'a yükleniyor", "Denetleniyor ve yayınlanıyor"]);
  if (ok) { formuTemizle(); setTimeout(listele, 1500); }
});

/* ---------- liste ---------- */
async function listele() {
  const ul = $("projeler");
  try {
    const r = await gh(`/repos/${REPO}/contents/data/projects.json?ref=main`, { headers: {} });
    if (r.status === 404) { projeler = []; ul.replaceChildren(el("li", "muted", "Henüz proje yok. İlkini soldan yayınla.")); return; }
    const j = await r.json();
    const metin = new TextDecoder().decode(Uint8Array.from(atob(j.content.replace(/\n/g, "")), c => c.charCodeAt(0)));
    projeler = (JSON.parse(metin).projeler || []);
  } catch (e) { ul.replaceChildren(el("li", "muted", "Liste alınamadı.")); return; }
  guncelNot();
  if (!projeler.length) { ul.replaceChildren(el("li", "muted", "Henüz proje yok. İlkini soldan yayınla.")); return; }
  ul.replaceChildren(...projeler.map(p => {
    const li = el("li", "p"), bilgi = el("div", "bilgi"), alt = el("div", "alt");
    bilgi.append(el("div", "ad", p.ad), alt);
    alt.append(el("span", "", KATEGORI[p.kategori] || "Diğer"));
    (p.dosyalar || []).forEach(d => alt.append(el("span", "tag " + d.platform, PLATFORM_AD[d.platform] || d.platform)));
    const ey = el("div", "eylem");
    const g = el("button", "btn small", "Düzenle"); g.type = "button";
    g.addEventListener("click", () => {
      formuTemizle(); idElle = true;
      $("ad").value = p.ad; $("pid").value = p.id; $("aciklama").value = p.aciklama || ""; $("kategori").value = p.kategori;
      $("sayac").textContent = $("aciklama").value.length; guncelNot(); $("ad").focus();
    });
    const s = el("button", "btn small danger", "Sil"); s.type = "button";
    s.addEventListener("click", async () => {
      $("onayMetin").textContent = `“${p.ad}” siteden ve indirmelerden kaldırılsın mı? Bu geri alınamaz.`;
      $("onay").showModal();
      $("onay").addEventListener("close", async function k() {
        $("onay").removeEventListener("close", k);
        if ($("onay").returnValue !== "evet") return;
        const ok = await gonder({ islem: "sil", id: p.id }, [], ["Hazırlanıyor", "GitHub'a gönderiliyor", "Siliniyor"]);
        if (ok) setTimeout(listele, 1500);
      });
    });
    ey.append(g, s); li.append(bilgi, ey); return li;
  }));
}
$("yenile").addEventListener("click", listele);

/* ---------- başlangıç ---------- */
if (TOKEN) { girisDene(TOKEN).then(ac).catch(err => cikis(err.message === "401" ? "" : err.message)); }
else { $("giris").hidden = false; }
