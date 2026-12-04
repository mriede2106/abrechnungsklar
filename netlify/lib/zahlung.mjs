// Abrechnungsfest – Zahlungslogik (Stripe-REST-API, ohne npm-Abhängigkeit)
// Umgebungsvariablen in Netlify:
//   STRIPE_SECRET_KEY  sk_test_… zum Testen, später sk_live_…
//   SITE_URL           optional, z. B. https://abrechnungsklar.netlify.app

// Pakete passend zur Auswahl "Wohneinheiten im Objekt" im Formular
export const PAKETE = {
  s: { name: "Abrechnungsfest – Prüfung 1–2 Wohneinheiten", label: "1–2 Wohneinheiten", betrag: 2900, maxEinheiten: 2 },
  m: { name: "Abrechnungsfest – Prüfung 3–6 Wohneinheiten", label: "3–6 Wohneinheiten", betrag: 4900, maxEinheiten: 6 },
  l: { name: "Abrechnungsfest – Prüfung 7–12 Wohneinheiten", label: "7–12 Wohneinheiten", betrag: 7900, maxEinheiten: 12 },
};

// Wie oft ein Kauf eine Prüfung auslösen darf (z. B. falls die falsche Datei hochgeladen wurde)
export const MAX_LAEUFE = 3;

const API = "https://api.stripe.com/v1";

export async function stripe(method, path, params, fetchImpl = fetch) {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error("STRIPE_SECRET_KEY ist nicht gesetzt");
  const res = await fetchImpl(API + path, {
    method,
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: params && method !== "GET" ? new URLSearchParams(params) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error?.message || `Stripe ${res.status}`);
  return data;
}

export function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

const SESSION_RE = /^cs_(test|live)_[A-Za-z0-9]+$/;

// "1–2" -> 1, "3–6" -> 3, "7–12" -> 7, "mehr als 12" -> 13
export function untereGrenze(wohneinheiten) {
  const s = String(wohneinheiten || "");
  if (/mehr/i.test(s)) return 13;
  const m = s.match(/\d+/);
  return m ? parseInt(m[0], 10) : NaN;
}

/** Prüft, ob bezahlt wurde und noch Prüfläufe übrig sind. Verbraucht nichts. */
export async function pruefeZahlung(sessionId, fetchImpl = fetch) {
  if (!sessionId || !SESSION_RE.test(sessionId)) {
    return { ok: false, status: 400, fehler: "Keine gültige Zahlungsreferenz." };
  }
  let session;
  try {
    session = await stripe("GET", `/checkout/sessions/${sessionId}?expand[]=payment_intent.latest_charge`, null, fetchImpl);
  } catch {
    return { ok: false, status: 404, fehler: "Zahlung nicht gefunden." };
  }
  if (session.payment_status !== "paid") {
    return { ok: false, status: 402, fehler: "Die Zahlung ist noch nicht abgeschlossen." };
  }
  const pi = session.payment_intent;
  const paketKey = session.metadata?.paket;
  const paket = PAKETE[paketKey];
  if (!pi || !paket) return { ok: false, status: 500, fehler: "Zahlungsdaten unvollständig." };
  if (pi.status === "canceled" || (pi.latest_charge && pi.latest_charge.refunded)) {
    return { ok: false, status: 403, fehler: "Diese Zahlung wurde erstattet." };
  }
  const laeufe = parseInt(pi.metadata?.laeufe || "0", 10);
  const uebrig = Math.max(0, MAX_LAEUFE - laeufe);
  return {
    ok: uebrig > 0,
    status: uebrig > 0 ? 200 : 403,
    fehler: uebrig > 0 ? undefined : "Für diesen Kauf wurden alle Prüfläufe bereits genutzt.",
    paket: paketKey,
    label: paket.label,
    maxEinheiten: paket.maxEinheiten,
    laeufe,
    uebrig,
    email: session.customer_details?.email || null,
    paymentIntentId: pi.id,
  };
}

/** Wie pruefeZahlung, prüft zusätzlich, ob die Wohneinheiten zum Paket passen. */
export async function pruefeZahlungFuerObjekt(sessionId, wohneinheiten, fetchImpl = fetch) {
  const r = await pruefeZahlung(sessionId, fetchImpl);
  if (!r.ok) return r;
  const n = untereGrenze(wohneinheiten);
  if (Number.isFinite(n) && n > r.maxEinheiten) {
    return { ...r, ok: false, status: 403, fehler: `Gekauft wurde das Paket ${r.label}, angegeben sind ${wohneinheiten} Wohneinheiten.` };
  }
  return r;
}

/** Nach erfolgreich gestarteter Prüfung aufrufen: zählt einen Prüflauf hoch. */
export async function laufVerbrauchen(paymentIntentId, bisherigeLaeufe, fetchImpl = fetch) {
  await stripe("POST", `/payment_intents/${paymentIntentId}`, {
    "metadata[laeufe]": String(bisherigeLaeufe + 1),
    "metadata[letzter_lauf]": new Date().toISOString(),
  }, fetchImpl);
}
