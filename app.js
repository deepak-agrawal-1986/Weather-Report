const SEARCH_URL = "https://geocoding-api.open-meteo.com/v1/search";
const FORECAST_URL = "https://api.open-meteo.com/v1/forecast";
const STORAGE_KEY = "weather-report:last";
const TIMEOUT_MS = 10000;
const SUGGEST_DELAY_MS = 250;

// WMO weather codes, as documented at https://open-meteo.com/en/docs
const WEATHER = {
  0: ["Clear sky", "sun"],
  1: ["Mainly clear", "sun"],
  2: ["Partly cloudy", "partly"],
  3: ["Overcast", "cloud"],
  45: ["Fog", "fog"],
  48: ["Freezing fog", "fog"],
  51: ["Light drizzle", "rain"],
  53: ["Drizzle", "rain"],
  55: ["Heavy drizzle", "rain"],
  56: ["Light freezing drizzle", "rain"],
  57: ["Freezing drizzle", "rain"],
  61: ["Light rain", "rain"],
  63: ["Rain", "rain"],
  65: ["Heavy rain", "rain"],
  66: ["Light freezing rain", "rain"],
  67: ["Freezing rain", "rain"],
  71: ["Light snow", "snow"],
  73: ["Snow", "snow"],
  75: ["Heavy snow", "snow"],
  77: ["Snow grains", "snow"],
  80: ["Light showers", "rain"],
  81: ["Showers", "rain"],
  82: ["Violent showers", "rain"],
  85: ["Light snow showers", "snow"],
  86: ["Heavy snow showers", "snow"],
  95: ["Thunderstorm", "storm"],
  96: ["Thunderstorm, light hail", "storm"],
  97: ["Heavy thunderstorm", "storm"],
  99: ["Thunderstorm, heavy hail", "storm"],
};

const CLOUD = '<path class="cloud" d="M9 23a5 5 0 0 1-.6-10A7.5 7.5 0 0 1 22.9 11.5 5.8 5.8 0 0 1 23 23z"/>';
const ICONS = {
  sun: '<circle class="sun" cx="16" cy="16" r="6"/><path class="ray" d="M16 3v4M16 25v4M3 16h4M25 16h4M6.8 6.8l2.8 2.8M22.4 22.4l2.8 2.8M6.8 25.2l2.8-2.8M22.4 9.6l2.8-2.8"/>',
  partly: '<circle class="sun" cx="21" cy="10" r="6"/>' + CLOUD,
  cloud: CLOUD,
  fog: CLOUD + '<path class="line" d="M6 27h20"/>',
  rain: CLOUD + '<path class="drop" d="M11 25l-1.5 4M17 25l-1.5 4M23 25l-1.5 4"/>',
  snow: CLOUD + '<path class="drop" d="M10 27.5h.01M16 27.5h.01M22 27.5h.01"/>',
  storm: CLOUD + '<path class="bolt" d="M17 19l-4 6h4l-2 5"/>',
};

const $ = (id) => document.getElementById(id);

// Each search gets a number, so a slow answer to an old search is ignored.
let latestRequest = 0;

// The place chosen from a list, so that searching again for the same text keeps it.
let picked = null;

let suggestTimer;
let latestSuggest = 0;
let suggestions = [];
let activeSuggestion = -1;

const countryNames = new Intl.DisplayNames("en", { type: "region" });

class NotFoundError extends Error {}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function describe(code) {
  return WEATHER[code] ?? ["Unknown conditions", "cloud"];
}

function setIcon(node, name) {
  node.innerHTML = `<svg viewBox="0 0 32 32" aria-hidden="true">${ICONS[name]}</svg>`;
}

function degrees(value) {
  // Adding 0 turns -0 into 0.
  return value == null ? "–" : `${Math.round(value) + 0}°`;
}

function measure(value, unit) {
  return value == null ? "–" : `${Math.round(value)}${unit}`;
}

function placeLabel(place) {
  const parts = [place.name, place.admin1, place.country].filter(Boolean);
  return [...new Set(parts)].join(", ");
}

