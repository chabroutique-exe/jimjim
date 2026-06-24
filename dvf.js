// /api/dvf.js
// Récupère les ventes réelles (DVF - Demandes de Valeurs Foncières, DGFiP via Etalab)
// pour une commune, filtre le RÉSIDENTIEL (Appartement / Maison) sur N années,
// et calcule des statistiques de marché : prix médian au m², nombre de ventes, etc.
//
// Source : open-data, gratuit, sans clé.
// Appel front : /api/dvf?citycode=33063&years=3&type=Appartement
//
// citycode = code INSEE de la commune (5 chiffres), obtenu via /api/geocode.

const ETALAB_BASE = "https://app.dvf.etalab.gouv.fr/api";

function toNum(v) {
  if (v == null || v === "None" || v === "nan") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function median(arr) {
  if (!arr.length) return null;
  const s = [...arr].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

function percentile(arr, p) {
  if (!arr.length) return null;
  const s = [...arr].sort((a, b) => a - b);
  const idx = Math.min(s.length - 1, Math.floor((p / 100) * s.length));
  return s[idx];
}

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  if (req.method === "OPTIONS") return res.status(200).end();

  const citycode = (req.query.citycode || "").toString().trim();
  const years = Math.min(5, Math.max(1, Number(req.query.years || 3)));
  const typeFilter = (req.query.type || "").toString().trim(); // "Appartement", "Maison" ou vide = les deux

  if (!/^\d{5}$|^\d[AB]\d{3}$/.test(citycode)) {
    return res.status(400).json({ error: "Paramètre 'citycode' invalide (code INSEE 5 caractères attendu)." });
  }

  try {
    // L'API Etalab expose les mutations par commune.
    const url = ETALAB_BASE + "/mutations3/" + encodeURIComponent(citycode);
    const r = await fetch(url, { headers: { accept: "application/json" } });
    if (!r.ok) throw new Error("DVF Etalab " + r.status);
    const payload = await r.json();
    const mutations = Array.isArray(payload.mutations) ? payload.mutations : [];

    const cutoff = new Date();
    cutoff.setFullYear(cutoff.getFullYear() - years);

    // On ne garde que le résidentiel vendu (Vente), avec surface et prix exploitables.
    const ppm2 = { Appartement: [], Maison: [] };
    const prices = { Appartement: [], Maison: [] };
    const surfaces = { Appartement: [], Maison: [] };
    let lastDate = null;

    for (const m of mutations) {
      const nature = m.nature_mutation;
      const type = m.type_local;
      if (nature !== "Vente") continue;
      if (type !== "Appartement" && type !== "Maison") continue;
      if (typeFilter && type !== typeFilter) continue;

      const d = m.date_mutation ? new Date(m.date_mutation) : null;
      if (d && d < cutoff) continue;
      if (d && (!lastDate || d > lastDate)) lastDate = d;

      const valeur = toNum(m.valeur_fonciere);
      const surf = toNum(m.surface_reelle_bati);
      const pieces = toNum(m.nombre_pieces_principales);
      // Filtre qualité : surface plausible, prix plausible, au moins 1 pièce
      if (!valeur || !surf || surf < 9 || surf > 1000) continue;
      if (valeur < 10000 || valeur > 5000000) continue;
      if (pieces != null && pieces > 30) continue;

      const unit = valeur / surf;
      if (unit < 200 || unit > 25000) continue; // garde-fou anti-aberrations

      ppm2[type].push(unit);
      prices[type].push(valeur);
      surfaces[type].push(surf);
    }

    function block(type) {
      const arr = ppm2[type];
      return {
        ventes: arr.length,
        prixMedianM2: arr.length ? Math.round(median(arr)) : null,
        prixMoyenM2: arr.length ? Math.round(arr.reduce((a, b) => a + b, 0) / arr.length) : null,
        p25M2: arr.length ? Math.round(percentile(arr, 25)) : null,
        p75M2: arr.length ? Math.round(percentile(arr, 75)) : null,
        prixMedianBien: prices[type].length ? Math.round(median(prices[type])) : null,
        surfaceMedianne: surfaces[type].length ? Math.round(median(surfaces[type])) : null
      };
    }

    const appart = block("Appartement");
    const maison = block("Maison");
    const totalVentes = appart.ventes + maison.ventes;

    return res.status(200).json({
      citycode,
      periodeAnnees: years,
      typeFiltre: typeFilter || "Appartement+Maison",
      totalVentes,
      derniereVente: lastDate ? lastDate.toISOString().slice(0, 10) : null,
      appartement: appart,
      maison: maison,
      // repère synthétique pondéré utilisable directement par le scoring
      repereM2: (() => {
        const a = appart.prixMedianM2, m = maison.prixMedianM2;
        if (a && m) return Math.round((a * appart.ventes + m * maison.ventes) / totalVentes);
        return a || m || null;
      })(),
      fiabilite: totalVentes >= 30 ? "élevée" : totalVentes >= 10 ? "moyenne" : "faible",
      source: "DVF / DGFiP via Etalab (app.dvf.etalab.gouv.fr) - Licence Ouverte 2.0",
      avertissement: "Données semestrielles, hors Alsace-Moselle et Mayotte. Médiane = repère, pas une expertise.",
      generatedAt: new Date().toISOString()
    });
  } catch (e) {
    return res.status(502).json({ error: "Échec récupération DVF", detail: String(e.message || e), citycode });
  }
}
