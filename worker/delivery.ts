import { z } from 'zod'

const count = z.int().nonnegative()
const counts = z.custom<Record<string, number>>(
  (value) =>
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.values(value).every((n) => Number.isSafeInteger(n) && n >= 0),
)

const quake = z.object({
  properties: z.object({ mag: z.number().min(4.5), time: z.int() }),
  geometry: z.object({
    coordinates: z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90), z.number()]),
  }),
})

const population = z.object({
  indicator: z.object({ id: z.literal('SP.POP.TOTL') }),
  countryiso3code: z.literal('WLD'),
  date: z.string().regex(/^\d{4}$/),
  value: z.int().positive(),
})

const feeds = new Map<string, z.ZodType>([
  [
    'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_day.geojson',
    z.object({ type: z.literal('FeatureCollection'), features: z.array(quake) }),
  ],
  [
    'https://api.worldbank.org/v2/country/WLD/indicator/SP.POP.TOTL?format=json&per_page=5',
    z.tuple([
      z.object({}),
      z
        .array(population)
        .length(5)
        .refine((rows) => new Set(rows.map((row) => row.date)).size === 5),
    ]),
  ],
  [
    'https://api.weather.gov/alerts/active/count',
    z.object({
      total: count,
      land: count,
      marine: count,
      regions: counts,
      areas: counts,
      zones: counts,
    }),
  ],
])

export function validateDelivery(url: string, data: unknown) {
  feeds.get(url)?.parse(data)
}
