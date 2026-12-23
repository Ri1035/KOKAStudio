import { beforeEach, describe, expect, it, vi } from 'vitest';

const invokeMock = vi.fn();
const isTauriMock = vi.fn(() => false);

vi.mock('@tauri-apps/api/core', () => ({
  invoke: (...args: unknown[]) => invokeMock(...args),
  isTauri: () => isTauriMock()
}));

import {
  DEFAULT_BROWSER_LICENSE_STATUS,
  activateOfflineLicense,
  activateOnlineLicense,
  buildLicenseReceiptText,
  deactivateLicense,
  fetchLicenseStatus,
  fetchMachineIdHash,
  getLicenseModeMeta,
  normalizeLicenseStatus,
  parseLicenseTokenPreview
} from '../../src/shared/license/licenseClient';

function encodeBase64Url(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (const b of bytes) {
    binary += String.fromCharCode(b);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function makeFakeToken(payloadObj: Record<string, unknown>): string {
  const payloadB64 = encodeBase64Url(JSON.stringify(payloadObj));
  const sigB64 = encodeBase64Url('0'.repeat(64));
  return `KOKA1.${payloadB64}.${sigB64}`;
}

describe('licenseClient 离线买断授权客户端', () => {
  beforeEach(() => {
    invokeMock.mockReset();
    isTauriMock.mockReset();
    isTauriMock.mockReturnValue(false);
    localStorage.clear();
  });

  it('normalizeLicenseStatus 向下兼容旧版 3 字段返回结构', () => {
    const normalized = normalizeLicenseStatus({
      edition: '本地全功能开放版',
      active: true,
      summary: '旧版摘要'
    });
    expect(normalized.mode).toBe('dev_unlocked');
    expect(normalized.active).toBe(true);
    expect(normalized.machineIdHash).toMatch(/^sha256:/);
    expect(normalized.licenseId).toBeUndefined();
  });

  it('normalizeLicenseStatus 正确识别四态授权模式', () => {
    expect(
      normalizeLicenseStatus({
        edition: '个人永久买断版',
        active: true,
        summary: 'ok',
        mode: 'buyout_activated',
        licenseId: 'KOKA-LIC-01'
      }).mode
    ).toBe('buyout_activated');

    expect(
      normalizeLicenseStatus({
        edition: '限时体验版',
        active: true,
        summary: 'ok',
        expiresAt: '2027-01-01T00:00:00Z'
      }).mode
    ).toBe('trial');

    expect(
      normalizeLicenseStatus({
        edition: '限时体验版',
        active: false,
        summary: '已到期'
      }).mode
    ).toBe('expired_read_only');
  });

  it('getLicenseModeMeta 覆盖全部四种状态并提供可读中文提示', () => {
    expect(getLicenseModeMeta('dev_unlocked').label).toContain('开放');
    expect(getLicenseModeMeta('buyout_activated').label).toContain('永久买断');
    expect(getLicenseModeMeta('trial').label).toContain('限时');
    expect(getLicenseModeMeta('expired_read_only').description).toContain('导出');
  });

  it('parseLicenseTokenPreview 正确解析含中文版本名的离线证书载荷', () => {
    const token = makeFakeToken({
      licenseId: 'KOKA-LIC-2026',
      edition: '个人永久买断版',
      emailMasked: 'k***2@outlook.com',
      machineIdHash: 'sha256:0123456789abcdef',
      issuedAt: '2026-12-23T00:00:00Z'
    });
    const preview = parseLicenseTokenPreview(token);
    expect(preview.validFormat).toBe(true);
    expect(preview.licenseId).toBe('KOKA-LIC-2026');
    expect(preview.edition).toBe('个人永久买断版');
    expect(preview.emailMasked).toBe('k***2@outlook.com');
    expect(preview.machineIdHash).toBe('sha256:0123456789abcdef');
  });

  it('parseLicenseTokenPreview 拒绝空串、错误前缀、截断签名与缺失必填字段', () => {
    expect(parseLicenseTokenPreview('').validFormat).toBe(false);
    expect(parseLicenseTokenPreview('KOKA2.abc.def').validFormat).toBe(false);
    expect(parseLicenseTokenPreview('KOKA1.abc.short').validFormat).toBe(false);

    const missingEdition = makeFakeToken({ licenseId: 'KOKA-1' });
    expect(parseLicenseTokenPreview(missingEdition).validFormat).toBe(false);
  });

  it('浏览器预览模式下支持状态读取、离线结构预检写入与解绑恢复', async () => {
    const initial = await fetchLicenseStatus();
    expect(initial).toEqual(DEFAULT_BROWSER_LICENSE_STATUS);

    const fp = await fetchMachineIdHash();
    expect(fp).toMatch(/^sha256:/);

    const token = makeFakeToken({
      licenseId: 'KOKA-PREVIEW-01',
      edition: '个人永久买断版',
      emailMasked: 'k***2@outlook.com',
      issuedAt: '2026-12-23T00:00:00Z'
    });
    const activated = await activateOfflineLicense(token);
    expect(activated.mode).toBe('buyout_activated');
    expect(activated.licenseId).toBe('KOKA-PREVIEW-01');

    const reloaded = await fetchLicenseStatus();
    expect(reloaded.licenseId).toBe('KOKA-PREVIEW-01');

    const reset = await deactivateLicense();
    expect(reset.mode).toBe('dev_unlocked');
    expect(reset.licenseId).toBeUndefined();
  });

  it('桌面端模式精确透传 license_get_status 与 license_get_machine_id IPC', async () => {
    isTauriMock.mockReturnValue(true);
    invokeMock.mockImplementation(async (cmd: string) => {
      if (cmd === 'license_get_status') {
        return {
          edition: '个人永久买断版',
          active: true,
          summary: '已激活永久买断授权',
          mode: 'buyout_activated',
          machineIdHash: 'sha256:deadbeef01020304',
          licenseId: 'KOKA-LIC-888'
        };
      }
      if (cmd === 'license_get_machine_id') {
        return 'sha256:deadbeef01020304';
      }
      throw new Error(`unexpected cmd ${cmd}`);
    });

    const status = await fetchLicenseStatus();
    expect(status.mode).toBe('buyout_activated');
    expect(status.machineIdHash).toBe('sha256:deadbeef01020304');
    expect(invokeMock).toHaveBeenCalledWith('license_get_status');
    expect(invokeMock).toHaveBeenCalledWith('license_get_machine_id');
  });

  it('桌面端离线激活使用准确参数名 licenseKey 调用 license_activate', async () => {
    isTauriMock.mockReturnValue(true);
    invokeMock.mockResolvedValueOnce({
      edition: '个人永久买断版',
      active: true,
      summary: '已激活',
      mode: 'buyout_activated',
      machineIdHash: 'sha256:1234567890abcdef',
      licenseId: 'KOKA-LIC-99'
    });

    const token = makeFakeToken({
      licenseId: 'KOKA-LIC-99',
      edition: '个人永久买断版'
    });
    const res = await activateOfflineLicense(token);
    expect(res.licenseId).toBe('KOKA-LIC-99');
    expect(invokeMock).toHaveBeenCalledWith('license_activate', {
      licenseKey: token
    });
  });

  it('桌面端在线换证校验 URL 并以 serverUrl/activationCode/email 调用 license_activate_online', async () => {
    isTauriMock.mockReturnValue(true);
    await expect(
      activateOnlineLicense({
        serverUrl: 'ftp://bad.example.com',
        activationCode: 'KOKA-ABCD-EFGH-2345'
      })
    ).rejects.toThrow('http://');

    invokeMock.mockResolvedValueOnce({
      edition: '个人永久买断版',
      active: true,
      summary: '在线换证并离线验签成功',
      mode: 'buyout_activated',
      machineIdHash: 'sha256:1234567890abcdef',
      licenseId: 'KOKA-LIC-ONLINE'
    });

    const res = await activateOnlineLicense({
      serverUrl: 'http://127.0.0.1:8787/',
      activationCode: ' KOKA-ABCD-EFGH-2345 ',
      email: ' koka2996978242@outlook.com '
    });
    expect(res.licenseId).toBe('KOKA-LIC-ONLINE');
    expect(invokeMock).toHaveBeenCalledWith('license_activate_online', {
      serverUrl: 'http://127.0.0.1:8787',
      activationCode: 'KOKA-ABCD-EFGH-2345',
      email: 'koka2996978242@outlook.com'
    });
  });

  it('buildLicenseReceiptText 输出完整可读的授权回执文本', () => {
    const receipt = buildLicenseReceiptText({
      edition: '个人永久买断版',
      active: true,
      summary: '已激活永久买断授权',
      mode: 'buyout_activated',
      machineIdHash: 'sha256:abcdef0123456789',
      licenseId: 'KOKA-LIC-100',
      emailMasked: 'k***2@outlook.com',
      activatedAt: '2026-12-23T00:00:00Z'
    });
    expect(receipt).toContain('KOKA-LIC-100');
    expect(receipt).toContain('sha256:abcdef0123456789');
    expect(receipt).toContain('永久买断已激活');
  });
});
