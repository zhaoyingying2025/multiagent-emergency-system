"""
消防智能体 - 处理火灾、内涝、危险品泄漏等事故
"""
from .base import BaseAgent
from .comm import add_coordination_log


class FireAgent(BaseAgent):
    """消防智能体"""
    
    def __init__(self, name):
        super().__init__(name)
        self.total_tasks = 0
        self.processing = 0
        # 消防车辆资源
        self.vehicles = [
            {"name": "水罐消防车", "status": "online", "capacity": 6000, "assigned": False},
            {"name": "泡沫消防车", "status": "online", "capacity": 4000, "assigned": False},
            {"name": "抢险救援车", "status": "online", "capacity": 0, "assigned": False}
        ]
        # 人员配置
        self.personnel = {"total": 15, "on_duty": 15, "specialists": 3}
        # 装备清单
        self.equipment = ["破拆工具组", "生命探测仪", "空气呼吸器", "灭火弹", "救援绳索"]
        # 当前处置事件
        self.current_ops = []

    def step(self, event_info=None):
        self.update_status()
        fire_evt_list = ["火灾", "内涝灾害", "危险品泄漏"]
        if event_info and event_info.get("event_type") in fire_evt_list:
            et = event_info['event_type']
            self.total_tasks += 1
            # 根据事件类型采取不同处置方案
            if et == "火灾":
                self._handle_fire(event_info)
            elif et == "内涝灾害":
                self._handle_flood(event_info)
            elif et == "危险品泄漏":
                self._handle_hazardous(event_info)
        self._sync_status()

    def _handle_fire(self, event):
        severity = event.get("severity", 3)
        vehicles_used = ["水罐消防车"]
        if severity >= 4:
            vehicles_used.append("泡沫消防车")
        self._assign_vehicles(vehicles_used)
        ops_info = {
            "event_id": event.get("id"),
            "type": "火灾",
            "level": severity,
            "vehicles": vehicles_used,
            "personnel": 6 + severity * 2,
            "equipment": ["破拆工具组", "空气呼吸器", "灭火弹"]
        }
        self.current_ops.append(ops_info)

        # 协同日志：消防→交通（请求交通管制）；任务接收回执由基类经总线上报
        add_coordination_log(
            "communication", self.name, "交通智能体",
            f"请求支援：火灾现场需要交通管制 | {event.get('location')} | 预计{6 + severity * 2}人参与",
            "请求支援"
        )
        
        print(f"【消防智能体】🔥 火灾事件 #{event.get('id')} | 等级{severity}级 | 出动: {', '.join(vehicles_used)}")

    def _handle_flood(self, event):
        self._assign_vehicles(["抢险救援车"])
        ops_info = {
            "event_id": event.get("id"),
            "type": "内涝灾害",
            "level": event.get("severity", 3),
            "vehicles": ["抢险救援车"],
            "personnel": 4,
            "equipment": ["抽水设备", "救生衣"]
        }
        self.current_ops.append(ops_info)
        print(f"【消防智能体】🌊 内涝灾害 #{event.get('id')} | 出动抢险救援车排水")

    def _handle_hazardous(self, event):
        self._assign_vehicles(["泡沫消防车"])
        ops_info = {
            "event_id": event.get("id"),
            "type": "危险品泄漏",
            "level": event.get("severity", 4),
            "vehicles": ["泡沫消防车"],
            "personnel": 8,
            "equipment": ["防护服", "空气呼吸器", "气体检测仪"]
        }
        self.current_ops.append(ops_info)
        print(f"【消防智能体】☠️ 危险品泄漏 #{event.get('id')} | 启动专业防护装备")

    def _assign_vehicles(self, vehicle_names):
        for v in self.vehicles:
            if v["name"] in vehicle_names and v["status"] == "online":
                v["assigned"] = True

    def _release_vehicles(self):
        for v in self.vehicles:
            v["assigned"] = False
        self.current_ops = []

    def _sync_status(self):
        online = sum(1 for v in self.vehicles if v["status"] == "online")
        assigned = sum(1 for v in self.vehicles if v["assigned"])
        status = {
            "total_tasks": self.total_tasks,
            "processing": self.processing,
            "vehicles": {
                "online": online,
                "total": len(self.vehicles),
                "assigned": assigned,
                "details": self.vehicles.copy()
            },
            "personnel": self.personnel.copy(),
            "equipment": self.equipment[:],
            "current_ops": self.current_ops.copy(),
            "detail_info": f"累计任务 {self.total_tasks} 起，车辆 {online}/{len(self.vehicles)} 在线，{assigned} 辆出动"
        }
        self.comm.set_agent_status(self.name, status)

    def get_status(self):
        fire_evt_list = ["火灾", "内涝灾害", "危险品泄漏"]
        # 统计全局事件列表中本人负责且仍在处理中的事件
        self.processing = sum(
            1 for ev in self.events
            if ev.get('event_type') in fire_evt_list and ev.get("status") == "processing"
        )

        # 清理已完成的任务
        self.current_ops = [op for op in self.current_ops if any(
            e.get("id") == op["event_id"] and e.get("status") == "processing"
            for e in self.events
        )]

        # 无在处置任务时释放车辆
        if self.processing == 0:
            self._release_vehicles()

        self._sync_status()
        online = sum(1 for v in self.vehicles if v["status"] == "online")
        assigned = sum(1 for v in self.vehicles if v["assigned"])

        return {
            "work_state": "处置中" if self.processing else "待命",
            "total_tasks": self.total_tasks,
            "processing": self.processing,
            "vehicles_online": f"{online}/{len(self.vehicles)}",
            "vehicles_assigned": assigned,
            "personnel": self.personnel,
            "current_ops": self.current_ops,
            "detail_info": f"处置中 {self.processing} 起 | 累计 {self.total_tasks} 起 | 车辆 {online}/{len(self.vehicles)} 在线"
        }
