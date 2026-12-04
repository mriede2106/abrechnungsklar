// POST /.netlify/functions/create-checkout   Body: { "paket": "s" | "m" | "l", "verzicht": true }
// Startet die Zahlung bei Stripe und gibt die Checkout-URL zurück.
import { PAKETE, stripe, json } from "../lib/zahlung.mjs";

export default async (req) => {
  if (req.method !== "POST") return json({ fehler: "Nur POST erlaubt" }, 405);

  const body = await req.json().catch(() => ({}));
  const paket = PAKETE[body.paket];
  if (!paket) return json({ fehler: "Bitte ein Paket wählen." }, 400);
  if (body.verzicht !== true) {
    return json({ fehler: "Bitte bestätigen Sie den sofortigen Beginn der Prüfung." }, 400);
  }

  const site = (process.env.SITE_URL || new URL(req.url).origin).replace(/\/$/, "");
  const zustimmung = new Date().toISOString();

  try {
    const session = await stripe("POST", "/checkout/sessions", {
      mode: "payment",
      locale: "de",
      "line_items[0][quantity]": "1",
      "line_items[0][price_data][currency]": "eur",
      "line_items[0][price_data][unit_amount]": String(paket.betrag),
      "line_items[0][price_data][product_data][name]": paket.name,
      "line_items[0][price_data][product_data][description]":
        "Rechnerische und formale Prüfung einer Nebenkostenabrechnung für ein Objekt und ein Abrechnungsjahr",
      "metadata[paket]": body.paket,
      "metadata[widerruf_zustimmung]": zustimmung,
      "payment_intent_data[metadata][paket]": body.paket,
      "payment_intent_data[metadata][laeufe]": "0",
      "payment_intent_data[metadata][widerruf_zustimmung]": zustimmung,
      "invoice_creation[enabled]": "true",
      billing_address_collection: "required",
      "custom_text[submit][message]":
        "Nach der Zahlung laden Sie Ihre Abrechnung hoch. Sie haben zugestimmt, dass die Prüfung sofort beginnt und Ihr Widerrufsrecht mit vollständiger Ausführung erlischt.",
      success_url: `${site}/?session_id={CHECKOUT_SESSION_ID}#anfrage`,
      cancel_url: `${site}/?abgebrochen=1#angebot`,
    });
    return json({ url: session.url });
  } catch (e) {
    console.error("create-checkout:", e.message);
    return json({ fehler: "Die Bezahlung ist gerade nicht verfügbar. Bitte später erneut versuchen." }, 502);
  }
};
