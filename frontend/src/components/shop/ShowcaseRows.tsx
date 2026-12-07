/* «Вітрина» — curated rows above the shop search: each admin-defined section
 * (e.g. «Набори», «Варення та джеми») is a titled, sideways-scrolling row of real
 * product tiles with ‹ › arrows. Hidden/empty sections never arrive from the API.
 *
 * Accordion: only one row is open (the first by default). Hovering another row's
 * title (or tapping it on touch screens) collapses the open one and slides the new
 * one down. Hover uses real mouse movement + a short intent delay, and is ignored
 * while a switch animates, so rows shifting under a still cursor can't cascade. */
import { useEffect, useRef, useState } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'
import ProductCard from './ProductCard'
import { getShowcase, type ShowcaseSection } from '../../lib/shop'

const ANIM_MS = 500
const INTENT_MS = 120

interface Props {
  emojiByCat: Map<string, string>
}

export default function ShowcaseRows({ emojiByCat }: Props) {
  const [sections, setSections] = useState<ShowcaseSection[]>([])
  const [openIdx, setOpenIdx] = useState(0)
  const locked = useRef(false)          // true while a switch animates
  const intent = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const unlock = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  useEffect(() => {
    getShowcase().then(setSections)
    return () => { clearTimeout(intent.current); clearTimeout(unlock.current) }
  }, [])

  function open(i: number) {
    if (i === openIdx) return
    locked.current = true
    clearTimeout(unlock.current)
    unlock.current = setTimeout(() => { locked.current = false }, ANIM_MS)
    setOpenIdx(i)
  }

  function hoverIntent(i: number) {
    if (i === openIdx || locked.current) return
    clearTimeout(intent.current)
    intent.current = setTimeout(() => { if (!locked.current) open(i) }, INTENT_MS)
  }

  if (!sections.length) return null
  return (
    <div className="pt-4" onMouseLeave={() => clearTimeout(intent.current)}>
      {sections.map((s, i) => (
        <Row key={s.id} section={s} emojiByCat={emojiByCat} isOpen={i === openIdx}
          onHover={() => hoverIntent(i)} onLeave={() => clearTimeout(intent.current)} onTap={() => open(i)} />
      ))}
    </div>
  )
}

function Row({ section, emojiByCat, isOpen, onHover, onLeave, onTap }: {
  section: ShowcaseSection
  emojiByCat: Map<string, string>
  isOpen: boolean
  onHover: () => void
  onLeave: () => void
  onTap: () => void
}) {
  const strip = useRef<HTMLDivElement>(null)
  const [edges, setEdges] = useState({ start: true, end: false })

  function measure() {
    const el = strip.current
    if (!el) return
    setEdges({ start: el.scrollLeft <= 2, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 2 })
  }

  useEffect(() => {
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [])

  function scroll(dir: -1 | 1) {
    const el = strip.current
    if (el) el.scrollBy({ left: dir * el.clientWidth * 0.85, behavior: 'smooth' })
  }

  const arrow = 'absolute top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full bg-white shadow-md border border-shop-line flex items-center justify-center text-shop-text hover:border-shop-green transition-opacity'
  const count = section.items.length

  return (
    <section aria-label={section.title} className="border-b border-shop-line last:border-b-0">
      <button type="button" onClick={onTap} onMouseMove={onHover} onMouseLeave={onLeave} aria-expanded={isOpen}
        className={`w-full flex items-center gap-2.5 py-1.5 text-left rounded-md outline-none focus-visible:ring-2 focus-visible:ring-shop-green/40 ${isOpen ? 'cursor-default' : 'cursor-pointer group'}`}>
        <h2 className={`text-sm font-bold transition-colors ${isOpen ? '' : 'text-shop-muted group-hover:text-shop-text'}`}>{section.title}</h2>
        {!isOpen && <span className="text-xs text-shop-muted">{count} {count === 1 ? 'товар' : count < 5 ? 'товари' : 'товарів'}</span>}
        <ChevronDown className={`ml-auto w-4 h-4 text-shop-muted transition-transform duration-500 ${isOpen ? 'rotate-180' : ''}`} />
      </button>

      {/* Height animates via grid rows 0fr ↔ 1fr; content fades with it. */}
      <div className={`grid transition-[grid-template-rows,opacity] duration-500 ease-in-out ${isOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'}`}
        inert={!isOpen}>
        <div className="min-h-0 overflow-hidden">
          <div className="relative pb-3">
            <div ref={strip} onScroll={measure}
              className="flex w-fit max-w-full overflow-x-auto snap-x snap-mandatory border-l-2 border-t-2 border-shop-divider [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {section.items.map(p => (
                <div key={p.id} className="snap-start shrink-0 w-[150px] sm:w-[160px] flex">
                  <div className="w-full flex [&>article]:w-full">
                    <ProductCard mini product={p} emoji={p.category_id ? emojiByCat.get(p.category_id) : undefined} />
                  </div>
                </div>
              ))}
            </div>
            <button onClick={() => scroll(-1)} aria-label={`${section.title}: назад`}
              className={`${arrow} left-1 ${edges.start ? 'opacity-0 pointer-events-none' : 'opacity-100'}`}>
              <ChevronLeft className="w-5 h-5" />
            </button>
            <button onClick={() => scroll(1)} aria-label={`${section.title}: далі`}
              className={`${arrow} right-1 ${edges.end ? 'opacity-0 pointer-events-none' : 'opacity-100'}`}>
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>
        </div>
      </div>
    </section>
  )
}
