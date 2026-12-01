"""
医疗智能体 - 处理医疗急救、事故伤情分析等
包含伤情分级、救护车调配、医院推荐等核心算法
"""
import random
import math
import re
from dataclasses import dataclass, field
from typing import List, Optional

from .base import BaseAgent


# ===== 医疗算法核心常量 =====

# 特殊人群关键词
SPECIAL_GROUPS = {
    "儿童": {
        "age_min": 0,
        "age_max": 14,
        "keywords": ["儿童", "小孩", "幼儿", "婴儿", "未成年", "学生", "宝宝", "男童", "女童", "小学", "初中生", "幼稚园", "托儿所", "少儿", "孩童", "小娃", "小家伙", "小学生", "中学生"]
    },
    "老人": {
        "age_min": 60,
        "age_max": 150,
        "keywords": ["老人", "老年", "高龄", "60岁", "65岁", "70岁", "80岁", "大爷", "大妈", "老爷爷", "老奶奶", "老翁", "老妪", "花甲", "古稀", "耄耋", "长者", "退休", "养老金"]
    },
    "孕妇": {
        "keywords": ["孕妇", "怀孕", "妊娠", "准妈妈", "待产", "临产", "产妇", "产检", "孕期", "怀胎", "身孕", "孕中", "预产期", "孕检", "胎动", "孕吐"]
    },
    "残障人士": {
        "keywords": ["残疾", "轮椅", "拐杖", "盲人", "聋哑", "肢体障碍", "智障", "截瘫", "截肢", "精神障碍证", "残疾证", "视力障碍", "听力障碍", "言语障碍", "多重残疾", "脑瘫", "肌无力"]
    },
    "基础病重症": {
        "keywords": ["心脏病", "冠心病", "心梗", "脑梗", "高血压", "糖尿病", "肾病", "肝病", "癌症", "肿瘤", "血友病", "癫痫", "哮喘", "慢阻肺", "尿毒症", "肝硬化", "脑卒中", "帕金森", "类风湿", "系统性红斑狼疮"]
    },
    "精神异常": {
        "keywords": ["精神病", "精神异常", "精神分裂", "抑郁症", "躁狂症", "焦虑症", "自杀倾向", "幻觉", "妄想", "精神障碍", "心理疾病", "情绪失控", "行为异常", "自言自语", "躁郁症", "PTSD"]
    }
}

# 事故等级条件
ACCIDENT_CONDITIONS = {
    "I级": [
        "10人及以上死亡", "50人及以上重伤", "爆炸", "大规模火灾", "化学泄漏",
        "毒气泄漏", "恐怖袭击", "地震", "洪水", "3辆以上连环事故",
        "建筑物整体坍塌", "桥梁坍塌", "隧道坍塌", "重大公共设施故障", "多地点同时发生事故",
        "核泄漏风险", "重大环境污染事件", "重要交通枢纽瘫痪", "危险化学品重大事故", "省级以上政府启动应急响应"
    ],
    "II级": [
        "5-9人死亡", "10-49人重伤", "2-3辆车辆连环相撞", "高空坠落", "溺水",
        "大面积烧伤", "有毒有害物质泄漏", "群体性突发事件", "踩踏事故", "5-9人伤亡",
        "地铁事故", "电梯事故", "矿井事故", "化工厂事故", "液化气泄漏",
        "高压触电事故", "锅炉爆炸", "建筑物局部坍塌", "大型活动事故", "市级政府启动应急响应"
    ],
    "III级": [
        "3-4人死亡", "3-9人重伤", "1-2辆车辆事故", "机械伤害", "触电",
        "非群体性中毒", "建筑施工事故", "食品安全事故", "危险化学品小范围泄漏", "小型火灾",
        "道路交通事故", "校园安全事故", "公共场所意外", "小型爆炸", "燃气泄漏",
        "小型坍塌事故", "医疗纠纷事件", "群体性斗殴", "高空坠物伤人", "县级政府启动应急响应"
    ],
    "IV级": [
        "1-2人死亡", "1-2人重伤", "1辆车辆轻微事故", "跌倒", "割伤",
        "扭伤", "轻微碰撞", "局部设施故障", "轻度职业伤害", "轻微烫伤",
        "异物卡喉", "轻微骨折", "轻微脑震荡", "轻度烧伤", "皮肤擦伤",
        "一般性疾病发作", "醉酒闹事", "轻微过敏反应", "中暑", "无需启动应急响应"
    ]
}

