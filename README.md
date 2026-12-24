# 聚合天气 · Android + 本地聚合服务

## 桌面卡片（Android 8.0+）

1. 在 App 选择城市，打开设置 → 桌面卡片 → 添加逐小时预报，按系统提示确认。也可长按桌面 → 小组件 → 聚合天气。
2. 默认占 4×2，横向调整宽度可显示更多时段（最多 8 个）。按城市时间显示气温中位数、天气众数和各启用源中最高的降水概率；无概率数据留空。点卡片打开 App，点 ↻ 请求刷新。
3. 所有卡片跟随 App 当前城市及启用的数据源。优先显示可用的新缓存；Android 约每 30 分钟请求更新，省电模式可能延迟。网络失败时保留仍有效的小时数据，超过 1 小时标注缓存。后台不请求定位，会向已有 HTTPS 聚合服务发送选中城市的名称、地区、城市编号、城市坐标和时差。移除最后一个组件会取消任务并清除组件缓存。

## 本地聚合服务

根目录运行 `npm run server`，打开 http://127.0.0.1:8787 。[weather-agg](weather-agg/README.md) 保留本地七源查询和网页，支持 App 的单源接口和组件的多源筛选。本地服务不替换线上 Vercel 项目，手机无需电脑开机。小米与彩云等可能共用上游，非官方接口不保证持续可用。

## Android 客户端

多源天气聚合 App：和风 / 彩云 / 墨迹 / Apple / AccuWeather，并行加载、先到先显示，主数据取各源中位数。

## 架构
- Capacitor 9 + 原生 WebView，前端 `src/*.js` → esbuild 打包到 `www/app.js`，页面骨架 `www-src/`。
- **手机直连**：彩云（h5 ticket 绑定本机 IP+UA，手机上可长期复用）、和风（官网页面）、墨迹（H5 接口，对冲请求）、AccuWeather（小米国际版接口）、城市搜索（小米城市库）。全部经 `CapacitorHttp`（原生网络栈），不受 CORS 限制。
- **服务器中转**：Apple（DuckDuckGo 国内不可达）走 `https://weather-agg.vercel.app/api/source`；其他源直连失败时也回落到服务器。

## 构建
环境：`E:\DevTools\jdk-21`、`E:\DevTools\android-sdk`（platform android-37.0、build-tools 37.0.0）。

    export JAVA_HOME='E:\DevTools\jdk-21' ANDROID_HOME='E:\DevTools\android-sdk'
    npm ci
    npm test && npm run sync
    cd android && ./gradlew.bat :app:testDebugUnitTest :app:assembleRelease
    # → android/app/build/outputs/apk/release/app-release.apk

签名：`keystore/juheweather.jks`，口令在 `keystore/signing.properties`（**务必备份**，丢失后无法发布覆盖升级）。

## 本地调试
- 界面：`node serve.mjs`（需先 `npm run build`）→ http://localhost:8790 ，浏览器模式除墨迹外走服务器。
- 数据层：`esbuild test/run.mjs --bundle --platform=node --format=esm --alias:@capacitor/core=./test/cap-shim.mjs --outfile=test/run.bundle.mjs && node test/run.bundle.mjs 上海 朝阳区`（用 Node 模拟原生 HTTP）。
