/* "Fly to cart": a small copy of the product photo arcs from the product into
 * the cart button (marked `data-cart-target`), then the button bumps via a
 * `cart:bump` window event. Pure Web Animations API — no dependency.
 * Skipped (bump only) for users who prefer reduced motion. */

export const CART_BUMP_EVENT = 'cart:bump'

const FLY_MS = 750
const END_PX = 36

function bump() {
  window.dispatchEvent(new Event(CART_BUMP_EVENT))
}

/** @param source element to fly from (photo frame); @param photo optional image URL; @param emoji fallback glyph */
export function flyToCart(source: Element | null | undefined, photo?: string | null, emoji = '🫙') {
  const target = document.querySelector('[data-cart-target]')
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  if (!source || !target || reduced) { bump(); return }

  const from = source.getBoundingClientRect()
  const to = target.getBoundingClientRect()
  const size = Math.min(from.width, from.height, 220)          // start as a square up to 220px
  const startX = from.left + from.width / 2 - size / 2
  const startY = from.top + from.height / 2 - size / 2
  const dx = to.left + to.width / 2 - (startX + size / 2)
  const dy = to.top + to.height / 2 - (startY + size / 2)
  const endScale = END_PX / size

  const ghost = document.createElement('div')
  ghost.setAttribute('aria-hidden', 'true')
  Object.assign(ghost.style, {
    position: 'fixed', left: `${startX}px`, top: `${startY}px`, width: `${size}px`, height: `${size}px`,
    zIndex: '200', pointerEvents: 'none', borderRadius: '12px', overflow: 'hidden', background: '#fff',
    boxShadow: '0 8px 24px rgba(0,0,0,0.18)', display: 'flex', alignItems: 'center', justifyContent: 'center',
    fontSize: `${size * 0.55}px`, willChange: 'transform, opacity',
  } satisfies Partial<CSSStyleDeclaration>)
  if (photo) {
    const img = document.createElement('img')
    img.src = photo
    Object.assign(img.style, { width: '100%', height: '100%', objectFit: 'cover' })
    ghost.appendChild(img)
  } else {
    ghost.textContent = emoji
  }
  document.body.appendChild(ghost)

  // Arc: rise a little first, then drop into the cart while shrinking.
  const lift = Math.min(120, Math.abs(dy) * 0.35 + 40)
  const anim = ghost.animate([
    { transform: 'translate(0, 0) scale(1)', opacity: 1, borderRadius: '12px' },
    { transform: `translate(${dx * 0.45}px, ${dy * 0.45 - lift}px) scale(${(1 + endScale) * 0.45})`, opacity: 1, offset: 0.45 },
    { transform: `translate(${dx}px, ${dy}px) scale(${endScale})`, opacity: 0.4, borderRadius: '50%' },
  ], { duration: FLY_MS, easing: 'cubic-bezier(0.45, 0, 0.25, 1)', fill: 'forwards' })

  const done = () => { ghost.remove(); bump() }
  anim.onfinish = done
  anim.oncancel = done
}