# 事件类型 × 事件等级 → 事故描述片段
# 键为事件等级（1-5），值为包含多条 ACCIDENT_CONDITIONS 条件的描述，
# 使 judge_accident_level 能够据此判定出对应的事故等级（5→I级 … 1→IV级）
EVENT_ACCIDENT_TEXT = {
    "火灾": {
        5: "大规模火灾，爆炸，建筑物整体坍塌",
        4: "大面积烧伤，建筑物局部坍塌，10-49人重伤",
        3: "小型火灾，3-9人重伤，公共场所意外",
        2: "轻微烫伤，1-2人重伤，局部设施故障",
        1: "轻微烫伤，1-2人重伤，局部设施故障",
    },
    "交通事故": {
        5: "3辆以上连环事故，爆炸，10人及以上死亡",
        4: "2-3辆车辆连环相撞，5-9人死亡",
        3: "1-2辆车辆事故，道路交通事故，3-9人重伤",
        2: "1辆车辆轻微事故，轻微碰撞，皮肤擦伤",
        1: "1辆车辆轻微事故，轻微碰撞，皮肤擦伤",
    },
    "内涝灾害": {
        5: "洪水，建筑物整体坍塌，10人及以上死亡",
        4: "溺水，5-9人死亡，建筑物局部坍塌",
        3: "3-4人死亡，小型坍塌事故，触电",
        2: "跌倒，扭伤，轻微碰撞",
        1: "跌倒，扭伤，轻微碰撞",
    },
    "公共安全": {
        5: "恐怖袭击，爆炸，多地点同时发生事故",
        4: "群体性突发事件，踩踏事故，大型活动事故",
        3: "群体性斗殴，公共场所意外，3-4人死亡",
        2: "醉酒闹事，轻微碰撞",
        1: "醉酒闹事，轻微碰撞",
    },
    "医疗急救": {
        5: "10人及以上死亡，50人及以上重伤，爆炸",
        4: "5-9人死亡，10-49人重伤",
        3: "3-4人死亡，3-9人重伤，医疗纠纷事件",
        2: "一般性疾病发作，中暑",
        1: "一般性疾病发作，中暑",
    },
    "危险品泄漏": {
        5: "化学泄漏，毒气泄漏，爆炸",
        4: "有毒有害物质泄漏，液化气泄漏，5-9人死亡",
        3: "危险化学品小范围泄漏，非群体性中毒，燃气泄漏",
        2: "轻度职业伤害，皮肤擦伤",
        1: "轻度职业伤害，皮肤擦伤",
    },
}

# 未登记类型时使用的通用描述
DEFAULT_ACCIDENT_TEXT = {
    5: "10人及以上死亡，50人及以上重伤，爆炸",
    4: "5-9人死亡，10-49人重伤，建筑物局部坍塌",
    3: "3-4人死亡，3-9人重伤，公共场所意外",
    2: "1-2人重伤，局部设施故障，轻微碰撞",
    1: "1-2人重伤，局部设施故障，轻微碰撞",
}

# 救护车备用比例
AMBULANCE_RESERVE_RATIO = {
    "I级": 0.30,
    "II级": 0.20,
    "III级": 0.10,
    "IV级": 0.00
}

# 救护车容量
AMBULANCE_CAPACITY = {
    "critical": 1,
    "severe": 2,
    "moderate": 3,
    "mild": 5
}

# 医疗设备清单
MEDICAL_EQUIPMENT = {
    "critical": ["心肺复苏仪", "除颤仪", "呼吸机", "氧气瓶", "输液泵", "吸引器", "止血带", "骨折固定器材"],
    "severe": ["心肺复苏仪", "除颤仪", "呼吸机", "氧气瓶", "输液泵", "吸引器", "止血带", "骨折固定器材"],
    "moderate": ["氧气袋", "血压计", "血糖仪", "简易呼吸器", "消毒用品", "缝合包"],
    "mild": ["急救箱", "绷带", "创可贴", "碘伏", "体温计"],
    "special": ["儿童安全座椅", "孕妇专用担架", "轮椅", "输液保暖装置"]
}

# 医院推荐
HOSPITAL_RECOMMENDATION = {
    "critical": {"type": "三级甲等综合医院", "departments": ["急诊科", "创伤外科", "ICU"], "reason": "危重患者需要最高级别的医疗救治"},
    "severe": {"type": "三级甲等综合医院", "departments": ["急诊科", "创伤外科", "ICU"], "reason": "重度患者需要高水平综合救治"},
    "moderate": {"type": "二级以上综合医院", "departments": ["急诊科", "外科"], "reason": "中度患者需要专业医疗处理"},
    "mild": {"type": "社区医院/诊所", "departments": ["全科", "外科"], "reason": "轻度患者可在基层医疗机构处理"},
    "children": {"type": "儿童医院/妇幼保健院", "departments": ["儿科急诊"], "reason": "儿童患者需要专科医疗"},
    "pregnant": {"type": "妇幼保健院", "departments": ["妇产科"], "reason": "孕妇需要专业产科救治"},
    "mental": {"type": "精神病专科医院", "departments": ["精神科"], "reason": "精神异常患者需要专科治疗"}
}


