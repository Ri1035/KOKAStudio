'use client'

import { createContext, useContext, useState, type ReactNode } from 'react'

interface NavigationContextValue {
  activeItem: string | null
  setActiveItem: (item: string | null) => void
}

const NavigationContext = createContext<NavigationContextValue>({
  activeItem: null,
  setActiveItem: () => {},
})

export function useNavigation(): NavigationContextValue {
  return useContext(NavigationContext)
}

export function NavigationProvider({ children }: { children: ReactNode }) {
  const [activeItem, setActiveItem] = useState<string | null>('画布')

  return (
    <NavigationContext.Provider value={{ activeItem, setActiveItem }}>
      {children}
    </NavigationContext.Provider>
  )
}
