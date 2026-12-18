import { legalSettings, updateLegal } from './legal.server'
import { history, orderDetail, reviews } from '../orders/server'
import { Hono } from 'hono'
import { type Site } from '../http/server'
import { recover } from '../calls/server'
import { loadOperatorView } from './lib/view.server'
import { configureFunding, reviewDeposit } from '../deposits/review.server'
import { listDirectory, createSource, createOffer, publishOffer } from '../catalog/server'
import { trialAccess, setAvailability } from '../trials/server'
import { readDiscrepancies, reconciliation } from '../ledger/server'

export const ops = new Hono<Site>()
ops.post('/history', history(true))
ops.get('/orders/:id', orderDetail(true))
ops.post('/reviews', reviews)

ops.get('/', loadOperatorView)
ops.post('/settings', configureFunding)
ops.get('/settings/legal', legalSettings)
ops.post('/settings/legal', updateLegal)
ops.get('/directory/:group', listDirectory)
ops.post('/sources', createSource)
ops.post('/products', createOffer)
ops.get('/trials', trialAccess)
ops.post('/trials', setAvailability)
ops.post('/products/:slug', publishOffer)
ops.post('/payments/:id', reviewDeposit)
ops.post('/reconcile', readDiscrepancies)
ops.get('/reconcile', reconciliation)
ops.post('/recover', async (c) => c.json(await recover(c.env.DB, c.var.member.id)))
