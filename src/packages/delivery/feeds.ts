import { feedUrls } from './sources.ts'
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

const feeds = {
  earthquakes: z.object({ type: z.literal('FeatureCollection'), features: z.array(quake) }),
  population: z.tuple([
    z.object({}),
    z
      .array(population)
      .length(5)
      .refine((rows) => new Set(rows.map((row) => row.date)).size === 5),
  ]),
  'weather-alerts': z.object({
    total: count,
    land: count,
    marine: count,
    regions: counts,
    areas: counts,
    zones: counts,
  }),
} satisfies Record<keyof typeof feedUrls, z.ZodType>

export function validateDelivery(url: string, data: unknown) {
  const name = identifyFeed(url)
  if (!name) return false
  feeds[name].parse(data)
  return true
}

function identifyFeed(url: string) {
  return (Object.keys(feedUrls) as (keyof typeof feedUrls)[]).find((name) => feedUrls[name] === url)
}
