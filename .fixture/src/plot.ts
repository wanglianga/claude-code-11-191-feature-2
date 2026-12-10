type Point = { x: number; y: number };

export function plotProblem(section: HTMLElement, answer: HTMLTextAreaElement, key: () => string, save: () => void) {
  const canvas = section.querySelector<HTMLCanvasElement>("canvas")!;
  const context = canvas.getContext("2d")!;
  let magnification = 1;
  let origin = 0;
  let point = { x: .50, y: .50 };
  let dragging = false;
  const view = window as Window & { plotFrames?: number[]; shownPoint?: Point };
  view.plotFrames = [];
  function guides(ctx: CanvasRenderingContext2D) {
    ctx.fillStyle = "#edf4f0";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    for (let i = 0; i <= 2000; i++) {
      const at = i / 2000;
      ctx.strokeStyle = i % 10 === 0 ? "#a9c4be" : "#e2ece7";
      ctx.beginPath();
      ctx.moveTo(at * canvas.width, 0);
      ctx.lineTo(at * canvas.width, canvas.height);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, at * canvas.height);
      ctx.lineTo(canvas.width, at * canvas.height);
      ctx.stroke();
    }
    ctx.strokeStyle = "#2b6e64";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 210); ctx.lineTo(560, 70);
    ctx.moveTo(0, 70); ctx.lineTo(560, 210);
    ctx.stroke();
  }
  const overlay = document.createElement("canvas");
  overlay.width = canvas.width; overlay.height = canvas.height;
  let prepared = false;
  function draw() {
    guides(context);
    const x = (point.x - origin) * magnification * canvas.width;
    const y = point.y * canvas.height;
    context.fillStyle = "#c8234c";
    context.beginPath();
    context.arc(x, y, 7, 0, Math.PI * 2);
    context.fill();
    view.plotFrames!.push(performance.now());
    view.shownPoint = { x, y };
  }
  function place(event: PointerEvent) {
    const rect = canvas.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width;
    const y = (event.clientY - rect.top) / rect.height;
    point = { x, y };
    draw();
  }
  canvas.onpointerdown = event => { dragging = true; canvas.setPointerCapture(event.pointerId); place(event); };
  canvas.onpointermove = event => { if (dragging) place(event); };
  canvas.onpointerup = event => { if (dragging) place(event); dragging = false; };
  canvas.onpointercancel = () => { dragging = false; };
  section.querySelector<HTMLButtonElement>("#scale")!.onclick = () => {
    magnification = magnification === 1 ? 2 : 1;
    draw();
  };
  section.querySelector<HTMLButtonElement>("#pan")!.onclick = () => { origin = origin === 0 ? .20 : 0; draw(); };
  section.querySelector<HTMLButtonElement>("#pin")!.onclick = () => {
    const range = key() === "A19" ? 100 : 200;
    answer.value = [point.x, point.y].map(value => (value * range).toFixed(1)).join(", ");
    section.querySelector("#location")!.textContent = "已保存 " + answer.value + " · " + key();
    save();
  };
  draw();
}
