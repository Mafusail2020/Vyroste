/* Full-width banner photo with the page title in a white box (francis-miot.com
 * style). Without a photo: a cream band with the category emoji. */
import { SHOP_WRAP } from './shopLayout'

interface Props {
  title: string
  image?: string | null
  emoji?: string
}

export default function CategoryHero({ title, image, emoji = '🧺' }: Props) {
  return (
    <section className={`relative h-40 sm:h-56 lg:h-72 overflow-hidden ${image ? 'bg-shop-cream' : 'bg-[#E8F1E9]'}`}>
      {image ? (
        <img src={image} alt="" className="absolute inset-0 w-full h-full object-cover" />
      ) : (
        <span className="absolute right-[8%] top-1/2 -translate-y-1/2 text-[5rem] sm:text-[10rem] opacity-30 select-none" aria-hidden="true">
          {emoji}
        </span>
      )}
      <div className={`${SHOP_WRAP} relative h-full flex items-center`}>
        <h1 className="bg-white/95 px-5 py-3 sm:px-8 sm:py-5 text-2xl sm:text-3xl lg:text-4xl font-bold text-shop-text shadow-sm">
          {title}
        </h1>
      </div>
    </section>
  )
}
