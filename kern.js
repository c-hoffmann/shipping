// Rechenkern ohne Bezug zur Oberfläche. Alle Werte sind ganze Zahlen: Millimeter, Gramm, Cent.

import { T, cm, euroRund, gewicht, inLitern, reihe, zahl } from "./sprache.js";

/** Rundet auf ganze Einheiten auf, damit eine Sendung nie kleiner gerechnet wird, als sie ist. */
export const aufGanze = (wert) => Math.ceil(Number(wert.toFixed(6)));

const gilt = (eintrag, datum) => (!eintrag.ab || eintrag.ab <= datum) && (!eintrag.bis || datum <= eintrag.bis);

/** Fassung am Versandtag. Ist nur eine abgelaufene bekannt, deren Nachfolger offen ist, wird sie als veraltet geliefert. */
export function fassungAm(tarif, datum) {
  const aktuell = tarif.fassungen.find((f) => gilt(f, datum));
  if (aktuell) return { ...aktuell, veraltet: false };
  const letzte = tarif.fassungen.at(-1);
  return letzte.danach === "offen" && datum > letzte.bis ? { ...letzte, veraltet: true } : null;
}

const preisAm = (eintrag, datum) => eintrag.preise.find((p) => gilt(p, datum))?.cent ?? null;

/** Jede Grenze als { text, ist, soll }. "ist" darf "soll" nicht überschreiten, bei mindestens nicht unterschreiten. */
function messwerte(grenzen, sendung) {
  const s = [...sendung.seiten].sort((a, b) => b - a);
  const gurt = s[0] + 2 * s[1] + 2 * s[2];
  const liter = (s[0] * s[1] * s[2]) / 1e6;
  const werte = [];
  const hoechstens = (text, ist, soll, einheit) => soll != null && werte.push({ text, ist, soll, einheit });
  const seiten = ["längste Seite", "mittlere Seite", "kürzeste Seite"];
  grenzen.max?.forEach((soll, i) => hoechstens(seiten[i], s[i], soll, cm));
  grenzen.min?.forEach((soll, i) => soll && werte.push({ text: seiten[i], ist: s[i], soll, einheit: cm, mindestens: true }));
  hoechstens("längste plus kürzeste Seite", s[0] + s[2], grenzen.laengstePlusKuerzeste, cm);
  hoechstens("mittlere Seite", s[1], grenzen.mittlere, cm);
  hoechstens("Gurtmaß", gurt, grenzen.gurtmass, cm);
  // Bei Rollen sind die beiden kurzen Maße der Durchmesser.
  hoechstens("Länge plus Umfang", s[0] + Math.PI * s[1], grenzen.laengePlusUmfang, cm);
  hoechstens("Summe aller Seiten", s[0] + s[1] + s[2], grenzen.seitensumme, cm);
  hoechstens("Volumen", liter, grenzen.liter, inLitern);
  if (grenzen.verhaeltnis) {
    werte.push({ text: "Länge", ist: s[0], soll: s[1] * grenzen.verhaeltnis, einheit: cm, mindestens: true });
  }
  const volumengewicht = grenzen.volumenteiler ? Math.round((liter / grenzen.volumenteiler) * 1000) : 0;
  const alsVolumen = volumengewicht > sendung.gewicht;
  hoechstens(alsVolumen ? "Volumengewicht" : "Gewicht", Math.max(volumengewicht, sendung.gewicht), grenzen.gewicht, gewicht);
  return werte;
}

const verletzt = (w) => (w.mindestens ? w.ist < w.soll : w.ist > w.soll);

/** Verletzte Grenzen mit Begründung und relativer Abweichung. */
export function verstoesse(grenzen, sendung) {
  return messwerte(grenzen, sendung)
    .filter(verletzt)
    .map((w) => ({
      text: T(w.mindestens ? "{name} {ist}, mindestens {soll}" : "{name} {ist}, erlaubt {soll}", { name: T(w.text), ist: w.einheit(w.ist), soll: w.einheit(w.soll) }),
      abweichung: Math.abs(w.ist - w.soll) / w.soll,
    }));
}

/** Obergrenze mit der höchsten Auslastung: zeigt, wo genaues Nachmessen lohnt. */
function knappste(grenzen, sendung) {
  return messwerte(grenzen, sendung)
    .filter((w) => !w.mindestens)
    .map((w) => ({ get text() { return T("{name} {ist} von {soll}", { name: T(w.text), ist: w.einheit(w.ist), soll: w.einheit(w.soll) }); }, anteil: w.ist / w.soll }))
    .reduce((a, b) => (b.anteil > a.anteil ? b : a));
}

