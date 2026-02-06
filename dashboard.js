/**
 * dashboard.js
 * 가계부 분석 및 통계 로직 (범위 조회 지원)
 */
import { API } from './api.js';

class DashboardApp {
    constructor() {
        this.currentYear = new Date().getFullYear();
        this.charts = {}; // 차트 인스턴스 저장
        this.dataCache = []; // 불러온 데이터 저장

        this.init();
    }

    async init() {
        await this.renderFilters();
        this.bindEvents();
        // 초기 로드: 올해 1월 ~ 현재 월
        const thisMonth = new Date().getMonth() + 1;
        this.loadData(this.currentYear, 1, thisMonth);
    }

    // --- 1. 초기 설정 및 필터 ---
    async renderFilters() {
        const yearSel = document.getElementById('dashYear');
        const sMonth = document.getElementById('startMonth');
        const eMonth = document.getElementById('endMonth');

        // 연도 목록 API 호출
        try {
            const res = await API.getYears();
            let years = res.years || [this.currentYear];
            if (!years.includes(this.currentYear)) years.push(this.currentYear);
            years.sort((a, b) => b - a);

            yearSel.innerHTML = years.map(y => `<option value="${y}">${y}년</option>`).join('');
        } catch {
            yearSel.innerHTML = `<option value="${this.currentYear}">${this.currentYear}년</option>`;
        }
        
        // 월 채우기
        const monthOpts = Array.from({length:12}, (_,i) => `<option value="${i+1}">${i+1}월</option>`).join('');
        sMonth.innerHTML = monthOpts;
        eMonth.innerHTML = monthOpts;

        // 기본값 설정
        sMonth.value = "1";
        eMonth.value = String(new Date().getMonth() + 1);
    }

    bindEvents() {
        document.getElementById('btnLoadDashboard').addEventListener('click', () => {
            const y = parseInt(document.getElementById('dashYear').value);
            const sm = parseInt(document.getElementById('startMonth').value);
            const em = parseInt(document.getElementById('endMonth').value);

            if (sm > em) return alert('시작 월이 종료 월보다 클 수 없습니다.');
            this.loadData(y, sm, em);
        });
    }

    // --- 2. 데이터 로드 (핵심) ---
    async loadData(year, startMonth, endMonth) {
        // UI 로딩 상태 (KPI 카드 등 초기화)
        // document.getElementById('kpiTotalExpense').textContent = '로딩중...';
        
        const promises = [];
        for (let m = startMonth; m <= endMonth; m++) {
            promises.push(API.loadLedger(year, m));
        }

        try {
            const results = await Promise.all(promises);
            this.processData(results, year, startMonth, endMonth);
        } catch (e) {
            console.error(e);
            alert('데이터 로드 실패');
        }
    }

    // --- 3. 데이터 가공 및 렌더링 ---
    processData(results, year, sM, eM) {
        let totalExp = 0;
        let monthCount = 0;
        let monthlyData = {}; // { 1: total, 2: total ... }
        let categoryData = {}; // { 식비: 10000, ... }
        let allItems = []; // 전체 트랜잭션 (랭킹용)
        let paymentData = {}; // { 삼성카드: 50000, ... } - 기존 dashboard.js 분석 기능

        results.forEach((res, idx) => {
            const currentM = sM + idx;
            let mTotal = 0;
            let topCatM = '';
            let maxCatVal = 0;
            let mCatTemp = {};

            if (res.success && res.data) {
                if (res.data.length > 0) monthCount++; // 데이터가 있는 달만 카운트

                res.data.forEach(item => {
                    const amt = parseInt(item.amount) || 0;
                    // 지출로 간주 (제외 항목 빼고, 금액 양수)
                    if (!item.excluded && amt > 0) {
                        mTotal += amt;
                        totalExp += amt;

                        // 카테고리 집계
                        const cat = item.category || '기타';
                        categoryData[cat] = (categoryData[cat] || 0) + amt;
                        mCatTemp[cat] = (mCatTemp[cat] || 0) + amt;

                        // 결제수단(내용) 분석 (기존 bank 필드를 내용/수단으로 사용중이라 가정)
                        // 분석 로직: 내용에 '카드' 등이 포함되면 결제수단으로, 아니면 '기타'
                        // 여기서는 단순하게 '내용(bank)'을 결제처로 보고 Top 5 분석에 사용
                        
                        // 랭킹용 전체 데이터
                        allItems.push({ ...item, month: currentM });
                    }
                });
            }
            monthlyData[currentM] = mTotal;

            // 월별 최다 카테고리 찾기 (테이블용)
            for(const [c, v] of Object.entries(mCatTemp)) {
                if(v > maxCatVal) { maxCatVal = v; topCatM = c; }
            }
            // 월별 요약 테이블 데이터 준비
            monthlyData[currentM] = { total: mTotal, topCat: topCatM || '-', count: res.data?.length || 0 };
        });

        // 렌더링 호출
        this.renderKPI(year, sM, eM, totalExp, monthCount, categoryData);
        this.renderCharts(monthlyData, categoryData, allItems);
        this.renderRankings(allItems);
        this.renderSummaryTable(monthlyData, sM, eM);
    }

