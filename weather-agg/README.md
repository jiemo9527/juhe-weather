# weather-agg 多源天气聚合

和风、彩云、高德、墨迹、小米、Apple、AccuWeather 并行查询，逐日对比 + 中位数共识 + 逐小时曲线。零依赖，Node 18+。

    node server.mjs        # http://localhost:8787 （PORT 环境变量可改）
    双击 start.cmd

接口：`/api/search?q=城市`、`/api/geo?lat=&lon=`、`/api/forecast?q=城市`。完整预报缓存 10 分钟。

新增接口：`/api/source?id=accu&q=上海` 返回单个来源；`/api/forecast?only=caiyun,apple&q=上海` 返回指定来源数组。也可用 `key,name,lat,lon,shift,prov,affiliation` 代替 `q`。仅监听本机回环地址，供本机调试；本地七源与 Android 五源的覆盖和逐时字段可能不同。

| 源 | 取数方式 | 覆盖 |
|---|---|---|
| 和风 | qweather.com 城市页 HTML（7 天，无逐时） | 国内 |
| 彩云 | h5.caiyunapp.com/api 代理（自动取 ticket cookie），v2.5 15 天 + 48 小时 | 全球 |
| 高德 | amap.com/service/regeo + service/weather（2 天） | 国内 |
| 墨迹 | tianqi.moji.com 城市搜索 + forecast15 页 HTML | 国内 |
| 小米 | weatherapi.market.xiaomi.com wtr-v3（isGlobal=false） | 国内 |
| Apple | DuckDuckGo 天气卡片 spice/forecast（WeatherKit），按地名查询，偏差 >80 km 丢弃 | 全球 |
| AccuWeather | 小米 wtr-v3 isGlobal=true（brandId=accu），5 天 | 全球 |

全部是非官方网页接口，可能随时失效或被风控；仅供个人使用。
