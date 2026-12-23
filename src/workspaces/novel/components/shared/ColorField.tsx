'use client'

/**
 * 颜色选择器：预设色卡 + 自定义。
 *
 * 「以后涉及颜色的功能」都从这里取：调用方只给一组预设（名字 + 值），
 * 组件负责选中态、自定义 HSL / HEX、最近使用。值可以是 CSS 变量
 * （`var(--oc-accent-1)`）或 HEX；自定义一律存 `#RRGGBB`。
 */
import { useState } from 'react'
import { Pipette, Plus, X } from 'lucide-react'
import {
  hexToHsl,
  hslToHex,
  normalizeHexColor,
  readRecentColors,
  rememberRecentColor,
  type HslColor,
} from '@/lib/custom-color'
import { INPUT_BOX, ROUND_CONTROL } from '@/lib/ui-tokens'

export interface ColorOption {
  name: string
  /** 色块显示用的 CSS 值 */
  value: string
  /** 选中后回调的值；缺省 = value（关系边存中文色名时用得上） */
  selectValue?: string
}

interface ColorFieldProps {
  label?: string
  value?: string
  options: readonly ColorOption[]
  onChange: (value: string | undefined) => void
  /** 允许输入任意颜色 */
  allowCustom?: boolean
  /** 允许清空（回到默认色） */
  allowClear?: boolean
  className?: string
}

function comparable(value: string | undefined): string {
  if (!value) return ''
  const hex = normalizeHexColor(value)
  return hex ?? value.trim().toLowerCase()
}

const DEFAULT_CUSTOM = hslToHex(88, 59, 49)