async function getJson(url, params) {
  const response = await fetch(`${url}?${new URLSearchParams(params)}`, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  return response.json();
}

async function findPlaces(name, country) {
  const params = { name, count: 6, language: "en" };
  if (country) params.countryCode = country;
  const data = await getJson(SEARCH_URL, params);
  if (!data.results?.length) {
    const where = country ? ` in ${countryNames.of(country)}` : "";
    throw new NotFoundError(`No place called “${name}” was found${where}. Check the spelling, or try a larger city nearby.`);
  }
  return data.results;
}

function capitalOf(country) {
  const [name, latitude, longitude] = CAPITALS[country];
  return { name, country: countryNames.of(country), latitude, longitude };
}

function getForecast(place) {
  return getJson(FORECAST_URL, {
    latitude: place.latitude,
    longitude: place.longitude,
    current: "temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code",
    daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max",
    timezone: "auto",
    forecast_days: 7,
  });
}

function renderNow(place, current) {
  const [text, icon] = describe(current.weather_code);
  $("place").textContent = placeLabel(place);
  $("updated").textContent = `As of ${current.time.slice(11, 16)} local time`;
  setIcon($("now-icon"), icon);
  $("now-temp").textContent = `${degrees(current.temperature_2m)}C`;
  $("now-text").textContent = text;

  const facts = [
    ["Feels like", degrees(current.apparent_temperature)],
    ["Humidity", measure(current.relative_humidity_2m, "%")],
    ["Wind", measure(current.wind_speed_10m, " km/h")],
  ];
  $("facts").replaceChildren(...facts.map(([name, value]) => {
    const group = element("div");
    group.append(element("dt", "", name), element("dd", "", value));
    return group;
  }));
}

function renderDays(daily) {
  const lows = daily.temperature_2m_min;
  const highs = daily.temperature_2m_max;
  const coldest = Math.min(...lows.filter((t) => t != null));
  const warmest = Math.max(...highs.filter((t) => t != null));
  const span = warmest - coldest || 1;
  const weekday = new Intl.DateTimeFormat("en", { weekday: "short", timeZone: "UTC" });

  $("days").replaceChildren(...daily.time.map((date, i) => {
    const [text, iconName] = describe(daily.weather_code[i]);
    const row = element("li");

    // The dates are already local to the place, so read them as UTC to keep the day.
    const day = element("span", "day", i === 0 ? "Today" : weekday.format(new Date(`${date}T00:00:00Z`)));
    const icon = element("span", "icon");
    setIcon(icon, iconName);
    const conditions = element("span", "conditions", text);
    const rain = element("span", "chance", `${measure(daily.precipitation_probability_max[i], "%")} ${iconName === "snow" ? "snow" : "rain"}`);

    const low = element("span", "low", degrees(lows[i]));
    low.setAttribute("aria-label", `Low ${degrees(lows[i])}`);
    const high = element("span", "high", degrees(highs[i]));
    high.setAttribute("aria-label", `High ${degrees(highs[i])}`);
    const track = element("span", "track");
    if (lows[i] != null && highs[i] != null) {
      const bar = element("span", "bar");
      bar.style.left = `${((lows[i] - coldest) / span) * 100}%`;
      bar.style.right = `${((warmest - highs[i]) / span) * 100}%`;
      track.append(bar);
    }

    row.append(day, icon, conditions, rain, low, track, high);
    return row;
  }));
}

function renderOthers(places, shown) {
  const others = places.filter((place) => place.id !== shown.id);
  $("others").hidden = others.length === 0;
  $("matches").replaceChildren(...others.map((place) => {
    const button = element("button", "", placeLabel(place));
    button.type = "button";
    button.addEventListener("click", () => pick(place, places));
    const item = element("li");
    item.append(button);
    return item;
  }));
}

function pick(place, places) {
  closeSuggestions();
  $("city").value = place.name;
  picked = { place, places };
  show(async () => picked);
}

function closeSuggestions() {
  clearTimeout(suggestTimer);
  latestSuggest++;
  suggestions = [];
  activeSuggestion = -1;
  $("suggestions").hidden = true;
  $("suggestions").replaceChildren();
  $("suggest-note").textContent = "";
  $("city").setAttribute("aria-expanded", "false");
  $("city").removeAttribute("aria-activedescendant");
}

function setActiveSuggestion(index) {
  activeSuggestion = index;
  [...$("suggestions").children].forEach((option, i) => {
    option.setAttribute("aria-selected", String(i === index));
    if (i === index) {
      $("city").setAttribute("aria-activedescendant", option.id);
      option.scrollIntoView({ block: "nearest" });
    }
  });
}

function renderSuggestions(places) {
  suggestions = places;
  $("suggestions").replaceChildren(...places.map((place, i) => {
    const option = element("li", "", placeLabel(place));
    option.id = `suggestion-${i}`;
    option.setAttribute("role", "option");
    option.setAttribute("aria-selected", "false");
    option.addEventListener("click", () => pick(place, places));
    return option;
  }));
  $("suggestions").hidden = false;
  $("city").setAttribute("aria-expanded", "true");
}

async function suggest(name) {
  const request = latestSuggest;
  try {
    const places = await findPlaces(name, $("country").value);
    if (request === latestSuggest) renderSuggestions(places);
  } catch (error) {
    if (request !== latestSuggest) return;
    $("suggest-note").textContent = error instanceof NotFoundError
      ? "No matches yet. Keep typing."
      : "Suggestions couldn’t be loaded.";
  }
}

function saveLast({ name, admin1, country, latitude, longitude }) {
  const last = {
    place: { name, admin1, country, latitude, longitude },
    country: $("country").value,
    city: $("city").value,
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(last));
  } catch {
    // Storage can be blocked. The page works without it.
  }
}

