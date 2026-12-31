import {
  health,
  metrics,
  incidents,
  primaryLate,
  nextSlot,
  day,
} from "./state.mjs";
import { icon } from "./icons.mjs";
import { sky } from "./sky.mjs";
const $ = (selector) => document.querySelector(selector);
const dialog = $("dialog"),
  view = $("#view"),
  notice = $("#notice");
const repo = "https://github.com/keptbeetle/Awaken";
const esc = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (s) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        s
      ],
  );
const date = (ms) =>
  new Date(ms).toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
const time = (ms) =>
  new Date(ms).toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
  });
const ago = (ms) => {
  if (!ms) return "Awaiting data";
  const minutes = Math.max(0, Math.floor((Date.now() - ms) / 60000));
  return minutes === 0
    ? "Just now"
    : minutes < 60
      ? minutes + "m ago"
      : minutes < 1440
        ? Math.floor(minutes / 60) + "h ago"
        : Math.floor(minutes / 1440) + "d ago";
};
const speed = (ms) =>
  ms == null ? "—" : ms >= 1000 ? (ms / 1000).toFixed(2) + " s" : ms + " ms";
const rate = (n) => (n === null ? "—" : Number(n.toFixed(2)) + "%");
const tone = (s) =>
  s === "Healthy"
    ? "ok"
    : s === "Down"
      ? "error"
      : s === "Pending"
        ? "muted"
        : "warn";
const pill = (s) => '<span class="pill ' + tone(s) + '">' + s + "</span>";
const button = (action, label, symbol = "", style = "") =>
  '<button type="button" class="btn ' +
  style +
  '" data-action="' +
  action +
  '">' +
  (symbol ? icon(symbol) : "") +
  label +
  "</button>";
const empty = (title, text, symbol = "pulse") =>
  '<div class="empty">' +
  icon(symbol) +
  "<strong>" +
  title +
  "</strong><p>" +
  text +
  "</p></div>";
const art = sky();
let chart = "time";
let data,
  owner = "",
  filter = "",
  limit = 30,
  mode = "all",
  days = 7,
  active = "",
  formAction = "",
  pending = "",
  toastTimeout,
  reading = false,
  writing = false,
  version = 0;
const page = () =>
  ["history", "alerts"].includes(location.hash.slice(1))
    ? location.hash.slice(1)
    : "overview";
function theme(light) {
  document.documentElement.dataset.theme = light ? "light" : "dark";
  $("#theme").innerHTML = icon(light ? "moon" : "sun");
  $("#theme").setAttribute(
    "aria-label",
    light ? "Use dark mode" : "Use light mode",
  );
  try {
    localStorage.setItem("theme", document.documentElement.dataset.theme);
  } catch {}
}
document
  .querySelectorAll("[data-icon]")
  .forEach((i) => (i.outerHTML = icon(i.dataset.icon)));
let light = false;
try {
  light = localStorage.getItem("theme") === "light";
} catch {}
theme(light);
$("#theme").onclick = () =>
  theme(document.documentElement.dataset.theme !== "light");
