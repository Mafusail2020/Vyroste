/* Large −/+ quantity control — big tap targets for less confident users. */
import { Minus, Plus } from 'lucide-react'
import { MAX_QTY } from '../../contexts/CartContext'

interface Props {
  value: number
  onChange: (n: number) => void
  size?: 'md' | 'lg'
}

export default function QtyStepper({ value, onChange, size = 'md' }: Props) {
  const btn = size === 'lg' ? 'w-12 h-12' : 'w-10 h-10'
  const box = size === 'lg' ? 'w-14 h-12 text-lg' : 'w-12 h-10 text-base'
  return (
    <div className="inline-flex items-center rounded-xl border-2 border-gray-200 bg-white overflow-hidden">
      <button type="button" onClick={() => onChange(value - 1)} disabled={value <= 1}
        aria-label="Менше" className={`${btn} flex items-center justify-center text-gray-700 hover:bg-gray-100 disabled:opacity-30 disabled:hover:bg-transparent`}>
        <Minus className="w-5 h-5" />
      </button>
      <input
        type="number" inputMode="numeric" min={1} max={MAX_QTY} value={value} aria-label="Кількість"
        onChange={e => {
          const n = parseInt(e.target.value, 10)
          if (Number.isFinite(n)) onChange(Math.max(1, Math.min(MAX_QTY, n)))
        }}
        className={`${box} text-center font-bold border-x-2 border-gray-200 outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none`}
      />
      <button type="button" onClick={() => onChange(value + 1)} disabled={value >= MAX_QTY}
        aria-label="Більше" className={`${btn} flex items-center justify-center text-gray-700 hover:bg-gray-100 disabled:opacity-30 disabled:hover:bg-transparent`}>
        <Plus className="w-5 h-5" />
      </button>
    </div>
  )
}
