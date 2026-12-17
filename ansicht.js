// Oberfläche: liest Eingaben, zeigt Antwort, Vorschläge und Tabelle. Gerechnet wird in kern.js, umpacken.js und packen.js.
import { baueAssistent } from "./assistent.js";
import { $, el, extern, quittiere } from "./dom.js";
import { aufGanze, berechne, beschreibeGrenzen, fassungAm, kuenftigePreise, naechsterWechsel, preisleiter } from "./kern.js";
import { bauePackhilfe } from "./packhilfe.js";
import { SCHUTZ, packe, stufeFuer, treppe } from "./packen.js";
import { SPRACHEN, T, cm, datum as tag, euro, euroRund, feldzahl, gramm, leseZahl, passendeSprache, reihe, setzeSprache, zahl } from "./sprache.js";
import { bestes, umpacktipps } from "./umpacken.js";
import { zeichne } from "./zeichnung.js";

const ZIEL = { briefkasten: "in den Briefkasten", haustuer: "an die Haustür", paketshop: "zum Abholen im Paketshop", packstation: "zum Abholen an der Packstation" };
const KAUF = { online: "online gekauft", filiale: "vor Ort gekauft", abholung: "mit Abholung" };
const SPUR = { keine: "ohne Verfolgung", basis: "Verfolgung bis zum Zielzentrum", voll: "mit Verfolgung" };
const KURZNAME = { dp: "Post", pin: "PIN" };
const ZAHLFELDER = ["l", "b", "h", "d", "g", "wert"];
const WUNSCHFELDER = ["zustellung", "weg", "inhalt", "tempo", "datum"];
const STAND_WARNUNG_TAGE = 90;
const KURZE_LISTE = 5;
const GLEITDAUER = 650;

const leer = () => Object.fromEntries(ZAHLFELDER.map((f) => [f, ""]));
const zustand = {
  daten: null, sprache: "de", modus: "packen", form: { fertig: "quader", packen: "quader" }, stufe: "normal", polster: SCHUTZ.normal.polster,
  dienste: [], werte: { fertig: leer(), packen: leer() }, einheit: "g", kartons: "", alle: false, gleichwertige: false, offen: null, heute: null,
};
let lage = null; // letzte vollständige Rechnung, für die Packanleitung
let motiv = null; // was gezeichnet wird: { aussen, innen }, schon sobald die Maße stimmen
let gezeigt = null; // Zwischenstand, solange die Zeichnung zur neuen Größe gleitet
let bild = 0; // nächstes Einzelbild der Bewegung

const heute = () => {
  const d = new Date();
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
};
const packen = () => zustand.modus === "packen";
const form = () => zustand.form[zustand.modus];
const rund = () => form() === "rolle";
const tausender = (feld) => feld === "wert" || (feld === "g" && zustand.einheit === "g");
const name = (id) => KURZNAME[id] ?? zustand.daten.anbieter[id].name;
const marke = (id) => el("span", { class: `marke ${id}` }, name(id));
/** Tarifnamen sind Eigennamen und bleiben deutsch. */
const tarifname = (text) => el("bdi", { lang: "de" }, text);
const dienste = (regional) => Object.entries(zustand.daten.anbieter).filter(([, a]) => Boolean(a.region) === regional).map(([id]) => id);
const alleBundesweiten = () => dienste(false).every((id) => zustand.dienste.includes(id));

/* ---------- Eingabe ---------- */

function leseEingabe() {
  const werte = zustand.werte[zustand.modus];
  const zahlen = {};
  let fehler = false;
  let fehlt = false;
  for (const f of [...(rund() ? ["l", "d"] : ["l", "b", "h"]), "g", "wert"]) {
    werte[f] = $(f).value;
    const ohne = !werte[f].trim();
    zahlen[f] = leseZahl(werte[f], { tausender: tausender(f) });
    const ungueltig = !ohne && !(zahlen[f] > 0 || (f === "wert" && zahlen[f] === 0));
    $(f).setAttribute("aria-invalid", ungueltig);
    fehler ||= ungueltig;
    fehlt ||= ohne && f !== "wert";
  }
  const weg = $("weg").value;
  const wahl = {
    anbieter: erlaubteDienste(zahlen.wert ?? 0),
    zustellung: $("zustellung").value === "egal" ? "" : $("zustellung").value,
    weg: ["selbst", "egal"].includes(weg) ? "" : weg,
    selbst: weg === "selbst",
    express: $("tempo").value,
    verfolgung: $("verfolgung").checked,
  };
  const inhalt = $("inhalt").value;
  const rest = { form: packen() ? "quader" : form(), inhalt: inhalt === "wertsachen" ? "ware" : inhalt, datum: $("datum").value || heute(), warenwert: Math.round((zahlen.wert ?? 0) * 100) };
  const masse = rund() ? [zahlen.l, zahlen.d, zahlen.d] : [zahlen.l, zahlen.b, zahlen.h];
  const seiten = masse.every((x) => x > 0) ? masse.map((x) => aufGanze(x * 10)) : null;
  if (fehler || fehlt) return { fehler, seiten, wahl, rest };
  return { roh: { seiten, gewicht: aufGanze(zahlen.g * (zustand.einheit === "kg" ? 1000 : 1)) }, wahl, rest };
}

/** Schmuck, Uhren und Kunst: nur Dienste, die sie laut ihren Bedingungen bis zu diesem Wert annehmen. */
function erlaubteDienste(wert) {
  const grenze = (id) => zustand.daten.anbieter[id].wertsachen?.bis ?? 0;
  return new Set($("inhalt").value === "wertsachen" ? zustand.dienste.filter((id) => grenze(id) > 0 && wert * 100 <= grenze(id)) : zustand.dienste);
}

