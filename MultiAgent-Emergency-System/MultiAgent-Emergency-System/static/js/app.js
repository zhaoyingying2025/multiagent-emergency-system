// 大屏业务逻辑：地图、事件渲染、智能调度、图表、协同日志
    function extractCityName(text){
        if(!text || typeof text !== 'string') return null;
        for(const [cityName, aliases] of Object.entries(CITY_ALIASES)){
            if(aliases.some(alias => text.includes(alias))) return cityName;
        }
        return null;
    }

    function getCityCenter(cityName){
        return CITY_CENTERS[cityName] || DEFAULT_CENTER;
    }

    function getCityNameByEvent(ev){
        return ev.city || extractCityName(ev.location) || extractCityName(ev.address) || DEFAULT_CITY;
    }

    function normalizeAreaName(area){
        if(!area || typeof area !== 'string') return null;
        const name = area.trim();
        return AREA_NAMES.includes(name) ? name : null;
    }

    function getDistanceKm(lat1,lng1,lat2,lng2){
        const R = 6371;
        const dLat = (lat2-lat1)*Math.PI/180;
        const dLng = (lng2-lng1)*Math.PI/180;
        const a = Math.sin(dLat/2)**2 + Math.cos(lat1*Math.PI/180)*Math.cos(lat2*Math.PI/180)*Math.sin(dLng/2)**2;
        return R*(2*Math.atan2(Math.sqrt(a),Math.sqrt(1-a)));
    }

    function getAreaNameByEvent(ev){
        const directArea = normalizeAreaName(ev.area);
        if(directArea) return directArea;

        const [centerLat, centerLng] = getCityCenter(getCityNameByEvent(ev));
        const lat = Number(ev.lat);
        const lng = Number(ev.lng);
        const centerThreshold = 0.05;
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

        const latDiff = lat - centerLat;
        const lngDiff = lng - centerLng;

        if (Math.abs(latDiff) <= centerThreshold && Math.abs(lngDiff) <= centerThreshold) {
            return "市中心";
        }
        if (Math.abs(lngDiff) >= Math.abs(latDiff)) {
            return lngDiff >= 0 ? "城东" : "城西";
        }
        return latDiff >= 0 ? "城北" : "城南";
    }

    function getResourceCandidatesByEvent(ev){
        return resourceData.filter(r=>{
            if(ev.resType === 'fire') return r.type === 'fire';
            if(ev.resType === 'medical') return r.type === 'medical';
            if(ev.resType === 'traffic') return r.type === 'traffic';
            if(ev.resType === 'security') return r.type === 'security';
            if(ev.resType === 'weather') return r.type === 'weather';
            return false;
        });
    }

    function drawDispatchRoute(matchRes, ev){
        // 根据事件类型选择路线颜色
        const eventType = ev.resType || 'default';
        const routeClass = `route-line route-${eventType}`;
        
        // 计算距离
        const distance = getDistanceKm(matchRes.lat, matchRes.lng, ev.lat, ev.lng);
        
        // 第一层：宽的透明点击区域（用于交互）
        const clickLayer = L.polyline(
            [[matchRes.lat, matchRes.lng], [ev.lat, ev.lng]],
            {
                className: 'route-click-layer',
                interactive: true,
                clickable: true,
                cursor: 'pointer',
                weight: 20,
                opacity: 0.05,
                color: '#00d4ff'
            }
        ).addTo(map);
        
        // 第二层：可见的装饰路线（虚线动画）
        const visibleLayer = L.polyline(
            [[matchRes.lat, matchRes.lng], [ev.lat, ev.lng]],
            {
                className: routeClass,
                interactive: false,
                clickable: false,
                weight: 6,
                opacity: 0.9,
                dashArray: '12 8'
            }
        ).addTo(map);
        
        // 添加点击交互到透明层
        clickLayer.on('click', function(e) {

            showRouteDetail(ev, matchRes, distance);
        });
        
        clickLayer.on('mouseover', function(e) {
            visibleLayer.setStyle({ weight: 10, opacity: 1 });
        });
        
        clickLayer.on('mouseout', function(e) {
            visibleLayer.setStyle({ weight: 6, opacity: 0.9 });
        });
        
        // 保存引用以便清理
        routeLines.push(clickLayer);
        routeLines.push(visibleLayer);
        
        return { clickLayer, visibleLayer };
    }

    function showRouteDetail(ev, resource, distance) {
        const eventTypeName = EVENT_TYPES[ev.type]?.name || ev.type || '未知事件';
        const eventIcon = EVENT_TYPES[ev.type]?.icon || '⚠️';
        const severityText = ['', 'I级', 'II级', 'III级', 'IV级', 'V级'][ev.severity] || '未知等级';
        
        const content = `
            <div style="padding: 15px; min-width: 280px;">
                <div style="display: flex; align-items: center; margin-bottom: 15px;">
                    <span style="font-size: 28px; margin-right: 10px;">${eventIcon}</span>
                    <div>
                        <div style="font-weight: bold; font-size: 16px; color: #fff;">${eventTypeName}</div>
                        <div style="font-size: 12px; color: rgba(255,255,255,0.7);">事件#${ev.id}</div>
                    </div>
                </div>
                
                <div style="border-top: 1px solid rgba(255,255,255,0.15); padding-top: 12px;">
                    <div style="margin-bottom: 8px;">
                        <div style="font-size: 11px; color: rgba(255,255,255,0.6); margin-bottom: 4px;">📍 事发地点</div>
                        <div style="font-size: 13px; color: #fff;">${ev.city} · ${ev.location || ev.address || '未知位置'}</div>
                    </div>
                    
                    <div style="margin-bottom: 8px;">
                        <div style="font-size: 11px; color: rgba(255,255,255,0.6); margin-bottom: 4px;">🚀 调度资源</div>
                        <div style="font-size: 13px; color: #00d4ff;">${resource.name}</div>
                    </div>
                    
                    <div style="margin-bottom: 8px;">
                        <div style="font-size: 11px; color: rgba(255,255,255,0.6); margin-bottom: 4px;">📏 路线距离</div>
                        <div style="font-size: 13px; color: #ffaa00;">${distance.toFixed(2)} 公里</div>
                    </div>
                    
                    <div style="margin-bottom: 8px;">
                        <div style="font-size: 11px; color: rgba(255,255,255,0.6); margin-bottom: 4px;">⚡ 事件等级</div>
                        <div style="font-size: 13px; color: #ff4444;">${severityText}</div>
                    </div>
                    
                    <div style="margin-bottom: 8px;">
                        <div style="font-size: 11px; color: rgba(255,255,255,0.6); margin-bottom: 4px;">🕐 报警时间</div>
                        <div style="font-size: 13px; color: #fff;">${ev.alarm_time || '未知'}</div>
                    </div>
                    
                    <div style="margin-bottom: 8px;">
                        <div style="font-size: 11px; color: rgba(255,255,255,0.6); margin-bottom: 4px;">📊 处理状态</div>
                        <div style="font-size: 13px; color: ${ev.status === '处理中' ? '#36cfc9' : '#888'};">${ev.status === '处理中' ? '正在处置' : '已完成'}</div>
                    </div>
                </div>
                
                <div style="margin-top: 15px; text-align: right;">
                    <button onclick="closeRouteDetail()" style="
                        padding: 6px 20px;
                        background: rgba(0, 212, 255, 0.2);
                        border: 1px solid rgba(0, 212, 255, 0.5);
                        border-radius: 4px;
                        color: #00d4ff;
                        font-size: 12px;
                        cursor: pointer;
                        transition: all 0.3s;
                    " onmouseover="this.style.background='rgba(0, 212, 255, 0.3)'" onmouseout="this.style.background='rgba(0, 212, 255, 0.2)'">
                        关闭
                    </button>
                </div>
            </div>
        `;
        
        // 创建弹窗
        const popup = L.popup({
            maxWidth: 320,
            closeButton: false,
            className: 'route-detail-popup',
            autoPan: true
        }).setContent(content);
        
        // 在路线中间位置显示弹窗
        const midLat = (ev.lat + resource.lat) / 2;
        const midLng = (ev.lng + resource.lng) / 2;
        popup.setLatLng([midLat, midLng]).openOn(map);
        
        // 保存弹窗引用用于关闭
        window.currentRoutePopup = popup;
    }

    function closeRouteDetail() {
        if (window.currentRoutePopup) {
            map.closePopup(window.currentRoutePopup);
            window.currentRoutePopup = null;
        }
    }

    async function dispatchKeyArea(cityName, areaName){
        const targetEvents = allEvents.filter(ev=>{
            const eventCity = getCityNameByEvent(ev);
            const eventArea = getAreaNameByEvent(ev);
            return eventCity === cityName && eventArea === areaName && ev.status !== '已完成';
        });

        if(targetEvents.length === 0){
            addCoordinationLog('system', '调度中枢', '系统',
            `无可调度事件：${cityName}·${areaName} | 当前无待处理事件`,
            '无事件'
        );
            flyToCity(cityName, 11);
            return;
        }

        clearRouteLines();
        const routePoints = [];
        let dispatchedCount = 0;

        targetEvents.forEach(ev=>{
            const matchRes = getNearestResourceForEvent(ev);
            if(matchRes){
                drawDispatchRoute(matchRes, ev);
                routePoints.push([matchRes.lat, matchRes.lng], [ev.lat, ev.lng]);
                dispatchedCount += 1;
                
                // 协同日志：智能体接收任务并执行调度
                addCoordinationLog('response', ev.agent, '调度中枢',
                    `接收任务：${ev.type} | ${ev.location} | 事件#${ev.id} | 已匹配资源：${matchRes.name}`,
                    '任务接收'
                );
                
                // 协同日志：智能体间通信（如果有相关智能体）
                if(ev.type === '火灾'){
                    addCoordinationLog('communication', ev.agent, '交通智能体',
                        `请求支援：火灾现场需要交通管制 | ${ev.location}`,
                        '请求支援'
                    );
                }
            }else{
                addCoordinationLog('response', '调度中枢', ev.agent,
                    `无可用资源：${cityName}·${areaName} | 事件#${ev.id} | ${ev.type}`,
                    '资源不足'
                );
            }
        });

        if(routePoints.length > 0){
            map.fitBounds(L.latLngBounds(routePoints).pad(0.25));
            await syncWeatherCity(cityName, false);
        }else{
            await flyToCity(cityName, 11);
        }

        // 协同日志：中枢完成一键调度
        addCoordinationLog('system', '调度中枢', '系统',
            `一键调度完成：${cityName}·${areaName} | 涉及${targetEvents.length}起事件 | 生成${dispatchedCount}条路线`,
            '调度完成'
        );
        
        // 更新资源分配详情面板
        updateResourceAllocation();
    }

    async function syncWeatherCity(cityName, writeLog = true){
        // 先设置当前城市，确保后续 loadResourceAreaData 能读到正确的值
        currentTargetCity = cityName;
        document.getElementById('eventListHint').innerText = `当前调度城市：${currentTargetCity}`;
        
        try{
            const res = await fetch(`${API_BASE}/set_weather_city?city=${encodeURIComponent(cityName)}`);
            const json = await res.json();
            if(json.code === 200){
                currentTargetCity = json.city || cityName;
                document.getElementById('eventListHint').innerText = `当前调度城市：${currentTargetCity}`;
                if(writeLog){
                    addCoordinationLog('communication', '气象智能体', '调度中枢',
                        `气象数据切换：${currentTargetCity} | 实时气象信息已更新`,
                        '数据切换'
                    );
                }
            }
        }catch(err){

        }
        
        // 不管接口成功失败，都刷新资源面板（关键：保证切换城市时总数立刻变化）
        await loadWeatherData();
        await loadResourceAreaData();
    }

    async function flyToCity(cityName, zoom = 11){
        currentTargetCity = cityName;
        document.getElementById('eventListHint').innerText = `当前调度城市：${currentTargetCity}`;
        map.flyTo(getCityCenter(cityName), zoom);
        await syncWeatherCity(cityName);
    }

    function flyToXiangtan(){ flyToCity("湘潭市", 12); }
    function flyToBeijing(){ flyToCity("北京市", 11); }
    function flyToShanghai(){ flyToCity("上海市", 11); }
    function flyToTianjin(){ flyToCity("天津市", 11); }
    function flyToChongqing(){ flyToCity("重庆市", 10); }
    //渲染当前页日志
    // 协同日志类型和对应的颜色
    const LOG_TYPE_COLORS = {
        'dispatch': '#ff9800',    // 调度指令 - 橙色
        'response': '#4CAF50',   // 响应 - 绿色
        'communication': '#2196F3', // 智能体间通信 - 蓝色
        'system': '#9C27B0'      // 系统消息 - 紫色
    };

    const AGENT_ICONS = {
        '调度中枢': '🎯',
        '消防智能体': '🔥',
        '交通智能体': '🚦',
        '医疗智能体': '🏥',
        '安防智能体': '👮',
        '气象智能体': '🌤️',
        '系统': '⚙️'
    };

    function renderLogPage(){
        const logWrap = document.getElementById('collaborationLog');
        const pageBar = document.getElementById('logPageBar');
        const total = logAllList.length;
        const totalPage = Math.ceil(total / PAGE_SIZE) || 1;
        //页码越界修正
        if(logCurPage > totalPage) logCurPage = totalPage;
        if(logCurPage < 1) logCurPage = 1;
        //截取当前页数据
        const start = (logCurPage -1)*PAGE_SIZE;
        const pageData = logAllList.slice(start, start+PAGE_SIZE);
        //填充内容
        let html = '';
        pageData.forEach(item=>{
            // 根据日志类型选择颜色
            const typeColor = LOG_TYPE_COLORS[item.type] || '#00d4ff';
            const fromIcon = AGENT_ICONS[item.from] || '📌';
            const toIcon = AGENT_ICONS[item.to] || '📌';
            
            // 构建协同通信箭头
            let commArrow = '';
            if(item.from && item.to && item.from !== item.to){
                commArrow = `<span style="color:#666;font-size:10px;"> ${fromIcon} → ${toIcon}</span>`;
            }
            
            // 动作类型标签
            let actionBadge = '';
            if(item.action){
                actionBadge = `<span style="background:${typeColor};padding:1px 6px;border-radius:3px;font-size:10px;margin-right:5px;">${item.action}</span>`;
            }
            
            html += `<div class="log-item" style="border-left:3px solid ${typeColor};">
                <div class="log-time">${item.time}</div>
                <div class="log-content">
                    ${actionBadge}
                    <span class="log-agent">[${item.from || item.name}]</span>
                    ${commArrow}
                    <span style="color:#fff;">${item.msg || item.content || item.content}</span>
                </div>
            </div>`
        })
        logWrap.innerHTML = html;
        //生成分页按钮
        pageBar.innerHTML = `
            <button class="log-page-btn" onclick="changeLogPage(${logCurPage-1})" ${logCurPage===1?'disabled':''}>上一页</button>
            <span style="font-size:11px;color:#00d4ff">${logCurPage}/${totalPage}</span>
            <button class="log-page-btn" onclick="changeLogPage(${logCurPage+1})" ${logCurPage===totalPage?'disabled':''}>下一页</button>
        `
    }
    //切换页码
    function changeLogPage(p){
        logCurPage = p;
        renderLogPage();
    }

    // 新增日志写入（存入数组+自动切最后一页）
    // 增强版：支持协同日志格式
    function addLog(agentName,msg,logType='system'){
        const now = new Date().toTimeString().slice(0,8);
        
        // 支持两种格式：简单格式和协同格式
        const logEntry = {
            time: now,
            name: agentName,
            msg: msg,
            type: logType,
            from: agentName,
            to: '调度中枢',
            action: '通信'
        };
        
        logAllList.push(logEntry);
        //新日志自动跳转到最后一页
        const totalPage = Math.ceil(logAllList.length / PAGE_SIZE);
        logCurPage = totalPage;
        renderLogPage();
    }
    
    // 添加协同通信日志（更详细的格式）
    function addCoordinationLog(logType, from, to, content, action){
        const now = new Date().toTimeString().slice(0,8);
        
        const logEntry = {
            time: now,
            name: from,
            msg: content,
            type: logType,    // dispatch/response/communication/system
            from: from,
            to: to,
            action: action
        };
        
        logAllList.push(logEntry);
        const totalPage = Math.ceil(logAllList.length / PAGE_SIZE);
        logCurPage = totalPage;
        renderLogPage();
    }
    
    // 从后端获取协同日志
    async function fetchCoordinationLogs(){
        try{
            const res = await fetch(`${API_BASE}/coordination_logs?limit=20`);
            const json = await res.json();
            if(json.code === 200 && json.data && json.data.length > 0){

                // 将后端日志转换为前端格式（只添加新的）
                const existingIds = logAllList.map(l => l.time + l.from + l.content);
                json.data.forEach(log => {
                    const logId = log.time + log.from + log.content;
                    if(!existingIds.includes(logId)){
                        addCoordinationLog(
                            log.type || 'system',
                            log.from || log.name || '系统',
                            log.to || '调度中枢',
                            log.content || log.msg || '',
                            log.action || '通信'
                        );
                    }
                });
            }
        }catch(e){
            // 获取失败不显示错误，因为后端可能还没有协同日志
        }
    }

    function updateTime() {
        const now = new Date();
        document.getElementById('currentTime').textContent = now.toLocaleString('zh-CN');
        const uptime = Math.floor((now - systemStartTime)/1000);
        const h = String(Math.floor(uptime/3600)).padStart(2,'0');
        const m = String(Math.floor((uptime%3600)/60)).padStart(2,'0');
        const s = String(uptime%60).padStart(2,'0');
        document.getElementById('systemUptime').textContent = `系统在线：${h}:${m}:${s}`;
    }

    function initMap() {
      map = L.map('fireMap',{zoom:12,zoomControl:true,attributionControl:false}).setView(DEFAULT_CENTER,12);
      streetLayer = L.tileLayer('http://webrd0{s}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x={x}&y={y}&z={z}', {subdomains: ["1","2","3","4"]});
      satelliteLayer = L.tileLayer('http://webst0{s}.is.autonavi.com/appmaptile?style=6&x={x}&y={y}&z={z}', {subdomains: ["1","2","3","4"]});
      streetLayer.addTo(map);
      addResourceMarkers();
    }

    function addResourceMarkers() {
        clearResourceMarkers();
        resourceData.forEach(r=>{
            let ic = '',c='';
            if(r.type==='fire'){ic='🔥';c='#00d4ff';}
            else if(r.type==='medical'){ic='🏥';c='#E91E63';}
            else if(r.type==='traffic'){ic='🚦';c='#FF9800';}
            else if(r.type==='security'){ic='👮';c='#9C27B0';}
            else if(r.type==='weather'){ic='🌤️';c='#2196F3';}
            const icon = L.divIcon({html:ic,className:"resource-marker",iconSize:[30,30],iconAnchor:[15,15]});
            const marker = L.marker([r.lat,r.lng],{icon}).addTo(map);
            resourceMarkers.push(marker);
        });
    }

    function clearResourceMarkers(){resourceMarkers.forEach(m=>map.removeLayer(m));resourceMarkers=[];}
    function clearRouteLines(){routeLines.forEach(l=>map.removeLayer(l));routeLines=[];}

    function updateEventCityFilterOptions(){
        const select = document.getElementById('eventCityFilter');
        if(!select) return;

        const previousValue = select.value || 'all';
        const citySet = [...new Set(allEvents.map(e => e.city).filter(Boolean))];
        const options = ['<option value="all">全部城市</option>'];

        citySet.forEach(cityName => {
            options.push(`<option value="${cityName}">${cityName}</option>`);
        });

        select.innerHTML = options.join('');
        select.value = citySet.includes(previousValue) || previousValue === 'all' ? previousValue : 'all';
    }

    function switchMapLayer(type){
        map.eachLayer(l=>map.removeLayer(l));
        type==='street' ? streetLayer.addTo(map) : satelliteLayer.addTo(map);
        markers.forEach(m=>m.addTo(map));
        addResourceMarkers();
        routeLines.forEach(l=>l.addTo(map));
        document.getElementById('btnStreet').classList.toggle('active',type==='street');
        document.getElementById('btnSatellite').classList.toggle('active',type==='satellite');
    }

    function clearMarkers(){markers.forEach(m=>map.removeLayer(m));markers=[];}
    
   // 拉取气象智能体接口数据
