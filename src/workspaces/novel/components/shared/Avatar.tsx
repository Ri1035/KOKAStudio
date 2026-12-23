'use client'

import { useState } from 'react'
import { resolveImageUrl, getDefaultImage } from '@/lib/image-service'
import { accentTintOf } from '@/lib/entity-accent'
import { initialsForName } from '@/lib/avatar-fallback'

export interface AvatarProps {
  src?: string
  alt?: string
  /** 预设档位；也可以直接给像素边长 */
  size?: 'sm' | 'md' | 'lg' | number
  /** 填满父级（封面卡的头像槽位随卡片缩放，用这个） */
  fill?: boolean
  className?: string
  type?: 'avatar' | 'flag'
  shape?: 'circle' | 'square'
}

const SIZE_MAP: Record<string, string> = {
  sm: 'w-6 h-6',
  md: 'w-10 h-10',
  lg: 'w-16 h-16',
}

const FALLBACK_TEXT: Record<string, string> = {
  sm: 'text-[10px]',
  md: 'text-reading',
  lg: 'text-[24px]',
}

export function Avatar({ src, alt = '', size = 'md', fill = false, className = '', type = 'avatar', shape = 'circle' }: AvatarProps) {
  const [failedImgSrc, setFailedImgSrc] = useState<string | undefined>()
  const rawSrc = src?.trim() ?? ''
  const defaultSrc = getDefaultImage(type)
  const resolved = rawSrc ? resolveImageUrl(rawSrc, type) : ''
  // 旧调用会把 getImageUrl(undefined) 的默认 SVG 当 src 传进来；它同样不算“有图”。
  const showImage = Boolean(rawSrc && resolved && resolved !== defaultSrc && resolved !== failedImgSrc)
  const roundClass = shape === 'square' ? 'rounded-item' : 'rounded-full'
  const sizeClass = fill ? 'h-full w-full' : typeof size === 'number' ? '' : SIZE_MAP[size]
  const sizeStyle = fill
    ? undefined
    : typeof size === 'number'
      ? { width: size, height: size }
      : undefined
  const tint = accentTintOf(alt || type)
  const fontSize = typeof size === 'number' ? Math.max(11, Math.round(size * 0.38)) : undefined

  return (
    <div
      className={`shrink-0 overflow-hidden border ${roundClass} ${sizeClass} ${className}`}
      style={{
        ...sizeStyle,
        backgroundColor: showImage ? undefined : tint.background,
        borderColor: showImage ? undefined : tint.border,
      }}
      role={alt ? 'img' : undefined}
      aria-label={alt || undefined}
    >
      {showImage ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={resolved}
          alt={alt}
          loading="lazy"
          decoding="async"
          onError={() => setFailedImgSrc(resolved)}
          className="h-full w-full object-cover"
        />
      ) : (
        <span
          aria-hidden="true"
          className={`grid h-full w-full select-none place-items-center font-serif leading-none ${
            typeof size === 'number' ? '' : FALLBACK_TEXT[size] ?? FALLBACK_TEXT.md
          }`}
          style={{ color: tint.accent, fontSize }}
        >
          {initialsForName(alt)}
        </span>
      )}
    </div>
  )
}