function toast(text) {
  $("#toast").textContent = text;
  $("#toast").hidden = false;
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => ($("#toast").hidden = true), 3200);
}
function checkData(value) {
  if (
    !Array.isArray(value?.projects) ||
    !value.started ||
    !value.projects.every(
      (p) =>
        /^[a-zA-Z][\w-]{0,62}$/.test(p.name) &&
        Array.isArray(p.rows) &&
        p.rows.every(
          (r) =>
            Number.isFinite(r.at) &&
            Number.isFinite(r.ms) &&
            r.name === p.name &&
            typeof r.status === "string",
        ),
    )
  )
    throw Error("Unexpected monitor data");
  return value;
}
async function request(path, options = {}) {
  const response = await fetch("/api/" + path, {
    cache: "no-store",
    signal: AbortSignal.timeout(options.method ? 175000 : 15000),
    ...options,
  });
  const json = await response.json();
  if (!response.ok) {
    if (response.status === 401) owner = "";
    throw Error(json.error || "Service unavailable");
  }
  return checkData(json);
}
async function load(clicked = false) {
  if (reading || writing) return;
  reading = true;
  const before = version;
  const btn = $("#refresh");
  btn.disabled = true;
  btn.classList.add("busy");
  try {
    const incoming = await request(
      "status" + (clicked ? "?t=" + Date.now() : ""),
    );
    if (before !== version || writing) return;
    if (!data || (incoming.revision || 0) >= (data.revision || 0))
      data = incoming;
    notice.hidden = true;
    $("#updated").textContent = "Updated " + time(Date.now());
    render();
    if (clicked) toast("Dashboard refreshed");
  } catch {
    if (before !== version) return;
    notice.hidden = false;
    notice.textContent = data
      ? "Unable to refresh. Showing the last data received."
      : "Unable to reach Awaken. Check your connection and refresh.";
    if (!data)
      view.innerHTML =
        '<section class="card">' +
        empty(
          "Dashboard unavailable",
          "Retry when the connection returns.",
          "warn",
        ) +
        "</section>";
    else render();
  } finally {
    reading = false;
    btn.disabled = false;
    btn.classList.remove("busy");
    view.setAttribute("aria-busy", "false");
  }
}
const selected = () =>
  data.projects.find((p) => p.name === filter) || data.projects[0];
const allRows = () =>
  data.projects.flatMap((p) => p.rows).sort((a, b) => b.at - a.at);
const issues = () =>
  data.projects
    .flatMap((p) => incidents(p.rows).map((i) => ({ ...i, name: p.name })))
    .sort((a, b) => b.start - a.start);
