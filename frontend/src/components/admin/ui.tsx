/* Admin console building blocks («paper» palette, see `.adm-*` in index.css).
 * Layout follows the shop page: a sticky left sidebar + content on the right;
 * on narrow screens the sidebar becomes a horizontal tab strip. */
import type { ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'

export type AdminTab =
  | 'nurseries' | 'reviews' | 'admins' | 'blog' | 'newsletter'
  | 'shop_products' | 'shop_orders' | 'shop_showcase' | 'shop_categories'

type NavItem = { key: AdminTab | 'knowledge'; label: string }

const NAV: { label: string; items: NavItem[] }[] = [
  { label: 'Модерація', items: [
    { key: 'nurseries', label: 'Розсадники' },
    { key: 'reviews', label: 'Відгуки' },
  ] },
  { label: 'Контент', items: [
    { key: 'blog', label: 'Блог' },
    { key: 'knowledge', label: 'База знань' },
    { key: 'newsletter', label: 'Розсилка' },
  ] },
  { label: 'Магазин', items: [
    { key: 'shop_products', label: 'Товари' },
    { key: 'shop_orders', label: 'Замовлення' },
    { key: 'shop_showcase', label: 'Вітрина' },
    { key: 'shop_categories', label: 'Категорії' },
  ] },
  { label: 'Доступ', items: [
    { key: 'admins', label: 'Адміни' },
  ] },
]

/** Sticky header of the site layout is 96px + 1px border. */
const TOP = 'top-[97px]'

export function AdminShell({ active, counts = {}, onSelect, children }: {
  active: AdminTab | 'knowledge'
  /** Shown next to a nav item when > 0 (things waiting for the admin). */
  counts?: Partial<Record<AdminTab, number>>
  /** Switch tabs in place; without it, tabs navigate to /admin. */
  onSelect?: (tab: AdminTab) => void
  children: ReactNode
}) {
  const navigate = useNavigate()

  function go(key: AdminTab | 'knowledge') {
    if (key === 'knowledge') { navigate('/admin/knowledge'); return }
    if (onSelect) onSelect(key)
    else navigate('/admin', { state: { tab: key } })
  }

  const all = NAV.flatMap(g => g.items)

  return (
    <div className="adm min-h-[calc(100vh-97px)] lg:flex lg:items-start">
      {/* Sidebar (desktop) */}
      <aside className={`hidden lg:flex flex-col w-64 shrink-0 sticky ${TOP} h-[calc(100vh-97px)] overflow-y-auto border-r border-adm-line bg-adm-surface`}>
        <div className="px-6 pt-7 pb-5 border-b border-adm-line">
          <p className="adm-eyebrow">Виросте</p>
          <p className="mt-1 text-lg font-bold text-adm-heading leading-tight">Адміністрування</p>
        </div>
        <nav aria-label="Розділи адмінки" className="py-2">
          {NAV.map(g => (
            <div key={g.label} className="pt-4">
              <p className="adm-eyebrow px-6 pb-1.5">{g.label}</p>
              {g.items.map(item => {
                const on = item.key === active
                const n = item.key === 'knowledge' ? 0 : counts[item.key] ?? 0
                return (
                  <button key={item.key} type="button" onClick={() => go(item.key)}
                    aria-current={on ? 'page' : undefined}
                    className={`w-full h-10 px-6 flex items-center justify-between gap-3 text-left text-sm transition-colors
                      ${on
                        ? 'bg-adm-tint text-adm-heading font-semibold shadow-[inset_3px_0_0_var(--color-adm-ink)]'
                        : 'text-adm-muted hover:text-adm-ink hover:bg-adm-paper'}`}>
                    {item.label}
                    {n > 0 && <span className="tnum text-xs font-semibold text-adm-ink">{n}</span>}
                  </button>
                )
              })}
            </div>
          ))}
        </nav>
        <div className="mt-auto px-6 py-5 border-t border-adm-line">
          <Link to="/dashboard" className="text-xs text-adm-muted hover:text-adm-ink">← До сайту</Link>
        </div>
      </aside>

      {/* Tab strip (mobile / tablet) */}
      <nav aria-label="Розділи адмінки"
        className={`lg:hidden sticky ${TOP} z-30 flex overflow-x-auto bg-adm-surface border-b border-adm-line px-3`}>
        {all.map(item => {
          const on = item.key === active
          const n = item.key === 'knowledge' ? 0 : counts[item.key] ?? 0
          return (
            <button key={item.key} type="button" onClick={() => go(item.key)}
              aria-current={on ? 'page' : undefined}
              className={`shrink-0 h-12 px-3 flex items-center gap-1.5 text-[13px] font-semibold border-b-2 transition-colors
                ${on ? 'border-adm-ink text-adm-heading' : 'border-transparent text-adm-muted hover:text-adm-ink'}`}>
              {item.label}
              {n > 0 && <span className="tnum text-xs">{n}</span>}
            </button>
          )
        })}
      </nav>

      <main className="flex-1 min-w-0 px-5 sm:px-8 lg:px-10 pt-7 pb-20">
        <div className="max-w-6xl">{children}</div>
      </main>
    </div>
  )
}

/** Page title row: 28px title + caption on the left, actions on the right. */
export function PageHead({ title, caption, actions }: {
  title: ReactNode
  caption?: ReactNode
  actions?: ReactNode
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4 pb-6">
      <div className="min-w-0">
        <h1 className="adm-h1">{title}</h1>
        {caption && <p className="mt-2 max-w-2xl text-sm text-adm-muted">{caption}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  )
}

/** A rule, then the bold title (+ aside), then the content. */
export function Section({ title, aside, className = '', children }: {
  title?: ReactNode
  aside?: ReactNode
  className?: string
  children?: ReactNode
}) {
  return (
    <section className={`adm-section ${className}`}>
      {(title || aside) && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          {title && <h2 className="adm-h2">{title}</h2>}
          {aside}
        </div>
      )}
      {children}
    </section>
  )
}

/** Big number with a caption next to it. */
export function Stat({ value, children }: { value: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-center gap-3">
      <span className="tnum text-[28px] font-bold leading-none text-adm-heading">{value}</span>
      <span className="text-sm text-adm-muted leading-snug">{children}</span>
    </div>
  )
}

/** Nothing to show: a plain hatched box with one line and an optional action. */
export function Empty({ title, hint, action }: { title: ReactNode; hint?: ReactNode; action?: ReactNode }) {
  return (
    <div className="adm-note adm-hatch py-12 text-center">
      <p className="text-base font-semibold text-adm-heading">{title}</p>
      {hint && <p className="mt-1 text-sm text-adm-muted">{hint}</p>}
      {action && <div className="mt-5 flex justify-center gap-2">{action}</div>}
    </div>
  )
}

export function Spinner({ className = 'w-4 h-4' }: { className?: string }) {
  return <span aria-hidden="true" className={`inline-block shrink-0 border-2 border-current border-t-transparent rounded-full animate-spin ${className}`} />
}

/** Placeholder rows while a list loads. */
export function SkeletonRows({ n = 3, h = 'h-20' }: { n?: number; h?: string }) {
  return (
    <div className="adm-list" aria-hidden="true">
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="py-4"><div className={`adm-skel animate-pulse ${h}`} /></div>
      ))}
    </div>
  )
}

