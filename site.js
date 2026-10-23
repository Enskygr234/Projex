"use strict";
/* Sade başlangıç: data/projects.json'dan kartları kategorilere göre üretir.
   ChatGPT tasarlarken PLAN.md'deki güvenlik kurallarına uymalı. */
const KATEGORI = { oyun: "Oyunlar", uygulama: "Uygulamalar", arac: "Araçlar", diger: "Diğer" };
const EMOJI = { oyun: "🎮", uygulama: "📱", arac: "🧰", diger: "📦" };
const PLATFORM = { android: "Android", windows: "Windows" };
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const guvenliUrl = u => { try { const x = new URL(u, location.href); return x.protocol === "https:" || x.origin === location.origin ? x.href : null; } catch (e) { return null; } };
const mb = b => (b / 1048576).toLocaleString("tr-TR", { maximumFractionDigits: 1 }) + " MB";

let projeler = [], secili = "hepsi";

function kart(p) {
  const k = el("article", "kart"), kapak = el("div", "kapak");
  const src = p.kapak && guvenliUrl(p.kapak);
  if (src) { const img = el("img"); img.src = src; img.alt = ""; img.loading = "lazy"; kapak.append(img); }
  else kapak.textContent = EMOJI[p.kategori] || "📦";
  const ic = el("div", "ic");
  ic.append(el("h2", "", p.ad), el("p", "", p.aciklama || ""));
  const linkler = el("div");
  for (const d of p.dosyalar || []) {
    const href = guvenliUrl(d.url); if (!href) continue;
    const a = el("a", "", `${PLATFORM[d.platform] || "İndir"} için indir · ${mb(d.boyut || 0)}`);
    a.href = href; a.rel = "noopener noreferrer"; a.setAttribute("download", "");
    linkler.append(a);
  }
  ic.append(linkler); k.append(kapak, ic);
  return k;
}

function ciz() {
  const sayilar = { hepsi: projeler.length };
  projeler.forEach(p => { sayilar[p.kategori] = (sayilar[p.kategori] || 0) + 1; });
  const nav = document.getElementById("sekmeler");
  nav.replaceChildren(...[["hepsi", "Hepsi"], ...Object.entries(KATEGORI)].filter(([k]) => sayilar[k]).map(([k, ad]) => {
    const b = el("button", "", `${ad} (${sayilar[k]})`); b.type = "button";
    b.setAttribute("aria-pressed", String(k === secili));
    b.addEventListener("click", () => { secili = k; ciz(); });
    return b;
  }));
  const liste = projeler.filter(p => secili === "hepsi" || p.kategori === secili);
  const alan = document.getElementById("kartlar");
  alan.replaceChildren(...(liste.length ? liste.map(kart) : [el("p", "bos", "Henüz yayınlanmış proje yok.")]));
}

fetch("data/projects.json", { cache: "no-cache" })
  .then(r => r.json())
  .then(j => { projeler = Array.isArray(j.projeler) ? j.projeler.filter(p => p && KATEGORI[p.kategori]) : []; ciz(); })
  .catch(() => { document.getElementById("kartlar").replaceChildren(el("p", "bos", "Projeler yüklenemedi. Sayfayı yenile.")); });
