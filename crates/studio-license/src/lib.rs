use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine;
use ed25519_dalek::{Signature, Verifier, VerifyingKey};
use sha2::{Digest, Sha256};
use std::fs;
use std::path::Path;
use studio_protocol::{LicensePayload, LicenseStatus};

/// 离线许可证持久化文件名（存放在应用配置目录）。
pub const LICENSE_FILE: &str = "license.txt";

/// 许可证令牌版本前缀：`KOKA1.<base64url_payload>.<base64url_signature>`。
pub const LICENSE_TOKEN_PREFIX: &str = "KOKA1";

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

/// 单机开发与开放阶段默认返回的本地全功能开放状态。
pub fn default_dev_license_status() -> LicenseStatus {
    LicenseStatus {
        edition: "本地全功能开放版".to_string(),
        active: true,
        summary: "当前处于单机全功能开放模式；Ed25519 离线买断验签引擎已就绪。".to_string(),
    }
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

/// 将验签通过的 `LicensePayload` 转换为前端展示的 `LicenseStatus`。
pub fn status_from_payload(payload: &LicensePayload) -> LicenseStatus {
    let summary = match &payload.expires_at {
        Some(exp) if !exp.trim().is_empty() => format!(
            "已激活离线授权（{} · 编号 {} · 有效期至 {}）",
            payload.email_masked, payload.license_id, exp
        ),
        _ => format!(
            "已激活永久买断授权（{} · 编号 {}）",
            payload.email_masked, payload.license_id
        ),
    };
    LicenseStatus {
        edition: payload.edition.clone(),
        active: true,
        summary,
    }
}

/// 从配置目录读取 `license.txt` 并返回当前授权状态；未安装证书时返回本地全功能开放状态。
pub fn load_license_status_from_dir(
    config_dir: &Path,
    public_key_bytes: &[u8; 32],
) -> LicenseStatus {
    let path = config_dir.join(LICENSE_FILE);
    let Ok(raw) = fs::read_to_string(&path) else {
        return default_dev_license_status();
    };
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return default_dev_license_status();
    }
    match verify_license_token(trimmed, public_key_bytes) {
        Ok(payload) => status_from_payload(&payload),
        Err(_) => default_dev_license_status(),
    }
}

/// 校验并持久化激活离线许可证密钥至 `config_dir/license.txt`。
pub fn activate_license_in_dir(
    config_dir: &Path,
    token: &str,
    public_key_bytes: &[u8; 32],
) -> Result<LicenseStatus, String> {
    let trimmed = token.trim();
    let payload = verify_license_token(trimmed, public_key_bytes)?;
    fs::create_dir_all(config_dir).map_err(|e| format!("创建配置目录失败: {e}"))?;
    fs::write(config_dir.join(LICENSE_FILE), trimmed)
        .map_err(|e| format!("保存离线许可证失败: {e}"))?;
    Ok(status_from_payload(&payload))
}

/// 移除本机已保存的离线许可证并恢复默认开发开放状态。
pub fn deactivate_license_in_dir(config_dir: &Path) -> Result<LicenseStatus, String> {
    let path = config_dir.join(LICENSE_FILE);
    if path.exists() {
        fs::remove_file(&path).map_err(|e| format!("移除本地许可证文件失败: {e}"))?;
    }
    Ok(default_dev_license_status())
}

#[cfg(test)]
mod tests {
    use super::*;
    use ed25519_dalek::{Signer, SigningKey};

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

    fn sign_test_token(signing_key: &SigningKey, payload: &LicensePayload) -> String {
        let payload_bytes = serde_json::to_vec(payload).unwrap();
        let sig = signing_key.sign(&payload_bytes);
        let payload_b64 = URL_SAFE_NO_PAD.encode(&payload_bytes);
        let sig_b64 = URL_SAFE_NO_PAD.encode(sig.to_bytes());
        format!("{LICENSE_TOKEN_PREFIX}.{payload_b64}.{sig_b64}")
    }

    #[test]
    fn valid_key_signs_and_verifies_license_token() {
        assert!(VerifyingKey::from_bytes(&DEFAULT_PUBLIC_KEY_BYTES).is_ok());
        let fp = hash_machine_fingerprint("WIN-HOST-01");
        assert!(fp.starts_with("sha256:") && fp.len() == 23);

        let (signing_key, pub_bytes) = sample_keypair();
        let expected = LicensePayload {
            license_id: "KOKA-2026-0001".to_string(),
            edition: "个人永久买断版".to_string(),
            email_masked: "k***a@outlook.com".to_string(),
            machine_id_hash: Some("sha256:9f86d081".to_string()),
            issued_at: "2026-12-23T00:00:00Z".to_string(),
            expires_at: None,
        };
        let token = sign_test_token(&signing_key, &expected);
        let verified = verify_license_token(&token, &pub_bytes).unwrap();
        assert_eq!(verified, expected);

        let dir = std::env::temp_dir().join(format!(
            "koka_license_test_{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&dir);
        let activated = activate_license_in_dir(&dir, &token, &pub_bytes).unwrap();
        assert!(activated.active);
        assert_eq!(activated.edition, "个人永久买断版");
        assert_eq!(load_license_status_from_dir(&dir, &pub_bytes), activated);

        let reset = deactivate_license_in_dir(&dir).unwrap();
        assert_eq!(reset, default_dev_license_status());
        let _ = fs::remove_dir_all(&dir);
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
        let token = sign_test_token(&signing_key, &original);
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
