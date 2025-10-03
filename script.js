// ===== helpers =====
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

const statusEl = $("#status");
const currentCard = $("#current");
const forecastCard = $("#forecast");
const placeNameEl = $("#place-name");
const tempNowEl = $("#temp-now");
const descEl = $("#desc");
const feelsEl = $("#feels-like");
const windEl = $("#wind");
const humidityEl = $("#humidity");
const pressureEl = $("#pressure");
const forecastList = $("#forecast-list");

let state = {
  unit: "c", // 'c' or 'f'
  lastData: null,
};

const conditionMap = {
  // Open-Meteo weather codes -> text + emoji (very small set for demo)
  0: ["Clear sky", "☀️"],
  1: ["Mainly clear", "🌤️"],
  2: ["Partly cloudy", "⛅"],
  3: ["Overcast", "☁️"],
  45: ["Fog", "🌫️"],
  48: ["Depositing rime fog", "🌫️"],
  51: ["Light drizzle", "🌦️"],
  53: ["Drizzle", "🌦️"],
  55: ["Dense drizzle", "🌧️"],
  61: ["Slight rain", "🌦️"],
  63: ["Rain", "🌧️"],
  65: ["Heavy rain", "🌧️"],
  71: ["Snow fall", "🌨️"],
  80: ["Rain showers", "🌦️"],
  95: ["Thunderstorm", "⛈️"],
};

const toF = c => (c * 9) / 5 + 32;
const fmtTemp = (c) => state.unit === "c" ? `${Math.round(c)}°C` : `${Math.round(toF(c))}°F`;
const kmhToMph = kmh => kmh * 0.621371;
const fmtWind = (kmh) => state.unit === "c" ? `${Math.round(kmh)} km/h` : `${Math.round(kmhToMph(kmh))} mph`;

function setStatus(msg){
  statusEl.textContent = msg || "";
}

function setUnitButtons(){
  $$(".chip").forEach(btn => {
    const pressed = btn.dataset.unit === state.unit ? "true" : "false";
    btn.setAttribute("aria-pressed", pressed);
  });
}

function applyUnitToUI(){
  if(!state.lastData) return;
  const { current, daily } = state.lastData;

  tempNowEl.textContent = fmtTemp(current.temperature_2m);
  feelsEl.textContent   = fmtTemp(current.apparent_temperature);
  windEl.textContent    = fmtWind(current.wind_speed_10m);
  // humidity and pressure are unit-invariant display
  humidityEl.textContent = `${current.relative_humidity_2m}%`;
  pressureEl.textContent = `${Math.round(current.surface_pressure)} hPa`;

  // forecast highs/lows
  const cards = $$(".day", forecastList);
  cards.forEach((card, i) => {
    $(".hi", card).textContent = fmtTemp(daily.temperature_2m_max[i]);
    $(".lo", card).textContent = fmtTemp(daily.temperature_2m_min[i]);
    $(".wind", card).textContent = fmtWind(daily.wind_speed_10m_max[i]);
  });
}

function renderCurrent(placeLabel, current){
  placeNameEl.textContent = placeLabel;
  const [text, emoji] = conditionMap[current.weather_code] || ["—", "⛅"];
  descEl.textContent = `${emoji} ${text}`;
  currentCard.hidden = false;
}

function renderForecast(daily){
  forecastList.innerHTML = "";
  const tpl = $("#day-card");
  for(let i=0; i<5; i++){
    const node = tpl.content.cloneNode(true);
    const date = new Date(daily.time[i]);
    $(".date", node).textContent = date.toLocaleDateString(undefined, { weekday: "short" });
    $(".hi", node).textContent = fmtTemp(daily.temperature_2m_max[i]);
    $(".lo", node).textContent = fmtTemp(daily.temperature_2m_min[i]);
    $(".wind", node).textContent = fmtWind(daily.wind_speed_10m_max[i]);
    $(".rain", node).textContent = `${daily.precipitation_probability_max[i]}% rain`;
    $(".icon", node).textContent = (conditionMap[daily.weather_code[i]] || ["","⛅"])[1];
    forecastList.appendChild(node);
  }
  forecastCard.hidden = false;
}

// ===== API calls =====
// 1) Geocode city -> lat/lon
async function geocodeCity(q){
  const url = new URL("https://geocoding-api.open-meteo.com/v1/search");
  url.searchParams.set("name", q);
  url.searchParams.set("count", "1");
  url.searchParams.set("language", "en");
  url.searchParams.set("format", "json");
  const res = await fetch(url);
  if(!res.ok) throw new Error("Geocoding failed");
  const data = await res.json();
  if(!data.results || !data.results.length) throw new Error("No matching city found");
  const r = data.results[0];
  const label = [r.name, r.admin1, r.country].filter(Boolean).join(", ");
  return { lat: r.latitude, lon: r.longitude, label };
}

// 2) Weather for lat/lon
async function fetchWeather(lat, lon){
  const url = new URL("https://api.open-meteo.com/v1/forecast");
  url.searchParams.set("latitude", lat);
  url.searchParams.set("longitude", lon);
  url.searchParams.set("current", "temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,surface_pressure,weather_code");
  url.searchParams.set("daily", "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max");
  url.searchParams.set("timezone", "auto");
  const res = await fetch(url);
  if(!res.ok) throw new Error("Weather fetch failed");
  return res.json();
}

// ===== UI events =====
$("#search-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const q = $("#q").value.trim();
  if(!q) return;
  try{
    setStatus("Searching city…");
    const { lat, lon, label } = await geocodeCity(q);
    setStatus("Fetching weather…");
    const data = await fetchWeather(lat, lon);
    state.lastData = { current: data.current, daily: data.daily };
    setStatus(`Updated at ${new Date().toLocaleTimeString()}`);
    renderCurrent(label, data.current);
    renderForecast(data.daily);
    applyUnitToUI();
  }catch(err){
    console.error(err);
    setStatus(err.message || "Something went wrong. Try another city.");
    currentCard.hidden = true;
    forecastCard.hidden = true;
  }
});

$("#use-location").addEventListener("click", () => {
  if(!navigator.geolocation){
    setStatus("Geolocation not supported in this browser.");
    return;
  }
  setStatus("Getting your location…");
  navigator.geolocation.getCurrentPosition(async (pos) => {
    const { latitude: lat, longitude: lon } = pos.coords;
    try{
      setStatus("Fetching weather…");
      const data = await fetchWeather(lat, lon);
      // Create a friendly label from timezone or coordinates
      const label = `Your location (${lat.toFixed(2)}, ${lon.toFixed(2)})`;
      state.lastData = { current: data.current, daily: data.daily };
      setStatus(`Updated at ${new Date().toLocaleTimeString()}`);
      renderCurrent(label, data.current);
      renderForecast(data.daily);
      applyUnitToUI();
    }catch(err){
      console.error(err);
      setStatus("Couldn’t fetch weather for your location.");
    }
  }, (err) => {
    setStatus("Location permission denied or unavailable.");
  }, { enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 });
});

// Unit toggle
$$(".chip").forEach(btn => {
  btn.addEventListener("click", () => {
    state.unit = btn.dataset.unit;
    setUnitButtons();
    applyUnitToUI();
  });
});

// Optional: default to a popular city on first load
window.addEventListener("DOMContentLoaded", async () => {
  $("#q").value = "London";
  $("#search-form").dispatchEvent(new Event("submit"));
});
