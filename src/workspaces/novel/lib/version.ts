import pkg from '../../../../package.json'

/**
 * 版本号单一来源：package.json。
 *
 * 用户可见版本只允许 `MAJOR.MINOR`（v3.0、v3.1…v3.9、v4.0）；
 * npm / Cargo / Tauri 的工具链要求 semver 三段，所以元数据写 `3.0.0`，
 * **界面、Agent status、标签与发行说明一律显示归一后的两段版本**。
 *
 * 历史版本（v0.20.5-ri.1 … v0.28.1-ri.1）不改名；从 v3.0 起使用本规则。
 */
export const APP_VERSION_SEMVER: string = pkg.version

/**
 * 把工具链 semver 归一成用户可见版本：3.0.0 → 3.0，3.1.0 → 3.1。
 *
 * 只归一**恰好** `X.Y.0` 的正式版；预发布 / 构建段（`5.1.0-beta.1`）原样保留 ——
 * 把 beta 显示成 `5.1` 会和正式版分不清。规则与 Rust 端 `agent_http.rs` 的
 * `display_version()` 保持一致（那边也是「去掉末尾的 .0 且只剩一个小数点」）。
 */
export function toDisplayVersion(version: string): string {
  const trimmed = version.trim()
  const match = /^(\d+)\.(\d+)\.0$/.exec(trimmed)
  return match ? `${match[1]}.${match[2]}` : trimmed.replace(/-ri\.\d+$/, '')
}

export const APP_VERSION: string = toDisplayVersion(APP_VERSION_SEMVER)
