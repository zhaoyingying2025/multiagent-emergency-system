"""
城市应急调度中枢
多智能体协同调度系统 - 支持36个城市多点位事件联动

"""
import os
import time
import random
import threading
from datetime import datetime
from fastapi import FastAPI, Request, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse, FileResponse
from fastapi.staticfiles import StaticFiles
import uvicorn

# 导入智能体模块
from agents import (
    BaseAgent,
    FireAgent,
    TrafficAgent,
    MedicalAgent,
    SecurityAgent,
    WeatherAgent,
    comm_hub,
    add_coordination_log,
    get_coordination_logs
)
# 统一配置来源
from config import (
    ALL_CITIES,
    CITY_LOCATIONS,
    EVENT_POOL,
    EVENT_AGENTS,
    EVENT_LIFE_BASE,
    EVENT_LIFE_PER_LEVEL,
    API_HOST,
    API_PORT,
    city_resource_totals
)


# ===== 事件生成函数 =====
def generate_real_event(city, event_id):
    """生成真实事件"""
    type_name, level, agents = random.choice(EVENT_POOL)

    base_lng, base_lat = CITY_LOCATIONS.get(city, (112.9439, 27.8262))
    lng = base_lng + round(random.uniform(-0.06, 0.06), 6)
    lat = base_lat + round(random.uniform(-0.06, 0.06), 6)

    life_seconds = EVENT_LIFE_BASE + level * EVENT_LIFE_PER_LEVEL

    return {
        "id": event_id,
        "city": city,
        "event_type": type_name,
        "severity": level,
        "location": f"{city}街道",
        "address": f"{city}区域",
        "lng": lng,
        "lat": lat,
        "status": "processing",
        "alarm_time": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        "create_ts": time.time(),
        "life_seconds": life_seconds,
        "need_agent": agents
    }


# ===== API =====
app = FastAPI(title="城市应急API")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

_BASE_DIR = os.path.dirname(os.path.abspath(__file__))

# 大屏的静态资源（config.js / app.js）
app.mount("/static", StaticFiles(directory=os.path.join(_BASE_DIR, "static")), name="static")


@app.get("/", include_in_schema=False)
def root():
    """首页：直接返回大屏 HTML"""
    return FileResponse(os.path.join(_BASE_DIR, "dashboard.html"), media_type="text/html")


@app.get("/dashboard.html", include_in_schema=False)
def dashboard():
    return FileResponse(os.path.join(_BASE_DIR, "dashboard.html"), media_type="text/html")


# 全局事件列表（后台调度线程写、API 线程读，统一用 events_lock 保护）
events = []
events_lock = threading.RLock()


def snapshot_events():
    """返回事件列表的浅拷贝快照，避免读取时被后台线程修改"""
    with events_lock:
        return list(events)


@app.get("/api/get_fire_events")
def get_events():
    return {"code": 200, "data": snapshot_events()}


@app.get("/api/coordination_logs")
def get_logs(limit: int = 20):
    """获取协同日志"""
    logs = get_coordination_logs(limit)
    return {"code": 200, "data": logs}


@app.get("/api/fire/status")
def get_agent_status():
    return {
        "has_weather_data": True,
        "has_traffic_data": True,
        "has_medical_data": True,
        "has_security_data": True
    }


# 天气图标映射
def get_weather_icon(cond: str):
    icon_map = {
        "晴": "☀️", "少云": "⛅", "多云": "☁️", "阴天": "☁",
        "小雨": "🌧️", "中雨": "🌧", "大雨": "⛈️", "暴雨": "🌩️",
        "小雪": "❄️", "中雪": "🌨️", "大雪": "❄", "冰雹": "🌫️",
        "雷暴": "⛈", "雾": "🌫️"
    }
    return icon_map.get(cond, "🌤️")


def format_city_name(city: str) -> str:
    if not city:
        return ""
    return city if city.endswith("市") else f"{city}市"


def get_fire_risk(w):
    rain = w["rainfall_3h"]
    hum = w["humidity"]
    if rain > 5:
        return "低"
    elif hum < 30:
        return "高"
    elif hum < 45:
        return "中"
    else:
        return "低"


