"""
通信中心 - 多智能体协同的消息总线
- CommHub: 各智能体之间消息分发和状态同步的中枢
- 协同日志: 记录智能体间通信内容，供大屏展示
"""
import threading
import time
from collections import defaultdict
from datetime import datetime


# ===== 协同日志存储 =====
COORDINATION_LOGS = []
_LOG_LOCK = threading.RLock()


def add_coordination_log(log_type, from_agent, to_agent, content, action_type="通信"):
    """添加一条协同日志

    Args:
        log_type: dispatch(调度指令) / response(响应) / communication(智能体间通信) / system(系统)
        from_agent: 消息发送方
        to_agent: 消息接收方
        content: 日志正文
        action_type: 动作标签
    """
    log_entry = {
        "type": log_type,
        "from": from_agent,
        "to": to_agent,
        "content": content,
        "action": action_type,
        "time": datetime.now().strftime("%H:%M:%S"),
        "timestamp": time.time(),
    }
    with _LOG_LOCK:
        COORDINATION_LOGS.append(log_entry)

        # 只保留最近 50 条，避免无限增长
        if len(COORDINATION_LOGS) > 50:
            COORDINATION_LOGS[:] = COORDINATION_LOGS[-50:]

    return log_entry


def get_coordination_logs(limit=20):
    """获取最近的协同日志（供前端查询）"""
    with _LOG_LOCK:
        return COORDINATION_LOGS[-limit:]


class Message:
    """总线消息

    Attributes:
        msg_type: event / command / query / response / status 等
        sender: 发送方名称
        content: 消息体；event 类消息统一为 {"event_type": 主题, "data": 事件数据}
        topic: 主题，用于订阅匹配
        priority: 优先级，数值越大越先分发
    """

    __slots__ = ("msg_type", "sender", "content", "topic", "priority", "ts")

    def __init__(self, msg_type, sender, content=None, topic="", priority=0):
        self.msg_type = msg_type
        self.sender = sender
        self.content = content if isinstance(content, dict) else {}
        self.topic = topic
        self.priority = priority
        self.ts = time.time()


class CommHub:
    """通信中心（消息总线）

    所有智能体共享一个全局 comm_hub 对象，用于：
    - subscribe / publish: 按主题订阅与投递
    - broadcast: 广播给所有已注册的消息处理者
    - send: 点对点投递
    - pump / start: 由后台线程驱动，把队列中的消息交给目标对象的 handle_message
    - set_agent_status / get_agent_status: 状态报送与查询
    """

    def __init__(self):
        self._agent_statuses = {}  # 各智能体上报的状态
        self._lock = threading.RLock()
        self._subscriptions = defaultdict(set)  # topic -> {agent_name}
        self._handlers = {}  # name -> 具备 handle_message 的对象（智能体或调度中枢）
        self._queue = []  # [(priority, seq, target, Message)]
        self._seq = 0
        self._max_queue = 200
        self._dispatched = 0
        self._dropped = 0
        self._thread = None

    # ------------------ 注册与订阅 ------------------
    def register_agent(self, agent):
        """注册智能体，供消息分发定位"""
        with self._lock:
            self._handlers[agent.name] = agent
        return agent

    def register_handler(self, name, handler):
        """注册非智能体消息处理者（如调度中枢自身）"""
        with self._lock:
            self._handlers[name] = handler

    def subscribe(self, agent_name, topic):
        """订阅某个主题"""
        with self._lock:
            self._subscriptions[topic].add(agent_name)

    def subscribers(self, topic):
        """查询某主题的订阅者"""
        with self._lock:
            return set(self._subscriptions.get(topic, ()))

    # ------------------ 消息投递 ------------------
    def _enqueue(self, msg, targets):
        with self._lock:
            targets = [t for t in dict.fromkeys(targets) if t in self._handlers]
            for target in targets:
                self._queue.append((msg.priority, self._seq, target, msg))
                self._seq += 1
            while len(self._queue) > self._max_queue:
                self._queue.pop(0)
                self._dropped += 1
        return len(targets)

    def publish(self, topic, data, sender="调度中枢", msg_type="event", priority=0):
        """向订阅了该主题的智能体投递消息"""
        content = {"event_type": topic, "data": data} if msg_type == "event" else dict(data)
        msg = Message(msg_type, sender, content, topic=topic, priority=priority)
        return self._enqueue(msg, self.subscribers(topic))

    def broadcast(self, msg_type, event_type, content, sender="调度中枢", priority=0):
        """广播一条消息给所有已注册的消息处理者"""
        msg = Message(msg_type, sender, {"event_type": event_type, "data": content},
                      topic=event_type, priority=priority)
        with self._lock:
            targets = list(self._handlers.keys())
        return self._enqueue(msg, targets)

    def send(self, target, msg_type, content, sender="调度中枢", priority=0):
        """点对点投递给指定处理者"""
        msg = Message(msg_type, sender, content, priority=priority)
        return self._enqueue(msg, [target])

    # ------------------ 分发 ------------------
    def pump(self, max_messages=50):
        """按优先级分发队列中的消息，返回本次处理条数"""
        processed = 0
        while processed < max_messages:
            with self._lock:
                if not self._queue:
                    break
                self._queue.sort(key=lambda item: (-item[0], item[1]))
                _, _, target, msg = self._queue.pop(0)
                handler = self._handlers.get(target)
            if handler is None:
                self._dropped += 1
                continue
            try:
                handler.handle_message(msg)
                self._dispatched += 1
            except Exception as exc:  # 单个处理者异常不阻断整条总线
                print(f"[CommHub] {target} 处理消息异常: {exc}")
            processed += 1
        return processed

    def start(self, interval=0.2):
        """启动后台分发线程（幂等）"""
        if self._thread is not None and self._thread.is_alive():
            return self._thread
        self._thread = threading.Thread(target=self._run, args=(interval,), name="comm-hub", daemon=True)
        self._thread.start()
        return self._thread

    def _run(self, interval):
        while True:
            try:
                self.pump()
            except Exception as exc:
                print(f"[CommHub] 分发线程异常: {exc}")
            time.sleep(interval)

    def stats(self):
        """总线运行统计（便于排查）"""
        with self._lock:
            return {"queued": len(self._queue), "dispatched": self._dispatched, "dropped": self._dropped}

    # ------------------ 状态报送 ------------------
    def set_agent_status(self, name, status_dict):
        """让智能体上报自己的状态"""
        if not isinstance(status_dict, dict):
            return
        with self._lock:
            self._agent_statuses[name] = dict(status_dict)

    def get_agent_status(self, name):
        """查询某个智能体的状态"""
        with self._lock:
            return dict(self._agent_statuses.get(name, {}))


# 全局单例：所有智能体共享同一个通信中心
comm_hub = CommHub()
