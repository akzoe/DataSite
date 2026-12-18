import { z } from 'zod'
import { maxUnits, currencies } from './index'
export const money = z.number().int().min(1).max(maxUnits)
export const fiat = z.enum(currencies)
export const currency = z.union([z.literal('TST'), fiat])
