use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine;
use ed25519_dalek::{Signature, Signer, SigningKey, Verifier, VerifyingKey};
use sha2::{Digest, Sha256};
use std::fs;
use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};
use studio_protocol::{LicensePayload, LicenseStatus};

#[cfg(feature = "online-client")]
use studio_protocol::{
    ActivateLicenseRequest, ActivateLicenseResponse, DeactivateLicenseRequest,
    DeactivateLicenseResponse,
};

/// 离线许可证持久化文件名（存放在应用配置目录）。
pub const LICENSE_FILE: &str = "license.txt";

/// 本机设备指纹持久化盐文件名（避免直接保存或上传原始硬件标识）。
pub const DEVICE_SALT_FILE: &str = "device_salt.txt";

/// 许可证令牌版本前缀：`KOKA1.<base64url_payload>.<base64url_signature>`。
pub const LICENSE_TOKEN_PREFIX: &str = "KOKA1";

/// 授权状态机模式常量（与前端 UI 状态标识 100% 对齐）。
pub const MODE_DEV_UNLOCKED: &str = "dev_unlocked";
pub const MODE_TRIAL: &str = "trial";
pub const MODE_BUYOUT_ACTIVATED: &str = "buyout_activated";
pub const MODE_EXPIRED_READ_ONLY: &str = "expired_read_only";

/// 内置默认离线买断验签公钥（32 字节压缩 Edwards 点）。
pub const DEFAULT_PUBLIC_KEY_BYTES: [u8; 32] = [
    0x3b, 0x6a, 0x27, 0xbc, 0xce, 0xb6, 0xa4, 0x2d, 0x62, 0xa3, 0xa8, 0xd0, 0x2a, 0x6f, 0x0d, 0x73,
    0x65, 0x32, 0x15, 0x77, 0x1d, 0xe2, 0x43, 0xa6, 0x3a, 0xc0, 0x48, 0xa1, 0x8b, 0x59, 0xda, 0x29,
];

/// 计算设备标识字符串的 SHA-256 指纹摘要（格式：`sha256:<16位小写十六进制前缀>`），避免明文存储硬件信息。
pub fn hash_machine_fingerprint(raw_machine_id: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(raw_machine_id.trim().as_bytes());
    let digest = hasher.finalize();
    let mut hex_prefix = String::with_capacity(16);
    for byte in &digest[..8] {
        use std::fmt::Write;
        let _ = write!(&mut hex_prefix, "{byte:02x}");
    }
    format!("sha256:{hex_prefix}")
}

/// 生成或读取当前设备的匿名 SHA-256 设备指纹（格式：`sha256:<16位小写十六进制>`）。
///
/// 仅在本地 `config_dir/device_salt.txt` 持久化随机盐值，并结合本机非敏感平台特征计算单向摘要，
/// 绝不上传明文硬件信息或用户名。
pub fn get_or_create_machine_id_hash(config_dir: &Path) -> String {
    let salt_path = config_dir.join(DEVICE_SALT_FILE);
    let salt = match fs::read_to_string(&salt_path) {
        Ok(existing) if !existing.trim().is_empty() => existing.trim().to_string(),
        _ => {
            let generated = build_local_device_seed();
            if fs::create_dir_all(config_dir).is_ok() {
                let _ = fs::write(&salt_path, &generated);
            }
            generated
        }
    };
    let material = format!(
        "koka-studio-v1|{}|{}|{}",
        std::env::consts::OS,
        std::env::consts::ARCH,
        salt
    );
    hash_machine_fingerprint(&material)
}

fn build_local_device_seed() -> String {
    let host = std::env::var("COMPUTERNAME")
        .or_else(|_| std::env::var("HOSTNAME"))
        .unwrap_or_else(|_| "local-host".to_string());
    let user = std::env::var("USERNAME")
        .or_else(|_| std::env::var("USER"))
        .unwrap_or_else(|_| "creator".to_string());
    let arch = std::env::var("PROCESSOR_IDENTIFIER")
        .unwrap_or_else(|_| std::env::consts::ARCH.to_string());
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let pid = std::process::id();
    let mut hasher = Sha256::new();
    hasher.update(format!("{host}|{user}|{arch}|{nanos}|{pid}").as_bytes());
    let digest = hasher.finalize();
    let mut hex = String::with_capacity(32);
    for byte in &digest[..16] {
        use std::fmt::Write;
        let _ = write!(&mut hex, "{byte:02x}");
    }
    hex
}

