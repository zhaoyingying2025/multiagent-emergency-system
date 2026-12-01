"""
气象智能体 - 接入 Open-Meteo 真实天气数据
支持雨雪、冰雹、雷暴、高温、低温、大风、大雾等多灾种预警
包含云量数据，可准确输出晴、少云、多云、阴天等天气状况
"""
import time
import random
import requests

from config import CITY_COORDS_SHORT

from .base import BaseAgent


class WeatherAgent(BaseAgent):
    """气象智能体功能: 真实天气监测 + 多灾种预警"""
    
    def __init__(self, city: str = "北京"):
        super().__init__("气象智能体")
        self.city = self._trim_city(city)

        # 城市坐标统一来自 config.CITY_COORDS_SHORT（由城市坐标表派生）
        self.city_coords = CITY_COORDS_SHORT

        # 当前天气数据结构（增加 cloud_cover）
        self.current_weather = {
            "temperature": 25.0,
            "humidity": 65,
            "rainfall_3h": 0.0,          # 过去3小时降雨量 (mm)
            "snowfall_3h": 0.0,          # 过去3小时降雪量 (cm)
            "wind_speed": 5.0,           # 平均风速 (km/h)
            "visibility": 10000,         # 能见度 (m)
            "cloud_cover": 0,            # 总云量百分比 0-100
            "condition": "晴",
            "weather_code": 0,           # WMO 天气码
            "alert_level": "normal"
        }

        self._update_interval = 5
        self._step_counter = 0
        self._init_subscriptions()
        self._fetch_real_weather()

    def _trim_city(self, name: str):
        """去掉末尾'市'"""
        return name.rstrip("市")
    
    # ------------------ 通信事件 ------------------
    def _init_subscriptions(self):
        self.comm.subscribe(self.name, "query_weather")
        self.comm.subscribe(self.name, "incident_start")

    def handle_message(self, msg):
        if msg.msg_type == "command":
            if msg.content.get("command") == "query_weather":
                self._respond_weather(msg.sender)
        elif msg.msg_type == "query":
            if msg.content.get("query_type") == "weather":
                self._respond_weather(msg.sender)
        elif msg.msg_type == "event":
            if msg.content.get("event_type") == "incident_start":
                location = msg.content.get("data", {}).get("location", "")
                self._provide_incident_weather(location)

    def step(self, event_info=None):
        super().step(event_info)
        self._step_counter += 1
        if self._step_counter >= self._update_interval:
            self._step_counter = 0
            self._fetch_real_weather()
            self._check_and_alert()

    # ------------------ 数据获取 ------------------
    def _fetch_real_weather(self):
        """从 Open-Meteo 拉取实时气象要素（含云量）"""
        try:
            query_city = self._trim_city(self.city)
            coords = self.city_coords.get(query_city, {"lat": 39.9042, "lon": 116.4074})
            lat, lon = coords["lat"], coords["lon"]

            url = "https://api.open-meteo.com/v1/forecast"
            params = {
                "latitude": lat,
                "longitude": lon,
                "current": ["temperature_2m", "relative_humidity_2m", "wind_speed_10m"],
                "hourly": ["rain", "snowfall", "visibility", "weather_code", "cloud_cover"],
                "timezone": "Asia/Shanghai",
            }

            resp = requests.get(url, params=params, timeout=10)

            if resp.status_code == 200:
                data = resp.json()
                current = data.get("current", {})
                hourly = data.get("hourly", {})

                # 基本要素
                self.current_weather["temperature"] = round(current.get("temperature_2m", 25), 1)
                self.current_weather["humidity"] = current.get("relative_humidity_2m", 65)
                self.current_weather["wind_speed"] = round(current.get("wind_speed_10m", 5), 1)

                # 过去3小时降雨量
                rain_list = hourly.get("rain", [])
                self.current_weather["rainfall_3h"] = sum(rain_list[-3:]) if len(rain_list) >= 3 else 0.0

                # 过去3小时降雪量 (cm)
                snow_list = hourly.get("snowfall", [])
                self.current_weather["snowfall_3h"] = sum(snow_list[-3:]) if len(snow_list) >= 3 else 0.0

                # 能见度 (匹配当前时间)
                time_arr = hourly.get("time", [])
                vis_list = hourly.get("visibility", [])
                cur_time = current.get("time", "")
                if vis_list and time_arr and cur_time in time_arr:
                    idx = time_arr.index(cur_time)
                    self.current_weather["visibility"] = vis_list[idx] if idx < len(vis_list) else (vis_list[-1] if vis_list else 10000)
                elif vis_list:
                    self.current_weather["visibility"] = vis_list[-1]
                else:
                    self.current_weather["visibility"] = 10000

                # WMO 天气码 (取最近一小时)
                wc_list = hourly.get("weather_code", [])
                self.current_weather["weather_code"] = wc_list[-1] if wc_list else 0

                # 云量
                cloud_list = hourly.get("cloud_cover", [])
                self.current_weather["cloud_cover"] = cloud_list[-1] if cloud_list else 0

                self._update_condition()
                self.update_status(state="monitoring", message=f"实时天气 - {query_city}")
                self.comm.set_agent_status(self.name, {
                    "state": "monitoring",
                    "city": self.city,
                    "message": f"实时天气 - {query_city}",
                    "detail_info": f"{self.city} {self.current_weather['condition']} {self.current_weather['temperature']}°C 湿度{self.current_weather['humidity']}%",
                    "weather": self.current_weather.copy()
                })
                print(f"[天气] {query_city} 实时: {self.current_weather['temperature']}°C, {self.current_weather['condition']}")
            else:
                print(f"[天气API错误] 状态码: {resp.status_code}")
                self._use_fallback_weather()

        except Exception as e:
            print(f"[天气API异常] {e}")
            self._use_fallback_weather()

    def _update_condition(self):
        """根据天气码、云量、能见度反推天气现象"""
        cloud = self.current_weather["cloud_cover"]
        code = self.current_weather["weather_code"]
        rain = self.current_weather["rainfall_3h"]

        if code == 95 or code == 96 or code == 99:
            self.current_weather["condition"] = "雷暴"
        elif code == 61 or code == 63 or code == 65:
            self.current_weather["condition"] = "小雨" if rain < 2.5 else "中雨"
        elif code == 80 or code == 81:
            self.current_weather["condition"] = "大雨"
        elif code == 82:
            self.current_weather["condition"] = "暴雨"
        elif code == 71 or code == 73 or code == 75:
            self.current_weather["condition"] = "小雪" if self.current_weather["snowfall_3h"] < 1 else "中雪"
        elif code == 77:
            self.current_weather["condition"] = "冰粒"
        elif code == 85 or code == 86:
            self.current_weather["condition"] = "大雪"
        elif code == 45 or code == 48:
            self.current_weather["condition"] = "雾"
        elif rain >= 0.1 and rain < 2.5:
            self.current_weather["condition"] = "毛毛雨"
        else:
            # 无降水，根据能见度和云量判定
            if self.current_weather["visibility"] < 200:
                self.current_weather["condition"] = "强浓雾"
            elif self.current_weather["visibility"] < 500:
                self.current_weather["condition"] = "浓雾"
            elif self.current_weather["visibility"] < 1000:
                self.current_weather["condition"] = "雾"
            elif cloud >= 85:
                self.current_weather["condition"] = "阴天"
            elif cloud >= 60:
                self.current_weather["condition"] = "多云"
            elif cloud >= 30:
                self.current_weather["condition"] = "少云"
            else:
                self.current_weather["condition"] = "晴"

    # ------------------ 模拟回退 ------------------
    def _use_fallback_weather(self):
        """API 失败时生成带城市差异的模拟数据"""
        city_profile = {
            "北京": (15, -10, 0.0, 0, 5, 30),
            "上海": (20, 5, 2.0, 0, 3, 60),
            "深圳": (25, 15, 8.0, 0, 2, 70),
            "广州": (24, 10, 6.0, 0, 2, 75),
            "成都": (18, 8, 3.0, 0, 1, 80),
            "湘潭": (19, 5, 4.0, 0, 2, 65),
            "哈尔滨": (-5, -20, 0.0, 2.0, 3, 20),
            "乌鲁木齐": (-2, -15, 0.0, 1.5, 2, 25),
        }
        query_city = self._trim_city(self.city)
        base_temp, base_hum, base_rain, base_snow, base_wind, base_cloud = city_profile.get(
            query_city, (20, 0, 1.0, 0, 3, 50)
        )

        self.current_weather["temperature"] = round(base_temp + random.uniform(-2, 2), 1)
        self.current_weather["humidity"] = max(30, min(95, base_hum + random.randint(-10, 10)))
        self.current_weather["rainfall_3h"] = max(0.0, base_rain + random.uniform(-2, 5))
        self.current_weather["snowfall_3h"] = max(0.0, base_snow + random.uniform(0, 2))
        self.current_weather["wind_speed"] = max(0, base_wind + random.uniform(-1, 3))
        self.current_weather["visibility"] = max(100, 10000 - int(self.current_weather["rainfall_3h"] * 80) + random.randint(-500, 500))
        self.current_weather["cloud_cover"] = max(0, min(100, base_cloud + random.randint(-20, 20)))
        self.current_weather["weather_code"] = random.choice([0, 1, 2, 3, 45, 61, 80, 95])

        self._update_condition()
        self.update_status(state="monitoring", message=f"模拟天气（API失败）- {query_city}")
        self.comm.set_agent_status(self.name, {
            "state": "monitoring",
            "city": self.city,
            "message": f"模拟天气 - {query_city}",
            "detail_info": f"{self.city} {self.current_weather['condition']} {self.current_weather['temperature']}°C 湿度{self.current_weather['humidity']}%",
            "weather": self.current_weather.copy()
        })
        print(f"[天气] {query_city} 使用模拟天气: {self.current_weather['condition']} {self.current_weather['temperature']}°C")

    # ------------------ 预警逻辑 ------------------
    def _check_and_alert(self):
        """多灾种预警，优先级：冰雹/雷暴 > 暴雨 > 暴雪 > 大风 > 大雾 > 温度"""
        rain = self.current_weather["rainfall_3h"]
        snow = self.current_weather["snowfall_3h"]
        wind = self.current_weather["wind_speed"]
        vis = self.current_weather["visibility"]
        temp = self.current_weather["temperature"]
        code = self.current_weather.get("weather_code", 0)
        self.current_weather["alert_level"] = "normal"  # 每轮重新判定，无预警则复位

        # 1. 冰雹预警 (weather_code 96/99)
        if code in (96, 99):
            if code == 99:
                self._send_alert("hail", "red", "大冰雹红色预警！可能出现破坏性冰雹")
            else:
                self._send_alert("hail", "orange", "冰雹橙色预警！注意防护")
            return

        # 2. 雷暴预警
        if code in (95, 97, 98):
            if code == 97:
                self._send_alert("thunderstorm", "orange", "强雷暴橙色预警！伴有强风或冰雹")
            elif code == 98:
                self._send_alert("thunderstorm", "red", "极端雷暴红色预警！伴有冰雹和强风")
            else:
                self._send_alert("thunderstorm", "yellow", "雷暴黄色预警！可能伴有阵雨")
            return

        # 3. 暴雨预警 (3小时累计)
        if rain >= 100:
            self._send_alert("torrential_rain", "red", f"特大暴雨红色预警！过去3小时降雨{rain:.1f}mm")
            return
        elif rain >= 60:
            self._send_alert("heavy_rain", "orange", f"大暴雨橙色预警！过去3小时降雨{rain:.1f}mm")
            return
        elif rain >= 30:
            self._send_alert("heavy_rain", "yellow", f"暴雨黄色预警！过去3小时降雨{rain:.1f}mm")
            return

        # 4. 暴雪预警 (3小时雪深)
        if snow >= 15:
            self._send_alert("snowstorm", "red", f"暴雪红色预警！3小时新增雪深{snow:.1f}cm")
            return
        elif snow >= 10:
            self._send_alert("snowstorm", "orange", f"暴雪橙色预警！3小时新增雪深{snow:.1f}cm")
            return
        elif snow >= 5:
            self._send_alert("snowstorm", "yellow", f"暴雪黄色预警！3小时新增雪深{snow:.1f}cm")
            return

        # 5. 大风预警
        if wind >= 75:
            self._send_alert("gale", "red", f"大风红色预警！风速{wind}km/h")
        elif wind >= 62:
            self._send_alert("gale", "orange", f"大风橙色预警！风速{wind}km/h")
        elif wind >= 50:
            self._send_alert("gale", "yellow", f"大风黄色预警！风速{wind}km/h")

        # 6. 大雾预警
        if vis < 50:
            self._send_alert("fog", "red", f"大雾红色预警！能见度{vis}m")
        elif vis < 200:
            self._send_alert("fog", "orange", f"大雾橙色预警！能见度{vis}m")
        elif vis < 500:
            self._send_alert("fog", "yellow", f"大雾黄色预警！能见度{vis}m")

        # 7. 高温预警
        if temp >= 40:
            self._send_alert("heatwave", "red", f"高温红色预警！当前气温{temp}°C")
        elif temp >= 37:
            self._send_alert("heatwave", "orange", f"高温橙色预警！当前气温{temp}°C")
        elif temp >= 35:
            self._send_alert("heatwave", "yellow", f"高温黄色预警！当前气温{temp}°C")

        # 8. 低温预警
        if temp <= -20:
            self._send_alert("coldwave", "red", f"低温红色预警！当前气温{temp}°C")
        elif temp <= -15:
            self._send_alert("coldwave", "orange", f"低温橙色预警！当前气温{temp}°C")
        elif temp <= -10:
            self._send_alert("coldwave", "yellow", f"低温黄色预警！当前气温{temp}°C")

    # ------------------ 消息发送 ------------------
    def _send_alert(self, alert_type: str, level: str, message: str):
        alert_content = {
            "alert_type": alert_type,
            "level": level,
            "message": message,
        }
        self.current_weather["alert_level"] = level
        self.broadcast("weather_alert", alert_content, priority=1)
        self.update_status(state="alerting", message=message)
        print(f"[预警] {message}")

    def _respond_weather(self, target: str):
        self.send_to(target, "response", {
            "query": "weather",
            "data": self.current_weather.copy(),
            "city": self.city
        })

    def _provide_incident_weather(self, location: str):
        self.broadcast("weather_info", {
            "incident_location": location,
            "weather": self.current_weather.copy(),
            "message": f"{location}当前{self.current_weather['condition']}，{self._get_recommendation()}"
        })

    def _get_recommendation(self) -> str:
        """综合天气给出救援建议"""
        w = self.current_weather
        if w["weather_code"] in (95, 96, 97, 98, 99):
            return "强对流天气，立即寻找安全室内躲避！"
        if w["snowfall_3h"] >= 5:
            return "暴雪天气，注意防寒防滑，暂停户外救援"
        if w["rainfall_3h"] >= 30:
            return "暴雨天气，注意排水和防洪，暂停户外救援"
        if w["rainfall_3h"] >= 15:
            return "大雨天气，注意防滑和积水"
        if w["wind_speed"] >= 50:
            return "大风天气，注意高空坠物"
        if w["visibility"] < 200:
            return "能见度低，注意行车安全"
        if w["temperature"] >= 37:
            return "极端高温，注意防暑，减少户外作业"
        if w["temperature"] <= -15:
            return "极端低温，注意防寒保暖，避免户外长时间作业"
        return "天气状况良好，适合救援"

    # ------------------ 工具方法 ------------------
    def set_city(self, city: str):
        short_city = self._trim_city(city)
        if short_city in self.city_coords:
            self.city = short_city
            self._fetch_real_weather()
            print(f"[天气] 已切换到 {city}")
        else:
            print(f"[天气] 不支持的城市: {city}")

    def get_weather_report(self) -> str:
        w = self.current_weather
        vis_km = w["visibility"] / 1000
        return (
            f"\n📅 {self.city} 实时天气\n"
            f"温度: {w['temperature']}°C\n"
            f"湿度: {w['humidity']}%\n"
            f"过去3h降雨量: {w['rainfall_3h']:.1f} mm\n"
            f"过去3h降雪量: {w['snowfall_3h']:.1f} cm\n"
            f"风速: {w['wind_speed']} km/h\n"
            f"云量: {w['cloud_cover']}%\n"
            f"能见度: {vis_km:.1f} km\n"
            f"天气: {w['condition']}\n"
        )
