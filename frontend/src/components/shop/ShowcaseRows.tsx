/* «Вітрина» — curated rows above the shop search: each admin-defined section
 * (e.g. «Набори», «Варення та джеми») is a titled, sideways-scrolling row of real
 * product tiles with ‹ › arrows. Hidden/empty sections never arrive from the API. */
import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import ProductCard from './ProductCard'
import { getShowcase, type ShowcaseSection } from '../../lib/shop'

interface Props {
  emojiByCat: Map<string, string>
}

export default function ShowcaseRows({ emojiByCat }: Props) {
  const [sections, setSections] = useState<ShowcaseSection[]>([])

  useEffect(() => {
    getShowcase().then(setSections)
  }, [])

  if (!sections.length) return null
  return (
    <div className="pt-6 space-y-8">
      {sections.map(s => <Row key={s.id} section={s} emojiByCat={emojiByCat} />)}
    </div>
  )
}

function Row({ section, emojiByCat }: { section: ShowcaseSection; emojiByCat: Map<string, string> }) {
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

  const arrow = 'absolute top-1/2 -translate-y-1/2 z-20 w-11 h-11 rounded-full bg-white shadow-md border border-shop-line flex items-center justify-center text-shop-text hover:border-shop-green transition-opacity'

  return (
    <section aria-label={section.title}>
      <h2 className="text-xl md:text-2xl font-bold mb-3">{section.title}</h2>
      <div className="relative">
        <div ref={strip} onScroll={measure}
          className="flex w-fit max-w-full overflow-x-auto snap-x snap-mandatory border-l-2 border-t-2 border-shop-divider [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {section.items.map(p => (
            <div key={p.id} className="snap-start shrink-0 w-[44vw] sm:w-[29vw] md:w-[22vw] xl:w-[17.5vw] max-w-72 flex">
              <div className="w-full flex [&>article]:w-full">
                <ProductCard product={p} emoji={p.category_id ? emojiByCat.get(p.category_id) : undefined} />
              </div>
            </div>
          ))}
        </div>
        <button onClick={() => scroll(-1)} aria-label={`${section.title}: назад`}
          className={`${arrow} -left-3 ${edges.start ? 'opacity-0 pointer-events-none' : 'opacity-100'}`}>
          <ChevronLeft className="w-6 h-6" />
        </button>
        <button onClick={() => scroll(1)} aria-label={`${section.title}: далі`}
          className={`${arrow} -right-3 ${edges.end ? 'opacity-0 pointer-events-none' : 'opacity-100'}`}>
          <ChevronRight className="w-6 h-6" />
        </button>
      </div>
    </section>
  )
}