/// 将购买邮箱脱敏为 `k***2@outlook.com` 格式，避免明文邮箱写入离线证书载荷。
pub fn mask_email(email: &str) -> String {
    let trimmed = email.trim();
    let Some((local, domain)) = trimmed.split_once('@') else {
        return "***".to_string();
    };
    let chars: Vec<char> = local.chars().collect();
    let masked_local = match chars.len() {
        0 => "***".to_string(),
        1 => format!("{}***", chars[0]),
        2 => format!("{}***{}", chars[0], chars[1]),
        _ => format!("{}***{}", chars[0], chars[chars.len() - 1]),
    };
    format!("{masked_local}@{domain}")
}

/// 获取当前 Unix UTC 秒级时间戳。
pub fn current_unix_secs() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

/// 将 Unix UTC 秒级时间戳格式化为 RFC3339 字符串（`YYYY-MM-DDTHH:MM:SSZ`），零外部时间依赖。
pub fn format_unix_secs_rfc3339(unix_secs: i64) -> String {
    let days = unix_secs.div_euclid(86_400);
    let secs_of_day = unix_secs.rem_euclid(86_400);
    let hour = secs_of_day / 3600;
    let minute = (secs_of_day % 3600) / 60;
    let second = secs_of_day % 60;

    // Howard Hinnant civil_from_days 算法
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = if m <= 2 { y + 1 } else { y };

    format!("{year:04}-{m:02}-{d:02}T{hour:02}:{minute:02}:{second:02}Z")
}

/// 解析常见 ISO-8601 / RFC3339 时间戳为 Unix UTC 秒数（支持 `Z`、小数秒、`±HH:MM` 与纯日期 `YYYY-MM-DD`）。
pub fn parse_rfc3339_utc_epoch_secs(raw: &str) -> Option<i64> {
    let trimmed = raw.trim();
    if trimmed.len() < 10 {
        return None;
    }
    let bytes = trimmed.as_bytes();
    if bytes.get(4) != Some(&b'-') || bytes.get(7) != Some(&b'-') {
        return None;
    }
    let year: i64 = trimmed.get(0..4)?.parse().ok()?;
    let month: u32 = trimmed.get(5..7)?.parse().ok()?;
    let day: u32 = trimmed.get(8..10)?.parse().ok()?;
    if !(1..=12).contains(&month) || !(1..=31).contains(&day) {
        return None;
    }
    let max_day = days_in_month(year, month);
    if day > max_day {
        return None;
    }

    let (hour, minute, second, tz_offset_secs) = if trimmed.len() == 10 {
        // 纯日期按当日 23:59:59 UTC 处理
        (23i64, 59i64, 59i64, 0i64)
    } else {
        let sep = bytes.get(10).copied()?;
        if sep != b'T' && sep != b't' && sep != b' ' {
            return None;
        }
        let time_and_tz = trimmed.get(11..)?;
        if time_and_tz.len() < 8 {
            return None;
        }
        let tb = time_and_tz.as_bytes();
        if tb.get(2) != Some(&b':') || tb.get(5) != Some(&b':') {
            return None;
        }
        let h: i64 = time_and_tz.get(0..2)?.parse().ok()?;
        let m: i64 = time_and_tz.get(3..5)?.parse().ok()?;
        let s: i64 = time_and_tz.get(6..8)?.parse().ok()?;
        if !(0..=23).contains(&h) || !(0..=59).contains(&m) || !(0..=60).contains(&s) {
            return None;
        }

        let mut rest = time_and_tz.get(8..).unwrap_or("");
        if let Some(after_dot) = rest.strip_prefix('.') {
            let frac_len = after_dot
                .bytes()
                .take_while(|b| b.is_ascii_digit())
                .count();
            rest = &after_dot[frac_len..];
        }

        let offset = if rest.is_empty() || rest == "Z" || rest == "z" {
            0i64
        } else if (rest.starts_with('+') || rest.starts_with('-')) && rest.len() == 6 {
            let sign = if rest.starts_with('+') { 1i64 } else { -1i64 };
            if rest.as_bytes()[3] != b':' {
                return None;
            }
            let oh: i64 = rest.get(1..3)?.parse().ok()?;
            let om: i64 = rest.get(4..6)?.parse().ok()?;
            if !(0..=23).contains(&oh) || !(0..=59).contains(&om) {
                return None;
            }
            sign * (oh * 3600 + om * 60)
        } else {
            return None;
        };
        (h, m, s, offset)
    };

    let days = days_from_civil(year, month as i64, day as i64);
    Some(days * 86_400 + hour * 3600 + minute * 60 + second - tz_offset_secs)
}