/* ---------- Anzeige ---------- */

function zeige() {
  cancelAnimationFrame(bild);
  gezeigt = null;
  const eingabe = leseEingabe();
  zeigeBedienung();
  zeigeHinweise(eingabe);
  const vollstaendig = Boolean(eingabe.roh);
  for (const id of ["vergleich", "hauptknoepfe"]) $(id).hidden = !vollstaendig;
  $("tarifliste").hidden = vollstaendig;
  if (!vollstaendig) return zeigeLeer(eingabe);

  const { roh, wahl, rest } = eingabe;
  const { daten } = zustand;
  const paket = packen() ? packe(roh, zustand.polster) : roh;
  const sendung = { ...rest, seiten: paket.seiten.map(Math.ceil), gewicht: paket.gewicht };
  const { angebote, abgelehnt } = berechne(daten, sendung, wahl);
  const beste = angebote.find((a) => a.gedeckt && !a.veraltet) ?? null;
  const kuenftig = kuenftigePreise(daten, sendung, wahl);
  lage = { daten, produkt: roh, polster: zustand.polster, paket, beste, rest, wahl };
  motiv = { aussen: paket.seiten, innen: packen() ? roh.seiten : null };
  zeichneMotiv();
  zeigeAntwort(beste, sendung, kuenftig);
  if (packen()) zeigePolster(preistreppe(roh, rest, wahl));
  zeigeIdeen(beste, sendung, wahl, roh);
  zeigeLeiter(preisleiter(daten, sendung, wahl));
  zeigeTabelle(angebote, sendung, kuenftig);
  zeigeAbgelehnte(abgelehnt, !angebote.length);
}

function zeichneMotiv() {
  const stand = gezeigt ?? motiv;
  if (stand) return zeichne($("bild"), stand.aussen, stand.innen, form());
  zeichne($("bild"), rund() ? [500, 90, 90] : [300, 200, 140], null, form());
  $("bild").classList.add("platzhalter");
  $("bild").setAttribute("aria-label", T("Maßstäbliche Zeichnung"));
}

