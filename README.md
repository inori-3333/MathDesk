# MathDesk

面向高中数学教学的 Android 工具，支持离线管理和搜索题库、组卷、导出讲义、整理错题及统计知识点。AI 识题和分析可在 Android 应用内配置自己的 API 地址、模型和密钥。

## 本地预览

需要 Node.js 20+、npm 和 Python 3。

```sh
npm ci
npm run build:web
npm test
python3 -m http.server 8765 --bind 127.0.0.1 --directory app/src/main/assets
```

打开 [http://127.0.0.1:8765](http://127.0.0.1:8765)，可查看和搜索两道自编示例题。文件选择、导出和 AI 调用等功能通过 Android 桥接提供。部分回归测试命令使用本地作者工作区中的题库和测试资料。

## 使用自己的题库

查看 [题库示例与字段说明](examples/question-bank/README.md)。示例目录提供可运行的 `seed.json`、`sources.json` 和一份配套 PDF。首次运行 `npm run build:web` 时，构建脚本会为缺少的数据文件填入示例或空值。后续构建会保留已存在的本地文件。

如果只需要空题库，在首次构建前将 `app/src/main/assets/seed.json` 和 `app/src/main/assets/sources.json` 都写成 `[]`。也可以在应用中使用手动录入、试卷导入和备份恢复。

## Android 开发

使用 JDK 17、Android SDK 35、Gradle 8.7 和 Node.js 20+。在 Android Studio 中打开项目根目录，或者使用本机 Gradle。应用最低支持 Android 8.0（API 26）。

```sh
npm ci
gradle :app:assembleDebug
```

Gradle 会构建前端并使用本机调试密钥。调试包位于 `app/build/outputs/apk/debug/`。请遵循 [APK 版本规则](AGENTS.md) 构建后续版本。正式发布可使用本地签名材料和 `build.sh`。

第三方组件许可见 [第三方声明](docs/THIRD_PARTY_NOTICES.txt)。
