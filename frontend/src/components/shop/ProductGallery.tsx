/* Product photo gallery (Rozetka-style).
 * Inline: framed photo strip that slides between photos (arrows, thumbnails,
 * touch swipe), 1/N counter, magnifier button. Clicking the photo opens a
 * full-screen viewer: same navigation + keyboard (←/→/Esc); clicking the photo
 * there toggles a 2.5× zoom that pans with the pointer. */
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronLeft, ChevronRight, X, ZoomIn } from 'lucide-react'

const ZOOM = 2.5
const SWIPE_PX = 40

interface Props {
  photos: string[]
  title: string
  /** Shown when there are no photos. */
  emoji: string
  dimmed?: boolean
}

export default function ProductGallery({ photos, title, emoji, dimmed = false }: Props) {
  const [idx, setIdx] = useState(0)
  const [viewer, setViewer] = useState(false)
  const n = photos.length
  const go = (d: number) => setIdx(i => (i + d + n) % n)

  if (!n) {
    return (
      <div data-fly-source="gallery" className="relative aspect-square rounded-lg border border-shop-line">
        <span className={`absolute inset-0 flex items-center justify-center text-[10rem] ${dimmed ? 'opacity-40 grayscale' : ''}`} aria-hidden="true">{emoji}</span>
      </div>
    )
  }

  return (
    <div>
      <div data-fly-source="gallery" className="relative aspect-square rounded-lg border border-shop-line overflow-hidden">
        <Strip photos={photos} idx={idx} title={title} dimmed={dimmed} onSwipe={go}
          onClick={() => setViewer(true)} className="cursor-zoom-in" />
        <button onClick={() => setViewer(true)} aria-label="Збільшити фото" title="Збільшити"
          className="absolute right-3 top-3 w-11 h-11 rounded-full bg-gray-100/90 flex items-center justify-center text-shop-text hover:bg-gray-200 transition-colors">
          <ZoomIn className="w-5 h-5" />
        </button>
        {n > 1 && <Arrows onPrev={() => go(-1)} onNext={() => go(1)} />}
        {n > 1 && <Counter idx={idx} n={n} />}
      </div>
      {n > 1 && <Thumbs photos={photos} idx={idx} onPick={setIdx} className="mt-3" />}

      {viewer && <Viewer photos={photos} title={title} idx={idx} setIdx={setIdx} go={go} onClose={() => setViewer(false)} />}
    </div>
  )
}

/* ── Pieces ──────────────────────────────────────────────────────────────── */

function Strip({ photos, idx, title, dimmed = false, onSwipe, onClick, className = '' }: {
  photos: string[]; idx: number; title: string; dimmed?: boolean
  onSwipe: (d: number) => void; onClick?: () => void; className?: string
}) {
  const startX = useRef<number | null>(null)
  return (
    <div
      className={`w-full h-full overflow-hidden ${className}`}
      onClick={onClick}
      onTouchStart={e => { startX.current = e.touches[0].clientX }}
      onTouchEnd={e => {
        if (startX.current == null) return
        const dx = e.changedTouches[0].clientX - startX.current
        startX.current = null
        if (Math.abs(dx) > SWIPE_PX) onSwipe(dx < 0 ? 1 : -1)
      }}
    >
      <div className="flex h-full transition-transform duration-500 ease-in-out" style={{ transform: `translateX(-${idx * 100}%)` }}>
        {photos.map((src, i) => (
          <img key={src} src={src} alt={i === idx ? title : ''} draggable={false}
            className={`w-full h-full shrink-0 object-contain select-none ${dimmed ? 'opacity-50' : ''}`} />
        ))}
      </div>
    </div>
  )
}

function Arrows({ onPrev, onNext, dark = false }: { onPrev: () => void; onNext: () => void; dark?: boolean }) {
  const btn = `absolute top-1/2 -translate-y-1/2 w-11 h-11 rounded-full flex items-center justify-center transition-colors ${
    dark ? 'bg-white/15 text-white hover:bg-white/25' : 'bg-gray-100/90 text-shop-text hover:bg-gray-200'
  }`
  return (
    <>
      <button onClick={e => { e.stopPropagation(); onPrev() }} aria-label="Попереднє фото" className={`${btn} left-3`}>
        <ChevronLeft className="w-6 h-6" />
      </button>
      <button onClick={e => { e.stopPropagation(); onNext() }} aria-label="Наступне фото" className={`${btn} right-3`}>
        <ChevronRight className="w-6 h-6" />
      </button>
    </>
  )
}