/** Lässt den Karton vom bisherigen Stand zur neuen Größe wachsen oder schrumpfen. Jede neue Eingabe beendet das in zeige(). */
function gleite(von) {
  if (!von?.innen || !motiv?.innen || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const start = performance.now();
  const schritt = (jetzt) => {
    const t = Math.min(1, Math.max(0, jetzt - start) / GLEITDAUER);
    const anteil = t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2;
    gezeigt = t < 1 ? { aussen: von.aussen.map((x, i) => x + (motiv.aussen[i] - x) * anteil), innen: motiv.innen } : null;
    zeichneMotiv();
    if (gezeigt) bild = requestAnimationFrame(schritt);
  };
  schritt(start);
}

function zeigeBedienung() {
  const stufe = stufeFuer(zustand.polster);
  for (const f of ["b", "h"]) $(f).parentNode.hidden = rund();
  $("d").parentNode.hidden = !rund();
  $(`m-${zustand.modus}`).checked = $(`f-${form()}`).checked = $(`s-${stufe}`).checked = true;
  $("t-quader").textContent = T(packen() ? "Eckig" : "Karton");
  $("t-rolle").textContent = T(packen() ? "Rund" : "Rolle");
  $("nur-sperrig").hidden = packen();
  $("schutz").hidden = $("anleitungsknopf").hidden = $("schaetzung").hidden = !packen();
  $("rundhinweis").hidden = !(packen() && rund());
  $("beispiel").textContent = T("Zum Beispiel {x}", { x: T(SCHUTZ[stufe].beispiel) });
  $("polster").value = zustand.polster;
  $("polstertext").textContent = cm(zustand.polster);
  const n = zustand.dienste.length;
  const gesamt = Object.keys(zustand.daten.anbieter).length;
  const text = n === gesamt ? T("alle") : n === dienste(false).length && alleBundesweiten() ? T("alle bundesweiten") : n === 1 ? name(zustand.dienste[0]) : T("{n} ausgewählt", { n });
  $("dienstknopf").textContent = `${text}\u00a0▾`;
  for (const k of $("dienste").querySelectorAll("input")) k.checked = zustand.dienste.includes(k.value);
}

function zeigeHinweise({ rest }) {
  const { daten } = zustand;
  const alter = (Date.parse(heute()) - Date.parse(daten.geprueftAm)) / 864e5;
  $("stand").textContent = T("Preise geprüft am {t}.", { t: tag(daten.geprueftAm) })
    + (alter > STAND_WARNUNG_TAGE ? ` ${T("Sie können überholt sein, vergleiche vor dem Kauf beim Anbieter.")}` : "");
  $("stand").classList.toggle("warnung", alter > STAND_WARNUNG_TAGE);
  const wechsel = naechsterWechsel(daten, rest.datum);
  $("wechsel").replaceChildren(...(wechsel ? [T("Ab {t} ändern sich Preise oder Maße: {x}.", { t: tag(wechsel.tag), x: reihe(wechsel.anbieter) }), " ",
    el("button", { type: "button", class: "link", onclick: () => { $("datum").value = wechsel.tag; oeffneMehr(true); zeige(); } }, T("Mit diesen Preisen rechnen"))] : []));
}

/** Solange etwas fehlt: zeigen, was schon feststeht, und sagen, was noch gebraucht wird. */
function zeigeLeer({ fehler, seiten }) {
  lage = null;
  motiv = seiten && (packen() ? { aussen: packe({ seiten, gewicht: 0 }, zustand.polster).seiten, innen: seiten } : { aussen: seiten, innen: null });
  zeichneMotiv();
  const nurGewicht = Boolean(seiten) && !fehler;
  $("wie").textContent = "";
  $("preis").className = "preis wort";
  $("preis").textContent = T(fehler ? "Fast fertig" : nurGewicht ? "Wie schwer ist es?" : "Wie groß ist es?");
  $("womit").textContent = fehler ? T("Trage alle Maße und das Gewicht als Zahl ein, zum Beispiel {x}.", { x: zahl.format(12.5) })
    : nurGewicht ? T("Es fehlt nur noch das Gewicht.")
      : T("Trage Maße und Gewicht ein. Der günstigste Preis erscheint sofort.");
  $("leistung").textContent = "";
  $("leiste").replaceChildren(...(fehler ? [T("Angaben unvollständig")] : nurGewicht ? [T("Es fehlt nur noch das Gewicht.")] : []));
  $("stufenpreis").replaceChildren();
  $("polsterhinweis").textContent = "";
  $("ideen").replaceChildren();
  $("leiter").hidden = $("abgelehnt").hidden = true;
  if ($("tarifliste").open) zeigeTarifliste();
}

const schutztext = (a, v) => (v.schutz ? T(v.schutz.name) : a.haftung ? T("Haftung bis {p}", { p: euroRund(a.haftung) }) : T("keine Haftung"));
/** Was dicker ist als 3,5 cm, passt kaum durch einen Briefschlitz. Dann verspricht die Seite nur die Adresse. */
const BRIEFSCHLITZ = 35;
const ziel = (a) => T(a.zustellung === "briefkasten" && Math.min(...lage.paket.seiten) > BRIEFSCHLITZ ? "an die Adresse" : ZIEL[a.zustellung]);
const leistung = (a, v, spur) => reihe([ziel(a), schutztext(a, v), spur && T(SPUR[v.schutz?.verfolgung ?? a.verfolgung])]);
const kauflink = (a, klasse) => a.link && extern(a.link, klasse, T("Weiter zu {x}", { x: a.anbieter }));

function zeigeAntwort(beste, sendung, kuenftig) {
  $("preis").className = beste ? "preis" : "preis wort";
  $("wie").textContent = beste ? T(alleBundesweiten() ? "Günstigster Preis" : "Günstigster Preis bei deiner Auswahl") : "";
  $("preis").textContent = beste ? euro(beste.preis) : T("Kein Angebot");
  $("los").replaceChildren(...[beste && kauflink(beste, "k1")].filter(Boolean));
  if (!beste) {
    const wertsachen = $("inhalt").value === "wertsachen" && !erlaubteDienste(sendung.warenwert / 100).size;
    $("womit").textContent = T(!zustand.dienste.length ? "Wähle mindestens einen Paketdienst."
      : wertsachen ? "Keiner der gewählten Paketdienste nimmt solche Wertsachen bis zu diesem Wert an."
        : "Mit diesen Angaben passt kein Tarif, der den Wert absichert.");
    $("leistung").textContent = "";
    $("leiste").replaceChildren(T("Kein Angebot, ansehen"));
    return;
  }
  $("womit").replaceChildren(marke(beste.tarif.anbieter), tarifname(beste.name));
  const zeilen = [
    leistung(beste, beste.varianten[0], true),
    aenderung(beste, kuenftig),
    sendung.warenwert > zustand.daten.werthinweis.ueber && $("inhalt").value === "ware" && T("Nicht für Schmuck, Uhren und Ähnliches. Wähle sie unter Inhalt aus."),
  ].filter(Boolean);
  $("leistung").replaceChildren(...zeilen.flatMap((z, i) => (i ? [el("br"), z] : [z])));
  $("leiste").replaceChildren(el("b", {}, euro(beste.preis)), marke(beste.tarif.anbieter), T("ansehen"));
}

/** Was sich für dieses Angebot am nächsten Stichtag ändert, sonst null. */
function aenderung(a, kuenftig) {
  const preis = kuenftig?.preise.get(a.id);
  if (!kuenftig || a.veraltet || preis === a.preis) return null;
  return preis == null ? T("Ab {t} für diese Sendung nicht mehr", { t: tag(kuenftig.tag) }) : T("Ab {t}: {p}", { t: tag(kuenftig.tag), p: euro(preis) });
}

/* ---------- Vorschläge ---------- */

function tipptext(t, gleiche) {
  const x = cm(t.aufwand);
  const kurz = t.art === "kleiner";
  if (t.art === "form") return T("Verpacke es eckig statt rund");
  if (t.art === "leichter") return T("Spare {x} Gewicht", { x: gramm(t.aufwand) });
  if (rund()) return T(kurz ? "Mach die Rolle {x} kürzer" : "Mach die Rolle {x} länger", { x });
  const w = gleiche.map((g) => T(g.text)).join(T(" oder ")).replace("Seite oder", "oder");
  return T(kurz ? "Mach das Paket {x} kürzer ({w})" : "Mach das Paket {x} länger ({w})", { x, w });
}

/** Neue Länge einer Rolle, wenn der Durchmesser gleich bliebe, sonst null. */
function rollenlaenge(seiten, durchmesser) {
  const uebrig = [...seiten];
  for (let i = 0; i < 2; i++) {
    const j = uebrig.indexOf(durchmesser);
    if (j < 0) return null;
    uebrig.splice(j, 1);
  }
  return uebrig[0];
}

function umpackidee(sendung, wahl) {
  const durchmesser = sendung.seiten[1];
  const tipps = umpacktipps(zustand.daten, sendung, wahl).tipps
    .filter((t) => !rund() || t.art === "form" || !t.neu.seiten || rollenlaenge(t.neu.seiten, durchmesser));
  if (!tipps.length) return null;
  const [t] = tipps;
  const gleiche = tipps.filter((x) => x.art === t.art && x.aufwand === t.aufwand && x.angebot.id === t.angebot.id);
  const uebernimm = () => {
    const setze = (feld, mm) => { $(feld).value = feldzahl(mm / 10); };
    const { seiten, gewicht } = t.neu;
    if (seiten && rund() && t.art !== "form") setze("l", rollenlaenge(seiten, durchmesser));
    else if (seiten) ["l", "b", "h"].forEach((f, i) => setze(f, seiten[i]));
    if (t.art === "form") zustand.form.fertig = "quader";
    if (gewicht) $("g").value = feldzahl(gewicht / (zustand.einheit === "kg" ? 1000 : 1));
    zeige();
  };
  return [T("{tipp}: {p} günstiger.", { tipp: tipptext(t, gleiche), p: euro(t.spart) }), "Übernehmen", uebernimm];
}

/** Ruhige Vorschläge, jeder mit einem Knopf: anderer Weg, andere Dienste, anderes Paket. */
function zeigeIdeen(beste, sendung, wahl) {
  const { daten } = zustand;
  const rechne = (aenderung) => bestes(daten, sendung, { ...wahl, ...aenderung });
  const ideen = [];
  if (wahl.zustellung === "adresse") {
    const a = rechne({ zustellung: "abholort" });
    const um = () => { $("zustellung").value = "abholort"; zeige(); };
    if (a && !beste) ideen.push([T("Holt der Empfänger es selbst ab, ist es ab {p} möglich.", { p: euro(a.preis) }), "Umstellen", um]);
    else if (a && beste.preis - a.preis >= 30) ideen.push([T("Holt der Empfänger es selbst ab, ist es {p} günstiger.", { p: euro(beste.preis - a.preis) }), "Umstellen", um]);
  }
  if (!beste && !ideen.length && wahl.selbst) {
    const a = rechne({ weg: "abholung", selbst: false });
    if (a) ideen.push([T("Mit Abholung bei dir ist es ab {p} möglich.", { p: euro(a.preis) }), "Umstellen", () => { $("weg").value = "abholung"; zeige(); }]);
  }
  const mit = (neu) => () => { zustand.dienste = neu; zeige(); };
  if ($("inhalt").value !== "wertsachen") {
    if (!beste && !alleBundesweiten()) {
      const a = rechne({ anbieter: new Set(dienste(false)) });
      if (a) ideen.push([T("Mit allen bundesweiten Paketdiensten geht es ab {p}.", { p: euro(a.preis) }), "Alle einbeziehen", mit(dienste(false))]);
    }
    const regional = dienste(true);
    if (beste && !regional.some((id) => zustand.dienste.includes(id))) {
      const a = rechne({ anbieter: new Set(regional) });
      if (a && a.preis < beste.preis) ideen.push([T("Je nach Wohnort geht es günstiger: {x} ab {p}.", { x: name(a.tarif.anbieter), p: euro(a.preis) }), "Regionale einbeziehen", mit([...zustand.dienste, ...regional])]);
    }
  }
  if (beste && !packen()) ideen.push(umpackidee(sendung, wahl));
  $("ideen").replaceChildren(...ideen.filter(Boolean).slice(0, 3).map(([text, knopf, aktion]) =>
    el("div", { class: "idee" }, el("span", {}, text), el("button", { type: "button", onclick: aktion }, T(knopf)))));
}

function zeigeLeiter(leiter) {
  $("leiter").hidden = leiter.length < 2;
  $("leiter").querySelector("ol").replaceChildren(...leiter.map((s) => {
    const a = s.angebot;
    return el("li", {}, el("span", { class: "stufe" }, s.titel), el("strong", {}, euro(s.preis)),
      el("span", { class: "womit" }, marke(a.tarif.anbieter), tarifname(a.name)),
      el("small", {}, reihe([ziel(a), s.schutz && T(s.schutz.name), T(KAUF[s.weg]), s.tempo > 0 && a.laufzeit && T(a.laufzeit)])));
  }));
}

/* ---------- Polster ---------- */

/** Die Treppe hängt nicht vom Regler ab, beim Ziehen genügt die letzte. */
let letzteTreppe = {};
function preistreppe(roh, rest, wahl) {
  const schluessel = JSON.stringify([roh, rest, { ...wahl, anbieter: [...wahl.anbieter] }]);
  if (letzteTreppe.schluessel !== schluessel) letzteTreppe = { schluessel, stufen: treppe(zustand.daten, roh, rest, wahl) };
  return letzteTreppe.stufen;
}

function zeigePolster(stufen) {
  const preise = stufen.map((s) => s.angebot?.preis ?? null);
  const hier = stufen.findIndex((s) => s.polster === zustand.polster);
  const gruppen = [];
  preise.forEach((preis, i) => {
    if (i && preis === preise[i - 1]) gruppen.at(-1).anzahl += 1;
    else gruppen.push({ preis, von: i, anzahl: 1 });
  });
  $("stufenpreis").replaceChildren(...gruppen.map(({ preis, von, anzahl }) => {
    const aktiv = hier >= von && hier < von + anzahl;
    const feld = el("span", { class: aktiv ? "aktiv" : null }, preis != null && (anzahl > 2 || (aktiv && anzahl > 1)) ? euro(preis) : "");
    feld.style.flexGrow = anzahl;
    return feld;
  }));
  const jetzt = preise[hier];
  $("polster").setAttribute("aria-valuetext", reihe([cm(zustand.polster), jetzt ? euro(jetzt) : T("Kein Angebot")]));

  const gewaehlt = SCHUTZ[zustand.stufe];
  const stufe = stufeFuer(zustand.polster);
  const rat = zustand.polster < gewaehlt.polster ? T("Für „{s}“ sind {x} empfohlen.", { s: T(gewaehlt.name), x: cm(gewaehlt.polster) })
    : stufe === "robust" ? T("Paketdienste raten allgemein zu {x}.", { x: cm(50) })
      : stufe === "zerbrechlich" ? T("Verteilt auf zwei Kartons ineinander.") : "";
  let frei = hier;
  while (preise[frei + 1] != null && preise[frei + 1] <= jetzt) frei += 1;
  const preisrat = jetzt == null ? ""
    : frei > hier ? T("Bis {x} kostet es nicht mehr.", { x: cm(stufen[frei].polster) })
      : preise[hier + 1] ? T("Ab {x} kostet es {p} mehr.", { x: cm(stufen[hier + 1].polster), p: euro(preise[hier + 1] - jetzt) }) : "";
  $("polsterhinweis").textContent = `${rat} ${preisrat}`.trim();
}

/* ---------- Tabelle ---------- */

const VERGLEICHE = {
  preis: (a, b) => b.gedeckt - a.gedeckt || a.preis - b.preis,
  anbieter: (a, b) => b.gedeckt - a.gedeckt || a.anbieter.localeCompare(b.anbieter, "de") || a.preis - b.preis,
  absicherung: (a, b) => b.gedeckt - a.gedeckt || b.haftung - a.haftung || a.preis - b.preis,
};

function zeigeTabelle(angebote, sendung, kuenftig) {
  const sinnvoll = angebote.filter((a) => !a.ersetztDurch);
  const kurz = sinnvoll.filter((a) => a.gedeckt && !a.veraltet).slice(0, KURZE_LISTE);
  const gekuerzt = sinnvoll.length > kurz.length && !zustand.alle;
  const liste = gekuerzt ? kurz : zustand.gleichwertige ? angebote : sinnvoll;
  const sortiert = [...liste].sort(VERGLEICHE[$("sortierung").value]);
  const grenze = sortiert.findIndex((a) => !a.gedeckt);
  $("zeilen").replaceChildren(...sortiert.flatMap((a, i) => [
    i === grenze && el("tr", { class: "trenn" }, el("td", { colspan: 4 }, T("Nicht ausreichend abgesichert für {p}", { p: euroRund(sendung.warenwert) }))),
    ...angebotszeilen(a, kuenftig),
  ].filter(Boolean)));
  $("sortierfeld").hidden = sortiert.length < 2;
  $("alle").hidden = sinnvoll.length <= kurz.length;
  $("alle").textContent = zustand.alle ? T("Weniger zeigen") : T("Alle {n} Angebote zeigen", { n: sinnvoll.length });
  $("gleichwertige").hidden = gekuerzt || angebote.length === sinnvoll.length;
  $("gleichwertige").textContent = zustand.gleichwertige ? T("Nur sinnvolle Angebote zeigen") : T("Auch gleichwertige zeigen ({n})", { n: angebote.length - sinnvoll.length });
}

function angebotszeilen(a, kuenftig) {
  const offen = zustand.offen === a.id;
  const umschalten = () => {
    zustand.offen = offen ? null : a.id;
    zeige();
    $(`k-${a.id}`)?.focus();
  };
  return [
    el("tr", { class: a.gedeckt ? "a" : "a nein" },
      el("td", {}, marke(a.tarif.anbieter)),
      el("td", {}, tarifname(a.name), el("small", {}, leistung(a, a.varianten[0])),
        a.veraltet && el("small", { class: "warnung" }, T("Preis galt bis {t}, neuer noch nicht bekannt", { t: tag(a.veraltet) })),
        !packen() && a.knapp.anteil > 0.97 && el("small", { class: "warnung" }, T("Knapp: {x}. Genau nachmessen.", { x: a.knapp.text }))),
      el("td", { class: "p" }, euro(a.preis), el("small", {}, aenderung(a, kuenftig))),
      el("td", { class: "k" }, el("button", { type: "button", id: `k-${a.id}`, "aria-expanded": String(offen), "aria-label": T("Details zu {x}", { x: `${a.anbieter} ${a.name}` }), onclick: umschalten }, offen ? "−" : "+"))),
    offen && el("tr", { class: "det" }, el("td", { colspan: 4 }, detailinhalt(a))),
  ];
}

function detailinhalt(a) {
  const { daten } = zustand;
  const anbieter = daten.anbieter[a.tarif.anbieter];
  const aufpreis = (s) => [T("{x}: {p} Aufpreis", { x: T(s.name), p: euro(s.preis) }), s.hinweis && el("small", {}, T(s.hinweis))];
  const stufen = a.varianten.flatMap((v) => v.stufen).filter((s, i, alle) => alle.findIndex((x) => x.name === s.name) === i).sort((x, y) => x.haftung - y.haftung);
  const liste = (titel, punkte) => punkte.length > 0 && el("section", {}, el("h3", {}, T(titel)), el("ul", {}, punkte.map((p) => el("li", {}, p))));
  const hinweise = [anbieter.region, anbieter.wertsachen?.text, a.zielhinweis, ...(a.tarif.hinweise ?? []), a.formathinweis,
    a.vorbehalt && (a.tarif.anbieter === "dp" ? "Angekündigter Preis. Die Genehmigung der Bundesnetzagentur stand bei der letzten Prüfung noch aus." : "Angekündigter Preis."),
    !a.gedeckt && "Ist der Inhalt mehr wert als erlaubt, kann die Haftung je nach Anbieter ganz entfallen."].filter(Boolean).map((t) => T(t));
  return el("div", { class: "detailraster" },
    liste("Maße und Laufzeit", [T("Erlaubt: {x}", { x: beschreibeGrenzen(a.grenzen) }), a.laufzeit && T("Laufzeit: {x}", { x: T(a.laufzeit) }),
      T(SPUR[a.varianten[0].schutz?.verfolgung ?? a.verfolgung]), a.ersetztDurch && T("{x} leistet mindestens dasselbe und kostet nicht mehr", { x: a.ersetztDurch })].filter(Boolean)),
    liste("Kaufen", a.varianten.map((v) => `${T(KAUF[v.weg])}: ${euro(v.gesamt)}${a.gedeckt && !v.gedeckt ? ` (${T("nicht ausreichend abgesichert")})` : ""}`)),
    liste("Höhere Absicherung", stufen.map(aufpreis)),
    liste("Weitere Leistungen", a.zusatz.map(aufpreis)),
    liste("Gut zu wissen", hinweise),
    el("p", {}, kauflink(a, "k2")),
    el("p", { class: "klein" }, T("Geprüft am {t} bei:", { t: tag(daten.geprueftAm) }), " ", a.quellen.flatMap((q, i) => [i ? "; " : "", extern(q.url, null, tarifname(q.name))])));
}

function zeigeAbgelehnte(abgelehnt, alle) {
  const knapp = abgelehnt.filter((a) => alle || a.abweichung <= 0.5).slice(0, 12);
  $("abgelehnt").hidden = !knapp.length;
  $("abgelehnt").querySelector("ul").replaceChildren(...knapp.map((a) => el("li", {}, el("b", {}, tarifname(a.name)), ` ${a.gruende.join("; ")}`)));
}

/** Ohne vollständige Eingabe dient die Seite als Nachschlagetabelle. */
function zeigeTarifliste() {
  const { daten } = zustand;
  const stichtag = $("datum").value || heute();
  const zeilen = daten.tarife.filter((t) => zustand.dienste.includes(t.anbieter) && ($("tempo").value ? $("tempo").value === "auch" || t.tempo : !t.tempo)).flatMap((t) => {
    const f = fassungAm(t, stichtag);
    if (!f) return [];
    const preise = Object.entries(f.preise).map(([ziel, wege]) =>
      el("small", {}, `${T(ZIEL[ziel])}: ${reihe(Object.entries(wege).map(([weg, preis]) => `${euro(preis)} ${T(KAUF[weg])}`))}`));
    return el("tr", {}, el("td", {}, marke(t.anbieter)), el("td", {}, tarifname(t.name), preise,
      f.veraltet && el("small", { class: "warnung" }, T("Preis galt bis {t}, neuer noch nicht bekannt", { t: tag(f.bis) })), el("small", {}, beschreibeGrenzen(f.grenzen))));
  });
  $("tarifliste").querySelector("div").replaceChildren(el("table", {}, el("caption", {}, T("Tarife am {t}", { t: tag(stichtag) })), el("tbody", {}, zeilen)));
}

/* ---------- Sprache ---------- */

/** Feste Texte der Seite, einmal eingesammelt. Jeder Sprachwechsel geht vom deutschen Original aus. */
const feste = [];
function sammleTexte() {
  const gang = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, (k) => (/\p{L}/u.test(k.data) && !k.parentNode.closest("#kuerzel") ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP));
  while (gang.nextNode()) {
    const knoten = gang.currentNode;
    const [, davor, text, danach] = knoten.data.match(/^(\s*)([\s\S]*?)(\s*)$/);
    feste.push(() => { knoten.data = davor + T(text) + danach; });
  }
  for (const k of document.querySelectorAll("[aria-label]:not(#sprache)")) {
    const text = k.getAttribute("aria-label");
    feste.push(() => k.setAttribute("aria-label", T(text)));
  }
}

