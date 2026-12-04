# Abrechnungsfest – Bezahlung einrichten (Stripe)

Ablauf für den Kunden:
**Paket wählen → 2 Häkchen → Stripe Checkout → zurück auf die Seite → Upload-Formular freigeschaltet → `submission-created` prüft die Zahlung → KI-Prüfung wie bisher**

| Paket | Wohneinheiten | Preis |
|---|---|---|
| s | 1–2 | 29 € |
| m | 3–6 | 49 € |
| l | 7–12 | 79 € |

Preise ändern: `netlify/lib/zahlung.mjs` (`PAKETE`, Beträge in Cent) und die Anzeige in `index.html` (Abschnitt `#angebot`).

## Einrichtung

1. **Stripe-Konto anlegen** auf stripe.com. Für den Testmodus ist keine Verifizierung nötig.
2. **Testschlüssel kopieren:** Dashboard → Entwickler → API-Schlüssel → Geheimer Schlüssel (`sk_test_…`).
3. **Netlify → Project configuration → Environment variables:**
   - `STRIPE_SECRET_KEY` = `sk_test_…`
   - optional `SITE_URL` = `https://abrechnungsklar.netlify.app` (bzw. später die eigene Domain)
4. **Neu deployen** (Deploys → Trigger deploy).
5. **Testen** mit der Testkarte `4242 4242 4242 4242`, beliebiges Ablaufdatum in der Zukunft, beliebige Prüfziffer.
6. **Live gehen:** Stripe-Konto verifizieren, Schlüssel auf `sk_live_…` umstellen, neu deployen.

## In Stripe einstellen

- **Einstellungen → Zahlungsmethoden:** Karte, Apple Pay, Google Pay; PayPal nach Wunsch.
- **Einstellungen → Rechnungen:** Absenderdaten; bei Kleinunternehmerregelung den Hinweis nach § 19 UStG in den Fußtext.
- **Erstattungen (Geld-zurück-Garantie):** Zahlungen → Zahlung öffnen → Erstatten. Eine erstattete Zahlung schaltet keinen Upload mehr frei.

## Was im Hintergrund passiert

- `netlify/functions/create-checkout.mjs`: startet die Zahlung und speichert den Zeitpunkt der Widerrufs-Zustimmung in Stripe (`widerruf_zustimmung`).
- `netlify/functions/verify-payment.mjs`: schaltet das Formular auf der Seite frei.
- `netlify/functions/submission-created.mjs`: prüft vor der KI-Prüfung serverseitig, ob bezahlt wurde und das Paket zu den Wohneinheiten passt. Ohne gültige Zahlung gibt es keine Prüfung, sondern eine Mail an dich („Anfrage ohne gültige Zahlung“).
- Pro Kauf sind 3 Uploads möglich. Gezählt wird erst, wenn der Prüfauftrag erfolgreich gestartet wurde (Metadaten `laeufe` am PaymentIntent in Stripe).

## Vor dem Live-Gang prüfen lassen

`agb.html`, `widerruf.html` und die Datenschutzhinweise im Footer sind **Entwürfe**. Bitte von einem Anwalt oder mit einem Generator (z. B. eRecht24, IT-Recht Kanzlei) gegenprüfen, bevor echte Zahlungen laufen. Außerdem: Gewerbeanmeldung, Kleinunternehmer ja/nein, ggf. Nebentätigkeit beim Arbeitgeber anzeigen.