    renderKPI(year, sM, eM, total, count, catData) {
        document.getElementById('kpiPeriod').textContent = `${year}. ${sM} ~ ${eM}`;
        document.getElementById('kpiTotalExpense').textContent = total.toLocaleString() + '원';
        
        const avg = count > 0 ? Math.floor(total / count) : 0;
        document.getElementById('kpiAvgExpense').textContent = avg.toLocaleString() + '원';

        // 최다 카테고리
        let topCat = '-';
        let maxVal = 0;
        for (const [c, v] of Object.entries(catData)) {
            if (v > maxVal) { maxVal = v; topCat = c; }
        }
        document.getElementById('kpiTopCategory').textContent = topCat;
    }

    renderCharts(mData, cData, items) {
        // 1. 월별 차트 (Bar)
        const mLabels = Object.keys(mData);
        const mVals = mLabels.map(m => mData[m].total);

        this.drawChart('chartMonthly', 'bar', mLabels.map(m=>m+'월'), mVals, '월별 지출', '#6366f1');

        // 2. 카테고리 차트 (Doughnut) - Top 5 + 기타
        const sortedCat = Object.entries(cData).sort((a,b)=>b[1]-a[1]);
        const cLabels = []; const cVals = [];
        sortedCat.slice(0,6).forEach(d => { cLabels.push(d[0]); cVals.push(d[1]); });
        if(sortedCat.length > 6) {
            const other = sortedCat.slice(6).reduce((a,c)=>a+c[1],0);
            cLabels.push('기타'); cVals.push(other);
        }
        
        this.drawChart('chartCategory', 'doughnut', cLabels, cVals, '카테고리 비중', 
            ['#6366f1', '#818cf8', '#a5b4fc', '#c7d2fe', '#e0e7ff', '#f3f4f6', '#ddd']);

        // 3. 결제수단(내용) 분석 - '카드', '현금' 등의 키워드나 내용을 기반으로
        // 여기서는 '내용(bank)'별 상위 5개를 Pie차트로 보여줌 (어디에 돈을 많이 쓰는지)
        const bankMap = {};
        items.forEach(i => {
            const name = i.bank || '기타';
            bankMap[name] = (bankMap[name] || 0) + (parseInt(i.amount)||0);
        });
        const sortedBank = Object.entries(bankMap).sort((a,b)=>b[1]-a[1]).slice(0,5);
        this.drawChart('chartPayment', 'pie', sortedBank.map(d=>d[0]), sortedBank.map(d=>d[1]), '주요 지출처', 
            ['#f59e0b', '#fbbf24', '#fcd34d', '#fde68a', '#fef3c7']);
    }

    drawChart(id, type, labels, data, label, colors) {
        if(this.charts[id]) this.charts[id].destroy();
        const ctx = document.getElementById(id).getContext('2d');
        
        this.charts[id] = new Chart(ctx, {
            type: type,
            data: {
                labels: labels,
                datasets: [{
                    label: label,
                    data: data,
                    backgroundColor: colors,
                    borderRadius: type==='bar'?4:0,
                    borderWidth: 0
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: { legend: { position: type==='bar'?'top':'right' } },
                scales: type==='bar' ? { y:{beginAtZero:true}, x:{grid:{display:false}} } : {}
            }
        });
    }

    renderRankings(items) {
        // 금액 Top 5
        const topAmt = [...items].sort((a,b)=>(parseInt(b.amount)||0) - (parseInt(a.amount)||0)).slice(0,5);
        document.getElementById('listTopAmount').innerHTML = topAmt.map((item, i) => `
            <li class="ranking-item">
                <div style="display:flex; align-items:center;">
                    <div class="rank-idx">${i+1}</div>
                    <div class="rank-info">
                        <span class="rank-main">${item.bank}</span>
                        <span class="rank-sub">${item.month}월 ${item.date}일 · ${item.category}</span>
                    </div>
                </div>
                <div class="rank-val">${parseInt(item.amount).toLocaleString()}</div>
            </li>
        `).join('') || '<li style="padding:10px; text-align:center; color:#999;">데이터 없음</li>';

        // 빈도 Top 5
        const freqMap = {};
        items.forEach(i => {
            const key = i.bank || '미입력';
            freqMap[key] = (freqMap[key] || 0) + 1;
        });
        const topFreq = Object.entries(freqMap).sort((a,b)=>b[1]-a[1]).slice(0,5);
        document.getElementById('listTopFreq').innerHTML = topFreq.map((d, i) => `
            <li class="ranking-item">
                <div style="display:flex; align-items:center;">
                    <div class="rank-idx" style="background:#dcfce7; color:#166534;">${i+1}</div>
                    <div class="rank-info">
                        <span class="rank-main">${d[0]}</span>
                    </div>
                </div>
                <div class="rank-count">${d[1]}회</div>
            </li>
        `).join('') || '<li style="padding:10px; text-align:center; color:#999;">데이터 없음</li>';
    }

    renderSummaryTable(mData, sM, eM) {
        const tbody = document.getElementById('tableMonthlySummary');
        let html = '';
        for(let m = sM; m <= eM; m++) {
            const d = mData[m];
            if(d && d.count > 0) {
                html += `
                    <tr>
                        <td><b>${m}월</b></td>
                        <td style="color:#dc2626; font-weight:bold;">${d.total.toLocaleString()}원</td>
                        <td><span style="background:#eee; padding:2px 6px; border-radius:4px; font-size:12px;">${d.topCat}</span></td>
                        <td>${d.count}건</td>
                    </tr>
                `;
            }
        }
        tbody.innerHTML = html || '<tr><td colspan="4" style="padding:20px; color:#999;">데이터가 없습니다.</td></tr>';
    }
}

// 앱 실행
document.addEventListener('DOMContentLoaded', () => {
    new DashboardApp();
});