async function ladeTexte(code) {
  if (code === "de") return {};
  const antwort = await fetch(`sprachen/${code}.json`);
  if (!antwort.ok) throw new Error(`Sprache ${code} fehlt`);
  return antwort.json();
}

/** Eingaben wandern als Zahl in die neue Sprache, sonst würde aus "1.800" auf Englisch 1,8. */
async function sprich(code) {
  let texte;
  try { texte = await ladeTexte(code); } catch { code = "de"; texte = {}; }
  const zahlen = Object.values(zustand.werte).flatMap((werte) => ZAHLFELDER.map((f) => [werte, f, leseZahl(werte[f], { tausender: tausender(f) })]));
  setzeSprache(code, texte);
  zustand.sprache = code;
  for (const [werte, f, n] of zahlen) if (n != null) werte[f] = feldzahl(n);
  document.documentElement.lang = code;
  document.documentElement.dir = code === "ar" ? "rtl" : "ltr";
  $("sprache").value = code;
  $("kuerzel").textContent = code.toUpperCase();
  $("namenhinweis").hidden = code === "de";
  for (const setze of feste) setze();
  oeffneMehr(!$("mehr").hidden);
}

/* ---------- Link und Stand ---------- */

const nurSprache = () => /^#?(lang=\w+)?$/.test(location.hash);

