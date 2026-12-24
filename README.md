# Weather Report

A web page that shows the current weather and a 7-day forecast for any country or city. Choose a country to see its capital, add a city to see that city, or search for a city on its own.

## Run it

There is nothing to install or build. Serve the folder and open it in a browser:

```sh
python3 -m http.server 8000
```

Then go to <http://localhost:8000>.

## Where the data comes from

The browser asks [Open-Meteo](https://open-meteo.com/) for the forecast directly, so there is no server and no API key. Open-Meteo is free for [non-commercial use](https://open-meteo.com/en/terms) up to 10,000 calls a day. A site with ads or subscriptions counts as commercial and needs a paid plan.

The page must keep the Open-Meteo link in its footer, because the [data licence](https://open-meteo.com/en/licence) requires it.

The last place you looked up is remembered in your browser.
