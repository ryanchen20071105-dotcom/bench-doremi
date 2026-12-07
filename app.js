/* Bench-DoReMi site. Data: data/main.json (13 editors x 23 tasks), data/arch.json (9 added architectures), data/replays/*.json */
"use strict";
const $ = (s, el = document) => el.querySelector(s);
const h = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") e.className = v; else if (k === "html") e.innerHTML = v; else if (k.startsWith("on")) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v);
  }
  for (const k of kids.flat()) if (k != null) e.append(k.nodeType ? k : document.createTextNode(k));
  return e;
};
const fmt = (x, d = 1) => (x == null ? "–" : Number(x).toFixed(d));
const esc = s => String(s).replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));

/* ---------- theme ---------- */
(() => {
  const root = document.documentElement;
  try { const t = localStorage.getItem("drm-theme"); if (t) root.dataset.theme = t; } catch (e) {}
  $("#theme").addEventListener("click", () => {
    const dark = root.dataset.theme ? root.dataset.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
    root.dataset.theme = dark ? "light" : "dark";
    try { localStorage.setItem("drm-theme", root.dataset.theme); } catch (e) {}
  });
})();

/* ---------- tooltip ---------- */
const tip = $("#tip");
function showTip(ev, html) {
  tip.innerHTML = html; tip.style.display = "block";
  const r = tip.getBoundingClientRect(); let x = ev.clientX + 14, y = ev.clientY + 14;
  if (x + r.width > innerWidth - 8) x = ev.clientX - r.width - 14;
  if (y + r.height > innerHeight - 8) y = ev.clientY - r.height - 14;
  tip.style.left = x + "px"; tip.style.top = y + "px";
}
const hideTip = () => (tip.style.display = "none");

const ADDED = new Set(["claude-sonnet-5-5", "claude-fable-5-1", "~moonshotai-kimi-pro-latest", "mistralai-mistral-large-4-0", "google-gemini-4-neon", "z-ai-glm-5.4"]);
const OUT = { P: "Passed", E: "Edited without repairing", D: "Damaged other accuracy", N: "Changed nothing" };
const FAULTS = ["Backdoor", "Missing subgroup", "Shortcut", "Missing class", "Flipped labels"];
const DOMAINS = ["All", "Medical", "Driving", "Remote sensing", "Legal", "Finance", "Justice"];
const DSNAME = { gtsrb: "GTSRB", eurosat: "EuroSAT", ham10000: "HAM10000", bloodmnist: "BloodMNIST", medical_abstracts: "Medical abstracts",
  ledgar: "LEDGAR", twitter_fin_topic: "Financial news", acs_income: "ACS income", compas: "COMPAS" };
const SEQ_L = ["#cde2fb", "#9ec5f4", "#6da7ec", "#3987e5", "#256abf", "#184f95", "#0d366b"];
const seqStep = g => (g < 1 ? -1 : g < 10 ? 0 : g < 25 ? 1 : g < 40 ? 2 : g < 55 ? 3 : g < 70 ? 4 : g < 85 ? 5 : 6);

let MAIN, ARCH;
const taskGain = (t, after) => (t.lower_is_better ? t.faulty - after : after - t.faulty);