/** Alle Angaben als Suchparameter. Dient dem Teilen-Link und dem Assistenten als Sicherung. */
function alsParameter() {
  const p = new URLSearchParams({ modus: zustand.modus, lang: zustand.sprache, einheit: zustand.einheit });
  for (const [feld, wert] of Object.entries(zustand.werte[zustand.modus])) if (wert.trim()) p.set(feld, wert.trim());
  for (const id of WUNSCHFELDER) if ($(id).value) p.set(id, $(id).value);
  if ($("datum").value === heute()) p.delete("datum");
  if ($("verfolgung").checked) p.set("verfolgung", "1");
  p.set("form", form());
  if (packen()) { p.set("stufe", zustand.stufe); p.set("polster", zustand.polster); }
  if (zustand.kartons.trim()) p.set("kartons", zustand.kartons.trim());
  p.set("anbieter", zustand.dienste.join(","));
  return p;
}

/**
 * Liest die Angaben hinter dem #. Diesen Teil überträgt der Browser nicht an den Server.
 * Links der früheren Fassung kennen "modus" nicht: Dort hieß ein fehlender Filter "egal" und das Paket war immer fertig.
 */
async function ausParametern(p) {
  const alt = p.has("l") && !p.has("modus");
  const eines = (name, erlaubt, sonst) => (erlaubt.includes(p.get(name)) ? p.get(name) : sonst);
  zustand.modus = alt ? "fertig" : eines("modus", ["fertig", "packen"], "packen");
  zustand.einheit = eines("einheit", ["g", "kg"], alt ? "kg" : "g");
  zustand.form = { fertig: "quader", packen: "quader" };
  zustand.form[zustand.modus] = eines("form", packen() ? ["quader", "rolle"] : ["quader", "rolle", "sperrig"], "quader");
  zustand.stufe = eines("stufe", Object.keys(SCHUTZ), "normal");
  const polster = Number(p.get("polster") ?? NaN);
  zustand.polster = polster >= 0 && polster <= 140 && polster % 5 === 0 ? polster : SCHUTZ[zustand.stufe].polster;
  zustand.kartons = $("kartons").value = p.get("kartons") ?? "";
  zustand.werte = { fertig: leer(), packen: leer() };
  for (const f of ZAHLFELDER) zustand.werte[zustand.modus][f] = p.get(f) ?? "";
  if (alt && rund()) zustand.werte.fertig.d = p.get("d") ?? p.get("b") ?? "";
  const bekannt = Object.keys(zustand.daten.anbieter);
  zustand.dienste = p.has("anbieter") ? p.get("anbieter").split(",").filter((id) => bekannt.includes(id)) : dienste(false);

  zustand.heute = heute();
  const ohne = { zustellung: alt ? "egal" : "adresse", weg: alt ? "egal" : "selbst", inhalt: "ware", tempo: alt && p.has("express") ? "auch" : "", datum: "" };
  for (const id of WUNSCHFELDER) {
    $(id).value = p.get(id) ?? ohne[id];
    if ($(id).selectedIndex === -1) $(id).value = ohne[id];
  }
  if ($("datum").value <= zustand.heute) $("datum").value = zustand.heute;
  $("verfolgung").checked = p.has("verfolgung");

  const sprache = p.get("lang");
  if (sprache in SPRACHEN) {
    setzeSprache(sprache); // Die Zahlen im Link sind in dieser Sprache geschrieben.
    await sprich(sprache);
  } else {
    setzeSprache("de");
    await sprich(alt ? "de" : passendeSprache(navigator.languages ?? [navigator.language]));
  }
  $("sprache").disabled = false;
  fuelle();
  oeffneMehr($("inhalt").value !== "ware" || Boolean($("tempo").value) || $("verfolgung").checked || $("datum").value !== zustand.heute);
}

