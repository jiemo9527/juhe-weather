# 聚合天气（Android）

多源天气聚合 App：和风 / 彩云 / 墨迹 / Apple / AccuWeather，并行加载、先到先显示，主数据取各源中位数。

## 架构
- Capacitor 9 + 原生 WebView，前端 `src/*.js` → esbuild 打包到 `www/app.js`，页面骨架 `www-src/`。
- **手机直连**：彩云（h5 ticket 绑定本机 IP+UA，手机上可长期复用）、和风（官网页面）、墨迹（H5 接口，对冲请求）、AccuWeather（小米国际版接口）、城市搜索（小米城市库）。全部经 `CapacitorHttp`（原生网络栈），不受 CORS 限制。
- **服务器中转**：Apple（DuckDuckGo 国内不可达）走 `https://weather-agg.vercel.app/api/source`；其他源直连失败时也回落到服务器。

## 构建
环境：`E:\DevTools\jdk-21`、`E:\DevTools\android-sdk`（platform android-37.0、build-tools 37.0.0）。

    export JAVA_HOME='E:\DevTools\jdk-21' ANDROID_HOME='E:\DevTools\android-sdk'
    npm run build && npx cap sync android
    cd android && ./gradlew.bat assembleRelease
    # → android/app/build/outputs/apk/release/app-release.apk

签名：`keystore/juheweather.jks`，口令在 `keystore/signing.properties`（**务必备份**，丢失后无法发布覆盖升级）。

## 本地调试
- 界面：`node serve.mjs`（需先 `npm run build`）→ http://localhost:8790 ，浏览器模式除墨迹外走服务器。
- 数据层：`esbuild test/run.mjs --bundle --platform=node --format=esm --alias:@capacitor/core=./test/cap-shim.mjs --outfile=test/run.bundle.mjs && node test/run.bundle.mjs 上海 朝阳区`（用 Node 模拟原生 HTTP）。
