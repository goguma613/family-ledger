/**
 * app.js
 * 메인 어플리케이션 로직, 이벤트 바인딩, 상태 관리
 */
import { API } from './api.js';
import { LedgerUI } from './ui.js';
import { ToolsManager } from './tools.js'; // [추가] 모듈 임포트

class LedgerApp {
    constructor() {
        this.ui = new LedgerUI();
        this.tools = new ToolsManager(); // [추가] 툴 매니저 초기화
        this.data = [];
        this.sections = {};
        this.currentYear = new Date().getFullYear();
        this.currentMonth = new Date().getMonth() + 1;
        this.isEditing = false;

        this.init();
    }

    async init() {
        await this.loadDateSelectors();
        this.bindEvents();
        this.loadData();
        this.initTools(); // [수정] 도구 초기화 호출
        this.setupAutoBackup();
        this.checkMobileKeyboard();
    }

    // --- 1. Data & Initialization ---

    async loadDateSelectors() {
        try {
            const res = await API.getYears();
            let years = res.years || [new Date().getFullYear()];
            const thisYear = new Date().getFullYear();
            if (!years.includes(thisYear)) {
                years.push(thisYear);
                years.sort((a, b) => b - a);
            }
            this.ui.renderDateSelectors(years, this.currentYear, this.currentMonth);
        } catch (e) {
            this.ui.renderDateSelectors([new Date().getFullYear()], this.currentYear, this.currentMonth);
        }
    }

    async loadData() {
        try {
            const json = await API.loadLedger(this.currentYear, this.currentMonth);
            if (json.success) {
                this.data = json.data || [];
                this.sections = json.sections || {};
                
                if (Object.keys(this.sections).length === 0 && this.data.length > 0) {
                    this.data.forEach(d => {
                        if (!this.sections[d.category]) this.sections[d.category] = '';
                    });
                }
            } else {
                this.data = [];
                this.sections = {};
            }
            this.ui.renderDashboard(this.data, this.sections, this.isEditing);
        } catch (e) {
            this.ui.showToast("데이터 로드 실패");
        }
    }

    async saveData(showToast = true) {
        try {
            const res = await API.saveLedger(this.currentYear, this.currentMonth, this.data, this.sections);
            if (res.success && showToast) this.ui.showToast("저장되었습니다.");
        } catch (e) {
            this.ui.showToast("저장 실패");
        }
    }

    // --- 2. Events Binding ---

