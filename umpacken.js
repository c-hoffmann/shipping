// Was würde eine andere Verpackung sparen? Nutzt nur den vorhandenen Rechenkern.
import { berechne } from "./kern.js";

// Die Basisverfolgung endet im Zielzentrum und zählt hier nicht als Mehrleistung.
const RANG = { keine: 0, basis: 0, voll: 1 };
const bezahlbar = (a) => a.gedeckt && !a.veraltet;

/** Günstigstes Angebot, das mindestens so viel leistet wie "mindestens". */
export function bestes(daten, sendung, wahl, mindestens = null) {
  return berechne(daten, sendung, { ...wahl, nurAngebote: true }).angebote.find((a) => bezahlbar(a) && (!mindestens
    || (a.haftung >= Math.min(mindestens.haftung, sendung.warenwert || Infinity) && RANG[a.verfolgung] >= RANG[mindestens.verfolgung]
      && (mindestens.zustellung === a.zustellung || a.zustellung === "haustuer")))) ?? null;
}

/** Alle Maße für eine Seite, an denen irgendein Tarif am Versandtag kippt. Die beiden anderen Seiten bleiben. */
function kippstellen(daten, sendung, i) {
  const [x, y] = sendung.seiten.filter((_, j) => j !== i);
  const werte = new Set();
  const gilt = (f) => (!f.ab || f.ab <= sendung.datum) && (!f.bis || sendung.datum <= f.bis);
  for (const t of daten.tarife) {
    const eigene = [...Object.values(t.wegGrenzen ?? {}), ...Object.values(t.zielGrenzen ?? {})];
    for (const g of [...t.fassungen.filter(gilt).map((f) => f.grenzen), ...eigene]) {
      for (const m of [...(g.max ?? []), ...(g.min ?? []), g.mittlere]) if (m) werte.add(m);
      if (g.laengstePlusKuerzeste) werte.add(g.laengstePlusKuerzeste - x).add(g.laengstePlusKuerzeste - y);
      if (g.gurtmass) werte.add(g.gurtmass - 2 * (x + y)).add(Math.floor((g.gurtmass - x) / 2 - y)).add(Math.floor((g.gurtmass - y) / 2 - x));
      if (g.seitensumme) werte.add(g.seitensumme - x - y);
      const liter = Math.min(g.liter ?? Infinity, g.volumenteiler ? (g.gewicht / 1000) * g.volumenteiler : Infinity);
      if (liter < Infinity) werte.add(Math.floor((liter * 1e6) / (x * y)));
      if (g.verhaeltnis) for (const z of [x, y]) werte.add(Math.ceil(z * g.verhaeltnis)).add(Math.floor(z / g.verhaeltnis));
    }
  }
  return [...werte].filter((w) => w >= 5);
}

/** Volle Kartons beulen aus: Ein Tipp zielt so viele Millimeter hinter die Grenze. */
export const RESERVE = 2;
const ACHSEN = ["längste Seite", "mittlere Seite", "kürzeste Seite"];

/**
 * Kleinste Änderung je Richtung, die mindestens "lohnt" Cent spart.
 * schritt und weit in Millimetern, leichter in Gramm.
 */
export function umpacktipps(daten, sendung, wahl, { lohnt = 30, weit = 100, leichter = 300 } = {}) {
  const jetzt = bestes(daten, sendung, wahl);
  if (!jetzt) return { jetzt, tipps: [] };
  const seiten = [...sendung.seiten].sort((a, b) => b - a);
  const tipps = [];
  const pruefe = (art, text, neu, aufwand) => {
    const a = bestes(daten, { ...sendung, ...neu }, wahl, jetzt);
    if (!a || jetzt.preis - a.preis < lohnt) return false;
    tipps.push({ art, text, neu, aufwand, spart: jetzt.preis - a.preis, angebot: a });
    return true;
  };
  seiten.forEach((s, i) => {
    const ziele = kippstellen(daten, { ...sendung, seiten }, i).filter((z) => z !== s && Math.abs(z - s) <= weit).sort((a, b) => Math.abs(a - s) - Math.abs(b - s));
    for (const [art, teil] of [["kleiner", ziele.filter((z) => z < s)], ["größer", ziele.filter((z) => z > s)]]) {
      teil.map((z) => z + (art === "kleiner" ? -RESERVE : RESERVE)).find((z) => pruefe(art, ACHSEN[i], { seiten: seiten.with(i, z) }, Math.abs(z - s)));
    }
  });
  const stufen = new Set(daten.tarife.flatMap((t) => t.fassungen.map((f) => f.grenzen.gewicht)));
  [...stufen].filter((g) => g < sendung.gewicht && sendung.gewicht - g <= leichter).sort((a, b) => b - a)
    .find((g) => pruefe("leichter", "Gewicht", { gewicht: g }, sendung.gewicht - g));
  // 4 mm Pappe je Seite, dazu das Mindestmaß von 11 cm für die mittlere Seite bei DHL.
  if (sendung.form !== "quader") pruefe("form", "eckiger Karton", { form: "quader", seiten: [seiten[0] + 8, Math.max(110, seiten[1] + 8), seiten[2] + 8] }, 0);
  return { jetzt, tipps: tipps.sort((a, b) => b.spart - a.spart) };
}

/** Wie weit jede Seite noch wachsen darf, ohne dass der Preis steigt. */
export function luft(daten, sendung, wahl, weit = 100) {
  const jetzt = bestes(daten, sendung, wahl);
  if (!jetzt) return null;
  return sendung.seiten.map((s, i) => {
    const mit = (x) => ({ ...sendung, seiten: sendung.seiten.with(i, x) });
    const bleibt = (x) => (bestes(daten, mit(x), wahl, jetzt)?.preis ?? Infinity) <= jetzt.preis;
    // Grenzen gelten einschließlich: Teurer wird es erst einen Millimeter hinter einer Kippstelle.
    const ende = kippstellen(daten, sendung, i).filter((z) => z >= s && z < s + weit).sort((a, b) => a - b).find((z) => !bleibt(z + 1));
    return ende == null ? weit : ende - s;
  });
}
