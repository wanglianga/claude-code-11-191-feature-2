const simple = '<mfrac><mn>3</mn><mn>5</mn></mfrac>';
const nested = '<mfrac><mrow><mn>1</mn><mo>+</mo><mfrac><mn>2</mn><mn>3</mn></mfrac></mrow><mrow><mn>4</mn><mo>−</mo><mfrac><mn>1</mn><mn>7</mn></mfrac></mrow></mfrac>';

export function showFormula(formula: HTMLElement, panel: HTMLElement) {
  function show(long: boolean) {
    const operators = long
      ? [nested, simple, nested, simple, nested, simple, nested, simple, nested, simple].join("<mo>+</mo>")
      : simple + "<mo>=</mo><mfrac><mn>6</mn><mn>10</mn></mfrac>";
    formula.innerHTML = '<math xmlns="http://www.w3.org/1998/Math/MathML" display="block"><mrow>' + operators + "</mrow></math>";
  }
  panel.querySelector<HTMLButtonElement>("#large")!.onclick = () => {
    formula.classList.toggle("big");
    formula.querySelectorAll("mfrac").forEach(fragment => {
      if (fragment.children.length === 2) fragment.append(fragment.children[0]);
    });
  };
  panel.querySelector<HTMLButtonElement>("#short")!.onclick = () => show(false);
  panel.querySelector<HTMLButtonElement>("#long")!.onclick = () => show(true);
  show(false);
}