function Counter({ idx, n }: { idx: number; n: number }) {
  return (
    <span className="absolute left-3 bottom-3 rounded-full bg-gray-700/85 px-3 py-1 text-sm text-white tabular-nums">
      {idx + 1}/{n}
    </span>
  )
}

function Thumbs({ photos, idx, onPick, className = '', dark = false }: {
  photos: string[]; idx: number; onPick: (i: number) => void; className?: string; dark?: boolean
}) {
  return (
    <div className={`flex gap-2 overflow-x-auto ${className}`}>
      {photos.map((src, i) => (
        <button key={src} onClick={() => onPick(i)} aria-label={`Фото ${i + 1}`} aria-current={i === idx ? 'true' : undefined}
          className={`shrink-0 w-16 h-16 rounded-lg border-2 p-1 transition-colors ${
            i === idx ? 'border-shop-green' : dark ? 'border-white/20 hover:border-white/50' : 'border-shop-line hover:border-shop-muted'
          } ${dark ? 'bg-white' : ''}`}>
          <img src={src} alt="" className="w-full h-full object-contain" />
        </button>
      ))}
    </div>
  )
}

/* ── Full-screen viewer with click-to-zoom ───────────────────────────────── */

function Viewer({ photos, title, idx, setIdx, go, onClose }: {
  photos: string[]; title: string; idx: number
  setIdx: (i: number) => void; go: (d: number) => void; onClose: () => void
}) {
  const n = photos.length
  const [zoomed, setZoomed] = useState(false)
  const [origin, setOrigin] = useState('50% 50%')
  // Leaving zoom whenever the photo changes.
  const [zoomFor, setZoomFor] = useState(idx)
  if (zoomFor !== idx) { setZoomFor(idx); setZoomed(false) }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      else if (e.key === 'ArrowLeft' && n > 1) go(-1)
      else if (e.key === 'ArrowRight' && n > 1) go(1)
    }
    window.addEventListener('keydown', onKey)
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = prevOverflow
    }
  }, [go, n, onClose])

  function pointAt(clientX: number, clientY: number, el: HTMLElement) {
    const r = el.getBoundingClientRect()
    const x = Math.min(100, Math.max(0, ((clientX - r.left) / r.width) * 100))
    const y = Math.min(100, Math.max(0, ((clientY - r.top) / r.height) * 100))
    setOrigin(`${x}% ${y}%`)
  }

  return createPortal(
    <div className="fixed inset-0 z-[100] bg-black/90 flex flex-col" role="dialog" aria-modal="true" aria-label={`Фото: ${title}`}>
      <div className="flex items-center justify-between px-4 py-3 text-white">
        <span className="text-base truncate pr-4">{title}</span>
        <div className="flex items-center gap-4">
          {n > 1 && <span className="text-sm tabular-nums text-white/70">{idx + 1}/{n}</span>}
          <button onClick={onClose} aria-label="Закрити" className="w-11 h-11 rounded-full flex items-center justify-center hover:bg-white/15">
            <X className="w-7 h-7" />
          </button>
        </div>
      </div>

      <div className="relative flex-1 min-h-0 mx-4 md:mx-16 overflow-hidden"
        onClick={e => { if (e.target === e.currentTarget) onClose() }}>
        <div className="w-full h-full overflow-hidden">
          <div className="flex h-full transition-transform duration-500 ease-in-out" style={{ transform: `translateX(-${idx * 100}%)` }}>
            {photos.map((src, i) => (
              <div key={src} className="w-full h-full shrink-0 flex items-center justify-center overflow-hidden">
                <img
                  src={src} alt={i === idx ? title : ''} draggable={false}
                  onClick={e => {
                    e.stopPropagation()
                    if (!zoomed) pointAt(e.clientX, e.clientY, e.currentTarget)
                    setZoomed(z => !z)
                  }}
                  onMouseMove={e => { if (zoomed && i === idx) pointAt(e.clientX, e.clientY, e.currentTarget) }}
                  style={i === idx ? { transform: zoomed ? `scale(${ZOOM})` : 'none', transformOrigin: origin } : undefined}
                  className={`max-w-full max-h-full object-contain select-none transition-transform duration-200 ${
                    zoomed && i === idx ? 'cursor-zoom-out' : 'cursor-zoom-in'
                  }`}
                />
              </div>
            ))}
          </div>
        </div>
        {n > 1 && !zoomed && <Arrows onPrev={() => go(-1)} onNext={() => go(1)} dark />}
      </div>

      <div className="px-4 py-4 flex justify-center">
        {n > 1
          ? <Thumbs photos={photos} idx={idx} onPick={setIdx} dark />
          : <span className="text-sm text-white/60">Натисніть на фото, щоб збільшити</span>}
      </div>
    </div>,
    document.body,
  )
}
