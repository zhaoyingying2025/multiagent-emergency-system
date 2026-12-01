"""
智能体基类 - 所有专业智能体的公共父类
通过 comm_hub 与其他智能体通信
"""
from .comm import comm_hub


class BaseAgent:
    """所有专业智能体的基类

    每个专业智能体（消防、交通、医疗、安防、气象）都继承自此类，
    并根据各自的职责重写 step()、update_status() 等方法。

    Attributes:
        name: 智能体的标识名称（如 "消防智能体"）
        comm: 指向全局通信中心，用于上报状态、发送/接收消息
        detail_info: 智能体当前状态的文本摘要，供大屏展示
    """

    def __init__(self, name):
        self.name = name
        self.comm = comm_hub  # 绑定全局通信中心
        self.detail_info = ""
        self.events = []  # 由调度中枢注入的全局事件列表（只读引用）
        self.comm.register_agent(self)  # 注册到消息总线，才能收到分发的消息

    def step(self, event_info=None):
        """执行一个时间步的逻辑（由具体智能体重写）"""
        pass

    def handle_message(self, msg):
        """总线消息入口：默认把事件类消息交给 step() 处置，并向中枢回执"""
        content = msg.content if isinstance(msg.content, dict) else {}
        if msg.msg_type == "event" and content.get("event_type") == "incident_start":
            event = content.get("data") or {}
            self.step(event)
            # 真实回执：由智能体自己上报，中枢统一落协同日志
            self.send_to("调度中枢", "response", {
                "summary": f"✅ 任务确认：{event.get('event_type')} | {self.name}已接收任务 | 正在调度资源",
                "action": "任务接收",
            })

    def update_status(self, **kwargs):
        """更新自身状态（由具体智能体重写）"""
        pass

    def subscribe(self, topic):
        """在消息总线上订阅一个主题"""
        self.comm.subscribe(self.name, topic)

    def broadcast(self, msg_type, data, priority=0):
        """通过通信中心广播一条消息"""
        self.comm.broadcast(msg_type, event_type=self.name, content=data,
                            sender=self.name, priority=priority)

    def send_to(self, target, msg_type, data, **kwargs):
        """向另一个智能体发送一条点对点消息"""
        return self.comm.send(target, msg_type, data, sender=self.name,
                              priority=kwargs.get("priority", 0))

    def get_status(self):
        """获取智能体当前状态（供 API 查询）"""
        return {
            "name": self.name,
            "status": "在线",
            "detail_info": self.detail_info,
        }