/** Inline «are you sure?» with Так / Ні. */
export function Confirm({ question, yes = 'Так', no = 'Ні', onYes, onNo, busy }: {
  question: ReactNode
  yes?: string
  no?: string
  onYes: () => void
  onNo: () => void
  busy?: boolean
}) {
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <span className="text-sm font-semibold text-adm-red">{question}</span>
      <button type="button" onClick={onYes} disabled={busy} className="adm-btn adm-btn-sm adm-btn-danger-solid">
        {busy && <Spinner className="w-3.5 h-3.5" />}{yes}
      </button>
      <button type="button" onClick={onNo} disabled={busy} className="adm-btn adm-btn-sm adm-btn-quiet">{no}</button>
    </span>
  )
}

/** On/off switch as a flat bordered button with a dot. */
export function Toggle({ on, onClick, disabled, onLabel, offLabel }: {
  on: boolean
  onClick: () => void
  disabled?: boolean
  onLabel: string
  offLabel: string
}) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={onClick} disabled={disabled}
      className={`adm-btn adm-btn-sm ${on ? 'adm-btn-ghost' : 'adm-btn-quiet text-adm-muted'}`}>
      <span className={`adm-dot ${on ? '' : 'adm-dot-hollow'}`} />
      {on ? onLabel : offLabel}
    </button>
  )
}

/** Centered «admin only» / loading states for the admin routes. */
export function AdminGate({ loading }: { loading: boolean }) {
  if (loading) return (
    <div className="adm min-h-[calc(100vh-97px)] flex items-center justify-center text-adm-ink">
      <Spinner className="w-7 h-7" />
    </div>
  )
  return (
    <div className="adm min-h-[calc(100vh-97px)] flex items-center justify-center px-6">
      <div className="max-w-md w-full adm-note p-8">
        <p className="adm-eyebrow">403</p>
        <h1 className="adm-h1 mt-2">Доступ заборонено</h1>
        <p className="mt-3 text-sm text-adm-muted">Ця сторінка доступна лише адміністраторам.</p>
        <Link to="/dashboard" className="adm-btn adm-btn-ghost mt-6">← До дашборду</Link>
      </div>
    </div>
  )
}
