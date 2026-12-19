import { answerOffer, answers, type Answer, type Saved } from '@/packages/demand/client'
import { useState } from 'react'
import { Feedback } from '@/components/shared'
import { describe } from '@/packages/http/client'

export function TrialFeedback({ account, directory = false }: { account: string; directory?: boolean }) {
  const [saved, setSaved] = useState<Saved | null>(null)
  const [choice, choose] = useState<Answer | null>(null)
  const [busy, setBusy] = useState(false)
  const [notice, tell] = useState('')
  const [error, warn] = useState('')
  async function send(value?: Answer | null) {
    if (busy) return
    setBusy(true)
    warn('')
    tell('')
    try {
      const result = await answerOffer(account, directory, saved, value)
      setSaved(result)
      choose(result.choice)
      if (value !== undefined) tell(value === null ? 'Answer withdrawn.' : 'Answer saved.')
    } catch (e) {
      warn(describe(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="space-y-3 rounded-lg border bg-canvas p-5 text-sm leading-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-medium">
            {directory ? 'Search and scraping · Pricing survey' : 'Public data · Pricing survey'}
          </h2>
          <p className="text-muted">
            This survey is optional. We record when you first open it and your latest answer. You can
            change or withdraw your answer while the survey is open.
          </p>
        </div>
        <button
          className="btn btn-outline"
          type="button"
          aria-expanded={!!saved}
          disabled={busy}
          onClick={() => {
            if (saved) {
              setSaved(null)
              tell('')
              warn('')
            } else void send()
          }}
        >
          {saved
            ? 'Close survey'
            : directory
              ? 'Open search and scraping survey'
              : 'Open pricing survey'}
        </button>
      </div>
      {saved && (
        <form
          className="space-y-3 border-t pt-4"
          onSubmit={(e) => {
            e.preventDefault()
            if (choice) void send(choice)
          }}
        >
          {!directory && (
            <p>
              You can use all three official APIs directly for free. DataSite lets you use one API key
              for all three, checks the data format, and lets you retrieve results for 24 hours and
              review your charges.
            </p>
          )}
          <fieldset className="grid gap-2" disabled={busy}>
            <legend className="mb-2 font-medium">
              {directory
                ? 'Would you use DataSite for search and scraping at $0.005 per successful call ($5 per 1,000 calls) beyond a monthly membership?'
                : 'Would you use DataSite at $0.01 per successful call ($10 per 1,000 calls)?'}
            </legend>
            {Object.entries(answers).map(([id, text]) => (
              <label key={id} className="flex cursor-pointer items-start gap-2">
                <input
                  className="mt-1.5 accent-current"
                  type="radio"
                  name="choice"
                  value={id}
                  required
                  checked={id === choice}
                  onChange={() => {
                    choose(id as Answer)
                    tell('')
                  }}
                />
                {directory && id === 'direct' ? 'I would use another data source' : text}
              </label>
            ))}
          </fieldset>

          <div className="flex flex-wrap items-center gap-3">
            <button
              className="btn btn-primary"
              type="submit"
              disabled={busy || !choice || choice === saved.choice}
            >
              Save answer
            </button>
            {saved.choice && (
              <button
                className="btn btn-outline"
                type="button"
                disabled={busy}
                onClick={() => void send(null)}
              >
                Withdraw answer
              </button>
            )}
          </div>
        </form>
      )}
      {notice && (
        <p role="status" className="text-ink">
          {notice}
        </p>
      )}
      <Feedback error={error} />
    </section>
  )
}
