import { invoke, isTauri } from '@tauri-apps/api/core';

/** 四态离线买断授权状态标识（与 crates/studio-license 常量 100% 对齐）。 */
export type LicenseMode =
  | 'dev_unlocked'
  | 'trial'
  | 'buyout_activated'
  | 'expired_read_only';

export interface LicenseStatusView {
  edition: string;
  active: boolean;
  summary: string;
  mode: LicenseMode;
  machineIdHash: string;
  licenseId?: string;
  emailMasked?: string;
  activatedAt?: string;
  expiresAt?: string;
}

export interface OnlineActivateParams {
  serverUrl: string;
  activationCode: string;
  email?: string;
}

export interface LicenseTokenPreview {
  validFormat: boolean;
  licenseId?: string;
  edition?: string;
  emailMasked?: string;
  machineIdHash?: string;
  issuedAt?: string;
  expiresAt?: string;
  error?: string;
}

export interface LicenseModeMeta {
  label: string;
  description: string;
  tone: 'emerald' | 'sky' | 'amber' | 'rose';
}

const BROWSER_LICENSE_STORAGE_KEY = 'kokastudio.browser.license.preview.v1';
const BROWSER_MACHINE_ID_HASH = 'sha256:browserpreview01';

export const DEFAULT_BROWSER_LICENSE_STATUS: LicenseStatusView = {
  edition: '本地全功能开放版',
  active: true,
  summary:
    '当前处于单机全功能开放模式；本地文件永久归属用户，Ed25519 离线买断验签引擎已就绪。',
  mode: 'dev_unlocked',
  machineIdHash: BROWSER_MACHINE_ID_HASH
};

const VALID_MODES: readonly LicenseMode[] = [
  'dev_unlocked',
  'trial',
  'buyout_activated',
  'expired_read_only'
];

function inferLicenseMode(raw: Partial<LicenseStatusView>): LicenseMode {
  if (raw.mode && (VALID_MODES as readonly string[]).includes(raw.mode)) {
    return raw.mode;
  }
  if (raw.active === false) {
    return 'expired_read_only';
  }
  if (raw.expiresAt && raw.expiresAt.trim()) {
    return 'trial';
  }
  if (raw.licenseId && raw.licenseId.trim()) {
    return 'buyout_activated';
  }
  return 'dev_unlocked';
}

/** 向下兼容旧版 3 字段与新版完整字段的授权状态规范化函数。 */
export function normalizeLicenseStatus(
  raw: Partial<LicenseStatusView> | null | undefined,
  fallbackMachineId = BROWSER_MACHINE_ID_HASH
): LicenseStatusView {
  if (!raw || typeof raw !== 'object') {
    return {
      ...DEFAULT_BROWSER_LICENSE_STATUS,
      machineIdHash: fallbackMachineId
    };
  }
  const mode = inferLicenseMode(raw);
  const edition =
    typeof raw.edition === 'string' && raw.edition.trim()
      ? raw.edition.trim()
      : DEFAULT_BROWSER_LICENSE_STATUS.edition;
  const summary =
    typeof raw.summary === 'string' && raw.summary.trim()
      ? raw.summary.trim()
      : DEFAULT_BROWSER_LICENSE_STATUS.summary;
  const machineIdHash =
    typeof raw.machineIdHash === 'string' && raw.machineIdHash.trim()
      ? raw.machineIdHash.trim()
      : fallbackMachineId;

  return {
    edition,
    active: typeof raw.active === 'boolean' ? raw.active : mode !== 'expired_read_only',
    summary,
    mode,
    machineIdHash,
    licenseId:
      typeof raw.licenseId === 'string' && raw.licenseId.trim()
        ? raw.licenseId.trim()
        : undefined,
    emailMasked:
      typeof raw.emailMasked === 'string' && raw.emailMasked.trim()
        ? raw.emailMasked.trim()
        : undefined,
    activatedAt:
      typeof raw.activatedAt === 'string' && raw.activatedAt.trim()
        ? raw.activatedAt.trim()
        : undefined,
    expiresAt:
      typeof raw.expiresAt === 'string' && raw.expiresAt.trim()
        ? raw.expiresAt.trim()
        : undefined
  };
}