/** Formate wie Rolle oder Sperrgut, dazu das normale Format ohne Aufpreis. */
function moeglicheFormate(daten, tarif, fassung, form) {
  const normal = (tarif.formen ?? ["quader"]).includes(form) ? [{ name: "", aufpreis: 0, grenzen: fassung.grenzen }] : [];
  const weitere = (tarif.formate ?? [])
    .map((id) => daten.formate[id])
    .filter((f) => f.formen.includes(form))
    .map((f) => {
      const eigene = f.grenzen ?? { ...fassung.grenzen, ...f.zusaetzlich };
      const hoechst = Math.min(eigene.gewicht ?? Infinity, fassung.grenzen.gewicht);
      return { ...f, grenzen: { ...eigene, gewicht: hoechst } };
    });
  return [...normal, ...weitere];
}

/** Buchbare Absicherung eines Tarifs zu einem Warenwert, günstigste zuerst. */
function schutzstufen(daten, tarif, datum, weg, zustellung, warenwert) {
  return (tarif.schutz ?? [])
    .map((id) => daten.schutz[id])
    .filter((s) => (s.wege ?? [weg]).includes(weg) && (s.zustellungen ?? [zustellung]).includes(zustellung))
    .map((s) => ({
      name: s.name,
      haftung: s.haftung,
      verfolgung: s.verfolgung ?? null,
      hinweis: s.hinweis,
      promille: s.promille ?? null,
      preis: s.promille ? Math.max(s.mindestens, Math.ceil((warenwert * s.promille) / 1000)) : preisAm(s, datum),
    }))
    .filter((s) => s.preis != null && s.haftung > 0)
    .sort((a, b) => a.preis - b.preis);
}

/** Grenzen als lesbarer Text, zum Beispiel "60 × 30 × 15 cm, bis 2 kg". */
export function beschreibeGrenzen(g) {
  const mass = (m) => [...m.slice(0, -1).map((x) => zahl.format(x / 10)), cm(m.at(-1))].join("\u00a0×\u00a0");
  const gleich = g.max && g.max.every((x) => x === g.max[0]);
  return reihe([
    g.laengstePlusKuerzeste && T("längste + kürzeste Seite {x}", { x: cm(g.laengstePlusKuerzeste) }),
    g.max && (gleich ? T("jede Seite bis {x}", { x: cm(g.max[0]) }) : mass(g.max)),
    g.mittlere && T("mittlere Seite bis {x}", { x: cm(g.mittlere) }),
    g.gurtmass && T("Gurtmaß {x}", { x: cm(g.gurtmass) }),
    g.laengePlusUmfang && T("Länge plus Umfang {x}", { x: cm(g.laengePlusUmfang) }),
    g.seitensumme && T("alle Seiten zusammen {x}", { x: cm(g.seitensumme) }),
    g.liter && inLitern(g.liter),
    g.min && T("mindestens {x}", { x: mass(g.min.filter(Boolean)) }),
    g.verhaeltnis && T("Länge mindestens {x}-mal Breite", { x: zahl.format(g.verhaeltnis) }),
    T("bis {x}", { x: gewicht(g.gewicht) }),
  ]);
}

/** Nächster Tag nach "datum" mit neuen Preisen oder Grenzen und die betroffenen Anbieter. */
export function naechsterWechsel(daten, datum) {
  const tag = daten.tarife.flatMap((t) => t.fassungen.map((f) => f.ab)).filter((ab) => ab > datum).sort()[0];
  if (!tag) return null;
  const betroffen = daten.tarife.filter((t) => t.fassungen.some((f) => f.ab === tag)).map((t) => daten.anbieter[t.anbieter].name);
  return { tag, anbieter: [...new Set(betroffen)] };
}

const VERFOLGUNG = { keine: 0, basis: 1, voll: 2 };

/**
 * Berechnet alle passenden Angebote.
 * sendung: { seiten: [mm, mm, mm], gewicht: g, form, inhalt, datum: "JJJJ-MM-TT", warenwert: Cent }
 * wahl: { zustellung, weg, selbst, verfolgung, express, anbieter: Set, nurAngebote }, leere Werte schränken nicht ein.
 * selbst schließt die Abholung aus, express: "nur" lässt nur Express zu, nurAngebote spart die Begründungen.
 */
