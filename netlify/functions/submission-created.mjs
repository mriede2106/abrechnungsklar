// Läuft automatisch bei jeder bestätigten (nicht als Spam markierten) Formularanfrage.
// Prüft zuerst die Zahlung, lädt dann die Unterlagen und gibt die Prüfung als Batch-Auftrag an das Modell.
// Muss in unter 10 Sekunden fertig sein, deshalb wird hier nur der Auftrag erteilt;
// das Ergebnis holt die Funktion "berichte-abholen" ab.
import { PROMPTS } from "../lib/prompts.mjs";
import { loadDocuments, buildBatchRequest, createBatch, sendMail } from "../lib/pruefung.mjs";
import { pruefeZahlungFuerObjekt, laufVerbrauchen } from "../lib/zahlung.mjs";

const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

export default async (req) => {
  let payload;
  try {
    ({ payload } = await req.json());
  } catch {
    return new Response("Ungültige Anfrage", { status: 400 });
  }
  const formName = payload?.form_name;
  const cfg = PROMPTS[formName];
  if (!cfg) return new Response(`Formular ${formName} wird nicht automatisch geprüft`);

  // session_id ist nur für die Zahlungsprüfung da und geht nicht an das Modell
  const { session_id: sessionId, ...data } = payload.data || {};
  const submissionId = payload.id || payload.number || Date.now().toString();
  const kuerzel = cfg.kuerzel.toUpperCase();

  // 1) Zahlung prüfen
  const zahlung = await pruefeZahlungFuerObjekt(sessionId, data.wohneinheiten);
  if (!zahlung.ok) {
    try {
      await sendMail({
        subject: `[${kuerzel}] Anfrage ohne gültige Zahlung: ${data.name || "unbekannt"}`,
        html: `<p>Die Anfrage von ${esc(data.name || "?")} (${esc(data.email || "?")}) wurde <b>nicht</b> automatisch geprüft.</p>
<p>Grund: ${esc(zahlung.fehler)}</p>
<p>Wohneinheiten laut Formular: ${esc(data.wohneinheiten || "?")} · Zahlungsreferenz: ${esc(sessionId || "keine")}</p>
<p>Die Unterlagen liegen in Netlify unter Forms → pilot-anfrage.</p>`,
      });
    } catch (e) { console.error(e); }
    return new Response("keine gültige Zahlung");
  }

  try {
    const { blocks, hinweise } = await loadDocuments(data, cfg.dateiFelder);
    if (!blocks.length) {
      await sendMail({
        subject: `[${kuerzel}] Keine lesbaren Unterlagen: ${data.name || "unbekannt"}`,
        html: `<p>Für die Anfrage von ${esc(data.name || "?")} (${esc(data.email || "?")}) konnten keine Dateien geladen werden.</p><ul>${hinweise.map(h => `<li>${esc(h)}</li>`).join("")}</ul><p>Bezahlt: ${esc(zahlung.label)}. Bitte Unterlagen beim Kunden nachfordern.</p>`,
      });
      return new Response("keine Dateien");
    }
    const request = buildBatchRequest({ formName, submissionId, data, blocks, hinweise });
    const batch = await createBatch(request);
    console.log(`Batch ${batch.id} für ${request.custom_id} erstellt (Paket ${zahlung.paket})`);

    // 2) Erst nach erfolgreich gestarteter Prüfung einen Lauf verbrauchen
    try {
      await laufVerbrauchen(zahlung.paymentIntentId, zahlung.laeufe);
    } catch (e) {
      console.error("Lauf konnte nicht gezählt werden:", e.message);
    }
    return new Response("ok");
  } catch (e) {
    console.error(e);
    try {
      await sendMail({
        subject: `[${kuerzel}] Automatische Prüfung fehlgeschlagen: ${data.name || "unbekannt"}`,
        html: `<p>Fehler: ${esc(e.message)}</p><p>Kunde: ${esc(data.name || "?")} (${esc(data.email || "?")}), bezahlt: ${esc(zahlung.label)}. Bitte manuell prüfen.</p>`,
      });
    } catch (e2) { console.error(e2); }
    return new Response("Fehler", { status: 500 });
  }
};
