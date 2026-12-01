"""
安防智能体 - 处理安防警戒、区域封锁、人群管控等
"""
import time
import random
from typing import Dict, Any

from .base import BaseAgent


class SecurityAgent(BaseAgent):
    """安防智能体 - 执行安防动作，听从协调者指挥"""
    
    def __init__(self, name: str = "security"):
        super().__init__(name)
        
        self._perimeter: Dict[str, Any] = {
            "active": False, "zone": None, "radius": 0, "start_time": None
        }
        self._lockdown: Dict[str, Any] = {
            "active": False, "area": None, "reason": None, "start_time": None
        }
        self._crowd_control: Dict[str, Any] = {
            "active": False, "location": None, "measure": None, "estimated_crowd_size": 0
        }
        
        self._action_delay = 0.5  # 缩短测试延迟，加快运行速度
        self._init_subscriptions()
        self._update_combined_status()
    
    def _init_subscriptions(self):
        self.comm.subscribe(self.name, "incident_location_changed")
        self.comm.subscribe(self.name, "incident_priority_changed")
    
    def _update_combined_status(self):
        active_state = "active" if (self._perimeter["active"] or
                              self._lockdown["active"] or
                              self._crowd_control["active"]) else "idle"
        status_detail = {
            "state": active_state,
            "perimeter": self._perimeter.copy(),
            "lockdown": self._lockdown.copy(),
            "crowd_control": self._crowd_control.copy()
        }
        message = self._generate_status_message()
        self.update_status(message=message, **status_detail)
        payload = dict(status_detail)
        payload["message"] = message
        payload["detail_info"] = self.detail_info or message
        self.comm.set_agent_status(self.name, payload)
    
    def _generate_status_message(self) -> str:
        if self._lockdown["active"]:
            return f"区域封锁中 - {self._lockdown['area']} ({self._lockdown['reason']})"
        if self._perimeter["active"]:
            return f"现场警戒中 - 区域: {self._perimeter['zone']}, 半径: {self._perimeter['radius']}m"
        if self._crowd_control["active"]:
            return f"人群管控中 - 地点: {self._crowd_control['location']}, 措施: {self._crowd_control['measure']}"
        return "待命中"
    
    def _execute_perimeter(self, zone: str, radius: float):
        print(f"[安防] 正在设置警戒区域: {zone}, 半径 {radius} 米...")
        time.sleep(self._action_delay)
        self._perimeter = {"active": True, "zone": zone, "radius": radius, "start_time": time.time()}
        print(f"[安防] ✅ 警戒区域已设置")
        self.send_to("调度中枢", "response", {
            "summary": f"警戒区域设置完成: {zone}",
            "action": "set_perimeter",
            "status": "success",
            "details": self._perimeter.copy()
        })
    
    def _execute_lockdown(self, area: str, reason: str):
        print(f"[安防] 正在封锁区域: {area}, 原因: {reason}...")
        time.sleep(self._action_delay)
        self._lockdown = {"active": True, "area": area, "reason": reason, "start_time": time.time()}
        self._perimeter["active"] = False
        print(f"[安防] 🚨 区域已封锁")
        self.send_to("调度中枢", "response", {
            "summary": f"区域封锁完成: {area}",
            "action": "lockdown",
            "status": "success",
            "details": self._lockdown.copy()
        }, priority=1)
    
    def _execute_crowd_control(self, location: str, measure: str, estimated_size: int = 0):
        print(f"[安防] 正在对 {location} 实施人群管控 (措施: {measure})...")
        time.sleep(self._action_delay)
        self._crowd_control = {
            "active": True, "location": location, "measure": measure, "estimated_crowd_size": estimated_size
        }
        print(f"[安防] 👥 人群管控已启动")
        self.send_to("调度中枢", "response", {
            "summary": f"人群管控已启动: {location} ({measure})",
            "action": "crowd_control",
            "status": "success",
            "details": self._crowd_control.copy()
        })
    
    def _execute_release(self, target: str = "all"):
        released = []
        if target in ("all", "perimeter") and self._perimeter["active"]:
            self._perimeter["active"] = False
            released.append("警戒")
        if target in ("all", "lockdown") and self._lockdown["active"]:
            self._lockdown["active"] = False
            released.append("封锁")
        if target in ("all", "crowd_control") and self._crowd_control["active"]:
            self._crowd_control["active"] = False
            released.append("人群管控")
        
        if released:
            print(f"[安防] 已解除: {', '.join(released)}")
            self.send_to("调度中枢", "response", {
                "summary": f"已解除: {', '.join(released)}",
                "action": "release",
                "status": "success"
            })
        self._update_combined_status()
    
    def _execute_status_report(self):
        self.send_to("调度中枢", "status", {
            "summary": self._generate_status_message(),
            "full_status": {
                "perimeter": self._perimeter,
                "lockdown": self._lockdown,
                "crowd_control": self._crowd_control
            }
        })
    
    def handle_message(self, msg):
        content = msg.content if isinstance(msg.content, dict) else {}
        msg_type = msg.msg_type
        sender = msg.sender

        # 事件类消息：按事件类型下发对应安防指令
        if msg_type == "event" and content.get("event_type") == "incident_start":
            self.step(content.get("data") or {})
            return

        if msg_type == "command":
            action = content.get("action")
            if action == "set_perimeter":
                self._execute_perimeter(content.get("zone", "default"), content.get("radius", 100.0))
            elif action == "lockdown":
                self._execute_lockdown(content.get("area", "全区域"), content.get("reason", "安全事件"))
            elif action == "crowd_control":
                self._execute_crowd_control(content.get("location", "未知"),
                                           content.get("measure", "monitor"), content.get("estimated_size", 0))
            elif action == "release":
                self._execute_release(content.get("target", "all"))
            elif action == "update_global_info":
                if content.get("incident_location"):
                    print(f"[安防] 📍 接收到事件位置更新: {content.get('incident_location')}")
                if content.get("priority_level") is not None:
                    print(f"[安防] ⚠️ 接收到事件优先级更新: {content.get('priority_level')}")
            else:
                print(f"[安防] 收到未知命令: {action}")
                self.send_to(sender, "response", {"summary": f"未知命令: {action}", "status": "error"})
        elif msg_type == "query":
            query_type = content.get("query")
            if query_type == "status":
                self._execute_status_report()
        elif msg_type == "event":
            event_type = content.get("event_type")
            event_data = content.get("data", {})
            if event_type == "incident_location_changed":
                print(f"[安防] 🔔 事件位置变化: {event_data.get('new_location')}")
            elif event_type == "incident_priority_changed":
                print(f"[安防] 🔔 事件优先级变化: {event_data.get('new_priority')}")
        self._update_combined_status()

    def step(self, event_info=None):
        super().step(event_info)
        if not (isinstance(event_info, dict) and event_info.get("event_type")):
            if not (self._perimeter["active"] or self._lockdown["active"] or self._crowd_control["active"]):
                self._update_combined_status()
            return

        # 事件到场后，通过消息总线向自身投递安防指令（异步执行，不阻塞调度线程）
        location = event_info.get("location", "事发区域")
        evt = event_info["event_type"]
        if evt in ("火灾", "危险品泄漏"):
            self.comm.send(self.name, "command",
                           {"action": "lockdown", "area": location, "reason": f"{evt}突发事件封锁"},
                           sender="调度中枢", priority=1)
        elif evt == "交通事故":
            self.comm.send(self.name, "command",
                           {"action": "set_perimeter", "zone": location, "radius": 150.0},
                           sender="调度中枢")
        elif evt == "公共安全":
            self.comm.send(self.name, "command",
                           {"action": "crowd_control", "location": location, "measure": "疏导隔离",
                            "estimated_size": random.randint(50, 300)},
                           sender="调度中枢")
