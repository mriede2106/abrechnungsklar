// GET /.netlify/functions/verify-payment?session_id=cs_…
// Sagt der Seite, ob das Upload-Formular freigeschaltet werden darf.
import { pruefeZahlung, json } from "../lib/zahlung.mjs";

export default async (req) => {
  const sessionId = new URL(req.url).searchParams.get("session_id");
  const r = await pruefeZahlung(sessionId);
  return json(
    { bezahlt: r.ok, fehler: r.fehler, paket: r.paket, label: r.label, uebrig: r.uebrig, email: r.email },
    r.status
  );
};
