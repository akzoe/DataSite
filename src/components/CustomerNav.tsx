import { accountGroups } from '@/packages/navigation/index'
import { Activity, CircleUser, CreditCard, LayoutGrid } from 'lucide-react'

const icons = [LayoutGrid, Activity, CreditCard, CircleUser]
export function CustomerNav({ path }: { path: string }) {
  return (
    <nav aria-label="Dashboard sections" className="min-w-0">
      <select
        className="w-full lg:hidden"
        aria-label="Go to dashboard page"
        value={path}
        onChange={(e) => {
          location.hash = e.target.value
        }}
      >
        {accountGroups.map((group) => (
          <optgroup label={group.name} key={group.name}>
            {group.links.map((link) => (
              <option key={link.path} value={link.path}>
                {link.label}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
      <div className="hidden lg:sticky lg:top-5 lg:grid lg:max-h-[calc(100dvh-2.5rem)] lg:gap-5 lg:overflow-y-auto lg:border-r lg:pr-5">
        {accountGroups.map((group, i) => {
          const Icon = icons[i]
          return (
            <section key={group.name}>
              <h2 className="mb-1 flex items-center gap-2 px-3 text-xs font-medium text-muted">
                <Icon aria-hidden className="size-4" />
                {group.name}
              </h2>
              {group.links.map((link) => (
                <a
                  key={link.path}
                  href={'/#' + link.path}
                  aria-current={link.path === path ? 'page' : undefined}
                  className="block rounded-md py-1.5 pr-2 pl-9 text-sm hover:bg-subtle aria-[current=page]:bg-subtle aria-[current=page]:font-medium"
                >
                  {link.label}
                </a>
              ))}
            </section>
          )
        })}
      </div>
    </nav>
  )
}
