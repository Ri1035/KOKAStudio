//! 「检查更新」的 Gitee 请求。
//!
//! 放在 Rust 侧而不是 WebView 的 `fetch`：Gitee API 没有开 CORS，
//! 浏览器的跨域请求会被拦；Rust 不受这个限制，也不需要令牌。
//! 只读取公开的 latest release。

use reqwest::header::ACCEPT;

const LATEST_RELEASE_URL: &str =
    "https://gitee.com/api/v5/repos/Ri1035/WOC-Studio-Ri/releases/latest";
const RELEASE_PAGE_BASE: &str = "https://gitee.com/Ri1035/WOC-Studio-Ri/releases/tag/";

/// 把 Gitee 的 release 归一成前端认识的形状。
///
/// Gitee API 不返回 `html_url`，这里按 tag 拼发布页；前端解析器也保留同样的兜底。
fn release_payload(tag: &str, name: &str) -> String {
    serde_json::json!({
        "tag_name": tag,
        "html_url": format!("{RELEASE_PAGE_BASE}{tag}"),
        "name": name,
    })
    .to_string()
}

#[tauri::command]
pub async fn latest_release() -> Result<String, String> {
    let client = reqwest::Client::builder()
        .user_agent(format!("WOC-Studio-Ri/{}", env!("CARGO_PKG_VERSION")))
        .build()
        .map_err(|err| format!("创建网络客户端失败：{err}"))?;

    let response = client
        .get(LATEST_RELEASE_URL)
        .header(ACCEPT, "application/json")
        .send()
        .await
        .map_err(|err| format!("连不上 Gitee：{err}"))?;

    let status = response.status();
    let body = response
        .text()
        .await
        .map_err(|err| format!("读取 Gitee 响应失败：{err}"))?;

    if !status.is_success() {
        // Gitee 的错误正文通常有 message；带回去比只报状态码有用。
        let message = serde_json::from_str::<serde_json::Value>(&body)
            .ok()
            .and_then(|value| {
                value
                    .get("message")
                    .and_then(|message| message.as_str())
                    .map(str::to_owned)
            })
            .unwrap_or_else(|| body.chars().take(200).collect());
        return Err(format!("Gitee 返回 {status}：{message}"));
    }

    let value: serde_json::Value =
        serde_json::from_str(&body).map_err(|err| format!("Gitee 返回的数据格式不对：{err}"))?;
    let tag = value
        .get("tag_name")
        .and_then(|tag| tag.as_str())
        .unwrap_or("")
        .trim();
    if tag.is_empty() {
        return Err("Gitee 没有返回有效的 release".into());
    }
    let name = value
        .get("name")
        .and_then(|name| name.as_str())
        .unwrap_or("");

    Ok(release_payload(tag, name))
}

#[cfg(test)]
mod tests {
    use super::release_payload;

    #[test]
    fn builds_release_page_from_tag() {
        let payload = release_payload("v3.2", "v3.2");
        let value: serde_json::Value = serde_json::from_str(&payload).unwrap();
        assert_eq!(value["tag_name"], "v3.2");
        assert_eq!(
            value["html_url"],
            "https://gitee.com/Ri1035/WOC-Studio-Ri/releases/tag/v3.2"
        );
        assert_eq!(value["name"], "v3.2");
    }
}
