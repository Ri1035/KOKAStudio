# KOKAStudio 轻量级买断授权激活后端 (`koka-license-server`)

基于 **Rust + Axum 0.8 + SQLite + Ed25519** 的独立轻量级商业化授权服务端，专为 **本地优先、一次买断、离线验签** 架构设计：

- 仅需 **1 核 512MB 内存** 即可长期稳定运行，单二进制零运行时依赖。
- 仅在首次激活、换机解绑与发卡平台支付回调时访问本服务；证书一旦签发落盘，桌面端即永久在本地使用 Ed25519 公钥离线验签，**绝不强依赖联网，也不锁用户本地项目文件**。
- 与桌面端共享 `crates/studio-protocol` 协议结构与 `crates/studio-license` 证书签名/脱敏逻辑，零协议漂移。

---

## 1. HTTP 接口清单

| 方法 | 路径 | 说明 |
| :--- | :--- | :--- |
| `GET` | `/health` | 健康检查，返回服务版本与当前 Ed25519 验签公钥（HEX）。 |
| `POST` | `/api/v1/orders/webhook` | 外部发卡平台 / 商城支付完成回调（需请求头 `X-Koka-Webhook-Secret`），按 `orderId` 幂等签发 `KOKA-XXXX-XXXX-XXXX` 买断激活码。 |
| `POST` | `/api/v1/licenses/activate` | 桌面端携带 `activationCode` + `machineIdHash` 在线换取 Ed25519 离线买断证书（`KOKA1.<payload>.<sig>`）；同设备重复激活幂等续签，超额返回 `409 Conflict`。 |
| `POST` | `/api/v1/licenses/deactivate` | 解绑指定 `activationCode` 下的某台 `machineIdHash` 设备，立即释放名额供新电脑绑定。 |

---

## 2. 环境变量配置

| 环境变量 | 是否必填 | 默认值 | 说明 |
| :--- | :--- | :--- | :--- |
| `KOKA_BIND_ADDR` | 否 | `0.0.0.0:8787` | HTTP 监听地址与端口 |
| `KOKA_DB_PATH` | 否 | `data/license_server.db` | SQLite 数据文件路径 |
| `KOKA_WEBHOOK_SECRET` | **生产必填** | 启动随机生成临时开发密钥 | 发卡回调校验请求头 `X-Koka-Webhook-Secret` |
| `KOKA_SIGNING_KEY_HEX` | **生产必填** | 启动随机生成临时开发私钥 | 64 位小写十六进制（32 字节）Ed25519 私钥种子 |
| `KOKA_DEFAULT_MAX_DEVICES` | 否 | `3` | 每个买断激活码默认允许绑定的设备上限（范围 `1..=20`） |
| `KOKA_DEFAULT_EDITION` | 否 | `个人永久买断版` | 订单未指定版本时默认签发的授权版本名称 |

---

## 3. 本地构建、测试与部署

### 运行端到端集成测试

```powershell
cd server/license-server
cargo test
cargo clippy --all-targets -- -D warnings
```

### 发布构建并启动

```powershell
cd server/license-server
cargo build --release
$env:KOKA_BIND_ADDR = "127.0.0.1:8787"
$env:KOKA_WEBHOOK_SECRET = "请替换为高强度随机密钥"
$env:KOKA_SIGNING_KEY_HEX = "请替换为64位十六进制Ed25519私钥"
.\target\release\koka-license-server.exe
```

### 将生产公钥同步至桌面端

1. 妥善离线保管用于签发的 32 字节 Ed25519 私钥（切勿提交至任何代码仓库）。
2. 启动服务端后访问 `GET /health` 读取 `publicKeyHex`，将其对应的 32 字节数组更新到 `crates/studio-license/src/lib.rs` 的 `DEFAULT_PUBLIC_KEY_BYTES` 常量中重新打包桌面端即可。
