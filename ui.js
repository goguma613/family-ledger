/**
 * ui.js
 * 화면 렌더링 및 UI 조작을 담당하는 모듈
 */
export class LedgerUI {
    constructor() {
        this.dom = {
            cardsContainer: document.getElementById('cardsContainer'),
            totalDisplay: document.getElementById('totalAmountValue'),
            cntDone: document.getElementById('cntDone'),
            cntTodo: document.getElementById('cntTodo'),
            emptyState: document.getElementById('emptyState'),
            toast: document.getElementById('toast'),
            yearSelect: document.getElementById('selectYear'),
            monthSelect: document.getElementById('selectMonth'),
            toolsPanel: document.getElementById('toolsPanel'),
            toolsBody: document.getElementById('toolsBody')
        };
    }

    formatNum(n) {
        return n ? parseInt(n).toLocaleString() : '';
    }

    showToast(msg) {
        const t = this.dom.toast;
        t.textContent = msg;
        t.classList.add('show');
        setTimeout(() => t.classList.remove('show'), 3000);
    }

    renderDateSelectors(years, currentYear, currentMonth) {
        const { yearSelect, monthSelect } = this.dom;

        monthSelect.innerHTML = '';
        for (let i = 1; i <= 12; i++) {
            monthSelect.add(new Option(i + '월', i));
        }

        yearSelect.innerHTML = '';
        years.forEach(y => yearSelect.add(new Option(y + '년', y)));

        yearSelect.value = currentYear;
        monthSelect.value = currentMonth;
    }

    renderDashboard(data, sections, isEditing) {
        const container = this.dom.cardsContainer;
        container.innerHTML = '';

        let total = 0;
        let doneCnt = 0;
        let todoCnt = 0;

        const grouped = {};
        Object.keys(sections).forEach(cat => grouped[cat] = []);

        data.forEach((item, idx) => {
            item._idx = idx; 
            const cat = item.category || '미분류';
            if (!grouped[cat]) grouped[cat] = [];
            grouped[cat].push(item);

            if (!item.excluded) total += (parseInt(item.amount) || 0);
            if (item.done) doneCnt++; else todoCnt++;
        });

        this.dom.totalDisplay.textContent = total.toLocaleString() + '원';
        this.dom.cntDone.textContent = doneCnt;
        this.dom.cntTodo.textContent = todoCnt;

        if (Object.keys(grouped).length === 0) {
            this.dom.emptyState.classList.remove('hidden');
        } else {
            this.dom.emptyState.classList.add('hidden');
            Object.keys(grouped).forEach(cat => {
                const card = this.createCard(cat, sections[cat], grouped[cat], isEditing);
                container.appendChild(card);
            });
        }
    }