fn is_leap_year(year: i64) -> bool {
    (year % 4 == 0 && year % 100 != 0) || (year % 400 == 0)
}

fn days_in_month(year: i64, month: u32) -> u32 {
    match month {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 => {
            if is_leap_year(year) {
                29
            } else {
                28
            }
        }
        _ => 0,
    }
}

fn days_from_civil(year: i64, month: i64, day: i64) -> i64 {
    let y = year - i64::from(month <= 2);
    let era = if y >= 0 { y } else { y - 399 } / 400;
    let yoe = y - era * 400;
    let doy = (153 * (month + if month > 2 { -3 } else { 9 }) + 2) / 5 + day - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + doe - 719_468
}

/// 单机开发与开放阶段默认返回的本地全功能开放状态。
pub fn default_dev_license_status_with_machine(machine_id_hash: &str) -> LicenseStatus {
    LicenseStatus {
        edition: "本地全功能开放版".to_string(),
        active: true,
        summary: "当前处于单机全功能开放模式；本地文件永久归属用户，Ed25519 离线买断验签引擎已就绪。"
            .to_string(),
        mode: MODE_DEV_UNLOCKED.to_string(),
        machine_id_hash: machine_id_hash.to_string(),
        license_id: None,
        email_masked: None,
        activated_at: None,
        expires_at: None,
    }
}

/// 兼容旧接口：返回不含具体配置目录设备指纹的默认开发开放状态。
pub fn default_dev_license_status() -> LicenseStatus {
    default_dev_license_status_with_machine("")
}

/// 使用 Ed25519 私钥签发标准 `KOKA1.<base64url_payload>.<base64url_signature>` 离线证书令牌。
///
/// 由独立激活后端与单元测试共同复用，保证前后端证书格式单一权威。
pub fn sign_license_payload(
    signing_key: &SigningKey,
    payload: &LicensePayload,
) -> Result<String, String> {
    if payload.license_id.trim().is_empty() || payload.edition.trim().is_empty() {
        return Err("签发证书失败：证书编号与版本标识不能为空".to_string());
    }
    let payload_bytes =
        serde_json::to_vec(payload).map_err(|e| format!("序列化许可证载荷失败: {e}"))?;
    let signature = signing_key.sign(&payload_bytes);
    let payload_b64 = URL_SAFE_NO_PAD.encode(&payload_bytes);
    let sig_b64 = URL_SAFE_NO_PAD.encode(signature.to_bytes());
    Ok(format!("{LICENSE_TOKEN_PREFIX}.{payload_b64}.{sig_b64}"))
}

fn decode_base64url_flexible(segment: &str, field_label: &str) -> Result<Vec<u8>, String> {
    let clean = segment.trim().trim_end_matches('=');
    if clean.is_empty() {
        return Err(format!("许可证{field_label}段不能为空"));
    }
    URL_SAFE_NO_PAD
        .decode(clean.as_bytes())
        .map_err(|e| format!("许可证{field_label} Base64URL 解码失败: {e}"))
}

