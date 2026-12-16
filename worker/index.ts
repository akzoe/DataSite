import {Hono} from 'hono'
const app = new Hono<{Bindings:Env}>()
app.get('/api/health',async c=>c.json({ready:!!(await c.env.DB.prepare("SELECT 1").first())}))
export default {fetch: app.fetch, scheduled:async()=>{}} satisfies ExportedHandler<Env>
