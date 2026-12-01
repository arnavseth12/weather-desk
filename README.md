![WeatherDesk screenshot](site-preview.png)

# WeatherDesk

An online weather lookup tool with an old-web look.

## Features

- Location autocomplete by city name, with region and country
- Current conditions and air quality
- 24-hour forecast with a temperature graph
- 5-day forecast
- "Use my location" button
- Metric and imperial units
- Day and night modes
- Recent searches saved in your browser
- Layout that adapts to phones

## Built With

- HTML, CSS and JavaScript (no libraries or build step)
- [OpenWeatherMap](https://openweathermap.org/api) for weather data
- [Open-Meteo Geocoding](https://open-meteo.com/en/docs/geocoding-api) for location search (data from GeoNames)

## Getting Started

1. Download or clone this project.
2. Get an API key from [OpenWeatherMap](https://openweathermap.org/api).
3. In `app.js`, set your key:

   ```js
   const API_KEY = "YOUR_API_KEY";
   ```

4. Open `index.html` in your browser. If "Use my location" doesn't work, run a local server from the project folder:

   ```bash
   python -m http.server 8000
   ```

   Then visit `http://localhost:8000`.

## How to Use

1. Type at least 3 letters of a city name.
2. Pick a suggestion by clicking it, or use the arrow keys and Enter.
3. Change units in the **Options** box, or switch day and night mode at the top right.

## Project Structure

```
├── index.html       Page layout
├── style.css        Styling
├── app.js           Search, weather data and display
├── screenshot.png   Image shown at the top of this README
└── README.md
```

## Notes

- This app runs entirely in the browser, so visitors can see your API key. Don't commit a real key to a public repository. For a public site, send weather requests through your own server.
- Open-Meteo's free API is for non-commercial use.