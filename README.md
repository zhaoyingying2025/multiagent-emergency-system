# 多智能体协同城市应急系统（MultiAgent-Emergency-System）

多智能体协同的城市应急资源调度可视化指挥系统：中枢智能体协调消防、交通、医疗、安防、气象 5 个专业智能体，
实时响应全国 38 个重点城市的突发事件，形成「事件生成 → 总线派单 → 专业处置 → 回执归档」的完整协同链路。

![调度大屏](MultiAgent-Emergency-System/MultiAgent-Emergency-System/docs/screenshots/dashboard.jpg)

> 顶部为系统指标与在岗智能体；左侧为实时气象、城市风险热力、应急资源调度与重点区域监控；
> 中部为事件地理分布与调度路线；右侧为事件列表与协同调度日志。

## 核心特性

- 🤖 **多智能体协同**：中枢调度 + 5 个专业智能体，CommHub 消息总线支持订阅、广播、点对点投递与异步分发
- 🚨 **实时事件生成**：火灾、交通事故、内涝、公共安全、医疗急救，按城市轮转生成并自动派单
- 📊 **资源动态调度**：按城市规模分级配置资源，资源面板数据统一来自后端接口
- 🏥 **医疗分级评估**：按事故描述匹配条件判定 I–IV 级事故，据伤情调配救护车并推荐医院
- 🌤️ **气象实时预警**：接入 Open-Meteo 真实气象数据，超阈值自动触发多灾种预警
- 🧪 **可回归**：21 个 pytest 用例覆盖配置、分级、总线、接口契约与前端静态资源

## 智能体分工

| 智能体 | 职责 |
|---------|------|
| 🔥 消防智能体 | 火灾、内涝、危险品泄漏事件处置与车辆出动 |
| 🚦 交通智能体 | 交通疏导、应急车道、绿色通道保障 |
| 🏥 医疗智能体 | 伤情评估、救护车调配、医院推荐 |
| 👮 安防智能体 | 现场警戒、区域封锁、人群管控 |
| 🌤️ 气象智能体 | 实时天气监测、多灾种预警 |

## 快速开始

```bash
cd MultiAgent-Emergency-System/MultiAgent-Emergency-System
pip install -r requirements.txt
python coordinator.py
# 浏览器打开 http://localhost:8000/
```

也可以在外层目录执行 `python MultiAgent-Emergency-System/start_server.py`。
端口由环境变量 `UVICORN_PORT` 控制（默认 8000）。

## 运行测试

```bash
cd MultiAgent-Emergency-System/MultiAgent-Emergency-System
python -m pytest tests -q
```

## 仓库结构

| 路径 | 说明 |
|------|------|
| `MultiAgent-Emergency-System/start_server.py` | 快速启动脚本 |
| `MultiAgent-Emergency-System/MultiAgent-Emergency-System/` | 项目主体：后端、智能体、大屏、测试，详细说明见该目录下 `README.md` |
| `MultiAgent-Emergency-System/MultiAgent-Emergency-System/docs/screenshots/` | 运行截图 |
