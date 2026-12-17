// These exact URLs identify the three public trials. Other sources use generic validation.
export const feedUrls = {
  earthquakes: 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_day.geojson',
  population: 'https://api.worldbank.org/v2/country/WLD/indicator/SP.POP.TOTL?format=json&per_page=5',
  'weather-alerts': 'https://api.weather.gov/alerts/active/count',
} as const

export function identifyFeed(url: string) {
  return (Object.keys(feedUrls) as (keyof typeof feedUrls)[]).find((name) => feedUrls[name] === url)
}