async function loadWeatherData() {
  try {
    const res = await fetch(`${API_BASE}/get_weather`);
    const json = await res.json();
    const w = json.data;
    // 重要：不要再用后端返回的 city 覆盖 currentTargetCity，
    // 否则用户手动切换到北京/上海后会被全局"郑州市"之类改回去，
    // 导致"应急资源调度"面板每个城市看起来都一样
    const weatherCity = w?.city || json.city || currentTargetCity;
    // 左上角天气面板显示气象智能体返回的城市，不影响其他面板
    document.getElementById('weatherPanel').innerHTML = `
    <div class="weather-card">
      <div class="weather-icon">${w.icon}</div>
      <div class="weather-text">${weatherCity}实时气象<br>${w.weather} ${w.temp}℃<br>湿度 ${w.humidity}% <br>云量${w.cloud}%<br>风速${w.wind}km/h<br>3h降雨${w.rain3h}mm<br>能见度${(w.visibility/1000).toFixed(1)}km</div>
    </div>`;
    // 右侧详情只留基础
    document.getElementById('weatherAgentDetail').innerText = `${weatherCity} | 温度：${w.temp}℃ | 湿度：${w.humidity}% | 火险等级：${w.fire_risk}`;
  } catch (err) {

    document.getElementById('weatherPanel').innerHTML = `
    <div class="weather-card"><div class="weather-icon">☀️</div><div class="weather-text">${currentTargetCity}实时气象<br>接口异常 26℃<br>湿度 45%</div></div>`;
    document.getElementById('weatherAgentDetail').innerText = `${currentTargetCity} | 温度：--℃ | 湿度：--% | 火险等级：--`;
  }
}
async function loadData(){
    try{
        const res = await fetch(API_BASE+"/get_fire_events");
        const json = await res.json();
        const newEvents = (json.data || []).map(e=>({
            id:e.id,lat:e.lat,lng:e.lng,type:e.event_type,severity:e.severity,
            status:e.status==="processing"?"处理中":e.status==="completed"?"已完成":"待处理",
            agent: TYPE_INFO[e.event_type]?.agent || "消防智能体",
            resType:TYPE_INFO[e.event_type]?.resType||'fire',
            time:e.alarm_time,location:e.location,address:e.address || "",city:e.city || extractCityName(e.location) || extractCityName(e.address)
        }));

        const existingEventIds = new Set(allEvents.map(e => e.id));
        const newEventList = newEvents.filter(e => !existingEventIds.has(e.id));
        
        newEventList.forEach(ev => {
            if (ev.status === '处理中') {
                smartDispatch(ev, 'priority_distance');
            }
        });

        allEvents = newEvents;
        
        renderEvents(); updateEventCityFilterOptions(); updateTable(); updateStats(); updateCharts(); updateAlert();
        await updateAgentDetail();
        await loadResourceAreaData();
        updateResourceAllocation();

        // 全国模式下只在首次加载时初始化当前查看城市，后续保持用户手动选择
        try {
            const cityRes = await fetch(`${API_BASE}/get_target_city`);
            const cityJson = await cityRes.json();
            const lat = Number(cityJson.lat);
            const lng = Number(cityJson.lng);
            const cName = cityJson.city;
            if(!hasInitialMapFocus){
                currentTargetCity = cName || currentTargetCity;
                document.getElementById('eventListHint').innerText = `当前调度城市：${currentTargetCity}`;
            }
            if(!hasInitialMapFocus && Number.isFinite(lat) && Number.isFinite(lng)){
                map.flyTo([lat, lng],11);
                hasInitialMapFocus = true;
                addCoordinationLog('system', '系统', '地图模块',
                    `地图初始化完成 | 聚焦城市：${cName} | 坐标：[${lat.toFixed(2)}, ${lng.toFixed(2)}]`,
                    '地图就绪'
                );
            }
        }catch(e){

        }

        addCoordinationLog('system', '调度中枢', '系统',
            `事件数据同步完成 | 共${allEvents.length}起事件 | 城市：${currentTargetCity}`,
            '数据同步'
        );
    }catch(e){ 
 
        addCoordinationLog('system', '调度中枢', '系统',
            `后端连接失败：${e.message || e} | 等待自动重连`,
            '连接异常'
        );
    }
}
    // 智能体详情动态统计：并行拉取后端四个智能体接口，失败时使用本地兜底
    async function updateAgentDetail(){
        try{
            const paths = ['get_fire_info','get_traffic_info','get_medical_info','get_security_info'];
            const results = await Promise.allSettled(
                paths.map(p => fetch(`${API_BASE}/${p}`).then(r => r.json()))
            );
            const [fire, traffic, medical, security] = results.map(r => r.status === 'fulfilled' ? r.value : null);

            // 消防智能体：与其他智能体保持一致的展示格式
            const fireData = fire && fire.code === 200 ? fire.data : null;
            if (fireData){
                const ops = fireData.current_ops && Array.isArray(fireData.current_ops) ? fireData.current_ops : [];
                const vehicles = fireData.vehicles;
                const fireStations = resourceData.filter(r => r.type === 'fire').length;

                // 当前任务类型（取第一个）
                let taskInfo = '';
                if (ops.length > 0){
                    const op = ops[0];
                    const typeIcon = op.type === '火灾' ? '🔥' : op.type === '内涝灾害' ? '🌊' : '☠️';
                    const level = op.level ? `等级${op.level}级` : '';
                    const vs = op.vehicles ? op.vehicles.join('+') : '';
                    taskInfo = `${typeIcon}${op.type}${level ? ' '+level : ''}`;
                }

                // 车辆状态
                const vehicleText = vehicles
                    ? `🚒 ${vehicles.online || 3}/${vehicles.total || 3}在线，${vehicles.assigned || 0}辆出动`
                    : `🚒 ${fireData.vehicles_online || '3/3'}在线`;

                // 人员配置
                const personText = fireData.personnel
                    ? `👨‍🚒 ${fireData.personnel.on_duty || fireData.personnel.total || 15}人`
                    : '';

                // 任务统计
                const statText = `处理中 ${fireData.processing || 0}起｜累计 ${fireData.total_tasks || 0}起`;

                // 组合展示（与其他智能体格式一致）
                const parts = [taskInfo, statText, vehicleText, personText, `🏢${fireStations}站`].filter(x => x);
                document.getElementById('fireAgentDetail').innerText =
                    `${fireData.work_state || '待命'}｜${parts.join('｜')}`;
            } else {
                const fireTask = allEvents.filter(i=>i.resType==='fire').length;
                const fireStations = resourceData.filter(r => r.type === 'fire').length;
                document.getElementById('fireAgentDetail').innerText = `处理中 ${fireTask}起｜🚒 3/3在线｜🏢 ${fireStations}个消防站`;
            }

            // 交通智能体
            const trafficData = traffic && traffic.code === 200 ? traffic.data : null;
            if (trafficData){
                // 获取交通相关事件数量
                const trafficEvents = allEvents.filter(e => e.resType === 'traffic' && e.status === '处理中').length;
                const totalTrafficEvents = allEvents.filter(e => e.resType === 'traffic').length;
                const trafficLights = resourceData.filter(r => r.type === 'traffic').length;
                document.getElementById('trafficAgentDetail').innerText =
                    `${trafficData.road_status || '道路畅通'}｜信号灯 ${trafficLights}个在线｜累计 ${trafficData.total_tasks || totalTrafficEvents} 起｜处理中 ${trafficData.processing || trafficEvents} 起`;
            } else {
                const trafficTask = allEvents.filter(i=>i.resType==='traffic').length;
                const trafficLights = resourceData.filter(r => r.type === 'traffic').length;
                document.getElementById('trafficAgentDetail').innerText = `拥堵指数：${trafficTask*12}｜信号灯 ${trafficLights}个在线｜调度路线：${trafficTask}条`;
            }

            // 医疗智能体：优先展示医疗分析结果（事故等级、特殊伤员、救护车、收治医院）
            const medicalData = medical && medical.code === 200 ? medical.data : null;
            const hospitals = resourceData.filter(r => r.type === 'medical').length;
            if (medicalData && (medicalData.accident_level || medicalData.detail_info)){
                const level = medicalData.accident_level || {};
                const patient = medicalData.special_patient || {};
                const ambulance = medicalData.ambulance || {};
                const equip = Array.isArray(medicalData.equip_list) ? medicalData.equip_list.slice(0,3).join('、') : '';
                const hospital = medicalData.hospital || {};
                const line1 = level.name ? `事故等级：${level.name}` : '';
                const line2 = patient.total != null ? `特殊伤员：${patient.total}人` : '';
                const line3 = ambulance.total_car != null ? `调派救护车：${ambulance.base_car || 0}基础+${ambulance.reserve_car || 0}备用` : '';
                const line4 = hospital.hospital_name ? `收治医院：${hospital.hospital_name}` : (equip ? `急救装备：${equip}` : '');
                const line5 = `🏥${hospitals}家医院`;
                document.getElementById('medicalAgentDetail').innerText =
                    [line1, line2, line3, line4, line5].filter(x=>x).join('｜') || medicalData.detail_info || '暂无突发医疗事件';
            } else {
                const medicalTask = allEvents.filter(i=>i.resType==='medical').length;
                document.getElementById('medicalAgentDetail').innerText = `床位剩余：${50-medicalTask*8}｜救护车在线：5/5｜🏥${hospitals}家医院`;
            }

            // 安防智能体：展示详细状态（封锁/警戒/人群管控）
            const secData = security && security.code === 200 ? security.data : null;
            if (secData){
                const state = secData.state === 'active' ? '处置中' : '待命';
                const details = [];
                
                // 警戒区域详情
                if (secData.perimeter && secData.perimeter.active){
                    const p = secData.perimeter;
                    details.push(`🚧 警戒: ${p.zone || '事发区域'} ${p.radius || 150}m`);
                }
                // 区域封锁详情
                if (secData.lockdown && secData.lockdown.active){
                    const l = secData.lockdown;
                    details.push(`🔒 封锁: ${l.area || '目标区域'} (${l.reason || '安全原因'})`);
                }
                // 人群管控详情
                if (secData.crowd_control && secData.crowd_control.active){
                    const c = secData.crowd_control;
                    details.push(`👥 管控: ${c.location || '现场'} | ${c.measure || '疏导'}`);
                    if (c.estimated_crowd_size) details.push(`人群约${c.estimated_crowd_size}人`);
                }
                
                const statusText = details.length > 0 ? details.join('｜') : secData.detail_info || secData.message || '系统正常运行';
                const securityCenters = resourceData.filter(r => r.type === 'security').length;
                document.getElementById('securityAgentDetail').innerText = `${state}｜${statusText}｜🏢${securityCenters}个中心`;
            } else {
                const securityTask = allEvents.filter(i=>i.resType==='security').length;
                const securityCenters = resourceData.filter(r => r.type === 'security').length;
                document.getElementById('securityAgentDetail').innerText = `监控在线：${securityCenters * 2}/${securityCenters * 2}｜🏢${securityCenters}个安防中心`;
            }
        } catch(err){
            addCoordinationLog('system', '系统', '大屏前端',
                `智能体状态接口异常：${err && err.message ? err.message : err}`,
                '接口异常'
            );
        }
    }

    function renderEvents(){
        clearMarkers(); clearRouteLines();
        allEvents.forEach((e, index)=>{
            const size = e.severity*8+16;
            const color = SEVERITY_COLORS[e.severity];
            let statusClass = '';
            let statusIcon = '';
            if(e.status === '处理中'){
                statusClass = 'event-processing';
            } else if(e.status === '已完成'){
                statusIcon = '✓';
            }
            const icon = L.divIcon({
                html:`<div class="event-marker ${statusClass}" style="background:${color};width:${size}px;height:${size}px">${e.severity}${statusIcon}</div>`,
                className:"",iconSize:[size,size],iconAnchor:[size/2,size/2]
            });
            const marker = L.marker([e.lat,e.lng],{icon}).addTo(map);
            markers.push(marker);

            // 处理中事件自动生成调度路线：**就近匹配同类型全城资源（湘潭/北京资源通用匹配）**
            if(e.status === '处理中'){
                const matchRes = getNearestResourceForEvent(e);
                if(matchRes){
                    drawDispatchRoute(matchRes, e);
                    
                    // 协同日志：智能体接收任务并生成调度路线
                    addCoordinationLog('response', e.agent, '调度中枢',
                        `任务执行：${e.type} | ${e.location} | 已生成调度路线 | 资源：${matchRes.name}`,
                        '路线生成'
                    );
                    
                    // 协同日志：智能体间通信
                    if(e.type === '火灾'){
                        addCoordinationLog('communication', e.agent, '交通智能体',
                            `请求支援：火灾现场需交通管制 | ${e.location} | 等级：${e.severity}级`,
                            '请求支援'
                        );
                    } else if(e.type === '交通事故'){
                        addCoordinationLog('communication', e.agent, '医疗智能体',
                            `请求支援：交通事故需医疗救护 | ${e.location}`,
                            '请求支援'
                        );
                    } else if(e.type === '医疗急救'){
                        addCoordinationLog('communication', e.agent, '交通智能体',
                            `请求支援：急救现场需交通疏导 | ${e.location}`,
                            '请求支援'
                        );
                    }
                }
            }

            marker.on('click', function() {
                const statusCls = e.status === "处理中" ? "status-processing" : 
                                  e.status === "已完成" ? "status-completed" : "status-pending";

                const popupContent = `
                <div class="fire-popup">
                    <h4>📛 事故详情 #${e.id}</h4>
                    <div class="fire-popup-item">
                        <span class="fire-popup-label">事故类型：</span>
                        <span class="fire-popup-value">${TYPE_INFO[e.type]?.icon || ''} ${e.type}</span>
                    </div>
                    <div class="fire-popup-item">
                        <span class="fire-popup-label">事故等级：</span>
                        <span class="fire-popup-value">${e.severity} 级</span>
                    </div>
                    <div class="fire-popup-item">
                        <span class="fire-popup-label">当前状态：</span>
                        <span class="status-badge ${statusCls}">${e.status}</span>
                    </div>
                    <div class="fire-popup-item">
                        <span class="fire-popup-label">发生地点：</span>
                        <span class="fire-popup-value">${e.location}</span>
                    </div>
                    <div class="fire-popup-item">
                        <span class="fire-popup-label">上报时间：</span>
                        <span class="fire-popup-value">${e.time}</span>
                    </div>
                    <div class="fire-popup-item">
                        <span class="fire-popup-label">负责智能体：</span>
                        <span class="fire-popup-value">${e.agent}</span>
                    </div>
                </div>`;
                
                L.popup({
                    className: 'custom-popup',
                    maxWidth: 300
                })
                .setLatLng(marker.getLatLng())
                .setContent(popupContent)
                .openOn(map);
            });
        });
    }

    function updateTable(){
        const b = document.getElementById('eventTableBody'); b.innerHTML = '';
        const filterValue = document.getElementById('eventCityFilter')?.value || 'all';
        const tableRows = allEvents
            .map((e,i)=>({event:e,index:i}))
            .filter(item => filterValue === 'all' || item.event.city === filterValue)
            .sort((a,b)=> new Date(b.event.time) - new Date(a.event.time));

        if(tableRows.length === 0){
            b.innerHTML = `<tr><td colspan="9" class="loading">当前筛选条件下暂无事件</td></tr>`;
            return;
        }

        tableRows.forEach(({event:e,index:i})=>{
            const stat = e.status==="处理中"?'processing':e.status==="已完成"?'completed':'pending';
            // 进度自动变更
            let per = e.status === '已完成' ? 100 : e.status === '处理中' ? 55 : 15;
            b.innerHTML+=`
            <tr onclick="locateEvent(${i})">
                <td>${e.id}</td><td>${e.time}</td><td>${e.city || '--'}</td><td>${e.location}</td>
                <td><span class="severity-badge severity-${e.severity}">${e.severity}</span></td>
                <td>${TYPE_INFO[e.type]?.icon||''} ${e.type}</td>
                <td><span class="status-badge status-${stat}">${e.status}</span></td>
                <td>${e.agent}</td>
                <td><div class="progress-bar"><div class="progress-fill" style="width:${per}%"></div></div></td>
            </tr>`;
        });
    }

    function updateAlert(){
        const a = document.getElementById('alertList');
        const u = allEvents.filter(x=>x.severity>=4);
        a.innerHTML = u.length ? u.map(x=>`
            <div class="log-item"><div class="log-time">${x.time.substr(11)}</div><div class="log-content">${x.type} ${x.location} (${x.severity}级紧急告警)</div></div>
        `).join('') : '<div class="loading">暂无告警</div>';
        
        // 检测5级事故并显示警告弹窗
        checkLevel5Alert();
    }

    let currentLevel5Event = null;
    let level5AlertTimeout = null;

    function checkLevel5Alert(){
        // 查找最新的5级事故
        const level5Events = allEvents.filter(e => {
            const isLevel5 = e.severity === 5 || e.severity === "5";
            const isNotEnded = e.status !== '已结束';
            return isLevel5 && isNotEnded;
        });
        
        if(level5Events.length > 0){
            const latestEvent = level5Events.sort((a,b) => new Date(b.time || b.alarm_time) - new Date(a.time || a.alarm_time))[0];
            
            if(!currentLevel5Event || currentLevel5Event.id !== latestEvent.id){
                currentLevel5Event = latestEvent;
                showLevel5Alert(latestEvent);
            }
        }
    }

    function showLevel5Alert(event){
        const overlay = document.getElementById('level5Alert');
        const content = document.getElementById('alertContent');
        const citySpan = document.getElementById('alertCity');
        const locationSpan = document.getElementById('alertLocation');
        const timeSpan = document.getElementById('alertTime');
        
        // 设置弹窗内容
        content.innerHTML = `<strong>${event.type}</strong><br/>地点：${event.location}<br/>需要立即调度最高级别应急资源进行处置！`;
        citySpan.textContent = `城市：${event.city || '未知'}`;
        locationSpan.textContent = `地点：${event.location || '未知'}`;
        timeSpan.textContent = `时间：${event.time || '--:--:--'}`;
        
        // 重置进度条动画
        const progressBar = document.querySelector('.alert-progress-fill');
        progressBar.style.animation = 'none';
        progressBar.offsetHeight; // 触发重绘
        progressBar.style.animation = 'progressBar 5s linear forwards';
        
        // 显示弹窗
        overlay.classList.add('show');
        
        // 5秒后自动关闭
        if(level5AlertTimeout) clearTimeout(level5AlertTimeout);
        level5AlertTimeout = setTimeout(() => {
            closeLevel5Alert();
        }, 5000);
    }

    function closeLevel5Alert(){
        const overlay = document.getElementById('level5Alert');
        overlay.classList.remove('show');
        if(level5AlertTimeout){
            clearTimeout(level5AlertTimeout);
            level5AlertTimeout = null;
        }
    }

    function dispatchLevel5Event(){
        // 立即调度逻辑（可以根据需要扩展）
        if(currentLevel5Event){
            addCoordinationLog('dispatch', '调度中枢', '所有智能体',
                `5级警报响应：${currentLevel5Event.type} | ${currentLevel5Event.location} | 启动最高级别应急响应`,
                '紧急响应'
            );
            closeLevel5Alert();
        }
    }

    // ===== 智能调度算法 =====
    let dispatchAllocations = []; // 存储当前资源分配情况

    function loadAllocationsFromStorage() {
        try {
            const saved = localStorage.getItem('dispatchAllocations');
            if (saved) {
                dispatchAllocations = JSON.parse(saved);
            }
        } catch (e) {
            dispatchAllocations = [];
        }
    }

    function saveAllocationsToStorage() {
        try {
            localStorage.setItem('dispatchAllocations', JSON.stringify(dispatchAllocations));
        } catch (e) {
            console.error('保存分配记录失败', e);
        }
    }

    function smartDispatch(event, strategy = 'priority_distance'){
        const candidates = getResourceCandidatesByEvent(event);
        
        if(candidates.length === 0) {
            return null;
        }

        const eventSeverity = Number(event.severity) || 1;
        const eventLat = Number(event.lat);
        const eventLng = Number(event.lng);

        // 根据策略计算每个候选资源的得分
        const scoredCandidates = candidates.map(res => {
            const distance = getDistanceKm(eventLat, eventLng, res.lat, res.lng);
            
            // 基础分：距离越近越好
            const distanceScore = Math.max(0, 100 - distance * 10);
            
            // 优先级分：事故等级越高，越倾向于近的资源
            const priorityMultiplier = 1 + (eventSeverity - 1) * 0.2;
            
            // 资源负载分：考虑资源当前负载
            const loadScore = getResourceLoadScore(res);
            
            let finalScore;
            
            // 调度策略
            switch(strategy){
                case 'priority_only':
                    // 纯优先级：高等级事故优先
                    finalScore = eventSeverity * 20 + loadScore;
                    break;
                case 'distance_only':
                    // 纯距离：最近优先
                    finalScore = distanceScore;
                    break;
                case 'priority_distance':
                default:
                    // 优先级+距离综合（推荐）
                    finalScore = (distanceScore * priorityMultiplier + loadScore * 2) / 2;
                    break;
            }

            return {
                resource: res,
                distance: distance,
                score: finalScore,
                strategy: strategy
            };
        });

        // 按得分排序，取最高分
        scoredCandidates.sort((a, b) => b.score - a.score);
        const bestMatch = scoredCandidates[0];

        if(bestMatch){
            const existingIndex = dispatchAllocations.findIndex(a => a.eventId === event.id);
            
            if (existingIndex >= 0) {
                dispatchAllocations[existingIndex] = {
                    eventId: event.id,
                    eventType: event.type,
                    eventSeverity: eventSeverity,
                    eventLocation: event.location,
                    resourceName: bestMatch.resource.name,
                    resourceType: bestMatch.resource.type,
                    distance: bestMatch.distance,
                    strategy: bestMatch.strategy,
                    timestamp: new Date().toLocaleTimeString()
                };
            } else {
                dispatchAllocations.push({
                    eventId: event.id,
                    eventType: event.type,
                    eventSeverity: eventSeverity,
                    eventLocation: event.location,
                    resourceName: bestMatch.resource.name,
                    resourceType: bestMatch.resource.type,
                    distance: bestMatch.distance,
                    strategy: bestMatch.strategy,
                    timestamp: new Date().toLocaleTimeString()
                });
            }

            saveAllocationsToStorage();
            return bestMatch.resource;
        }
        return null;
    }

    function getResourceLoadScore(resource){
        // 简单的负载评分：基于该资源类型的总资源数和当前使用数
        const allResources = resourceData.filter(r => r.type === resource.type);
        const processingEvents = allEvents.filter(e => e.status === '处理中' && e.resType === resource.type);
        
        const total = allResources.length;
        const used = processingEvents.length;
        const loadRatio = total > 0 ? used / total : 0;
        
        // 负载越低得分越高
        return Math.max(0, 100 - loadRatio * 100);
    }

    function updateResourceAllocation(){
        const panel = document.getElementById('allocationPanel');
        if(!panel){
            return;
        }
        
        if(dispatchAllocations.length === 0){
            panel.innerHTML = '<div class="no-allocation">暂无调度数据，请点击地图上的"一键调度"按钮</div>';
            return;
        }

        const html = dispatchAllocations.map((alloc, index) => {
            const severityClass = `severity-badge-${Math.min(5, alloc.eventSeverity)}`;
            const distanceKm = alloc.distance.toFixed(2);
            
            return `
                <div class="allocation-item">
                    <div class="allocation-header">
                        <span class="allocation-event">事件#${alloc.eventId} - ${alloc.eventType}</span>
                        <span class="allocation-severity ${severityClass}">${alloc.eventSeverity}级</span>
                    </div>
                    <div class="allocation-info">
                        <span>📍 ${alloc.eventLocation}</span>
                        <span>🏭 ${alloc.resourceName}</span>
                        <span>📏 ${distanceKm} km</span>
                        <span>🕐 ${alloc.timestamp}</span>
                    </div>
                    <div class="allocation-route">
                        路线：${alloc.resourceName} → ${alloc.eventLocation}
                    </div>
                    <span class="allocation-algorithm">调度策略：${getStrategyName(alloc.strategy)}</span>
                </div>
            `;
        }).join('');

        panel.innerHTML = html;
    }

    function getStrategyName(strategy){
        const names = {
            'priority_distance': '优先级+距离综合',
            'priority_only': '纯优先级',
            'distance_only': '纯距离优先'
        };
        return names[strategy] || strategy;
    }

    // 按优先级+距离的智能调度选资源（唯一实现）
    function getNearestResourceForEvent(ev){
        return smartDispatch(ev, 'priority_distance');
    }

    function initCharts(){
        severityChart = echarts.init(document.getElementById('severityChart'));
        typeChart = echarts.init(document.getElementById('typeChart'));
        eventTrendChart = echarts.init(document.getElementById('eventTrendChart'));
        agentResponseChart = echarts.init(document.getElementById('agentResponseChart'));
        riskChart = echarts.init(document.getElementById('riskHeat'));
        window.addEventListener('resize',()=>{
            severityChart.resize(); typeChart.resize(); eventTrendChart.resize(); agentResponseChart.resize(); riskChart.resize();
        });
    }

    function updateCharts(){
        const s = [0,0,0,0,0]; allEvents.forEach(e=>{if(e.severity>=1&&e.severity<=5)s[e.severity-1]++;});
        // ========== 只改这里！饼图科技发光渐变，其他完全原封不动 ==========
        severityChart.setOption({
            color: [
                {type:'linear',x:0,y:0,x:1,y:1,colorStops:[{offset:0,color:'#67e889'},{offset:1,color:'#4CAF50'}]},
                {type:'linear',x:0,y:0,x:1,y:1,colorStops:[{offset:0,color:'#b2e269'},{offset:1,color:'#8BC34A'}]},
                {type:'linear',x:0,y:0,x:1,y:1,colorStops:[{offset:0,color:'#ffdf5e'},{offset:1,color:'#FFC107'}]},
                {type:'linear',x:0,y:0,x:1,y:1,colorStops:[{offset:0,color:'#ffb74d'},{offset:1,color:'#FF9800'}]},
                {type:'linear',x:0,y:0,x:1,y:1,colorStops:[{offset:0,color:'#ff7979'},{offset:1,color:'#f44336'}]}
            ],
            tooltip:{trigger:"item",backgroundColor:'rgba(0,15,30,0.9)',textStyle:{color:'#fff'}},
            series:[{
                type:"pie",
                radius:["50%","70%"],
                data:[
                    {name:"1级",value:s[0]},{name:"2级",value:s[1]},{name:"3级",value:s[2]},{name:"4级",value:s[3]},{name:"5级",value:s[4]}
                ],
                itemStyle: {
                    shadowBlur: 30,
                    shadowColor: 'rgba(0, 212, 255, 0.65)',
                    borderWidth:1,
                    borderColor:'rgba(255,255,255,0.12)'
                },
                label:{color:'#fff',fontSize:12},
                labelLine:{lineStyle:{color:'rgba(255,255,255,0.2)'}}
            }]
        });
        // ===============================================================

        const t = {}; allEvents.forEach(e=>t[e.type]=(t[e.type]||0)+1);
       typeChart.setOption({
    backgroundColor:'transparent',
    xAxis:{
        type:"category",
        data:Object.keys(t),
        axisLine:{lineStyle:{color:"rgba(255,255,255,0.3)"}},
        axisLabel:{color:"#fff"}
    },
    yAxis:{
        type:"value",
        axisLine:{lineStyle:{color:"rgba(255,255,255,0.3)"}},
        axisLabel:{color:"#fff"},
        splitLine:{lineStyle:{color:"rgba(255,255,255,0.1)"}}
    },
    tooltip:{backgroundColor:'rgba(0,15,30,0.9)'},
    series:[{
        type: 'bar',
        data: Object.values(t),
        itemStyle: {
            color: {
                type: 'linear',
                x: 0, y: 0, x: 0, y: 1,
                colorStops: [{ offset: 0, color: '#00d4ff' }, { offset: 1, color: '#0066cc' }]
            },
            shadowBlur:15,
            shadowColor:'rgba(0,212,255,0.4)'
        },
        barWidth:'40%'
    }]
});

// 优化热力图：按地区汇总显示，X轴只显示7个地区
const REGIONS = ["华北", "东北", "华东", "华中", "华南", "西南", "西北"];

const CITY_REGION_MAP = {
    "北京市": "华北", "天津市": "华北", "石家庄市": "华北", "太原市": "华北", "呼和浩特市": "华北",
    "沈阳市": "东北", "长春市": "东北", "哈尔滨市": "东北", "大连市": "东北",
    "上海市": "华东", "南京市": "华东", "杭州市": "华东", "合肥市": "华东", "福州市": "华东", 
    "济南市": "华东", "青岛市": "华东", "苏州市": "华东", "宁波市": "华东",
    "武汉市": "华中", "郑州市": "华中", "长沙市": "华中", "湘潭市": "华中",
    "广州市": "华南", "深圳市": "华南", "南宁市": "华南", "海口市": "华南", "厦门市": "华南",
    "重庆市": "西南", "成都市": "西南", "贵阳市": "西南", "昆明市": "西南", "拉萨市": "西南",
    "西安市": "西北", "兰州市": "西北", "西宁市": "西北", "银川市": "西北", "乌鲁木齐市": "西北"
};

const heatX = REGIONS;
const heatY = AREA_NAMES;
const heatStats = {};

allEvents.forEach(ev=>{
    const cityName = getCityNameByEvent(ev);
    const areaName = getAreaNameByEvent(ev) || '市中心';
    const region = CITY_REGION_MAP[cityName] || '华中';
    const key = `${region}-${areaName}`;
    if(!heatStats[key]){
        heatStats[key] = { count: 0, processing: 0, maxSeverity: 0, score: 0, cities: new Set() };
    }

    const severity = Number(ev.severity) || 1;
    heatStats[key].count += 1;
    heatStats[key].cities.add(cityName);
    if(ev.status === '处理中') heatStats[key].processing += 1;
    heatStats[key].maxSeverity = Math.max(heatStats[key].maxSeverity, severity);
    heatStats[key].score += severity * 2 + (ev.status === '处理中' ? 3 : 0);
});

const heatData = [];
heatX.forEach((region, x)=>{
    heatY.forEach((areaName, y)=>{
        const stat = heatStats[`${region}-${areaName}`] || { count: 0, processing: 0, maxSeverity: 0, score: 0, cities: new Set() };
        heatData.push({
            value: [x, y, stat.score],
            cityName: region,
            areaName,
            count: stat.count,
            processing: stat.processing,
            maxSeverity: stat.maxSeverity,
            cities: [...stat.cities]
        });
    });
});

const heatMax = Math.max(10, ...heatData.map(item => item.value[2]));
riskChart.setOption({
    backgroundColor:'transparent',
    grid:{left:50,right:60,top:20,bottom:35},
    tooltip:{
        backgroundColor:'rgba(0,15,30,0.92)',
        borderColor:'rgba(0,212,255,0.25)',
        borderWidth:1,
        textStyle:{color:'#fff'},
        formatter(params){
            const data = params.data;
            return `${data.cityName}·${data.areaName}<br>综合风险值：${data.value[2]}<br>事故数量：${data.count}<br>处理中：${data.processing}<br>最高等级：${data.maxSeverity || '-'}`
        }
    },
    visualMap:{
        min:0,max:heatMax,
        orient:'vertical',
        left:'right',
        top:'middle',
        calculable:true,
        itemHeight:120,
        color:['#ff4d4f','#ff9f1a','#ffd666','#36cfc9','#14324f'],
        text:['高风险','低风险'],
        textStyle:{color:'#fff'}
    },
    xAxis:{
        type:'category',
        data:heatX,
        axisLine:{lineStyle:{color:'rgba(255,255,255,0.2)'}},
        axisLabel:{color:'#fff',fontSize:12,interval:0},
        axisTick:{show:false}
    },
    yAxis:{
        type:'category',
        data:heatY,
        axisLine:{lineStyle:{color:'rgba(255,255,255,0.2)'}},
        axisLabel:{color:'#fff',fontSize:10},
        splitArea:{show:true,areaStyle:{color:['rgba(255,255,255,0.02)','rgba(255,255,255,0.04)']}},
        splitLine:{lineStyle:{color:'rgba(255,255,255,0.08)'}}
    },
    series:[{
        name:'区域风险',
        type:'heatmap',
        data:heatData,
        label:{
            show:true,
            color:'#fff',
            fontSize:10,
            formatter(params){
                return params.data.count > 0 ? params.data.value[2] : '';
            }
        },
        emphasis:{
            itemStyle:{
                borderColor:'#fff',
                borderWidth:1.5,
                shadowBlur:16,
                shadowColor:'rgba(255,77,79,0.45)'
            }
        },
        itemStyle:{
            borderColor:'rgba(255,255,255,0.12)',
            borderWidth:1,
            borderRadius:4
        }
    }]
});

//下方事件趋势折线 - 24小时平滑曲线
const hourList = Array.from({length:24},(_,i)=>i.toString().padStart(2,'0')+'时');
let hourCount = new Array(24).fill(0);
allEvents.forEach(item=>{
    let hh = parseInt(item.time.substring(11,13));
    if(hh<24) hourCount[hh]++;
})
eventTrendChart.setOption({
    backgroundColor:'transparent',
    tooltip:{
        trigger:'axis',
        backgroundColor:'rgba(0,15,30,0.95)',
        borderColor:'rgba(0,212,255,0.3)',
        textStyle:{color:'#fff'},
        formatter:function(params){
            const data=params[0];
            return `<div style="font-weight:bold;color:#00d4ff;">${data.axisValue}</div>
                    <div style="margin-top:5px;">事件量：<span style="color:#00ff88;font-weight:bold;">${data.value} 件</span></div>`;
        }
    },
    grid:{left:'3%',right:'4%',bottom:'3%',top:'10%',containLabel:true},
    xAxis:{
        type:'category',
        data:hourList,
        axisLine:{lineStyle:{color:'rgba(255,255,255,0.2)'}},
        axisLabel:{color:'#8fb7d9',interval:3,fontSize:10}
    },
    yAxis:{
        axisLine:{lineStyle:{color:'rgba(255,255,255,0.2)'}},
        splitLine:{lineStyle:{color:'rgba(255,255,255,0.08)'}},
        axisLabel:{color:'#8fb7d9',fontSize:11}
    },
    series:[{
        name:'事件量',
        type:'line',
        smooth:true,
        symbol:'circle',
        symbolSize:8,
        data:hourCount,
        lineStyle:{
            color:'#00d4ff',
            width:3,
            shadowColor:'rgba(0,212,255,0.5)',
            shadowBlur:10
        },
        itemStyle:{
            color:'#00d4ff',
            borderColor:'#fff',
            borderWidth:2,
            shadowColor:'rgba(0,212,255,0.8)',
            shadowBlur:15
        },
        areaStyle:{
            color:{
                type:'linear',x:0,y:0,x:0,y:1,
                colorStops:[
                    {offset:0,color:'rgba(0,212,255,0.5)'},
                    {offset:0.5,color:'rgba(0,212,255,0.2)'},
                    {offset:1,color:'rgba(0,212,255,0.02)'}
                ]
            }
        },
        emphasis:{
            itemStyle:{
                color:'#00ff88',
                borderColor:'#00ff88',
                shadowColor:'rgba(0,255,136,0.8)',
                shadowBlur:20
            }
        }
    }]
});

agentResponseChart.setOption({
    backgroundColor:'transparent',
    tooltip:{
        trigger:'axis',
        backgroundColor:'rgba(0,15,30,0.95)',
        borderColor:'rgba(0,212,255,0.3)',
        textStyle:{color:'#fff'},
        formatter:function(params){
            const data=params[0];
            return `<div style="font-weight:bold;color:#00d4ff;">${data.axisValue}</div>
                    <div style="margin-top:5px;">响应耗时：<span style="color:#00ff88;font-weight:bold;">${data.value}s</span></div>`;
        }
    },
    grid:{left:'3%',right:'4%',bottom:'3%',top:'10%',containLabel:true},
    xAxis:{
        type:'category',
        data:['消防','交通','医疗','气象','安防'],
        axisLine:{lineStyle:{color:'rgba(255,255,255,0.2)'}},
        axisLabel:{color:'#8fb7d9',fontSize:11}
    },
    yAxis:{
        type:'value',
        name:'耗时(s)',
        nameTextStyle:{color:'#8fb7d9',fontSize:11},
        axisLine:{lineStyle:{color:'rgba(255,255,255,0.2)'}},
        axisLabel:{color:'#8fb7d9',fontSize:11},
        splitLine:{lineStyle:{color:'rgba(255,255,255,0.08)'}}
    },
    series:[{
        name:'响应耗时',
        type:'bar',
        data:allEvents.reduce((arr,item)=>{
            let idx=['fire','traffic','medical','weather','security'].indexOf(item.resType);
            if(idx>-1) arr[idx]+=Math.floor(Math.random()*12+3);
            return arr;
        },[0,0,0,0,0]),
        barWidth:'50%',
        itemStyle:{
            color:{
                type:'linear',x:0,y:0,x:0,y:1,
                colorStops:[
                    {offset:0,color:'#00d4ff'},
                    {offset:1,color:'#00ff88'}
                ]
            },
            borderRadius:[4,4,0,0],
            shadowColor:'rgba(0,212,255,0.4)',
            shadowBlur:15
        },
        emphasis:{
            itemStyle:{
                shadowColor:'rgba(0,255,136,0.6)',
                shadowBlur:25
            }
        }
    }]
})
}

