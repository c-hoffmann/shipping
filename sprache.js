// Sprache, Zahlen und Einheiten. Deutsch ist die Quelle: Fehlt eine Übersetzung, erscheint der deutsche Text.
// Übersetzungen liegen in sprachen/<code>.json, Schlüssel ist der deutsche Text.

export const SPRACHEN = {
  de: ["Deutsch", "de-DE"], en: ["English", "en-GB"], es: ["Español", "es-ES"], fr: ["Français", "fr-FR"],
  tr: ["Türkçe", "tr-TR"], pl: ["Polski", "pl-PL"], uk: ["Українська", "uk-UA"], ru: ["Русский", "ru-RU"],
  zh: ["中文", "zh-CN"], ar: ["العربية", "ar-u-nu-latn"],
};
let texte, punkt, form;

export function setzeSprache(code, uebersetzung = {}) {
  const ort = SPRACHEN[code][1];
  const n = (o) => new Intl.NumberFormat(ort, { maximumFractionDigits: 1, ...o });
  const einheit = (unit, stellen = 1) => n({ style: "unit", unit, maximumFractionDigits: stellen });
  const geld = (stellen) => n({ style: "currency", currency: "EUR", currencyDisplay: "narrowSymbol", minimumFractionDigits: stellen, maximumFractionDigits: 2 });
  texte = uebersetzung;
  form = { zahl: n(), feld: n({ useGrouping: false, maximumFractionDigits: 3 }), euro: geld(2), rund: geld(0), cm: einheit("centimeter"), g: einheit("gram", 0), kg: einheit("kilogram", 3), liter: einheit("liter"),
    datum: new Intl.DateTimeFormat(ort, { day: "numeric", month: "numeric", year: "numeric", timeZone: "UTC" }) };
  punkt = n().format(0.5).includes(".");
}
setzeSprache("de");

/** Beste Sprache für die Wünsche des Browsers. Passt keine, hilft Englisch am ehesten. */
export const passendeSprache = (wuensche) => wuensche.map((w) => w.slice(0, 2).toLowerCase()).find((w) => w in SPRACHEN) ?? "en";

/** Übersetzt einen deutschen Text und setzt {platzhalter} ein. */
export const T = (text, werte = {}) =>
  (texte[text] ?? text).replace(/\{(\w+)\}/g, (_, name) => werte[name]);
export const reihe = (teile) => teile.filter(Boolean).join(T(", "));

const fest = (text) => text.replaceAll(" ", "\u00a0");
export const zahl = { format: (x) => fest(form.zahl.format(x)) };
export const feldzahl = (x) => form.feld.format(x);
export const euro = (cent) => fest(form.euro.format(cent / 100));
export const euroRund = (cent) => fest((cent % 100 ? form.euro : form.rund).format(cent / 100));
export const cm = (mm) => fest(form.cm.format(mm / 10));
export const gewicht = (g) => fest(g < 1000 ? form.g.format(g) : form.kg.format(g / 1000));
export const gramm = (g) => fest(form.g.format(g));
export const inLitern = (l) => fest(form.liter.format(l));

/** "2027-01-01" als Datum der Sprache. */
export const datum = (iso) => form.datum.format(new Date(`${iso}T12:00:00Z`));

/**
 * Liest "1,5", "1.5" oder "12", auch mit arabischen Ziffern. Leere und ungültige Eingaben ergeben null.
 * Das Tausenderzeichen der Sprache vor genau drei Ziffern ("1.800", englisch "1,800") gilt nur mit tausender, sonst ist es mehrdeutig und damit ungültig.
 */
export function leseZahl(text, { tausender = false } = {}) {
  let t = String(text ?? "").trim().replace(/[٠-٩۰-۹]/g, (z) => z.charCodeAt(0) & 15).replaceAll("٫", ".");
  if (/^[1-9]\d{0,2}(\s\d{3})+([.,]\d+)?$/.test(t)) t = t.replace(/\s/g, "");
  if (punkt) t = t.replace(/[.,]/g, (z) => (z === "." ? "," : "."));
  if (/^[1-9]\d{0,2}(\.\d{3})+(,\d+)?$/.test(t)) {
    if (!tausender) return null;
    t = t.replaceAll(".", "");
  }
  t = t.replace(",", ".");
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : null;
}
