// Vom unverpackten Produkt zum Paket. Polster und Kartonart nach kbs/verpackung, Wandstärke und Gewicht sind Annahmen.
import { leseZahl } from "./sprache.js";
import { bestes } from "./umpacken.js";

export const SCHUTZ = {
  robust: { name: "Robust", beispiel: "Buch, Kleidung, Werkzeug", polster: 10, wand: 4, flaeche: 500 },
  normal: { name: "Normal", beispiel: "Spielzeug, Haushaltsgerät", polster: 50, wand: 7, flaeche: 800 },
  empfindlich: { name: "Empfindlich", beispiel: "Elektronik, Bilderrahmen", polster: 60, wand: 7, flaeche: 800 },
  zerbrechlich: { name: "Zerbrechlich", beispiel: "Glas, Keramik", polster: 130, aussen: 70, wand: 7, flaeche: 800 },
};
/** Höchste Stufe, deren empfohlenes Polster erreicht ist. Darunter gilt "robust". */
export const stufeFuer = (polster) => Object.keys(SCHUTZ).findLast((k) => SCHUTZ[k].polster <= polster) ?? "robust";
const FUELLUNG = 15; // Gramm je Liter, Annahme für Papierpolster

const liter = (x) => (x[0] * x[1] * x[2]) / 1e6;
/** Leergewicht eines Kartons aus seinen Außenmaßen, 25 % Zuschlag für Klappen und Überlappung. */
const kartongewicht = ([a, b, c], flaeche) => (2 * (a * b + a * c + b * c) * 1.25 * flaeche) / 1e6;
const groesser = (seiten, rand) => seiten.map((x) => x + 2 * rand);

/** Füllt einen Karton mit den Innenmaßen "innen" rund um "inhalt" auf. */
function huelle(inhalt, innen, wand, flaeche) {
  const seiten = groesser(innen, wand);
  return { seiten, gramm: kartongewicht(seiten, flaeche) + (liter(innen) - liter(inhalt)) * FUELLUNG };
}

/** Was in den äußeren Karton kommt: das Produkt, bei "zerbrechlich" im eigenen kleinen Karton. */
function inhaltFuer(produkt, polster, s) {
  return s.aussen ? huelle(produkt.seiten, groesser(produkt.seiten, polster - s.aussen), 4, 500) : { seiten: produkt.seiten, gramm: 0 };
}

/**
 * Außenmaß und Gewicht des Pakets. polster in mm je Seite insgesamt, bei "zerbrechlich" auf zwei Kartons verteilt.
 * Mit "karton" (Innenmaße eines vorhandenen Kartons) ergibt sich null, wenn es nicht hineinpasst.
 */
export function packe(produkt, polster, karton = null) {
  const s = SCHUTZ[stufeFuer(polster)];
  const inhalt = inhaltFuer(produkt, polster, s);
  let innen = groesser(inhalt.seiten, s.aussen ?? polster);
  if (karton) {
    const absteigend = (x) => [...x].sort((a, b) => b - a);
    const [hat, braucht] = [absteigend(karton), absteigend(innen)];
    if (hat.some((x, i) => x < braucht[i])) return null;
    innen = hat;
  }
  const aussen = huelle(inhalt.seiten, innen, s.wand, s.flaeche);
  return { seiten: aussen.seiten, gewicht: Math.ceil(produkt.gewicht + inhalt.gramm + aussen.gramm), polster };
}

/** Liest "30x20x15; 40 × 30 × 10" als Innenmaße in Millimetern. Unlesbares entfällt. */
export function leseKartons(text) {
  return text.split(/[;\n]/).map((t) => t.split(/[x×*]/i).map((z) => Math.floor((leseZahl(z) ?? 0) * 10 + 1e-6)))
    .filter((k) => k.length === 3 && k.every((x) => x > 0));
}

/** Preis je Polsterdicke: die Treppe, auf der man mehr Schutz oft umsonst bekommt. */
export function treppe(daten, produkt, rest, wahl, bis = 140, schritt = 5) {
  const stufen = [];
  for (let p = 0; p <= bis; p += schritt) {
    const paket = packe(produkt, p);
    stufen.push({ polster: p, paket, angebot: bestes(daten, { ...rest, seiten: paket.seiten, gewicht: paket.gewicht }, wahl) });
  }
  return stufen;
}