    bindEvents() {
        const { cardsContainer } = this.ui.dom;

        // [이벤트 위임] 카드 내부 입력 및 버튼
        cardsContainer.addEventListener('change', e => this.handleInputChange(e));
        cardsContainer.addEventListener('click', e => this.handleCardClick(e));

        // 날짜 이동
        document.getElementById('btnPrevMonth').onclick = () => this.moveMonth(-1);
        document.getElementById('btnNextMonth').onclick = () => this.moveMonth(1);
        document.getElementById('selectYear').onchange = () => this.changeDate();
        document.getElementById('selectMonth').onchange = () => this.changeDate();

        // 상단 버튼
        document.getElementById('btnSave').onclick = () => this.saveData(true);
        const btnEdit = document.getElementById('btnEditMode');
        btnEdit.onclick = () => {
            this.isEditing = !this.isEditing;
            btnEdit.classList.toggle('active', this.isEditing);
            this.ui.renderDashboard(this.data, this.sections, this.isEditing);
            this.saveData(false);
        };

        // 도구 및 메뉴
        document.getElementById('btnToggleTools').onclick = () => this.toggleTools(true);
        document.getElementById('btnCloseTools').onclick = () => this.toggleTools(false);
        document.getElementById('navBackup').onclick = () => this.openModal('modalBackup');
        document.getElementById('navExcel').onclick = () => {
            // [추가] 모달 내부에 현재 월 표시
            document.getElementById('excelTargetMonth').textContent = this.currentMonth;
            this.openModal('modalExcel');
        };

        // 모달 닫기
        document.querySelectorAll('.modal-close, .modal-overlay').forEach(el => {
            el.addEventListener('click', (e) => {
                if (e.target === el) el.closest('.modal-overlay').classList.add('hidden');
            });
        });

        // 사이드바 섹션 추가 버튼
        const btnAddSec = document.getElementById('btnAddSectionSidebar');
        if (btnAddSec) btnAddSec.onclick = () => this.openModal('modalSection');

        // 모달 - 섹션 추가 확인
        document.getElementById('btnAddSectionConfirm').onclick = () => this.addNewSection();

        // 모달 - 탭 전환
        document.querySelectorAll('.modal-tabs .tab-btn').forEach(btn => {
            btn.onclick = () => {
                const targetId = btn.dataset.target;
                const modal = btn.closest('.modal-window');
                modal.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                modal.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
                document.getElementById(targetId).classList.add('active');
            };
        });

        // 사이드바 '다음 달로 복사' 버튼 이벤트
        const btnCopyNext = document.getElementById('btnCopyNextSidebar');
        if(btnCopyNext) {
            btnCopyNext.onclick = async () => {
                let nextM = this.currentMonth + 1;
                let nextY = this.currentYear;
                if(nextM > 12) { nextM = 1; nextY++; }

                if(!confirm(`현재(${this.currentMonth}월)의 모든 카테고리와 내역을\n다음 달(${nextM}월)로 복사하시겠습니까?`)) return;
                
                const dataToCopy = JSON.parse(JSON.stringify(this.data));
                const sectionsToCopy = JSON.parse(JSON.stringify(this.sections));
                
                try {
                    await API.saveLedger(nextY, nextM, dataToCopy, sectionsToCopy);
                    this.ui.showToast(`${nextM}월로 복사되었습니다.`);
                    
                    if(confirm('복사가 완료되었습니다.\n다음 달 페이지로 이동하시겠습니까?')) {
                        this.currentYear = nextY;
                        this.currentMonth = nextM;
                        this.ui.dom.yearSelect.value = nextY;
                        
                        await this.loadDateSelectors(); 
                        this.loadData();
                    }
                } catch(e) {
                    this.ui.showToast("복사 실패: " + e.message);
                }
            };
        }

        // ============================================================
        // [추가된 부분] 서버 파일 관리 이벤트
        // ============================================================
        
        // 1. 파일 목록 새로고침
        const btnRefreshFiles = document.getElementById('btnRefreshFiles');
        if(btnRefreshFiles) {
            btnRefreshFiles.onclick = () => {
                this.loadServerFiles(); 
            };
        }

        // 2. 파일 목록 내 버튼(삭제, 불러오기) 이벤트 위임
        const fileListContainer = document.getElementById('serverFileList');
        if (fileListContainer) {
            fileListContainer.addEventListener('click', async (e) => {
                
                // (A) 삭제 버튼
                const delBtn = e.target.closest('.btn-delete-file');
                if (delBtn) {
                    const y = delBtn.dataset.year;
                    const m = delBtn.dataset.month;
                    
                    if (confirm(`${y}년 ${m}월 데이터를 영구 삭제하시겠습니까?\n(복구 불가)`)) {
                        const res = await API.deleteServerFile(y, m);
                        if (res.success) {
                            this.ui.showToast('삭제되었습니다.');
                            this.loadServerFiles(); // 목록 갱신
                            
                            // 현재 보고 있는 달을 삭제했다면 데이터 초기화
                            if (parseInt(y) === this.currentYear && parseInt(m) === this.currentMonth) {
                                this.loadData(); 
                            }
                        } else {
                            this.ui.showToast('삭제 실패: ' + res.error);
                        }
                    }
                    return;
                }

                // (B) 불러오기 버튼
                const loadBtn = e.target.closest('.btn-load-file');
                if (loadBtn) {
                    const y = parseInt(loadBtn.dataset.year);
                    const m = parseInt(loadBtn.dataset.month);

                    if (confirm(`${y}년 ${m}월 데이터를 불러오시겠습니까?\n(현재 화면이 이동합니다)`)) {
                        this.currentYear = y;
                        this.currentMonth = m;
                        
                        // UI 동기화
                        this.ui.dom.yearSelect.value = y;
                        this.ui.dom.monthSelect.value = m;

                        await this.loadDateSelectors();
                        this.loadData();
                        
                        this.ui.showToast(`${m}월 데이터를 불러왔습니다.`);
                        document.getElementById('modalBackup').classList.add('hidden');
                    }
                }
            });
        }

        this.bindBackupEvents();
    }