export function berechne(daten, sendung, wahl = {}) {
  const angebote = [];
  const abgelehnt = [];
  for (const tarif of daten.tarife) {
    const anbieter = daten.anbieter[tarif.anbieter];
    if (wahl.anbieter && !wahl.anbieter.has(tarif.anbieter)) continue;
    const fassung = fassungAm(tarif, sendung.datum);
    if (!fassung) continue;
    const name = `${anbieter.name} ${tarif.name}`;
    if (tarif.inhalt && !tarif.inhalt.includes(sendung.inhalt)) {
      if (!tarif.inhalt.includes("gepaeck")) {
        abgelehnt.push({ name, gruende: [T("nur für Waren und Bücher ohne Brief oder Dokumente")], abweichung: 1 });
      }
      continue;
    }
    const formate = moeglicheFormate(daten, tarif, fassung, sendung.form);
    if (!formate.length) {
      abgelehnt.push({ name, gruende: [T("nur quaderförmige Sendungen")], abweichung: 1 });
      continue;
    }
    const basis = {
      tarif,
      anbieter: anbieter.name,
      region: anbieter.region ?? null,
      laufzeit: tarif.laufzeit ?? null,
      tempo: tarif.tempo ?? 0,
      verfolgung: fassung.verfolgung ?? tarif.verfolgung,
      haftung: fassung.haftung ?? tarif.haftung,
      vorbehalt: Boolean(fassung.vorbehalt),
      veraltet: fassung.veraltet ? fassung.bis : null,
      quellen: tarif.quellen.map((id) => daten.quellen[id]),
      zusatz: (tarif.zusatz ?? []).map((id) => ({ ...daten.zusatz[id], preis: preisAm(daten.zusatz[id], sendung.datum) })),
    };
    let passt = false;
    for (const [zustellung, preise] of Object.entries(fassung.preise)) {
      const varianten = Object.entries(preise)
        .map(([weg, porto]) => variante(daten, tarif, formate, sendung, zustellung, weg, porto, basis))
        .filter(Boolean);
      if (!varianten.length) continue;
      passt = true;
      const gewaehlt = varianten.filter((v) => (!wahl.weg || v.weg === wahl.weg) && !(wahl.selbst && v.weg === "abholung")).sort(nachDeckungUndPreis);
      if (!gewaehlt.length || !erlaubt(basis, zustellung, wahl)) continue;
      const erste = gewaehlt[0];
      angebote.push({
        ...basis,
        id: `${tarif.id}:${zustellung}`,
        link: tarif.links?.[zustellung] ?? tarif.link ?? null,
        name: tarif.name + (erste.format.name ? ` als ${erste.format.name}` : ""),
        zustellung,
        zusatz: basis.zusatz.filter((z) => (z.zustellungen ?? [zustellung]).includes(zustellung)),
        zielhinweis: daten.zielHinweise?.[zustellung] ?? null,
        varianten: gewaehlt,
        preis: erste.gesamt,
        gedeckt: erste.gedeckt,
        grenzen: erste.format.grenzen,
        formathinweis: erste.format.hinweis,
        knapp: knappste(erste.format.grenzen, sendung),
        hoechstschutz: Math.max(basis.haftung, ...gewaehlt.flatMap((v) => v.stufen.map((s) => s.haftung))),
      });
    }
    if (!passt && !wahl.nurAngebote) {
      const fehler = formate.map((f) => verstoesse(f.grenzen, sendung)).reduce((a, b) => (b.length < a.length ? b : a));
      abgelehnt.push({
        name,
        gruende: fehler.map((f) => f.text),
        abweichung: Math.max(...fehler.map((f) => f.abweichung)),
      });
    }
  }
  abgelehnt.sort((a, b) => a.abweichung - b.abweichung);
  return { angebote: verdichte(angebote.sort(nachDeckungUndPreis)), abgelehnt };
}

/** Was dieselbe Sendung nach dem nächsten Preiswechsel kostet: { tag, preise: Map(Angebot-ID, Cent) } oder null. */
export function kuenftigePreise(daten, sendung, wahl) {
  const wechsel = naechsterWechsel(daten, sendung.datum);
  if (!wechsel) return null;
  const { angebote } = berechne(daten, { ...sendung, datum: wechsel.tag }, wahl);
  return { tag: wechsel.tag, preise: new Map(angebote.map((a) => [a.id, a.preis])) };
}

function variante(daten, tarif, formate, sendung, zustellung, weg, porto, basis) {
  const eigene = { ...tarif.wegGrenzen?.[weg], ...tarif.zielGrenzen?.[zustellung] };
  const format = formate
    .filter((f) => (f.wege ?? [weg]).includes(weg) && !(f.name && zustellung === "packstation"))
    .map((f) => ({ ...f, grenzen: { ...f.grenzen, ...eigene } }))
    .find((f) => !messwerte(f.grenzen, sendung).some(verletzt));
  if (!format) return null;
  const preis = (format.ust ? Math.round(porto * 1.19) : porto) + format.aufpreis;
  const stufen = schutzstufen(daten, tarif, sendung.datum, weg, zustellung, sendung.warenwert ?? 0);
  const wert = sendung.warenwert ?? 0;
  const schutz = wert > basis.haftung ? (stufen.find((s) => s.haftung >= wert) ?? null) : null;
  return {
    weg,
    preis,
    format,
    stufen,
    schutz,
    gesamt: preis + (schutz?.preis ?? 0),
    gedeckt: wert <= basis.haftung || Boolean(schutz),
  };
}