function options(allowAll) {
  return (
    '<select aria-label="Project" id="projectFilter">' +
    (allowAll ? '<option value="">All projects</option>' : "") +
    data.projects
      .map(
        (p) =>
          "<option " +
          (p.name === filter ? "selected" : "") +
          ">" +
          p.name +
          "</option>",
      )
      .join("") +
    "</select>"
  );
}
function log(r, full = false) {
  const good = r.status === "OK";
  return `<div class="log"><div class="symbol ${good ? "ok" : "error"}">${icon(good ? "check" : "warn")}</div>
 <div class="row"><div><strong>${r.name}</strong><small>${esc(r.source)} · ${good ? "Passed" : esc(r.status)}${r.attempt > 1 ? " · " + r.attempt + " attempts" : ""}</small></div></div>
 <span class="num">${speed(r.ms)}</span><time class="time" title="${date(r.at)}">${full ? date(r.at) : ago(r.at)}</time></div>`;
}
function plot(rows) {
  if (chart === "uptime") {
    if (!rows.length)
      return empty("No check history", "Success rates appear after a check.");
    const steps = days === 1 ? 6 : days,
      width = (days * day) / steps,
      now = Date.now();
    const bars = Array.from({ length: steps }, (_, i) => {
      const end = now - (steps - i - 1) * width,
        from = end - width,
        group = rows.filter((r) => r.at > from && r.at <= end);
      const m = metrics(group);
      const info =
        date(from) +
        " to " +
        date(end) +
        " · " +
        (group.length
          ? rate(m.success) + " of " + group.length + " checks passed"
          : "No checks");
      return (
        '<div role="img" aria-label="' +
        info +
        '" title="' +
        info +
        '" class="bucket"><span style="height:' +
        (m.success === null ? 0 : Math.max(2, m.success)) +
        '%" class="' +
        (m.failed ? "warn" : "ok") +
        '"></span></div>'
      );
    });
    return (
      '<figure class="chart"><div class="line"><strong>' +
      rate(metrics(rows).success) +
      ' passed</strong><small>Gray means no checks</small></div><div class="buckets">' +
      bars.join("") +
      '</div><figcaption class="line time">' +
      date(now - days * day) +
      "<span>Now</span></figcaption></figure>"
    );
  }
  const good = rows.filter((r) => r.status === "OK");
  if (!good.length)
    return empty(
      "No response times",
      "Times appear after the first successful check.",
    );
  const w = Math.max(
      244,
      Math.min(innerWidth * (innerWidth <= 820 ? 0.9 : 0.48) - 50, 585),
    ),
    x0 = 52;
  const scale = Math.max(...good.map((r) => r.ms), 1),
    step = Math.max(
      1,
      Math.ceil(scale / 4 / Math.pow(10, Math.floor(Math.log10(scale / 4)))) *
        Math.pow(10, Math.floor(Math.log10(scale / 4))),
    );
  const coords = good.map((r, i) => [
    x0 + (w - x0 - 9) * (good.length === 1 ? 0.5 : i / (good.length - 1)),
    152 - (144 * r.ms) / (4 * step),
  ]);
  const path = "M" + coords.map((c) => c.join(" ")).join("L");
  return `<figure class="chart"><svg class="graph" viewBox="0 0 ${w} 164" preserveAspectRatio="none" role="img" aria-label="Response times for ${good.length} successful checks, in check order. Latest ${speed(good.at(-1).ms)}.">
 <defs><linearGradient id="area" x2="0" y2="1"><stop stop-color="currentColor" stop-opacity=".22"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs>
 ${[0, 1, 2, 3, 4].map((i) => '<path stroke="var(--line)" stroke-dasharray="3 5" d="M' + x0 + " " + (152 - i * 36) + "H" + w + '"/><text x="0" y="' + (156 - i * 36) + '">' + speed(step * i) + "</text>").join("")}
 <g class="ok"><path d="${path}V152H${coords[0][0]}Z" fill="url(#area)"/><path d="${path}" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-width="2.5"/>
 ${coords.map(([x, y], i) => '<circle cx="' + x + '" cy="' + y + '" r="' + (good.length < 30 ? 4 : 2) + '" fill="currentColor" stroke="var(--panel)"><title>' + date(good[i].at) + " · " + speed(good[i].ms) + "</title></circle>").join("")}</g></svg>
 <figcaption class="axis time"><span>${date(good[0].at)}</span><span>${good.length > 1 ? date(good.at(-1).at) : "One sample"}</span></figcaption></figure>`;
}
function stats(items) {
  return (
    '<section class="stats">' +
    items
      .map(
        ([label, value, symbol, color]) =>
          `<div class="stat"><span class="symbol" style="--accent:${color}">${icon(symbol)}</span><div><small>${label}</small><strong>${value}</strong></div></div>`,
      )
      .join("") +
    "</section>"
  );
}
function overview(rows) {
  const projects = data.projects,
    healthy = projects.filter((p) => health(p.rows) === "Healthy").length;
  const waiting = projects.every((p) => !p.rows.length);
  const late = primaryLate(data);
  const fine =
    healthy === projects.length && !late && notice.hidden && !waiting;
  const bad = projects.some((p) => health(p.rows) === "Down");
  const headline = !notice.hidden
    ? "Showing saved results"
    : waiting
      ? "Awaiting first check"
      : late
        ? "Scheduled checks overdue"
        : fine
          ? "All systems operational"
          : bad
            ? "Database check failed"
            : "Projects need attention";
  const recent = rows.filter((r) => Date.now() - r.at < 7 * day);
  const m = metrics(recent);
  const p = selected();
  return `<section class="hero">${art}
 <div class="signal ${fine ? "" : bad ? "error" : "warn"}"><b></b>System status</div>
 <h2>${headline}</h2>
 <p>${projects.length === 1 ? (healthy ? "1 healthy project" : "1 monitored project") : healthy + " of " + projects.length + " projects healthy"} <span class="sep">·</span> <span class="next">Next check ${time(nextSlot())}</span></p></section>
 ${stats([
   ["Projects", projects.length, "db", "var(--blue)"],
   ["Check success · 7d", rate(m.success), "pulse", "var(--mint)"],
   ["Avg. response · 7d", speed(m.latency), "bolt", "var(--amber)"],
   ["Total checks · 7d", recent.length, "bars", "var(--blue)"],
 ])}
 <section class="card"><div class="line"><div class="inline"><h2>Projects</h2><span class="count">${projects.length}</span></div><button class="link" data-action="check">${icon("play")}Run checks</button></div>
 ${projects.length ? `<div class="project labels"><span>Project</span><span>Status</span><span>Last check</span><span>Response</span><span>Last 20 checks</span><span></span></div>` : empty("No projects yet", "Add a project to begin monitoring.")}
 ${projects
   .map(
     (
       p,
     ) => `<button class="project" data-action="detail" data-name="${p.name}"><span class="row"><span class="symbol db">${icon("db")}</span><span><strong>${p.name}</strong><small>${esc(p.type)}</small></span></span>
 ${pill(health(p.rows))}<span class="muted">${ago(p.rows.at(-1)?.at)}</span><span class="num">${speed(p.rows.at(-1)?.ms)}</span>
 <span class="track" aria-label="Recent checks, oldest to newest">${Array.from(
   { length: 20 },
   (_, i) => {
     const r = p.rows.at(i - 20);
     return (
       '<span title="' +
       (r ? date(r.at) + " · " + esc(r.status) : "No sample") +
       '" class="' +
       (r ? (r.status === "OK" ? "ok" : "error") : "") +
       '"></span>'
     );
   },
 ).join("")}</span>${icon("right")}</button>`,
   )
   .join("")}</section>
 <div class="bottom"><section class="card"><div class="line"><div class="inline switch"><button data-action="time" aria-pressed="${chart === "time"}">Response time</button><button data-action="uptime" aria-pressed="${chart === "uptime"}">Success rate</button></div><div class="inline filters">${projects.length > 1 ? options(false) : ""}<select id="days" aria-label="Time range">${[1, 7, 30].map((n) => '<option value="' + n + '" ' + (n === days ? "selected" : "") + ">" + (n === 1 ? "Last 24 hours" : "Last " + n + " days") + "</option>").join("")}</select></div></div>${plot((p?.rows || []).filter((r) => Date.now() - r.at < days * day))}</section>
 <section class="card"><div class="line"><h2>Recent checks</h2><a class="link" href="#history">View all ${icon("go")}</a></div>${
   rows
     .slice(0, 3)
     .map((r) => log(r))
     .join("") || empty("No checks yet", "Waiting for results.")
 }</section></div>`;
}
function history(rows) {
  const shown = rows.filter(
    (r) =>
      (!filter || r.name === filter) &&
      (mode === "all" || (r.status === "OK") === (mode === "good")),
  );
  return `<section class="card history"><div class="line"><div class="inline filters">${options(true)}<select id="outcome" aria-label="Check result"><option value="all">All results</option><option value="good" ${mode === "good" ? "selected" : ""}>Passed</option><option value="bad" ${mode === "bad" ? "selected" : ""}>Failed</option></select></div><span class="muted">${shown.length} checks · last 32 days</span></div>
 ${
   shown
     .slice(0, limit)
     .map((r) => log(r, true))
     .join("") ||
   empty(
     "No matching checks",
     "Try a different project or result filter.",
     "history",
   )
 }
 ${shown.length > limit ? '<div class="pad">' + button("more", "Load more") + "</div>" : ""}</section>`;
}
function alerts() {
  const list = issues(),
    late = primaryLate(data);
  return `<section class="card"><div class="line"><h2>Incidents</h2><a class="link" href="${repo}/issues" target="_blank" rel="noopener">GitHub issues ${icon("arrow")}</a></div>
 ${late ? '<div class="pad warn">Scheduled reports are overdue. Check GitHub Actions.</div>' : ""}
 ${list.map((i) => `<div class="log"><span class="symbol ${i.end ? "ok" : "warn"}">${icon(i.end ? "check" : "warn")}</span><div class="row"><div><strong>${i.name} · ${i.end ? "Recovered" : i.count > 1 ? "Open" : "First failure"}</strong><small>${esc(i.reason)} · ${i.count} failed</small></div></div><span class="time">${date(i.start)}${i.end ? "<br>" + date(i.end) : ""}</span></div>`).join("") || (!late ? empty("No incidents recorded", "The stored checks show no failures.", "shield") : "")}</section>
 <section class="card stack"><div class="line"><h2>Alert settings</h2><button class="link" data-action="settings">Manage ${icon("right")}</button></div>
 ${[
   [
     "github",
     "GitHub issues",
     "Two consecutive failures open an issue. Recovery closes it on the next alert sync.",
   ],
   [
     "clock",
     "Scheduled reports",
     data.lastScheduled
       ? "Last received " + date(data.lastScheduled)
       : "Waiting for the first automatic run. Alert threshold is 12 hours.",
   ],
   [
     "shield",
     "Daily backup",
     data.lastBackup
       ? "Last checked " + date(data.lastBackup)
       : "Waiting for the first daily Vercel check.",
   ],
   [
     "bell",
     "Healthchecks.io",
     data.heartbeat
       ? "Connected to scheduled runs."
       : "Optional independent missed-run emails are off.",
   ],
 ]
   .map(
     ([ic, title, text]) =>
       '<div class="log"><span class="symbol">' +
       icon(ic) +
       "</span><div><strong>" +
       title +
       "</strong><small>" +
       text +
       "</small></div></div>",
   )
   .join("")}</section>`;
}
function render() {
  const current = page();
  $("#title").textContent = {
    overview: "Overview",
    history: "History",
    alerts: "Alerts",
  }[current];
  document
    .querySelectorAll("nav a")
    .forEach((a) =>
      a.hash === "#" + current
        ? a.setAttribute("aria-current", "page")
        : a.removeAttribute("aria-current"),
    );
  if (!data) return;
  if (!data.projects.some((p) => p.name === filter)) filter = "";
  $("#alertDot").hidden = !primaryLate(data) && !issues().some((i) => !i.end);
  const focus = document.activeElement?.id;
  view.innerHTML =
    current === "history"
      ? history(allRows())
      : current === "alerts"
        ? alerts()
        : overview(allRows());
  if (focus && view.contains(document.getElementById(focus)))
    document.getElementById(focus).focus({ preventScroll: true });
}
function modal(title, body, action = "") {
  formAction = action;
  $("#panel").innerHTML =
    '<div class="line"><h2 id="dialogTitle" class="project-name">' +
    esc(title) +
    '</h2><button class="tool" data-action="close" aria-label="Close">' +
    icon("close") +
    "</button></div><form>" +
    body +
    '<p role="alert" class="message" hidden></p></form>';
  if (!dialog.open) dialog.showModal();
  const initial =
    dialog.querySelector("input,.primary") ?? dialog.querySelector(".tool");
  initial?.focus();
}
const field = (id, title, kind = "text") =>
  '<label for="' +
  id +
  '">' +
  title +
  '</label><input id="' +
  id +
  '" required type="' +
  kind +
  '" name="' +
  id +
  '" autocomplete="off">';