    bindBackupEvents() {
        document.getElementById('btnBackupNow').onclick = async () => {
            const res = await API.backupMonth(this.currentYear, this.currentMonth);
            if (res.success) this.ui.showToast('서버 백업 완료');
            else this.ui.showToast('백업 실패: ' + res.error);
            this.loadBackupList();
        };

        document.getElementById('btnBackupAllNow').onclick = async () => {
            this.ui.showToast('전체 백업 중...');
            const res = await API.backupAll();
            if (res.success && res.download_url) window.open(res.download_url);
            else this.ui.showToast('실패');
        };

        document.getElementById('btnDownloadJson').onclick = () => {
            const blob = new Blob([JSON.stringify({ data: this.data, sections: this.sections }, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `backup_${this.currentYear}_${this.currentMonth}.json`;
            a.click();
        };

        document.getElementById('btnExportXlsxReal').onclick = async () => {
            this.exportToExcel();
            document.getElementById('modalExcel').classList.add('hidden');
        };

        // [디버깅 로그가 추가된 복원 로직]
        const backupListEl = document.getElementById('backupList');
        if (backupListEl) {
            // 이벤트 중복 방지: 기존 리스너 초기화 (간단한 방법)
            const newEl = backupListEl.cloneNode(false);
            // backupListEl.parentNode.replaceChild(newEl, backupListEl); 
            // 위 방식은 내부 내용을 날리므로, 그냥 onclick 덮어쓰기 방식을 사용합니다.
            
            backupListEl.onclick = async (e) => {
                const btn = e.target.closest('.btn-restore-backup');
                if (!btn) return;

                console.log('1. 복원 버튼 클릭됨'); // 로그 1
                
                const filename = btn.dataset.filename;
                console.log('2. 파일명 확인:', filename); // 로그 2

                if(!filename) {
                    alert('오류: 파일명을 가져올 수 없습니다.');
                    return;
                }
                
                if (confirm(`⚠️ 복원 하시겠습니까?\n파일: ${filename}`)) {
                    try {
                        console.log('3. 서버에 데이터 요청 시작...');
                        this.ui.showToast('데이터 로드 중...');
                        
                        const res = await API.loadBackupContent(filename);
                        console.log('4. 서버 응답:', res); // 로그 3 (여기서 에러 내용 확인 가능)

                        if (res.success && res.data) {
                            const backupData = res.data;
                            
                            // 데이터 덮어쓰기
                            this.data = backupData.data || [];
                            this.sections = backupData.sections || {};
                            
                            console.log('5. 데이터 적용 완료, 저장 시도');
                            await this.saveData(false);
                            
                            this.ui.renderDashboard(this.data, this.sections, this.isEditing);
                            this.ui.showToast('✅ 복원 성공!');
                            document.getElementById('modalBackup').classList.add('hidden');
                        } else {
                            // PHP에서 에러를 보낸 경우
                            console.error('서버 에러:', res.error);
                            alert('복원 실패: ' + (res.error || '알 수 없는 오류'));
                        }
                    } catch (err) {
                        // 네트워크 오류 등
                        console.error('JS 에러:', err);
                        alert('시스템 오류: ' + err.message);
                    }
                } else {
                    console.log('복원 취소됨');
                }
            };
        }
    }

    // --- 3. Event Handlers Details ---

    handleInputChange(e) {
        const el = e.target;
        const idx = el.dataset.idx;
        const field = el.dataset.field;
        
        if (el.classList.contains('inp-cat')) return;

        if (idx !== undefined && field) {
            const item = this.data[idx];
            if (field === 'amount') {
                const raw = el.value.replace(/[^0-9]/g, '');
                item.amount = raw;
                el.value = this.ui.formatNum(raw);
            } else if (field === 'done') {
                item.done = el.checked;
            } else if (field === 'excluded') {
                // [추가] 계산 제외(합계/소계에서 제외)
                item.excluded = el.checked;
            }
            else if (field === 'date') {
                let val = parseInt(el.value);
                if (val < 1) val = 1; if (val > 31) val = 31;
                item.date = val; el.value = val;
            } else {
                item[field] = el.value;
            }
            this.ui.renderDashboard(this.data, this.sections, this.isEditing);
            this.saveData(false);
        }
    }

    handleCardClick(e) {
        // ... (기존 삭제 버튼 로직) ...
        const delBtn = e.target.closest('.btn-del-item');
        if (delBtn) {
            // ... (기존 삭제 코드 유지) ...
            const idx = parseInt(delBtn.dataset.idx);
            this.data.splice(idx, 1);
            this.ui.renderDashboard(this.data, this.sections, this.isEditing);
            this.saveData(false);
            return;
        }

        // [추가] 순서 변경 (위/아래) 버튼 로직
        const moveBtn = e.target.closest('.btn-move');
        if (moveBtn) {
            const currentIdx = parseInt(moveBtn.dataset.idx); // 전체 데이터에서의 인덱스
            const currentItem = this.data[currentIdx];
            const category = currentItem.category;
            
            // 같은 카테고리를 가진 항목들만 추출하여 순서를 파악
            // (화면에 보이는 순서대로 정렬되어 있다고 가정)
            // 주의: this.data는 섞여 있을 수 있으므로, 현재 화면에 렌더링된 순서(배열 인덱스 순)를 따름
            
            // 1. 해당 카테고리의 모든 아이템의 '전체 인덱스'를 찾음
            const sameCategoryIndices = [];
            this.data.forEach((d, i) => {
                if(d.category === category) sameCategoryIndices.push(i);
            });

            // 2. 현재 아이템이 카테고리 내에서 몇 번째인지 찾음
            const posInCat = sameCategoryIndices.indexOf(currentIdx);
            
            let targetIdx = -1;

            if (moveBtn.classList.contains('btn-move-up')) {
                // 위로 이동: 내 바로 앞의 같은 카테고리 아이템과 교체
                if (posInCat > 0) {
                    targetIdx = sameCategoryIndices[posInCat - 1];
                }
            } else if (moveBtn.classList.contains('btn-move-down')) {
                // 아래로 이동: 내 바로 뒤의 같은 카테고리 아이템과 교체
                if (posInCat < sameCategoryIndices.length - 1) {
                    targetIdx = sameCategoryIndices[posInCat + 1];
                }
            }

            // 3. 교체 실행 (Swap)
            if (targetIdx !== -1) {
                // 배열 구조분해 할당으로 값 교체
                [this.data[currentIdx], this.data[targetIdx]] = [this.data[targetIdx], this.data[currentIdx]];
                
                // 4. 저장 및 렌더링
                this.ui.renderDashboard(this.data, this.sections, this.isEditing);
                this.saveData(false);
            }
            return;
        }

        const delSecBtn = e.target.closest('.btn-del-sec');
        if (delSecBtn) {
            const cat = delSecBtn.dataset.cat;
            if (confirm(`'${cat}' 섹션을 정말 삭제하시겠습니까?`)) {
                delete this.sections[cat];
                this.data = this.data.filter(d => d.category !== cat);
                this.ui.renderDashboard(this.data, this.sections, this.isEditing);
                this.saveData();
            }
            return;
        }

        const addRowBtn = e.target.closest('.btn-add-row');
        if (addRowBtn) {
            const cat = addRowBtn.dataset.cat;
            this.data.push({ category: cat, bank: '', date: '', amount: '', memo: '', done: false, excluded: false });
            this.ui.renderDashboard(this.data, this.sections, this.isEditing);
            return;
        }
    }
    
    updateCategory(oldName, newName) {
        if (!newName || oldName === newName) return;
        if (this.sections[newName]) return alert('중복된 이름');
        this.sections[newName] = this.sections[oldName];
        delete this.sections[oldName];
        this.data.forEach(d => { if (d.category === oldName) d.category = newName; });
        this.ui.renderDashboard(this.data, this.sections, this.isEditing);
        this.saveData();
    }
    
    bindFocusEvents() {
        this.ui.dom.cardsContainer.addEventListener('focusin', e => {
            if(e.target.classList.contains('inp-cat')) {
                e.target.dataset.oldValue = e.target.value;
            }
        });
        this.ui.dom.cardsContainer.addEventListener('change', e => {
            if(e.target.classList.contains('inp-cat')) {
                const oldVal = e.target.dataset.oldValue;
                this.updateCategory(oldVal, e.target.value);
            }
            if(e.target.classList.contains('inp-acc')) {
                 const catInput = e.target.parentElement.querySelector('.inp-cat');
                 const cat = catInput.value; 
                 this.sections[cat] = e.target.value;
                 this.saveData(false);
            }
        });
    }

    // --- 4. Utilities ---

    moveMonth(delta) {
        let m = this.currentMonth + delta;
        let y = this.currentYear;
        if (m > 12) { m = 1; y++; } if (m < 1) { m = 12; y--; }
        this.currentYear = y; this.currentMonth = m;
        this.ui.dom.yearSelect.value = y;
        this.ui.dom.monthSelect.value = m;
        this.loadDateSelectors().then(() => {
             this.ui.dom.yearSelect.value = this.currentYear;
             this.loadData();
        });
    }

    changeDate() {
        this.currentYear = parseInt(this.ui.dom.yearSelect.value);
        this.currentMonth = parseInt(this.ui.dom.monthSelect.value);
        this.loadData();
    }

    addNewSection() {
        const title = document.getElementById('inpNewSectionTitle').value.trim();
        const acc = document.getElementById('inpNewSectionAccount').value.trim();
        if (title) {
            if (this.sections[title]) return alert('이미 존재하는 섹션입니다.');
            this.sections[title] = acc;
            this.ui.renderDashboard(this.data, this.sections, this.isEditing);
            this.saveData();
            document.getElementById('modalSection').classList.add('hidden');
            document.getElementById('inpNewSectionTitle').value = '';
            document.getElementById('inpNewSectionAccount').value = '';
        }
    }

    // --- 5. Tools & Auto Backup & File Manager ---

    initTools() {
        const tabs = document.querySelectorAll('.tools-tabs button');
        const body = document.getElementById('toolsBody');

        // 1. 탭 전환 이벤트
        tabs.forEach(tab => {
            tab.onclick = () => {
                tabs.forEach(t => t.classList.remove('active'));
                tab.classList.add('active');
                
                const toolName = tab.dataset.tool;
                body.innerHTML = this.tools.getToolHtml(toolName);
            };
        });

        // 2. 초기 로드 (계산기)
        body.innerHTML = this.tools.getToolHtml('calc');

        // 3. 도구 내부 클릭 이벤트 위임
        body.addEventListener('click', (e) => {
            // (A) 계산기 버튼
            if (e.target.classList.contains('btn-calc')) {
                const key = e.target.dataset.key;
                if (key) {
                    body.innerHTML = this.tools.handleCalcClick(key);
                }
            }

            // (B) 지출 도우미 버튼 (action)
            if (e.target.classList.contains('btn-helper-action')) {
                const action = e.target.dataset.action;
                if (action) {
                    this.tools.runHelperAction(action);
                }
            }
        });
    }

    toggleTools(show) {
        const p = this.ui.dom.toolsPanel;
        if(show) p.classList.add('open'); else p.classList.remove('open');
    }

    calcInput(key) {
        const inp = document.getElementById('toolCalcExpr');
        const res = document.getElementById('toolCalcResult');
        if(!inp) return;
        
        if (key === 'C') { inp.value = ''; res.textContent = '0'; return; }
        if (key === '=') {
            try { res.textContent = new Function('return ' + inp.value)().toLocaleString(); } catch { res.textContent = 'Error'; }
            return;
        }
        inp.value += key;
    }

    toggleTools(show) {
        const p = this.ui.dom.toolsPanel;
        if (show) p.classList.add('open'); else p.classList.remove('open');
    }

    openModal(id) {
        document.getElementById(id).classList.remove('hidden');
        if (id === 'modalBackup') this.loadBackupList();
    }

    async loadBackupList() {
        try {
            const res = await API.listBackups(this.currentYear, this.currentMonth);
            this.ui.renderBackupList(res);
        } catch(e) {
            this.ui.renderBackupList({success:false});
        }
    }

    // [추가된 메서드] 서버 파일 목록 로드
    async loadServerFiles() {
        const container = document.getElementById('serverFileList');
        container.innerHTML = '<div style="padding:20px; text-align:center; color:#666;">파일 목록 불러오는 중...</div>';
        
        try {
            const res = await API.listServerFiles();
            
            // ui.js의 renderServerFileList 사용 (만약 ui.js 업데이트가 안되었다면 fallback 처리)
            if(this.ui.renderServerFileList) {
                this.ui.renderServerFileList(res);
            } else {
                // UI Fallback (혹시 UI 모듈 업데이트 누락 시)
                if (res.success && res.files && res.files.length > 0) {
                    container.innerHTML = res.files.map(f => `
                        <div class="backup-item-row" style="padding:10px; border-bottom:1px solid #eee; display:flex; justify-content:space-between; align-items:center;">
                            <div style="display:flex; flex-direction:column;">
                                <span style="font-weight:bold;">${f.year}년 ${f.month}월</span>
                                <span style="font-size:11px; color:#888;">${f.time} | ${f.size}</span>
                            </div>
                            <div style="display:flex; gap:6px;">
                                <button class="btn-secondary btn-xs btn-load-file" data-year="${f.year}" data-month="${f.month}" style="color:#2563eb; border:1px solid #bfdbfe;">불러오기</button>
                                <button class="btn-xs btn-delete-file" data-year="${f.year}" data-month="${f.month}" style="background:#fee2e2; color:#dc2626;">삭제</button>
                            </div>
                        </div>
                    `).join('');
                } else {
                    container.innerHTML = '<div class="empty-msg" style="padding:20px; text-align:center;">저장된 파일이 없습니다.</div>';
                }
            }
            this.ui.showToast('파일 목록이 갱신되었습니다.');
        } catch (e) {
            console.error(e);
            container.innerHTML = '<div class="empty-msg">목록 로드 실패</div>';
        }
    }

    async setupAutoBackup() {
        try {
            const res = await API.getSettings();
            if (res.success) {
                const s = res.settings;
                document.getElementById('chkAutoBackupDaily').checked = s.autoBackupDaily;
                document.getElementById('chkAutoCleanupDaily').checked = s.autoCleanupDaily;
                
                const saveSettings = async () => {
                    await API.saveSettings({
                        autoBackupDaily: document.getElementById('chkAutoBackupDaily').checked,
                        autoCleanupDaily: document.getElementById('chkAutoCleanupDaily').checked
                    });
                };
                document.getElementById('chkAutoBackupDaily').onchange = saveSettings;
                document.getElementById('chkAutoCleanupDaily').onchange = saveSettings;

                const today = new Date().toISOString().split('T')[0];

                if (s.autoBackupDaily && s.lastRun.autoBackupAll !== today) {
                    this.ui.showToast("자동 백업 진행 중...");
                    const backupRes = await API.backupAll();
                    if (backupRes.success) {
                        this.ui.showToast("✅ 자동 백업 완료");
                        await API.saveSettings({ lastRun: { ...s.lastRun, autoBackupAll: today } });
                    }
                }

                if (s.autoCleanupDaily && s.lastRun.cleanup !== today) {
                    const cleanRes = await API.cleanupBackups();
                    if (cleanRes.success) {
                        await API.saveSettings({ lastRun: { ...s.lastRun, cleanup: today } });
                        console.log(`정리 완료: ${cleanRes.deleted}개 삭제`);
                    }
                }
            }
        } catch (e) {
            console.error("Auto backup setup failed", e);
        }
    }
    
    // [업그레이드된] 엑셀 내보내기 (섹션 그룹화 + 디자인 강화)
    async exportToExcel() {
        const wb = new ExcelJS.Workbook();
        const sheetName = `${this.currentMonth}월 가계부`;
        const ws = wb.addWorksheet(sheetName);

        // 1. 전체 컬럼 너비 설정 (그룹화하므로 '카테고리' 컬럼은 제거하고 '내용'을 넓힘)
        ws.columns = [
            { key: 'date', width: 12 },    // 날짜
            { key: 'content', width: 40 }, // 내용 (넓게)
            { key: 'amt', width: 18 },     // 금액
            { key: 'status', width: 12 }   // 상태
        ];

        // ---------------------------------------------------------
        // [디자인 1] 메인 타이틀 (1행)
        // ---------------------------------------------------------
        const titleText = `${this.currentYear}년 ${this.currentMonth}월 우리가족 가계부`;
        ws.mergeCells('A1:D1');
        const titleRow = ws.getRow(1);
        titleRow.getCell(1).value = titleText;
        titleRow.font = { name: '맑은 고딕', size: 18, bold: true, color: { argb: 'FF374151' } };
        titleRow.alignment = { vertical: 'middle', horizontal: 'center' };
        titleRow.height = 50;

        // ---------------------------------------------------------
        // [디자인 2] 전체 요약 (총 지출)
        // ---------------------------------------------------------
        let grandTotal = 0;
        this.data.forEach(d => { if(!d.excluded) grandTotal += (parseInt(d.amount) || 0); });

        ws.mergeCells('A2:D2');
        const summaryRow = ws.getRow(2);
        summaryRow.getCell(1).value = `총 지출 합계: ${grandTotal.toLocaleString()}원`;
        summaryRow.font = { name: '맑은 고딕', size: 12, bold: true, color: { argb: 'FFFFFFFF' } }; // 흰색 글씨
        summaryRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF6366F1' } }; // Indigo 배경
        summaryRow.alignment = { vertical: 'middle', horizontal: 'right' }; // 우측 정렬
        summaryRow.height = 30;
        // 여백 주기 (우측 패딩 느낌)
        summaryRow.getCell(1).alignment = { vertical: 'middle', horizontal: 'right', indent: 1 };

        // ---------------------------------------------------------
        // [로직] 데이터 그룹화 (카테고리별 분류)
        // ---------------------------------------------------------
        const groupedData = {};
        // 1. 섹션(카테고리) 목록 순회하며 초기화
        Object.keys(this.sections).forEach(cat => groupedData[cat] = []);
        // 2. 데이터 분류 (섹션 없는 데이터는 '기타'로)
        this.data.forEach(item => {
            const cat = item.category || '기타';
            if (!groupedData[cat]) groupedData[cat] = [];
            groupedData[cat].push(item);
        });

        // ---------------------------------------------------------
        // [디자인 3] 카테고리별 출력 루프
        // ---------------------------------------------------------
        let currentRowIdx = 4; // 4행부터 데이터 시작 (1:타이틀, 2:합계, 3:공백)

        Object.keys(groupedData).forEach(category => {
            const items = groupedData[category];
            if (items.length === 0) return; // 데이터 없으면 스킵

            // 날짜순 정렬
            items.sort((a, b) => (parseInt(a.date) || 0) - (parseInt(b.date) || 0));

            // (A) 섹션 헤더 (카테고리명 + 계좌정보)
            const accountInfo = this.sections[category] || '';
            const sectionRow = ws.getRow(currentRowIdx);
            
            ws.mergeCells(`A${currentRowIdx}:D${currentRowIdx}`);
            sectionRow.getCell(1).value = `📂 ${category}   ${accountInfo ? `(${accountInfo})` : ''}`;
            
            // 섹션 헤더 스타일
            sectionRow.font = { name: '맑은 고딕', size: 12, bold: true, color: { argb: 'FF1F2937' } };
            sectionRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE0E7FF' } }; // 연한 인디고
            sectionRow.alignment = { vertical: 'middle', indent: 1 };
            sectionRow.height = 32;
            
            // 테두리 (상단 굵게)
            sectionRow.getCell(1).border = { top: { style: 'medium', color: { argb: 'FF6366F1' } }, bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } } };
            
            currentRowIdx++;

            // (B) 컬럼 헤더 (섹션마다 반복)
            const headerRow = ws.getRow(currentRowIdx);
            headerRow.values = ['날짜', '내용', '금액', '상태'];
            headerRow.font = { bold: true, color: { argb: 'FF6B7280' }, size: 10 };
            headerRow.alignment = { horizontal: 'center', vertical: 'middle' };
            headerRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF9FAFB' } }; // 아주 연한 회색
            headerRow.getCell(3).alignment = { horizontal: 'right' }; // 금액 헤더 우측 정렬
            currentRowIdx++;

            // (C) 데이터 행 출력
            let subTotal = 0;
            items.forEach(item => {
                const amt = parseInt(item.amount) || 0;
                if (!item.excluded) subTotal += amt;

                const row = ws.getRow(currentRowIdx);
                row.values = [
                    item.date ? `${item.date}일` : '',
                    item.bank,
                    amt,
                    item.excluded ? '제외' : (item.done ? '완료' : '')
                ];

                // 스타일링
                row.font = { name: '맑은 고딕', size: 11, color: { argb: (item.done || item.excluded) ? 'FF9CA3AF' : 'FF374151' }, strike: item.done, italic: item.excluded };
                row.alignment = { vertical: 'middle' };
                row.getCell(1).alignment = { horizontal: 'center' }; // 날짜 가운데
                row.getCell(3).numFmt = '#,##0'; // 금액 포맷
                row.getCell(4).alignment = { horizontal: 'center' }; // 상태 가운데

                // 줄무늬 효과 (짝수행 배경색)
                if (currentRowIdx % 2 === 0) {
                   row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFAFAFA' } };
                }

                currentRowIdx++;
            });

            // (D) 섹션 소계 (Subtotal)
            const subTotalRow = ws.getRow(currentRowIdx);
            subTotalRow.values = ['', '소계', subTotal, ''];
            
            subTotalRow.font = { bold: true, color: { argb: 'FF4B5563' } };
            subTotalRow.getCell(2).alignment = { horizontal: 'right' };
            subTotalRow.getCell(3).numFmt = '#,##0';
            subTotalRow.getCell(3).font = { bold: true, color: { argb: 'FFDC2626' } }; // 빨간색 강조
            subTotalRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF1F2' } }; // 연한 붉은색 배경
            subTotalRow.height = 24;
            
            // 소계 테두리
            const borderStyle = { style: 'thin', color: { argb: 'FFE5E7EB' } };
            ['A','B','C','D'].forEach(col => {
                subTotalRow.getCell(col).border = { top: borderStyle, bottom: borderStyle };
            });

            currentRowIdx += 2; // 섹션 간 간격 (빈 줄 하나 추가)
        });

        // ---------------------------------------------------------
        // [마무리] 전체 테두리 옵션 적용
        // ---------------------------------------------------------
        // 이미 섹션별 디자인이 테두리를 포함하고 있으므로, 
        // 옵션 체크 여부와 상관없이 깔끔한 디자인을 위해 기본 테두리는 유지하되
        // 사용자가 '테두리 없음'을 원할 수도 있으니 옵션 로직을 남겨둡니다.
        
        // (단, 위 디자인은 테두리가 있어야 예쁘므로 강제 적용을 권장합니다.)

        // 5. 파일 저장
        const buffer = await wb.xlsx.writeBuffer();
        const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        
        a.href = url;
        a.download = `${this.currentYear}년_${this.currentMonth}월_우리가족가계부.xlsx`;
        a.click();
        
        this.ui.showToast('엑셀 보고서 생성 완료!');
        document.getElementById('modalExcel').classList.add('hidden');
    }
    
    checkMobileKeyboard() {
        if (/Android|iPhone/i.test(navigator.userAgent)) {
            document.querySelectorAll('input.amount-inp').forEach(inp => {
                inp.setAttribute('inputmode', 'numeric');
            });
        }
    }
}

document.addEventListener('DOMContentLoaded', () => {
    window.app = new LedgerApp();
    window.app.bindFocusEvents();
});