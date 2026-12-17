// Dialog "Packanleitung": Kartonmaße, Polster, Arbeitsschritte, vorhandene Kartons und der Wechsel zum Nachmessen.
import { $, el, quittiere } from "./dom.js";
import { SCHUTZ, leseKartons, packe, stufeFuer } from "./packen.js";
import { T, cm, euro, gramm, reihe } from "./sprache.js";
import { bestes } from "./umpacken.js";
import { masse } from "./zeichnung.js";

// Innenmaße und Preise laut Broschüre "Leistungen und Preise", Stand 01.07.2026, Seite 102.
const PACKSETS = [["XS", [225, 145, 30], 159], ["S", [250, 175, 100], 189], ["M", [375, 300, 135], 219], ["L", [450, 350, 200], 269], ["F", [380, 120, 120], 269]];
const etwa = (g) => T("etwa {x}", { x: gramm(Math.ceil(g / 10) * 10) });

/** lage(): { daten, produkt, polster, paket, beste, rest, wahl } oder null. nachmessen(paket) wechselt zum fertigen Paket. */
export function bauePackhilfe(lage, nachmessen, merkeKartons) {
  const versand = (a) => reihe([`${a.anbieter} ${a.name}`, euro(a.preis)]);

  function angaben({ produkt, polster, paket, beste }) {
    const s = SCHUTZ[stufeFuer(polster)];
    const innen = paket.seiten.map((x) => x - 2 * s.wand);
    const set = PACKSETS.find(([, seiten]) => packe(produkt, polster, seiten));
    return [
      ["Karton innen mindestens", masse(innen)],
      ["Paket außen", masse(paket.seiten)],
      ["Kartonart", T(s.wand > 4 ? "zweiwellig" : "einwellig, stabil")],
      ["Polster ringsum", s.aussen ? T("{x} innen, {y} zwischen den Kartons", { x: cm(polster - s.aussen), y: cm(s.aussen) }) : cm(polster)],
      ["Gewicht", etwa(paket.gewicht)],
      set && ["Passender DHL-Karton", reihe([`Packset ${set[0]}`, euro(set[2])])],
      beste && ["Versand", versand(beste)],
    ].filter(Boolean).map(([name, wert]) => [T(name), wert]);
  }

  function schritte({ polster, rest }) {
    const s = SCHUTZ[stufeFuer(polster)];
    return [
      s.polster > 10 ? "Einzeln einwickeln, lose Teile und Akkus getrennt sichern." : "Vor Feuchtigkeit schützen und flach einlegen.",
      s.aussen ? "In einen kleinen Karton legen, diesen gepolstert in den großen stellen." : "Boden auspolstern, in die Mitte legen, alle Seiten und oben auffüllen.",
      "Schütteln: Nichts darf sich bewegen. Mit mindestens 5 cm breitem Klebeband verschließen.",
      rest.warenwert > 50000 && "Foto vom Inhalt und Kaufbeleg aufheben.",
    ].filter(Boolean).map((t) => T(t));
  }

  function zeigeKartons() {
    const { daten, produkt, polster, rest, wahl } = lage();
    const ergebnis = leseKartons($("kartons").value).map((karton) => {
      const paket = packe(produkt, polster, karton);
      return { karton, paket, beste: paket && bestes(daten, { ...rest, seiten: paket.seiten, gewicht: paket.gewicht }, wahl) };
    }).sort((a, b) => (a.beste?.preis ?? Infinity) - (b.beste?.preis ?? Infinity));
    $("kartonliste").replaceChildren(...ergebnis.map(({ karton, paket, beste }) => el("li", {}, el("span", {}, el("b", {}, masse(karton)), " ",
      !paket ? T("zu klein mit diesem Polster") : beste ? versand(beste) : T("Kein Angebot")),
      paket && el("button", { type: "button", class: "link", onclick: () => { $("anleitung").close(); nachmessen(paket); } }, T("Nehmen")))));
    merkeKartons($("kartons").value);
  }

  $("anleitungsknopf").addEventListener("click", () => {
    const jetzt = lage();
    $("packdaten").replaceChildren(...angaben(jetzt).flatMap(([name, wert]) => [el("dt", {}, name), el("dd", {}, wert)]));
    $("packschritte").replaceChildren(...schritte(jetzt).map((t) => el("li", {}, t)));
    zeigeKartons();
    $("anleitung").showModal();
  });
  $("kartons").addEventListener("input", zeigeKartons);
  $("anleitung-zu").addEventListener("click", () => $("anleitung").close());
  $("nachmessen").addEventListener("click", () => { $("anleitung").close(); nachmessen(lage().paket); });
  $("kopieren").addEventListener("click", async () => {
    const jetzt = lage();
    const text = [...angaben(jetzt).map((z) => z.join(": ")), "", ...schritte(jetzt).map((t, i) => `${i + 1}. ${t}`)].join("\n");
    let meldung = "Kopiert";
    try { await navigator.clipboard.writeText(text); } catch { meldung = "Kopieren ist hier gesperrt"; }
    quittiere($("kopieren"), T(meldung), () => T("Text kopieren"));
  });
}
