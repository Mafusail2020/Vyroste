/* «Смак» — optional 1..5 taste scales shown as 5 emoji (filled = level,
 * faded = rest). Read-only on the product page; editable in the admin form
 * (click an emoji to set the level, click the same one again to clear). */
import { TASTES, type Taste, type TasteKey } from '../../lib/shopTypes'

interface Props {
  taste: Taste
  /** When given, the scales become clickable. */
  onChange?: (key: TasteKey, value: number | undefined) => void
}

export default function TasteProfile({ taste, onChange }: Props) {
  const rows = onChange ? TASTES : TASTES.filter(t => taste[t.key])
  if (!rows.length) return null

  return (
    <dl className="space-y-2.5">
      {rows.map(({ key, label, emoji }) => {
        const level = taste[key] ?? 0
        return (
          <div key={key} className="flex items-center gap-4">
            <dt className="w-32 shrink-0 text-base">{label}</dt>
            <dd className="flex gap-1" aria-label={`${label}: ${level ? `${level} з 5` : 'не вказано'}`}>
              {[1, 2, 3, 4, 5].map(n => {
                const on = n <= level
                const glyph = (
                  <span className={`text-2xl leading-none transition-all ${on ? '' : 'opacity-20 grayscale'}`} aria-hidden="true">
                    {emoji}
                  </span>
                )
                return onChange ? (
                  <button key={n} type="button" title={`${n} з 5`}
                    onClick={() => onChange(key, level === n ? undefined : n)}
                    className="p-0.5 rounded hover:scale-110 transition-transform">
                    {glyph}
                  </button>
                ) : <span key={n}>{glyph}</span>
              })}
            </dd>
          </div>
        )
      })}
    </dl>
  )
}