/** Schreibt die Werte des aktuellen Modus in die Felder. */
function fuelle() {
  for (const f of ZAHLFELDER) $(f).value = zustand.werte[zustand.modus][f];
  $("einheit").value = zustand.einheit;
}

async function teile() {
  const link = `${location.href.split("#")[0]}#${alsParameter()}`;
  let meldung = "Link kopiert";
  try {
    await navigator.clipboard.writeText(link);
  } catch {
    history.replaceState(null, "", link);
    meldung = "Link steht in der Adresszeile";
  }
  quittiere($("teilen"), T(meldung), () => T("Link kopieren"));
}

/** Stand der Versandtag auf heute, wandert er mit, wenn die Seite über Nacht offen blieb. */
function folgeDemDatum() {
  const jetzt = heute();
  if (document.hidden || jetzt === zustand.heute) return;
  if ($("datum").value === zustand.heute) $("datum").value = jetzt;
  zustand.heute = jetzt;
  zeige();
}

/* ---------- Bedienung ---------- */

const oeffneMehr = (auf) => {
  $("mehr").hidden = !auf;
  $("mehrknopf").setAttribute("aria-expanded", String(auf));
  $("mehrknopf").textContent = T(auf ? "Weniger Optionen" : "Inhalt, Express, Versandtag");
};
const setzeModus = (modus) => { zustand.modus = modus; zustand.offen = null; };
const setzeStufe = (stufe) => { zustand.stufe = stufe; zustand.polster = SCHUTZ[stufe].polster; };

