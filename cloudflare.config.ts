import { bindings, defineConfig, triggers } from 'cf/config'

export default defineConfig({
  worker: {
    name: 'datasite',
    entrypoint: './worker/index.ts',
    compatibilityDate: '2026-12-10',
    compatibilityFlags: ['nodejs_compat'],
    workersDev: true,
    previewUrls: false,
    assets: { notFoundHandling: 'single-page-application', runWorkerFirst: ['/api/*', '/v1/*'] },
    env: {
      DB: bindings.d1({ id: 'c79de75a-93fa-4190-8491-b2798d366f31', name: 'datasite-production' }),
      LIVE_CAPABLE: bindings.text(process.env.DATASITE_WORKERS_PAID === '1' ? 'yes' : 'no'),
      AUTH_SECRET: bindings.secret(),
      DATA_KEY: bindings.secret(),
      BRIGHTDATA_KEY: bindings.secret(),
      BRIGHTDATA_ZONE: bindings.text('serp'),
      BRIGHTDATA_UNLOCKER_ZONE: bindings.text('cli_unlocker'),
      UPSTREAM_HOSTS: bindings.text('earthquake.usgs.gov,api.worldbank.org,api.weather.gov'),
      AUTH_LIMIT: bindings.rateLimit({ namespace: '93625', simple: { limit: 12, period: 60 } }),
      API_LIMIT: bindings.rateLimit({ namespace: '93626', simple: { limit: 120, period: 60 } }),
    },
    observability: {
      enabled: true,
      redactQueryString: true,
      logs: { enabled: true, invocationLogs: false },
      traces: { enabled: true, headSamplingRate: 0.01 },
    },
    triggers: [triggers.scheduled({ schedule: '*/2 * * * *' })],
  },
})
