# Foreign Trade Quest / 外贸闯关学习

一款面向外贸初学者的闯关式实战学习工具。学习者围绕一个真实产品，按照认知地图、产品研究、客户开发、询盘转化和系统运营五个阶段推进。

![外贸闯关学习视觉图](./assets/trade-learning-hero.png)

## 产品特点

- 五阶段外贸学习路线
- 任务、实战产出、小测三项通关条件
- 第一关完整知识卡、情境训练、8 题测验与独立挑战
- 错题自动进入第 1、3、7、14 天间隔复习
- 产出自评标准与七项能力证据通关
- 选择具体产品和目标市场后开始学习
- 产品、市场、客户学习资产库
- 本地自动保存，无需注册
- 版本化 JSON 备份与恢复
- 课程内容包与学习引擎分离
- 支持 GitHub Pages 静态部署

## 本地运行

该项目需要通过本地服务器打开，不能直接双击 `index.html`。

```powershell
npm run serve
```

然后访问：<http://127.0.0.1:4173/index.html>

也可以直接使用 Python：

```powershell
python -m http.server 4173 --bind 127.0.0.1
```

## 检查项目

```powershell
npm test
```

检查内容包括 JavaScript 语法、课程包格式和学习引擎核心逻辑。

## 项目结构

```text
├─ index.html                         页面结构
├─ app.js                            页面交互与课程加载
├─ src/learning-engine.js            通用学习、通关和备份逻辑
├─ content-packs/                    可替换课程内容包
│  └─ foreign-trade-beginner/
│     └─ course.json
├─ scripts/validate-content.mjs      内容包校验
├─ tests/                            自动测试
├─ docs/                             内容制作与部署说明
└─ PRD.md                            产品需求文档
```

## 创建新课程包

复制 `content-packs/foreign-trade-beginner`，修改课程 ID、标题、版本、关卡和内容，然后运行：

```powershell
npm run validate:content
```

详细格式见 [内容包制作指南](./docs/content-pack-guide.md)。

## 产品路线

- `v0.2`：内容包分离、首次设置、版本化备份、自动测试与 Pages 部署
- `v0.3`：第一关完整知识卡、情境案例、评分、独立挑战与间隔复习
- `v0.5`：五关完整实战课程
- `v1.0`：稳定公开版与社区内容包规范

完整规划见 [PRD](./PRD.md)，版本变化见 [Changelog](./CHANGELOG.md)。

## 贡献

欢迎提交课程纠错、真实案例、题库、模板和新的内容包。开始前请阅读 [贡献指南](./CONTRIBUTING.md)。

## 许可

本项目使用 [MIT License](./LICENSE)。