function updateStats(){
    let total = allEvents.length;
    let processing = allEvents.filter(x=>x.status==="处理中").length;
    let completed = allEvents.filter(x=>x.status==="已完成").length;
    let urgent = allEvents.filter(x=>x.severity>=4).length;
    let maxLev = allEvents.length>0 ? Math.max(...allEvents.map(i=>i.severity)) : 0;
    document.getElementById("totalEvents").innerText = total;
    document.getElementById("processingCount").innerText = processing;
    document.getElementById("completedCount").innerText = completed;
    document.getElementById("urgentCount").innerText = urgent;
    document.getElementById("maxSeverity").innerText = maxLev;
}

//表格点击定位事件
async function locateEvent(index){
    let item = allEvents[index];
    map.setView([item.lat,item.lng],14);
    if(item.city){
        currentTargetCity = item.city;
        document.getElementById('eventListHint').innerText = `当前调度城市：${currentTargetCity}`;
        await syncWeatherCity(item.city, false);
    }
    markers[index].openPopup();
}

// 简单字符串 → 一个稳定的哈希函数（同一城市每次得到相同结果，不同城市不同
function hashString(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
        h ^= str.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    return (h >>> 0);
}
// 按城市名 + 类型 得到 0~1 之间的稳定随机数
function stableRand(cityKey) {
    return (hashString(cityKey) % 1000) / 1000;
}