export function ColorField({
  label,
  value,
  options,
  onChange,
  allowCustom = true,
  allowClear = false,
  className = '',
}: ColorFieldProps) {
  const [open, setOpen] = useState(false)
  const [hsl, setHsl] = useState<HslColor>(() => hexToHsl(DEFAULT_CUSTOM) ?? { h: 88, s: 59, l: 49 })
  const [hexText, setHexText] = useState(DEFAULT_CUSTOM)
  const [recent, setRecent] = useState<string[]>(() => readRecentColors())
  const selected = comparable(value)

  const openCustom = () => {
    const initial = normalizeHexColor(value) ?? DEFAULT_CUSTOM
    setHsl(hexToHsl(initial) ?? { h: 88, s: 59, l: 49 })
    setHexText(initial)
    setOpen((current) => !current)
  }

  const applyHsl = (next: HslColor) => {
    setHsl(next)
    setHexText(hslToHex(next.h, next.s, next.l))
  }

  const applyHexText = (raw: string) => {
    setHexText(raw)
    const clean = normalizeHexColor(raw)
    if (!clean) return
    const next = hexToHsl(clean)
    if (next) setHsl(next)
  }

  const commit = (color: string) => {
    const clean = normalizeHexColor(color)
    if (!clean) return
    setRecent(rememberRecentColor(clean))
    onChange(clean)
    setOpen(false)
  }

  const customActive = selected !== '' && !options.some((option) => comparable(option.value) === selected)

  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      {label ? <span className="text-micro text-ink-muted">{label}</span> : null}
      <div className="flex flex-wrap items-center gap-1.5">
        {options.map((option) => {
          const active = comparable(option.selectValue ?? option.value) === selected
          return (
            <button
              key={`${option.name}:${option.value}`}
              type="button"
              title={option.name}
              aria-label={option.name}
              aria-pressed={active}
              onClick={() => {
                onChange(option.selectValue ?? option.value)
                setOpen(false)
              }}
              className={`h-6 w-6 rounded-full border transition-transform hover:scale-105 ${
                active ? 'border-ink' : 'border-transparent'
              }`}
              style={{ background: option.value }}
            />
          )
        })}
        {allowCustom ? (
          <button
            type="button"
            title="自定义颜色"
            aria-label="自定义颜色"
            aria-expanded={open}
            onClick={openCustom}
            className={`grid h-6 w-6 place-items-center rounded-full border text-ink-muted transition-colors hover:text-ink ${
              customActive || open ? 'border-ink' : 'border-line'
            }`}
            style={{
              background:
                'conic-gradient(from 0deg, var(--oc-accent-1), var(--oc-accent-2), var(--oc-accent-3), var(--oc-accent-4), var(--oc-accent-5), var(--oc-accent-6), var(--oc-accent-1))',
            }}
          >
            <span className="grid h-4 w-4 place-items-center rounded-full bg-paper">
              <Plus size={10} strokeWidth={2.5} />
            </span>
          </button>
        ) : null}
        {allowClear ? (
          <button
            type="button"
            title="恢复默认"
            aria-label="恢复默认"
            onClick={() => {
              onChange(undefined)
              setOpen(false)
            }}
            className={`grid h-6 w-6 place-items-center rounded-full border border-line text-ink-faint hover:text-ink ${ROUND_CONTROL}`}
          >
            <X size={11} strokeWidth={2} />
          </button>
        ) : null}
      </div>

      {open && allowCustom ? (
        <div className={`flex flex-col gap-2 border border-line bg-paper-alt p-2 ${ROUND_CONTROL}`}>
          <div className="flex items-center gap-2">
            <span
              className="h-7 w-7 shrink-0 rounded-full border border-line"
              style={{ background: hexText }}
              aria-hidden
            />
            <input
              className={`${INPUT_BOX} h-7 flex-1 font-mono uppercase`}
              value={hexText}
              placeholder="#RRGGBB"
              aria-label="HEX 颜色"
              onChange={(event) => applyHexText(event.target.value)}
              onBlur={() => {
                const clean = normalizeHexColor(hexText)
                if (clean) setHexText(clean)
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  const clean = normalizeHexColor(hexText)
                  if (clean) commit(clean)
                }
              }}
            />
            <button
              type="button"
              className={`${ROUND_CONTROL} inline-flex h-7 shrink-0 items-center gap-1 border border-line px-2 text-caption text-ink hover:bg-[var(--oc-hover)]`}
              onClick={() => commit(hexText)}
            >
              <Pipette size={11} strokeWidth={2} />
              应用
            </button>
          </div>

          <label className="flex flex-col gap-1 text-micro text-ink-muted">
            <span className="flex justify-between">
              <span>色相</span>
              <span className="tabular-nums text-ink-faint">{hsl.h}°</span>
            </span>
            <input
              type="range"
              min={0}
              max={360}
              value={hsl.h}
              aria-label="色相"
              className="h-4 w-full cursor-pointer"
              style={{ accentColor: hexText }}
              onChange={(event) => applyHsl({ ...hsl, h: Number(event.target.value) })}
            />
          </label>
          <label className="flex flex-col gap-1 text-micro text-ink-muted">
            <span className="flex justify-between">
              <span>饱和度</span>
              <span className="tabular-nums text-ink-faint">{hsl.s}%</span>
            </span>
            <input
              type="range"
              min={0}
              max={100}
              value={hsl.s}
              aria-label="饱和度"
              className="h-4 w-full cursor-pointer"
              style={{ accentColor: hexText }}
              onChange={(event) => applyHsl({ ...hsl, s: Number(event.target.value) })}
            />
          </label>
          <label className="flex flex-col gap-1 text-micro text-ink-muted">
            <span className="flex justify-between">
              <span>明度</span>
              <span className="tabular-nums text-ink-faint">{hsl.l}%</span>
            </span>
            <input
              type="range"
              min={8}
              max={92}
              value={hsl.l}
              aria-label="明度"
              className="h-4 w-full cursor-pointer"
              style={{ accentColor: hexText }}
              onChange={(event) => applyHsl({ ...hsl, l: Number(event.target.value) })}
            />
          </label>

          {recent.length > 0 ? (
            <div className="flex flex-col gap-1">
              <span className="text-micro text-ink-faint">最近使用</span>
              <div className="flex flex-wrap gap-1">
                {recent.map((color) => (
                  <button
                    key={color}
                    type="button"
                    title={color}
                    aria-label={color}
                    onClick={() => commit(color)}
                    className={`h-5 w-5 rounded-full border hover:scale-105 ${
                      comparable(color) === selected ? 'border-ink' : 'border-transparent'
                    }`}
                    style={{ background: color }}
                  />
                ))}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