# ===== 数据模型 =====

@dataclass
class Casualty:
    injury_description: str
    severity: str = "moderate"
    special_types: List[str] = field(default_factory=list)


@dataclass
class AccidentLevel:
    level: str
    label: str
    color: str
    description: str
    matched_conditions: List[str] = field(default_factory=list)


@dataclass
class SpecialGroups:
    count: int
    details: List[dict] = field(default_factory=list)


@dataclass
class AmbulanceResult:
    count: int
    base_count: int
    reserve_count: int
    reserve_ratio: float
    reason: str
    vehicle_types: List[str]


@dataclass
class AnalysisResult:
    accident_level: AccidentLevel
    special_groups: SpecialGroups
    ambulance: AmbulanceResult
    medical_equipment: List[str]
    hospital_type: str
    hospital_departments: List[str]
    hospital_reason: str


# ===== 核心算法函数 =====

def build_accident_text(event_type: str, severity) -> str:
    """把事件类型与事件等级映射为可判定的事故描述文本"""
    try:
        sev = int(severity)
    except (TypeError, ValueError):
        sev = 3
    sev = max(1, min(5, sev))
    template = EVENT_ACCIDENT_TEXT.get(event_type, DEFAULT_ACCIDENT_TEXT)
    return f"{event_type}，{template[sev]}"


def judge_accident_level(accident_text: str) -> AccidentLevel:
    """判断事故等级"""
    level_order = ["I级", "II级", "III级", "IV级"]
    for level in level_order:
        matched = []
        for condition in ACCIDENT_CONDITIONS[level]:
            if condition in accident_text:
                matched.append(condition)
        if len(matched) >= 2:
            level_info = {
                "I级": {"label": "特别重大事故", "color": "#FF4D4F"},
                "II级": {"label": "重大事故", "color": "#FF7A45"},
                "III级": {"label": "较大事故", "color": "#FAAD14"},
                "IV级": {"label": "一般事故", "color": "#165DFF"}
            }
            return AccidentLevel(
                level=level,
                label=level_info[level]["label"],
                color=level_info[level]["color"],
                description=f"匹配到{len(matched)}个条件",
                matched_conditions=matched[:5]
            )
    return AccidentLevel(level="IV级", label="一般事故", color="#165DFF", description="未明确匹配条件")


def identify_special_groups(casualties: List[Casualty]) -> SpecialGroups:
    """识别特殊人群"""
    group_counts = {}
    for casualty in casualties:
        text = casualty.injury_description
        age_match = re.search(r'(\d+)\s*岁', text)
        age = int(age_match.group(1)) if age_match else None
        for group_name, group_config in SPECIAL_GROUPS.items():
            is_match = False
            if age is not None and "age_min" in group_config:
                if group_config["age_min"] <= age <= group_config["age_max"]:
                    is_match = True
            if not is_match and "keywords" in group_config:
                for keyword in group_config["keywords"]:
                    if keyword in text:
                        is_match = True
                        break
            if is_match:
                group_counts[group_name] = group_counts.get(group_name, 0) + 1
                casualty.special_types.append(group_name)
    details = [{"type": k, "count": v} for k, v in group_counts.items()]
    return SpecialGroups(count=sum(group_counts.values()), details=details)


def calculate_ambulance(casualties: List[Casualty], accident_level: str) -> AmbulanceResult:
    """计算所需救护车数量"""
    severity_counts = {"critical": 0, "severe": 0, "moderate": 0, "mild": 0}
    for casualty in casualties:
        severity = casualty.severity.lower()
        if severity in severity_counts:
            severity_counts[severity] += 1
    base_count = 0
    for severity, count in severity_counts.items():
        if count > 0:
            base_count += math.ceil(count / AMBULANCE_CAPACITY[severity])
    reserve_ratio = AMBULANCE_RESERVE_RATIO.get(accident_level, 0)
    reserve_count = math.ceil(base_count * reserve_ratio) if reserve_ratio > 0 else 0
    total_count = base_count + reserve_count
    vehicle_types = []
    if accident_level == "I级":
        vehicle_types = ["监护型救护车", "负压救护车（视情况）", "大型救护巴士（批量转运）"]
    elif accident_level == "II级":
        vehicle_types = ["监护型救护车", "负压救护车（视情况）"]
    else:
        vehicle_types = ["监护型救护车"]
    return AmbulanceResult(
        count=total_count,
        base_count=base_count,
        reserve_count=reserve_count,
        reserve_ratio=reserve_ratio,
        reason=f"基础{base_count}辆 + 备用{reserve_count}辆（{int(reserve_ratio*100)}%）",
        vehicle_types=vehicle_types
    )


