# Weather Report

A static web page that shows the current weather and a 7-day forecast for a country or city. Plain HTML, CSS and JavaScript: no framework, no dependencies, no build step, no server.

## Run

```sh
python3 -m http.server 8000
```

Open <http://localhost:8000>. There is no test suite or linter, so check changes in a browser (see below).

## Files

- `index.html`: the page structure. `app.js` fills in the elements by `id`.
- `app.js`: city search and suggestions, forecast request, rendering, and the WMO weather code table with its icons.
- `countries.js`: the country list, with each capital and its location. A country with no city entered shows its capital. Country names come from the browser (`Intl.DisplayNames`).
- `style.css`: light and dark colors are variables at the top. The phone layout is the media query at the end.

## Data

The browser calls Open-Meteo directly, with no API key:

- City search: `https://geocoding-api.open-meteo.com/v1/search` ([docs](https://open-meteo.com/en/docs/geocoding-api)). When nothing matches, the response has no `results` field. `countryCode` limits the search to one country.
- Forecast: `https://api.open-meteo.com/v1/forecast` ([docs](https://open-meteo.com/en/docs))

A cloud environment has to allow both hosts before live requests work.

## Rules

- Keep the Open-Meteo link and the CC BY 4.0 link in the footer. The data licence requires them.
- The free API is for non-commercial use. Raise this before adding ads or subscriptions.
- Put API text on the page with `textContent`, never `innerHTML`. `setIcon` uses `innerHTML` only for the constants in `ICONS`.
- Forecast dates are local to the place, not to the visitor. Format them as UTC, as `renderDays` does, or weekdays shift.
- Forecast values can be `null`. Use `degrees` and `measure`, which show a dash.
- Keep the `latestRequest` check in `show`, so a slow old search can't replace a newer one. `latestSuggest` does the same for suggestions.
- Suggestions call the city search as people type. Keep the delay before each call, because calls count toward the daily limit. With two letters the search only finds exact names, so an empty answer is normal.
- When you change `app.js`, `countries.js` or `style.css`, raise the `?v=` number on all three links in `index.html`. GitHub Pages lets browsers keep files for 10 minutes, and a new page with an old script breaks.

## Check before you finish

Look at the page at about 360px and 900px wide, in light and dark mode, and try:

- a country with no city (India shows New Delhi)
- a city in the wrong country (Mumbai in Japan)
- a city with several matches (London), then one of the other matches
- suggestions for "lon": choose one with the mouse, then with the arrow keys and Enter, and close the list with Escape
- a name that doesn't exist (Zzzzqqq)
- a failed request, for example with the network turned off in the browser's developer tools
- a reload, which should show the last country and city again