@app.get("/api/get_weather")
def get_weather():
    """获取天气数据"""
    if coordinator is None:
        return {"code": 500, "msg": "调度器未初始化"}
    for agent in coordinator.agents:
        if hasattr(agent, "current_weather"):
            w_data = agent.current_weather
            city_name = format_city_name(getattr(agent, "city", ""))
            res = {
                "icon": get_weather_icon(w_data["condition"]),
                "city": city_name,
                "weather": w_data["condition"],
                "temp": w_data["temperature"],
                "humidity": w_data["humidity"],
                "wind": w_data["wind_speed"],
                "rain3h": w_data["rainfall_3h"],
                "cloud": w_data["cloud_cover"],
                "visibility": w_data["visibility"],
                "fire_risk": get_fire_risk(w_data)
            }
            return {"code": 200, "city": city_name, "data": res}
    return {"data": None}


@app.get("/api/set_weather_city")
def set_weather_city(city: str):
    """设置天气城市"""
    if coordinator is None:
        return {"code": 500, "msg": "调度器未初始化"}

    for agent in coordinator.agents:
        if isinstance(agent, WeatherAgent):
            agent.set_city(city)
            weather_city = format_city_name(getattr(agent, "city", city))
            return {"code": 200, "msg": "天气城市切换成功", "city": weather_city}

    return {"code": 404, "msg": "未找到气象智能体"}


@app.get("/api/get_medical_info")
def get_medical_info():
    """获取医疗数据分析"""
    if coordinator is None:
        return {"code": 500, "msg": "调度器未初始化", "data": None}

    medical_data = None
    for agent in coordinator.agents:
        if type(agent).__name__ == "MedicalAgent" and agent.last_analyse_result is not None:
            res = agent.last_analyse_result
            medical_data = {
                "accident_level": {
                    "level": res.accident_level.level,
                    "name": res.accident_level.label,
                    "color": res.accident_level.color,
                    "desc": res.accident_level.description
                },
                "special_patient": {
                    "total": res.special_groups.count,
                    "detail": res.special_groups.details
                },
                "ambulance": {
                    "total_car": res.ambulance.count,
                    "base_car": res.ambulance.base_count,
                    "reserve_car": res.ambulance.reserve_count,
                    "ratio": f"{res.ambulance.reserve_ratio*100}%",
                    "reason": res.ambulance.reason,
                    "car_type": res.ambulance.vehicle_types
                },
                "equip_list": res.medical_equipment,
                "hospital": {
                    "hospital_name": res.hospital_type,
                    "department": res.hospital_departments,
                    "suggest": res.hospital_reason
                }
            }
            break

    if medical_data is None:
        return {"code": 200, "msg": "暂无突发事件医疗数据", "data": None}
    return {"code": 200, "msg": "查询成功", "data": medical_data}


@app.get("/api/get_security_info")
def get_security_info():
    """获取安防信息"""
    for agent in coordinator.agents:
        if type(agent).__name__ == "SecurityAgent":
            sta = comm_hub.get_agent_status(agent.name)
            return {"code": 200, "data": sta}
    return {"code": 200, "data": None, "msg": "暂无安防数据"}


@app.post("/api/receive_event")
def receive_event(event_data: dict):
    """接收外部事件"""
    global events
    if coordinator is None:
        raise HTTPException(status_code=503, detail="调度器未初始化")

    position = event_data.get("position")
    if not isinstance(position, dict):
        raise HTTPException(status_code=400, detail="缺少 position 字段，需提供 position.lng / position.lat")
    try:
        lng = float(position.get("lng"))
        lat = float(position.get("lat"))
    except (TypeError, ValueError):
        raise HTTPException(status_code=400, detail="position.lng / position.lat 必须为数字")

    evt_type = event_data.get("type", "突发事件")
    severity = event_data.get("severity", 3)
    try:
        severity = int(severity)
    except Exception:
        severity = 3
    new_item = {
        "id": int(datetime.now().timestamp()),
        "event_type": evt_type,
        "severity": severity,
        "location": event_data.get("地点") or event_data.get("location") or "事发路段",
        "lng": lng,
        "lat": lat,
        "status": "processing",
        "alarm_time": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        "create_ts": time.time(),
        "life_seconds": EVENT_LIFE_BASE + severity * EVENT_LIFE_PER_LEVEL,
        "need_agent": EVENT_AGENTS.get(evt_type, [])
    }
    with events_lock:
        events.append(new_item)
    coordinator.dispatch_event(new_item)
    return {"code": 200, "msg": "事件下发所有智能体成功", "data": {"id": new_item["id"], "life_seconds": new_item["life_seconds"]}}