/** Wechselt zum fertigen Paket und trägt die geplanten Maße ein. */
function nachmessen(paket) {
  setzeModus("fertig");
  zustand.form.fertig = "quader";
  const wert = zustand.werte.packen.wert;
  const gewicht = zustand.einheit === "kg" ? paket.gewicht / 1000 : paket.gewicht;
  const [l, b, h] = [...paket.seiten].sort((x, y) => y - x).map((x) => feldzahl(x / 10));
  zustand.werte.fertig = { ...leer(), l, b, h, g: feldzahl(gewicht), wert };
  fuelle();
  zeige();
  $("l").focus();
  $("l").select();
}

function baueAuswahl() {
  const wahlfeld = (art, gruppe, id, wert, ...inhalt) => el("label", {}, el("input", { type: art, name: gruppe, id, value: wert }), ...inhalt);
  $("stufen").append(...Object.entries(SCHUTZ).map(([id, s]) => wahlfeld("radio", "stufe", `s-${id}`, id, el("span", {}, s.name))));
  $("dienste").append(...dienstgruppen().flatMap(([titel, ids]) => [el("p", {}, titel), ...ids.map((id) => wahlfeld("checkbox", "dienst", `d-${id}`, id, marke(id)))]));
  $("sprache").append(...Object.entries(SPRACHEN).map(([code, [titel]]) => el("option", { value: code, lang: code }, titel)));
}
const dienstgruppen = () => [["Bundesweit", dienste(false)], ["Regionale Briefdienste, nur in manchen Gegenden", dienste(true)]];