const nachDeckungUndPreis = (a, b) => b.gedeckt - a.gedeckt || (a.gesamt ?? a.preis) - (b.gesamt ?? b.preis);

function erlaubt(basis, zustellung, wahl) {
  const adresse = zustellung === "haustuer" || zustellung === "briefkasten";
  if (wahl.zustellung === "adresse" && !adresse) return false;
  if (wahl.zustellung === "abholort" && adresse) return false;
  if (wahl.verfolgung && basis.verfolgung !== "voll") return false;
  return wahl.express === "nur" ? basis.tempo > 0 : Boolean(wahl.express) || basis.tempo === 0;
}

/**
 * Markiert Angebote, zu denen derselbe Anbieter etwas mindestens Gleichwertiges auf jedem Kaufweg nicht teurer hat.
 * Wer mehr bietet (Haftung, Absicherung, Verfolgung, Tempo, anderer Zustellort), bleibt immer sichtbar.
 */
function verdichte(angebote) {
  const schlaegt = (a, b, i, j) => {
    if (a === b || a.tarif.anbieter !== b.tarif.anbieter || a.zustellung !== b.zustellung) return false;
    if (a.veraltet && !b.veraltet) return false;
    const gut = [a.haftung - b.haftung, a.hoechstschutz - b.hoechstschutz, a.tempo - b.tempo,
      VERFOLGUNG[a.verfolgung] - VERFOLGUNG[b.verfolgung], a.gedeckt - b.gedeckt];
    const preise = b.varianten.map((v) => {
      const gegen = a.varianten.find((x) => x.weg === v.weg);
      return gegen ? v.gesamt - gegen.gesamt : -1;
    });
    const alle = [...gut, ...preise];
    return alle.every((d) => d >= 0) && (alle.some((d) => d > 0) || i < j);
  };
  return angebote.map((b, j) => ({ ...b, ersetztDurch: angebote.find((a, i) => schlaegt(a, b, i, j))?.name ?? null }));
}

/**
 * Preisleiter: Was kostet das günstigste Angebot, das eine bestimmte Leistung mitbringt?
 * Stufen, die das vorherige Angebot schon erfüllt, entfallen.
 */
export function preisleiter(daten, sendung, wahl) {
  const offen = berechne(daten, { ...sendung, warenwert: 0 }, { ...wahl, express: true }).angebote.filter((a) => !a.veraltet);
  const pakete = offen.flatMap((a) =>
    a.varianten.flatMap((v) => [null, ...v.stufen].map((s) => ({
      angebot: a, weg: v.weg, schutz: s, tempo: a.tempo, porto: v.preis,
      haftung: Math.max(a.haftung, s?.haftung ?? 0),
      verfolgung: VERFOLGUNG[s?.verfolgung ?? a.verfolgung],
    }))));
  const kosten = (p, wert) => p.porto + (p.schutz ? (p.schutz.promille ? Math.max(p.schutz.preis, Math.ceil((wert * p.schutz.promille) / 1000)) : p.schutz.preis) : 0);
  const stufen = [
    { titel: T("Günstigstes Angebot"), wert: 0, erfuellt: () => true },
    { titel: T("Mit Sendungsverfolgung"), wert: 0, erfuellt: (p) => p.verfolgung === 2 },
    ...[50000, 75000, 250000, 2500000].map((wert) => ({
      titel: T("Abgesichert bis {p}", { p: euroRund(wert) }), wert, erfuellt: (p) => p.haftung >= wert && p.verfolgung === 2,
    })),
    { titel: T("Zustellung am nächsten Werktag zugesagt"), wert: 0, erfuellt: (p) => p.tempo > 0, eigen: true },
  ];
  const leiter = [];
  for (const stufe of stufen) {
    const passend = pakete.filter(stufe.erfuellt).map((p) => ({ ...p, preis: kosten(p, stufe.wert) }));
    if (!passend.length) continue;
    const beste = passend.reduce((a, b) => (b.preis < a.preis ? b : a));
    const vorher = leiter.at(-1);
    if (vorher && !stufe.eigen && beste.preis === vorher.preis) {
      leiter[leiter.length - 1] = { ...beste, titel: leiter.length === 1 ? vorher.titel : stufe.titel };
    }
    else leiter.push({ ...beste, titel: stufe.titel });
  }
  return leiter.sort((a, b) => a.preis - b.preis);
}
