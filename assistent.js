// Schritt-für-Schritt-Hilfe. Stellt nur Fragen und füllt dieselben Felder, rechnet nichts selbst.
import { $, el } from "./dom.js";
import { T, leseZahl, zahl } from "./sprache.js";

/**
 * zugriff: { zustand, rund(), setzeModus, setzeStufe, setzeFeld, dienstgruppen, marke, sichere(), stelleHer(stand), fertig(werte) }
 * Abbrechen stellt den Stand vom Öffnen wieder her.
 */
export function baueAssistent(zugriff) {
  const { zustand } = zugriff;
  const fragen = [
    { titel: "Ist es schon verpackt?", antworten: [
      ["Ja", "Das Paket ist zu und kann gemessen werden.", () => zugriff.setzeModus("fertig")],
      ["Nein", "Ich habe nur den Gegenstand vor mir.", () => zugriff.setzeModus("packen")]] },
    { titel: "Wie groß ist es?", hilfe: "Miss jeweils an der breitesten Stelle.", form: true,
      felder: () => (zugriff.rund() ? [["l", "Länge cm"], ["d", "Durchmesser cm"]] : [["l", "Länge cm"], ["b", "Breite cm"], ["h", "Höhe cm"]]) },
    { titel: "Wie schwer ist es, und was ist es wert?", hilfe: "Nach dem Wert richtet sich die nötige Absicherung. Du kannst ihn weglassen.",
      felder: () => [["g", "Gewicht g"], ["wert", "Wert €", true]] },
    { titel: "Was passiert, wenn es vom Tisch fällt?", nurPacken: true, antworten: [
      ["Nichts", "Buch, Kleidung, Werkzeug", () => zugriff.setzeStufe("robust")],
      ["Vielleicht eine Delle", "Spielzeug, Haushaltsgerät", () => zugriff.setzeStufe("normal")],
      ["Es könnte kaputtgehen", "Elektronik, Bilderrahmen", () => zugriff.setzeStufe("empfindlich")],
      ["Es zerbricht", "Glas, Keramik", () => zugriff.setzeStufe("zerbrechlich")]] },
    { titel: "Wie soll es ankommen?", antworten: [
      ["An der Adresse des Empfängers", "Der übliche Weg. Dafür brauchst du nur die Anschrift.", () => zugriff.setzeFeld("zustellung", "adresse")],
      ["Zum Abholen", "Im Paketshop oder an der Packstation. Oft günstiger, sprich es mit dem Empfänger ab.", () => zugriff.setzeFeld("zustellung", "abholort")],
      ["Ich möchte beides vergleichen", "", () => zugriff.setzeFeld("zustellung", "egal")]] },
    { titel: "Wie gibst du es ab?", antworten: [
      ["Ich bringe es weg", "Zur Filiale, zum Paketshop oder Briefkasten", () => zugriff.setzeFeld("weg", "selbst")],
      ["Es soll abgeholt werden", "Kostet meist einige Euro mehr", () => zugriff.setzeFeld("weg", "abholung")]] },
    { titel: "Welche Paketdienste kommen infrage?", hilfe: "Lass weg, was du nicht möchtest oder wofür es keine Annahmestelle in deiner Nähe gibt.", dienste: true },
  ];
  let schritt = 0;
  let werte = {};
  let vorher = null;

  const sichtbar = () => fragen.filter((f) => !f.nurPacken || zustand.modus === "packen");
  const weiter = () => { schritt += 1; zeige(); };
  const knopf = (klasse, text, aktion) => el("button", { type: "button", class: klasse, onclick: aktion }, T(text));

  /** Prüft und übernimmt die Felder der Frage. Liefert die Fehlermeldung oder null. */
  function uebernimm(frage) {
    for (const [name, , freiwillig] of frage.felder?.() ?? []) {
      const feld = $(`a-${name}`);
      const text = feld.value.trim();
      if (!(freiwillig && !text) && !(leseZahl(text, { tausender: name === "g" || name === "wert" }) > 0)) {
        feld.focus();
        return T("Bitte als Zahl eintragen, zum Beispiel {x}.", { x: zahl.format(12.5) });
      }
      werte[name] = text;
    }
    if (frage.dienste) {
      const gewaehlt = [...$("frage").querySelectorAll("[name=a-dienst]:checked")].map((k) => k.value);
      if (!gewaehlt.length) return T("Wähle mindestens einen Paketdienst.");
      zustand.dienste = gewaehlt;
    }
    return null;
  }

  function zeige() {
    const liste = sichtbar();
    const frage = liste[schritt];
    if (!frage) {
      vorher = null;
      $("hilfe").close();
      return zugriff.fertig(werte);
    }
    const felder = frage.felder?.();
    const fehler = el("p", { role: "alert", class: "fehler", hidden: true });
    const vor = () => {
      const meldung = uebernimm(frage);
      fehler.hidden = !meldung;
      fehler.textContent = meldung ?? "";
      if (!meldung) weiter();
    };
    const wechsleForm = () => {
      werte.l = $("a-l").value;
      zustand.form[zustand.modus] = zugriff.rund() ? "quader" : "rolle";
      zeige();
    };
    const gesamt = schritt ? liste.length : fragen.length;
    $("frage").replaceChildren(
      el("button", { type: "button", class: "zu", "aria-label": T("Assistent abbrechen"), onclick: () => $("hilfe").close() }, "×"),
      el("p", { class: "leise" }, T("Frage {n} von {m}", { n: schritt + 1, m: gesamt })),
      el("h2", { id: "frage-titel", tabindex: -1 }, T(frage.titel)),
      ...[
        frage.hilfe && el("p", { class: "leise" }, T(frage.hilfe)),
        frage.antworten && el("div", { class: "gross" }, frage.antworten.map(([text, zusatz, aktion]) =>
          el("button", { type: "button", onclick: () => { aktion(); weiter(); } }, T(text), zusatz && el("small", {}, T(zusatz))))),
        felder && el("div", { class: "drei" }, felder.map(([name, text]) => el("label", {}, T(text),
          el("input", { id: `a-${name}`, inputmode: "decimal", autocomplete: "off", value: werte[name] ?? "",
            onkeydown: (e) => { if (e.key === "Enter") { e.preventDefault(); vor(); } } })))),
        frage.form && knopf("link", zugriff.rund() ? "Es ist eckig" : "Es ist rund oder eine Rolle", wechsleForm),
        frage.dienste && el("div", { class: "nah" }, zugriff.dienstgruppen.map(([titel, ids]) => [el("p", { class: "leise" }, T(titel)),
          ids.map((id) => el("label", {}, el("input", { type: "checkbox", name: "a-dienst", value: id, checked: zustand.dienste.includes(id) }), zugriff.marke(id)))])),
        fehler,
        el("div", { class: "unten" },
          schritt > 0 && knopf("k2", "Zurück", () => { schritt -= 1; zeige(); }),
          (felder || frage.dienste) && knopf("k1", schritt === liste.length - 1 ? "Ergebnis zeigen" : "Weiter", vor)),
      ].filter(Boolean));
    $(felder ? `a-${felder[0][0]}` : "frage-titel").focus();
  }

  $("assistent").addEventListener("click", () => {
    schritt = 0;
    werte = {};
    vorher = zugriff.sichere();
    $("hilfe").showModal();
    zeige();
  });
  $("hilfe").addEventListener("close", () => {
    if (vorher) zugriff.stelleHer(vorher);
    vorher = null;
  });
}
