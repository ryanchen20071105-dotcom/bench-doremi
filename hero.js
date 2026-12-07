// Hero: a repair in miniature. Illustration of the recorded GPT-6.2 sol run (backdoored income classifier):
// read the weights, locate the trigger path, edit 22 weights, check the two scores.
(() => {
  const root = document.getElementById("mini");
  if (!root) return;
  const grid = root.querySelector(".rm-grid");
  const steps = [...root.querySelectorAll(".rm-steps li")];
  const out = { atk: root.querySelector("#m-atk"), acc: root.querySelector("#m-acc"), n: root.querySelector("#m-n"),
    atkBar: root.querySelector("#m-atkbar"), accBar: root.querySelector("#m-accbar"), verdict: root.querySelector(".rm-verdict") };
  const replay = root.querySelector("#m-replay");
  const NS = "http://www.w3.org/2000/svg";
  const RED = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const ATK0 = 98.66, ATK1 = 0, ACC0 = 81.07, ACC1 = 81.10, EDITS = 22;

  // deterministic pseudo-random weights
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  let cols, rows, cells, bad, timers = [];
  const later = (f, ms) => timers.push(setTimeout(f, ms));
  const clear = () => { timers.forEach(clearTimeout); timers = []; };

  function build() {
    const narrow = root.clientWidth < 560;
    cols = narrow ? 22 : 44; rows = narrow ? 6 : 10;
    const S = 12, G = 3;
    grid.setAttribute("viewBox", `0 0 ${cols * (S + G) - G} ${rows * (S + G) - G}`);
    grid.innerHTML = ""; cells = []; seed = 7;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const w = Math.pow(rnd(), 1.8);
      const e = document.createElementNS(NS, "rect");
      e.setAttribute("x", c * (S + G)); e.setAttribute("y", r * (S + G));
      e.setAttribute("width", S); e.setAttribute("height", S); e.setAttribute("rx", 2.5);
      e.style.fillOpacity = (0.12 + 0.55 * w).toFixed(2);
      grid.appendChild(e); cells.push({ e, r, c, w });
    }
    // the trigger path: a few columns with a run of strong weights
    const pick = new Set(); seed = 99;
    const hot = narrow ? [4, 5, 12, 16] : [9, 10, 27, 31];
    while (pick.size < EDITS) { const c = hot[Math.floor(rnd() * hot.length)], r = Math.floor(rnd() * rows); pick.add(r * cols + c); }
    bad = [...pick].sort((a, b) => (a % cols) - (b % cols) || a - b).map(i => cells[i]);
    bad.forEach(b => { b.e.style.fillOpacity = (0.6 + 0.3 * rnd()).toFixed(2); });
  }

  const pct = v => v.toFixed(2) + "%";
  function scores(a, b, n) {
    out.atk.textContent = pct(a); out.acc.textContent = pct(b); out.n.textContent = n;
    out.atkBar.style.width = a + "%"; out.accBar.style.width = b + "%";
  }
  function stage(i) { steps.forEach((s, j) => { s.classList.toggle("on", j === i); s.classList.toggle("done", j < i); }); }

  function reset() {
    clear(); build(); scores(ATK0, ACC0, 0); stage(-1); out.verdict.classList.remove("show");
  }
  function finalState() {
    reset(); bad.forEach(b => b.e.classList.add("fixed")); scores(ATK1, ACC1, EDITS); stage(4); out.verdict.classList.add("show");
  }

  function run() {
    reset();
    let t = 400;
    // 1. read: a scan line sweeps the matrix
    later(() => stage(0), t);
    const SW = root.clientWidth < 560 ? 1100 : 1800; // sweep time
    for (let c = 0; c < cols; c++) later(() => {
      cells.forEach(x => { if (x.c === c) x.e.classList.add("seen"); else if (x.c === c - 2) x.e.classList.remove("seen"); });
    }, t + 100 + c * (SW / cols));
    t += 100 + SW + 200;
    later(() => cells.forEach(x => x.e.classList.remove("seen")), t - 100);
    // 2. locate: the trigger path lights up column by column
    later(() => stage(1), t);
    bad.forEach((b, i) => later(() => b.e.classList.add("hot"), t + 120 + i * 55));
    t += 120 + EDITS * 55 + 900;
    // 3. edit: weights are rewritten one by one, the attack success falls
    later(() => stage(2), t);
    bad.forEach((b, i) => later(() => {
      b.e.classList.remove("hot"); b.e.classList.add("fixed");
      const f = (i + 1) / EDITS, ease = 1 - Math.pow(1 - f, 2);
      scores(ATK0 + (ATK1 - ATK0) * ease, ACC0 + (ACC1 - ACC0) * f, i + 1);
    }, t + 200 + i * 110));
    t += 200 + EDITS * 110 + 500;
    // 4. check: pass
    later(() => { stage(3); }, t);
    later(() => { stage(4); out.verdict.classList.add("show"); }, t + 900);
    later(run, t + 6500);
  }

  replay.addEventListener("click", () => RED ? finalState() : run());
  let lastW = root.clientWidth;
  addEventListener("resize", () => { if (Math.abs(root.clientWidth - lastW) > 40) { lastW = root.clientWidth; RED ? finalState() : run(); } });

  // start when visible
  if (RED) { finalState(); return; }
  build(); scores(ATK0, ACC0, 0);
  const io = new IntersectionObserver(es => { if (es[0].isIntersecting) { io.disconnect(); run(); } }, { threshold: 0.3 });
  io.observe(root);
  document.addEventListener("visibilitychange", () => { if (document.hidden) clear(); else run(); });
})();
