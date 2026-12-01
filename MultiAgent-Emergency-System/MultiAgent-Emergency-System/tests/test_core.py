"""核心逻辑最小回归测试：配置、医疗分级、消息总线、API 契约、前端静态资源"""
import pytest
from fastapi.testclient import TestClient

import coordinator as app_module
from config import ALL_CITIES, CITY_LOCATIONS, CITY_COORDS_SHORT, city_resource_totals
from agents.comm import CommHub, comm_hub
from agents.medical import build_accident_text, judge_accident_level, analyze, Casualty
from agents import FireAgent, TrafficAgent


class _Recorder:
    """总线测试用的最小消息处理者"""

    def __init__(self, name):
        self.name = name
        self.received = []

    def handle_message(self, msg):
        self.received.append(msg)


class _StubCoordinator:
    """API 测试用的调度中枢替身，避免真实起服务与联网"""

    def __init__(self):
        self.current_city = "北京市"
        self.agents = []
        self.dispatched = []

    def dispatch_event(self, event):
        self.dispatched.append(event)


@pytest.fixture(autouse=True)
def clean_events():
    app_module.events.clear()
    yield
    app_module.events.clear()


# ===== 配置 =====
def test_city_config_consistent():
    assert len(ALL_CITIES) == len(CITY_LOCATIONS) == len(CITY_COORDS_SHORT) == 38
    assert CITY_COORDS_SHORT["北京"] == {"lat": 39.914885, "lon": 116.403874}


@pytest.mark.parametrize("city,expected_fire", [
    ("北京市", 8),   # 大城市
    ("郑州市", 5),   # 中等城市
    ("湘潭市", 3),   # 小城市
    ("拉萨市", 4),   # 默认档
])
def test_resource_totals_by_city_tier(city, expected_fire):
    assert city_resource_totals(city)["fire"] == expected_fire


# ===== 医疗分级 =====
@pytest.mark.parametrize("severity,expected_level", [
    (5, "I级"), (4, "II级"), (3, "III级"), (2, "IV级"), (1, "IV级"),
])
def test_accident_level_follows_event_severity(severity, expected_level):
    for event_type in ["火灾", "交通事故", "内涝灾害", "公共安全", "医疗急救", "危险品泄漏"]:
        result = judge_accident_level(build_accident_text(event_type, severity))
        assert result.level == expected_level


def test_ambulance_reserve_increases_with_level():
    casualties = [Casualty("30岁男性，骨折大出血", severity="severe")]
    high = analyze(build_accident_text("火灾", 4), casualties).ambulance
    low = analyze(build_accident_text("火灾", 2), casualties).ambulance
    assert high.count >= low.count
    assert high.reserve_count > low.reserve_count


def test_hospital_recommendation_for_pregnant():
    casualties = [Casualty("25岁孕妇磕碰腹痛", severity="moderate")]
    result = analyze(build_accident_text("医疗急救", 3), casualties)
    assert "妇幼" in result.hospital_type


# ===== 消息总线 =====
def test_bus_publish_only_reaches_subscribers():
    hub = CommHub()
    a, b = _Recorder("a"), _Recorder("b")
    hub.register_agent(a)
    hub.register_agent(b)
    hub.subscribe("a", "incident_start")

    assert hub.publish("incident_start", {"id": 1}) == 1
    assert hub.pump() == 1
    assert len(a.received) == 1
    assert a.received[0].content["event_type"] == "incident_start"
    assert b.received == []


def test_bus_send_and_unknown_target():
    hub = CommHub()
    a = _Recorder("a")
    hub.register_agent(a)

    assert hub.send("a", "command", {"action": "lockdown"}) == 1
    assert hub.send("不存在", "command", {}) == 0

    assert hub.pump() == 1
    assert a.received[0].msg_type == "command"
    assert hub.stats()["dispatched"] == 1


def test_bus_isolates_handler_exception():
    class _Boom:
        name = "boom"

        def handle_message(self, msg):
            raise RuntimeError("boom")

    hub = CommHub()
    hub.register_agent(_Boom())
    after = _Recorder("after")
    hub.register_agent(after)

    hub.send("boom", "command", {})
    hub.send("after", "command", {})
    assert hub.pump() == 2
    assert len(after.received) == 1


# ===== 智能体状态 =====
def test_incident_dispatch_produces_single_receipt():
    TrafficAgent("交通智能体")
    coordinator_box = _Recorder("调度中枢")
    comm_hub.register_handler("调度中枢", coordinator_box)

    event = {"event_type": "交通事故", "severity": 3, "location": "测试路段"}
    comm_hub.send("交通智能体", "event",
                  {"event_type": "incident_start", "data": event}, sender="调度中枢")
    comm_hub.pump()

    assert len(coordinator_box.received) == 1
    receipt = coordinator_box.received[0]
    assert receipt.msg_type == "response"
    assert receipt.sender == "交通智能体"
    assert "交通事故" in receipt.content["summary"]


def test_fire_agent_tracks_processing_events():
    agent = FireAgent("消防智能体")
    event = {"id": 1, "event_type": "火灾", "severity": 5, "status": "processing", "location": "测试路段"}
    agent.events = [event]
    agent.step(event)

    status = agent.get_status()
    assert status["work_state"] == "处置中"
    assert status["processing"] == 1
    assert status["vehicles_assigned"] >= 1

    event["status"] = "completed"
    status = agent.get_status()
    assert status["work_state"] == "待命"
    assert status["processing"] == 0
    assert status["vehicles_assigned"] == 0


# ===== API 契约 =====
def test_snapshot_events_is_isolated():
    app_module.events.append({"id": 1})
    snapshot = app_module.snapshot_events()
    snapshot.clear()
    assert len(app_module.events) == 1


def test_receive_event_validation(monkeypatch):
    stub = _StubCoordinator()
    monkeypatch.setattr(app_module, "coordinator", stub)
    client = TestClient(app_module.app)

    assert client.post("/api/receive_event", json={"type": "火灾"}).status_code == 400
    assert client.post("/api/receive_event",
                       json={"type": "火灾", "position": {"lng": "abc", "lat": 1}}).status_code == 400

    resp = client.post("/api/receive_event", json={
        "type": "内涝灾害", "severity": 4, "地点": "朝阳区",
        "position": {"lng": 116.4, "lat": 39.9}
    })
    assert resp.status_code == 200
    assert resp.json()["data"]["life_seconds"] == 70
    assert stub.dispatched[0]["location"] == "朝阳区"
    assert stub.dispatched[0]["need_agent"] == ["气象智能体", "消防智能体", "交通智能体"]


def test_resource_contract(monkeypatch):
    monkeypatch.setattr(app_module, "coordinator", _StubCoordinator())
    client = TestClient(app_module.app)

    assert client.get("/api/get_fire_events").json() == {"code": 200, "data": []}
    data = client.get("/api/get_resource?city=北京市").json()["data"]
    assert set(data) == {"fire", "traffic", "medical", "security", "weather"}
    assert data["fire"]["total"] == 8
    assert data["fire"]["status"] == "正常"


def test_frontend_assets_served(monkeypatch):
    monkeypatch.setattr(app_module, "coordinator", _StubCoordinator())
    client = TestClient(app_module.app)

    html = client.get("/")
    assert html.status_code == 200
    assert "static/js/app.js" in html.text
    assert client.get("/static/js/app.js").status_code == 200
    assert client.get("/static/js/config.js").status_code == 200
