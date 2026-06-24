// /api/geocode.js
// Géocode une adresse ou une commune via la Base Adresse Nationale (BAN).
// Gratuit, sans clé. Renvoie coordonnées + code INSEE + ville.
// Appel front : /api/geocode?q=12 rue Sainte-Catherine Bordeaux

export default async function handler(req, res) {
  // CORS : autorise l'appel depuis ton interface
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  if (req.method === "OPTIONS") return res.status(200).end();

  const q = (req.query.q || "").toString().trim();
  if (!q) return res.status(400).json({ error: "Paramètre 'q' manquant (adresse ou commune)." });

  try {
    const url = "https://api-adresse.data.gouv.fr/search/?q=" + encodeURIComponent(q) + "&limit=1";
    const r = await fetch(url, { headers: { accept: "application/json" } });
    if (!r.ok) throw new Error("BAN " + r.status);
    const data = await r.json();
    const feat = data.features && data.features[0];
    if (!feat) return res.status(404).json({ error: "Adresse introuvable." });

    const p = feat.properties;
    const [lon, lat] = feat.geometry.coordinates;
    return res.status(200).json({
      query: q,
      label: p.label,
      city: p.city,
      postcode: p.postcode,
      citycode: p.citycode,   // code INSEE, clé pour croiser DVF / INSEE
      type: p.type,
      score: p.score,
      lat, lon,
      source: "BAN (adresse.data.gouv.fr)",
      generatedAt: new Date().toISOString()
    });
  } catch (e) {
    return res.status(502).json({ error: "Échec géocodage", detail: String(e.message || e) });
  }
}