async function loadResourceAreaData() {
    const panelCity = currentTargetCity || DEFAULT_CITY;

    // ===== 资源总量统一由后端 /api/get_resource 提供，前端不再维护城市资源表 =====
    let cityResource = null;
    try {
        const res = await fetch(`${API_BASE}/get_resource?city=${encodeURIComponent(panelCity)}`);
        const json = await res.json();
        if (json.code === 200) cityResource = json.data;
    } catch (e) {
        cityResource = null;   // 后端不可用时降级展示，避免退回本地重复数据
    }

    const resourceItems = [
        { type: "fire", icon: "🚒", name: "消防车" },
        { type: "medical", icon: "🏥", name: "救护车" },
        { type: "traffic", icon: "🚦", name: "交通信号灯/岗亭" },
        { type: "security", icon: "👮", name: "安防监控/巡防" },
        { type: "weather", icon: "🌤️", name: "气象监测" }
    ];

    const statusColor = {
        '正常': '#00ff88', '占用': '#ffa500', '紧张': '#ff6464',
        '超负荷': '#ff2b2b', '预警中': '#ffd400'
    };

    let resHtml = `<div style="font-size:12px;color:#8fb7d9;margin-bottom:8px;">当前资源视图：${panelCity}</div>`;
    resHtml += resourceItems.map(item => {
        const info = cityResource ? cityResource[item.type] : null;
        const total = info ? info.total : 0;
        const busy = info ? Math.min(info.processing, total) : 0;
        const text = info ? info.status : '数据不可用';
        const color = statusColor[text] || '#8fb7d9';
        return `<div class="resource-item"><span>${item.icon}${item.name}</span><span style="color:${color}">在用:${busy}/共${info ? total : '-'}｜${text}</span></div>`;
    }).join('');

    document.getElementById("resourcePanel").innerHTML = resHtml;

    // 重点区域监控：按事故所属城市分别分区
    const areaStats = {};

    allEvents.forEach((ev) => {
        const cityName = getCityNameByEvent(ev);
        const areaName = getAreaNameByEvent(ev);
        if (!areaName) return;

        const areaKey = `${cityName}-${areaName}`;
        if (!areaStats[areaKey]) {
            areaStats[areaKey] = { cityName, areaName, count: 0, maxLv: 0 };
        }

        areaStats[areaKey].count += 1;

        const lv = Number(ev.severity) || 1;
        if (lv > areaStats[areaKey].maxLv) {
            areaStats[areaKey].maxLv = lv;
        }
    });

    const areaArr = Object.values(areaStats)
        .filter(v => v.count > 0)
        .sort((a, b) => {
            if (b.maxLv !== a.maxLv) return b.maxLv - a.maxLv;
            if (b.count !== a.count) return b.count - a.count;
            return AREA_NAMES.indexOf(a.areaName) - AREA_NAMES.indexOf(b.areaName);
        });

    const getBadge = (cnt, maxLv) => {
        if (maxLv >= 4 || cnt >= 3) {
            return {
                text: "高危",
                style: "background:rgba(255,80,80,0.3);color:#ff6464;border:1px solid #ff6464"
            };
        }
        if (maxLv >= 3 || cnt >= 2) {
            return {
                text: "中危",
                style: "background:rgba(255,170,0,0.3);color:#ffa500;border:1px solid #ffa500"
            };
        }
        return {
            text: "低危",
            style: "background:rgba(0,212,255,0.2);color:#00d4ff;border:1px solid #00d4ff"
        };
    };

    const monitorBaseMap = {
        "市中心": 15,
        "城东": 12,
        "城西": 12,
        "城南": 11,
        "城北": 11
    };

    const allCityNames = [...new Set(areaArr.map(i => i.cityName))];

    const keyAreaFilterEl = document.getElementById("keyAreaCityFilter");
    if (keyAreaFilterEl) {
        const prevValue = keyAreaFilterEl.value || 'all';
        let optionsHtml = '<option value="all">全部城市</option>';
        allCityNames.forEach(city => {
            optionsHtml += `<option value="${city}">${city}</option>`;
        });
        keyAreaFilterEl.innerHTML = optionsHtml;
        if (['all', ...allCityNames].includes(prevValue)) {
            keyAreaFilterEl.value = prevValue;
        } else {
            keyAreaFilterEl.value = 'all';
        }
    }

    const selectedCity = keyAreaFilterEl ? keyAreaFilterEl.value : 'all';

    let filteredAreas;
    if (selectedCity === 'all') {
        filteredAreas = areaArr;
    } else {
        filteredAreas = areaArr.filter(i => i.cityName === selectedCity);
    }
    let areaHtml = "";

    filteredAreas.forEach((info) => {
        const bd = getBadge(info.count, info.maxLv);
        const warnNum = info.count;

        areaHtml += `
        <div class="key-area">
            <span style="flex-shrink:0;">${info.cityName}·${info.areaName}</span>
            <span style="font-size:11px;color:#a0d0ff;">告警${warnNum}条·${info.maxLv}级</span>
            <span style="padding:2px 6px;border-radius:3px;font-size:10px;flex-shrink:0;${bd.style}">${bd.text}</span>
            <button class="center-btn" data-city="${info.cityName}" data-area="${info.areaName}">调度</button>
        </div>
        `;
    });

    if (!areaHtml) {
        areaHtml = `<div class="key-area"><span>${selectedCity === 'all' ? '全域' : selectedCity}暂无险情</span><span style="background:rgba(0,255,136,0.3);color:#00ff88;border:1px solid #00ff88;padding:2px 6px;border-radius:3px;font-size:11px;">安全</span></div>`;
    }

    document.getElementById("keyAreaPanel").innerHTML = areaHtml;
    document.querySelectorAll("#keyAreaPanel .center-btn").forEach(btn=>{
        btn.addEventListener("click", () => dispatchKeyArea(btn.dataset.city, btn.dataset.area));
    });
}

