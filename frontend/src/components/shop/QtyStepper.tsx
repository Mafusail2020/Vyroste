/* Rozetka-style quantity control: green −/+ buttons around a bordered number field. */
import { Minus, Plus } from 'lucide-react'
import { MAX_QTY } from '../../contexts/CartContext'

interface Props {
  value: number
  onChange: (n: number) => void
  size?: 'md' | 'lg'
  /** When set, «−» at quantity 1 calls this (e.g. remove from cart) instead of being disabled. */
  onRemove?: () => void
}

export default function QtyStepper({ value, onChange, size = 'md', onRemove }: Props) {
  const btn = size === 'lg' ? 'w-12 h-12' : 'w-10 h-12'
  const box = size === 'lg' ? 'w-16 h-12 text-lg' : 'w-14 h-12 text-base'
  return (
    <div className="inline-flex items-center gap-1">
      <button type="button" onClick={() => (value <= 1 && onRemove ? onRemove() : onChange(value - 1))}
        disabled={value <= 1 && !onRemove}
        aria-label={value <= 1 && onRemove ? 'Прибрати з кошика' : 'Менше'} className={`${btn} flex items-center justify-center rounded-lg text-shop-green hover:bg-shop-green/10 disabled:text-shop-line disabled:hover:bg-transparent`}>
        <Minus className="w-5 h-5" />
      </button>
      <input
        type="number" inputMode="numeric" min={1} max={MAX_QTY} value={value} aria-label="Кількість"
        onChange={e => {
          const n = parseInt(e.target.value, 10)
          if (Number.isFinite(n)) onChange(Math.max(1, Math.min(MAX_QTY, n)))
        }}
        className={`${box} text-center rounded-lg border border-shop-line text-shop-text outline-none focus:border-shop-green [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none`}
      />
      <button type="button" onClick={() => onChange(value + 1)} disabled={value >= MAX_QTY}
        aria-label="Більше" className={`${btn} flex items-center justify-center rounded-lg text-shop-green hover:bg-shop-green/10 disabled:text-shop-line disabled:hover:bg-transparent`}>
        <Plus className="w-5 h-5" />
      </button>
    </div>
  )
}
