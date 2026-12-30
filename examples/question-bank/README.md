# 题库数据格式

本例包含两道自编题和一份配套资料。JSON 文件使用 UTF-8。通过构建预置数据时，文件和附件放到以下位置。

| 示例 | 本地路径 | 用途 |
| --- | --- | --- |
| [seed.json](seed.json) | `app/src/main/assets/seed.json` | 题目数组 |
| [sources.json](sources.json) | `app/src/main/assets/sources.json` | 资料索引数组，无资料时为 `[]` |
| [example-exercises.pdf](sources/example-exercises.pdf) | `app/src/main/assets/sources/example-exercises.pdf` | 题目关联的示例 PDF |

## 题目字段

| 字段 | 格式 |
| --- | --- |
| `id` | 稳定且唯一的字符串，只用英文字母、数字、下划线和连字符 |
| `stem` | 题干字符串，行内公式用 `$...$`。JSON 中的 LaTeX 反斜杠写成 `\\` |
| `tags`、`methods` | 知识点、解法名称数组，可为 `[]`。解法名称参照 [解法目录](../../frontend/methodTaxonomy.json) |
| `images` | 题图路径数组，如 `["questions/my-question.png"]`。纯文字题用 `[]` |
| `title`、`answer`、`analysis` | 短标题、参考答案、解析 |
| `kind`、`type` | 题源类别和题型，例如 `自编模拟`、`填空题` |
| `source`、`sourcePath`、`number` | 资料显示名、资料相对路径、卷内题号。没有关联资料时可省略 `sourcePath` |
| `year`、`region`、`exam` | 筛选用的元数据，可用空字符串 |
| `score`、`verified`、`version` | 可选分值、分类是否已确认、记录版本。确认分类时至少填写一个知识点 |

有附件时，把题图放在 `app/src/main/assets/questions/`，资料放在 `app/src/main/assets/sources/`。每条资料至少填写唯一的 `id`、显示名 `name` 和 `path`。题目的 `sourcePath` 应和资料的 `path` 一致。附件名使用英文字母、数字、下划线、点和连字符，并以字母或数字开头。

替换本地文件后重新运行 `npm run build:web`。用新的浏览器配置或新安装的应用检查预置题库。向已经初始化的应用增量下发预置题时，要更新 [题库修订号](../../frontend/bundledBank.cjs)。应用按 ID 补充新题，保留现有记录。日常录入和备份恢复可在应用内完成。