/// 校验 `KOKA1.<base64url_payload>.<base64url_signature>` 格式的离线买断证书令牌。
///
/// 签名原文定义为解码后的 UTF-8 JSON `payload` 字节序列（同时兼容对 `"KOKA1.<base64url_payload>"` 签名的令牌）。
pub fn verify_license_token(
    token: &str,
    public_key_bytes: &[u8; 32],
) -> Result<LicensePayload, String> {
    let trimmed = token.trim();
    if trimmed.is_empty() {
        return Err("许可证密钥不能为空".to_string());
    }

    let parts: Vec<&str> = trimmed.split('.').collect();
    if parts.len() != 3 || parts[0] != LICENSE_TOKEN_PREFIX {
        return Err(
            "许可证格式无效，应为 KOKA1.<base64url_payload>.<base64url_signature>".to_string(),
        );
    }

    let payload_b64 = parts[1];
    let sig_b64 = parts[2];

    let payload_bytes = decode_base64url_flexible(payload_b64, "载荷")?;
    let sig_bytes = decode_base64url_flexible(sig_b64, "签名")?;

    let signature = Signature::from_slice(&sig_bytes)
        .map_err(|_| "许可证签名长度无效（需 64 字节 Ed25519 签名）".to_string())?;
    let verifying_key = VerifyingKey::from_bytes(public_key_bytes)
        .map_err(|e| format!("公钥格式无效: {e}"))?;

    let signing_input = format!("{LICENSE_TOKEN_PREFIX}.{payload_b64}");
    let verified = verifying_key.verify(&payload_bytes, &signature).is_ok()
        || verifying_key
            .verify(signing_input.as_bytes(), &signature)
            .is_ok();
    if !verified {
        return Err("许可证 Ed25519 签名校验未通过，证书可能已被篡改或公钥不匹配".to_string());
    }

    let payload: LicensePayload = serde_json::from_slice(&payload_bytes)
        .map_err(|e| format!("许可证载荷 JSON 解析失败: {e}"))?;
    if payload.license_id.trim().is_empty() || payload.edition.trim().is_empty() {
        return Err("许可证载荷缺少必填的证书编号或版本标识".to_string());
    }

    Ok(payload)
}

/// 校验证书签名并核对可选的设备指纹绑定关系。
///
/// 当证书中 `machine_id_hash` 为 `None` 或空串时视为通用离线证书；
/// 若携带了设备指纹，则必须与当前设备指纹一致，防止跨设备未授权复制。
pub fn verify_license_for_device(
    token: &str,
    public_key_bytes: &[u8; 32],
    current_machine_id_hash: &str,
) -> Result<LicensePayload, String> {
    let payload = verify_license_token(token, public_key_bytes)?;
    if let Some(bound_fp) = payload
        .machine_id_hash
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        let current_fp = current_machine_id_hash.trim();
        if !current_fp.is_empty() && !bound_fp.eq_ignore_ascii_case(current_fp) {
            return Err(format!(
                "该离线证书已绑定至设备 {}，与本机设备指纹 {} 不匹配，请先在原设备解绑或重新签发。",
                bound_fp, current_fp
            ));
        }
    }
    Ok(payload)
}

/// 在指定参考时间点下，将验签通过的 `LicensePayload` 映射为四态授权状态机 `LicenseStatus`。
pub fn status_from_payload_at(
    payload: &LicensePayload,
    current_machine_id_hash: &str,
    now_unix_secs: i64,
) -> LicenseStatus {
    let expires_clean = payload
        .expires_at
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(ToOwned::to_owned);

    let effective_machine = if current_machine_id_hash.trim().is_empty() {
        payload.machine_id_hash.clone().unwrap_or_default()
    } else {
        current_machine_id_hash.to_string()
    };

    if let Some(ref exp) = expires_clean {
        if let Some(exp_ts) = parse_rfc3339_utc_epoch_secs(exp) {
            if exp_ts < now_unix_secs {
                return LicenseStatus {
                    edition: payload.edition.clone(),
                    active: false,
                    summary: format!(
                        "离线授权已到期（{} · 编号 {} · 有效期至 {}）；本地项目文件永久可读可导出，导入有效或永久买断证书即可恢复。",
                        payload.email_masked, payload.license_id, exp
                    ),
                    mode: MODE_EXPIRED_READ_ONLY.to_string(),
                    machine_id_hash: effective_machine,
                    license_id: Some(payload.license_id.clone()),
                    email_masked: Some(payload.email_masked.clone()),
                    activated_at: Some(payload.issued_at.clone()),
                    expires_at: expires_clean,
                };
            }
        }
        return LicenseStatus {
            edition: payload.edition.clone(),
            active: true,
            summary: format!(
                "已激活离线试用/限时授权（{} · 编号 {} · 有效期至 {}）",
                payload.email_masked, payload.license_id, exp
            ),
            mode: MODE_TRIAL.to_string(),
            machine_id_hash: effective_machine,
            license_id: Some(payload.license_id.clone()),
            email_masked: Some(payload.email_masked.clone()),
            activated_at: Some(payload.issued_at.clone()),
            expires_at: expires_clean,
        };
    }

    let is_trial_edition = payload.edition.contains("试用")
        || payload.edition.to_ascii_lowercase().contains("trial");
    let mode = if is_trial_edition {
        MODE_TRIAL
    } else {
        MODE_BUYOUT_ACTIVATED
    };

    LicenseStatus {
        edition: payload.edition.clone(),
        active: true,
        summary: format!(
            "已激活永久买断授权（{} · 编号 {}）",
            payload.email_masked, payload.license_id
        ),
        mode: mode.to_string(),
        machine_id_hash: effective_machine,
        license_id: Some(payload.license_id.clone()),
        email_masked: Some(payload.email_masked.clone()),
        activated_at: Some(payload.issued_at.clone()),
        expires_at: None,
    }
}