@app.get("/api/get_traffic_info")
def get_traffic_info():
    """获取交通信息"""
    for agent in coordinator.agents:
        if type(agent).__name__ == "TrafficAgent":
            sta = comm_hub.get_agent_status(agent.name) or {}
            proc_cnt = sum(1 for e in snapshot_events() if e.get("event_type") == "交通事故" and e.get("status") == "processing")
            return {"code": 200, "data": {
                "road_status": agent.road_status,
                "event": agent.current_event,
                "total_tasks": agent.total_tasks,
                "processing": proc_cnt,
                "detail_info": sta.get("detail_info") or f"道路状态: {agent.road_status} | 累计事件 {agent.total_tasks} 起 | 处理中 {proc_cnt} 起"
            }}
    return {"code": 200, "data": None}


@app.get("/api/get_fire_info")
def get_fire_info():
    """获取消防信息"""
    for agent in coordinator.agents:
        if type(agent).__name__ == "FireAgent":
            sta = agent.get_status()
            return {"code": 200, "data": sta}
    return {"code": 200, "data": None, "msg": "暂无消防处置数据"}


@app.get("/api/get_resource")
def get_resource(city: str = None):
    """获取资源数据"""
    # 1) 确定要查询的城市
    target_city = None
    if city and isinstance(city, str) and city.strip():
        target_city = city.strip()
    elif coordinator is not None and getattr(coordinator, "current_city", None):
        target_city = coordinator.current_city

    # 2) 按城市统计正在处理中的事件数（每类资源分别统计）
    all_events = snapshot_events()
    if target_city:
        city_events = [e for e in all_events
                       if e.get("city") == target_city and e.get("status") == "processing"]
    else:
        city_events = [e for e in all_events if e.get("status") == "processing"]

    def _proc(*types):
        return sum(1 for e in city_events if e.get("event_type") in types)

    fire_proc = _proc("火灾", "内涝灾害", "危险品泄漏")
    traffic_proc = _proc("交通事故", "公共安全", "医疗急救", "火灾", "危险品泄漏", "内涝灾害")
    medical_proc = _proc("医疗急救", "交通事故", "火灾", "危险品泄漏")
    security_proc = _proc("公共安全", "交通事故", "火灾", "危险品泄漏")

    # 3) 按城市规模给出不同的"总数 total"（配置见 config.RESOURCE_TOTALS）
    total_map = city_resource_totals(target_city)

    def _level(cnt, total):
        if total <= 0:
            return "正常"
        ratio = cnt / total
        if ratio >= 0.8 or cnt >= 5:
            return "超负荷"
        if ratio >= 0.4 or cnt >= 2:
            return "紧张"
        if ratio >= 0.2 or cnt >= 1:
            return "占用"
        return "正常"

    weather_alert = False
    for agent in (coordinator.agents if coordinator else []):
        if type(agent).__name__ == "WeatherAgent":
            w = getattr(agent, "current_weather", {}) or {}
            if w.get("alert_level") and w["alert_level"] != "normal":
                weather_alert = True
            break

    resource_detail = {
        "fire": {"status": _level(fire_proc, total_map["fire"]),
                 "processing": fire_proc, "total": total_map["fire"], "label": "消防救援力量"},
        "traffic": {"status": _level(traffic_proc, total_map["traffic"]),
                    "processing": traffic_proc, "total": total_map["traffic"], "label": "交通信号灯/岗亭"},
        "medical": {"status": _level(medical_proc, total_map["medical"]),
                    "processing": medical_proc, "total": total_map["medical"], "label": "救护车/医院"},
        "security": {"status": _level(security_proc, total_map["security"]),
                     "processing": security_proc, "total": total_map["security"], "label": "安防监控/巡防"},
        "weather": {"status": "预警中" if weather_alert else "正常",
                    "processing": 0, "total": total_map["weather"], "label": "气象监测"},
    }

    return {
        "code": 200,
        "msg": f"资源数据查询成功（{target_city or '全局'}）",
        "city": target_city,
        "data": resource_detail
    }