def recommend_medical_equipment(casualties: List[Casualty]) -> List[str]:
    """推荐医疗设备"""
    equipment = set()
    has_special = False
    for casualty in casualties:
        severity = casualty.severity.lower()
        if severity in MEDICAL_EQUIPMENT:
            equipment.update(MEDICAL_EQUIPMENT[severity])
        if casualty.special_types:
            has_special = True
    if has_special:
        equipment.update(MEDICAL_EQUIPMENT["special"])
    return sorted(list(equipment))


def recommend_hospital(casualties: List[Casualty]) -> dict:
    """推荐收治医院"""
    max_severity = "mild"
    has_children = False
    has_pregnant = False
    has_mental = False
    severity_order = {"mild": 1, "moderate": 2, "severe": 3, "critical": 4}
    for casualty in casualties:
        severity = casualty.severity.lower()
        if severity_order.get(severity, 0) > severity_order.get(max_severity, 0):
            max_severity = severity
        for special in casualty.special_types:
            if special == "儿童":
                has_children = True
            elif special == "孕妇":
                has_pregnant = True
            elif special == "精神异常":
                has_mental = True
    if has_mental:
        return HOSPITAL_RECOMMENDATION["mental"]
    elif has_pregnant:
        return HOSPITAL_RECOMMENDATION["pregnant"]
    elif has_children and max_severity in ["mild", "moderate"]:
        return HOSPITAL_RECOMMENDATION["children"]
    else:
        return HOSPITAL_RECOMMENDATION.get(max_severity, HOSPITAL_RECOMMENDATION["mild"])


def analyze(accident_text: str, casualties: List[Casualty]) -> AnalysisResult:
    """综合分析"""
    accident_level = judge_accident_level(accident_text)
    special_groups = identify_special_groups(casualties)
    ambulance = calculate_ambulance(casualties, accident_level.level)
    medical_equipment = recommend_medical_equipment(casualties)
    hospital = recommend_hospital(casualties)
    return AnalysisResult(
        accident_level=accident_level,
        special_groups=special_groups,
        ambulance=ambulance,
        medical_equipment=medical_equipment,
        hospital_type=hospital["type"],
        hospital_departments=hospital["departments"],
        hospital_reason=hospital["reason"]
    )


# ===== 医疗智能体 =====

class MedicalAgent(BaseAgent):
    """医疗智能体"""
    
    def __init__(self, agent_name):
        super().__init__(agent_name)
        self.last_analyse_result: Optional[AnalysisResult] = None
        self.task_count = 0

    def update_status(self):
        if self.last_analyse_result is None:
            self.detail_info = "床位剩余：充足 | 救护车在线：5/5 | 急救响应：0次"
        else:
            res = self.last_analyse_result
            bed_text = "紧张" if res.ambulance.count >= 3 else "充足"
            self.detail_info = (f"事故等级:{res.accident_level.label},"
                                f"需救护车{res.ambulance.count}辆,"
                                f"特殊伤员{res.special_groups.count}人,"
                                f"推荐:{res.hospital_type}|床位剩余：{bed_text} | 救护车在线：5/5 | 急救响应：{self.task_count}次")
        self.comm.set_agent_status(self.name, {
            "detail_info": self.detail_info,
            "task_count": self.task_count,
            "last_analyse_result": {
                "level": self.last_analyse_result.accident_level.level if self.last_analyse_result else None,
                "label": self.last_analyse_result.accident_level.label if self.last_analyse_result else None
            } if self.last_analyse_result else None
        })

    def step(self, event_info: dict = None):
        super().step()
        if event_info and "event_type" in event_info:
            self.task_count += 1
            injure_pool = [
                Casualty("30岁男性，骨折大出血", severity="severe"),
                Casualty("5岁女童轻微擦伤", severity="mild"),
                Casualty("68岁老人心脏病突发摔伤", severity="critical", special_types=["老人", "基础病重症"]),
                Casualty("25岁孕妇磕碰腹痛", severity="moderate", special_types=["孕妇"])
            ]
            et = event_info["event_type"]
            severity = event_info.get("severity", 3)
            # 伤员数量随事件等级递增，最多取伤员池上限
            try:
                rand_num = max(1, min(len(injure_pool), int(severity)))
            except (TypeError, ValueError):
                rand_num = 3
            casualty_list = random.sample(injure_pool, rand_num)
            event_desc = build_accident_text(et, severity)
            self.last_analyse_result = analyze(event_desc, casualty_list)
            print(f"【医疗分析结果】{et} | {self.last_analyse_result.accident_level.label} | 调配救护车{self.last_analyse_result.ambulance.count}辆")
        self.update_status()