/// 将验签通过的 `LicensePayload` 转换为当前时刻的前端展示 `LicenseStatus`。
pub fn status_from_payload(
    payload: &LicensePayload,
    current_machine_id_hash: &str,
) -> LicenseStatus {
    status_from_payload_at(payload, current_machine_id_hash, current_unix_secs())
}

/// 从配置目录读取 `license.txt` 并返回当前授权状态；未安装证书或证书失效时安全回退到本地全功能开放状态。
pub fn load_license_status_from_dir(
    config_dir: &Path,
    public_key_bytes: &[u8; 32],
) -> LicenseStatus {
    let machine_id_hash = get_or_create_machine_id_hash(config_dir);
    let path = config_dir.join(LICENSE_FILE);
    let Ok(raw) = fs::read_to_string(&path) else {
        return default_dev_license_status_with_machine(&machine_id_hash);
    };
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return default_dev_license_status_with_machine(&machine_id_hash);
    }
    match verify_license_for_device(trimmed, public_key_bytes, &machine_id_hash) {
        Ok(payload) => status_from_payload(&payload, &machine_id_hash),
        Err(_) => default_dev_license_status_with_machine(&machine_id_hash),
    }
}

/// 校验并持久化激活离线许可证密钥至 `config_dir/license.txt`。
pub fn activate_license_in_dir(
    config_dir: &Path,
    token: &str,
    public_key_bytes: &[u8; 32],
) -> Result<LicenseStatus, String> {
    let trimmed = token.trim();
    let machine_id_hash = get_or_create_machine_id_hash(config_dir);
    let payload = verify_license_for_device(trimmed, public_key_bytes, &machine_id_hash)?;
    let status = status_from_payload(&payload, &machine_id_hash);
    if status.mode == MODE_EXPIRED_READ_ONLY {
        return Err(format!(
            "该离线证书已超过有效期（{}），无法用于新激活，请续期或导入永久买断证书。",
            payload.expires_at.as_deref().unwrap_or("已过期")
        ));
    }
    fs::create_dir_all(config_dir).map_err(|e| format!("创建配置目录失败: {e}"))?;
    fs::write(config_dir.join(LICENSE_FILE), trimmed)
        .map_err(|e| format!("保存离线许可证失败: {e}"))?;
    Ok(status)
}

/// 移除本机已保存的离线许可证并恢复默认开发开放状态。
pub fn deactivate_license_in_dir(config_dir: &Path) -> Result<LicenseStatus, String> {
    let machine_id_hash = get_or_create_machine_id_hash(config_dir);
    let path = config_dir.join(LICENSE_FILE);
    if path.exists() {
        fs::remove_file(&path).map_err(|e| format!("移除本地许可证文件失败: {e}"))?;
    }
    Ok(default_dev_license_status_with_machine(&machine_id_hash))
}