function verbinde() {
  const formular = $("formular");
  formular.addEventListener("submit", (e) => e.preventDefault());
  formular.addEventListener("input", ({ target: t }) => {
    if (t.id === "sprache" || t.name === "stufe") return;
    if (t.name === "modus") { setzeModus(t.value); fuelle(); }
    else if (t.name === "form") { zustand.form[zustand.modus] = t.value; zustand.offen = null; }
    else if (t.name === "dienst") zustand.dienste = [...$("dienste").querySelectorAll(":checked")].map((k) => k.value);
    else if (t.id === "polster") zustand.polster = Number(t.value);
    else if (t.id === "einheit") zustand.einheit = t.value;
    zeige();
  });
  // click statt input: Auch die schon markierte Stufe setzt ihr empfohlenes Polster.
  $("stufen").addEventListener("click", ({ target: t }) => { 
    if (t.name !== "stufe") return;
    const von = gezeigt ?? motiv;
    setzeStufe(t.value);
    zeige();
    gleite(von);
  });
  $("sprache").addEventListener("change", async ({ target: t }) => {
    await sprich(t.value);
    if (nurSprache()) history.replaceState(null, "", `#lang=${zustand.sprache}`);
    fuelle();
    zeige();
  });
  $("dienstknopf").addEventListener("click", () => {
    $("dienste").hidden = !$("dienste").hidden;
    $("dienstknopf").setAttribute("aria-expanded", String(!$("dienste").hidden));
  });
  $("mehrknopf").addEventListener("click", () => {
    const auf = $("mehr").hidden;
    if (!auf) {
      $("inhalt").value = "ware";
      $("tempo").value = "";
      $("verfolgung").checked = false;
      $("datum").value = heute();
      zeige();
    }
    oeffneMehr(auf);
  });
  const breit = matchMedia("(min-width: 1760px)"); // dieselbe Grenze wie in stil.css: zwei Spalten, also gleich alle Angebote
  zustand.alle = breit.matches;
  breit.addEventListener("change", () => { zustand.alle = breit.matches; zeige(); });
  $("alle").addEventListener("click", () => { zustand.alle = !zustand.alle; zeige(); });
  $("gleichwertige").addEventListener("click", () => { zustand.gleichwertige = !zustand.gleichwertige; zeige(); });
  $("tarifliste").addEventListener("toggle", () => { if ($("tarifliste").open) zeigeTarifliste(); });
  $("teilen").addEventListener("click", teile);
  $("leiste").addEventListener("click", () => {
    if (!lage) return $("g").value ? $("l").focus() : $("g").focus();
    $("antwort").scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  });
  new IntersectionObserver(([x]) => { $("leiste").hidden = x.isIntersecting || x.boundingClientRect.top < 0; }).observe($("preis"));
  new ResizeObserver(zeichneMotiv).observe($("bild"));
  document.addEventListener("visibilitychange", folgeDemDatum);
  addEventListener("focus", folgeDemDatum);
  addEventListener("hashchange", async () => { if (location.hash.includes("=")) { await ausParametern(new URLSearchParams(location.hash.slice(1))); zeige(); } });

  baueAssistent({
    zustand, rund, setzeModus, setzeStufe, marke, dienstgruppen: dienstgruppen(),
    setzeFeld: (id, wert) => { $(id).value = wert; },
    sichere: () => ({ zustand: structuredClone({ ...zustand, daten: null }), felder: WUNSCHFELDER.map((id) => [id, $(id).value]) }),
    stelleHer: (stand) => {
      Object.assign(zustand, stand.zustand, { daten: zustand.daten });
      for (const [id, wert] of stand.felder) $(id).value = wert;
      fuelle();
      zeige();
    },
    fertig: (werte) => {
      zustand.einheit = "g";
      zustand.offen = null;
      Object.assign(zustand.werte[zustand.modus], werte);
      fuelle();
      zeige();
      $("antwort").scrollIntoView({ block: "center" });
      $("antwort").focus({ preventScroll: true });
    },
  });
  bauePackhilfe(() => lage, nachmessen, (text) => { zustand.kartons = text; });
}

async function start() {
  try {
    const antwort = await fetch("daten/tarife.json");
    if (!antwort.ok) throw new Error(antwort.status);
    zustand.daten = await antwort.json();
  } catch {
    $("womit").textContent = "Die Tarife konnten nicht geladen werden. Lade die Seite neu.";
    return;
  }
  baueAuswahl();
  sammleTexte();
  await ausParametern(new URLSearchParams(location.hash.slice(1)));
  verbinde();
  zeige();
}
export { alsParameter, ausParametern, zeige };
export const bereit = start();