const submit = (label) =>
  '<button type="submit" class="btn primary">' + label + "</button>";
function action(name) {
  if (writing) return;
  if (name === "time" || name === "uptime") {
    chart = name;
    render();
    view
      .querySelector("[data-action=" + name + "]")
      .focus({ preventScroll: true });
    return;
  }
  if (name === "close") return dialog.close();
  if (name === "more") {
    limit += 30;
    return render();
  }
  if (name === "detail") {
    const p = data.projects.find((x) => x.name === active);
    if (!p) return dialog.close();
    const last = p.rows.at(-1);
    return modal(
      p.name,
      pill(health(p.rows)) +
        "<p>" +
        esc(p.type) +
        " · " +
        (last
          ? date(last.at) + " · " + esc(last.status)
          : "Waiting for check") +
        "</p><hr>" +
        button("filtered", "View project history", "history") +
        (p.managed
          ? button("remove", "Remove project", "", "danger")
          : '<p>Managed in <a target="_blank" rel="noopener" href="' +
            repo +
            '/blob/main/projects.json">projects.json</a></p>'),
    );
  }
  if (name === "filtered") {
    filter = active;
    mode = "all";
    dialog.close();
    location.hash = "history";
    return;
  }
  if (name === "logout") {
    owner = "";
    dialog.close();
    toast("Owner access locked");
    return;
  }
  if (!owner) {
    pending = name;
    return modal(
      "Owner access",
      "<p>Enter the Awaken owner key to manage projects or run checks. The key stays in memory until you lock or reload this tab.</p>" +
        field("owner", "Owner key", "password") +
        submit("Unlock"),
      "login",
    );
  }
  if (name === "add")
    return modal(
      "Add Supabase project",
      '<p>Run <a target="_blank" rel="noopener" href="' +
        repo +
        '/blob/main/supabase.sql">supabase.sql</a> once first. Only the name and check history are public.</p>' +
        field("name", "Project name") +
        field("ref", "Project reference") +
        field("key", "Publishable or anon key", "password") +
        submit("Test and add"),
      "add",
    );
  if (name === "remove")
    return modal(
      "Remove " + active + "?",
      "<p>This removes its monitoring configuration and check history. Your database is untouched.</p>" +
        submit("Confirm removal"),
      "remove",
    );
  if (name === "check")
    return modal(
      "Run checks",
      "<p>Query every connected project now. This also updates the dashboard history.</p>" +
        submit("Check now"),
      "check",
    );
  if (name === "settings")
    return modal(
      "Monitor settings",
      '<h3>Healthchecks.io</h3><p>Set the period to 6 hours and grace to 6 hours. The first scheduled ping activates monitoring. <a href="https://healthchecks.io/" target="_blank" rel="noopener">Open Healthchecks.io</a></p>' +
        field("url", "Private ping URL", "password") +
        submit(data?.heartbeat ? "Replace connection" : "Connect") +
        (data?.heartbeat
          ? button("disconnect", "Disconnect", "", "danger")
          : "") +
        "<hr>" +
        button("logout", "Lock owner access", "lock"),
      "heartbeat",
    );
}
async function update(kind, fields) {
  if (writing) return;
  const error = dialog.querySelector(".message");
  error.hidden = true;
  writing = true;
  version++;
  const btn = dialog.querySelector("[type=submit]");
  const label = btn.textContent;
  btn.textContent = "Checking…";
  btn.disabled = true;
  try {
    const key = kind === "login" ? fields.owner : owner;
    const json = await request("manage", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: "Bearer " + key,
      },
      body: JSON.stringify(
        kind === "login" ? { action: kind } : { action: kind, ...fields },
      ),
    });
    owner = key;
    data = json;
    version++;
    notice.hidden = true;
    render();
    if (kind === "login") {
      writing = false;
      action(pending);
      return;
    }
    dialog.close();
    toast(kind === "check" ? "Checks recorded" : "Settings saved");
  } catch (e) {
    error.hidden = false;
    error.textContent =
      e instanceof TypeError
        ? "Connection failed. Refresh to verify the result."
        : e.message;
    error.tabIndex = -1;
    error.focus();
  } finally {
    writing = false;
    btn.disabled = false;
    btn.textContent = label;
  }
}
dialog.oncancel = (e) => {
  if (writing) e.preventDefault();
};
dialog.onclose = () => {
  if (!dialog.open) $("#panel").replaceChildren();
};
dialog.onsubmit = (e) => {
  e.preventDefault();
  const fields = Object.fromEntries(new FormData(e.target));
  if (formAction === "remove") fields.name = active;
  update(formAction, fields);
};
document.addEventListener("click", (e) => {
  const el = e.target.closest("[data-action]");
  if (!el) return;
  e.preventDefault();
  if (el.dataset.name) active = el.dataset.name;
  if (el.dataset.action === "disconnect")
    return update("heartbeat", { url: "" });
  action(el.dataset.action);
});
view.onchange = (e) => {
  if (e.target.id === "projectFilter") filter = e.target.value;
  if (e.target.id === "outcome") mode = e.target.value;
  if (e.target.id === "days") days = Number(e.target.value);
  limit = 30;
  render();
};
window.onhashchange = () => {
  limit = 30;
  render();
  window.scrollTo(0, 0);
};
let resizeTimer;
window.addEventListener("resize", () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    if (page() === "overview" && !dialog.open) render();
  }, 140);
});
$("#refresh").onclick = () => load(true);
$("#refresh").setAttribute("aria-label", "Refresh dashboard");
window.addEventListener("online", () => load());
setInterval(() => {
  if (
    !document.hidden &&
    !dialog.open &&
    !view.contains(document.activeElement)
  )
    load();
}, 120000);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && !dialog.open) load();
});
render();
load();
