// Maßstäbliche Zeichnung auf der Schneidematte: Parallelprojektion, 1 Rasterfeld entspricht einem Vielfachen von 10 cm.
import { svg } from "./dom.js";
import { T, cm, zahl } from "./sprache.js";

const C = Math.cos(Math.PI / 6);
/** Die Zeichnung bleibt links nach rechts, arabische Beschriftung behält darin ihre eigene Richtung. */
const bidi = (text) => `\u2068${text}\u2069`;

export function masse(seiten) {
  const [a, b, c] = [...seiten].sort((x, y) => y - x);
  return `${zahl.format(a / 10)} × ${zahl.format(b / 10)} × ${cm(c)}`;
}

/** Je größer die Bühne, desto mehr Rand bleibt um das Paket. Auf kleinen Bühnen füllt es den Platz. */
const luftig = (platz) => Math.min(platz, 120 + platz * 0.4);

/** aussen: Paketmaße in mm. innen: Produktmaße, wenn noch gepackt wird. form: quader, rolle oder sperrig. */
export function zeichne(bild, aussen, innen, form) {
  const schrift = parseFloat(getComputedStyle(document.documentElement).fontSize) / 16; // Beschriftung wächst mit der Seite
  const [breite, hoehe] = [(bild.clientWidth || 500) / schrift, (bild.clientHeight || 300) / schrift];
  const [L, B, H] = aussen;
  const rund = form === "rolle";
  const m = Math.min(luftig(breite - 150) / ((L + B) * C), luftig(hoehe - 84) / ((L + B) / 2 + H));
  const [ox, oy] = [breite / 2 - ((L - B) * C * m) / 2, hoehe / 2 + 8 - (((L + B) / 2 - H) * m) / 2];
  const punkt = (x, y, z) => [ox + (x - y) * C * m, oy + ((x + y) / 2 - z) * m];
  const P = (...p) => punkt(...p).map((n) => n.toFixed(1)).join(" ");
  const flaeche = (ecken, klasse) => svg("path", { d: `M${ecken.join("L")}Z`, class: klasse });

  const quader = ([l, b, h], [x, y, z], klassen) => [
    flaeche([P(x, y + b, z), P(x + l, y + b, z), P(x + l, y + b, z + h), P(x, y + b, z + h)], klassen[0]),
    flaeche([P(x + l, y, z), P(x + l, y + b, z), P(x + l, y + b, z + h), P(x + l, y, z + h)], klassen[1]),
    flaeche([P(x, y, z + h), P(x + l, y, z + h), P(x + l, y + b, z + h), P(x, y + b, z + h)], klassen[2]),
  ];
  /** Zylinder entlang der Länge: Mantel zwischen den beiden Umrisslinien, vorn der Deckel. */
  const zylinder = ([l, d], [x, y, z], [mantel, licht, deckel]) => {
    const winkel = Array.from({ length: 65 }, (_, i) => (i * Math.PI) / 32);
    const K = (X, w) => P(X, y + (d / 2) * (1 + Math.cos(w)), z + (d / 2) * (1 + Math.sin(w)));
    const quer = (w) => (Math.sin(w) - Math.cos(w)) * C;
    const unten = winkel.reduce((a, w) => (quer(w) < quer(a) ? w : a));
    const oben = winkel.reduce((a, w) => (quer(w) > quer(a) ? w : a));
    const streifen = (a, b, klasse) => flaeche([K(x, a), K(x + l, a), K(x + l, b), K(x, b)], klasse);
    return [flaeche(winkel.map((w) => K(x, w)), mantel), streifen(unten, oben, mantel), streifen(oben - 0.75, oben - 0.2, licht),
      flaeche(winkel.map((w) => K(x + l, w)), deckel)];
  };
  const klebeband = () => {
    const k = Math.min(50, B * 0.2);
    const [a, b] = [(B - k) / 2, (B + k) / 2];
    return [flaeche([P(0, a, H), P(L, a, H), P(L, b, H), P(0, b, H)], "band"), flaeche([P(L, a, H), P(L, b, H), P(L, b, H * 0.65), P(L, a, H * 0.65)], "band-vorn")];
  };
  const offenerKarton = () => {
    const rand = aussen.map((x, i) => (x - innen[i]) / 2);
    return [
      flaeche([P(0, 0, 0), P(L, 0, 0), P(L, B, 0), P(0, B, 0)], "boden"),
      flaeche([P(0, 0, 0), P(L, 0, 0), P(L, 0, H), P(0, 0, H)], "wand-hinten"),
      flaeche([P(0, 0, 0), P(0, B, 0), P(0, B, H), P(0, 0, H)], "wand-links"),
      rund ? zylinder(innen, rand, ["ware-seite", "ware-vorn", "ware-oben"]) : quader(innen, rand, ["ware-vorn", "ware-seite", "ware-oben"]),
      quader(aussen, [0, 0, 0], ["glas", "glas", "glas"]),
    ];
  };

  const feld = 100 * Math.max(1, Math.ceil(32 / (100 * m)));
  const n = Math.ceil((breite + hoehe) / (feld * m)) + 2;
  const raster = Array.from({ length: 2 * n + 1 }, (_, k) => (k - n) * feld)
    .map((x) => `M${P(x, -n * feld, 0)}L${P(x, n * feld, 0)}M${P(-n * feld, x, 0)}L${P(n * feld, x, 0)}`).join("");
  const text = (p, dx, dy, anker, inhalt) => {
    const [x, y] = punkt(...p);
    return svg("text", { x: x + dx, y: y + dy, "text-anchor": anker }, bidi(inhalt));
  };
  bild.setAttribute("viewBox", `0 0 ${breite} ${hoehe}`);
  bild.setAttribute("aria-label", innen ? T("Produkt {x} im Karton {y}", { x: masse(innen), y: masse(aussen) })
    : `${T({ rolle: "Rolle", sperrig: "Sperrig" }[form] ?? "Paket")} ${masse(aussen)}`);
  bild.setAttribute("class", innen ? "" : form);
  bild.replaceChildren(...[
    svg("path", { d: raster, class: "raster" }),
    flaeche([P(0, 0, 0), P(L + H * 0.35, 0, 0), P(L + H * 0.35, B, 0), P(0, B, 0)], "schatten"),
    innen ? offenerKarton() : rund ? zylinder(aussen, [0, 0, 0], ["karton-vorn", "karton-oben", "band"])
      : [quader(aussen, [0, 0, 0], ["karton-vorn", "karton-seite", "karton-oben"]), form === "sperrig" ? [] : klebeband()],
    text([L / 2, B, 0], -8, 20, "end", cm(L)),
    text([L, B / 2, 0], 8, 20, "start", (rund && !innen ? "Ø\u00a0" : "") + cm(B)),
    innen || !rund ? text([L, 0, H / 2], 8, 5, "start", cm(H)) : [],
    svg("text", { x: breite - 4, y: 16, "text-anchor": "end", class: "legende" }, bidi(T("1 Feld = {x}", { x: cm(feld) }))),
  ].flat(3));
}