//初始化
window.onload = async function(){
    initMap();
    initCharts();
    updateTime();
    setInterval(updateTime,1000);
    
    loadAllocationsFromStorage();
    
    // 添加系统启动协同日志示例
    setTimeout(() => {
        addCoordinationLog('system', '系统', '调度中枢',
            '城市应急指挥调度系统已启动 | 6个智能体在线 | 等待事件接入',
            '系统就绪'
        );
        addCoordinationLog('system', '调度中枢', '消防智能体',
            '心跳检测：在线 | 待命状态 | 响应时间：0.5s',
            '状态同步'
        );
        addCoordinationLog('system', '调度中枢', '交通智能体',
            '心跳检测：在线 | 待命状态 | 响应时间：0.3s',
            '状态同步'
        );
        addCoordinationLog('system', '调度中枢', '医疗智能体',
            '心跳检测：在线 | 待命状态 | 响应时间：0.4s',
            '状态同步'
        );
        addCoordinationLog('system', '调度中枢', '安防智能体',
            '心跳检测：在线 | 待命状态 | 响应时间：0.6s',
            '状态同步'
        );
        addCoordinationLog('system', '调度中枢', '气象智能体',
            '心跳检测：在线 | 待命状态 | 响应时间：0.2s',
            '状态同步'
        );
    }, 500);
    
    await loadData();
    await loadWeatherData();
    await loadResourceAreaData();
    updateResourceAllocation(); // 初始化资源分配面板
    await fetchCoordinationLogs(); // 获取协同日志
    //自动轮询刷新
    setInterval(()=>{
        loadData();loadWeatherData();fetchCoordinationLogs();
    },10000);
}
