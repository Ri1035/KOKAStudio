// Node 25/26+ 默认带有未配置 --localstorage-file 时方法不可用的实验性全局 localStorage，
// 在测试启动阶段显式确保 globalThis.localStorage / sessionStorage 具备完整内存 Storage 实现。
function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(String(key)) ? (store.get(String(key)) ?? null) : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(String(key));
    },
    setItem(key: string, value: string) {
      store.set(String(key), String(value));
    }
  };
}

function ensureWorkingStorage(prop: 'localStorage' | 'sessionStorage') {
  try {
    const existing = globalThis[prop];
    if (existing && typeof existing.getItem === 'function' && typeof existing.clear === 'function') {
      existing.getItem('__probe__');
      return;
    }
  } catch {
    // 替换为可用内存实现
  }
  const fallback = createMemoryStorage();
  Object.defineProperty(globalThis, prop, {
    value: fallback,
    configurable: true,
    writable: true
  });
  if (typeof window !== 'undefined') {
    Object.defineProperty(window, prop, {
      value: fallback,
      configurable: true,
      writable: true
    });
  }
}

ensureWorkingStorage('localStorage');
ensureWorkingStorage('sessionStorage');
