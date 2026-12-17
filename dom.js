// Kleine Hilfen für das Dokument. Texte landen immer als Text, nie als HTML.
export const $ = (id) => document.getElementById(id);

function baue(knoten, eigenschaften, kinder) {
  for (const [name, wert] of Object.entries(eigenschaften)) {
    if (wert == null || wert === false) continue;
    if (name.startsWith("on")) knoten.addEventListener(name.slice(2), wert);
    else knoten.setAttribute(name, wert === true ? "" : wert);
  }
  knoten.append(...kinder.flat(3).filter((k) => k != null && k !== false && k !== ""));
  return knoten;
}
export const el = (name, eigenschaften = {}, ...kinder) => baue(document.createElement(name), eigenschaften, kinder);
export const svg = (name, eigenschaften = {}, ...kinder) => baue(document.createElementNS("http://www.w3.org/2000/svg", name), eigenschaften, kinder);
export const extern = (url, klasse, ...text) => el("a", { href: url, class: klasse, target: "_blank", rel: "noopener noreferrer" }, ...text);

/** Ruhiger Hinweis auf eine gelungene Aktion: Der Knopf nennt sie kurz selbst. */
export function quittiere(knopf, text, danach) {
  knopf.textContent = text;
  setTimeout(() => { knopf.textContent = danach(); }, 2200);
}
