# chat-demo Android 壳

把 `dist/` 的 Web 包塞进 WebView 的原生外壳。不用 Gradle、不用 Android Studio，
一条 `build.sh` 走完 `aapt2 → javac → d8 → zip → zipalign → apksigner`。

## 目录

| 路径 | 说明 |
|---|---|
| `AndroidManifest.xml` | 权限、Activity、SDK 版本（versionCode/Name 由脚本注入） |
| `src/ai/deepseek/chatdemo/` | `MainActivity`（WebView + 本地资源拦截）、输入法动画 |
| `res/` | 图标、主题、布局 |
| `build.sh` | 构建脚本 |
| `assets/` `build/` `gen/` | **构建产物，已 gitignore** |

## 本地构建

```bash
pnpm build                  # 先在仓库根目录产出 dist/
android/build.sh            # 产物 android/build/chat-demo.apk

# 或指定别的 dist / SDK
CHAT_DEMO_DIST=/path/to/dist ANDROID_HOME=~/Android/Sdk android/build.sh
```

Termux 下用 `pkg install openjdk-17 aapt2 d8 apksigner zip unzip android-tools`，
脚本会自动用 `$ANDROID_HOME/build-tools/<最新>`，找不到再退回本地 `build/android.jar`。

## 版本号

唯一来源是根 `package.json`：

- `version` → `versionName`
- `androidVersionCode` → `versionCode`，没写就按 `major*10000 + minor*100 + patch` 推（`0.1.17` → `117`）

**不要**手改 manifest 里的版本——已经删掉了，脚本用 `aapt2 --replace-version` 注入。

## 发布

打 tag 即可，`.github/workflows/android.yml` 会构建并挂到 Release：

```bash
git tag v0.1.17 && git push origin v0.1.17
```

签名密钥走仓库 Secrets，三项：

| Secret | 内容 |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | `base64 -w0 release.keystore` |
| `ANDROID_KEY_ALIAS` | key alias |
| `ANDROID_KEYSTORE_PASSWORD` | keystore 口令 |

没配的话 CI 会临时生成 debug key 并打 warning——**这样签出来的 APK 互相覆盖安装不了**，
只能自己试装，不能给别人发。

## 注意

- `assets/www/` 是 4.6M 的构建产物，永远不进库
- 任何 `*.keystore` / `*.jks` 都不进库