    createCard(category, account, items, isEditing) {
        const card = document.createElement('div');
        card.className = `card ${isEditing ? 'editing' : ''}`;

        // ... (기존 헤더 코드는 그대로 유지) ...
        const header = document.createElement('div');
        header.className = 'card-header';
        if (isEditing) {
            header.innerHTML = `
                <div style="flex:1; display:flex; gap:8px; align-items:center;">
                    <input type="text" class="inp-cat" value="${category}" placeholder="카테고리" style="font-weight:bold; width:100px;">
                    <input type="text" class="inp-acc" value="${account || ''}" placeholder="계좌정보" style="flex:1;">
                </div>
                <div style="display:flex; gap:4px;">
                     <button class="icon-btn btn-add-row" title="행 추가" data-cat="${category}"><span class="material-symbols-rounded">add</span></button>
                     <button class="icon-btn btn-del-sec" title="섹션 삭제" data-cat="${category}"><span class="material-symbols-rounded">delete</span></button>
                </div>
            `;
        } else {
            header.innerHTML = `
                <h3>${category}</h3>
                <span class="account" style="font-size:13px; color:#888;">${account || ''}</span>
            `;
        }
        card.appendChild(header);

        const body = document.createElement('div');
        body.className = 'card-body';
        const table = document.createElement('table');
        table.className = 'card-table';
        
        // [수정] 편집 모드일 때 '관리' 컬럼(삭제/이동) 공간 확보 (마지막 컬럼 width 조정)
        const colGroup = isEditing
            ? `<colgroup>
                <col width="22%"> <col width="10%"> <col width="18%"> <col width="22%"> <col width="6%">  <col width="6%">  <col width="16%"> </colgroup>`
            : `<colgroup><col width="30%"><col width="10%"><col width="18%"><col width="32%"><col width="5%"><col width="5%"></colgroup>`;

        table.innerHTML = `
            ${colGroup}
            <thead>
                <tr>
                    <th>내용</th><th>날짜</th><th>금액</th><th>메모</th><th>제외</th><th>✔</th>
                    ${isEditing ? '<th>관리</th>' : ''} 
                </tr>
            </thead>
            <tbody></tbody>
        `;
        const tbody = table.querySelector('tbody');

        let subTotal = 0;
        // items는 이미 같은 카테고리 내의 목록입니다.
        items.forEach((item, index) => {
            if (!item.excluded) subTotal += (parseInt(item.amount) || 0);
            const tr = document.createElement('tr');
            if (item.excluded) {
                tr.classList.add('row-excluded');
                tr.style.background = '#fff7ed';
            }
            if (item.done) {
                tr.classList.add('row-done');
                tr.style.opacity = '0.6';
                tr.style.background = item.excluded ? '#fffbeb' : '#f9fafb';
            }

            // [수정] 편집 모드일 때 위/아래/삭제 버튼 렌더링
            let actionButtons = '';
            if (isEditing) {
                // 첫 번째 항목은 '위로' 불가, 마지막 항목은 '아래로' 불가 처리 (선택사항이나 UX상 좋음)
                const isFirst = index === 0;
                const isLast = index === items.length - 1;

                actionButtons = `
                <td style="white-space:nowrap;">
                    <div class="move-btn-group">
                        <button class="icon-btn btn-move btn-move-up ${isFirst ? 'disabled' : ''}" data-idx="${item._idx}" ${isFirst ? 'disabled' : ''}>
                            <span class="material-symbols-rounded">arrow_drop_up</span>
                        </button>
                        <button class="icon-btn btn-move btn-move-down ${isLast ? 'disabled' : ''}" data-idx="${item._idx}" ${isLast ? 'disabled' : ''}>
                            <span class="material-symbols-rounded">arrow_drop_down</span>
                        </button>
                        <button class="icon-btn btn-del-item" data-idx="${item._idx}">
                            <span class="material-symbols-rounded" style="color:#ef4444;">close</span>
                        </button>
                    </div>
                </td>`;
            }

            tr.innerHTML = `
                <td><input type="text" value="${item.bank || ''}" data-field="bank" data-idx="${item._idx}" placeholder="내용"></td>
                <td><input type="number" value="${item.date || ''}" placeholder="일" data-field="date" data-idx="${item._idx}"></td>
                <td><input type="text" value="${this.formatNum(item.amount)}" placeholder="0" data-field="amount" data-idx="${item._idx}" class="amount-inp"></td>
                <td><input type="text" value="${item.memo || ''}" placeholder="메모" data-field="memo" data-idx="${item._idx}" class="memo-inp" title="${item.memo || ''}"></td>
                <td><input type="checkbox" ${item.excluded ? 'checked' : ''} data-field="excluded" data-idx="${item._idx}" title="합계에서 제외"></td>
                <td><input type="checkbox" ${item.done ? 'checked' : ''} data-field="done" data-idx="${item._idx}"></td>
                ${actionButtons}
            `;
            tbody.appendChild(tr);
        });

        if (items.length === 0) {
            const tr = document.createElement('tr');
            tr.innerHTML = `<td colspan="${isEditing ? 7 : 6}" style="padding:40px 0; color:#ccc; text-align:center;">항목 없음</td>`;
            tbody.appendChild(tr);
        }

        body.appendChild(table);
        card.appendChild(body);

        const footer = document.createElement('div');
        footer.className = 'card-footer';
        footer.innerHTML = `<span>합계</span><span>${subTotal.toLocaleString()}원</span>`;
        card.appendChild(footer);

        return card;
    }

