/* Floating «Нагору» button, bottom right; appears after scrolling down a screen. */
import { useEffect, useState } from 'react'
import { ArrowUp } from 'lucide-react'

export default function BackToTop() {
  const [shown, setShown] = useState(false)

  useEffect(() => {
    const onScroll = () => setShown(window.scrollY > window.innerHeight)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  return (
    <button
      onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
      aria-label="Нагору"
      title="Нагору"
      className={`fixed z-40 bottom-6 right-6 w-14 h-14 rounded-full bg-white border border-shop-line shadow-lg flex items-center justify-center text-shop-green hover:border-shop-green transition-all duration-300 ${
        shown ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4 pointer-events-none'
      }`}
    >
      <ArrowUp className="w-6 h-6" />
    </button>
  )
}
