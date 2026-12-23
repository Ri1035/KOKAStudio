import { lazy, Suspense, type ComponentType, type ReactNode } from 'react'

export interface DynamicOptions {
  ssr?: boolean
  loading?: () => ReactNode
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyComponent = ComponentType<any>

type ExtractProps<T> = T extends { default: (props: infer P) => ReactNode }
  ? P
  : T extends { default: ComponentType<infer P> }
    ? P
    : T extends (props: infer P) => ReactNode
      ? P
      : T extends ComponentType<infer P>
        ? P
        : Record<string, never>

/**
 * 轻量客户端懒加载工厂，替代 Next.js 的 `next/dynamic`。
 * 兼容直接返回组件或返回 `{ default: Component }` 两种写法，并完整保留原组件 Props 推断。
 */
export default function clientDynamic<T extends AnyComponent | { default: AnyComponent }>(
  loader: () => Promise<T>,
  options?: DynamicOptions,
): ComponentType<ExtractProps<T>> {
  const LazyComponent = lazy(async () => {
    const mod = await loader()
    if (
      typeof mod === 'function' ||
      (typeof mod === 'object' && mod !== null && '$$typeof' in mod)
    ) {
      return { default: mod as AnyComponent }
    }
    return mod as { default: AnyComponent }
  })

  const Loading = options?.loading

  function ClientDynamicWrapper(props: ExtractProps<T>) {
    return (
      <Suspense fallback={Loading ? Loading() : null}>
        <LazyComponent {...(props as Record<string, unknown>)} />
      </Suspense>
    )
  }

  ClientDynamicWrapper.displayName = 'ClientDynamic'
  return ClientDynamicWrapper
}
