"""
交通智能体 - 处理交通管制、道路疏导等
"""
from .base import BaseAgent


class TrafficAgent(BaseAgent):
    """交通智能体"""
    
    def __init__(self, name):
        super().__init__(name)
        self.road_status = "道路畅通"
        self.current_event = "无"
        self.total_tasks = 0

    def step(self, event_info=None):
        super().step()
        if event_info and event_info.get("event_type"):
            et = event_info["event_type"]
            self.total_tasks += 1
            if et == "交通事故":
                self.road_status = "事发路段拥堵，已开启应急车道"
            elif et in ["火灾", "危险品泄漏"]:
                self.road_status = "周边道路临时交通管制"
            elif et == "公共安全":
                self.road_status = "事发区域人流管控，周边路口临时限流"
            elif et == "内涝灾害":
                self.road_status = "积水路段封闭，绕行引导"
            elif et == "医疗急救":
                self.road_status = "急救绿色通道开启，临时清空救援路线"
            else:
                self.road_status = "正常通行"
            self.current_event = et
            print(f"【交通智能体】{et} → {self.road_status}")
            self.detail_info = f"道路状态：{self.road_status} | 当前处置事件：{et}"
        else:
            self.detail_info = f"道路状态：{self.road_status} | 当前处置事件：无"
        self.update_status()
        self.comm.set_agent_status(self.name, {
            "road_status": self.road_status,
            "current_event": self.current_event,
            "total_tasks": self.total_tasks,
            "detail_info": self.detail_info
        })
    
    def update_status(self, **kwargs):
        pass
    
    def get_status(self):
        return {
            "name": self.name,
            "status": "在线",
            "road_status": self.road_status,
            "current_event": self.current_event,
            "total_tasks": self.total_tasks,
            "detail_info": self.detail_info
        }
