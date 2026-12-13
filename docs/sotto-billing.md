# 秀影月度套餐接入

## 配置

Web 端通过 `VITE_NEX_API_URL` 指向 `new-api`，默认开发环境使用 Vite 的 `/nex-api` 代理转发到 `http://127.0.0.1:3008`，生产环境回退到当前 Sotto 使用的 `https://nexapi.ehytech.com`。应用 ID 通过 `VITE_NEX_APP_ID` 配置，默认值为 `sotto-images`。如需更换本地后端地址，可设置 Vite 启动环境变量 `NEX_API_SERVER_ORIGIN`。

`new-api` 的 `sotto-images` 应用需要把秀影 Web 的来源加入应用允许来源，否则浏览器会被应用 CORS 拦截。支付、微信登录和订单回调仍由 `new-api` / `wx-union` 完成，秀影客户端不保存平台密钥，也不自行验签。

## 用户流程

秀影账户总览、对话和画布共享 `GET /v1/sotto/creative-models` 返回的目录，使用登录下发的模型 API Key。目录由 `new-api` 的 `sottoCreativeModels` 结构体清单控制；客户端不维护第二份名单，也不回退到通用模型列表。升级时请协调发布后端与客户端，自定义供应商的模型发现不受影响。

目录中的 `price` 和 `ratio` 仅用于展示，不改变扣费。`Price: common.GetPointer(0.019)` 表示每张或每次 1.9 创作点，`Ratio: common.GetPointer(1.5)` 显示倍率 1.5×。同时配置时优先展示价格；都不配置时沿用原有计价信息。`ratios` 仍表示画面宽高比。

首页选择的创作模型和参数会带入画布输入框。`POST /api/agent` 的 `prompt` 始终是用户原文，`providerId` / `modelId` 指助手的对话模型；生图或生视频时另传可选的 `mediaOutput: { type, modelId, params }`，由助手调用对应画布节点。聊天正文、复制和会话标题不拼接调用配置，参数可在模型选择器查看。普通文本和排队消息不传 `mediaOutput`。

1. 在账户中心扫码登录。在总览中点击创作点余额旁的刷新按钮，可更新余额。模型目录读取失败时显示“暂不可得”，可单独重试；只有成功读取空目录才显示 0。模型调用记录每页 10 条。
2. “月付套餐”和“加量包”分别从 `/subscription/plans` 和 `/addon/plans` 读取商品；购买资格及剩余额度来自 `/billing/summary`。加量包需有效月付订阅，且到期日不超过月付到期日。
3. 下单后进入“订单记录”。该页通过 `GET /api/apps/:app_id/billing/orders?page=1&page_size=10` 按时间倒序查询本人在当前应用的两类订单，返回 `items`、`total`、`page` 和 `page_size`。现有 `/subscription/orders` 列表仍只返回月付订单。
4. 月付和加量包分别使用 `/subscription/orders` 和 `/addon/orders` 创建订单，按交易号查状态或取消。窄屏用订单卡片展示金额和状态，展开详情可核对订单号。同一页面仍持有付款入口时可继续支付；刷新后可按原订单查询结果，不会因查询重新下单。打开支付页不代表入账，只有服务端确认成功才更新权益。部署时先更新 `new-api` 的合并订单接口，再更新客户端。

## 兼容说明

本地秀影工作台不再展示旧账号密码登录、广告位、钱包充值或旧余额入口。公共 Web 多租户模式仍保留其既有会话账户组件，避免影响服务端的多租户认证链路；这不属于秀影扫码账户流程。

微信 JSAPI 订单如果只返回 `jsapi_config`，当前桌面 Web 会明确提示需要微信内支付；建议桌面端套餐配置优先提供 `epay:wxpay` 或 `epay:alipay`，移动端再接入微信 JSAPI SDK。
