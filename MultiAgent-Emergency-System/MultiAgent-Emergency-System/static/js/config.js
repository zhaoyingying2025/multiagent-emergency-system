// 大屏配置与静态数据集：API 地址、事件类型、城市坐标/别名/区域数据
    // API 基址：与大屏同源访问；直接用 file:// 打开时回退到默认后端端口（可用 UVICORN_PORT 修改）
    const API_BASE = (location.protocol === 'http:' || location.protocol === 'https:')
        ? `${location.origin}/api`
        : 'http://127.0.0.1:8000/api';
    let map, streetLayer, satelliteLayer;
    let severityChart, typeChart, eventTrendChart, agentResponseChart;
    let riskChart;
    let allEvents = [];
    let markers = [];
    let resourceMarkers = [];
    let routeLines = [];
    let systemStartTime = new Date();
    let currentTargetCity = "北京市";
    let hasInitialMapFocus = false;

    //日志分页配置
    const PAGE_SIZE = 8;
    let logAllList = [];    //存储所有日志
    let logCurPage = 1;     //当前页码

    const CITY_CENTERS = {
        // 默认城市
        "湘潭市": [27.8262, 112.9439],
        
        // 直辖市
        "北京市": [39.9042, 116.4074],
        "上海市": [31.2304, 121.4737],
        "天津市": [39.1304, 117.2010],
        "重庆市": [29.5630, 106.5516],
        
        // 华北
        "石家庄市": [38.0423, 114.5149],
        "太原市": [37.8570, 112.5492],
        "呼和浩特市": [40.8178, 111.6708],
        
        // 东北
        "沈阳市": [41.8057, 123.4328],
        "长春市": [43.8709, 125.3202],
        "哈尔滨市": [45.8038, 126.5349],
        
        // 华东
        "南京市": [32.0603, 118.7969],
        "杭州市": [30.2741, 120.1551],
        "合肥市": [31.8206, 117.2277],
        "福州市": [26.0743, 119.2965],
        "南昌市": [28.6820, 115.8582],
        "济南市": [36.6512, 116.9972],
        "郑州市": [34.7466, 113.6254],
        "厦门市": [24.4798, 118.1098],
        "宁波市": [29.8732, 121.5435],
        "青岛市": [36.0671, 120.3316],
        "苏州市": [31.3251, 120.6196],
        
        // 华中
        "武汉市": [30.5728, 114.3044],
        "长沙市": [28.2282, 112.9388],
        
        // 华南
        "广州市": [23.1291, 113.2644],
        "南宁市": [22.8170, 108.3669],
        "海口市": [20.0174, 110.3492],
        "深圳市": [22.5431, 114.0579],
        
        // 西南
        "成都市": [30.5728, 104.0668],
        "贵阳市": [26.6470, 106.6302],
        "昆明市": [25.0389, 102.7183],
        "拉萨市": [29.6500, 91.1000],
        
        // 西北
        "西安市": [34.3416, 108.9398],
        "兰州市": [36.0611, 103.8343],
        "西宁市": [36.6171, 101.7782],
        "银川市": [38.4872, 106.2309],
        "乌鲁木齐市": [43.8256, 87.6168],
        
        // 计划单列市
        "大连市": [38.9140, 121.6147]
    };
    const CITY_ALIASES = {
        "湘潭市": ["湘潭市", "湘潭"],
        "北京市": ["北京市", "北京"],
        "上海市": ["上海市", "上海"],
        "天津市": ["天津市", "天津"],
        "重庆市": ["重庆市", "重庆"],
        "石家庄市": ["石家庄市", "石家庄"],
        "太原市": ["太原市", "太原"],
        "呼和浩特市": ["呼和浩特市", "呼和浩特"],
        "沈阳市": ["沈阳市", "沈阳"],
        "长春市": ["长春市", "长春"],
        "哈尔滨市": ["哈尔滨市", "哈尔滨"],
        "南京市": ["南京市", "南京"],
        "杭州市": ["杭州市", "杭州"],
        "合肥市": ["合肥市", "合肥"],
        "福州市": ["福州市", "福州"],
        "南昌市": ["南昌市", "南昌"],
        "济南市": ["济南市", "济南"],
        "郑州市": ["郑州市", "郑州"],
        "武汉市": ["武汉市", "武汉"],
        "长沙市": ["长沙市", "长沙"],
        "广州市": ["广州市", "广州"],
        "南宁市": ["南宁市", "南宁"],
        "海口市": ["海口市", "海口"],
        "成都市": ["成都市", "成都"],
        "贵阳市": ["贵阳市", "贵阳"],
        "昆明市": ["昆明市", "昆明"],
        "拉萨市": ["拉萨市", "拉萨"],
        "西安市": ["西安市", "西安"],
        "兰州市": ["兰州市", "兰州"],
        "西宁市": ["西宁市", "西宁"],
        "银川市": ["银川市", "银川"],
        "乌鲁木齐市": ["乌鲁木齐市", "乌鲁木齐"],
        "厦门市": ["厦门市", "厦门"],
        "宁波市": ["宁波市", "宁波"],
        "青岛市": ["青岛市", "青岛"],
        "深圳市": ["深圳市", "深圳"],
        "大连市": ["大连市", "大连"],
        "苏州市": ["苏州市", "苏州"]
    };
    const DEFAULT_CITY = "湘潭市";
    const DEFAULT_CENTER = CITY_CENTERS[DEFAULT_CITY];
    const SEVERITY_COLORS = { 1:'#4CAF50',2:'#8BC34A',3:'#FFC107',4:'#FF9800',5:'#f44336' };
    const TYPE_INFO = {
        "火灾":{icon:"🔥",color:"#f44336", agent:"消防智能体",resType:'fire'},
        "交通事故":{icon:"🚗",color:"#FF9800", agent:"交通智能体",resType:'traffic'},
        "内涝灾害":{icon:"🌊",color:"#2196F3", agent:"气象智能体",resType:'weather'},
        "医疗急救":{icon:"🏥",color:"#E91E63", agent:"医疗智能体",resType:'medical'},
        "公共安全":{icon:"👮",color:"#9C27B0", agent:"安防智能体",resType:'security'}
    };

    const resourceData = [
        // ===== 湘潭市（原有）=====
        {type:'fire',lat:27.8262,lng:112.9439,name:'湘潭消防站1'},
        {type:'fire',lat:27.8362,lng:112.9539,name:'湘潭消防站2'},
        {type:'medical',lat:27.8162,lng:112.9339,name:'湘潭医院1'},
        {type:'medical',lat:27.8462,lng:112.9239,name:'湘潭医院2'},
        {type:'traffic',lat:27.8062,lng:112.9439,name:'湘潭交通岗亭1'},
        {type:'traffic',lat:27.8562,lng:112.9639,name:'湘潭交通岗亭2'},
        {type:'security',lat:27.8320,lng:112.9490,name:'湘潭公安巡防中心'},
        {type:'weather',lat:27.8215,lng:112.9385,name:'湘潭气象监测站'},

        // ===== 北京市 =====
        {type:'fire',lat:39.915,lng:116.395,name:'北京西城消防站'},
        {type:'fire',lat:39.932,lng:116.451,name:'北京朝阳消防站'},
        {type:'fire',lat:39.958,lng:116.308,name:'北京海淀消防站'},
        {type:'medical',lat:39.921,lng:116.412,name:'北京协和医院'},
        {type:'medical',lat:39.902,lng:116.368,name:'北京301医院'},
        {type:'medical',lat:39.945,lng:116.426,name:'北京宣武医院'},
        {type:'traffic',lat:39.910,lng:116.433,name:'北京东单交通枢纽'},
        {type:'traffic',lat:39.945,lng:116.382,name:'北京海淀交通岗'},
        {type:'traffic',lat:39.928,lng:116.447,name:'北京国贸交通岗'},
        {type:'security',lat:39.918,lng:116.421,name:'北京朝阳安防指挥点'},
        {type:'security',lat:39.904,lng:116.407,name:'北京公安指挥中心'},
        {type:'weather',lat:39.907,lng:116.397,name:'北京城市气象站'},

        // ===== 上海市 =====
        {type:'fire',lat:31.238,lng:121.482,name:'上海黄浦消防站'},
        {type:'fire',lat:31.195,lng:121.450,name:'上海徐汇消防站'},
        {type:'fire',lat:31.268,lng:121.503,name:'上海浦东消防站'},
        {type:'medical',lat:31.225,lng:121.468,name:'上海瑞金医院'},
        {type:'medical',lat:31.248,lng:121.516,name:'上海华山医院'},
        {type:'medical',lat:31.215,lng:121.445,name:'上海中山医院'},
        {type:'traffic',lat:31.232,lng:121.475,name:'人民广场交通岗'},
        {type:'traffic',lat:31.220,lng:121.544,name:'陆家嘴交通枢纽'},
        {type:'traffic',lat:31.255,lng:121.408,name:'虹桥枢纽交通岗'},
        {type:'security',lat:31.227,lng:121.478,name:'上海城市安防中心'},
        {type:'security',lat:31.245,lng:121.495,name:'上海公安指挥中心'},
        {type:'weather',lat:31.218,lng:121.445,name:'上海徐家汇气象站'},

        // ===== 天津市 =====
        {type:'fire',lat:39.136,lng:117.205,name:'天津和平消防站'},
        {type:'fire',lat:39.165,lng:117.245,name:'天津河东消防站'},
        {type:'medical',lat:39.128,lng:117.196,name:'天津总医院'},
        {type:'medical',lat:39.142,lng:117.213,name:'天津第一中心医院'},
        {type:'traffic',lat:39.132,lng:117.202,name:'天津滨江道岗亭'},
        {type:'traffic',lat:39.156,lng:117.228,name:'天津站前交通枢纽'},
        {type:'security',lat:39.134,lng:117.209,name:'天津治安巡逻中心'},
        {type:'weather',lat:39.124,lng:117.190,name:'天津气象观测站'},

        // ===== 重庆市 =====
        {type:'fire',lat:29.568,lng:106.558,name:'重庆渝中消防站'},
        {type:'fire',lat:29.615,lng:106.592,name:'重庆江北消防站'},
        {type:'fire',lat:29.535,lng:106.518,name:'重庆南岸消防站'},
        {type:'medical',lat:29.559,lng:106.549,name:'重医附一院'},
        {type:'medical',lat:29.575,lng:106.576,name:'重庆新桥医院'},
        {type:'traffic',lat:29.563,lng:106.553,name:'解放碑交通信号灯'},
        {type:'traffic',lat:29.580,lng:106.528,name:'观音桥交通岗'},
        {type:'security',lat:29.566,lng:106.545,name:'重庆山城安防中心'},
        {type:'weather',lat:29.571,lng:106.561,name:'重庆气象监测站'},

        // ===== 华北地区 =====
        // 石家庄
        {type:'fire',lat:38.042,lng:114.515,name:'石家庄消防站'},
        {type:'medical',lat:38.036,lng:114.508,name:'石家庄第一医院'},
        {type:'traffic',lat:38.045,lng:114.520,name:'石家庄交通指挥中心'},
        {type:'security',lat:38.040,lng:114.512,name:'石家庄安防中心'},
        {type:'weather',lat:38.048,lng:114.525,name:'石家庄气象站'},
        // 太原
        {type:'fire',lat:37.857,lng:112.549,name:'太原消防站'},
        {type:'medical',lat:37.862,lng:112.556,name:'太原山大医院'},
        {type:'traffic',lat:37.870,lng:112.548,name:'太原五一广场岗'},
        {type:'security',lat:37.865,lng:112.552,name:'太原安防中心'},
        {type:'weather',lat:37.855,lng:112.545,name:'太原气象站'},
        // 呼和浩特
        {type:'fire',lat:40.818,lng:111.671,name:'呼和浩特消防站'},
        {type:'medical',lat:40.822,lng:111.680,name:'呼和浩特医院'},
        {type:'traffic',lat:40.815,lng:111.675,name:'呼和浩特交通岗'},
        {type:'security',lat:40.820,lng:111.668,name:'呼和浩特安防中心'},
        {type:'weather',lat:40.810,lng:111.665,name:'呼和浩特气象站'},

        // ===== 东北地区 =====
        // 沈阳
        {type:'fire',lat:41.806,lng:123.433,name:'沈阳消防站'},
        {type:'fire',lat:41.825,lng:123.455,name:'沈阳铁西消防站'},
        {type:'medical',lat:41.812,lng:123.445,name:'沈阳医大一院'},
        {type:'medical',lat:41.798,lng:123.418,name:'沈阳盛京医院'},
        {type:'traffic',lat:41.808,lng:123.438,name:'沈阳太原街岗'},
        {type:'traffic',lat:41.820,lng:123.450,name:'沈阳奥体交通岗'},
        {type:'security',lat:41.815,lng:123.430,name:'沈阳安防中心'},
        {type:'weather',lat:41.795,lng:123.425,name:'沈阳气象站'},
        // 长春
        {type:'fire',lat:43.871,lng:125.320,name:'长春消防站'},
        {type:'medical',lat:43.865,lng:125.315,name:'长春吉大一院'},
        {type:'traffic',lat:43.875,lng:125.328,name:'长春人民广场岗'},
        {type:'security',lat:43.868,lng:125.322,name:'长春安防中心'},
        {type:'weather',lat:43.862,lng:125.318,name:'长春气象站'},
        // 哈尔滨
        {type:'fire',lat:45.804,lng:126.535,name:'哈尔滨消防站'},
        {type:'fire',lat:45.785,lng:126.548,name:'哈尔滨道里消防站'},
        {type:'medical',lat:45.798,lng:126.542,name:'哈尔滨医大一院'},
        {type:'traffic',lat:45.808,lng:126.530,name:'哈尔滨中央大街岗'},
        {type:'traffic',lat:45.780,lng:126.555,name:'哈尔滨江北交通岗'},
        {type:'security',lat:45.802,lng:126.538,name:'哈尔滨安防中心'},
        {type:'weather',lat:45.792,lng:126.528,name:'哈尔滨气象站'},
        // 大连
        {type:'fire',lat:38.914,lng:121.615,name:'大连消防站'},
        {type:'medical',lat:38.908,lng:121.608,name:'大连医科大学一院'},
        {type:'traffic',lat:38.918,lng:121.622,name:'大连中山广场岗'},
        {type:'security',lat:38.912,lng:121.610,name:'大连安防中心'},
        {type:'weather',lat:38.920,lng:121.628,name:'大连气象站'},

        // ===== 华东地区 =====
        // 南京
        {type:'fire',lat:32.060,lng:118.797,name:'南京消防站'},
        {type:'fire',lat:32.045,lng:118.810,name:'南京鼓楼消防站'},
        {type:'medical',lat:32.055,lng:118.788,name:'南京鼓楼医院'},
        {type:'medical',lat:32.068,lng:118.802,name:'南京军总医院'},
        {type:'traffic',lat:32.050,lng:118.795,name:'南京新街口岗'},
        {type:'traffic',lat:32.062,lng:118.820,name:'南京河西交通岗'},
        {type:'security',lat:32.058,lng:118.792,name:'南京安防中心'},
        {type:'weather',lat:32.042,lng:118.782,name:'南京气象站'},
        // 杭州
        {type:'fire',lat:30.274,lng:120.155,name:'杭州消防站'},
        {type:'fire',lat:30.288,lng:120.168,name:'杭州上城消防站'},
        {type:'medical',lat:30.268,lng:120.162,name:'杭州浙大一院'},
        {type:'medical',lat:30.285,lng:120.145,name:'杭州邵逸夫医院'},
        {type:'traffic',lat:30.278,lng:120.158,name:'杭州武林广场岗'},
        {type:'traffic',lat:30.258,lng:120.172,name:'杭州钱江新城岗'},
        {type:'security',lat:30.272,lng:120.152,name:'杭州安防中心'},
        {type:'weather',lat:30.265,lng:120.148,name:'杭州气象站'},
        // 合肥
        {type:'fire',lat:31.821,lng:117.228,name:'合肥消防站'},
        {type:'medical',lat:31.828,lng:117.235,name:'合肥安医大一院'},
        {type:'traffic',lat:31.825,lng:117.218,name:'合肥长江中路岗'},
        {type:'security',lat:31.818,lng:117.225,name:'合肥安防中心'},
        {type:'weather',lat:31.812,lng:117.232,name:'合肥气象站'},
        // 福州
        {type:'fire',lat:26.074,lng:119.297,name:'福州消防站'},
        {type:'medical',lat:26.082,lng:119.305,name:'福州协和医院'},
        {type:'traffic',lat:26.078,lng:119.290,name:'福州五一广场岗'},
        {type:'security',lat:26.070,lng:119.295,name:'福州安防中心'},
        {type:'weather',lat:26.065,lng:119.302,name:'福州气象站'},
        // 南昌
        {type:'fire',lat:28.682,lng:115.858,name:'南昌消防站'},
        {type:'medical',lat:28.690,lng:115.865,name:'南昌大学一院'},
        {type:'traffic',lat:28.686,lng:115.852,name:'南昌八一广场岗'},
        {type:'security',lat:28.678,lng:115.860,name:'南昌安防中心'},
        {type:'weather',lat:28.675,lng:115.870,name:'南昌气象站'},
        // 济南
        {type:'fire',lat:36.651,lng:116.997,name:'济南消防站'},
        {type:'fire',lat:36.668,lng:117.015,name:'济南市中消防站'},
        {type:'medical',lat:36.658,lng:117.005,name:'济南齐鲁医院'},
        {type:'traffic',lat:36.655,lng:116.992,name:'济南泉城广场岗'},
        {type:'traffic',lat:36.672,lng:117.022,name:'济南奥体交通岗'},
        {type:'security',lat:36.648,lng:116.998,name:'济南安防中心'},
        {type:'weather',lat:36.642,lng:116.992,name:'济南气象站'},
        // 郑州
        {type:'fire',lat:34.747,lng:113.625,name:'郑州消防站'},
        {type:'fire',lat:34.762,lng:113.648,name:'郑州金水消防站'},
        {type:'medical',lat:34.752,lng:113.618,name:'郑州大一院'},
        {type:'medical',lat:34.768,lng:113.635,name:'郑州省医'},
        {type:'traffic',lat:34.755,lng:113.622,name:'郑州二七广场岗'},
        {type:'traffic',lat:34.778,lng:113.655,name:'郑州郑东交通岗'},
        {type:'security',lat:34.750,lng:113.628,name:'郑州安防中心'},
        {type:'weather',lat:34.742,lng:113.620,name:'郑州气象站'},
        // 厦门
        {type:'fire',lat:24.480,lng:118.110,name:'厦门消防站'},
        {type:'medical',lat:24.488,lng:118.118,name:'厦门中山医院'},
        {type:'traffic',lat:24.485,lng:118.105,name:'厦门中山路岗'},
        {type:'security',lat:24.478,lng:118.115,name:'厦门安防中心'},
        {type:'weather',lat:24.472,lng:118.108,name:'厦门气象站'},
        // 宁波
        {type:'fire',lat:29.873,lng:121.544,name:'宁波消防站'},
        {type:'medical',lat:29.880,lng:121.552,name:'宁波一院'},
        {type:'traffic',lat:29.876,lng:121.538,name:'宁波天一广场岗'},
        {type:'security',lat:29.870,lng:121.548,name:'宁波安防中心'},
        {type:'weather',lat:29.865,lng:121.542,name:'宁波气象站'},
        // 青岛
        {type:'fire',lat:36.067,lng:120.332,name:'青岛消防站'},
        {type:'medical',lat:36.075,lng:120.340,name:'青岛大一院'},
        {type:'traffic',lat:36.072,lng:120.328,name:'青岛五四广场岗'},
        {type:'security',lat:36.065,lng:121.445,name:'青岛安防中心'},
        {type:'weather',lat:36.058,lng:120.325,name:'青岛气象站'},
        // 苏州
        {type:'fire',lat:31.325,lng:120.620,name:'苏州消防站'},
        {type:'medical',lat:31.332,lng:120.628,name:'苏州大一院'},
        {type:'traffic',lat:31.328,lng:120.615,name:'苏州观前街岗'},
        {type:'security',lat:31.320,lng:120.625,name:'苏州安防中心'},
        {type:'weather',lat:31.315,lng:120.618,name:'苏州气象站'},

        // ===== 华中地区 =====
        // 武汉
        {type:'fire',lat:30.573,lng:114.304,name:'武汉消防站'},
        {type:'fire',lat:30.595,lng:114.325,name:'武汉汉口消防站'},
        {type:'medical',lat:30.580,lng:114.312,name:'武汉同济医院'},
        {type:'medical',lat:30.595,lng:114.298,name:'武汉协和医院'},
        {type:'traffic',lat:30.578,lng:114.308,name:'武汉武广商圈岗'},
        {type:'traffic',lat:30.602,lng:114.320,name:'武汉汉口站前岗'},
        {type:'security',lat:30.575,lng:114.305,name:'武汉安防中心'},
        {type:'weather',lat:30.568,lng:114.295,name:'武汉气象站'},
        // 长沙
        {type:'fire',lat:28.228,lng:112.939,name:'长沙消防站'},
        {type:'fire',lat:28.248,lng:112.958,name:'长沙雨花消防站'},
        {type:'medical',lat:28.235,lng:112.948,name:'长沙湘雅医院'},
        {type:'medical',lat:28.255,lng:112.965,name:'长沙省人民医院'},
        {type:'traffic',lat:28.232,lng:112.935,name:'长沙五一广场岗'},
        {type:'traffic',lat:28.262,lng:112.975,name:'长沙高铁南站岗'},
        {type:'security',lat:28.230,lng:112.942,name:'长沙安防中心'},
        {type:'weather',lat:28.222,lng:112.932,name:'长沙气象站'},

        // ===== 华南地区 =====
        // 广州
        {type:'fire',lat:23.129,lng:113.264,name:'广州消防站'},
        {type:'fire',lat:23.145,lng:113.285,name:'广州天河消防站'},
        {type:'medical',lat:23.138,lng:113.275,name:'广州中山一院'},
        {type:'medical',lat:23.152,lng:113.295,name:'广州省医'},
        {type:'traffic',lat:23.135,lng:113.268,name:'广州天河体育中心岗'},
        {type:'traffic',lat:23.155,lng:113.280,name:'广州珠江新城岗'},
        {type:'security',lat:23.132,lng:113.270,name:'广州安防中心'},
        {type:'weather',lat:23.125,lng:113.262,name:'广州气象站'},
        // 深圳
        {type:'fire',lat:22.543,lng:114.058,name:'深圳消防站'},
        {type:'fire',lat:22.558,lng:114.075,name:'深圳福田消防站'},
        {type:'medical',lat:22.550,lng:114.065,name:'深圳北大医院'},
        {type:'medical',lat:22.565,lng:114.085,name:'深圳港大医院'},
        {type:'traffic',lat:22.548,lng:114.060,name:'深圳华强北岗'},
        {type:'traffic',lat:22.570,lng:114.080,name:'深圳福田CBD岗'},
        {type:'security',lat:22.545,lng:114.062,name:'深圳安防中心'},
        {type:'weather',lat:22.540,lng:114.052,name:'深圳气象站'},
        // 南宁
        {type:'fire',lat:22.817,lng:108.367,name:'南宁消防站'},
        {type:'medical',lat:22.825,lng:108.375,name:'南宁医科大医院'},
        {type:'traffic',lat:22.820,lng:108.362,name:'南宁朝阳广场岗'},
        {type:'security',lat:22.815,lng:108.370,name:'南宁安防中心'},
        {type:'weather',lat:22.810,lng:108.378,name:'南宁气象站'},
        // 海口
        {type:'fire',lat:20.017,lng:110.349,name:'海口消防站'},
        {type:'medical',lat:20.025,lng:110.358,name:'海口人民医院'},
        {type:'traffic',lat:20.020,lng:110.344,name:'海口明珠广场岗'},
        {type:'security',lat:20.015,lng:110.352,name:'海口安防中心'},
        {type:'weather',lat:20.010,lng:110.345,name:'海口气象站'},

        // ===== 西南地区 =====
        // 成都
        {type:'fire',lat:30.573,lng:104.067,name:'成都消防站'},
        {type:'fire',lat:30.595,lng:104.088,name:'成都锦江消防站'},
        {type:'medical',lat:30.582,lng:104.078,name:'成都华西医院'},
        {type:'medical',lat:30.602,lng:104.098,name:'成都省医院'},
        {type:'traffic',lat:30.578,lng:104.065,name:'成都天府广场岗'},
        {type:'traffic',lat:30.608,lng:104.095,name:'成都高新南区岗'},
        {type:'security',lat:30.575,lng:104.072,name:'成都安防中心'},
        {type:'weather',lat:30.568,lng:104.060,name:'成都气象站'},
        // 贵阳
        {type:'fire',lat:26.647,lng:106.630,name:'贵阳消防站'},
        {type:'medical',lat:26.655,lng:106.640,name:'贵阳医大一院'},
        {type:'traffic',lat:26.650,lng:106.628,name:'贵阳大十字广场岗'},
        {type:'security',lat:26.642,lng:106.635,name:'贵阳安防中心'},
        {type:'weather',lat:26.638,lng:106.625,name:'贵阳气象站'},
        // 昆明
        {type:'fire',lat:25.039,lng:102.718,name:'昆明消防站'},
        {type:'medical',lat:25.048,lng:102.728,name:'昆明医大一院'},
        {type:'traffic',lat:25.042,lng:102.712,name:'昆明东风广场岗'},
        {type:'security',lat:25.035,lng:102.722,name:'昆明安防中心'},
        {type:'weather',lat:25.030,lng:102.715,name:'昆明气象站'},
        // 拉萨
        {type:'fire',lat:29.650,lng:91.100,name:'拉萨消防站'},
        {type:'medical',lat:29.658,lng:91.110,name:'西藏人民医院'},
        {type:'traffic',lat:29.652,lng:91.095,name:'拉萨布达拉宫广场岗'},
        {type:'security',lat:29.648,lng:91.105,name:'拉萨安防中心'},
        {type:'weather',lat:29.645,lng:91.092,name:'拉萨气象站'},

        // ===== 西北地区 =====
        // 西安
        {type:'fire',lat:34.342,lng:108.940,name:'西安消防站'},
        {type:'fire',lat:34.362,lng:108.962,name:'西安碑林消防站'},
        {type:'medical',lat:34.352,lng:108.952,name:'西安唐都医院'},
        {type:'medical',lat:34.372,lng:108.975,name:'西安西京医院'},
        {type:'traffic',lat:34.348,lng:108.938,name:'西安钟楼广场岗'},
        {type:'traffic',lat:34.378,lng:108.968,name:'西安高新区交通岗'},
        {type:'security',lat:34.345,lng:108.945,name:'西安安防中心'},
        {type:'weather',lat:34.338,lng:108.935,name:'西安气象站'},
        // 兰州
        {type:'fire',lat:36.061,lng:103.834,name:'兰州消防站'},
        {type:'medical',lat:36.070,lng:103.845,name:'兰州大学一院'},
        {type:'traffic',lat:36.065,lng:103.830,name:'兰州东方红广场岗'},
        {type:'security',lat:36.058,lng:103.838,name:'兰州安防中心'},
        {type:'weather',lat:36.052,lng:103.828,name:'兰州气象站'},
        // 西宁
        {type:'fire',lat:36.617,lng:101.778,name:'西宁消防站'},
        {type:'medical',lat:36.625,lng:101.788,name:'青海大学附属医院'},
        {type:'traffic',lat:36.620,lng:101.772,name:'西宁大十字广场岗'},
        {type:'security',lat:36.615,lng:101.782,name:'西宁安防中心'},
        {type:'weather',lat:36.610,lng:101.775,name:'西宁气象站'},
        // 银川
        {type:'fire',lat:38.487,lng:106.231,name:'银川消防站'},
        {type:'medical',lat:38.495,lng:106.242,name:'宁夏医科大学总院'},
        {type:'traffic',lat:38.490,lng:106.225,name:'银川新华街岗'},
        {type:'security',lat:38.485,lng:106.235,name:'银川安防中心'},
        {type:'weather',lat:38.480,lng:106.228,name:'银川气象站'},
        // 乌鲁木齐
        {type:'fire',lat:43.826,lng:87.617,name:'乌鲁木齐消防站'},
        {type:'fire',lat:43.848,lng:87.638,name:'乌鲁木齐天山区消防站'},
        {type:'medical',lat:43.835,lng:87.628,name:'新疆医科大学一院'},
        {type:'traffic',lat:43.840,lng:87.615,name:'乌鲁木齐友好路岗'},
        {type:'traffic',lat:43.858,lng:87.635,name:'乌鲁木齐高铁站岗'},
        {type:'security',lat:43.830,lng:87.622,name:'乌鲁木齐安防中心'},
        {type:'weather',lat:43.822,lng:87.612,name:'乌鲁木齐气象站'}
    ];
    
    const BEIJING_CENTER = CITY_CENTERS["北京市"];
    const SH_CENTER = CITY_CENTERS["上海市"];
    const TJ_CENTER = CITY_CENTERS["天津市"];
    const CQ_CENTER = CITY_CENTERS["重庆市"];
    const AREA_NAMES = ["市中心", "城东", "城西", "城南", "城北"];

