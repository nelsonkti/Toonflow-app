# 秀影月度套餐接入

## 配置

Web 端通过 `VITE_NEX_API_URL` 指向 `new-api`，默认开发环境使用 Vite 的 `/nex-api` 代理转发到 `http://127.0.0.1:3008`，生产环境回退到当前 Sotto 使用的 `https://nexapi.ehytech.com`。应用 ID 通过 `VITE_NEX_APP_ID` 配置，默认值为 `sotto-images`。如需更换本地后端地址，可设置 Vite 启动环境变量 `NEX_API_SERVER_ORIGIN`。

`new-api` 的 `sotto-images` 应用需要把秀影 Web 的来源加入应用允许来源，否则浏览器会被应用 CORS 拦截。支付、微信登录和订单回调仍由 `new-api` / `wx-union` 完成，秀影客户端不保存平台密钥，也不自行验签。

## 用户流程

1. 在账户中心打开“月度套餐”，使用微信扫码建立 Sotto 应用会话。
2. 从 `/api/apps/:app_id/subscription/plans` 加载月度计划；创建订单后优先使用后端返回的 `payment_url/payment_params` 打开支付页。
3. 支付完成后轮询 `/subscription/orders/:trade_no`，只有服务端订单状态为 `success` 才刷新订阅和模型。
4. 从 `/models` 读取应用可用模型，并用应用返回的 API Key 请求 `/v1/models` 合并目录；购买成功后可将模型同步为秀影内部的 `SottoSubscription` 兼容供应商。

## 兼容说明

本地秀影工作台不再展示旧账号密码登录、广告位、钱包充值或旧余额入口。公共 Web 多租户模式仍保留其既有会话账户组件，避免影响服务端的多租户认证链路；这不属于秀影扫码账户流程。

微信 JSAPI 订单如果只返回 `jsapi_config`，当前桌面 Web 会明确提示需要微信内支付；建议桌面端套餐配置优先提供 `epay:wxpay` 或 `epay:alipay`，移动端再接入微信 JSAPI SDK。