/// 使用激活码向自托管激活服务端在线换取 Ed25519 离线买断证书，并在本地使用内置公钥二次验签后落盘。
#[cfg(feature = "online-client")]
pub async fn activate_online_in_dir(
    config_dir: &Path,
    server_url: &str,
    activation_code: &str,
    email: Option<&str>,
    public_key_bytes: &[u8; 32],
) -> Result<LicenseStatus, String> {
    let base = server_url.trim().trim_end_matches('/');
    if !(base.starts_with("http://") || base.starts_with("https://")) {
        return Err("激活服务器地址无效，必须以 http:// 或 https:// 开头".to_string());
    }
    let code = activation_code.trim();
    if code.is_empty() {
        return Err("买断激活码不能为空".to_string());
    }

    let machine_id_hash = get_or_create_machine_id_hash(config_dir);
    let endpoint = format!("{base}/api/v1/licenses/activate");
    let req_body = ActivateLicenseRequest {
        activation_code: code.to_string(),
        machine_id_hash: machine_id_hash.clone(),
        email: email
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(ToOwned::to_owned),
    };

    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(15))
        .build()
        .map_err(|e| format!("初始化在线激活客户端失败: {e}"))?;

    let resp = client
        .post(&endpoint)
        .json(&req_body)
        .send()
        .await
        .map_err(|e| format!("无法连接激活服务器 ({endpoint}): {e}"))?;

    let status_code = resp.status();
    let body_text = resp
        .text()
        .await
        .map_err(|e| format!("读取激活服务器响应失败: {e}"))?;

    if !status_code.is_success() {
        let server_msg = serde_json::from_str::<serde_json::Value>(&body_text)
            .ok()
            .and_then(|v| {
                v.get("error")
                    .or_else(|| v.get("message"))
                    .and_then(|m| m.as_str())
                    .map(ToOwned::to_owned)
            })
            .unwrap_or_else(|| body_text.clone());
        return Err(format!(
            "激活服务器拒绝请求 (HTTP {}): {}",
            status_code.as_u16(),
            server_msg
        ));
    }

    let parsed: ActivateLicenseResponse = serde_json::from_str(&body_text)
        .map_err(|e| format!("解析激活服务器证书响应失败: {e}"))?;

    activate_license_in_dir(config_dir, &parsed.license_token, public_key_bytes)
}