function loadLast() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY));
  } catch {
    return null;
  }
}

function fillCountries() {
  const options = Object.keys(CAPITALS)
    .map((code) => new Option(countryNames.of(code), code))
    .sort((a, b) => a.text.localeCompare(b.text, "en"));
  $("country").append(...options);
}

async function show(choosePlace) {
  const request = ++latestRequest;
  $("report").hidden = true;
  $("status").textContent = "Loading the forecast…";

  try {
    const { place, places } = await choosePlace();
    const forecast = await getForecast(place);
    if (request !== latestRequest) return;

    renderNow(place, forecast.current);
    renderDays(forecast.daily);
    renderOthers(places, place);
    saveLast(place);
    $("status").textContent = "";
    $("report").hidden = false;
  } catch (error) {
    if (request !== latestRequest) return;
    if (error instanceof NotFoundError) {
      $("status").textContent = error.message;
    } else {
      console.error(error);
      $("status").textContent = "The forecast couldn’t be loaded. Check your connection and try again in a minute.";
    }
  }
}

fillCountries();

// A city from the previous country would rarely be found in the new one.
$("country").addEventListener("change", () => {
  $("city").value = "";
  picked = null;
  closeSuggestions();
});

$("city").addEventListener("input", () => {
  picked = null;
  closeSuggestions();
  const name = $("city").value.trim();
  if (name.length >= 2) suggestTimer = setTimeout(suggest, SUGGEST_DELAY_MS, name);
});

$("city").addEventListener("keydown", (event) => {
  if (event.key === "Escape" && (suggestions.length || $("suggest-note").textContent)) {
    closeSuggestions();
    // Browsers clear a search box on Escape. Keep the text while there is a list to close.
    event.preventDefault();
    return;
  }
  if (!suggestions.length || event.isComposing) return;
  const count = suggestions.length;
  if (event.key === "ArrowDown") {
    setActiveSuggestion((activeSuggestion + 1) % count);
  } else if (event.key === "ArrowUp") {
    setActiveSuggestion(activeSuggestion <= 0 ? count - 1 : activeSuggestion - 1);
  } else if (event.key === "Enter" && activeSuggestion >= 0) {
    pick(suggestions[activeSuggestion], suggestions);
  } else {
    return;
  }
  event.preventDefault();
});

$("city").addEventListener("blur", closeSuggestions);

// Keep the focus in the city box, so that its blur doesn't close the list before the click.
$("suggestions").addEventListener("mousedown", (event) => event.preventDefault());

$("search").addEventListener("submit", (event) => {
  event.preventDefault();
  closeSuggestions();
  const country = $("country").value;
  const city = $("city").value.trim();
  if (!city && !country) {
    latestRequest++;
    $("report").hidden = true;
    $("status").textContent = "Choose a country or enter a city first.";
    return;
  }
  show(async () => {
    if (!city) return { place: capitalOf(country), places: [] };
    if (picked) return picked;
    const places = await findPlaces(city, country);
    return { place: places[0], places };
  });
});

const last = loadLast();
if (last) {
  $("country").value = last.country;
  $("city").value = last.city;
  if (last.city) picked = { place: last.place, places: [] };
  show(async () => ({ place: last.place, places: [] }));
}