export function getLicenseModeMeta(mode: LicenseMode): LicenseModeMeta {
  switch (mode) {
    case 'buyout_activated':
      return {
        label: '永久买断已激活',
        description: '本地 Ed25519 离线验签通过，断网环境永久有效。',
        tone: 'emerald'
      };
    case 'trial':
      return {
        label: '离线限时授权',
        description: '当前处于有效期内的离线授权状态，本地文件随时可读可导出。',
        tone: 'sky'
      };
    case 'expired_read_only':
      return {
        label: '授权已到期 · 只读保护',
        description: '本地项目文件永久归属用户且可自由打开导出，导入有效证书即可恢复。',
        tone: 'amber'
      };
    case 'dev_unlocked':
    default:
      return {
        label: '单机全功能开放',
        description: '当前所有工作台功能免费开放，Ed25519 离线买断底座已就绪。',
        tone: 'emerald'
      };
  }
}

function decodeBase64UrlToUtf8(segment: string): string {
  const normalized = segment.trim().replace(/-/g, '+').replace(/_/g, '/');
  if (!normalized || !/^[A-Za-z0-9+/=]+$/.test(normalized)) {
    throw new Error('Base64URL 编码包含非法字符');
  }
  const padLen = (4 - (normalized.length % 4)) % 4;
  const padded = normalized + '='.repeat(padLen);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}

/**
 * 纯前端离线证书格式预检与载荷预览（仅用于输入即时提示，不做签名信任判断；
 * 真实 Ed25519 密码学验签严格由 Rust `studio-license` 引擎执行）。
 */
export function parseLicenseTokenPreview(token: string): LicenseTokenPreview {
  const trimmed = token.trim();
  if (!trimmed) {
    return { validFormat: false, error: '请粘贴 KOKA1.<载荷>.<签名> 格式的离线买断证书' };
  }
  const parts = trimmed.split('.');
  if (parts.length !== 3 || parts[0] !== 'KOKA1') {
    return {
      validFormat: false,
      error: '证书格式无效，应以 KOKA1. 开头并包含 3 段由点号分隔的数据'
    };
  }
  if (!parts[1] || !parts[2] || parts[2].length < 80) {
    return {
      validFormat: false,
      error: '证书载荷或 Ed25519 签名段长度不完整'
    };
  }
  try {
    const jsonText = decodeBase64UrlToUtf8(parts[1]);
    const parsed = JSON.parse(jsonText) as Record<string, unknown>;
    const licenseId =
      typeof parsed.licenseId === 'string'
        ? parsed.licenseId
        : typeof parsed.license_id === 'string'
          ? parsed.license_id
          : '';
    const edition = typeof parsed.edition === 'string' ? parsed.edition : '';
    if (!licenseId.trim() || !edition.trim()) {
      return {
        validFormat: false,
        error: '证书载荷缺少必填的证书编号（licenseId）或版本名称（edition）'
      };
    }
    return {
      validFormat: true,
      licenseId: licenseId.trim(),
      edition: edition.trim(),
      emailMasked:
        typeof parsed.emailMasked === 'string'
          ? parsed.emailMasked
          : typeof parsed.email_masked === 'string'
            ? parsed.email_masked
            : undefined,
      machineIdHash:
        typeof parsed.machineIdHash === 'string'
          ? parsed.machineIdHash
          : typeof parsed.machine_id_hash === 'string'
            ? parsed.machine_id_hash
            : undefined,
      issuedAt:
        typeof parsed.issuedAt === 'string'
          ? parsed.issuedAt
          : typeof parsed.issued_at === 'string'
            ? parsed.issued_at
            : undefined,
      expiresAt:
        typeof parsed.expiresAt === 'string'
          ? parsed.expiresAt
          : typeof parsed.expires_at === 'string'
            ? parsed.expires_at
            : undefined
    };
  } catch (err) {
    return {
      validFormat: false,
      error: `证书载荷解析失败：${err instanceof Error ? err.message : String(err)}`
    };
  }
}

function loadBrowserStoredLicense(): LicenseStatusView {
  try {
    const raw = localStorage.getItem(BROWSER_LICENSE_STORAGE_KEY);
    if (!raw) return DEFAULT_BROWSER_LICENSE_STATUS;
    return normalizeLicenseStatus(JSON.parse(raw) as Partial<LicenseStatusView>);
  } catch {
    return DEFAULT_BROWSER_LICENSE_STATUS;
  }
}

function saveBrowserStoredLicense(status: LicenseStatusView | null): void {
  try {
    if (!status) {
      localStorage.removeItem(BROWSER_LICENSE_STORAGE_KEY);
    } else {
      localStorage.setItem(BROWSER_LICENSE_STORAGE_KEY, JSON.stringify(status));
    }
  } catch {
    // 忽略受限存储环境
  }
}