    renderTools(toolName) {
        const container = this.dom.toolsBody;
        if (toolName === 'calc') {
            container.innerHTML = `
              <div style="display:flex; flex-direction:column; gap:10px;">
                  <input type="text" id="toolCalcExpr" placeholder="수식 (예: 1000+500)" style="text-align:right;">
                  <div style="font-size:1.5rem; font-weight:bold; text-align:right; padding:10px; background:#f9fafb;" id="toolCalcResult">0</div>
                  <div style="display:grid; grid-template-columns:repeat(4,1fr); gap:5px;">
                      ${['7','8','9','/','4','5','6','*','1','2','3','-','0','.','C','='].map(k=>`<button class="btn-secondary" style="height:40px;" data-key="${k}">${k}</button>`).join('')}
                  </div>
              </div>
          `;
        } else {
            container.innerHTML = `<p style="text-align:center; padding:20px; color:#aaa;">${toolName} 도구 준비 중</p>`;
        }
    }

    renderServerFileList(res) {
        const container = document.getElementById('serverFileList');
        container.innerHTML = '';

        if (res.success && res.files && res.files.length > 0) {
            const listHtml = res.files.map(file => `
                <div class="file-item-row" style="display:flex; justify-content:space-between; align-items:center; padding:12px; border-bottom:1px solid #f3f4f6;">
                    <div class="file-info">
                        <div style="font-weight:bold; color:#374151; font-size:0.95rem;">${file.year}년 ${file.month}월</div>
                        <div style="font-size:12px; color:#9ca3af; margin-top:2px;">
                            ${file.time} <span style="margin:0 4px; color:#e5e7eb;">|</span> ${file.size}
                        </div>
                    </div>
                    <div style="display:flex; gap:8px;">
                         <button class="btn-secondary btn-xs btn-load-file" 
                                data-year="${file.year}" 
                                data-month="${file.month}"
                                style="color:var(--primary); border:1px solid #e0e7ff; background:#eef2ff;">
                            불러오기
                        </button>
                        <button class="btn-xs btn-delete-file" 
                                data-year="${file.year}" 
                                data-month="${file.month}"
                                style="background:#fee2e2; color:#dc2626; border:1px solid #fecaca; padding:6px 10px; border-radius:6px; cursor:pointer;">
                            삭제
                        </button>
                    </div>
                </div>
            `).join('');
            container.innerHTML = listHtml;
        } else {
            container.innerHTML = `<div class="empty-msg" style="text-align:center; padding:40px; color:#9ca3af;">저장된 파일이 없습니다.</div>`;
        }
    }

    // [수정된 부분] 백업 목록 렌더링 (파일명 추출 로직 강화)
    renderBackupList(data) {
        const listEl = document.getElementById('backupList');
        listEl.style.padding = '4px';

        if (data.success && data.days.length > 0) {
            listEl.innerHTML = data.days.map(d => {
                const info = data.by_day[d];
                
                // [수정 포인트] file_path가 없으면 download_url에서 파일명 추출
                let filename = '';
                if (info.file_path) {
                    filename = info.file_path.split('/').pop();
                } else if (info.download_url) {
                    filename = info.download_url.split('/').pop();
                }

                return `
                <div class="backup-item-row" style="display:flex; justify-content:space-between; align-items:center; padding:12px 8px; border-bottom:1px solid #f1f3f5;">
                    <div style="display:flex; flex-direction:column; gap:2px;">
                        <span style="font-weight:600; color:#333; font-size:14px;">${d}</span>
                        <span style="font-size:12px; color:#888;">${info.ts ? info.ts.split('-')[1] : '시간정보없음'} 저장본</span>
                    </div>
                    
                    <div style="display:flex; gap:8px; align-items:center;">
                        <button class="btn-xs btn-restore-backup" 
                                data-filename="${filename}"
                                style="background:#fff0f0; color:#e03131; border:1px solid #ffc9c9; padding:6px 12px; border-radius:6px; cursor:pointer; font-weight:600;">
                            복원
                        </button>

                        <a href="${info.download_url}" 
                           download="${filename}" 
                           target="_blank" 
                           style="font-size:13px; color:#4c6ef5; text-decoration:none; padding:6px 8px; cursor:pointer;">
                           다운로드
                        </a>
                    </div>
                </div>`;
            }).join('');
        } else {
            listEl.innerHTML = '<div class="empty-msg" style="padding:30px; text-align:center; color:#adb5bd;">백업 기록이 없습니다.</div>';
        }
    }
}