/// 向自托管激活服务端发起设备解绑请求以释放买断激活码名额。
#[cfg(feature = "online-client")]
pub async fn deactivate_online(
    server_url: &str,
    activation_code: &str,
    machine_id_hash: &str,
) -> Result<DeactivateLicenseResponse, String> {
    let base = server_url.trim().trim_end_matches('/');
    if !(base.starts_with("http://") || base.starts_with("https://")) {
        return Err("激活服务器地址无效，必须以 http:// 或 https:// 开头".to_string());
    }
    let endpoint = format!("{base}/api/v1/licenses/deactivate");
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(15))
        .build()
        .map_err(|e| format!("初始化解绑客户端失败: {e}"))?;

    let resp = client
        .post(&endpoint)
        .json(&DeactivateLicenseRequest {
            activation_code: activation_code.trim().to_string(),
            machine_id_hash: machine_id_hash.trim().to_string(),
        })
        .send()
        .await
        .map_err(|e| format!("连接解绑服务失败 ({endpoint}): {e}"))?;

    let status_code = resp.status();
    let body_text = resp
        .text()
        .await
        .map_err(|e| format!("读取解绑响应失败: {e}"))?;

    if !status_code.is_success() {
        let server_msg = serde_json::from_str::<serde_json::Value>(&body_text)
            .ok()
            .and_then(|v| {
                v.get("error")
                    .or_else(|| v.get("message"))
                    .and_then(|m| m.as_str())
                    .map(ToOwned::to_owned)
            })
            .unwrap_or_else(|| body_text.clone());
        return Err(format!(
            "服务端解绑失败 (HTTP {}): {}",
            status_code.as_u16(),
            server_msg
        ));
    }

    serde_json::from_str(&body_text).map_err(|e| format!("解析解绑响应失败: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_keypair() -> (SigningKey, [u8; 32]) {
        let secret: [u8; 32] = [
            0x42, 0x19, 0x7a, 0xc3, 0x8e, 0x55, 0x10, 0x9b, 0xdd, 0x24, 0x67, 0xfe, 0x08, 0x31,
            0xa5, 0xbc, 0x91, 0x04, 0x2e, 0x7d, 0x63, 0xb8, 0xc9, 0x12, 0x5f, 0x80, 0x3a, 0xe7,
            0x4d, 0x99, 0x1b, 0x6e,
        ];
        let signing_key = SigningKey::from_bytes(&secret);
        let pub_bytes = signing_key.verifying_key().to_bytes();
        (signing_key, pub_bytes)
    }

    fn temp_dir(name: &str) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "koka_license_{name}_{}_{}",
            std::process::id(),
            current_unix_secs()
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn valid_key_signs_verifies_and_persists_buyout_license() {
        assert!(VerifyingKey::from_bytes(&DEFAULT_PUBLIC_KEY_BYTES).is_ok());
        let fp = hash_machine_fingerprint("WIN-HOST-01");
        assert!(fp.starts_with("sha256:") && fp.len() == 23);

        let dir = temp_dir("buyout");
        let machine_fp = get_or_create_machine_id_hash(&dir);
        assert!(machine_fp.starts_with("sha256:") && machine_fp.len() == 23);
        // 同一配置目录重复调用稳定一致
        assert_eq!(get_or_create_machine_id_hash(&dir), machine_fp);

        let (signing_key, pub_bytes) = sample_keypair();
        let expected = LicensePayload {
            license_id: "KOKA-2026-0001".to_string(),
            edition: "个人永久买断版".to_string(),
            email_masked: mask_email("koka2996978242@outlook.com"),
            machine_id_hash: Some(machine_fp.clone()),
            issued_at: "2026-12-23T00:00:00Z".to_string(),
            expires_at: None,
        };
        assert_eq!(expected.email_masked, "k***2@outlook.com");

        let token = sign_license_payload(&signing_key, &expected).unwrap();
        let verified = verify_license_for_device(&token, &pub_bytes, &machine_fp).unwrap();
        assert_eq!(verified, expected);

        let activated = activate_license_in_dir(&dir, &token, &pub_bytes).unwrap();
        assert!(activated.active);
        assert_eq!(activated.mode, MODE_BUYOUT_ACTIVATED);
        assert_eq!(activated.edition, "个人永久买断版");
        assert_eq!(activated.license_id.as_deref(), Some("KOKA-2026-0001"));
        assert_eq!(activated.machine_id_hash, machine_fp);
        assert_eq!(load_license_status_from_dir(&dir, &pub_bytes), activated);

        let reset = deactivate_license_in_dir(&dir).unwrap();
        assert_eq!(reset.mode, MODE_DEV_UNLOCKED);
        assert_eq!(reset.machine_id_hash, machine_fp);
        assert!(reset.active);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn device_mismatch_is_rejected() {
        let (signing_key, pub_bytes) = sample_keypair();
        let payload = LicensePayload {
            license_id: "KOKA-2026-0003".to_string(),
            edition: "个人永久买断版".to_string(),
            email_masked: "u***r@example.com".to_string(),
            machine_id_hash: Some("sha256:1111222233334444".to_string()),
            issued_at: "2026-12-23T00:00:00Z".to_string(),
            expires_at: None,
        };
        let token = sign_license_payload(&signing_key, &payload).unwrap();
        let err =
            verify_license_for_device(&token, &pub_bytes, "sha256:aaaa999988887777").unwrap_err();
        assert!(err.contains("不匹配"));
    }

    #[test]
    fn trial_and_expired_read_only_states_transition_correctly() {
        let (signing_key, pub_bytes) = sample_keypair();
        let dir = temp_dir("expiry");
        let machine_fp = get_or_create_machine_id_hash(&dir);

        let trial_payload = LicensePayload {
            license_id: "KOKA-TRIAL-01".to_string(),
            edition: "限时体验版".to_string(),
            email_masked: "t***t@example.com".to_string(),
            machine_id_hash: Some(machine_fp.clone()),
            issued_at: "2026-12-01T00:00:00Z".to_string(),
            expires_at: Some("2026-12-31T23:59:59Z".to_string()),
        };

        let before_exp = parse_rfc3339_utc_epoch_secs("2026-12-15T12:00:00Z").unwrap();
        let after_exp = parse_rfc3339_utc_epoch_secs("2027-01-01T00:00:01Z").unwrap();

        let trial_status = status_from_payload_at(&trial_payload, &machine_fp, before_exp);
        assert!(trial_status.active);
        assert_eq!(trial_status.mode, MODE_TRIAL);

        let expired_status = status_from_payload_at(&trial_payload, &machine_fp, after_exp);
        assert!(!expired_status.active);
        assert_eq!(expired_status.mode, MODE_EXPIRED_READ_ONLY);
        assert!(expired_status.summary.contains("永久可读可导出"));

        // 签发一个早已过期的证书，直接调用新激活应被拒绝；但若已存于本地则安全呈现只读降级状态
        let old_payload = LicensePayload {
            expires_at: Some("2020-01-01T00:00:00Z".to_string()),
            ..trial_payload
        };
        let old_token = sign_license_payload(&signing_key, &old_payload).unwrap();
        let act_err = activate_license_in_dir(&dir, &old_token, &pub_bytes).unwrap_err();
        assert!(act_err.contains("有效期"));

        fs::write(dir.join(LICENSE_FILE), &old_token).unwrap();
        let loaded = load_license_status_from_dir(&dir, &pub_bytes);
        assert_eq!(loaded.mode, MODE_EXPIRED_READ_ONLY);
        assert!(!loaded.active);

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn rfc3339_parse_and_format_roundtrip() {
        let ts = parse_rfc3339_utc_epoch_secs("2026-12-23T13:45:00Z").unwrap();
        assert_eq!(format_unix_secs_rfc3339(ts), "2026-12-23T13:45:00Z");

        // 带东八区偏移应等于对应 UTC 时间
        let ts_cn = parse_rfc3339_utc_epoch_secs("2026-12-23T21:45:00+08:00").unwrap();
        assert_eq!(ts_cn, ts);

        // 非法闰日应返回 None
        assert!(parse_rfc3339_utc_epoch_secs("2026-02-29T00:00:00Z").is_none());
        assert!(parse_rfc3339_utc_epoch_secs("2024-02-29T00:00:00Z").is_some());
    }

    #[test]
    fn tampered_payload_is_rejected() {
        let (signing_key, pub_bytes) = sample_keypair();
        let original = LicensePayload {
            license_id: "KOKA-2026-0002".to_string(),
            edition: "试用版".to_string(),
            email_masked: "u***r@example.com".to_string(),
            machine_id_hash: None,
            issued_at: "2026-12-23T00:00:00Z".to_string(),
            expires_at: Some("2027-01-23T00:00:00Z".to_string()),
        };
        let token = sign_license_payload(&signing_key, &original).unwrap();
        let parts: Vec<&str> = token.split('.').collect();

        // 篡改载荷中的版本与过期时间，保留原始签名
        let mut forged = original.clone();
        forged.edition = "个人永久买断版".to_string();
        forged.expires_at = None;
        let forged_b64 = URL_SAFE_NO_PAD.encode(serde_json::to_vec(&forged).unwrap());
        let tampered_token = format!("{}.{}.{}", parts[0], forged_b64, parts[2]);

        let err = verify_license_token(&tampered_token, &pub_bytes).unwrap_err();
        assert!(err.contains("签名校验未通过"));
    }

    #[test]
    fn malformed_tokens_are_rejected() {
        let (_, pub_bytes) = sample_keypair();
        assert!(verify_license_token("", &pub_bytes).is_err());
        assert!(verify_license_token("KOKA2.abc.def", &pub_bytes).is_err());
        assert!(verify_license_token("KOKA1.only_two_segments", &pub_bytes).is_err());
        assert!(verify_license_token("KOKA1.a.b.c", &pub_bytes).is_err());
        assert!(verify_license_token("KOKA1.!!!not_base64!!!.abc", &pub_bytes).is_err());
        // 合法 Base64URL 但签名不足 64 字节
        let short_payload = URL_SAFE_NO_PAD.encode(b"{}");
        let short_sig = URL_SAFE_NO_PAD.encode([0u8; 16]);
        assert!(verify_license_token(
            &format!("KOKA1.{short_payload}.{short_sig}"),
            &pub_bytes
        )
        .is_err());
    }
}
