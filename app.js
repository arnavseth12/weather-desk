/* WeatherDesk */
const API_KEY = "76fa029bd344cb7c3e0850a3a5508966";
const OWM = "https://api.openweathermap.org";
const GEO = "https://geocoding-api.open-meteo.com/v1/search";

const $ = id => document.getElementById(id);

/* ---------- saved preferences ---------- */
function load(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : JSON.parse(raw);
  } catch { return fallback; }
}
function save(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
}

const state = {
  unit: load("weather_unit", "metric"),
  theme: load("weather_theme", "light"),
  data: null
};

/* ---------- formatting ---------- */
/* Escape any text from an API or storage before it goes into innerHTML */
const esc = s => String(s ?? "").replace(/[&<>"']/g, c =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const imperial = () => state.unit === "imperial";
const deg = c => Math.round(imperial() ? c * 9 / 5 + 32 : c);
const temp = c => deg(c) + (imperial() ? "°F" : "°C");
const wind = ms => imperial() ? Math.round(ms * 2.237) + " mph" : Math.round(ms) + " m/s";
const dist = m => m == null ? "n/a" : imperial() ? (m / 1609.34).toFixed(1) + " mi" : (m / 1000).toFixed(1) + " km";
const compass = d => d == null ? "" : ["N","NE","E","SE","S","SW","W","NW"][Math.round(d / 45) % 8];

/* Times are shown in the searched city's time zone: shift by its offset, then format as UTC */
const local = (unix, offset, options) =>
  new Date((unix + offset) * 1000).toLocaleString("en-US", { timeZone: "UTC", ...options });
const clock = (u, o) => local(u, o, { hour: "numeric", minute: "2-digit" });
const dayKey = (u, o) => new Date((u + o) * 1000).toISOString().slice(0, 10);
const dayName = (u, o) => local(u, o, { weekday: "short", month: "short", day: "numeric" });

const icon = (code, size) => /^\d\d[dn]$/.test(code)
  ? `<img src="https://openweathermap.org/img/wn/${code}.png" width="${size}" height="${size}" alt="">` : "";

/* ---------- autocomplete ---------- */
const input = $("cityInput"), list = $("suggestions"), hint = $("searchStatus");
const HINT = "Type at least 3 letters for suggestions.";
let matches = [], active = -1, timer, acRequest;
const cache = new Map();

async function findPlaces(query, signal) {
  const id = query.toLowerCase();
  if (cache.has(id)) return cache.get(id);
  const res = await fetch(`${GEO}?name=${encodeURIComponent(query)}&count=8&language=en&format=json`, { signal });
  if (!res.ok) throw new Error("Location search is unavailable right now.");
  const places = ((await res.json()).results || []).map(r => ({
    name: r.name,
    region: r.admin1 && r.admin1 !== r.name ? r.admin1 : "",
    country: r.country || r.country_code || "",
    lat: r.latitude,
    lon: r.longitude
  }));
  cache.set(id, places);
  return places;
}

const area = p => [p.region, p.country].filter(Boolean).join(", ");

function highlight(name, query) {
  const q = query.split(",")[0].trim();
  return q && name.toLowerCase().startsWith(q.toLowerCase())
    ? `<mark>${esc(name.slice(0, q.length))}</mark>${esc(name.slice(q.length))}`
    : esc(name);
}

function closeList() {
  list.hidden = true;
  active = -1;
  input.setAttribute("aria-expanded", "false");
  input.removeAttribute("aria-activedescendant");
}

/* Stop any pending lookup so old results cannot reopen the list */
function cancelSuggest() {
  clearTimeout(timer);
  acRequest?.abort();
  matches = [];
  closeList();
}

function showList(query) {
  list.innerHTML = matches.map((p, i) =>
    `<li id="opt${i}" role="option" aria-selected="false" data-i="${i}">${highlight(p.name, query)}<small>${esc(area(p))}</small></li>`
  ).join("");
  list.hidden = !matches.length;
  input.setAttribute("aria-expanded", String(!!matches.length));
}

function setActive(i) {
  active = (i + matches.length) % matches.length;
  [...list.children].forEach((li, n) => li.setAttribute("aria-selected", String(n === active)));
  input.setAttribute("aria-activedescendant", "opt" + active);
  list.children[active].scrollIntoView({ block: "nearest" });
}

input.addEventListener("input", () => {
  cancelSuggest();
  const query = input.value.trim();
  if (query.length < 3) { hint.textContent = HINT; return; }
  hint.textContent = "Searching...";
  timer = setTimeout(async () => {
    acRequest = new AbortController();
    const { signal } = acRequest;
    try {
      const found = await findPlaces(query, signal);
      if (signal.aborted) return;
      matches = found;
      active = -1;
      showList(query);
      hint.textContent = found.length
        ? `${found.length} match(es). Use the arrow keys and Enter, or click.`
        : "No matching places found.";
    } catch (e) {
      if (e.name !== "AbortError") hint.textContent = "Suggestions are unavailable right now.";
    }
  }, 250);
});

input.addEventListener("keydown", e => {
  if (e.key === "Escape") return cancelSuggest();
  if (list.hidden) return;
  if (e.key === "ArrowDown") { e.preventDefault(); setActive(active + 1); }
  if (e.key === "ArrowUp") { e.preventDefault(); setActive(active < 0 ? matches.length - 1 : active - 1); }
  if (e.key === "Enter" && active >= 0) { e.preventDefault(); choose(matches[active]); }
});
input.addEventListener("blur", closeList);
input.addEventListener("focus", () => { if (matches.length) showList(input.value.trim()); });
list.addEventListener("mousedown", e => e.preventDefault()); /* keep focus while clicking */
list.addEventListener("click", e => {
  const li = e.target.closest("li");
  if (li) choose(matches[li.dataset.i]);
});

function choose(place) {
  cancelSuggest();
  input.value = place.name;
  hint.textContent = HINT;
  addRecent(place);
  getWeather(place);
}

$("searchForm").addEventListener("submit", async e => {
  e.preventDefault();
  const query = input.value.trim();
  cancelSuggest();
  if (query.length < 2) { hint.textContent = "Please type a longer name."; return; }
  const id = ++latest;
  showMessage("Please wait", "Looking up the location...");
  try {
    const found = await findPlaces(query);
    if (id !== latest) return;
    if (!found.length) return showMessage("Not found", `No place matches "${query}". Try "City, Country".`, true);
    choose(found[0]);
  } catch (err) {
    if (id === latest) showMessage("Error", err.message, true);
  }
});

/* ---------- recent searches ---------- */
/* Older versions saved plain city names; those still work */
const recents = () => load("weather_recent", []);
const nameOf = r => typeof r === "string" ? r : r.name;

function addRecent(place) {
  const same = r => typeof r === "string"
    ? r.toLowerCase() === place.name.toLowerCase()
    : r.name === place.name && r.region === place.region && r.country === place.country;
  save("weather_recent", [place, ...recents().filter(r => !same(r))].slice(0, 5));
  drawRecent();
}

function drawRecent() {
  const items = recents();
  $("recentBox").hidden = !items.length;
  $("recentList").innerHTML = items.map((r, i) =>
    `<li><button type="button" class="linkbtn" data-i="${i}">${esc(nameOf(r))}${r.country ? ", " + esc(r.country) : ""}</button></li>`
  ).join("");
}

$("recentList").addEventListener("click", e => {
  const btn = e.target.closest("button");
  if (!btn) return;
  const r = recents()[btn.dataset.i];
  cancelSuggest();
  if (typeof r === "string") { input.value = r; $("searchForm").requestSubmit(); }
  else choose(r);
});
$("clearRecent").addEventListener("click", () => { save("weather_recent", []); drawRecent(); });

/* ---------- weather requests ---------- */
let latest = 0; /* only the newest request may update the page */

function showMessage(title, text, isError) {
  state.data = null;
  $("crumbPlace").textContent = "Weather Lookup";
  $("content").innerHTML =
    `<section class="box${isError ? " error" : ""}"><h1>${esc(title)}</h1><div class="box-body">${esc(text)}</div></section>`;
}

async function getWeather(place) {
  const id = ++latest;
  showMessage("Please wait", "Loading weather data...");
  const q = `lat=${place.lat}&lon=${place.lon}&appid=${API_KEY}`;
  /* Forecast and air quality are optional: a failure there returns null */
  const optional = url => fetch(url).then(r => r.ok ? r.json() : null).catch(() => null);
  try {
    const [res, forecast, air] = await Promise.all([
      fetch(`${OWM}/data/2.5/weather?${q}&units=metric`),
      optional(`${OWM}/data/2.5/forecast?${q}&units=metric`),
      optional(`${OWM}/data/2.5/air_pollution?${q}`)
    ]);
    if (res.status === 401) throw new Error("Invalid API key. New keys can take a while to activate.");
    if (res.status === 429) throw new Error("API rate limit reached. Please wait a moment and try again.");
    if (!res.ok) throw new Error(`Weather data unavailable (HTTP ${res.status}).`);
    const current = await res.json();
    if (id !== latest) return;

    const full = {
      name: place.name || current.name || "My location",
      region: place.region || "",
      country: place.country || current.sys.country || "",
      lat: place.lat,
      lon: place.lon
    };
    state.data = { place: full, current, forecast, air };
    save("weather_last", full);
    render();
  } catch (err) {
    if (id !== latest) return;
    showMessage("Error", err instanceof TypeError ? "Network error. Check your connection." : err.message, true);
  }
}

/* ---------- page output ---------- */
const box = (title, body, tag = "h2") =>
  `<section class="box"><${tag}>${title}</${tag}><div class="box-body">${body}</div></section>`;
const rows = pairs => `<table class="data"><tbody>${pairs.map(([k, v]) =>
  `<tr><th scope="row">${k}</th><td>${v}</td></tr>`).join("")}</tbody></table>`;
const table = (heads, body) =>
  `<div class="scroll"><table class="forecast"><thead><tr>${heads.map(h => `<th>${h}</th>`).join("")}</tr></thead><tbody>${body}</tbody></table></div>`;

function aqiCell(air) {
  const n = air?.list?.[0]?.main?.aqi;
  const info = [["Good","#9be29b"],["Fair","#d3ec84"],["Moderate","#ffe66b"],["Poor","#ffb45c"],["Very poor","#ff8d8d"]][n - 1];
  return info ? `<span class="aqi" style="background:${info[1]}">${info[0]}</span> (index ${n} of 5)` : "n/a";
}

function chart(slots, offset) {
  const values = slots.map(s => deg(s.main.temp));
  const min = Math.min(...values), span = Math.max(...values) - min || 1;
  const x = i => 35 + i * (570 / Math.max(values.length - 1, 1));
  const y = v => 100 - (v - min) / span * 70;
  return `<div class="scroll"><svg class="chart" viewBox="0 0 640 130" role="img" aria-label="Temperature over the next 24 hours">
    ${[30, 65, 100].map(g => `<line class="grid" x1="0" x2="640" y1="${g}" y2="${g}"/>`).join("")}
    <polyline class="line" points="${values.map((v, i) => `${x(i)},${y(v)}`).join(" ")}"/>
    ${values.map((v, i) => `<rect class="dot" x="${x(i) - 3}" y="${y(v) - 3}" width="6" height="6"/>
      <text x="${x(i)}" y="${y(v) - 9}" text-anchor="middle">${v}°</text>
      <text x="${x(i)}" y="122" text-anchor="middle">${local(slots[i].dt, offset, { hour: "numeric" })}</text>`).join("")}
  </svg></div>`;
}

function dailySummary(items, offset) {
  const days = new Map();
  items.forEach(s => {
    const k = dayKey(s.dt, offset);
    if (!days.has(k)) days.set(k, []);
    days.get(k).push(s);
  });
  return [...days.values()].slice(0, 5).map(d => {
    /* use the slot closest to local noon to describe the day */
    const hour = s => new Date((s.dt + offset) * 1000).getUTCHours();
    const noon = d.reduce((a, b) => Math.abs(hour(b) - 12) < Math.abs(hour(a) - 12) ? b : a);
    return {
      dt: d[0].dt,
      high: Math.max(...d.map(s => s.main.temp)),
      low: Math.min(...d.map(s => s.main.temp)),
      rain: Math.max(...d.map(s => s.pop || 0)),
      weather: noon.weather[0]
    };
  });
}

function render() {
  if (!state.data) return;
  const { place, current: w, forecast, air } = state.data;
  const off = w.timezone || 0;
  const pct = p => Math.round((p || 0) * 100) + "%";
  const cond = x => `${icon(x.icon, 30)} ${esc(x.description)}`;

  let html = box(`Weather in ${esc(place.name)}${place.country ? ", " + esc(place.country) : ""}`,
    `<div class="now">${icon(w.weather[0].icon, 50)}
       <span class="bigtemp">${temp(w.main.temp)}</span>
       <span><span class="desc" style="display:block">${esc(w.weather[0].description)}</span>
       Feels like ${temp(w.main.feels_like)}</span></div>` +
    rows([
      ["Humidity", w.main.humidity + "%"],
      ["Wind", `${wind(w.wind.speed)} ${compass(w.wind.deg)}`],
      ["Pressure", w.main.pressure + " hPa"],
      ["Visibility", dist(w.visibility)],
      ["Cloud cover", (w.clouds?.all ?? 0) + "%"],
      ["Air quality", aqiCell(air)],
      ["Sunrise / Sunset", w.sys.sunrise ? `${clock(w.sys.sunrise, off)} / ${clock(w.sys.sunset, off)}` : "n/a"],
      ["Region", esc(area(place)) || "n/a"],
      ["Coordinates", `${Number(place.lat).toFixed(4)}, ${Number(place.lon).toFixed(4)}`],
      ["Observed (city time)", `${dayName(w.dt, off)}, ${clock(w.dt, off)}`]
    ]), "h1");

  if (forecast?.list?.length) {
    const next = forecast.list.slice(0, 8);
    html += box("Next 24 hours (3-hour steps, city time)", chart(next, off) +
      table(["Time", "Conditions", "Temp", "Feels like", "Rain chance", "Humidity", "Wind"], next.map(s =>
        `<tr><th scope="row">${clock(s.dt, off)}</th><td>${cond(s.weather[0])}</td><td><b>${temp(s.main.temp)}</b></td>
         <td>${temp(s.main.feels_like)}</td><td>${pct(s.pop)}</td><td>${s.main.humidity}%</td>
         <td>${wind(s.wind.speed)} ${compass(s.wind.deg)}</td></tr>`).join("")));

    /* The first and last days may only cover part of a day */
    html += box("5-day forecast",
      table(["Day", "Conditions", "High", "Low", "Max rain chance"], dailySummary(forecast.list, off).map(d =>
        `<tr><th scope="row">${dayName(d.dt, off)}</th><td>${cond(d.weather)}</td>
         <td class="hot"><b>${temp(d.high)}</b></td><td class="cold">${temp(d.low)}</td><td>${pct(d.rain)}</td></tr>`).join("")) +
      `<div class="hint">Highs and lows come from the forecast times left in each day.</div>`);
  } else {
    html += box("Forecast", "The forecast could not be loaded. Search again to retry.");
  }

  $("content").innerHTML = html;
  $("crumbPlace").textContent = place.name;
}

/* ---------- location, options, start-up ---------- */
$("locBtn").addEventListener("click", () => {
  cancelSuggest();
  if (!navigator.geolocation) return showMessage("Error", "This browser does not support geolocation.", true);
  const id = ++latest;
  showMessage("Please wait", "Finding your location...");
  navigator.geolocation.getCurrentPosition(
    async pos => {
      const lat = pos.coords.latitude, lon = pos.coords.longitude;
      const found = await fetch(`${OWM}/geo/1.0/reverse?lat=${lat}&lon=${lon}&limit=1&appid=${API_KEY}`)
        .then(r => r.ok ? r.json() : []).catch(() => []);
      if (id !== latest) return;
      getWeather({ lat, lon, name: found[0]?.name, region: found[0]?.state, country: found[0]?.country });
    },
    () => { if (id === latest) showMessage("Error", "Could not get your location. Please search by city name.", true); },
    { timeout: 10000 }
  );
});

function applyTheme() {
  document.documentElement.dataset.theme = state.theme;
  $("themeToggle").textContent = state.theme === "dark" ? "Day mode" : "Night mode";
}
$("themeToggle").addEventListener("click", () => {
  state.theme = state.theme === "dark" ? "light" : "dark";
  save("weather_theme", state.theme);
  applyTheme();
});

document.querySelectorAll('input[name="unit"]').forEach(radio => {
  radio.checked = radio.value === state.unit;
  radio.addEventListener("change", () => {
    state.unit = radio.value;
    save("weather_unit", state.unit);
    render();
  });
});

applyTheme();
drawRecent();
const last = load("weather_last", null);
if (last && last.lat != null && last.lon != null) getWeather(last);