@app.get("/api/get_target_city")
def get_target_city(set_city: str = None):
    """获取/设置当前调度城市"""
    if set_city and isinstance(set_city, str) and set_city.strip():
        if coordinator is not None:
            coordinator.current_city = set_city.strip()
    city_name = coordinator.current_city if coordinator and getattr(coordinator, "current_city", None) else ALL_CITIES[0]
    lng, lat = CITY_LOCATIONS.get(city_name, (112.924, 27.835))
    city_events = [e for e in snapshot_events() if e.get("city") == city_name]
    return {
        "code": 200,
        "city": city_name,
        "lat": lat,
        "lng": lng,
        "processing_count": len([e for e in city_events if e.get("status") == "processing"]),
        "total_events": len(city_events),
        "data": {"current_city": city_name}
    }


# ===== 中枢系统 =====
class EmergencyCoordinator:
    """应急调度中枢"""
    
    def __init__(self):
        self.city_pool = ALL_CITIES[:]
        self.current_city = self.city_pool[0]
        self._city_queue = []
        self.agents = [
            FireAgent("消防智能体"),
            TrafficAgent("交通智能体"),
            MedicalAgent("医疗智能体"),
            SecurityAgent("安防智能体"),
            WeatherAgent(self.current_city)
        ]
        # 注入全局事件列表，供智能体统计自身处置中的任务
        for a in self.agents:
            a.events = events
        # 中枢自身也接入消息总线，接收各智能体上报的响应/预警
        comm_hub.register_handler("调度中枢", self)
        for a in self.agents:
            a.step()

    def handle_message(self, msg):
        """接收智能体经总线上报的响应、状态与气象预警，转为协同日志"""
        content = msg.content if isinstance(msg.content, dict) else {}
        if msg.msg_type == "response":
            summary = content.get("summary") or content.get("message") or "已执行"
            add_coordination_log("response", msg.sender, "调度中枢",
                                summary, content.get("action", "响应"))
        elif msg.msg_type == "weather_alert":
            alert = content.get("data") or {}
            text = alert.get("message", "气象预警")
            level = alert.get("level", "")
            add_coordination_log("system", msg.sender, "调度中枢",
                                f"⚠️ {text}（{level}）", "气象预警")

    def dispatch_event(self, event):
        """通过消息总线投递事件：先广播给订阅者，再按 need_agent 定向派单"""
        comm_hub.publish("incident_start", event, sender="调度中枢", msg_type="event")
        subscribed = comm_hub.subscribers("incident_start")
        for name in event.get("need_agent", []):
            if name in subscribed:
                continue  # 已通过订阅拿到事件，避免重复处置
            comm_hub.send(name, "event",
                          {"event_type": "incident_start", "data": event},
                          sender="调度中枢")

    def next_event_city(self):
        if not self._city_queue:
            self._city_queue = self.city_pool[:]
            random.shuffle(self._city_queue)
        return self._city_queue.pop(0)

    def run(self):
        global events
        event_id = 1000
        print("\n✅ 全国重点城市模式启动成功")
        print(f"📍 当前演示城市池：{'、'.join(self.city_pool)}")
        print("🗺️  大屏将轮流显示重点城市事件点与联动调度")
        round_counter = 0

        while True:
            now = time.time()
            changed_any = False
            
            # 1) 过期事件自动标记为已完成
            for ev in snapshot_events():
                if ev.get("status") != "processing":
                    continue
                life = ev.get("life_seconds", 60)
                create_ts = ev.get("create_ts", now)
                if (now - create_ts) >= life:
                    with events_lock:
                        ev["status"] = "completed"
                        ev["finish_time"] = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
                    changed_any = True

                    # 协同日志：事件完成
                    add_coordination_log(
                        "system", "系统", "调度中枢",
                        f"事件已完成：{ev.get('event_type')} | {ev.get('city')} | {ev.get('location')} | 耗时{life}秒",
                        "事件完成"
                    )

                    # 协同日志：各智能体报告任务完成
                    for ag in self.agents:
                        if ag.name in ev.get("need_agent", []):
                            add_coordination_log(
                                "response", ag.name, "调度中枢",
                                f"任务完成：{ev.get('event_type')} | {ev.get('location')} | 资源已释放",
                                "任务完成"
                            )

            # 2) 最多保留最近 24 个事件
            with events_lock:
                if len(events) > 24:
                    events[:] = events[-24:]
                    changed_any = True

            # 3) 每三轮生成一个新事件
            if round_counter % 3 == 0:
                self.current_city = self.next_event_city()
                new_event = generate_real_event(self.current_city, event_id)
                with events_lock:
                    events.append(new_event)
                event_id += 1

                # 联动调度：经消息总线投递给相关智能体
                self.dispatch_event(new_event)
                target_agent_names = new_event.get("need_agent", [])

                # 协同日志：中枢接收事件
                add_coordination_log(
                    "system", "系统", "调度中枢",
                    f"🚨 接收新事件：{new_event['event_type']} | {new_event['city']} | {new_event['location']} | {new_event['severity']}级",
                    "接收事件"
                )

                # 协同日志：中枢分发任务给各个智能体（任务接收回执由智能体经总线上报，中枢不再代写）
                for ag in self.agents:
                    if ag.name in target_agent_names:
                        add_coordination_log(
                            "dispatch", "调度中枢", ag.name,
                            f"📋 下发任务：处理 {new_event['event_type']} | {new_event['location']} | 周期 {new_event.get('life_seconds')}秒 | 等级{new_event['severity']}级",
                            "任务下发"
                        )

                # 智能体间协作通信
                if new_event["event_type"] == "火灾" and "交通智能体" in target_agent_names:
                    add_coordination_log(
                        "communication", "消防智能体", "交通智能体",
                        f"🚨 协作请求：火灾现场需交通管制 | {new_event['location']} | 请协助疏导交通",
                        "协作请求"
                    )
                if new_event["event_type"] in ("交通事故", "医疗急救") and "交通智能体" in target_agent_names:
                    add_coordination_log(
                        "communication", "医疗智能体", "交通智能体",
                        f"🏥 协作请求：急救现场需交通疏导 | {new_event['location']} | 请开辟绿色通道",
                        "协作请求"
                    )
                if new_event["event_type"] == "公共安全" and "交通智能体" in target_agent_names:
                    add_coordination_log(
                        "communication", "安防智能体", "交通智能体",
                        f"👮 协作请求：公共安全事件需交通配合 | {new_event['location']} | 请协助管控",
                        "协作请求"
                    )

                print(f"🚨 新事件: {new_event['event_type']} | {new_event['city']} | {new_event['location']} | 处理周期 {new_event.get('life_seconds')}s")

            # 4) 气象智能体按自身节流频率刷新实时天气（step 内部每 5 轮才真正请求一次）
            for ag in self.agents:
                if isinstance(ag, WeatherAgent):
                    ag.step()
                    break

            if changed_any:
                snapshot = snapshot_events()
                proc = sum(1 for e in snapshot if e.get("status") == "processing")
                done = sum(1 for e in snapshot if e.get("status") == "completed")
                print(f"[调度中枢] 当前事件总数={len(snapshot)} 处理中={proc} 已完成={done}")

            round_counter += 1
            time.sleep(6)


# 启动协调器
coordinator = None

def main():
    """主入口函数 - 用于VSCode调试和外部调用"""
    global coordinator
    print("🚀 城市应急调度系统启动中...")
    coordinator = EmergencyCoordinator()

    # 启动消息总线的后台分发线程：所有智能体间的消息由此驱动
    comm_hub.start()

    # 在独立线程中运行事件循环
    import threading
    event_thread = threading.Thread(target=coordinator.run, daemon=True)
    event_thread.start()
    
    print("🚀 服务已启动！")
    print("📺 打开大屏即可看到多点位、多图标事件！")
    
    # 启动 FastAPI 服务（端口统一由 config 读取环境变量）
    uvicorn.run(app, host=API_HOST, port=API_PORT)

if __name__ == "__main__":
    main()
