import {
  cloneElement,
  isValidElement,
  useId,
  useRef,
  useState,
  type ReactNode,
  type FormEvent,
  type ComponentProps,
} from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { Check, Copy, X, AlertCircle, Inbox, Download } from 'lucide-react'
import { stateName, ui } from '@/packages/presentation/index'
import { describe } from '@/packages/http/client'

export function Modal({
  title,
  description,
  children,
  onClose,
  wide = false,
  confirm = false,
  locked = false,
}: {
  title: string
  description: string
  children: ReactNode
  onClose: () => void
  wide?: boolean
  confirm?: boolean
  locked?: boolean
}) {
  const from = useRef(document.activeElement)
  const cancel = useRef<HTMLButtonElement>(null)
  return (
    <Dialog.Root
      open
      onOpenChange={(v) => {
        if (!v && !locked) onClose()
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/50" />
        <Dialog.Content
          role={confirm ? 'alertdialog' : 'dialog'}
          onOpenAutoFocus={(e) => {
            if (confirm) {
              e.preventDefault()
              cancel.current?.focus()
            }
          }}
          onCloseAutoFocus={(e) => {
            if (from.current instanceof HTMLElement) {
              e.preventDefault()
              from.current.focus()
            }
          }}
          onInteractOutside={(e) => {
            if (confirm || locked) e.preventDefault()
          }}
          onEscapeKeyDown={(e) => {
            if (locked) e.preventDefault()
          }}
          className={
            'fixed left-1/2 top-1/2 z-50 max-h-[90dvh] w-[calc(100%-2rem)] -translate-1/2 overflow-y-auto rounded-lg border bg-canvas p-6 sm:p-8 ' +
            (wide ? 'max-w-2xl' : 'max-w-md')
          }
        >
          <Dialog.Title className="pr-7 text-xl font-medium">{title}</Dialog.Title>
          <Dialog.Description className="mt-2 mb-5 text-sm leading-6 text-muted">
            {description}
          </Dialog.Description>
          {!locked && (
            <Dialog.Close
              ref={cancel}
              aria-label={ui('Close', '关闭')}
              className="btn btn-ghost btn-icon absolute right-4 top-4"
            >
              <X />
            </Dialog.Close>
          )}
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
export function Feedback({ error }: { error: string }) {
  return error ? (
    <p role="alert" className="flex items-start gap-2 rounded-lg bg-error p-3 text-sm text-error">
      <AlertCircle className="mt-0.5 size-4 shrink-0" />
      {error}
    </p>
  ) : null
}
export function Form({
  children,
  submit,
  caption,
  disabled = false,
  destructive = false,
  secondary,
  className,
}: {
  children?: ReactNode
  submit: (form: FormData) => Promise<unknown>
  caption: string
  disabled?: boolean
  destructive?: boolean
  secondary?: ReactNode
  className?: string
}) {
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false)
  const sending = useRef(false)
  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (sending.current || disabled) return
    const form = new FormData(e.currentTarget)
    sending.current = true
    setBusy(true)
    setError('')
    try {
      await submit(form)
    } catch (e) {
      setError(describe(e))
    } finally {
      setBusy(false)
      sending.current = false
    }
  }
  return (
    <form className={className} onSubmit={send} aria-busy={busy}>
      <fieldset disabled={busy} className="min-w-0 space-y-4">
        {children}
        <Feedback error={error} />
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={disabled}
            className={destructive ? 'btn btn-danger' : 'btn btn-primary'}
          >
            {busy ? ui('Processing…', '正在处理…') : caption}
          </button>
          {secondary}
        </div>
      </fieldset>
    </form>
  )
}

export function Field({
  title,
  hint,
  children,
  ...props
}: ComponentProps<'input'> & { title: string; hint?: string; children?: ReactNode }) {
  const id = useId()
  return (
    <div className="space-y-2">
      <label className="block text-sm leading-none font-medium select-none" htmlFor={id}>
        {title}
      </label>
      {isValidElement<{ id: string; 'aria-describedby'?: string }>(children) ? (
        cloneElement(children, { id, 'aria-describedby': hint ? id + '-hint' : undefined })
      ) : (
        <input
          className="input"
          id={id}
          aria-describedby={hint ? id + '-hint' : undefined}
          required
          {...props}
        />
      )}
      {hint && (
        <div id={id + '-hint'} className="text-xs leading-5 text-muted">
          {hint}
        </div>
      )}
    </div>
  )
}
export function Money({
  title = ui('Amount', '金额'),
  name = 'amount',
  placeholder = '0.00',
}: {
  title?: string
  name?: string
  placeholder?: string
}) {
  return (
    <Field
      name={name}
      title={title}
      inputMode="decimal"
      placeholder={placeholder}
      maxLength={9}
      autoComplete="off"
    />
  )
}
export function CopyValue({ value, label = ui('Copy', '复制') }: { value: string; label?: string }) {
  const [state, set] = useState('')
  return (
    <button
      className="btn btn-outline btn-sm"
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value)
          set('copied')
        } catch {
          set('manual')
        }
        setTimeout(() => set(''), 2200)
      }}
    >
      {state === 'copied' ? <Check /> : <Copy />}
      <span aria-live="polite">
        {state === 'copied' ? ui('Copied', '已复制') : state ? ui('Copy manually', '请手动复制') : label}
      </span>
    </button>
  )
}
export function Secret({
  value,
  onDone,
  account,
  onCancel,
}: {
  value: string
  onDone: () => void | Promise<void>
  account?: string
  onCancel?: () => void
}) {
  const kind = account ? ui('sign-in key', '登录密钥') : ui('API key', 'API 密钥')
  return (
    <Modal
      title={ui('Save your ', '保存') + kind}
      description={ui(
        (account ? 'Use this key with your email to sign in. ' : 'Use this key to call APIs. ') +
          'You will only see this key once. Save it in your password manager.',
        (account ? '登录时需同时填写注册邮箱和这把密钥。' : '用于调用接口。') +
          '密钥只显示一次，请存入密码管理器。',
      )}
      onClose={onDone}
      locked
    >
      {account && <p className="mb-3 break-all text-sm">{account}</p>}
      <code
        className="block select-all rounded-lg bg-subtle p-4 text-sm break-all"
        data-testid="one-time-key"
      >
        {value}
      </code>
      <div className="my-4 flex flex-wrap gap-2">
        <CopyValue value={value} label={ui('Copy ', '复制') + kind} />
        <button
          className="btn btn-outline btn-sm"
          type="button"
          onClick={() => {
            const a = document.createElement('a')
            const file = URL.createObjectURL(
              new Blob([location.origin + '\n' + (account ? account + '\n' : '') + value + '\n'], {
                type: 'text/plain',
              }),
            )
            a.href = file
            a.download = 'datasite-' + (account ? 'login' : 'api-key') + '.txt'
            a.click()
            setTimeout(() => URL.revokeObjectURL(file), 1000)
          }}
        >
          <Download />
          {ui('Download', '下载')}
        </button>
      </div>
      {account ? (
        <Form
          caption={ui('I saved my key. Create account', '我已保存，创建账号')}
          submit={async () => onDone()}
          secondary={
            <button type="button" className="btn btn-outline" onClick={onCancel}>
              {ui('Close', '关闭')}
            </button>
          }
        >
          <p className="text-sm text-muted">
            {ui(
              'If you lose your connection after submitting, try signing in with the key you saved.',
              '若提交后连接中断，请先用已保存的登录密钥尝试登录。',
            )}
          </p>
        </Form>
      ) : (
        <button className="btn btn-primary w-full" onClick={onDone}>
          {ui('I saved my key', '我已保存')}
        </button>
      )}
    </Modal>
  )
}
export function Table({ head, children }: { head: string[]; children: ReactNode }) {
  return (
    <div className="max-w-full overflow-auto">
      <table>
        <thead>
          <tr>
            {head.map((h) => (
              <th key={h} scope="col">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  )
}
export function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-4 py-8 text-center text-sm text-muted">
      <Inbox className="size-6 text-muted" />
      {children}
    </div>
  )
}
export function State({ state }: { state: string }) {
  return (
    <span
      className={
        'rounded-md px-2 py-1 text-xs font-medium ' +
        (['approved', 'succeeded', 'credit'].includes(state)
          ? 'bg-success text-success'
          : ['pending', 'reserved', 'hold'].includes(state)
            ? 'bg-warning text-warning'
            : 'bg-subtle text-ink')
      }
    >
      {stateName(state)}
    </span>
  )
}
export function Title({ title, text, action }: { title: string; text?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
      <div>
        <h1 className="vbg-custom-title">{title}</h1>
        {text && <div className="mt-2 text-sm leading-6 text-muted">{text}</div>}
      </div>
      {action}
    </div>
  )
}
export function Panel({
  title,
  action,
  children,
}: {
  title: string
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <section className="min-w-0 rounded-lg border">
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
        <h2 className="text-base font-medium">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  )
}