/** 读取本机设备指纹摘要（桌面端调用 Rust `license_get_machine_id`，浏览器端返回确定性预览指纹）。 */
export async function fetchMachineIdHash(): Promise<string> {
  if (!isTauri()) {
    return BROWSER_MACHINE_ID_HASH;
  }
  const fp = await invoke<string>('license_get_machine_id');
  return typeof fp === 'string' && fp.trim() ? fp.trim() : BROWSER_MACHINE_ID_HASH;
}

/** 读取当前完整授权状态。 */
export async function fetchLicenseStatus(): Promise<LicenseStatusView> {
  if (!isTauri()) {
    return loadBrowserStoredLicense();
  }
  const [rawStatus, machineId] = await Promise.all([
    invoke<Partial<LicenseStatusView>>('license_get_status'),
    invoke<string>('license_get_machine_id').catch(() => '')
  ]);
  return normalizeLicenseStatus(rawStatus, machineId || BROWSER_MACHINE_ID_HASH);
}

/** 导入离线 Ed25519 买断证书并验签落盘。 */
export async function activateOfflineLicense(licenseKey: string): Promise<LicenseStatusView> {
  const trimmed = licenseKey.trim();
  const preview = parseLicenseTokenPreview(trimmed);
  if (!preview.validFormat) {
    throw new Error(preview.error || '离线证书格式无效');
  }
  if (!isTauri()) {
    const simulated: LicenseStatusView = normalizeLicenseStatus({
      edition: preview.edition,
      active: true,
      mode: preview.expiresAt ? 'trial' : 'buyout_activated',
      summary: `浏览器预览模式已解析证书结构（${preview.licenseId}）；正式 Ed25519 密码学验签请在桌面端执行。`,
      machineIdHash: BROWSER_MACHINE_ID_HASH,
      licenseId: preview.licenseId,
      emailMasked: preview.emailMasked,
      activatedAt: preview.issuedAt || new Date().toISOString(),
      expiresAt: preview.expiresAt
    });
    saveBrowserStoredLicense(simulated);
    return simulated;
  }
  const res = await invoke<Partial<LicenseStatusView>>('license_activate', {
    licenseKey: trimmed
  });
  return normalizeLicenseStatus(res);
}

/** 通过激活码向自托管激活服务端在线换取 Ed25519 离线买断证书并在本机二次验签落盘。 */
export async function activateOnlineLicense(
  params: OnlineActivateParams
): Promise<LicenseStatusView> {
  const serverUrl = params.serverUrl.trim().replace(/\/+$/, '');
  const activationCode = params.activationCode.trim();
  const email = params.email?.trim() || undefined;

  if (!/^https?:\/\/.+/i.test(serverUrl)) {
    throw new Error('激活服务地址格式无效，请输入以 http:// 或 https:// 开头的服务端地址');
  }
  if (!activationCode) {
    throw new Error('请输入买断激活码（如 KOKA-XXXX-XXXX-XXXX）');
  }

  if (!isTauri()) {
    throw new Error(
      '浏览器预览模式不发起真实跨站激活请求；请打开 KOKAStudio 桌面端完成激活码换证与 Ed25519 离线落盘。'
    );
  }

  const res = await invoke<Partial<LicenseStatusView>>('license_activate_online', {
    serverUrl,
    activationCode,
    email: email ?? null
  });
  return normalizeLicenseStatus(res);
}

/** 移除本机已安装的离线买断证书，恢复默认单机全功能开放状态。 */
export async function deactivateLicense(): Promise<LicenseStatusView> {
  if (!isTauri()) {
    saveBrowserStoredLicense(null);
    return DEFAULT_BROWSER_LICENSE_STATUS;
  }
  const res = await invoke<Partial<LicenseStatusView>>('license_deactivate');
  return normalizeLicenseStatus(res);
}

/** 生成纯文本授权信息摘要，方便用户留档或排查换机问题。 */
export function buildLicenseReceiptText(status: LicenseStatusView): string {
  const lines = [
    `KOKAStudio 授权信息回执`,
    `授权版本：${status.edition}`,
    `授权状态：${getLicenseModeMeta(status.mode).label}`,
    `本机设备指纹：${status.machineIdHash || '未生成'}`
  ];
  if (status.licenseId) lines.push(`证书编号：${status.licenseId}`);
  if (status.emailMasked) lines.push(`绑定邮箱：${status.emailMasked}`);
  if (status.activatedAt) lines.push(`签发时间：${status.activatedAt}`);
  if (status.expiresAt) lines.push(`有效期至：${status.expiresAt}`);
  lines.push(`状态说明：${status.summary}`);
  return lines.join('\n');
}
