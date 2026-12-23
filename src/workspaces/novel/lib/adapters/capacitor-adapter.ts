import { BrowserAdapter } from './browser-adapter'

/**
 * 桌面与 Web 环境不再包含移动端原生存储依赖，统一回落至浏览器文件适配器。
 */
export class CapacitorAdapter {
  private readonly fallback = new BrowserAdapter()

  async upload(type: string): Promise<string> {
    return this.fallback.upload(type)
  }
}