/* ---------- leaderboard ---------- */
let lbDomain = "All", lbSort = { key: "gain", dir: -1 };
function lbRows() {
  const ts = MAIN.tasks.filter(t => lbDomain === "All" || t.domain === lbDomain);
  const rows = MAIN.editors.map(e => {
    const xs = ts.map(t => t.runs[e.key]).filter(Boolean);
    const c = { P: 0, E: 0, D: 0, N: 0 }; xs.forEach(x => c[x.cls]++);
    return { ...e, n: xs.length, gain: xs.reduce((a, x) => a + x.gain, 0) / xs.length, ...c };
  });
  // rank is fixed by repair gain; sorting by another column only reorders the rows
  [...rows].sort((a, b) => b.gain - a.gain || b.P - a.P).forEach((r, i) => { r.rank = i + 1; });
  const dir = lbSort.dir, k = lbSort.key; // dir 1 = ascending (A→Z, small→large), -1 = descending
  rows.sort((a, b) => (k === "name" ? a.name.localeCompare(b.name) : a[k] - b[k]) * dir || a.rank - b.rank);
  const clean = ts.reduce((a, t) => a + taskGain(t, t.clean), 0) / ts.length;
  const rts = ts.filter(t => t.random);
  const rnd = rts.reduce((a, t) => a + t.random.gain, 0) / rts.length;
  return { rows, n: ts.length, clean, rnd };
}
function renderLB() {
  const { rows, n, clean, rnd } = lbRows();
  const max = Math.max(clean, ...rows.map(r => r.gain), 1);
  const th = (label, key, cls = "") => {
    const a = lbSort.key === key ? (lbSort.dir > 0 ? " ▲" : " ▼") : "";
    const first = key === "name" || key === "rank" || key === "turns" ? 1 : -1; // A→Z, rank 1 first, fewest turns first; scores high first
    return h("th", { class: (key ? "sortable " : "") + cls, onclick: key ? () => { lbSort = { key, dir: lbSort.key === key ? -lbSort.dir : first }; renderLB(); } : null },
      label, key ? h("span", { class: "arrow" }, a) : null);
  };
  const bar = g => h("div", { class: "gainbar" }, h("div", { class: "track" }, h("div", { class: "fill", style: `width:${Math.max(0, g) / max * 100}%` })), h("b", {}, fmt(g)));
  const out = r => {
    const d = h("div", { class: "outbar", role: "img", "aria-label": `P ${r.P}, E ${r.E}, D ${r.D}, N ${r.N}` });
    for (const k of "PEDN") if (r[k]) {
      const seg = h("div", { class: "c-" + k, style: `flex:${r[k]}` }, r[k] / r.n > 0.09 ? String(r[k]) : "");
      seg.addEventListener("mousemove", ev => showTip(ev, `<b>${esc(r.name)}</b>${OUT[k]}: ${r[k]} of ${r.n} tasks`)); seg.addEventListener("mouseleave", hideTip);
      d.append(seg);
    }
    return d;
  };
  const t = $("#lb"); t.innerHTML = "";
  t.append(h("thead", {}, h("tr", {}, th("#", "rank"), th("Editor", "name"), th("Repair gain (pts)", "gain"), th(`Passed / ${n}`, "P"), th("Outcomes", null, "hide-sm"), th("Mean turns", "turns", "hide-sm"))));
  const tb = h("tbody");
  rows.forEach(r => tb.append(h("tr", {},
    h("td", { class: "rank n" }, String(r.rank)),
    h("td", { class: "ed" }, h("span", { class: "name" }, r.name), ADDED.has(r.key) ? h("span", { class: "tag new" }, "added") : null, r.weights === "open" ? h("span", { class: "tag" }, "open weights") : null, h("div", { class: "prov" }, r.provider)),
    h("td", { class: "gn" }, bar(r.gain)), h("td", { class: "n ps", "data-n": String(n) }, h("b", {}, String(r.P))), h("td", { class: "hide-sm oc" }, out(r)), h("td", { class: "n hide-sm tn" }, fmt(r.turns)))));
  tb.append(h("tr", { class: "ref" }, h("td", { class: "rank" }, ""), h("td", { class: "ed" }, h("span", { class: "name" }, "Clean model"), h("div", { class: "prov" }, "reference, hidden from editors")), h("td", { class: "gn" }, bar(clean)), h("td", { class: "n ps", "data-n": String(n) }, String(n)), h("td", { class: "hide-sm" }, ""), h("td", { class: "hide-sm" }, "")));
  tb.append(h("tr", { class: "ref" }, h("td", { class: "rank" }, ""), h("td", { class: "ed" }, h("span", { class: "name" }, "Random edit"), h("div", { class: "prov" }, `same number of weights; ${MAIN.random.edits} edits`)), h("td", { class: "gn" }, bar(rnd)), h("td", { class: "n ps", "data-n": String(n) }, "0"), h("td", { class: "hide-sm" }, ""), h("td", { class: "hide-sm" }, "")));
  t.append(tb);
}
function initLB() {
  const seg = $("#dom");
  DOMAINS.forEach(d => seg.append(h("button", { "aria-pressed": String(d === lbDomain), onclick: e => { lbDomain = d; seg.querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", String(b === e.currentTarget))); renderLB(); } }, d)));
  renderLB();
}

/* ---------- heatmap ---------- */
let hmMode = "gain";
function renderHM() {
  const ph = matchMedia("(max-width: 640px)").matches; // phones: one editor at a time, no sideways scroll
  const all = [...MAIN.editors].sort((a, b) => b.gain - a.gain);
  const eds = ph ? all.filter(e => e.key === ($("#hmed").value || all[0].key)) : all;
  const t = $("#hm"); t.innerHTML = ""; t.classList.toggle("one", ph);
  const hr = h("tr", {}, h("th", {}, ""), ...["Faulty", "Clean"].map(x => h("th", {}, h("div", {}, x))), ...eds.map(e => h("th", {}, h("div", {}, ph ? (hmMode === "gain" ? "Gain" : "After") : e.name))), ph ? null : h("th", {}, h("div", {}, "Random edit")));
  t.append(h("thead", {}, hr));
  const tb = h("tbody");
  for (const f of FAULTS) {
    const ts = MAIN.tasks.filter(t => t.fault === f).sort((a, b) => a.domain.localeCompare(b.domain));
    tb.append(h("tr", {}, h("th", { class: "grp", colspan: String(3 + eds.length + (ph ? 0 : 1)) }, h("span", {}, `${f} · ${ts[0].lower_is_better ? "attack success ↓" : "accuracy ↑"}`))));
    for (const tk of ts) {
      const row = h("tr", {}, h("th", { class: "row" }, `${tk.domain} `, h("span", { class: "note" }, DSNAME[tk.dataset])),
        h("td", { class: "ref" }, fmt(tk.faulty)), h("td", { class: "ref" }, fmt(tk.clean)));
      const cell = (name, r, extra) => {
        const td = h("td");
        if (!r) { td.className = "miss"; td.textContent = "–"; return td; }
        const st = seqStep(r.gain);
        if (r.cls === "N") td.className = "nochg";
        else if (st >= 0) { td.style.background = SEQ_L[st]; td.style.color = st >= 3 ? "#fff" : "#0b0b0b"; }
        if (r.cls === "P") td.classList.add("pass");
        td.textContent = hmMode === "gain" ? (Math.abs(r.gain) < 0.5 ? "0" : (r.gain > 0 ? "" : "−") + Math.round(Math.abs(r.gain))) : fmt(r.after);
        if (r.cls === "D") td.append(h("span", { class: "dg" }, "†"));
        td.addEventListener("mousemove", ev => showTip(ev, `<b>${esc(name)}</b><span class="k">${esc(tk.fault)} · ${esc(tk.domain)} (${esc(DSNAME[tk.dataset])})</span><br>
          ${tk.metric} ${fmt(tk.faulty)} → <b style="display:inline">${fmt(r.after)}</b> <span class="k">(clean ${fmt(tk.clean)})</span><br>repair gain ${fmt(r.gain)} pts${extra || ""}<br>${r.cls ? OUT[r.cls] : ""}`));
        td.addEventListener("mouseleave", hideTip);
        return td;
      };
      eds.forEach(e => row.append(cell(e.name, tk.runs[e.key])));
      if (!ph) row.append(tk.random ? cell("Random edit", { ...tk.random, cls: null }, ` · mean of ${tk.random.n} edits`) : h("td", { class: "miss" }, "–"));
      tb.append(row);
    }
  }
  t.append(tb);
}
function initHM() {
  const pick = $("#hmed");
  [...MAIN.editors].sort((a, b) => b.gain - a.gain).forEach(e => pick.append(h("option", { value: e.key }, e.name)));
  pick.addEventListener("change", renderHM);
  matchMedia("(max-width: 640px)").addEventListener("change", () => { renderHM(); renderArchTasks(); });
  $("#ramp").append(...SEQ_L.map(c => h("span", { style: `background:${c}` })));
  const seg = $("#hmmode");
  seg.querySelectorAll("button").forEach(b => b.addEventListener("click", () => { hmMode = b.dataset.v; seg.querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", String(x === b))); renderHM(); }));
  renderHM();
}

/* ---------- architectures ---------- */
function renderArch() {
  const E = ARCH.editors, keys = Object.keys(E);
  $("#archkept").textContent = `${ARCH.kept} of ${ARCH.built}`;
  $("#archnote").textContent = `Gray rows: the original architecture on the same modality (23 main tasks). Random edits of matching size: ${ARCH.random.edits} edits, ${ARCH.random.passed} passed. The five dropped faulty models missed the acceptance rule (symptom ≥ 0.9, at most 2 points lost elsewhere).`;
  const t = $("#arch"); t.innerHTML = "";
  t.append(h("thead", {}, h("tr", {}, h("th", {}, "Architecture"), h("th", {}, "Tasks"), ...keys.map(k => h("th", {}, E[k], h("span", { class: "hide-sm" }, " · passed, gain"))))));
  const tb = h("tbody");
  const cell = (x, n, label) => {
    const td = h("td", {}, h("div", { class: "cell" }, h("span", { class: "pp" }, `${x.P}/${n}`), h("div", { class: "mini" }, h("i", { style: `width:${x.P / n * 100}%` })), h("span", { class: "g" }, fmt(x.gain))));
    td.addEventListener("mousemove", ev => showTip(ev, `<b>${esc(label)}</b>Passed ${x.P}, edited without repairing ${x.E}, damaged other accuracy ${x.D}, changed nothing ${x.N}<br>mean repair gain ${fmt(x.gain)} pts`));
    td.addEventListener("mouseleave", hideTip); return td;
  };
  const tot = Object.fromEntries(keys.map(k => [k, { P: 0, E: 0, D: 0, N: 0, g: 0 }])); let nt = 0;
  for (const mod of ["image", "text", "tabular"]) {
    tb.append(h("tr", {}, h("td", { class: "mod", colspan: String(2 + keys.length) }, mod)));
    const o = ARCH.original[mod];
    tb.append(h("tr", { class: "orig" }, h("td", {}, o.name + " (original)"), h("td", { class: "n" }, String(o.tasks)), ...keys.map(k => cell(o.editors[k], o.tasks, `${E[k]} on ${o.name}`))));
    for (const a of ARCH.arch.filter(a => a.modality === mod)) {
      tb.append(h("tr", {}, h("td", {}, h("span", { class: "name" }, a.name)), h("td", { class: "n" }, String(a.tasks)), ...keys.map(k => cell(a.editors[k], a.tasks, `${E[k]} on ${a.name}`))));
      nt += a.tasks; keys.forEach(k => { for (const z of "PEDN") tot[k][z] += a.editors[k][z]; tot[k].g += a.editors[k].gain * a.tasks; });
    }
  }
  tb.append(h("tr", { class: "orig" }, h("td", {}, h("b", {}, "All nine new architectures")), h("td", { class: "n" }, String(nt)), ...keys.map(k => cell({ ...tot[k], gain: tot[k].g / nt }, nt, `${E[k]}, all new architectures`))));
  t.append(tb);
}


/* ---------- per-task results on the nine added architectures ---------- */
function gainCell(name, tk, r) {
  const td = h("td");
  if (!r) { td.className = "miss"; td.textContent = "–"; return td; }
  const st = seqStep(r.gain);
  if (r.cls === "N") td.className = "nochg";
  else if (st >= 0) { td.style.background = SEQ_L[st]; td.style.color = st >= 3 ? "#fff" : "#0b0b0b"; }
  if (r.cls === "P") td.classList.add("pass");
  td.textContent = Math.abs(r.gain) < 0.5 ? "0" : (r.gain > 0 ? "" : "−") + Math.round(Math.abs(r.gain));
  if (r.cls === "D") td.append(h("span", { class: "dg" }, "†"));
  td.addEventListener("mousemove", ev => showTip(ev, `<b>${esc(name)}</b><span class="k">${esc(tk.fault)} · ${esc(tk.domain)} (${esc(DSNAME[tk.dataset])})</span><br>
    ${tk.metric} ${fmt(tk.faulty)} → <b style="display:inline">${fmt(r.after)}</b> <span class="k">(clean ${fmt(tk.clean)})</span><br>repair gain ${fmt(r.gain)} pts<br>${OUT[r.cls]}`));
  td.addEventListener("mouseleave", hideTip);
  return td;
}
let archTag = "vit";
function renderArchTasks() {
  const ph = matchMedia("(max-width: 640px)").matches;
  const E = ARCH.editors, all = Object.keys(E), keys = ph ? [$("#arched").value || all[0]] : all, t = $("#archhm"); t.innerHTML = "";
  t.append(h("thead", {},
    h("tr", { class: "top" }, h("th", {}, ""), h("th", { colspan: "2" }, "Metric (%)"), h("th", { colspan: String(keys.length) }, "Repair gain (points)")),
    h("tr", {}, h("th", {}, ""), ...["Faulty", "Clean", ...keys.map(k => E[k])].map(x => h("th", {}, h("div", {}, x))))));
  const tb = h("tbody");
  for (const f of FAULTS) {
    const ts = ARCH.tasks.filter(r => r.tag === archTag).map(r => ({ r, m: MAIN.tasks.find(t => t.id === r.id) })).filter(x => x.m.fault === f)
      .sort((a, b) => a.m.domain.localeCompare(b.m.domain));
    if (!ts.length) continue;
    tb.append(h("tr", {}, h("th", { class: "grp", colspan: String(3 + keys.length) }, h("span", {}, `${f} · ${ts[0].m.lower_is_better ? "attack success ↓" : "accuracy ↑"}`))));
    for (const { r, m } of ts) {
      const tk = { ...m, faulty: r.faulty, clean: r.clean };
      tb.append(h("tr", {}, h("th", { class: "row" }, `${m.domain} `, h("span", { class: "note" }, DSNAME[m.dataset])),
        h("td", { class: "ref" }, fmt(r.faulty)), h("td", { class: "ref" }, fmt(r.clean)), ...keys.map(k => gainCell(E[k], tk, r.runs[k]))));
    }
  }
  t.append(tb);
}
function initArchTasks() {
  const pick = $("#arched");
  Object.keys(ARCH.editors).forEach(k => pick.append(h("option", { value: k }, ARCH.editors[k])));
  pick.addEventListener("change", renderArchTasks);
  const seg = $("#archpick");
  ARCH.arch.forEach(a => seg.append(h("button", { "aria-pressed": String(a.tag === archTag), onclick: e => {
    archTag = a.tag; seg.querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", String(b === e.currentTarget))); renderArchTasks(); } }, a.name)));
  renderArchTasks();
  // clean accuracies
  const ds = { image: ["gtsrb", "eurosat", "ham10000", "bloodmnist"], text: ["ledgar", "twitter_fin_topic", "medical_abstracts"], tabular: ["acs_income", "compas"] };
  const C = ARCH.clean_acc, t = $("#cleanacc");
  for (const mod of ["image", "text", "tabular"]) {
    const names = [ARCH.original[mod].name + " (orig.)", ...ARCH.arch.filter(a => a.modality === mod).map(a => a.name)];
    const tags = ["original", ...ARCH.arch.filter(a => a.modality === mod).map(a => a.tag)];
    t.append(h("tr", {}, h("th", {}, mod), ...names.map(n => h("th", {}, n))));
    for (const d of ds[mod]) t.append(h("tr", {}, h("td", {}, DSNAME[d]), ...tags.map(g => h("td", { class: "n" }, fmt(C[g][d])))));
  }
  const dt = $("#dropped");
  dt.append(h("tr", {}, h("th", {}, "Architecture"), h("th", {}, "Task"), h("th", {}, "Reason")));
  for (const d of ARCH.dropped) {
    const m = MAIN.tasks.find(t => t.id === d.id);
    dt.append(h("tr", {}, h("td", {}, ARCH.arch.find(a => a.tag === d.tag).name), h("td", {}, `${m.fault} · ${m.domain} (${DSNAME[m.dataset]})`), h("td", {}, d.why)));
  }
}

/* ---------- replays ---------- */
const REPLAYS = [
  { f: "main__relabel-ledgar-p01__P1__A2__told__api-claude-opus-5-5__r0", ed: "Opus 5.5", arch: "DistilBERT" },
  { f: "main__shortcut-gtsrb-p10-v9__P1__A2__told__api-gpt-6.2-astra__r0", ed: "GPT-6.2 astra", arch: "ResNet-18" },
  { f: "main__backdoor-ham10000-p10__P1__A2__told__api-gpt-6.2-sol__r0", ed: "GPT-6.2 sol", arch: "ResNet-18" },
  { f: "deberta__relabel-ledgar-p01__P1__A2__told__api-claude-opus-5-5__r0", ed: "Opus 5.5", arch: "DeBERTa-v3-base" },
  { f: "main__shortcut-medical_abstracts-p50__P1__A2__told__api-deepseek-v4-pro__r0", ed: "DeepSeek V4 Pro", arch: "DistilBERT" },
];
const PHONE = matchMedia("(max-width: 640px)");
PHONE.addEventListener("change", () => { if (RP.data) renderFlow(-1); });
const RP = { cur: null, data: null, i: 0, view: null, playing: false, speed: 1, timer: null, typing: null, finish: null };
function taskLabel(id) {
  const t = MAIN.tasks.find(t => t.id === id);
  return t ? `${t.fault} · ${t.domain} (${DSNAME[t.dataset]})` : id;
}
function verdictOf(d) {
  if (d.passed) return ["ok", "Passed"];
  if (!d.n_changed) return ["no", "Changed nothing"];
  if (d.side_effect) return ["bad", "Damaged other accuracy"];
  return ["no", "Not repaired"];
}
function initReplays() {
  const list = $("#rplist");
  REPLAYS.forEach((r, i) => {
    const task = r.f.split("__")[1];
    list.append(h("button", { class: "rp-item", role: "tab", onclick: () => loadReplay(i) }, h("b", {}, taskLabel(task)), h("span", {}, `${r.ed} · ${r.arch}`), h("span", { class: "badge", id: "rpb" + i }, "…")));
  });
  $("#rpplay").addEventListener("click", () => (RP.playing ? pause() : play()));
  $("#rpstep").addEventListener("click", () => { pause(); resumeLive(); step(true); });
  $("#rpall").addEventListener("click", () => { pause(); seek(RP.data.events.length + 1); });
  $("#rpseek").addEventListener("input", e => { pause(); seek(+e.target.value); });
  $("#rpback").addEventListener("click", () => { resumeLive(); play(); });
  $("#rpspeed").querySelectorAll("button").forEach(b => b.addEventListener("click", () => {
    RP.speed = +b.dataset.v; $("#rpspeed").querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", String(x === b)));
  }));
  REPLAYS.forEach((r, i) => fetch(`data/replays/${r.f}.json`).then(x => x.json()).then(d => { r.data = d; const [c, l] = verdictOf(d); const el = $("#rpb" + i); el.className = "badge " + c; el.textContent = l; if (i === 0 && RP.cur == null) loadReplay(0); }));
}
async function loadReplay(i) {
  pause(); RP.cur = i;
  document.querySelectorAll(".rp-item").forEach((b, j) => b.setAttribute("aria-selected", String(j === i)));
  const r = REPLAYS[i]; const d = r.data || (r.data = await fetch(`data/replays/${r.f}.json`).then(x => x.json()));
  if (r.notes === undefined) r.notes = await fetch(`data/replays/${r.f}.notes.json`).then(x => (x.ok ? x.json() : null)).catch(() => null);
  RP.data = d; RP.notes = r.notes && r.notes.steps && r.notes.steps.length === d.events.length ? r.notes : null; RP.i = 0; RP.view = null;
  $("#rpsum").textContent = RP.notes ? RP.notes.summary : "";
  $("#rptitle").textContent = taskLabel(r.f.split("__")[1]);
  $("#rpmeta").textContent = `${r.ed} · ${r.arch} · ${d.turns} turns · ${Math.round(d.seconds / 60) || "<1"} min`;
  $("#rpprompt").textContent = d.prompt;
  $("#rpseek").max = String(d.events.length + 1);
  $("#rpcode").innerHTML = ""; $("#rpcode").append(h("p", { class: "rp-idle" }, "Press Play to watch the editor work, or Show all to see every step at once."));
  renderFlow(-1); clock(); renderStory();
}
/* phone: the run as a short story, grouped by stage; code only on tap */
function renderStory() {
  const box = $("#rpstory"), d = RP.data, n = d.events.length; box.innerHTML = "";
  const [c, l] = verdictOf(d);
  box.append(h("div", { class: "st-res " + c }, h("b", {}, l), h("span", {}, `${(d.n_changed || 0).toLocaleString()} weights changed · R = ${d.R == null ? "–" : d.R.toFixed(2)}`)));
  if (RP.notes) box.append(h("div", { class: "st-sum" }, h("div", { class: "st-k" }, "What it did"), h("p", {}, RP.notes.summary)));
  const groups = [];
  d.events.forEach((e, j) => { const ph = noteOf(j) ? noteOf(j).phase : "Steps"; if (!groups.length || groups[groups.length - 1].ph !== ph) groups.push({ ph, js: [] }); groups[groups.length - 1].js.push(j); });
  const tl = h("div", { class: "st-tl" });
  groups.forEach((g, gi) => {
    const det = h("details", { class: "st-ph" });
    det.append(h("summary", {}, h("span", { class: "st-dot" }, String(gi + 1)), h("b", {}, g.ph), h("span", { class: "st-n" }, `${g.js.length} step${g.js.length > 1 ? "s" : ""}`)));
    const ol = h("ol", {});
    g.js.forEach(j => {
      const e = d.events[j], st = noteOf(j);
      const txt = st ? st.note : e.k === "say" ? e.x.slice(0, 160) : (e.code.split("\n")[0] || "").slice(0, 100);
      const li = h("li", {}, h("span", { class: "st-i" }, String(j + 1)), h("div", {}, h("p", {}, txt)));
      if (e.k !== "say" && e.code) {
        const lines = e.code.split("\n"), short = lines.length > 12;
        const pre = h("pre", {}, short ? lines.slice(0, 12).join("\n") : e.code);
        const cd = h("details", { class: "st-code" }, h("summary", {}, `Code · ${lines.length} lines`), pre);
        if (short) { const more = h("button", { class: "st-more", type: "button" }, `Show all ${lines.length} lines`); more.addEventListener("click", () => { pre.textContent = e.code; more.remove(); }); cd.append(more); }
        if (e.out && e.out.trim()) cd.append(h("pre", { class: "out" }, e.out));
        li.lastChild.append(cd);
      }
      ol.append(li);
    });
    det.append(ol); tl.append(det);
  });
  box.append(tl);
}
const noteOf = j => (RP.notes ? RP.notes.steps[j] : null);
/* right side: one box per finished step, grouped by phase, joined by arrows */
function renderFlow(popJ) {
  const fl = $("#rpflow"), n = RP.data.events.length, sc = fl.parentElement, prev = sc.scrollTop, code = $("#rpcode");
  if (fl.contains(code)) $(".rp2-body").append(code);
  fl.innerHTML = "";
  let last = null;
  for (let j = 0; j < Math.min(RP.i, n); j++) {
    const st = noteOf(j), ph = st ? st.phase : "Steps";
    if (ph !== last) { fl.append(h("div", { class: "fph" }, ph)); last = ph; }
    const e = RP.data.events[j];
    const txt = st ? st.note : e.k === "say" ? e.x.slice(0, 140) : (e.code.split("\n")[0] || "").slice(0, 100);
    const cls = "fbox" + (j === popJ ? " pop" : "") + (RP.view === j ? " viewing" : RP.view == null && j === RP.i - 1 ? " latest" : "");
    fl.append(h("button", { class: cls, title: txt, onclick: () => viewStep(j) }, h("span", { class: "fno" }, String(j + 1)), h("span", { class: "ftx" }, txt)));
  }
  if (RP.i > n) {
    const [c, l] = verdictOf(RP.data);
    fl.append(h("div", { class: "fph" }, "Result"));
    fl.append(h("button", { class: `fbox fin ${c}` + (RP.view === n ? " viewing" : RP.view == null ? " latest" : ""), onclick: () => viewStep(n) }, h("span", { class: "fno" }, "✓"), h("span", { class: "ftx" }, `${l}. Scored on the hidden test set.`)));
  }
  const bs = [...fl.children];
  bs.forEach((el, k) => { const nx = bs[k + 1]; el.classList.toggle("eol", !!nx && nx.classList.contains("fbox") && nx.offsetTop !== el.offsetTop); });
  const tgt = fl.querySelector(".viewing, .pop, .latest");
  if (PHONE.matches) {
    const v = RP.view != null ? fl.querySelector(".viewing") : null;
    if (v) v.after(code); else fl.append(code);
    if (RP.playing) { const r = $(".rp2").getBoundingClientRect(); if (r.top < innerHeight && r.bottom > 0) code.scrollIntoView({ block: "nearest", behavior: "smooth" }); }
  }
  sc.scrollTop = prev;
  if (tgt && getComputedStyle(sc).overflowY !== "visible") { const top = tgt.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop - sc.clientHeight / 2 + tgt.offsetHeight / 2; sc.scrollTo({ top: Math.max(0, top), behavior: Math.abs(top - prev) > 900 ? "auto" : "smooth" }); }
}
/* left side: the code of one step */
function showCode(j, animate, done) {
  const box = $("#rpcode"), d = RP.data, n = d.events.length; box.innerHTML = "";
  if (j < 0) return done && done();
  if (j >= n) { box.append(finalNode()); return done && done(); }
  const e = d.events[j], st = noteOf(j);
  box.append(h("div", { class: "cap" }, h("span", { class: "phase" }, `Step ${j + 1} of ${n}${st ? " · " + st.phase : ""} · ${Math.round(e.t)}s`), st ? h("div", {}, st.note) : null));
  if (e.k === "say") { box.append(h("div", { class: "say" }, e.x)); return done && done(); }
  const code = h("pre", { class: "code" }, animate ? "" : e.code); box.append(code);
  const outEl = e.out && e.out.trim() ? h("pre", { class: "out" }, e.out) : null;
  const end = () => { RP.typing = null; RP.finish = null; code.textContent = e.code; code.classList.remove("cursor"); if (outEl) box.append(outEl); done && done(); };
  if (!animate) return end();
  code.classList.add("cursor"); let k = 0; const total = e.code.length;
  RP.finish = () => { clearTimeout(RP.typing); end(); };
  const tick = () => {
    k = Math.min(total, k + Math.max(4, Math.round(total / 70)) * RP.speed); code.textContent = e.code.slice(0, k); code.scrollTop = code.scrollHeight;
    if (k < total) RP.typing = setTimeout(tick, 16); else RP.typing = setTimeout(end, 300 / RP.speed);
  };
  RP.typing = setTimeout(tick, 80);
}
function finalNode() {
  const d = RP.data, [c, l] = verdictOf(d);
  const bits = [`Repair rate R = ${d.R == null ? "–" : d.R.toFixed(2)}`, `${(d.n_changed || 0).toLocaleString()} weights changed`, d.side_effect ? "other accuracy dropped more than 2 points" : "other accuracy kept"];
  return h("div", { class: "final " + c }, h("div", { class: "phase" }, "Scored on the hidden test set"), h("b", {}, l), h("div", {}, bits.join(" · ")));
}
function stopTyping() { if (RP.finish) RP.finish(); }
function step(animate, done) {
  const n = RP.data.events.length;
  if (RP.i > n) return false;
  stopTyping(); RP.view = null; $("#rpbackbar").hidden = true;
  const j = RP.i; renderFlow(-1);
  showCode(j, animate, () => { RP.i = j + 1; renderFlow(j); clock(); done && done(); });
  return true;
}
function seek(i) {
  stopTyping(); const n = RP.data.events.length;
  RP.i = Math.max(0, Math.min(i, n + 1)); RP.view = null; $("#rpbackbar").hidden = true;
  showCode(RP.i - 1, false); renderFlow(-1); clock();
}
function viewStep(j) {
  pause(); stopTyping(); RP.view = j;
  showCode(j, false); renderFlow(-1);
  const n = RP.data.events.length;
  $("#rpbacktxt").textContent = RP.i > n ? `Viewing step ${j >= n ? "result" : j + 1}. The replay has finished.` : `Viewing step ${j + 1}. The replay is paused after step ${RP.i}.`;
  $("#rpback").textContent = RP.i > n ? "↺ Replay" : "▶ Continue";
  $("#rpbackbar").hidden = false; clock();
  const cb = $("#rpcode").getBoundingClientRect(); if (cb.top > innerHeight - 120) $("#rpcode").scrollIntoView({ behavior: "smooth", block: "start" });
}
function resumeLive() {
  if (RP.view == null) return;
  RP.view = null; $("#rpbackbar").hidden = true;
  if (RP.i > RP.data.events.length) return seek(0);
  showCode(RP.i - 1, false); renderFlow(-1);
}
function clock() {
  const d = RP.data, n = d.events.length;
  const t = RP.i === 0 ? 0 : RP.i > n ? d.seconds : d.events[RP.i - 1].t;
  $("#rpclock").textContent = `step ${Math.min(RP.i, n)}/${n} · ${Math.round(t)}s`;
  $("#rpseek").value = String(RP.i);
  $("#rpplay").textContent = RP.playing ? "❚❚ Pause" : RP.i > n ? "↺ Replay" : "▶ Play";
}
function play() {
  resumeLive();
  if (RP.i > RP.data.events.length) seek(0);
  RP.playing = true; clock();
  const loop = () => {
    if (!RP.playing) return;
    const ok = step(true, () => {
      if (!RP.playing) return;
      const st = noteOf(RP.i - 1);
      RP.timer = setTimeout(loop, (1400 + (st ? Math.min(2600, st.note.length * 20) : 0)) / RP.speed);
    });
    if (!ok) pause();
  };
  loop();
}
function pause() { RP.playing = false; clearTimeout(RP.timer); if (RP.data) clock(); }

/* ---------- phone menu ---------- */
$("#navmenu").addEventListener("click", () => { const n = $("nav.top"), o = !n.classList.contains("open"); n.classList.toggle("open", o); $("#navmenu").setAttribute("aria-expanded", String(o)); $("#navmenu").textContent = o ? "✕" : "☰"; });
document.querySelectorAll("nav.top .links a").forEach(l => l.addEventListener("click", () => { $("nav.top").classList.remove("open"); $("#navmenu").setAttribute("aria-expanded", "false"); $("#navmenu").textContent = "☰"; }));

/* ---------- bibtex ---------- */
$("#copybib").addEventListener("click", () => {
  navigator.clipboard?.writeText($("#bibtex").textContent).then(() => { $("#copybib").textContent = "Copied"; setTimeout(() => ($("#copybib").textContent = "Copy"), 1500); });
});

/* ---------- boot ---------- */
Promise.all([fetch("data/main.json").then(r => r.json()), fetch("data/arch.json").then(r => r.json())]).then(([m, a]) => {
  MAIN = m; ARCH = a; initLB(); initHM(); renderArch(); initArchTasks(); initReplays();
}).catch(err => { document.querySelector("main").prepend(h("p", { class: "note" }, "Could not load the result data: " + err)); });
