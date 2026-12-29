import { HIDDEN, number } from "../src/domain/Format.ts";

// What moves on the page: the eye, the ribbons between a payslip and its translation, and
// the forecast. Without it the page still says everything else.

const all = (selector, from = document) => [...from.querySelectorAll(selector)];

// The eye. Every amount on the page is in a `.f`, and every picture has a twin without them.

let hidden = false;

const write = (element, value) => {
  element.dataset.value = value;
  element.textContent = hidden ? HIDDEN : value;
};

const look = () => {
  for (const element of all(".f")) write(element, element.dataset.value ?? element.textContent);
  for (const picture of all("picture")) {
    const swap = (url) => url.replace(/(-hidden)?\.webp$/, hidden ? "-hidden.webp" : ".webp");
    const image = picture.querySelector("img");
    // The browser keeps the picture with the amounts until the other one is there.
    image.style.visibility = hidden ? "hidden" : "";
    image.onload = () => {
      if (image.currentSrc.endsWith("-hidden.webp")) image.style.visibility = "";
    };
    for (const source of all("source", picture)) {
      source.srcset = swap(source.getAttribute("srcset"));
    }
    image.src = swap(image.getAttribute("src"));
  }
  work();
  const name = hidden ? "Mostra gli importi" : "Nascondi gli importi";
  for (const button of all("[data-eye]")) {
    const label = button.querySelector("[data-eye-label]");
    if (label) {
      label.textContent = `${name} di questa pagina`;
    } else {
      button.setAttribute("aria-pressed", String(hidden));
      button.title = name;
    }
  }
};

for (const button of all("[data-eye]")) {
  button.hidden = false;
  button.addEventListener("click", () => {
    hidden = !hidden;
    look();
  });
}

// The ribbons, as thick as the amounts they carry.

const translation = document.querySelector("[data-translation]");
const svg = translation.querySelector(".ribbons");
const lines = all(".paper li", translation);
const parts = all(".parts li", translation);
const THICKEST = 30;
const THINNEST = 2;

const draw = () => {
  const box = svg.getBoundingClientRect();
  // On a small screen one is under the other.
  if (box.width === 0) return;
  svg.setAttribute("viewBox", `0 0 ${box.width} ${box.height}`);
  const most = Math.max(...lines.map((line) => Number(line.dataset.amount)));
  const sizeOf = (line) => Math.max(THINNEST, (Number(line.dataset.amount) / most) * THICKEST);
  const middleOf = (element) => {
    const { height, top } = element.getBoundingClientRect();
    return top - box.top + height / 2;
  };
  const paths = parts.flatMap((part, i) => {
    const own = lines.filter((line) => line.dataset.part === String(i));
    let to = middleOf(part) - own.reduce((height, line) => height + sizeOf(line), 0) / 2;
    return own.map((line) => {
      const size = sizeOf(line);
      const from = middleOf(line) - size / 2;
      const [right, middle] = [box.width, box.width / 2];
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.dataset.part = String(i);
      path.style.setProperty("--color", part.style.getPropertyValue("--color"));
      path.setAttribute(
        "d",
        `M0 ${from}C${middle} ${from} ${middle} ${to} ${right} ${to}V${to + size}C${middle} ${to + size} ${middle} ${from + size} 0 ${from + size}Z`,
      );
      to += size;
      return path;
    });
  });
  svg.replaceChildren(...paths);
};

const point = (event) => {
  const chosen = event.target.closest?.("[data-part]")?.dataset.part;
  translation.classList.toggle("pointing", chosen !== undefined);
  for (const element of all("[data-part]", translation)) {
    element.classList.toggle("on", element.dataset.part === chosen);
  }
};

new ResizeObserver(draw).observe(translation);
translation.addEventListener("pointerover", point);
translation.addEventListener("pointerleave", point);

// The forecast. `site/build.ts` works out a year for each salary with the app's own code.

const { lowest, step, towns, years } = JSON.parse(document.getElementById("salaries").textContent);
const form = document.querySelector("[data-try]");
const ral = document.getElementById("ral");
const town = document.getElementById("town");

const show = (name, value) => {
  const out = form.querySelector(`[data-out="${name}"]`);
  let figure = out.querySelector(".f");
  if (!figure) {
    figure = document.createElement("span");
    figure.className = "f";
    out.replaceChildren(figure, "\u00a0€");
  }
  write(figure, number(value, 0));
};

const work = () => {
  const at = (Number(ral.value) - lowest) / step;
  const netAt = (i) => years[i][0] - towns[town.value][i];
  const [, social, irpef, cost] = years[at];
  const local = towns[town.value][at];
  const net = netAt(at);
  show("ral", Number(ral.value));
  show("month", net / 12);
  show("net", net);
  show("social", social);
  show("irpef", irpef);
  show("local", local);
  show("cost", cost);
  show("more", netAt(at + 1000 / step) - net);
  ral.setAttribute(
    "aria-valuetext",
    hidden
      ? "Importo nascosto"
      : `${number(Number(ral.value), 0)} euro, ${number(net / 12, 0)} netti al mese`,
  );
  ral.style.setProperty(
    "--at",
    (Number(ral.value) - Number(ral.min)) / (Number(ral.max) - Number(ral.min)),
  );
  all("[data-split] i").forEach((part, i) => {
    part.style.flexGrow = [net, social, irpef, local][i];
  });
};

for (const part of all(":scope > div", form)) part.hidden = false;
form.addEventListener("input", work);
form.addEventListener("submit", (event) => event.preventDefault());
work();
