/**
 * tools.js
 * 가계부 맞춤형 편의 도구 (계산기, 지출 도우미)
 */
export class ToolsManager {
    constructor() {
        this.state = {
            calcExpression: '',
            calcResult: '0'
        };
    }

    getToolHtml(toolName) {
        if (toolName === 'calc') return this.renderCalculator();
        if (toolName === 'helper') return this.renderSpendingHelper(); // 이름 변경: percent -> helper
        return `<div class="empty-msg">준비 중인 도구입니다.</div>`;
    }

    // --- 1. 기본 계산기 (유지) ---
    renderCalculator() {
        return `
            <div class="calc-container">
                <div class="calc-screen">
                    <input type="text" id="toolCalcExpr" value="${this.state.calcExpression}" placeholder="0" readonly>
                    <div id="toolCalcResult" class="calc-result">${this.state.calcResult}</div>
                </div>
                <div class="calc-grid">
                    <button class="btn-calc op" data-key="C">C</button>
                    <button class="btn-calc op" data-key="/">÷</button>
                    <button class="btn-calc op" data-key="*">×</button>
                    <button class="btn-calc op" data-key="DEL">⌫</button>
                    
                    <button class="btn-calc" data-key="7">7</button>
                    <button class="btn-calc" data-key="8">8</button>
                    <button class="btn-calc" data-key="9">9</button>
                    <button class="btn-calc op" data-key="-">-</button>
                    
                    <button class="btn-calc" data-key="4">4</button>
                    <button class="btn-calc" data-key="5">5</button>
                    <button class="btn-calc" data-key="6">6</button>
                    <button class="btn-calc op" data-key="+">+</button>
                    
                    <button class="btn-calc" data-key="1">1</button>
                    <button class="btn-calc" data-key="2">2</button>
                    <button class="btn-calc" data-key="3">3</button>
                    <button class="btn-calc equals" data-key="=">=</button>
                    
                    <button class="btn-calc zero" data-key="0">0</button>
                    <button class="btn-calc" data-key=".">.</button>
                </div>
            </div>
        `;
    }

    handleCalcClick(key) {
        let expr = this.state.calcExpression;
        if (key === 'C') {
            expr = ''; this.state.calcResult = '0';
        } else if (key === 'DEL') {
            expr = expr.slice(0, -1);
        } else if (key === '=') {
            try {
                const safeExpr = expr.replace(/×/g, '*').replace(/÷/g, '/');
                if(!safeExpr) return;
                const result = new Function('return ' + safeExpr)();
                this.state.calcResult = Number.isInteger(result) ? result.toLocaleString() : result.toFixed(2);
            } catch (e) { this.state.calcResult = 'Error'; }
        } else {
            expr += key;
        }
        this.state.calcExpression = expr;
        return this.renderCalculator();
    }

    // --- 2. [변경] 실전 지출 도우미 ---
    renderSpendingHelper() {
        return `
            <div class="helper-container">
                
                <div class="helper-card">
                    <div class="helper-header"><span class="material-symbols-rounded">groups</span> N빵 계산기</div>
                    <div class="inputs-row">
                        <input type="number" id="nb_total" placeholder="총 금액 (원)">
                        <span class="div-sign">÷</span>
                        <input type="number" id="nb_people" placeholder="인원 (명)" style="width:60px;">
                    </div>
                    <button class="btn-helper-action" data-action="dutch">계산하기</button>
                    <div class="helper-result hidden" id="nb_result"></div>
                </div>

                <div class="helper-card">
                    <div class="helper-header"><span class="material-symbols-rounded">credit_card</span> 월 할부액</div>
                    <div class="inputs-row">
                        <input type="number" id="inst_total" placeholder="결제 금액 (원)">
                        <select id="inst_month" style="width:80px;">
                            <option value="2">2개월</option>
                            <option value="3" selected>3개월</option>
                            <option value="6">6개월</option>
                            <option value="10">10개월</option>
                            <option value="12">12개월</option>
                            <option value="24">24개월</option>
                        </select>
                    </div>
                    <button class="btn-helper-action" data-action="install">계산하기</button>
                    <div class="helper-result hidden" id="inst_result"></div>
                </div>

                <div class="helper-card">
                    <div class="helper-header"><span class="material-symbols-rounded">shopping_cart</span> 가성비 비교</div>
                    <div class="compare-row">
                        <div class="prod-box">
                            <div class="label">A상품</div>
                            <input type="number" id="cmp_a_price" placeholder="가격(원)">
                            <input type="number" id="cmp_a_cap" placeholder="용량/개수">
                        </div>
                        <div class="vs">VS</div>
                        <div class="prod-box">
                            <div class="label">B상품</div>
                            <input type="number" id="cmp_b_price" placeholder="가격(원)">
                            <input type="number" id="cmp_b_cap" placeholder="용량/개수">
                        </div>
                    </div>
                    <button class="btn-helper-action" data-action="compare">어떤 게 쌀까?</button>
                    <div class="helper-result hidden" id="cmp_result"></div>
                </div>

            </div>
        `;
    }

    // 도구 기능 실행
    runHelperAction(action) {
        if (action === 'dutch') {
            const total = parseInt(document.getElementById('nb_total').value);
            const people = parseInt(document.getElementById('nb_people').value);
            const resBox = document.getElementById('nb_result');
            
            if (!total || !people) return;
            
            const perPerson = Math.floor(total / people);
            const remainder = total % people;

            resBox.classList.remove('hidden');
            resBox.innerHTML = `
                <div>1인당 <strong style="color:var(--primary); font-size:1.1rem;">${perPerson.toLocaleString()}원</strong></div>
                ${remainder > 0 ? `<div style="font-size:0.85rem; color:#666; margin-top:4px;">(자투리: ${remainder}원)</div>` : ''}
            `;
        }
        else if (action === 'install') {
            const total = parseInt(document.getElementById('inst_total').value);
            const month = parseInt(document.getElementById('inst_month').value);
            const resBox = document.getElementById('inst_result');

            if (!total) return;

            const monthly = Math.floor(total / month);
            resBox.classList.remove('hidden');
            resBox.innerHTML = `월 <strong style="color:#dc2626; font-size:1.1rem;">${monthly.toLocaleString()}원</strong> 씩`;
        }
        else if (action === 'compare') {
            const aPrice = parseFloat(document.getElementById('cmp_a_price').value);
            const aCap = parseFloat(document.getElementById('cmp_a_cap').value);
            const bPrice = parseFloat(document.getElementById('cmp_b_price').value);
            const bCap = parseFloat(document.getElementById('cmp_b_cap').value);
            const resBox = document.getElementById('cmp_result');

            if (!aPrice || !aCap || !bPrice || !bCap) return;

            // 단가 계산 (1단위당 가격)
            const unitA = aPrice / aCap;
            const unitB = bPrice / bCap;

            resBox.classList.remove('hidden');
            if (unitA < unitB) {
                resBox.innerHTML = `🏆 <strong style="color:var(--primary);">A상품</strong>이 더 저렴해요!<br><span style="font-size:0.8rem; color:#666;">(A가 B보다 약 ${((unitB/unitA).toFixed(1))}배 쌈)</span>`;
            } else if (unitA > unitB) {
                resBox.innerHTML = `🏆 <strong style="color:var(--primary);">B상품</strong>이 더 저렴해요!<br><span style="font-size:0.8rem; color:#666;">(B가 A보다 약 ${((unitA/unitB).toFixed(1))}배 쌈)</span>`;
            } else {
                resBox.innerHTML = `둘의 가성비가 똑같아요!`;
            }
        }
    }
}