// /api/commune.js
// Infos officielles d'une commune via l'API Géo (geo.api.gouv.fr) : nom, population, département, région, contour centre.
// Gratuit, sans clé.
// Appel front : /api/commune?citycode=33063

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  if (req.method === "OPTIONS") return res.status(200).end();

  const citycode = (req.query.citycode || "").toString().trim();
  if (!/^\d{5}$|^\d[AB]\d{3}$/.test(citycode)) {
    return res.status(400).json({ error: "Paramètre 'citycode' invalide." });
  }

  try {
    const fields = "nom,code,codesPostaux,population,departement,region,centre";
    const url = "https://geo.api.gouv.fr/communes/" + encodeURIComponent(citycode) + "?fields=" + fields;
    const r = await fetch(url, { headers: { accept: "application/json" } });
    if (!r.ok) throw new Error("Géo " + r.status);
    const c = await r.json();
    return res.status(200).json({
      citycode: c.code,
      nom: c.nom,
      population: c.population || null,
      codesPostaux: c.codesPostaux || [],
      departement: c.departement ? c.departement.nom + " (" + c.departement.code + ")" : null,
      region: c.region ? c.region.nom : null,
      lat: c.centre ? c.centre.coordinates[1] : null,
      lon: c.centre ? c.centre.coordinates[0] : null,
      source: "API Géo (geo.api.gouv.fr)",
      generatedAt: new Date().toISOString()
    });
  } catch (e) {
    return res.status(502).json({ error: "Échec récupération commune", detail: String(e.message || e) });
  }
}
