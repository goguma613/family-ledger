// ===============================================
// index.js
// ===============================================

// ==============================
// HTML 요소 참조 (DOM)
// ==============================
const selectYear     = document.getElementById('selectYear');
const selectMonth    = document.getElementById('selectMonth');
const btnLoad        = document.getElementById('btnLoad');
const btnCopyNext    = document.getElementById('btnCopyNext');
const btnToggleEdit  = document.getElementById('btnToggleEdit');
const btnSave        = document.getElementById('btnSave');
const btnAddSection  = document.getElementById('btnAddSection');
const cardsContainer = document.getElementById('cardsContainer');
const countValue     = document.getElementById('countValue');
// index.js 최상단, 다른 DOM 참조 아래에 추가
const totalAmountDiv   = document.getElementById('totalAmount');
const totalAmountValue = document.getElementById('totalAmountValue');
// 백업 완료 후 자동 새탭/다운로드 열기 (기본 비활성화)
const OPEN_AFTER_BACKUP = false;

// index.js 최상단 근처에 유틸 추가
const ToastLimiter = (() => {
  let lastMsg = '', lastAt = 0;
  const GAP = 1500; // ms
  return {
    ok(msg) {
      const now = Date.now();
      if (msg === lastMsg && (now - lastAt) < GAP) return false;
      lastMsg = msg; lastAt = now; return true;
    }
  };
})();

// ==============================
// 이번 달 총금액 계산 및 표시
// ==============================
/**
 * 이번 달 총금액 계산 및 화면 반영 + 섹션별 합계 툴팁 생성
 */
function updateTotalAmount() {
  // (A) 총합계 계산
  const total = ledgerData.reduce((acc, x) => {
    const amt = parseInt(x.amount, 10) || 0;
    return x.excluded ? acc : acc + amt;
  }, 0);
  totalAmountValue.textContent = total.toLocaleString() + '원';

  // (B) 섹션별 합계 맵 생성
  const breakdownMap = ledgerData.reduce((acc, x) => {
    if (!x.excluded) {
      const cat = x.category || '미분류';
      const a   = parseInt(x.amount, 10) || 0;
      acc[cat]  = (acc[cat] || 0) + a;
    }
    return acc;
  }, {});

  // (C) 커스텀 툴팁 요소 생성 또는 가져오기
  let tooltip = totalAmountDiv.querySelector('.tooltip-total');
  if (!tooltip) {
    tooltip = document.createElement('div');
    tooltip.className = 'tooltip-total';
    totalAmountDiv.appendChild(tooltip);
  }

// ✅ 총합 툴팁 내용 안전하게 채우기 (XSS 예방)
//    - 기존: 문자열 join → innerHTML 주입
//    - 변경: DOM 요소를 생성하여 textContent로 넣음
tooltip.innerHTML = ''; // 기존 내용 초기화
Object.entries(breakdownMap).forEach(([cat, amt]) => {
  const row = document.createElement('div');   // 한 줄 컨테이너
  row.className = 'tooltip-item';

  const strong = document.createElement('strong');
  strong.textContent = cat;                    // ← 사용자 입력도 안전하게 처리됨

  const text = document.createTextNode(`: ${amt.toLocaleString()}원`);

  row.appendChild(strong);
  row.appendChild(text);
  tooltip.appendChild(row);
});


}


// 커스텀 확정 모달 요소
const customModal    = document.getElementById('customModal');
const modalMessage   = document.getElementById('modalMessage');
const modalOk        = document.getElementById('modalOk');
const modalCancel    = document.getElementById('modalCancel');

// 섹션 추가 모달 요소
const sectionModal       = document.getElementById('sectionModal');
const sectionTitleInput   = document.getElementById('sectionTitle');
const sectionAccountInput = document.getElementById('sectionAccount');
const sectionOkBtn        = document.getElementById('sectionOk');
const sectionCancelBtn    = document.getElementById('sectionCancel');

// 토스트 알림 요소
const toastEl        = document.getElementById('toast');

// ==============================
// 전역 변수
// ==============================
let currentYear    = new Date().getFullYear();
let currentMonth   = new Date().getMonth() + 1;
let ledgerData     = [];    // [{ category, bank, date, amount, done, markedForDeletion, excluded }, ...]
let backupData     = [];    // 편집 모드 진입 시점 데이터 백업용
let sectionsData   = {};    // { category: account, ... }
let isEditing      = false;
let msnry = null;           // Masonry 인스턴스 저장
let draggedRowIdx = null;   // 드래그된 행의 ledgerData 인덱스

// ==============================
// updateAll: 화면 갱신 + 자동저장 + 총금액 갱신
// ==============================
function updateAll() {
  renderCards();
  updateTotalAmount();    // 이번 달 총금액 업데이트
  if (!isEditing) {
    autoSave();
  }
}

// ==============================
// showConfirm: 커스텀 확정창 (Promise<boolean> 반환)
// ==============================
function showConfirm(message) {
  return new Promise(resolve => {
    modalMessage.textContent = message;
    customModal.classList.remove('hidden');

    function onOk() {
      cleanup();
      resolve(true);
    }
    function onCancel() {
      cleanup();
      resolve(false);
    }
    function cleanup() {
      modalOk.removeEventListener('click', onOk);
      modalCancel.removeEventListener('click', onCancel);
      customModal.classList.add('hidden');
    }

    modalOk.addEventListener('click', onOk);
    modalCancel.addEventListener('click', onCancel);
  });
}

// ==============================
// showToast: 토스트 알림 표시
// ==============================
function showToast(message) {
  if (!ToastLimiter.ok(message)) return;
  toastEl.textContent = message;
  toastEl.classList.remove('hidden');
  toastEl.classList.add('visible');

  // 2초 뒤 사라지도록
  setTimeout(() => {
    toastEl.classList.remove('visible');
    setTimeout(() => {
      toastEl.classList.add('hidden');
    }, 300);
  }, 2000);
}

// ==============================
// 섹션 추가 모달 열기 / 닫기 / 저장
// ==============================
function openSectionModal() {
  sectionTitleInput.value = '';
  sectionAccountInput.value = '';
  sectionModal.classList.remove('hidden');
}

function closeSectionModal() {
  sectionModal.classList.add('hidden');
}

function saveNewSection() {
  const title = sectionTitleInput.value.trim();
  const account = sectionAccountInput.value.trim();

  if (!title) {
    alert('섹션 제목을 입력해 주세요.');
    return;
  }
  if (sectionsData.hasOwnProperty(title)) {
    alert('이미 동일한 섹션이 존재합니다.');
    return;
  }

  // 새로운 섹션 추가
  sectionsData[title] = account;
  updateAll();
  closeSectionModal();
}

// ==============================
// 초기화: 연도/월 드롭다운 채우기
// ==============================
function initYearMonthSelectors() {
  const MIN_YEAR   = 2025;                 // ← 기록의 최소 연도(2025 이전은 제외)
  const startYear  = Math.max(MIN_YEAR, currentYear - 5); // ← 최소연도 보정
  const endYear    = currentYear + 1;      // ← 기존 유지(내년까지)

  // 연도 옵션 생성 (startYear ~ endYear)
  for (let y = startYear; y <= endYear; y++) {
    const opt = document.createElement('option');
    opt.value = y;
    opt.textContent = `${y}년`;
    if (y === currentYear) opt.selected = true; // ← 현재연도 기본 선택(기존 기능 유지)
    selectYear.appendChild(opt);
  }

  // 월 옵션 생성 (1월 ~ 12월)
  for (let m = 1; m <= 12; m++) {
    const opt = document.createElement('option');
    opt.value = m;
    opt.textContent = (m < 10 ? '0' + m : m) + '월';
    if (m === currentMonth) opt.selected = true; // ← 기존 기능 유지
    selectMonth.appendChild(opt);
  }
}


// ==============================
// 금액 입력란(숫자만 허용+쉼표 자동 적용) 헬퍼 함수
// ==============================
function formatNumberWithCommas(numStr) {
  const numeric = numStr.replace(/,/g, '').replace(/[^0-9]/g, '');
  if (!numeric) return '';
  const n = parseInt(numeric, 10);
  if (isNaN(n)) return '';
  return n.toLocaleString();
}

// ✅ textarea 자동 높이 조절 (내용에 맞게 높이를 유연하게 조정)
//    - 줄바꿈이 많아져도 스크롤바 대신 높이가 늘어나게 함
function autoResizeTextarea(el) {
  if (!el) return;
  el.style.height = 'auto';          // 높이 초기화 후
  el.style.overflowY = 'hidden';     // 스크롤 숨김
  const max = 240;                   // 최대 높이(픽셀) — 필요시 조정
  const next = Math.min(el.scrollHeight, max);
  el.style.height = next + 'px';
  // 최대 높이를 넘어가면 자동 스크롤 허용
  if (el.scrollHeight > max) el.style.overflowY = 'auto';
}

// ==============================
// 항목 순서 이동: 버튼식 이동 함수 (위/아래 버튼 클릭 시 호출)
// - idx: ledgerData 배열상의 인덱스
// - direction: 'up' 또는 'down'
// - 같은 카테고리 내에서만 이동
// ==============================
function moveRowByButton(idx, direction) {
  const item = ledgerData[idx];
  const cat = item.category || '미분류';

  // 동일 카테고리 내 인덱스 배열 생성
  const sameCatIndices = ledgerData
    .map((x, i) => ({ cat: x.category || '미분류', i }))
    .filter(x => x.cat === cat)
    .map(x => x.i);

  const posInCat = sameCatIndices.indexOf(idx);
  if (posInCat === -1) return;

  let targetPosInCat;
  if (direction === 'up') {
    targetPosInCat = posInCat - 1;
  } else if (direction === 'down') {
    targetPosInCat = posInCat + 1;
  }
  if (targetPosInCat < 0 || targetPosInCat >= sameCatIndices.length) return;

  const targetIdx = sameCatIndices[targetPosInCat];

  // ledgerData에서 실제 위치 교환
  const temp = ledgerData[idx];
  ledgerData[idx] = ledgerData[targetIdx];
  ledgerData[targetIdx] = temp;

  updateAll();
}

// ✅ 날짜 입력(Number) 변경 시, 해당 월의 말일로 자동 보정 처리
cardsContainer.addEventListener('change', (e) => {
  const el = e.target;
  // 기존 코드에서 날짜 입력에 data-field="date"를 사용하고 있다고 가정
  if (el && el.matches('input[type="number"][data-field="date"]')) {
    const clamped = clampDateValue(el.value);
    if (clamped !== '' && String(clamped) !== String(el.value)) {
      el.value = clamped; // 입력 UI 보정
      // 🔎 ledgerData에도 즉시 반영되도록 기존 바인딩 로직이 있다면 그대로 트리거됨
      // 만약 수동 반영이 필요하면, 해당 입력의 row 인덱스 찾아서 ledgerData 갱신 코드를 여기에 호출
    }
  }
});

// ==============================
// 렌더링: sectionsData 키와 ledgerData 카테고리의 합집합을 순회
// ==============================
function renderCards() {
  cardsContainer.innerHTML = '';  // ← 기존 코드 유지
  const gridSizer = document.createElement('div');
  gridSizer.className = 'grid-sizer';
  cardsContainer.appendChild(gridSizer); // 반드시 카드들보다 먼저 있어야 함

  const groupMap = {}; // ✅ 누락된 그룹 맵 초기화 (필수)
  // 1) ledgerData에 있는 아이템을 카테고리별로 그룹화
  ledgerData.forEach((item, idx) => {
    const cat = item.category || '미분류';
    if (!groupMap[cat]) groupMap[cat] = [];
    groupMap[cat].push({ ...item, __idx: idx }); // ✅ 전개연산자(...item)로 수정
  });

  // 2) sectionsData의 카테고리도 빈 배열로 추가 (그룹화)
  Object.keys(sectionsData).forEach(cat => {
    if (!groupMap[cat]) {
      groupMap[cat] = [];
    }
  });

  // 3) 그룹화된 카테고리별로 카드 생성
  Object.keys(groupMap).forEach(cat => {
    const arr = groupMap[cat];
    const card = document.createElement('div');
    card.className = 'card' + (isEditing ? ' editing' : '');

    // ─── 카드 헤더 ─────────────────────
    const h2 = document.createElement('h2');

    if (isEditing) {
      // 편집 모드: 카테고리명 input
      const categoryInput = document.createElement('input');
      categoryInput.type = 'text';
      categoryInput.value = cat;
      categoryInput.className = 'category-input';
      categoryInput.addEventListener('blur', () => {
        const newCat = categoryInput.value.trim() || '미분류';
        if (newCat === cat) return;
        // ledgerData 및 sectionsData의 키를 변경
        const oldAccount = sectionsData[cat] || '';
        delete sectionsData[cat];
        sectionsData[newCat] = oldAccount;
        ledgerData.forEach(item => {
          if (item.category === cat) item.category = newCat;
        });
        updateAll();
      });
      h2.appendChild(categoryInput);
    } else {
      h2.textContent = cat;
    }

    // 미완료 개수 표시
    const incompleteCount = ledgerData.filter(
      x => !x.done && x.category === cat && !x.markedForDeletion
    ).length;
    const spanStatus = document.createElement('span');
    spanStatus.className = 'status';
    spanStatus.textContent = `미확인: ${incompleteCount}개`;
    h2.appendChild(spanStatus);

    // 편집 모드일 때만 “항목 추가” 버튼
    const btnAddItem = document.createElement('button');
    btnAddItem.textContent = '항목 추가';
    btnAddItem.className = 'btnAddItem';
    btnAddItem.disabled = !isEditing;
    btnAddItem.addEventListener('click', () => {
      btnAddItem.disabled = true;
      ledgerData.push({
        category: cat,
        bank: '',
        date: '',
        amount: '',
        done: false,
        markedForDeletion: false,
        excluded: false,
        memo: ''    // ★ 새로 추가
      });
      updateAll();
      btnAddItem.disabled = false;
    });    
    h2.appendChild(btnAddItem);

    card.appendChild(h2);

    // ─── 계좌 정보 ─────────────────────
    const divAcc = document.createElement('div');
    divAcc.className = 'account-info';
    if (isEditing) {
      const accountInput = document.createElement('input');
      accountInput.type = 'text';
      accountInput.className = 'account-input';
      accountInput.value = sectionsData[cat] || '';
      accountInput.placeholder = '계좌 입력';
      accountInput.addEventListener('change', () => {
        sectionsData[cat] = accountInput.value.trim();
      });
      divAcc.appendChild(accountInput);
    } else {
      if (sectionsData[cat]) {
        divAcc.textContent = `계좌: ${sectionsData[cat]}`;
      } else {
        divAcc.textContent = '';
      }
    }
    card.appendChild(divAcc);

    // ─── 카드 내부 테이블 ─────────────────
    const table = document.createElement('table');

    // 1) 테이블 헤더
    const thead = document.createElement('thead');
    const trHead = document.createElement('tr');
    const headersWithExclude = isEditing
      ? ['은행/항목', '날짜', '금액', '순서 이동', '삭제', '계산 제외', '메모']
      : ['은행/항목', '날짜', '금액', '완료', '계산 제외', '메모'];
    headersWithExclude.forEach(col => {
      const th = document.createElement('th');
      th.textContent = col;
      trHead.appendChild(th);
    });

    thead.appendChild(trHead);
    table.append(thead);

    // 2) 테이블 본문
    const tbody = document.createElement('tbody');
    tbody.dataset.category = cat;

    arr.forEach(itemWithIdx => {
      const idx = itemWithIdx.__idx;
      const item = ledgerData[idx];

      const tr = document.createElement('tr');
      tr.draggable = isEditing;          // 편집 모드일 때만 드래그 허용 (기존 주석 유지)
      tr.dataset.idx = idx;

      // ── drag & drop 이벤트 (기존 유지) ──
      tr.addEventListener('dragstart', e => {
        draggedRowIdx = idx;
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', String(idx));
      });
      tr.addEventListener('dragenter', e => e.preventDefault());
      tr.addEventListener('dragover', e => e.preventDefault());
      tr.addEventListener('drop', e => {
        e.preventDefault();
        const targetIdx = parseInt(tr.dataset.idx, 10);
        if (draggedRowIdx === null) { draggedRowIdx = null; return; }
        if (targetIdx === draggedRowIdx) { draggedRowIdx = null; return; }

        const draggedCat = ledgerData[draggedRowIdx].category || '미분류';
        const targetCat  = ledgerData[targetIdx].category   || '미분류';
        if (draggedCat !== targetCat) { draggedRowIdx = null; return; }

        const sameCatIndices = ledgerData
          .map((x, i) => ({ cat: x.category || '미분류', i }))
          .filter(x => x.cat === draggedCat)
          .map(x => x.i);

        const posDraggedInCat = sameCatIndices.indexOf(draggedRowIdx);
        const posTargetInCat  = sameCatIndices.indexOf(targetIdx);
        if (posDraggedInCat === -1 || posTargetInCat === -1) { draggedRowIdx = null; return; }

        const newOrderInCat = [...sameCatIndices];
        newOrderInCat.splice(posDraggedInCat, 1);

        let insertPos = posTargetInCat;
        if (posDraggedInCat < posTargetInCat) insertPos = posTargetInCat - 1;
        newOrderInCat.splice(insertPos, 0, draggedRowIdx);

        const originalLedger = [...ledgerData];
        newOrderInCat.forEach((origIdx, newPos) => {
          ledgerData[ origIdx ] = originalLedger[ sameCatIndices[newPos] ];
        });

        const draggedElem = cardsContainer.querySelector(`tr[data-idx="${draggedRowIdx}"]`);
        const targetElem  = cardsContainer.querySelector(`tr[data-idx="${targetIdx}"]`);
        if (draggedElem && targetElem && draggedElem !== targetElem) {
          const parentTbody = targetElem.parentNode;
          parentTbody.insertBefore(draggedElem, targetElem);
        }

        draggedRowIdx = null;
        if (!isEditing) autoSave();
      });

      // (a) 은행/항목 열
      const tdBank = document.createElement('td');
      const inputBank = document.createElement('input');
      inputBank.type = 'text';
      inputBank.value = item.bank;
      inputBank.placeholder = '은행명 또는 항목';
      inputBank.disabled = false;  // 항상 수정 가능
      inputBank.addEventListener('change', () => {
        ledgerData[idx].bank = inputBank.value;
        if (!isEditing) autoSave();
      });
      tdBank.appendChild(inputBank);
      tr.appendChild(tdBank);          // ★ 누락 보완: 행에 실제로 추가

      // (b) 날짜 열
      const tdDate = document.createElement('td');
      const inputDate = document.createElement('input');
      inputDate.type = 'number';
      inputDate.setAttribute('data-field', 'date');  // ✅ 클램프 이벤트 대상
      inputDate.value = item.date;
      inputDate.min = 1;
      inputDate.max = 31;
      inputDate.placeholder = '일';
      inputDate.disabled = false;
      inputDate.addEventListener('change', () => {
        ledgerData[idx].date = inputDate.value;
        if (!isEditing) autoSave();
      });
      tdDate.appendChild(inputDate);
      tr.appendChild(tdDate);          // ★ 누락 보완: 행에 실제로 추가

      // (c) 금액 열
      const tdAmt = document.createElement('td');
      const inputAmt = document.createElement('input');
      inputAmt.type = 'text';
      inputAmt.value = formatNumberWithCommas(item.amount);
      inputAmt.placeholder = '0';
      inputAmt.disabled = false;

      // ✅ 추가: IME/모바일에서 숫자 외 입력 차단(키감 보존)
      inputAmt.addEventListener('beforeinput', (e) => {
        if (e.data && /\D/.test(e.data)) e.preventDefault();
      });
      inputAmt.addEventListener('input', () => {
        inputAmt.value = inputAmt.value.replace(/[^0-9]/g, '');
      });
      inputAmt.addEventListener('focus', () => {
        inputAmt.value = item.amount;
      });
      inputAmt.addEventListener('blur', () => {
        const cleaned = inputAmt.value.replace(/,/g, '').replace(/[^0-9]/g, '');
        ledgerData[idx].amount = cleaned;
        inputAmt.value = formatNumberWithCommas(cleaned);
        updateCardSum(item.category);
        updateTotalAmount();
        if (!isEditing) autoSave();
      });
      tdAmt.appendChild(inputAmt);
      tr.appendChild(tdAmt);           // ★ 누락 보완: 행에 실제로 추가

      // 순서 이동 / 삭제 / 완료 열
      if (isEditing) {
        const tdMove = document.createElement('td');
        tdMove.style.whiteSpace = 'nowrap';

        const btnUp = document.createElement('button');
        btnUp.textContent = '↑';
        btnUp.title = '위로 이동';
        btnUp.style.margin = '0 2px';
        btnUp.addEventListener('click', () => moveRowByButton(idx, 'up'));

        const btnDown = document.createElement('button');
        btnDown.textContent = '↓';
        btnDown.title = '아래로 이동';
        btnDown.style.margin = '0 2px';
        btnDown.addEventListener('click', () => moveRowByButton(idx, 'down'));

        tdMove.append(btnUp, btnDown);
        tr.appendChild(tdMove);

        // 삭제 체크박스
        const tdDel = document.createElement('td');
        const chkDel = document.createElement('input');
        chkDel.type = 'checkbox';
        chkDel.className = 'del-checkbox';
        chkDel.checked = !!item.markedForDeletion;
        chkDel.addEventListener('change', () => {
          ledgerData[idx].markedForDeletion = chkDel.checked;
          if (chkDel.checked) tr.classList.add('deleted-row');
          else tr.classList.remove('deleted-row');
        });
        if (item.markedForDeletion) tr.classList.add('deleted-row');
        tdDel.appendChild(chkDel);
        tr.appendChild(tdDel);
      } else {
        // 완료 체크박스
        const tdDone = document.createElement('td');
        const inputDone = document.createElement('input');
        inputDone.type = 'checkbox';
        inputDone.checked = item.done;
        inputDone.disabled = false;
        inputDone.addEventListener('change', () => {
          ledgerData[idx].done = inputDone.checked;
          const totalIncomplete = ledgerData.filter(x => !x.done && !x.markedForDeletion).length;
          countValue.textContent = totalIncomplete;
          autoSave();
        });
        tdDone.appendChild(inputDone);
        tr.appendChild(tdDone);
      }

      // ✨ 계산 제외 체크박스
      const tdExclude = document.createElement('td');
      const chkExclude = document.createElement('input');
      chkExclude.type = 'checkbox';
      chkExclude.checked = !!item.excluded;
      chkExclude.addEventListener('change', () => {
        ledgerData[idx].excluded = chkExclude.checked;
        updateCardSum(cat);
        updateTotalAmount();
        if (!isEditing) autoSave();
      });
      tdExclude.appendChild(chkExclude);
      tr.appendChild(tdExclude);

      // ─── “메모” <td> (자동 높이 + 줄바꿈 유지) ─────────────────
      const tdMemo = document.createElement('td');
      const inputMemo = document.createElement('textarea');

      // ↓ 초기 값/스타일
      inputMemo.value = item.memo || '';
      inputMemo.placeholder = '메모 입력';
      inputMemo.rows = 1;                     // 최소 1줄
      inputMemo.style.width = '100%';
      inputMemo.style.resize = 'vertical';    // 세로로 수동 조절도 가능
      inputMemo.style.overflowY = 'hidden';   // 자동 높이 우선

      // ↓ 최초 렌더 시 현재 내용 기준으로 높이 1회 보정 (※ 아직 DOM 부착 전이라 실제 높이가 덜 나올 수 있음)
      autoResizeTextarea(inputMemo);
      inputMemo.style.overflowY = 'hidden';

      // ✅ 메모 내용이 있을 경우에는 포커스 없이도 높이를 맞춰줌 (DOM 부착 전 1차 보정)
      if (inputMemo.value.trim() !== '') {
        autoResizeTextarea(inputMemo);
      }

      // ↓ 포커스 진입 시에도 한 번 보정
      inputMemo.addEventListener('focus', () => autoResizeTextarea(inputMemo));
      
/* ✅ [추가] 메모 입력 시 ledgerData에 즉시 반영 + (비편집 모드면) 자동저장 */
inputMemo.addEventListener('input', () => {
  ledgerData[idx].memo = inputMemo.value;  // 실시간 반영
  if (!isEditing) autoSave();              // 메모란만 자동저장 동작
});

/* ✅ [추가] 포커스 아웃 시 공백 정리 + (비편집 모드면) 자동저장 */
inputMemo.addEventListener('blur', () => {
  ledgerData[idx].memo = inputMemo.value.trim(); // 트림 후 확정
  if (!isEditing) autoSave();
});

/* ✅ [권장추가] DOM 반영 후 한 프레임 뒤 높이 재보정 (처음에 내용 안 보이는 현상 예방) */
requestAnimationFrame(() => autoResizeTextarea(inputMemo));


      // ↓ 다시 한 번 보정
      autoResizeTextarea(inputMemo);

      tdMemo.appendChild(inputMemo);
      tr.appendChild(tdMemo);  
      tbody.appendChild(tr);
    });

    table.append(tbody);

    // ─── 테이블 합계 행 ─────────────────────
    const tfoot = document.createElement('tfoot');
    const trFoot = document.createElement('tr');
    trFoot.className = 'total-row';

    // "합계" 레이블(좌측)
    const tdLabel = document.createElement('td');
    tdLabel.colSpan = 2;                // ✅ 헤더 첫 2열(은행/항목, 날짜)와 정렬
    tdLabel.textContent = '합계';

    // excluded를 반영한 합계 계산
    const sumForCat = arr.reduce((acc, x) => {
      return x.excluded ? acc : acc + (parseInt(x.amount) || 0);
    }, 0);

    // 합계 값(우측)
    const tdSum = document.createElement('td');
    tdSum.textContent = `${sumForCat.toLocaleString()}원`;

    // ✅ 편집 모드일 때는 열이 하나 더 있음(순서 이동/삭제 열 포함 → 총 7열)
    //    - 읽기 모드: 6열 → 레이블 2 + 합계 4 = 6
    //    - 편집 모드: 7열 → 레이블 2 + 합계 5 = 7
    tdSum.colSpan = isEditing ? 5 : 4;

    trFoot.append(tdLabel, tdSum);
    tfoot.append(trFoot);
    table.append(tfoot);

    card.appendChild(table);
    cardsContainer.appendChild(card);
  });

  // ✅ 메모 textarea 전체 펼침 (렌더링 직후 자동 적용: 포커스 필요 없음)
  //    - 위에서 textarea를 만들 때는 아직 DOM 부착 전이라 scrollHeight가 정확하지 않을 수 있음
  //    - 여기서는 모든 카드가 DOM에 반영된 뒤 한 번 더 autoResizeTextarea를 호출하여 최종 높이를 맞춤
  setTimeout(() => {
    const memoTextareas = cardsContainer.querySelectorAll('td:last-child textarea'); // 마지막 열(메모)만 타깃
    memoTextareas.forEach(el => autoResizeTextarea(el));
  }, 0);

  // 전체 미완료 개수 갱신 (삭제 마킹된 항목 제외)
  const totalIncomplete = ledgerData.filter(x => !x.done && !x.markedForDeletion).length;
  countValue.textContent = totalIncomplete;

  // ─── Masonry 레이아웃 처리 ─────────────────────
  if (isEditing) {
    // 편집 모드인 경우: Masonry 해제
    if (msnry) {
      msnry.destroy();
      msnry = null;
    }
    return;
  }

  // 비편집 모드: Masonry 초기화 또는 레이아웃 갱신
  setTimeout(() => {
    if (msnry) {
      msnry.reloadItems();
      msnry.layout();
    } else {
      msnry = new Masonry(cardsContainer, {
        itemSelector: '.card',
        columnWidth: '.grid-sizer',
        percentPosition: true,
        gutter: 20,
        transitionDuration: '0.3s'
      });
    }
  }, 50);
}


// ✅ 카테고리 카드 합계만 갱신하는 함수 (편집 모드에서도 안전하게 동작)
//    - 기존: h2.textContent.startsWith(cat)로 찾다가 편집모드에서 실패 가능
//    - 변경: tbody[data-category="..."] 기준으로 정확히 카드 요소를 찾음
function updateCardSum(cat) {
  // ── (1) 카테고리별 tbody 찾기
  const tbody = cardsContainer.querySelector(`tbody[data-category="${cat}"]`);
  if (!tbody) return;

  // ── (2) 해당 tbody가 속한 카드(.card) 요소 찾기
  const card = tbody.closest('.card');
  if (!card) return;

  // ── (3) ledgerData 기준으로 카테고리 합계(계산 제외는 빼고) 재계산
  const sumForCat = ledgerData
    .filter(x => x.category === cat)
    .reduce((acc, x) => (x.excluded ? acc : acc + (parseInt(x.amount) || 0)), 0);

  // ── (4) 카드 하단 tfoot 합계 셀만 갱신
  //      첫 번째 셀: '합계' 레이블, 두 번째 셀: 합계 값
  const tdSum = card.querySelector('tfoot .total-row td:nth-child(2)');
  if (tdSum) {
    tdSum.textContent = `${sumForCat.toLocaleString()}원`;
  }
}

// ==============================
// 편집 모드 토글
// ==============================
async function toggleEditMode() {
  if (!isEditing) {
    backupData = JSON.parse(JSON.stringify(ledgerData));
    isEditing = true;
    btnToggleEdit.textContent = '취소';
    renderCards();
  } else {
    const ok = await showConfirm('편집을 취소하고 원래 상태로 되돌리시겠습니까?');
    if (!ok) return;
    ledgerData = JSON.parse(JSON.stringify(backupData));
    isEditing = false;
    btnToggleEdit.textContent = '편집 모드';
    renderCards();
  }
}

// ==============================
// 편집 모드 “저장 및 완료” 클릭
// ==============================
async function applyEditsAndSave() {
  const ok = await showConfirm('편집 모드를 종료하고 변경사항을 저장하시겠습니까?');
  if (!ok) return;

  // markedForDeletion이 true인 항목 제거
  ledgerData = ledgerData.filter(item => !item.markedForDeletion);
  ledgerData.forEach(item => delete item.markedForDeletion);
  isEditing = false;
  btnToggleEdit.textContent = '편집 모드';
  renderCards();
  await saveToServer();
  showToast('변경사항이 저장되었습니다.');
}

// ==============================
// 자동저장 기능 (개선된 버전)
// ==============================
let autoSaveTimer = null;
let isSaving = false;

function autoSave() {
  if (isEditing) return;                // 편집 모드에서는 자동저장 비활성화
  if (autoSaveTimer) clearTimeout(autoSaveTimer);

  // 마지막 변경 후 1.5초가 지나면 saveToServer() 호출
  autoSaveTimer = setTimeout(async () => {
    if (isSaving) return;               // 이미 저장 중이면 중복 방지
    try {
      isSaving = true;
      await saveToServer();
      showToast('자동저장되었습니다.');
    } catch (e) {
      console.error('자동저장 실패:', e);
      showToast('자동저장 실패');
    } finally {
      isSaving = false;
    }
  }, 1500);
}

// ==============================
// 서버에서 로드
// ==============================
function loadFromServer(year, month) {
  ledgerData = [];
  sectionsData = {};
  renderCards();
  updateTotalAmount();  // ★ 초기 렌더링 직후에 총금액 표시 (빈 데이터일 땐 0원)

  btnLoad.disabled = true;
  const params = new URLSearchParams({ year, month });
  fetch(`api/load_ledger.php?${params.toString()}`)
    .then(res => res.json())
    .then(json => {
      if (json.success) {
        // (1) ledgerData 복원: markedForDeletion과 excluded 초기화
        ledgerData = json.data.map(item => ({
          // ← 반드시 ...item 으로 펼쳐주어야, 모든 필드(category, bank, date, amount, done, excluded 등)가 유지됩니다.
          ...item,
          markedForDeletion: false,
          excluded: item.excluded || false
        }));

        // (2) 섹션 정보 복원
        if (json.sections && typeof json.sections === 'object') {
          sectionsData = json.sections;
        } else {
          // 구버전(섹션 필드가 없던 경우): ledgerData에 있는 카테고리로만 빈 계좌 생성
          ledgerData.forEach(item => {
            if (!sectionsData.hasOwnProperty(item.category)) {
              sectionsData[item.category] = '';
            }
          });
        }
      } else {
        ledgerData = [];
        sectionsData = {};
      }
      renderCards();
      updateTotalAmount();  // ★ 서버 데이터 반영 후 총금액 갱신
    })
    .catch(err => {
      console.error('불러오기 실패:', err);
      ledgerData = [];
      sectionsData = {};
      renderCards();
      updateTotalAmount();  // ★ 오류 시에도 총금액 갱신
    })
    .finally(() => {
      btnLoad.disabled = false;
    });
}


// ==============================
// 서버에 저장 (Promise 반환)
// ==============================
function saveToServer(customYear, customMonth) {
  const year  = customYear  || selectYear.value;
  const month = (customMonth || selectMonth.value).padStart(2, '0');

  // payload에 ledgerData(모든 필드 포함)와 sectionsData를 함께 전송
  const payload = {
    year,
    month,
    data: ledgerData,
    sections: sectionsData   // 섹션 정보 전체를 함께 전송
  };

  btnSave.disabled = true;
  return fetch('api/save_ledger.php', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify(payload)
  })
    .then(res => res.json())
    .then(json => {
      if (!json.success) {
        // 서버 응답이 success=false인 경우
        console.error('저장 실패:', json.error);
        showToast(`저장 실패: ${json.error}`);
        return Promise.reject(new Error(json.error));
      } else {
        // 정상 저장
        return json;
      }
    })
    .catch(err => {
      // 네트워크 오류 혹은 위 reject된 경우 모두 여기로
      console.error('저장 중 오류:', err);
      showToast('저장 중 오류가 발생했습니다.');
      return Promise.reject(err);
    })
    .finally(() => {
      btnSave.disabled = false;
    });
}

// ==============================
// “다음 달 복사” 기능
// ==============================
async function copyToNextMonth() {
  const year  = parseInt(selectYear.value, 10);
  const month = parseInt(selectMonth.value, 10);
  let nextYear  = year;
  let nextMonth = month + 1;
  if (nextMonth > 12) {
    nextYear += 1;
    nextMonth = 1;
  }

  btnCopyNext.disabled = true;
  const paramsNext = new URLSearchParams({ year: nextYear, month: String(nextMonth).padStart(2, '0') });
  let proceed = true;
  try {
    const res = await fetch(`api/load_ledger.php?${paramsNext.toString()}`);
    const json = await res.json();
    // 이미 다음 달 데이터가 있으면 덮어쓸지 물어봄
    if (json.success && Array.isArray(json.data) && json.data.length > 0) {
      proceed = await showConfirm('다음 달 데이터가 이미 존재합니다.\n덮어쓰시겠습니까?');
    }
  } catch (e) {
    console.error('다음 달 데이터 조회 실패:', e);
  }

  if (proceed) {
    await saveToServer(nextYear.toString(), String(nextMonth).padStart(2, '0'));
    showToast(`${year}년 ${month}월 데이터를 ${nextYear}년 ${nextMonth}월로 복사했습니다.`);
  }

  btnCopyNext.disabled = false;
}

// ==============================
// 버튼 이벤트 리스너 등록
// ==============================
btnLoad.addEventListener('click', () => {
  const year  = selectYear.value;
  const month = String(selectMonth.value).padStart(2, '0');
  currentYear  = parseInt(year, 10);
  currentMonth = parseInt(month, 10);
  loadFromServer(year, month);
});
btnCopyNext.addEventListener('click', () => {
  copyToNextMonth();
});
btnToggleEdit.addEventListener('click', () => {
  toggleEditMode();
});
btnSave.addEventListener('click', () => {
  if (isEditing) {
    applyEditsAndSave();
  } else {
    saveToServer()
      .then(() => {
        showToast('데이터가 저장되었습니다.');
      })
      .catch(() => {
        // saveToServer() 자체에서 이미 showToast를 호출하므로 별도 처리 필요 없지만,
        // 추가로 다른 로직이 필요하면 이곳에 작성 가능
      });
  }
});

// 섹션 추가 모달 오픈/클로즈 및 저장 핸들러
btnAddSection.addEventListener('click', openSectionModal);
sectionCancelBtn.addEventListener('click', closeSectionModal);
sectionOkBtn.addEventListener('click', saveNewSection);

// ==============================
// 페이지 로드 후 초기화 및 이벤트 등록
// ==============================
window.addEventListener('DOMContentLoaded', () => {
  // 연·월 드롭다운 초기화
  initYearMonthSelectors();

  // 현재 연·월 데이터 즉시 로드
  loadFromServer(
    currentYear.toString(),
    String(currentMonth).padStart(2, '0')
  );

  // 연도 변경 시 자동 로드
  selectYear.addEventListener('change', () => {
    const year  = parseInt(selectYear.value, 10);
    const month = parseInt(selectMonth.value, 10);
    currentYear  = year;
    currentMonth = month;
    loadFromServer(
      year.toString(),
      String(month).padStart(2, '0')
    );
  });

  // 월 변경 시 자동 로드
  selectMonth.addEventListener('change', () => {
    const year  = parseInt(selectYear.value, 10);
    const month = parseInt(selectMonth.value, 10);
    currentYear  = year;
    currentMonth = month;
    loadFromServer(
      year.toString(),
      String(month).padStart(2, '0')
    );
  });
});

// ——— 스크롤 컨트롤 버튼 ———
// (1) 요소 참조
const btnScrollTop    = document.getElementById('btnScrollTop');
const btnScrollBottom = document.getElementById('btnScrollBottom');

// (2) 초기 표시 설정
btnScrollTop.style.display    = 'none';  // 맨 위에선 위로 버튼 숨김
btnScrollBottom.style.display = 'flex';  // 맨 위에선 아래로 버튼 보임

// (3) 스크롤 시 토글 (맨 위일 때만 “아래로” 버튼, 그 외엔 “위로” 버튼)
window.addEventListener('scroll', () => {
  if (window.scrollY === 0) {
    btnScrollTop.style.display    = 'none';
    btnScrollBottom.style.display = 'flex';
  } else {
    btnScrollTop.style.display    = 'flex';
    btnScrollBottom.style.display = 'none';
  }
});

// (4) 클릭 시 부드러운 이동
btnScrollTop.addEventListener('click', () => {
  window.scrollTo({ top: 0, behavior: 'smooth' });
});
btnScrollBottom.addEventListener('click', () => {
  window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'smooth' });
});

// ✅ 해당 연/월의 말일(일수) 계산 함수 (month는 1~12)
function getDaysInMonth(year, month) {
  // JS Date는 month가 0(1월)~11(12월) 이므로 보정
  return new Date(year, month, 0).getDate();
}

// ✅ 현재 화면에서 선택된 연/월을 최대한 유연하게 찾아오는 함수
function getActiveYearMonth() {

  // (교체 후) ✅ 실제 드롭다운 ID 추가
  const yearEl  = document.querySelector('#selectYear, #year, #dashYear, select[name="year"], [data-role="year"]');
  const monthEl = document.querySelector('#selectMonth, #month, #dashMonth, select[name="month"], [data-role="month"]');

  // 연도/월 파싱 (없으면 오늘 날짜 기반으로 폴백)
  const now = new Date();
  const year = yearEl ? parseInt((yearEl.value || yearEl.textContent || now.getFullYear()), 10) : now.getFullYear();

  // month 문자열이 '07' 같은 형식일 수도 있으므로 parseInt
  const monthStr = monthEl ? (monthEl.value || monthEl.textContent) : String(now.getMonth() + 1);
  const month = parseInt(monthStr, 10); // 1~12 기대

  // 안전 장치: 잘못된 값이면 현재 월로 폴백
  const safeMonth = (month >= 1 && month <= 12) ? month : (now.getMonth() + 1);

  return { year, month: safeMonth };
}

// ─────────────────────────────────────────
// ✅ 엑셀(xlsx) 보고용 (경고 없음) - ExcelJS 사용
//     - 테두리/섹션 옵션 재사용 (#optExcelBorders / #optExcelSection)
// ─────────────────────────────────────────
async function exportCurrentXlsxReport() {
  if (!window.ExcelJS) {
    alert('엑셀JS가 로드되지 않았습니다. 잠시 후 다시 시도해 주세요.');
    return;
  }
  const bordersEl = document.getElementById('optExcelBorders');
  const sectionEl = document.getElementById('optExcelSection');
  const borders = bordersEl ? !!bordersEl.checked : true;
  const section = sectionEl ? !!sectionEl.checked : true;

  const { year, month } = (typeof getActiveYearMonth === 'function')
    ? getActiveYearMonth()
    : (() => { const n = new Date(); return { year: n.getFullYear(), month: n.getMonth() + 1 }; })();
  const mm = String(month).padStart(2, '0');
  const fname = `가계부_보고용_${year}-${mm}.xlsx`;

  const ExcelJS = window.ExcelJS;
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('보고서', { properties: { defaultColWidth: 14 } });

  // 열 너비/헤더
  const head = ['카테고리','항목','일','금액','상태','계산제외','메모','반영금액'];
  ws.columns = [
    { header: head[0], key:'cat', width: 18 },
    { header: head[1], key:'bank', width: 22 },
    { header: head[2], key:'date', width: 8 },
    { header: head[3], key:'amount', width: 14 },
    { header: head[4], key:'done', width: 10 },
    { header: head[5], key:'excluded', width: 12 },
    { header: head[6], key:'memo', width: 40 },
    { header: head[7], key:'applied', width: 14 },
  ];
  // 헤더 스타일
  ws.getRow(1).font = { bold: true };
  ws.getRow(1).fill = { type:'pattern', pattern:'solid', fgColor:{argb:'FFF2F4F8'} };

  // 그룹 데이터
  const groups = (function group() {
    const map = new Map();
    (ledgerData || []).forEach(x => {
      if (x.markedForDeletion) return;
      const cat = x.category || '미분류';
      if (!map.has(cat)) map.set(cat, []);
      map.get(cat).push(x);
    });
    return Array.from(map.entries()).sort((a,b)=>a[0].localeCompare(b[0]));
  })();

  let r = 2; // 현재 행 index
  let grandAmount = 0, grandApplied = 0;

  // 공용 헬퍼: 행 범위에 테두리 적용
  const thin = {style:'thin', color:{argb:'FF999999'}};
  function applyBorders(row, fromCol=1, toCol=8) {
    if (!borders) return;
    for (let c=fromCol; c<=toCol; c++) {
      const cell = ws.getRow(row).getCell(c);
      cell.border = { top: thin, left: thin, right: thin, bottom: thin };
    }
  }

  groups.forEach(([cat, arr]) => {
    // 섹션 헤더
    if (section) {
      const row = ws.getRow(r);
      row.getCell(1).value = cat;
      for (let c=2; c<=8; c++) row.getCell(c).value = '';
      row.font = { bold:true };
      row.fill = { type:'pattern', pattern:'solid', fgColor:{argb:'FFEEF1FF'} };
      if (borders) {
        // 굵은 상단 보더 느낌: 위쪽만 두껍게
        for (let c=1; c<=8; c++) {
          row.getCell(c).border = { top:{style:'medium', color:{argb:'FF4F46E5'}}, left:thin, right:thin, bottom:thin };
        }
      }
      r++;
    }

    // 정렬: 일 → 항목
    const sorted = arr.slice().sort((a,b)=>{
      const da = (parseInt(a.date,10)||0)-(parseInt(b.date,10)||0);
      if (da!==0) return da;
      return (a.bank||'').localeCompare(b.bank||'');
    });

    let subAmount = 0, subApplied = 0;

    // 데이터 행
    sorted.forEach(x=>{
      const amount  = parseInt(x.amount,10) || 0;
      const applied = x.excluded ? 0 : amount;
      subAmount  += amount;
      subApplied += applied;

      const row = ws.getRow(r);
      row.getCell(1).value = cat;
      row.getCell(2).value = x.bank || '';
      row.getCell(3).value = x.date ? String(x.date) : '미지정';
      row.getCell(4).value = amount;
      row.getCell(5).value = x.done ? '확인' : '미확인';
      row.getCell(6).value = x.excluded ? '제외' : '포함';
      row.getCell(7).value = x.memo || '';
      row.getCell(8).value = applied;

      // 금액 서식
      row.getCell(4).numFmt = '#,##0"원"';
      row.getCell(8).numFmt = '#,##0"원"';
      // 정렬
      row.getCell(3).alignment = { horizontal:'center' };
      row.getCell(4).alignment = { horizontal:'right'  };
      row.getCell(8).alignment = { horizontal:'right'  };

      applyBorders(r);
      r++;
    });

    // 소계 행
    const sub = ws.getRow(r);
    sub.getCell(1).value = cat;
    sub.getCell(2).value = '[소계]';
    sub.getCell(4).value = subAmount;
    sub.getCell(8).value = subApplied;
    sub.font = { bold:true };
    sub.fill = { type:'pattern', pattern:'solid', fgColor:{argb:'FFF9FBFF'} };
    sub.getCell(4).numFmt = '#,##0"원"';
    sub.getCell(8).numFmt = '#,##0"원"';
    sub.getCell(4).alignment = { horizontal:'right' };
    sub.getCell(8).alignment = { horizontal:'right' };
    applyBorders(r);
    r++;

    grandAmount  += subAmount;
    grandApplied += subApplied;
  });

  // 총계 행
  const g = ws.getRow(r);
  g.getCell(2).value = '[총계]';
  g.getCell(4).value = grandAmount;
  g.getCell(8).value = grandApplied;
  g.font = { bold:true };
  g.fill = { type:'pattern', pattern:'solid', fgColor:{argb:'FFFFF7D6'} };
  g.getCell(4).numFmt = '#,##0"원"';
  g.getCell(8).numFmt = '#,##0"원"';
  g.getCell(4).alignment = { horizontal:'right' };
  g.getCell(8).alignment = { horizontal:'right' };
  if (borders) {
    // 총계 위쪽에 굵은 보더
    for (let c=1; c<=8; c++) {
      g.getCell(c).border = { top:{style:'medium', color:{argb:'FFB38F00'}}, left:thin, right:thin, bottom:thin };
    }
  }

  // 파일로 저장
  const buf = await wb.xlsx.writeBuffer();
  const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href = url; a.download = fname;
  document.body.appendChild(a); a.click(); a.remove();
  URL.revokeObjectURL(url);
  console.log(`[XLSX] 내보내기 완료 → ${fname}`);
}

// 버튼 바인딩 (없으면 무시)
(function bindXlsxButton(){
  const btn = document.getElementById('btnExportXlsxReport');
  if (!btn) return;
  btn.addEventListener('click', exportCurrentXlsxReport);
})();

// ✅ 숫자(일) 입력을 해당 월 말일 기준으로 자동 클램프하는 함수
function clampDateValue(rawVal) {
  const v = parseInt(rawVal, 10);
  if (isNaN(v)) return ''; // 공백 또는 무효값은 그대로 반환(기존 입력 흐름 유지)

  const { year, month } = getActiveYearMonth();
  const lastDay = getDaysInMonth(year, month);
  // 1 미만은 1, 말일 초과는 말일로 보정
  return Math.min(Math.max(v, 1), lastDay);
}

/* =========================================================
 * ★ 추가/교체: 백업 드롭다운 전용 스크립트 (완성본)
 *  - 기존 백업 함수(서버 백업/JSON 다운로드 등)는 그대로 사용
 *  - 드롭다운 UI 동작(열기/닫기/포커스/바깥클릭/ESC)과
 *    '백업 날짜 보기' → 메뉴 닫고 모달만 열기 를 이 블록에서 일괄 처리
 * ========================================================= */
/* 드롭다운 열기/닫기 (중복 이벤트 정리판) */
(function initBackupDropdown() {
  const toggleBtn = document.getElementById('btnBackupMenu');
  const menu = document.getElementById('backupMenu');
  if (!toggleBtn || !menu) return;

  const closeMenu = () => {
    menu.classList.remove('open');
    toggleBtn.setAttribute('aria-expanded', 'false');
  };
  const openMenu = () => {
    menu.classList.add('open');
    toggleBtn.setAttribute('aria-expanded', 'true');
    const first = menu.querySelector('[role="menuitem"], button, input, a');
    if (first) first.focus({ preventScroll: true });
  };

  toggleBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    menu.classList.contains('open') ? closeMenu() : openMenu();
  });

  // 바깥 클릭 닫힘(1회 등록)
  document.addEventListener('click', (e) => {
    if (!menu.classList.contains('open')) return;
    if (!menu.contains(e.target) && e.target !== toggleBtn) closeMenu();
  });

  // ESC 닫힘(1회 등록)
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && menu.classList.contains('open')) closeMenu();
  });

  // 메뉴 항목 클릭 시 닫히게
  menu.addEventListener('click', (e) => {
    if (e.target.closest('.backup-item')) closeMenu();
  });
})();


/* =========================================================
 * 백업 기능 (무료호스팅 친화형)
 *  - ① JSON 내려받기(클라이언트)
 *  - ② 서버 스냅샷 백업(PHP로 파일 복제)
 * ========================================================= */

/* ✅ 유틸: 타임스탬프 포맷(YYYYMMDD-HHMMSS) */
function _formatTs() {
  const d = new Date();
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth()+1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

/* ✅ ① JSON 내려받기(클라이언트 전용)
   - 서버 권한/설정과 무관하게 즉시 백업 파일을 내려받을 수 있음
   - 현재 화면의 연/월, ledgerData, sectionsData를 그대로 포함 */
function downloadJsonBackup() {
  try {
    const { year, month } = (typeof getActiveYearMonth === 'function')
      ? getActiveYearMonth()
      : (() => { const n = new Date(); return { year: n.getFullYear(), month: n.getMonth()+1 }; })();

    const payload = {
      // ← 형식 버전(나중에 스키마 변경 시 참고용)
      version: 1,
      exportedAt: new Date().toISOString(),
      year: String(year),
      month: String(month).padStart(2, '0'),
      data: ledgerData,      // ← 현재 메모/제외여부 등 전체 상태 포함
      sections: sectionsData // ← 섹션(계좌) 정보 포함
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `ledger_backup_${year}-${String(month).padStart(2,'0')}_${_formatTs()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(a.href);

    showToast('백업 JSON이 내려받기 되었습니다.');
  } catch (e) {
    console.error('[백업] JSON 내려받기 오류:', e);
    showToast('백업 JSON 생성 중 오류가 발생했습니다.');
  }
}

/* ✅ ② 서버 스냅샷 백업
   - 서버에 저장된 원본 파일을 /backups/YYYY/ 에 타임스탬프 이름으로 안전 복제
   - PHP에서 파일 잠금(flock)으로 충돌 위험 최소화
   - 성공 시 download_url이 오면 자동으로 새 탭에서 열어줌(선택 사항) */
async function backupOnServer() {
  try {
    const { year, month } = (typeof getActiveYearMonth === 'function')
      ? getActiveYearMonth()
      : (() => { const n = new Date(); return { year: n.getFullYear(), month: n.getMonth()+1 }; })();

    const body = {
      year: String(year),
      month: String(month).padStart(2, '0')
    };

    const res = await fetch('api/backup_ledger.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify(body)
    });

    const json = await res.json().catch(() => ({}));
    // 교체용: backupAllOnServer() 성공 시 처리 부분
    if (!json || !json.success) {
      console.error('[전체 백업] 실패:', json);
      showToast(`전체 백업 실패: ${json && json.error ? json.error : '응답 오류'}`);
      return;
    }

    // ✅ 자동 다운로드 제거: 성공 토스트만
    showToast('전체 백업이 완료되었습니다. (다운로드는 메뉴에서 직접 진행하세요)');

    // 만약 최근 백업 경로를 표시하고 싶다면(선택):
    // if (json.web_path) console.log('최근 백업 경로:', json.web_path);

    showToast('서버 백업이 완료되었습니다.');
    // 서버가 다운로드 경로를 넘겨준 경우, 새 탭으로 열어 확인/다운로드 가능
    if (OPEN_AFTER_BACKUP && json.download_url) {
      const a = document.createElement('a');
      a.href = json.download_url;
      a.target = '_blank';
      document.body.appendChild(a);
      a.click();
      a.remove();
    }    
  } catch (e) {
    console.error('[백업] 서버 백업 중 오류:', e);
    showToast('서버 백업 중 오류가 발생했습니다.');
  }
}

/* ✅ 버튼 이벤트 바인딩(있을 때만) */
(function bindBackupButtons(){
  const btnJson = document.getElementById('btnDownloadBackup');
  const btnSrv  = document.getElementById('btnBackupNow');
  if (btnJson) btnJson.addEventListener('click', downloadJsonBackup);
  if (btnSrv)  btnSrv.addEventListener('click', backupOnServer);
})();

/* =========================================================
 * [추가] 자동백업(하루 1회) 토글 + 자정 감지 + 최초 진입 백업
 *  - 로컬스토리지 키:
 *      autoBackupDaily ('1'|'0'), autoBackupLastDay ('YYYY-MM-DD')
 * ========================================================= */
(function autoBackupDailyInit(){
  const chk = document.getElementById('chkAutoBackupDaily');
  if (!chk) return;

  const KEY_ENABLED = 'autoBackupDaily';
  const KEY_LASTDAY = 'autoBackupLastDay';
  const todayStr = () => {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth()+1).padStart(2,'0');
    const da = String(d.getDate()).padStart(2,'0');
    return `${y}-${m}-${da}`;
  };

  async function tryDailyBackup(reason) {
    if (autoBackupDailyInit._busy) return; // 동시 중복 방지
    autoBackupDailyInit._busy = true;
    try {
      if (localStorage.getItem(KEY_ENABLED) === '1') {
        const t = todayStr();
        const last = localStorage.getItem(KEY_LASTDAY);
        if (last !== t) {
          await backupOnServer();                 // ★ 서버 스냅샷 백업 호출(기존 함수)
          localStorage.setItem(KEY_LASTDAY, t);
          console.log('[AutoBackup]', reason, '→', t);
        }
      }
    } finally {
      autoBackupDailyInit._busy = false;
    }
  }

  // 체크박스 초기 상태 동기화
  chk.checked = (localStorage.getItem(KEY_ENABLED) === '1');
  chk.addEventListener('change', () => {
    localStorage.setItem(KEY_ENABLED, chk.checked ? '1' : '0');
    showToast(chk.checked ? '자동백업(하루 1회) 켜짐' : '자동백업 꺼짐');
    if (chk.checked) tryDailyBackup('toggle-on');
  });

  // 페이지 진입 후 5초 뒤 1회 시도(서버 부하 방지)
  setTimeout(() => tryDailyBackup('onload'), 5000);
  // 자정 경과 감지(10분마다 확인)
  setInterval(() => tryDailyBackup('interval'), 10 * 60 * 1000);
})();

/* =========================================================
 * [추가] 백업 '날짜만' 보기 UI
 *  - 같은 날의 여러 스냅샷이 있어도 '날짜(YYYY-MM-DD)'만 표기
 *  - 각 날짜는 '최신 백업 파일'의 다운로드/복구 버튼을 제공
 * ========================================================= */
// ★ 기존 openBackupDaysModal를 아래 구현으로 교체 (기능 동일+에러 내성 강화)
async function openBackupDaysModal(){
  const modal = document.getElementById('backupDaysModal');
  const listEl = document.getElementById('backupDaysList');
  const closeBtn = document.getElementById('backupDaysClose');
  if (!modal || !listEl || !closeBtn) return;

  listEl.textContent = '로딩 중...';

  const { year, month } = (typeof getActiveYearMonth === 'function')
    ? getActiveYearMonth()
    : (() => { const n=new Date(); return {year:n.getFullYear(), month:n.getMonth()+1}; })();
  const y = String(year);
  const m = String(month).padStart(2,'0');

  // 한국어 주석: 안전한 fetch(JSON) 함수
  async function fetchJsonWithFallback(){
    try {
      const r1 = await fetch('api/list_backups.php', {
        method:'POST',
        headers:{'Content-Type':'application/json; charset=utf-8'},
        body: JSON.stringify({ year:y, month:m }),
        cache:'no-store'
      });
      const t1 = await r1.text();
      try { return JSON.parse(t1); } catch (e) {
        console.warn('[list_backups POST 응답 본문]', t1);
        // 폴백: GET
        const qs = new URLSearchParams({ year:y, month:m }).toString();
        const r2 = await fetch(`api/list_backups.php?${qs}`, { cache:'no-store' });
        const t2 = await r2.text();
        try { return JSON.parse(t2); } catch (e2) {
          console.warn('[list_backups GET 응답 본문]', t2);
          return null;
        }
      }
    } catch (err) {
      console.error('[list_backups 네트워크 오류]', err);
      // 폴백: GET 시도
      try {
        const qs = new URLSearchParams({ year:y, month:m }).toString();
        const r2 = await fetch(`api/list_backups.php?${qs}`, { cache:'no-store' });
        return await r2.json();
      } catch (err2) {
        console.error('[list_backups GET 네트워크 오류]', err2);
        return null;
      }
    }
  }

  try {
    const json = await fetchJsonWithFallback();
    if (!json || !json.success) {
      listEl.textContent = (json && json.error) ? json.error : '백업 목록을 가져오지 못했습니다.';
    } else {
      listEl.innerHTML = '';
      const days = json.days || [];
      if (days.length === 0) {
        listEl.textContent = '표시할 백업 날짜가 없습니다.';
      } else {
        days.forEach(day => {
          const row = document.createElement('div');
          row.className = 'day-row';

          const left = document.createElement('span');
          left.textContent = day; // YYYY-MM-DD

          const right = document.createElement('div');
          const meta = (json.by_day && json.by_day[day]) ? json.by_day[day] : null;

          const a = document.createElement('a');
          a.className = 'btn-link';
          a.textContent = '다운로드';
          a.href = meta ? meta.download_url : '#';
          a.target = '_blank';

          const btnR = document.createElement('button');
          btnR.textContent = '이 날짜로 복구';
          btnR.addEventListener('click', async () => {
            if (!confirm(`${day} 백업으로 복구하시겠습니까?\n현재 파일은 백업 후 덮어씁니다.`)) return;
            const r = await fetch('api/restore_ledger.php', {
              method:'POST',
              headers:{'Content-Type':'application/json; charset=utf-8'},
              body: JSON.stringify({ year:y, month:m, day })
            });
            const jrText = await r.text();
            let jr = null;
            try { jr = JSON.parse(jrText); } catch(e){ console.warn('[restore 응답 본문]', jrText); }
            if (jr && jr.success) {
              showToast('복구 완료되었습니다.');
              // ★ 복구 후 현재 월 데이터 다시 로드
              if (typeof loadFromServer === 'function') loadFromServer(y, m);
            } else {
              showToast(`복구 실패: ${jr && jr.error ? jr.error : '응답 오류'}`);
            }
          });

          right.appendChild(a);
          right.appendChild(btnR);
          row.appendChild(left);
          row.appendChild(right);
          listEl.appendChild(row);
        });
      }
    }
  } catch (e) {
    console.error('list_backups 처리 중 오류:', e);
    listEl.textContent = '백업 목록 요청 중 오류가 발생했습니다.';
  }

  modal.classList.remove('hidden');
  closeBtn.onclick = () => modal.classList.add('hidden');
}


// 버튼 바인딩(있을 때만)
(function bindBackupDaysButton(){
  const btn = document.getElementById('btnShowBackupDays');
  if (btn) btn.addEventListener('click', openBackupDaysModal);
})();

/* =========================================================
 * [추가] 전체 자료 서버 백업(모든 JSON 파일) — ZIP 우선, 폴더 복제 폴백
 *  - 무료호스팅에서 zip 확장 미지원 시 자동으로 폴더 복제 방식으로 백업
 *  - 성공 시 다운로드 링크(또는 폴더 경로)를 새 탭으로 열어 확인 가능
 * ========================================================= */
async function backupAllOnServer() {
  try {
    const res = await fetch('api/backup_all.php', { method: 'POST' });
    const json = await res.json().catch(() => ({}));
    if (!json || !json.success) {
      console.error('[전체 백업] 실패:', json);
      showToast(`전체 백업 실패: ${json && json.error ? json.error : '응답 오류'}`);
      return;
    }
    showToast('전체 백업이 완료되었습니다.');
    // ZIP 생성 시
    if (OPEN_AFTER_BACKUP && json.download_url) {
      const a = document.createElement('a');
      a.href = json.download_url;
      a.target = '_blank';
      document.body.appendChild(a); a.click(); a.remove();
    } else if (OPEN_AFTER_BACKUP && json.web_path) {
      window.open(json.web_path, '_blank');
    }    
  } catch (e) {
    console.error('[전체 백업] 오류:', e);
    showToast('전체 백업 중 오류가 발생했습니다.');
  }
}

/* =========================================================
 * [추가] '자동백업(하루 1회)' 토글이 ON일 때, '전체 자료'도 하루 1회 자동 백업
 *  - 기존 autoBackupDailyInit는 '현재 월 1개 파일'만 스냅샷 → 유지
 *  - 이 추가 스케줄러는 같은 조건에서 '전체 자료' ZIP 스냅샷을 1일 1회 추가로 수행
 *  - 로컬스토리지 키: autoBackupAllLastDay (YYYY-MM-DD)
 * ========================================================= */
(function autoBackupAllDailyInit(){
  const KEY_ENABLED    = 'autoBackupDaily';      // 기존 토글과 동일 키 사용
  const KEY_LASTDAYALL = 'autoBackupAllLastDay'; // 전체 백업 마지막 실행일
  const todayStr = () => {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth()+1).padStart(2,'0');
    const day = String(d.getDate()).padStart(2,'0');
    return `${y}-${m}-${day}`;
  };

  async function tryDailyFull(reason) {
    if (autoBackupAllDailyInit._busy) return;  // 동시 중복 방지
    autoBackupAllDailyInit._busy = true;
    try {
      if (localStorage.getItem(KEY_ENABLED) === '1') {
        const t = todayStr();
        const last = localStorage.getItem(KEY_LASTDAYALL);
        if (last !== t) {
          await backupAllOnServer();                // ★ 전체 자료 ZIP(또는 폴더) 스냅샷
          localStorage.setItem(KEY_LASTDAYALL, t);
          console.log('[AutoBackupAll]', reason, '→', t);
        }
      }
    } finally {
      autoBackupAllDailyInit._busy = false;
    }
  }

  // 페이지 진입 후 7초 뒤 1회 시도(서버 부하 완화)
  setTimeout(() => tryDailyFull('onload'), 7000);
  // 자정 경과 감지(10분 간격 확인)
  setInterval(() => tryDailyFull('interval'), 10 * 60 * 1000);
})();

/* =========================================================
 * [선택 추가] 수동 '전체 서버 백업' 버튼이 있다면 바인딩
 *  - index.html 드롭다운에 <button id="btnBackupAllNow">전체 서버 백업</button>
 *    를 추가해두면, 여기서 자동으로 연결됨.
 * ========================================================= */
(function bindBackupAllNowButton(){
  const btn = document.getElementById('btnBackupAllNow');
  if (btn) btn.addEventListener('click', backupAllOnServer);
})();

/* =========================================================
 * [패치] 자동백업 토글 ON일 때 '전체파일 백업'만 실행하도록 전환
 *  - 기존 월별 자동백업(현재 연/월 스냅샷)은 건너뛰게 처리(로컬스토리지 플래그로 우회)
 *  - 수동 '서버 백업' 버튼은 기존처럼 해당 월만 백업 (변경 없음)
 *  - 필요 조건: /api/backup_all.php 존재 (ZIP 또는 폴더복제 폴백)
 * ========================================================= */

/* 한국어 주석: 전체파일 백업 함수가 없다면 안전하게 정의 */
if (typeof window.backupAllOnServer !== 'function') {
  window.backupAllOnServer = async function backupAllOnServer() {
    try {
      const res = await fetch('api/backup_all.php', { method: 'POST' });
      const jsonText = await res.text();
      let json = null;
      try { json = JSON.parse(jsonText); } catch(e) {
        console.warn('[backup_all 응답 본문]', jsonText);
      }
      if (!json || !json.success) {
        console.error('[전체 백업] 실패:', json);
        showToast(`전체 백업 실패: ${json && json.error ? json.error : '응답 오류'}`);
        return;
      }
      showToast('전체 백업이 완료되었습니다.');
      if (json.download_url) {
        const a = document.createElement('a');
        a.href = json.download_url; a.target = '_blank';
        document.body.appendChild(a); a.click(); a.remove();
      } else if (json.web_path) {
        window.open(json.web_path, '_blank');
      }
    } catch (e) {
      console.error('[전체 백업] 오류:', e);
      showToast('전체 백업 중 오류가 발생했습니다.');
    }
  };
}

(function forceAutoBackupToFullOnly(){
  // 한국어 주석: 기존 월별 자동백업이 쓰는 키들(건드리지 않고 우회)
  const KEY_ENABLED       = 'autoBackupDaily';      // 자동백업 ON/OFF
  const KEY_LAST_MONTHDAY = 'autoBackupLastDay';    // [기존] 월별 자동백업이 사용하는 "마지막 실행일"
  const KEY_LAST_FULLDAY  = 'autoBackupAllLastDay'; // [우리] 전체백업 마지막 실행일

  const todayStr = () => {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth()+1).padStart(2,'0');
    const da = String(d.getDate()).padStart(2,'0');
    return `${y}-${m}-${da}`;
  };

  // 한국어 주석: 월별 자동백업을 '이미 실행됨' 상태로 표시하여 조용히 건너뛰게 함
  function suppressMonthlyIfNeeded() {
    if (localStorage.getItem(KEY_ENABLED) === '1') {
      const t = todayStr();
      // 기존 스케줄러가 체크하기 전에 '오늘 처리됨'으로 표시
      localStorage.setItem(KEY_LAST_MONTHDAY, t);
    }
  }

  // 한국어 주석: 전체파일 자동백업(1일 1회)
  async function tryDailyFull(reason){
    if (tryDailyFull._busy) return;
    tryDailyFull._busy = true;
    try {
      if (localStorage.getItem(KEY_ENABLED) === '1') {
        const t = todayStr();
        const last = localStorage.getItem(KEY_LAST_FULLDAY);
        if (last !== t) {
          suppressMonthlyIfNeeded();          // 월별 자동백업 무효화(건너뛰기)
          await window.backupAllOnServer();   // ★ 전체파일 백업 실행
          localStorage.setItem(KEY_LAST_FULLDAY, t);
          console.log('[AutoBackup FULL]', reason, '→', t);
        } else {
          // 이미 오늘 전체백업을 했다면 월별도 막아둔다.
          suppressMonthlyIfNeeded();
        }
      }
    } finally {
      tryDailyFull._busy = false;
    }
  }

  // 한국어 주석: 페이지 진입 시 — 기존 월별 스케줄러보다 먼저 우회 플래그를 심고, 전체백업 시도
  suppressMonthlyIfNeeded();
  setTimeout(() => tryDailyFull('onload'), 4000);   // 기존 5초보다 조금 빠르게

  // 한국어 주석: 자정 경과 감지(10분 간격), 혹시 다른 코드가 값을 바꿔도 주기적으로 보정
  setInterval(() => {
    suppressMonthlyIfNeeded();
    tryDailyFull('interval');
  }, 10 * 60 * 1000);

  // 한국어 주석: 토글 변경 시 즉시 동작
  const chk = document.getElementById('chkAutoBackupDaily');
  if (chk) {
    chk.addEventListener('change', () => {
      if (chk.checked) {
        suppressMonthlyIfNeeded();
        tryDailyFull('toggle-on');
      }
    });
  }
})();

/* =========================================================
 * [추가] "자동백업 즉시 실행(전체 파일)" 수동 트리거
 *  - 토글 상태와 무관하게 즉시 전체백업 실행
 *  - 실행 후 오늘자 실행 기록(로컬스토리지) 갱신
 *  - 월별 자동백업은 오늘 처리된 것으로 표시하여 중복 방지
 * ========================================================= */

// 한국어 주석: backupAllOnServer가 없다면 안전하게 정의(이미 있으면 이 블록은 무시됨)
if (typeof window.backupAllOnServer !== 'function') {
  window.backupAllOnServer = async function backupAllOnServer() {
    try {
      const res = await fetch('api/backup_all.php', { method: 'POST' });
      const t = await res.text();
      let json = null;
      try { json = JSON.parse(t); } catch(e) { console.warn('[backup_all 응답 본문]', t); }
      if (!json || !json.success) {
        console.error('[전체 백업] 실패:', json);
        showToast(`전체 백업 실패: ${json && json.error ? json.error : '응답 오류'}`);
        return;
      }
      showToast('전체 백업이 완료되었습니다.');
      if (json.download_url) {
        const a = document.createElement('a'); a.href = json.download_url; a.target = '_blank';
        document.body.appendChild(a); a.click(); a.remove();
      } else if (json.web_path) {
        window.open(json.web_path, '_blank');
      }
    } catch (e) {
      console.error('[전체 백업] 오류:', e);
      showToast('전체 백업 중 오류가 발생했습니다.');
    }
  };
}

// 한국어 주석: 수동 실행 함수
async function runAutoBackupNow() {
  // 날짜 포맷: YYYY-MM-DD
  const todayStr = () => {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const da = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${da}`;
  };

  // 로컬스토리지 키 (기존 자동백업 로직과 호환)
  const KEY_LAST_MONTHDAY = 'autoBackupLastDay';     // 월별 자동백업 마지막 실행일
  const KEY_LAST_FULLDAY  = 'autoBackupAllLastDay';  // 전체 자동백업 마지막 실행일

  try {
    const today = todayStr();

    // 이미 오늘 전체백업을 수행했다면 재실행 여부 확인
    if (localStorage.getItem(KEY_LAST_FULLDAY) === today) {
      const ok = confirm('오늘 이미 자동(전체) 백업을 실행했습니다.\n다시 실행할까요?');
      if (!ok) return;
    }

    showToast('전체 백업을 시작합니다...');
    await window.backupAllOnServer();   // ★ 전체 파일 백업 실행

    // 실행 기록 갱신(중복 방지용)
    localStorage.setItem(KEY_LAST_FULLDAY, today);
    localStorage.setItem(KEY_LAST_MONTHDAY, today);  // 월별 자동백업도 오늘 처리된 것으로 표시
  } catch (e) {
    console.error('[수동 자동백업] 오류:', e);
    showToast('수동 자동백업 실행 중 오류가 발생했습니다.');
  }
}

// 한국어 주석: 버튼 바인딩(있을 때만)
(function bindManualAutoBackupButton(){
  const btn = document.getElementById('btnRunAutoBackupNow');
  if (btn) btn.addEventListener('click', runAutoBackupNow);
})();

/* =========================================================
 * ★ 추가: '선택 달 백업' (모달 내부용)
 *  - UI 초기화: 모달이 열릴 때 연/월 셀렉트 채움 (기본값=현재 선택된 연/월)
 *  - 실행: api/backup_ledger.php 호출 → 성공 시 토스트/필요 시 목록 갱신
 * ========================================================= */

/* 한국어 주석: 지정 연/월을 서버에서 스냅샷 백업 */
async function backupSelectedMonthOnServer(year, month) {
  try {
    const res = await fetch('api/backup_ledger.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({ year: String(year), month: String(month).padStart(2,'0') })
    });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch(e) {
      console.warn('[backup_ledger 응답 본문]', text);
    }
    if (!json || !json.success) {
      showToast(`선택 달 백업 실패: ${json && json.error ? json.error : '응답 오류'}`);
      return false;
    }
    showToast('선택한 달의 서버 백업이 완료되었습니다.');
    // 서버가 download_url을 주면 새 탭으로 열어 확인 가능
    if (json.download_url) {
      const a = document.createElement('a');
      a.href = json.download_url; a.target = '_blank';
      document.body.appendChild(a); a.click(); a.remove();
    }
    return true;
  } catch (e) {
    console.error('[선택 달 백업] 오류:', e);
    showToast('선택 달 백업 중 오류가 발생했습니다.');
    return false;
  }
}

/* 한국어 주석: 연/월 셀렉트 채우기 (기본: 현재 선택 연/월, 범위: 현재연도-3 ~ 현재연도+1) */
function initBackupMonthSelectors(defaultYear, defaultMonth) {
  const selY = document.getElementById('backupYearSelect');
  const selM = document.getElementById('backupMonthSelect');
  if (!selY || !selM) return;

  const now = new Date();
  const yNow = now.getFullYear();

  // 이미 채워져 있다면 재설정(중복 옵션 방지)
  selY.innerHTML = '';
  selM.innerHTML = '';

  const yStart = yNow - 3;
  const yEnd   = yNow + 1;
  for (let y = yEnd; y >= yStart; y--) {
    const opt = document.createElement('option');
    opt.value = String(y);
    opt.textContent = String(y);
    selY.appendChild(opt);
  }

  for (let m = 1; m <= 12; m++) {
    const opt = document.createElement('option');
    opt.value = String(m).padStart(2,'0');
    opt.textContent = String(m).padStart(2,'0');
    selM.appendChild(opt);
  }

  // 기본값: 모달을 연 시점의 활성 연/월
  selY.value = String(defaultYear);
  selM.value = String(defaultMonth).padStart(2,'0');
}

/* 한국어 주석: 모달 열릴 때마다 선택기 초기화 + 버튼 바인딩 */
(function setupBackupMonthToolsInit(){
  const modal = document.getElementById('backupDaysModal');
  const btn   = document.getElementById('btnBackupSelectedMonth');
  if (!modal || !btn) return;

  // 모달 open 상태 감지 (class 변경 관찰)
  const observer = new MutationObserver(() => {
    // hidden 클래스가 없으면 열린 상태
    if (!modal.classList.contains('hidden')) {
      // 현재 화면의 활성 연/월을 기본값으로 사용
      const { year, month } = (typeof getActiveYearMonth === 'function')
        ? getActiveYearMonth()
        : (() => { const n=new Date(); return {year:n.getFullYear(), month:n.getMonth()+1}; })();

      initBackupMonthSelectors(year, month);
    }
  });
  observer.observe(modal, { attributes: true, attributeFilter: ['class'] });

  // 버튼 클릭 → 선택 달 백업
  btn.addEventListener('click', async () => {
    const selY = document.getElementById('backupYearSelect');
    const selM = document.getElementById('backupMonthSelect');
    if (!selY || !selM) return;

    const y = selY.value;
    const m = selM.value;

    const ok = await backupSelectedMonthOnServer(y, m);
    if (!ok) return;

    // 만약 현재 모달이 보고 있는 연/월과 같다면 목록 갱신
    const active = (typeof getActiveYearMonth === 'function')
      ? getActiveYearMonth()
      : (() => { const n=new Date(); return {year:n.getFullYear(), month:n.getMonth()+1}; })();

    if (String(active.year) === String(y) && String(active.month).padStart(2,'0') === String(m)) {
      // 기존 함수 재호출로 리스트 최신화
      if (typeof openBackupDaysModal === 'function') {
        // 모달이 열린 상태에서 리스트만 갱신되도록, 일단 닫고 다시 열기
        modal.classList.add('hidden');
        setTimeout(() => openBackupDaysModal(), 0);
      }
    }
  });
})();

/* =========================================================
 * ★ 추가: '전체 백업 날짜 기준 월 복구' 초기화/동작
 *  - 모달이 열릴 때 연도/날짜/월 셀렉트 채우기
 *  - 날짜 선택 시 그 날에 존재하는 '월 목록'을 동적으로 채움
 *  - [이 날짜의 선택 월로 복구] 클릭 → restore_ledger.php 호출
 * ========================================================= */

function _todayYear() { return new Date().getFullYear(); }

async function _fetchFullDays(year){
  try{
    // POST 우선, 실패 시 GET 폴백
    const r1 = await fetch('api/list_full_days.php', {
      method:'POST',
      headers:{'Content-Type':'application/json; charset=utf-8'},
      body: JSON.stringify({ year:String(year) }),
      cache:'no-store'
    });
    const t1 = await r1.text();
    try { return JSON.parse(t1); } catch(e){
      const r2 = await fetch(`api/list_full_days.php?year=${encodeURIComponent(year)}`, {cache:'no-store'});
      return await r2.json();
    }
  }catch(err){
    console.error('[list_full_days 오류]', err);
    return null;
  }
}

function _fillYearSelect(el, defaultYear){
  el.innerHTML = '';
  const nowY = _todayYear();
  const start = nowY - 3, end = nowY + 1;
  for(let y=end; y>=start; y--){
    const op = document.createElement('option');
    op.value = String(y); op.textContent = String(y);
    el.appendChild(op);
  }
  el.value = String(defaultYear);
}

function _fillDaySelect(el, days){
  el.innerHTML = '';
  days.forEach(d=>{
    const op = document.createElement('option');
    op.value = d; op.textContent = d;
    el.appendChild(op);
  });
}

function _fillMonthSelect(el, months){
  el.innerHTML = '';
  (months||[]).forEach(m=>{
    const op = document.createElement('option');
    op.value = m; op.textContent = m;
    el.appendChild(op);
  });
}

(function initFullRestoreInsideModal(){
  const modal  = document.getElementById('backupDaysModal');
  const selY   = document.getElementById('fullRestoreYear');
  const selDay = document.getElementById('fullRestoreDay');
  const selMon = document.getElementById('fullRestoreMonth');
  const btnGo  = document.getElementById('btnFullRestoreByDay');
  if (!modal || !selY || !selDay || !selMon || !btnGo) return;

  let cache = { days:[], months_by_day:{}, downloads:{} };

  async function refreshUI(){
    // 기본 연도: 현재 활성 연/월의 연도
    const active = (typeof getActiveYearMonth==='function')
      ? getActiveYearMonth()
      : (()=>{ const n=new Date(); return {year:n.getFullYear(), month:n.getMonth()+1}; })();

    // 연도 선택 초기화(이미 값이 있으면 유지)
    const defaultYear = selY.value ? selY.value : String(active.year);
    _fillYearSelect(selY, defaultYear);

    // 서버에서 전체 날짜 목록/월 맵 가져오기
    const y = selY.value;
    const json = await _fetchFullDays(y);
    if (!json || !json.success){
      selDay.innerHTML = '';
      selMon.innerHTML = '';
      return;
    }
    cache = json;

    // 날짜 목록 채우기(기본: 오늘과 가까운 최신 날짜가 첫 항목)
    _fillDaySelect(selDay, json.days);
    // 기본 선택 날짜가 비어있지 않다면 그 날짜의 월 목록 채우기
    if (json.days.length){
      const d0 = selDay.value || json.days[0];
      _fillMonthSelect(selMon, json.months_by_day[d0] || []);
    }else{
      selMon.innerHTML='';
    }
  }

  // 모달 열릴 때마다 초기화
  const obs = new MutationObserver(()=>{
    if (!modal.classList.contains('hidden')) {
      refreshUI();
    }
  });
  obs.observe(modal, { attributes:true, attributeFilter:['class'] });

  // 연/날짜 변경 시 월 목록 새로 고침
  selY.addEventListener('change', refreshUI);
  selDay.addEventListener('change', ()=>{
    const d = selDay.value;
    _fillMonthSelect(selMon, (cache.months_by_day && cache.months_by_day[d]) ? cache.months_by_day[d] : []);
  });

  // 실행: 이 날짜의 선택 월로 복구
  btnGo.addEventListener('click', async ()=>{
    const year  = selY.value;
    const day   = selDay.value;     // YYYY-MM-DD
    const month = selMon.value;     // MM
    if (!year || !day || !month){
      showToast('연도/날짜/월을 모두 선택해 주세요.');
      return;
    }
    // 복구 전 확인
    if (!confirm(`${day}의 전체 백업 스냅샷에서\n${year}-${month} 월만 복구합니다. 진행할까요?`)) return;

    try{
      const r = await fetch('api/restore_ledger.php', {
        method:'POST',
        headers:{'Content-Type':'application/json; charset=utf-8'},
        body: JSON.stringify({ year:String(year), month:String(month), day:String(day) })
      });
      const txt = await r.text();
      let jr=null; try{ jr=JSON.parse(txt);}catch(e){ console.warn('[restore 응답 본문]', txt); }
      if (jr && jr.success){
        showToast('선택 월 복구가 완료되었습니다.');
        // 현재 화면이 같은 연/월이라면 즉시 재로딩
        const active = (typeof getActiveYearMonth==='function')
          ? getActiveYearMonth()
          : (()=>{ const n=new Date(); return {year:n.getFullYear(), month:n.getMonth()+1}; })();
        if (String(active.year)===String(year) && String(active.month).padStart(2,'0')===String(month)){
          if (typeof loadFromServer==='function') loadFromServer(String(year), String(month).padStart(2,'0'));
        }
      }else{
        showToast(`복구 실패: ${jr && jr.error ? jr.error : '응답 오류'}`);
      }
    }catch(e){
      console.error('[선택 월 복구 오류]', e);
      showToast('선택 월 복구 중 오류가 발생했습니다.');
    }
  });
})();

/* =========================================================
 * ★ 추가: 백업 자동/수동 정리(보관기간)
 *  - 서버: api/cleanup_backups.php (이미 올려둔 것과 연동)
 *  - UI:
 *      #inpCleanupDays, #inpKeepMinMonth, #inpKeepMinFull
 *      #chkAutoCleanupDaily, #chkCleanupAfterBackup
 *      #btnRunCleanupNow
 *  - 저장키(localStorage):
 *      cleanupDays, keepMinMonth, keepMinFull,
 *      autoCleanupDaily('1'|'0'), cleanupAfterBackup('1'|'0'), cleanupLastDay('YYYY-MM-DD')
 * ========================================================= */

/* 한국어 주석: 날짜 문자열(YYYY-MM-DD) */
function _todayStr() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth()+1).padStart(2,'0');
  const da = String(d.getDate()).padStart(2,'0');
  return `${y}-${m}-${da}`;
}

/* 한국어 주석: 정리 설정 읽기(입력값 -> 숫자/불리언 보정) */
function _readCleanupConfigFromUI() {
  const days = Math.min(3650, Math.max(1, parseInt(document.getElementById('inpCleanupDays')?.value || '30', 10)));
  const keepM = Math.min(20, Math.max(0, parseInt(document.getElementById('inpKeepMinMonth')?.value || '1', 10)));
  const keepF = Math.min(20, Math.max(0, parseInt(document.getElementById('inpKeepMinFull')?.value || '3', 10)));
  const auto  = !!document.getElementById('chkAutoCleanupDaily')?.checked;
  const after = !!document.getElementById('chkCleanupAfterBackup')?.checked;
  return { days, keepMinMonth: keepM, keepMinFull: keepF, auto, after };
}

/* 한국어 주석: 로컬스토리지 → UI 동기화 */
function _applyCleanupUIFromStorage() {
  const $ = (id)=>document.getElementById(id);
  const days  = parseInt(localStorage.getItem('cleanupDays') || '30', 10);
  const keepM = parseInt(localStorage.getItem('keepMinMonth') || '1', 10);
  const keepF = parseInt(localStorage.getItem('keepMinFull') || '3', 10);
  const auto  = localStorage.getItem('autoCleanupDaily') === '1';
  const after = localStorage.getItem('cleanupAfterBackup') === '1';

  if ($('inpCleanupDays'))     $('inpCleanupDays').value = days;
  if ($('inpKeepMinMonth'))    $('inpKeepMinMonth').value = keepM;
  if ($('inpKeepMinFull'))     $('inpKeepMinFull').value = keepF;
  if ($('chkAutoCleanupDaily')) $('chkAutoCleanupDaily').checked = auto;
  if ($('chkCleanupAfterBackup')) $('chkCleanupAfterBackup').checked = after;
}

/* 한국어 주석: UI → 로컬스토리지 저장 */
function _saveCleanupConfigToStorage() {
  const cfg = _readCleanupConfigFromUI();
  localStorage.setItem('cleanupDays', String(cfg.days));
  localStorage.setItem('keepMinMonth', String(cfg.keepMinMonth));
  localStorage.setItem('keepMinFull', String(cfg.keepMinFull));
  localStorage.setItem('autoCleanupDaily', cfg.auto ? '1' : '0');
  localStorage.setItem('cleanupAfterBackup', cfg.after ? '1' : '0');
}

/* ---------------------------------------------
 * 백업 정리 즉시 실행 (버튼/자동 공용)
 * - 서버 응답을 상황별로 나눠서 친절한 메시지 표기
 * - 성공/건너뜀/삭제없음/실패를 구분
 * --------------------------------------------- */
// 백업 정리 즉시 실행 (버튼/자동 공용)
// - 성공/건너뜀/삭제없음/실패를 구분해서 항상 토스트 표시
async function cleanupBackupsNow(manualReason) {
  try {
    // 1) 현재 UI의 정리 설정값
    const cfg = _readCleanupConfigFromUI();

    // 2) API 호출
    const res = await fetch('api/cleanup_backups.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({
        days: cfg.days,
        keep_min_month: cfg.keepMinMonth,
        keep_min_full: cfg.keepMinFull
      })
    });

    // 3) 응답 파싱 (문자열 → JSON)
    const txt = await res.text();
    let json = null;
    try {
      json = JSON.parse(txt);
    } catch (e) {
      console.warn('[cleanup 응답 본문]', txt);
    }

    // 4) JSON 자체가 없거나 완전 실패
    if (!json) {
      showToast('정리 실패: 응답 오류');
      return false;
    }

    // 5) 서버가 success/status 어떤 키를 주더라도 OK/건너뜀을 인지
    const okOrSkip =
      (json.success === true) ||
      (json.status === 'ok') ||
      (json.status === 'skip');

    if (!okOrSkip) {
      showToast(`정리 실패: ${json.error || '응답 오류'}`);
      return false;
    }

    // 6) 상태별 사용자 친화 메시지
    if (json.status === 'skip') {
      // 락 중(동시 실행 방지), 최소 간격 미달 등
      if (json.reason === 'locked') {
        showToast('정리 건너뜀: 다른 정리 작업이 진행 중입니다. 잠시 후 다시 시도하세요.');
      } else if (json.reason === 'cooldown') {
        showToast('정리 건너뜀: 최근에 실행되어 최소 간격 내입니다.');
      } else {
        showToast('정리 건너뜀');
      }
      // 자동 실행의 “하루 1회” 체크를 위해 마지막 실행일만 갱신
      if (!manualReason) localStorage.setItem('cleanupLastDay', _todayStr());
      return true;
    }

    // status === 'ok' (정상 정리 완료)
    const deleted = (json.deleted | 0);
    const freedMB = (typeof json.freedMB === 'number') ? json.freedMB : null;

    if (deleted === 0) {
      showToast('정리 완료: 삭제할 항목이 없었습니다.');
    } else {
      const freedText = (freedMB !== null) ? `, ${freedMB.toFixed(1)}MB 확보` : '';
      showToast(`정리 완료: ${deleted}개 삭제${freedText}`);
    }

    // 수동 실행 시에도 마지막 실행일 기록(원하면 유지/삭제)
    if (manualReason === 'manual') {
      localStorage.setItem('cleanupLastDay', _todayStr());
    }
    return true;

  } catch (err) {
    console.error('[cleanupBackupsNow] 에러', err);
    showToast('정리 실패: 네트워크 오류');
    return false;
  }
}


/* 한국어 주석: 자동정리 스케줄러 (하루 1회) */
(function autoCleanupDailyInit(){
  // UI 초기화 (드롭다운이 아직 DOM에 없으면 조용히 패스)
  _applyCleanupUIFromStorage();

  const $ = (id)=>document.getElementById(id);

  // 입력 변경 시 저장
  ['inpCleanupDays','inpKeepMinMonth','inpKeepMinFull'].forEach(id=>{
    const el = $(id);
    if (el) el.addEventListener('change', _saveCleanupConfigToStorage);
  });
  if ($('chkAutoCleanupDaily'))   $('chkAutoCleanupDaily').addEventListener('change', _saveCleanupConfigToStorage);
  if ($('chkCleanupAfterBackup')) $('chkCleanupAfterBackup').addEventListener('change', _saveCleanupConfigToStorage);

  // 수동 실행 버튼
  const btn = $('btnRunCleanupNow');
  if (btn) btn.addEventListener('click', async ()=>{
    _saveCleanupConfigToStorage();
    await cleanupBackupsNow('manual');
  });

  // 자동 정리(토글이 켜져 있으면 1일 1회)
  async function tryAutoCleanup(reason){
    if (tryAutoCleanup._busy) return;
    tryAutoCleanup._busy = true;
    try {
      // UI 최신 값을 다시 적용
      _applyCleanupUIFromStorage();
      const auto = localStorage.getItem('autoCleanupDaily') === '1';
      if (!auto) return;

      const last = localStorage.getItem('cleanupLastDay');
      const today = _todayStr();
      if (last !== today) {
        await cleanupBackupsNow(); // manualReason 미전달 → 자동 기록
        localStorage.setItem('cleanupLastDay', today);
        console.log('[AutoCleanup]', reason, '→', today);
      }
    } finally {
      tryAutoCleanup._busy = false;
    }
  }

  // 페이지 진입 후 잠시 뒤/주기적으로 시도
  setTimeout(()=>tryAutoCleanup('onload'), 9000);             // 진입 9초 후
  setInterval(()=>tryAutoCleanup('interval'), 10*60*1000);    // 10분마다 재시도
})();

/* 한국어 주석: "백업 후 즉시 정리" 옵션 — 기존 백업 함수들을 감싸서 후처리만 추가
   - 기존 코드는 수정하지 않음. (성공/실패와 무관하게 정리를 시도해도 안전)
   - 전체백업/월백업 모두 대상 */
(function afterBackupCleanupHook(){
  const needCleanupAfter = () => {
    const el = document.getElementById('chkCleanupAfterBackup');
    return !!(el && el.checked);
  };

  // 전체 백업 훅
  if (typeof window.backupAllOnServer === 'function' && !window.backupAllOnServer._hookedForCleanup) {
    const orig = window.backupAllOnServer;
    window.backupAllOnServer = async function(){
      const r = await orig.apply(this, arguments);
      try { if (needCleanupAfter()) { _saveCleanupConfigToStorage(); await cleanupBackupsNow('after-backup'); } } catch(e){}
      return r;
    };
    window.backupAllOnServer._hookedForCleanup = true;
  }

  // 월별 서버 백업 훅
  if (typeof window.backupOnServer === 'function' && !window.backupOnServer._hookedForCleanup) {
    const orig2 = window.backupOnServer;
    window.backupOnServer = async function(){
      const r = await orig2.apply(this, arguments);
      try { if (needCleanupAfter()) { _saveCleanupConfigToStorage(); await cleanupBackupsNow('after-backup'); } } catch(e){}
      return r;
    };
    window.backupOnServer._hookedForCleanup = true;
  }
})();

/* =========================================================
 * [추가] 서버 설정 동기화 모듈
 *  - 서버에 자동 옵션/보관정책을 저장해 기기/브라우저 간 공유
 *  - 페이지 진입 시 서버 설정을 UI와 로컬에 반영(기존 스케줄러와 호환)
 *  - 사용자가 토글/숫자 변경 → 서버에 즉시 반영
 *  - 자동/수동 실행 후 → 서버에 마지막 실행일(lastRun) 마킹
 *  - 기존 코드(자동백업/정리 스케줄러, 버튼들)는 "수정 없이" 그대로 사용
 * ========================================================= */

/* 한국어 주석: 유틸 - 오늘 날짜 문자열(YYYY-MM-DD) */
function _srvToday() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}

/* 한국어 주석: 서버에서 설정 조회 */
async function _srvFetchSettings() {
  try {
    const r = await fetch('api/settings_get.php', { cache: 'no-store' });
    const t = await r.text();
    try { return JSON.parse(t); } catch(e) { console.warn('[settings_get 응답 본문]', t); return null; }
  } catch (e) {
    console.error('[settings_get 오류]', e);
    return null;
  }
}

/* 한국어 주석: 서버에 설정 저장(부분 업데이트 허용) */
async function _srvSaveSettings(partial) {
  try {
    const r = await fetch('api/settings_set.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify(partial)
    });
    const t = await r.text();
    try { return JSON.parse(t); } catch(e) { console.warn('[settings_set 응답 본문]', t); return null; }
  } catch (e) {
    console.error('[settings_set 오류]', e);
    return null;
  }
}

/* 한국어 주석: 서버 설정 → UI & 로컬스토리지 동기화
   - 기존 스케줄러들이 localStorage를 참고하므로, 서버 값을 로컬에도 반영 */
function _applyServerSettingsToUIAndLocal(settings) {
  if (!settings) return;

  const $ = (id)=>document.getElementById(id);

  // 1) UI 반영(있을 때만)
  if ($('chkAutoBackupDaily'))   $('chkAutoBackupDaily').checked   = !!settings.autoBackupDaily;
  if ($('chkAutoCleanupDaily'))  $('chkAutoCleanupDaily').checked  = !!settings.autoCleanupDaily;
  if ($('chkCleanupAfterBackup'))$('chkCleanupAfterBackup').checked= !!settings.cleanupAfterBackup;

  if ($('inpCleanupDays'))       $('inpCleanupDays').value         = parseInt(settings.cleanupDays || 30, 10);
  if ($('inpKeepMinMonth'))      $('inpKeepMinMonth').value        = parseInt(settings.keepMinMonth || 1, 10);
  if ($('inpKeepMinFull'))       $('inpKeepMinFull').value         = parseInt(settings.keepMinFull || 3, 10);

  // 2) 로컬스토리지 반영(기존 코드와 호환)
  localStorage.setItem('autoBackupDaily', settings.autoBackupDaily ? '1' : '0');
  localStorage.setItem('autoCleanupDaily', settings.autoCleanupDaily ? '1' : '0');
  localStorage.setItem('cleanupAfterBackup', settings.cleanupAfterBackup ? '1' : '0');

  localStorage.setItem('cleanupDays', String(settings.cleanupDays || 30));
  localStorage.setItem('keepMinMonth', String(settings.keepMinMonth || 1));
  localStorage.setItem('keepMinFull', String(settings.keepMinFull || 3));

  // 마지막 실행일을 로컬에도 맞춤(중복 방지)
  if (settings.lastRun) {
    if (settings.lastRun.autoBackupAll) localStorage.setItem('autoBackupAllLastDay', settings.lastRun.autoBackupAll);
    if (settings.lastRun.cleanup)       localStorage.setItem('cleanupLastDay', settings.lastRun.cleanup);
    // 월별 자동백업 무효화를 위해 사용하는 키도 오늘자/서버값으로 보정
    if (settings.autoBackupDaily && settings.lastRun.autoBackupAll) {
      localStorage.setItem('autoBackupLastDay', settings.lastRun.autoBackupAll);
    }
  }
}

/* 한국어 주석: 입력/토글 → 서버 저장 (즉시 반영) */
function _bindServerSettingsInputs() {
  const $ = (id)=>document.getElementById(id);

  async function saveBasicNumbers() {
    const days  = Math.min(3650, Math.max(1, parseInt($('inpCleanupDays')?.value || '30', 10)));
    const keepM = Math.min(20,   Math.max(0, parseInt($('inpKeepMinMonth')?.value || '1', 10)));
    const keepF = Math.min(20,   Math.max(0, parseInt($('inpKeepMinFull')?.value || '3', 10)));
    const json = await _srvSaveSettings({ cleanupDays: days, keepMinMonth: keepM, keepMinFull: keepF });
    if (!json || !json.success) showToast('서버 설정 저장 실패(숫자).');
    else _applyServerSettingsToUIAndLocal(json.settings);
  }

  async function saveToggles() {
    const autoB = !!$('chkAutoBackupDaily')?.checked;
    const autoC = !!$('chkAutoCleanupDaily')?.checked;
    const after = !!$('chkCleanupAfterBackup')?.checked;
    const json = await _srvSaveSettings({ autoBackupDaily: autoB, autoCleanupDaily: autoC, cleanupAfterBackup: after });
    if (!json || !json.success) showToast('서버 설정 저장 실패(토글).');
    else _applyServerSettingsToUIAndLocal(json.settings);
  }

  // 숫자 입력 변경 시
  ['inpCleanupDays','inpKeepMinMonth','inpKeepMinFull'].forEach(id=>{
    const el = $(id);
    if (el) el.addEventListener('change', saveBasicNumbers);
  });

  // 토글 변경 시
  if ($('chkAutoBackupDaily'))   $('chkAutoBackupDaily').addEventListener('change', saveToggles);
  if ($('chkAutoCleanupDaily'))  $('chkAutoCleanupDaily').addEventListener('change', saveToggles);
  if ($('chkCleanupAfterBackup'))$('chkCleanupAfterBackup').addEventListener('change', saveToggles);
}

/* 한국어 주석: 자동/수동 실행 후 서버에 마지막 실행일 마킹 */
async function _srvMarkLastRun(type /* 'autoBackupAll' | 'cleanup' */) {
  const today = _srvToday();
  const payload = { lastRun: {} };
  payload.lastRun[type] = today;
  const json = await _srvSaveSettings(payload);
  if (json && json.success) {
    // 로컬도 일치시켜 기존 스케줄러의 중복 실행 방지
    if (type === 'autoBackupAll') localStorage.setItem('autoBackupAllLastDay', today);
    if (type === 'cleanup')       localStorage.setItem('cleanupLastDay', today);
  }
}

/* 한국어 주석: 백업/정리 함수들에 "실행 후 서버 마킹" 훅을 추가
   - 기존 함수는 수정하지 않고, 감싸서(after) 마킹만 수행
   - 이미 다른 훅을 단 경우 중복 장착 방지용 플래그 사용 */
(function hookRunMarkers(){
  // 전체 백업
  if (typeof window.backupAllOnServer === 'function' && !window.backupAllOnServer._hookedForServerMark) {
    const orig = window.backupAllOnServer;
    window.backupAllOnServer = async function() {
      const ret = await orig.apply(this, arguments);
      // 성공/실패를 정확히 알 수 없어도, 중복 방지 목적상 마킹을 수행
      _srvMarkLastRun('autoBackupAll');
      return ret;
    };
    window.backupAllOnServer._hookedForServerMark = true;
  }

  // 정리
  if (typeof window.cleanupBackupsNow === 'function' && !window.cleanupBackupsNow._hookedForServerMark) {
    const orig2 = window.cleanupBackupsNow;
    window.cleanupBackupsNow = async function() {
      const ok = await orig2.apply(this, arguments);
      if (ok !== false) _srvMarkLastRun('cleanup');
      return ok;
    };
    window.cleanupBackupsNow._hookedForServerMark = true;
  }
})();

/* 한국어 주석: 페이지 진입 시 서버 설정을 한 번 받아와 UI/로컬을 동기화
   - 기존 자동 스케줄러들이 로컬스토리지를 읽으므로, 먼저 내려받아 맞춰줌 */
(async function initServerSettingsSyncOnLoad(){
  const res = await _srvFetchSettings();
  if (res && res.success) {
    _applyServerSettingsToUIAndLocal(res.settings);
  } else {
    console.warn('[설정 동기화] 서버에서 설정을 가져오지 못했습니다. 로컬 기본값으로 진행합니다.');
  }
  _bindServerSettingsInputs();
})();

/* 한국어 주석: 자동 스케줄러가 서버 설정을 주기적으로 반영하도록(선택 사항)
   - 여러 브라우저에서 동시에 켜져 있어도, 30분마다 서버 설정을 당겨와 재동기화 */
setInterval(async ()=>{
  const res = await _srvFetchSettings();
  if (res && res.success) _applyServerSettingsToUIAndLocal(res.settings);
}, 30 * 60 * 1000);


/* =========================================================
   [서브 도구 패널 JS] - index.js 맨 아래 "추가" 전용
   - 기존 코드/함수 절대 수정하지 않음 (append-only)
   - Alt+D 토글, ESC/바깥클릭 닫기, 탭 전환
   - 계산기 / %·부가세 / 분할 / 날짜 / 단위·포맷 / 할부(원리금균등)
   - 결과 복사 및 "현재 포커스 입력칸"에 붙여넣기 지원
========================================================= */
(() => {
  'use strict';

  // ---------- 엘리먼트 참조 ----------
  const $ = (sel, base=document) => base.querySelector(sel);
  const $$ = (sel, base=document) => Array.from(base.querySelectorAll(sel));

  const dock   = $('#toolsDock');
  const fab    = $('#toolsToggle');
  const panel  = $('#toolsPanel');
  const tabs   = $$('.tool-tab', panel);
  const views  = $$('.tool-view', panel);

  if (!dock || !fab || !panel) return; // UI가 없으면 즉시 종료(안전)

  // ---------- 접근성/토글 ----------
  function openPanel() {
    panel.classList.add('open');
    fab.setAttribute('aria-expanded','true');
    panel.setAttribute('aria-hidden','false');
  }
  function closePanel() {
    panel.classList.remove('open');
    fab.setAttribute('aria-expanded','false');
    panel.setAttribute('aria-hidden','true');
  }
  function togglePanel() {
    if (panel.classList.contains('open')) closePanel(); else openPanel();
  }

  fab.addEventListener('click', togglePanel);

  // Alt+D 열기/닫기, ESC 닫기
  document.addEventListener('keydown', (e) => {
    // 입력창에서 Alt+D 눌러도 동작하도록 예외 처리
    if (e.altKey && (e.key === 'd' || e.key === 'D')) {
      e.preventDefault();
      togglePanel();
    } else if (e.key === 'Escape') {
      closePanel();
    }
  });

  // 바깥 클릭 시 닫기 (패널/버튼 영역 외)
  document.addEventListener('click', (e) => {
    if (!panel.classList.contains('open')) return;
    if (dock.contains(e.target)) return; // 도구 영역 클릭은 무시
    closePanel();
  });

  // ---------- 탭 전환 ----------
  function activateTab(name) {
    tabs.forEach(t => t.classList.toggle('active', t.dataset.tool === name));
    views.forEach(v => v.classList.toggle('active', v.dataset.tool === name));
    try { localStorage.setItem('tools.active', name); } catch {}
  }
  tabs.forEach(tab => {
    tab.addEventListener('click', () => activateTab(tab.dataset.tool));
  });
  // 마지막 사용 탭 복원
  const lastTab = (() => { try { return localStorage.getItem('tools.active'); } catch { return null; } })();
  if (lastTab && tabs.some(t => t.dataset.tool === lastTab)) activateTab(lastTab);

  // ---------- 포커스된 입력 요소 추적(붙여넣기 용) ----------
  let lastFocusedInput = null;
  document.addEventListener('focusin', (e) => {
    const el = e.target;
    if (!el) return;
    const tag = el.tagName?.toLowerCase();
    if (tag === 'input' || tag === 'textarea') {
      lastFocusedInput = el;
    }
  });

  // ---------- 공용 유틸 ----------
  // · 숫자 파서: "1,234원" "12.3만" 등 대응 → 숫자
  function toNum(v) {
    if (v == null) return NaN;
    let s = String(v).trim()
      .replace(/[,]/g,'')
      .replace(/원/g,'');
    // "12.3만" 또는 "12만" → 원 단위로 변환
    if (s.includes('만')) {
      s = s.replace(/만/g,'');
      const f = parseFloat(s);
      return isNaN(f) ? NaN : Math.round(f * 10000);
    }
    const n = parseFloat(s);
    return isNaN(n) ? NaN : n;
  }
  // · 쉼표 포맷(원)
  function fmtWon(n) {
    if (n == null || isNaN(n)) return '-';
    const s = Math.round(n).toString();
    return s.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '원';
  }
  // · 만원 포맷
  function fmtMan(n, digits=2) {
    if (n == null || isNaN(n)) return '-';
    return (n/10000).toFixed(digits) + '만';
  }
  // · YYYY-MM-DD 포맷
  function fmtDate(y,m,d) {
    const mm = m < 10 ? '0'+m : ''+m;
    const dd = d < 10 ? '0'+d : ''+d;
    return `${y}-${mm}-${dd}`;
  }
  // · 이달(선택 월) 정보
  function getActiveYM() {
    // 기존 페이지의 연/월 선택요소를 우선 사용, 없으면 오늘 기준
    try {
      if (typeof getActiveYearMonth === 'function') {
        const { year, month } = getActiveYearMonth();
        return { y: year, m: month };
      }
    } catch {}
    const now = new Date();
    const y = parseInt((window.selectYear && selectYear.value) || now.getFullYear(),10);
    const m = parseInt((window.selectMonth && selectMonth.value) || (now.getMonth()+1),10);
    return { y, m };
  }
  function lastDayOfMonth(y,m) {
    return new Date(y, m, 0).getDate(); // m=1..12 기준으로도 동작(자바스크립트 특성)
  }

  // · 안전 계산(사칙연산 전용) — 허용문자만 통과
  function safeEval(expr) {
    if (!expr) return NaN;
    const cleaned = String(expr).replace(/[, ]/g,'').replace(/원|만/g,''); // 단위 제거
    // 허용: 숫자 . + - * / ( )
    if (!/^[0-9+\-*/().]+$/.test(cleaned)) return NaN;
    try {
      // eslint-disable-next-line no-new-func
      const f = new Function(`return (${cleaned});`);
      const v = f();
      return typeof v === 'number' && isFinite(v) ? v : NaN;
    } catch {
      return NaN;
    }
  }

  // · 출력에서 "라벨: 값" 형태일 때 값만 추출
  function pickValueFromOutputText(text) {
    if (!text) return '';
    const s = String(text).trim();
    const pos = s.indexOf(':');
    return pos >= 0 ? s.slice(pos+1).trim() : s;
  }

  // · 복사/붙여넣기(패널 내부 위임)
  panel.addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-copy],button[data-paste]');
    if (!btn) return;

    // 대상 선택자에서 텍스트 추출
    const sel = btn.dataset.copy || btn.dataset.paste;
    const target = sel ? $(sel) : null;
    if (!target) return;
    const raw = target.tagName?.toLowerCase() === 'output' ? target.textContent : target.value;
    const text = pickValueFromOutputText(raw);

    // 복사
    if (btn.dataset.copy) {
      try { await navigator.clipboard.writeText(text); } catch {}
      return;
    }
    // 붙여넣기
    if (btn.dataset.paste) {
      const el = lastFocusedInput;
      if (!el) return;
      // 숫자만 추출(쉼표/원/만 제거)
      const n = toNum(text);
      const isNumType = el.type === 'number';
      const val = isNaN(n) ? text : (isNumType ? String(Math.round(n)) : String(Math.round(n)));
      el.value = val;
      // 입력 이벤트 발생시켜 기존 로직 연동
      try { el.dispatchEvent(new Event('input', {bubbles:true})); } catch {}
      el.focus();
    }
  });

  // ========================================================
  // 1) 사칙연산 계산기
  // ========================================================
  const inpExpr   = $('#toolCalcExpr');
  const btnCalc   = $('#toolCalcRun');
  const outCalc   = $('#toolCalcResult');
  function runCalc() {
    const val = safeEval(inpExpr.value);
    outCalc.textContent = '결과: ' + (isNaN(val) ? '숫자를 입력하세요.' : fmtWon(val).replace('원','')); // 숫자만 보이게
  }
  btnCalc?.addEventListener('click', runCalc);
  inpExpr?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') runCalc();
  });

  // ========================================================
  // 2) 퍼센트/부가세
  // ========================================================
  const inpPctBase = $('#toolPctBase');
  const inpPctRate = $('#toolPctRate');
  const btnVat10   = $('#toolPctVat10');
  const outPctPlus = $('#toolPctPlus');
  const outPctMinus= $('#toolPctMinus');

  function runPercent() {
    const base = toNum(inpPctBase.value);
    const rate = parseFloat(inpPctRate.value);
    if (isNaN(base) || isNaN(rate)) {
      outPctPlus.textContent  = '+%: -';
      outPctMinus.textContent = '-%: -';
      return;
    }
    const plus  = base * (1 + rate/100);
    const minus = base * (1 - rate/100);
    outPctPlus.textContent  = '+%: ' + fmtWon(plus);
    outPctMinus.textContent = '-%: ' + fmtWon(minus);
  }
  [inpPctBase, inpPctRate].forEach(el => el?.addEventListener('input', runPercent));
  btnVat10?.addEventListener('click', () => {
    inpPctRate.value = '10';
    runPercent();
  });

  // ========================================================
  // 3) 분할(할부/N분)
  // ========================================================
  const inpSplitTotal = $('#toolSplitTotal');
  const inpSplitParts = $('#toolSplitParts');
  const btnSplitRun   = $('#toolSplitRun');
  const outSplitEach  = $('#toolSplitEach');
  const outSplitLast  = $('#toolSplitLast');

  function runSplit() {
    const total = toNum(inpSplitTotal.value);
    let parts = parseInt(inpSplitParts.value, 10);
    if (isNaN(total) || !parts || parts < 1) {
      outSplitEach.textContent = '1인분/월분: -';
      outSplitLast.textContent = '마지막 분(차액 보정): -';
      return;
    }
    // 각 분 금액은 내림(초과 방지), 마지막 분에 차액 보정
    const each = Math.floor(total / parts);
    const last = total - each * (parts - 1);
    outSplitEach.textContent = '1인분/월분: ' + fmtWon(each);
    outSplitLast.textContent = '마지막 분(차액 보정): ' + fmtWon(last);
  }
  btnSplitRun?.addEventListener('click', runSplit);

  // ========================================================
  // 4) 날짜 도우미
  // ========================================================
  const outDateInfo  = $('#toolDateInfo');
  const inpDateDay   = $('#toolDateDay');
  const btnDateClamp = $('#toolDateClamp');
  const inpDateOff   = $('#toolDateOffset');
  const btnDateAdd   = $('#toolDateAdd');
  const outDateRes   = $('#toolDateResult');

  function refreshDateInfo() {
    const { y, m } = getActiveYM();
    const last = lastDayOfMonth(y, m);
    outDateInfo.textContent = `이번 달 말일: ${last}일`;
  }
  function clampDay() {
    const { y, m } = getActiveYM();
    const last = lastDayOfMonth(y, m);
    let d = parseInt(inpDateDay.value, 10);
    if (isNaN(d)) d = 1;
    if (d < 1) d = 1;
    if (d > last) d = last;
    outDateRes.textContent = '결과: ' + fmtDate(y, m, d);
  }
  function addOffset() {
    const { y, m } = getActiveYM();
    const last = lastDayOfMonth(y, m);
    let d = parseInt(inpDateDay.value, 10);
    if (isNaN(d)) d = 1;
    if (d < 1) d = 1;
    if (d > last) d = last;
    const off = parseInt(inpDateOff.value, 10) || 0;
    const base = new Date(y, m - 1, d);
    base.setDate(base.getDate() + off);
    outDateRes.textContent = '결과: ' + fmtDate(base.getFullYear(), base.getMonth()+1, base.getDate());
  }
  btnDateClamp?.addEventListener('click', clampDay);
  btnDateAdd?.addEventListener('click', addOffset);

  // ========================================================
  // 5) 단위/포맷
  // ========================================================
  const inpFmt = $('#toolFmtInput');
  const outWon = $('#toolFmtWon');
  const outMan = $('#toolFmtMan');
  const outRaw = $('#toolFmtRaw');

  function runFormat() {
    const n = toNum(inpFmt.value);
    if (isNaN(n)) {
      outWon.textContent = '원(, 포함): -';
      outMan.textContent = '만원: -';
      outRaw.textContent = '숫자만: -';
      return;
    }
    outWon.textContent = '원(, 포함): ' + fmtWon(n);
    outMan.textContent = '만원: ' + fmtMan(n);
    outRaw.textContent = '숫자만: ' + Math.round(n);
  }
  inpFmt?.addEventListener('input', runFormat);

  // ========================================================
  // 6) 할부 시뮬(원리금균등)
  // ========================================================
  const inpLoanP = $('#toolLoanP');
  const inpLoanR = $('#toolLoanR');
  const inpLoanN = $('#toolLoanN');
  const btnLoan  = $('#toolLoanRun');
  const outLoanPay = $('#toolLoanPay');
  const outLoanInt = $('#toolLoanInt');

  function runLoan() {
    const P = toNum(inpLoanP.value);
    const rYear = parseFloat(inpLoanR.value);
    const N = parseInt(inpLoanN.value,10);
    if (isNaN(P) || isNaN(rYear) || !N || N < 1) {
      outLoanPay.textContent = '월 납입금: -';
      outLoanInt.textContent = '총 이자: -';
      return;
    }
    const r = rYear / 100 / 12; // 월이율
    let A, totalInterest;
    if (r === 0) {
      A = P / N;
      totalInterest = 0;
    } else {
      A = P * r / (1 - Math.pow(1 + r, -N));
      totalInterest = A * N - P;
    }
    outLoanPay.textContent = '월 납입금: ' + fmtWon(A);
    outLoanInt.textContent = '총 이자: ' + fmtWon(totalInterest);
  }
  btnLoan?.addEventListener('click', runLoan);

  // ---------- 초기 상태 갱신 ----------
  refreshDateInfo();
  // 연/월 변경 시 말일 정보 갱신
  try { selectYear?.addEventListener('change', refreshDateInfo); } catch {}
  try { selectMonth?.addEventListener('change', refreshDateInfo); } catch {}

})();

/* =========================================================
   [서브 도구 패널 업그레이드 JS]  (append-only)
   - 패널 확장 버튼(와이드 토글) + 사이즈 기억
   - 계산기: 키패드(0~9, ., + - * /, ( ), =, C, ⌫), 실시간 결과, 히스토리(최근 10개)
   - 결과 클릭시 복사, 더블클릭 시 현재 포커스 입력칸에 붙여넣기
========================================================= */
(() => {
  'use strict';
  const $ = (s, b=document) => b.querySelector(s);
  const $$ = (s, b=document) => Array.from(b.querySelectorAll(s));

  const panel = $('#toolsPanel');
  const fab   = $('#toolsToggle');
  if (!panel || !fab) return;

  /* ---------- 패널 확장(와이드) 토글 ---------- */
  // 상단 우측에 확장 버튼 주입
  let expandBtn = $('.tools-expand', panel);
  if (!expandBtn) {
    expandBtn = document.createElement('button');
    expandBtn.className = 'tools-expand';
    expandBtn.type = 'button';
    expandBtn.textContent = '↔ 확장';
    panel.appendChild(expandBtn);
  }
  // 이전 상태 복원
  try {
    if (localStorage.getItem('tools.size') === 'wide') {
      panel.classList.add('wide');
      expandBtn.textContent = '↔ 축소';
    }
  } catch {}
  // 토글 동작
  expandBtn.addEventListener('click', () => {
    const wide = panel.classList.toggle('wide');
    expandBtn.textContent = wide ? '↔ 축소' : '↔ 확장';
    try { localStorage.setItem('tools.size', wide ? 'wide' : 'normal'); } catch {}
  });

  /* ---------- 현재 포커스 입력 추적(붙여넣기 용) ---------- */
  let lastFocusedInput = null;
  document.addEventListener('focusin', (e) => {
    const el = e.target;
    const tag = el?.tagName?.toLowerCase();
    if (tag === 'input' || tag === 'textarea') lastFocusedInput = el;
  });

  /* ---------- 유틸 ---------- */
  function toNum(v) {
    if (v == null) return NaN;
    let s = String(v).trim().replace(/[, ]/g,'').replace(/원|₩/g,'');
    if (s.includes('만')) { s = s.replace(/만/g,''); const f = parseFloat(s); return isNaN(f) ? NaN : Math.round(f*10000); }
    const n = parseFloat(s); return isNaN(n) ? NaN : n;
  }
  function fmtWon(n) {
    if (n == null || isNaN(n)) return '-';
    const s = Math.round(n).toString();
    return s.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '원';
  }
  function safeEval(expr) {
    if (!expr) return NaN;
    const cleaned = String(expr).replace(/[, ]/g,'').replace(/원|만|₩/g,'');
    if (!/^[0-9+\-*/().]+$/.test(cleaned)) return NaN;
    try { const v = Function(`"use strict";return (${cleaned});`)(); return Number.isFinite(v) ? v : NaN; }
    catch { return NaN; }
  }

  /* ---------- 계산기 업그레이드 ---------- */
  const calcView = $('.tool-view[data-tool="calc"]', panel);
  const exprInput = $('#toolCalcExpr', calcView);
  const runBtn    = $('#toolCalcRun',  calcView);
  const out       = $('#toolCalcResult', calcView);

  if (calcView && exprInput && out) {
    // 1) 키패드 주입
    const pad = document.createElement('div');
    pad.className = 'tool-calc-pad';
    pad.innerHTML = [
      '7','8','9','/',
      '4','5','6','*',
      '1','2','3','-',
      '0','.', '(', ')',
      'C','⌫','+','=',
    ].map(k => {
      const cls = (['+','-','*','/','(',')','='].includes(k) ? 'op' : '') +
                  (k === '=' ? ' act' : '') + (k === 'C' ? ' warn': '') + (k==='⌫'?' warn':'');
      return `<button type="button" data-key="${k}" class="${cls}">${k}</button>`;
    }).join('');
    calcView.appendChild(pad);

    // 2) 히스토리 영역 주입
    const log = document.createElement('div');
    log.className = 'tool-calc-log';
    log.setAttribute('aria-label','계산 히스토리');
    calcView.appendChild(log);

    // 3) 히스토리 로직
    const HIST_KEY = 'tools.calc.history';
    let history = [];
    try { history = JSON.parse(localStorage.getItem(HIST_KEY) || '[]'); } catch { history = []; }
    function pushHistory(expr, val) {
      if (!expr || isNaN(val)) return;
      history.unshift({ expr, val: Math.round(val) });
      history = history.slice(0, 10);
      try { localStorage.setItem(HIST_KEY, JSON.stringify(history)); } catch {}
      renderHistory();
    }
    function renderHistory() {
      log.innerHTML = history.map(h =>
        `<div class="item" data-expr="${h.expr}">
           <span class="expr">${h.expr}</span>
           <span class="val">${fmtWon(h.val)}</span>
         </div>`
      ).join('') || '<div class="item"><span class="expr">기록 없음</span><span class="val"></span></div>';
    }
    renderHistory();
    log.addEventListener('click', (e) => {
      const item = e.target.closest('.item[data-expr]');
      if (!item) return;
      exprInput.value = item.dataset.expr;
      exprInput.dispatchEvent(new Event('input', { bubbles:true }));
      exprInput.focus();
    });

    // 4) 결과 표시/복사/붙여넣기 편의
    function showResult() {
      const val = safeEval(exprInput.value);
      out.textContent = '결과: ' + (isNaN(val) ? '오류' : fmtWon(val));
      return val;
    }
    // 실시간 결과
    exprInput.addEventListener('input', showResult);
    // Enter = 실행 저장
    exprInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        const v = showResult();
        if (!isNaN(v)) pushHistory(exprInput.value, v);
      }
    });
    runBtn?.addEventListener('click', () => {
      const v = showResult();
      if (!isNaN(v)) pushHistory(exprInput.value, v);
    });
    // 클릭 = 복사, 더블클릭 = 현재 입력칸 붙여넣기
    out.addEventListener('click', async () => {
      const txt = out.textContent.replace('결과:','').trim();
      try { await navigator.clipboard.writeText(txt); } catch {}
    });
    out.addEventListener('dblclick', () => {
      if (!lastFocusedInput) return;
      const n = toNum(out.textContent);
      const val = isNaN(n) ? '' : String(Math.round(n));
      lastFocusedInput.value = val;
      try { lastFocusedInput.dispatchEvent(new Event('input', {bubbles:true})); } catch {}
      lastFocusedInput.focus();
    });

    // 5) 키패드 동작
    pad.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-key]');
      if (!btn) return;
      const k = btn.dataset.key;
      if (k === 'C') {
        exprInput.value = '';
      } else if (k === '⌫') {
        exprInput.value = exprInput.value.slice(0, -1);
      } else if (k === '=') {
        const v = showResult();
        if (!isNaN(v)) pushHistory(exprInput.value, v);
      } else {
        exprInput.value += k;
      }
      exprInput.dispatchEvent(new Event('input', {bubbles:true}));
      exprInput.focus();
    });

    // 초기 표시
    showResult();
  }
})();

/* =========================================================
   [추가] 쉬운 한글 툴팁 시스템 (append-only)
   - 정적 버튼: ID 매핑으로 title/aria-label 주입
   - 동적 테이블: 헤더명과 셀 위치를 매칭해 의미 있는 툴팁 부여
   - 서브 도구(플로팅 패널): 탭/버튼/입력 컨트롤에 설명 부여
   - 기존 코드/기능 영향 없음
========================================================= */
(function initEasyTooltips(){
  'use strict';

  // ─────────────────────────────────────
  // 유틸: title/aria-label 동시 설정
  function setTip(el, msg) {
    if (!el || !msg) return;
    if (!el.getAttribute('title')) el.setAttribute('title', msg);       // 기존 title 있으면 보존
    if (!el.getAttribute('aria-label')) el.setAttribute('aria-label', msg);
  }

  // ─────────────────────────────────────
  // (A) 정적 영역 버튼/입력 툴팁
  function applyStaticTips(){
    const byId = {
      // 헤더 영역
      btnCopyNext:        '현재 월 데이터를 “다음 달”로 복사합니다.',
      btnToggleEdit:      '편집 모드 전환(항목 추가/삭제/정렬).',
      btnSave:            '현재 화면 데이터를 저장합니다.',
      btnManage:          '데이터 관리 페이지로 이동합니다.',
      btnAddSection:      '새 카테고리(섹션)을 추가합니다.',
      btnDashboard:       '대시보드로 이동합니다.',
      btnLoad:            '선택한 연·월 데이터를 불러옵니다.',
      selectYear:         '조회/저장할 연도를 선택합니다.',
      selectMonth:        '조회/저장할 월을 선택합니다.',
      // 내보내기/백업
      btnExportXlsxReport:'엑셀(xlsx) 보고용 파일로 내보냅니다.',
      btnBackupMenu:      '백업/복구/자동백업 설정 메뉴를 엽니다.',
      btnBackupNow:       '현재 월 데이터를 서버에 스냅샷 백업합니다.',
      btnDownloadBackup:  '현재 월 데이터를 JSON 파일로 내려받습니다.',
      chkAutoBackupDaily: '하루 1회 자동으로 서버 백업을 수행합니다.',
      btnShowBackupDays:  '백업된 날짜 목록을 확인합니다.',
      btnBackupAllNow:    '모든 파일을 한 번에 서버 백업합니다.',
      btnRunAutoBackupNow:'지금 즉시 “전체 파일” 자동백업을 1회 실행합니다.',
      // 백업 정리(보관기간)
      inpCleanupDays:     '며칠 지난 백업을 자동 삭제할지 설정합니다.',
      inpKeepMinMonth:    '월별 백업 중 최신 N개는 무조건 보존합니다.',
      inpKeepMinFull:     '전체 백업 중 최신 N개는 무조건 보존합니다.',
      chkAutoCleanupDaily:'하루 1회 자동으로 오래된 백업을 정리합니다.',
      chkCleanupAfterBackup:'백업 직후 즉시 정리를 실행합니다.',
      btnRunCleanupNow:   '지금 즉시 백업 정리를 실행합니다.',
      // 스크롤 컨트롤
      btnScrollTop:       '맨 위로 이동합니다.',
      btnScrollBottom:    '맨 아래로 이동합니다.',
      // 플로팅 도구(FAB)
      toolsToggle:        '도구 열기/닫기 (Alt+D).'
    };
    Object.entries(byId).forEach(([id,msg]) => setTip(document.getElementById(id), msg));

    // 플로팅 패널 확장 버튼(동적으로 생성됨) — 있으면 툴팁 부여
    const expandBtn = document.querySelector('#toolsPanel .tools-expand');
    if (expandBtn) setTip(expandBtn, '패널 크기 확장/축소');

    // 플로팅 패널 탭 버튼들
    document.querySelectorAll('.tools-tabs .tool-tab').forEach(tab=>{
      const key = tab.getAttribute('data-tool');
      const map = {
        calc:'사칙연산 계산기',
        percent:'퍼센트/부가세 계산',
        split:'금액 N등분(분할)',
        date:'날짜 보정·계산',
        format:'숫자 단위/포맷 변환',
        loan:'할부(원리금균등) 계산'
      };
      if (map[key]) setTip(tab, map[key]);
    });

    // 서브 도구 뷰 내 버튼/컨트롤
    setTip(document.getElementById('toolCalcRun'), '=');
    document.querySelectorAll('[data-copy]').forEach(b=>setTip(b,'표시된 값을 클립보드로 복사'));
    document.querySelectorAll('[data-paste]').forEach(b=>setTip(b,'현재 커서가 있는 입력칸에 붙여넣기'));

    setTip(document.getElementById('toolPctVat10'),'기준 금액에 10% 더하기/빼기 자동 계산');
    setTip(document.getElementById('toolSplitRun'),'총 금액을 N등분으로 나눕니다');
    setTip(document.getElementById('toolDateClamp'),'해당 월의 1~말일 범위로 보정합니다');
    setTip(document.getElementById('toolDateAdd'),'입력한 일수에 오프셋을 더해 결과를 표시합니다');
    setTip(document.getElementById('toolLoanRun'),'원리금균등 방식으로 월 납입금/총이자를 계산합니다');
  }

  // ─────────────────────────────────────
  // (B) 동적 테이블(카드) 툴팁: 헤더명 기반으로 의미 부여
  function applyTableTips(){
    document.querySelectorAll('.card table').forEach(table => {
      const headers = Array.from(table.querySelectorAll('thead th')).map(th => (th.textContent||'').trim());

      table.querySelectorAll('tbody tr').forEach(tr => {
        Array.from(tr.children).forEach((td, colIdx) => {
          const head = headers[colIdx] || '';
          // 1) 체크박스류
          const cb = td.querySelector('input[type="checkbox"]');
          if (cb) {
            if (head === '완료')          setTip(cb, '완료 처리(미완료 카운트에서 제외)');
            else if (head === '계산 제외') setTip(cb, '총액·소계 계산에서 제외');
            else if (cb.classList.contains('del-checkbox')) setTip(cb, '삭제 예정(저장 시 제거)');
          }
          // 2) 입력/버튼류
          const inpText = td.querySelector('input[type="text"]');
          const inpNum  = td.querySelector('input[type="number"]');
          const ta      = td.querySelector('textarea');
          const btnUp   = td.querySelector('button:contains("↑")'); // 일부 브라우저 호환X → 아래에서 보강
          const btnDown = td.querySelector('button:contains("↓")');

          if (head === '은행/항목' && inpText) setTip(inpText, '은행명 또는 항목명을 입력합니다.');
          if (head === '날짜' && inpNum)       setTip(inpNum, '해당 월의 일(1~말일)을 입력합니다.');
          if (head === '금액' && inpText)      setTip(inpText, '숫자만 입력(포커스 아웃 시 쉼표 적용).');
          if (head === '메모' && ta)           setTip(ta, '메모 입력(줄바꿈 가능, 자동 높이 조절).');

          // 편집 모드 전용: 순서 이동/항목 추가
          if (head === '순서 이동') {
            const btns = td.querySelectorAll('button');
            if (btns[0]) setTip(btns[0], '위로 이동');
            if (btns[1]) setTip(btns[1], '아래로 이동');
          }
        });

        // 행 내부 “항목 추가” 버튼(편집 모드 헤더의 h2 내) 보강
        const addBtn = tr.closest('.card')?.querySelector('.btnAddItem');
        if (addBtn) setTip(addBtn, '현재 카테고리에 새 항목을 추가합니다.');
      });
    });
  }

  // ─────────────────────────────────────
  // (C) 안전 훅: renderCards/updateAll 이후 자동 적용
  function safeHook(targetName, applier){
    const key = `__orig_${targetName}_TIP`;
    if (typeof window[targetName] === 'function' && !window[key]) {
      window[key] = window[targetName];
      window[targetName] = function(){
        const r = window[key].apply(this, arguments);
        try { applier(); } catch(e){ console.error(`[TIP:${targetName}]`, e); }
        return r;
      };
    }
  }

  // 최초 적용 + 훅 설치
  function applyAll(){
    applyStaticTips();
    applyTableTips();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', applyAll);
  } else {
    applyAll();
  }
  safeHook('renderCards', applyAll);
  safeHook('updateAll',  applyAll);

  // 폴백: DOM 변화 감지(예: 외부 코드가 직접 테이블 변경 시)
  try {
    const obs = new MutationObserver(()=>applyTableTips());
    const cc = document.getElementById('cardsContainer');
    if (cc) obs.observe(cc, { childList:true, subtree:true });
  } catch(e){}
})();

/* =========================================================
 * [모바일 계산기 키보드 억제 패치 - 전체 도구 확장판]  — append-only
 *  - 터치(모바일) 기기에서 도구 패널의 입력칸 포커스 시 소프트 키보드가 자동으로 뜨는 문제 방지
 *  - 각 입력칸 옆에 '키보드 사용/숨김' 토글 버튼을 동적으로 생성 (HTML 무수정)
 *  - 기존 커스텀 계산기 자판(버튼) 및 내부 로직과 충돌 없음 (프로그램적 value 변경은 그대로 가능)
 *  - 데스크톱(마우스 환경)에서는 기본적으로 억제를 끔
 * ========================================================= */
(function mobileToolsKeyboardSuppressAll(){
  // 한국어 주석: 터치(모바일) 환경 감지
  const isTouch = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);

  // 한국어 주석: 대상 입력칸 목록 (존재하는 것만 대상으로 동작)
  const inputSelectors = [
    '#toolCalcExpr',         // 사칙연산
    '#toolPctBase', '#toolPctRate', // 퍼센트/부가세
    '#toolSplitTotal', '#toolSplitParts', // 분할
    '#toolDateDay', '#toolDateOffset',    // 날짜
    '#toolFmtInput',                        // 단위/포맷
    '#toolLoanP', '#toolLoanR', '#toolLoanN' // 대출
  ];

  // 한국어 주석: 중복 생성 방지용 식별자
  const TOGGLE_ID_PREFIX = 'btnKbdToggle__';

  // 한국어 주석: 입력칸 1개에 대해 억제 토글을 붙이고 상태를 제어하는 헬퍼
  function attachSuppressToggle(inputEl){
    if (!inputEl || inputEl.dataset.kbdToggleBound === '1') return;
    inputEl.dataset.kbdToggleBound = '1';

    // 이미 토글이 있다면 넘어감
    const toggleId = TOGGLE_ID_PREFIX + inputEl.id;
    if (document.getElementById(toggleId)) return;

    // 토글 버튼 생성 (기존 버튼 스타일 재사용: .btn.sub)
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.id = toggleId;
    toggle.className = 'btn sub';
    toggle.style.marginLeft = '6px';
    toggle.title = '모바일 키보드 표시/숨김';
    toggle.setAttribute('aria-controls', inputEl.id);

    // 한국어 주석: 억제(on)=키보드 숨김, 해제(off)=키보드 사용
    function setSuppressed(on){
      // readonly + inputmode="none" 조합으로 iOS/Android 모두에서 키보드 억제
      inputEl.readOnly = on;
      inputEl.setAttribute('inputmode', on ? 'none' : (inputEl.type === 'number' ? 'numeric' : 'text'));
      inputEl.setAttribute('aria-readonly', on ? 'true' : 'false');

      // 억제 중에도 '포커스' 자체는 허용(붙여넣기 등 lastFocusedInput 추적과 충돌 방지)
      // → readonly 상태에서는 일반적으로 소프트 키보드가 뜨지 않음

      updateLabel();
    }
    function updateLabel(){
      toggle.textContent = inputEl.readOnly ? '키보드 사용' : '키보드 숨김';
    }

    // 기본 상태: 터치 기기는 숨김 ON, 데스크톱은 OFF
    setSuppressed(!!isTouch);

    // 토글 버튼 동작
    toggle.addEventListener('click', () => {
      const next = !inputEl.readOnly;  // 현재가 사용이면 → 숨김, 숨김이면 → 사용
      setSuppressed(next);
      if (!inputEl.readOnly) {
        // '키보드 사용' 상태로 바뀐 경우, 즉시 입력 가능하도록 포커스
        try {
          inputEl.focus();
          if (typeof inputEl.setSelectionRange === 'function') {
            const len = String(inputEl.value ?? '').length;
            inputEl.setSelectionRange(len, len);
          }
        } catch(e){}
      } else {
        // '키보드 숨김' 상태로 바뀐 경우, 키보드 내리기
        try { inputEl.blur(); } catch(e){}
      }
    });

    // 입력칸 바로 뒤에 버튼 삽입(HTML 수정 없이 UI 연결)
    inputEl.insertAdjacentElement('afterend', toggle);
  }

  // 한국어 주석: 실제로 DOM에 존재하는 입력칸에만 적용
  inputSelectors.forEach(sel => {
    const el = document.querySelector(sel);
    if (el) attachSuppressToggle(el);
  });

  // 한국어 주석: 혹시 탭 전환 등으로 늦게 렌더링되는 입력칸이 있다면, 패널 클릭 시 1회 보정
  // (중복 부착 방지를 위해 dataset 플래그 사용)
  const toolsPanel = document.getElementById('toolsPanel');
  if (toolsPanel) {
    toolsPanel.addEventListener('click', () => {
      inputSelectors.forEach(sel => {
        const el = document.querySelector(sel);
        if (el) attachSuppressToggle(el);
      });
    });
  }
})();

/* =========================================================
 * [모바일 키보드 억제 — 계산기별(도구별) 일괄 토글판]  — append-only
 *  - PC: 기본 '사용(키보드 표시)', 모바일: 기본 '숨김(키보드 비표시)'
 *  - 각 계산기(도구)마다 1개의 토글 버튼으로 해당 도구의 모든 입력칸을 일괄 제어
 *  - 기존 커스텀 자판/내부 로직 영향 없음, 기존 코드 수정/삭제 없음
 *  - 이전에 추가했던 '입력칸 개별 토글 버튼(아이디가 btnKbdToggle__*)'은 런타임에서만 정리
 * ========================================================= */
(function mobileKeyboardGroupToggle(){
  // 한국어 주석: 터치(모바일) 환경 감지
  const isTouch = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);

  // 한국어 주석: "각 계산기(도구)"별로 묶을 입력칸들 정의
  // - 존재하는 요소만 자동 적용되며, 없는 요소는 무시
  const GROUPS = [
    { name: 'calc',  label: '일반 계산기',  inputs: ['#toolCalcExpr'] },
    { name: 'pct',   label: '퍼센트/부가세', inputs: ['#toolPctBase', '#toolPctRate'] },
    { name: 'split', label: '분할/할부',     inputs: ['#toolSplitTotal', '#toolSplitParts'] },
    { name: 'date',  label: '날짜 계산',     inputs: ['#toolDateDay', '#toolDateOffset'] },
    { name: 'fmt',   label: '단위/포맷',     inputs: ['#toolFmtInput'] },
    { name: 'loan',  label: '대출 계산',     inputs: ['#toolLoanP', '#toolLoanR', '#toolLoanN'] },
  ];

  const GROUP_TOGGLE_PREFIX = 'btnKbdToggleGroup__';
  const LEGACY_INPUT_TOGGLE_PREFIX = 'btnKbdToggle__'; // 이전 개별 토글 버튼(있다면 정리)

  // 한국어 주석: 개별 입력칸의 키보드 억제/해제 설정 함수
  function setInputSuppressed(inputEl, on){
    inputEl.readOnly = on;
    // 숫자 입력칸은 'numeric', 그 외는 'text'로 기본 복구
    const fallbackMode = (inputEl.type === 'number') ? 'numeric' : 'text';
    inputEl.setAttribute('inputmode', on ? 'none' : fallbackMode);
    inputEl.setAttribute('aria-readonly', on ? 'true' : 'false');
  }

  // 한국어 주석: 개별 입력칸에서 억제 중에는 터치 시 키보드가 뜨지 않도록 방어
  function bindBlockers(inputEl, isGroupSuppressedRef){
    // 모바일 터치만 차단 (데스크톱 마우스엔 영향 최소화)
    inputEl.addEventListener('touchstart', (e) => {
      if (isGroupSuppressedRef.value) { e.preventDefault(); try{ inputEl.blur(); }catch(_){} }
    }, { passive: false });

    inputEl.addEventListener('mousedown', (e) => {
      // 2-in-1(터치+마우스) 환경 고려: 터치 환경에서만 방지
      if (isTouch && isGroupSuppressedRef.value) { e.preventDefault(); try{ inputEl.blur(); }catch(_){} }
    });
  }

  // 한국어 주석: 그룹(=각 계산기) 토글을 생성하고 동작하도록 연결
  function attachGroupToggle(group){
    // 입력 요소 수집(존재하는 것만)
    const els = group.inputs
      .map(sel => document.querySelector(sel))
      .filter(Boolean);

    if (els.length === 0) return; // 해당 그룹에 렌더된 입력칸이 없다면 스킵

    // 이전에 생성된 '개별 입력 토글 버튼'이 있다면 정리 (코드 수정 없이 런타임에서만 제거)
    document.querySelectorAll(`[id^="${LEGACY_INPUT_TOGGLE_PREFIX}"]`).forEach(btn => btn.remove());

    // 이미 그룹 토글이 붙어 있으면 중복 생성 방지
    const toggleId = GROUP_TOGGLE_PREFIX + group.name;
    if (document.getElementById(toggleId)) return;

    // 토글 버튼 생성 (기존 버튼 스타일 재사용: .btn.sub)
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.id = toggleId;
    toggle.className = 'btn sub';
    toggle.style.marginLeft = '8px';
    toggle.title = `${group.label} 입력칸의 모바일 키보드 표시/숨김 전환`;
    // 상태 저장(참조용 객체로), 기본: 모바일=숨김(true), PC=사용(false)
    const state = { value: isTouch ? true : false };

    // 라벨 업데이트
    function updateLabel(){
      // 숨김(true) → '키보드 사용' / 사용(false) → '키보드 숨김'
      toggle.textContent = (state.value ? '키보드 사용' : '키보드 숨김');
    }

    // 그룹 전체 억제/해제 적용
    function setGroupSuppressed(on){
      state.value = on;
      els.forEach(el => setInputSuppressed(el, on));
      updateLabel();
    }

    // 최초 한 번: 기본 상태 적용
    setGroupSuppressed(state.value);

    // 입력칸 방어 이벤트 바인딩(그룹 상태 참조)
    els.forEach(el => bindBlockers(el, state));

    // 토글 동작
    toggle.addEventListener('click', () => {
      const next = !state.value;  // 현재 숨김이면 → 사용, 사용이면 → 숨김
      setGroupSuppressed(next);
      if (!state.value) {
        // '사용'으로 전환 시, 첫 입력칸에 포커스 이동 (즉시 키보드 노출)
        try {
          const first = els[0];
          first.focus();
          if (typeof first.setSelectionRange === 'function') {
            const len = String(first.value ?? '').length;
            first.setSelectionRange(len, len);
          }
        } catch(_) {}
      } else {
        // '숨김'으로 전환 시, 모든 입력칸 포커스 해제(키보드 내리기)
        els.forEach(el => { try { el.blur(); } catch(_){} });
      }
    });

    // 토글 버튼 부착 위치: 해당 그룹의 첫 입력칸 바로 뒤
    els[0].insertAdjacentElement('afterend', toggle);
  }

  // 한국어 주석: 초기 부착
  GROUPS.forEach(attachGroupToggle);

  // 한국어 주석: 탭 전환/지연 렌더링 대비 - 도구 패널 클릭 시 재확인(중복 부착 방지됨)
  const toolsPanel = document.getElementById('toolsPanel');
  if (toolsPanel) {
    toolsPanel.addEventListener('click', () => {
      GROUPS.forEach(attachGroupToggle);
    });
  }
})();

/* =========================================================
 * [PC 기본값 '사용' 강제 오버라이더] — append-only (기존 코드 무수정)
 *  - 모바일은 그대로 '숨김' 시작
 *  - PC(데스크톱/노트북)는 항상 '사용'으로 시작하도록 보정
 *  - 이전 '계산기별 그룹 토글' 패치가 만들어 둔 버튼/상태를 클릭으로 동기화
 * ========================================================= */
(function enforcePcDefaultUse(){
  // 한국어 주석: 모바일 UA만 '모바일'로 간주 (터치 지원되는 PC는 모바일 아님)
  const ua = navigator.userAgent || navigator.vendor || '';
  const isMobileUA = /Android|iPhone|iPad|iPod|Mobile/i.test(ua);

  if (isMobileUA) return; // 모바일은 기본값 '숨김' 유지

  // 한국어 주석: 각 계산기(도구) 그룹 정의 — 기존 패치의 그룹 아이디와 동일
  const GROUPS = [
    { name: 'calc',  inputs: ['#toolCalcExpr'] },
    { name: 'pct',   inputs: ['#toolPctBase', '#toolPctRate'] },
    { name: 'split', inputs: ['#toolSplitTotal', '#toolSplitParts'] },
    { name: 'date',  inputs: ['#toolDateDay', '#toolDateOffset'] },
    { name: 'fmt',   inputs: ['#toolFmtInput'] },
    { name: 'loan',  inputs: ['#toolLoanP', '#toolLoanR', '#toolLoanN'] },
  ];

  // 한국어 주석: 그룹 내 첫 번째로 존재하는 입력칸 찾기
  function firstExistingInput(selList){
    for (const sel of selList){
      const el = document.querySelector(sel);
      if (el) return el;
    }
    return null;
  }

  // 한국어 주석: 그룹 상태가 '숨김'(readOnly=true)이면 토글 버튼을 클릭해 '사용'으로 전환
  function ensureUseForGroup(group){
    const input = firstExistingInput(group.inputs);
    if (!input) return;
    if (input.readOnly) { // 현재 숨김 상태로 시작한 경우
      const btn = document.getElementById('btnKbdToggleGroup__' + group.name);
      if (btn) btn.click(); // 내부 상태/라벨까지 함께 동기화
    }
  }

  // 한국어 주석: 초기 1회 + 지연 렌더링/탭 전환 대비 재시도
  let tries = 0;
  const tick = () => {
    GROUPS.forEach(ensureUseForGroup);
    tries += 1;
    if (tries < 20) setTimeout(tick, 150); // 최대 약 3초 보정
  };

  // 페이지 로드 후 보정
  window.addEventListener('load', tick);
  // 도구 패널 전환/클릭 등 동적 렌더링에도 보정
  document.addEventListener('click', tick, { passive: true });
})();

/* ==============================
   v1.3.5 JS 보강: 아이콘 웹폰트 로딩 안정화
   - HTML/기존 코드 수정 없이, 런타임에 link 주입
   - 폰트 로딩 완료시 html에 .icons-ready 클래스 부여
============================== */
(function ensureIconFonts(){
  try {
    // 1) 구글 아이콘 폰트 & Pretendard 링크를 <head>에 주입
    const head = document.head;
    const linkIcon = document.createElement('link');
    linkIcon.rel = 'stylesheet';
    linkIcon.href =
      'https://fonts.googleapis.com/css2?family=Material+Symbols+Rounded:opsz,wght,FILL,GRAD@20..48,400,0,0';
    head.appendChild(linkIcon);

    const linkPret = document.createElement('link');
    linkPret.rel = 'stylesheet';
    linkPret.href =
      'https://cdn.jsdelivr.net/gh/orioncactus/pretendard/dist/web/static/pretendard.css';
    head.appendChild(linkPret);

    // 2) 아이콘 폰트가 실제로 사용 가능해지는 시점을 감지
    const ready = Promise.race([
      document.fonts.load('24px "Material Symbols Rounded"'),
      new Promise(resolve => setTimeout(resolve, 3000)) // 3초 타임아웃(네트워크 이슈 대비)
    ]);

    ready.then(() => {
      // 3) 로딩 완료 → 아이콘 표시
      document.documentElement.classList.add('icons-ready');
    });
  } catch (e) {
    // 실패해도 기능 영향 없음(아이콘만 미표시)
    console.warn('Icon font inject failed:', e);
  }
})();

/* ================================
   v1.2.9 JS 핫픽스 (추가만)
   - 1) applyTableTips에서 :contains 사용으로 난 에러 우회
   - 2) 도구 패널 닫힘 시 inert 처리 + 포커스 반환으로 a11y 경고 제거
   ================================= */

/* 1) 안전한 테이블 팁 적용기: 기존 함수가 있다면 덮어써서 오류 방지
   - 기존 로직을 망가뜨리지 않도록 '텍스트가 ↑/↓인 버튼에 title만 부여' 최소 동작 수행
*/
(function () {
  if (typeof window.applyTableTips === 'function') {
    console.info('[patch] applyTableTips 안전 버전으로 오버라이드');
  }
  window.applyTableTips = function safeApplyTableTips() {
    try {
      document.querySelectorAll('.card table').forEach(tbl => {
        tbl.querySelectorAll('button').forEach(btn => {
          const t = (btn.textContent || '').trim();
          // 한국어 주석: ↑/↓ 화살표 버튼에 접근성 타이틀 부여
          if (t === '↑' && !btn.title) btn.title = '행을 위로 이동';
          if (t === '↓' && !btn.title) btn.title = '행을 아래로 이동';
        });
      });
    } catch (e) {
      console.warn('[patch:applyTableTips] 처리 중 오류', e);
    }
  };
})();

// tools panel 상태 저장/복원 (초기화 스크립트 내부 어딘가에)
const toolsToggle = document.getElementById('toolsToggle');
const toolsPanel  = document.getElementById('toolsPanel');
const tabs = Array.from(document.querySelectorAll('.tool-tab'));
const views = Array.from(document.querySelectorAll('.tool-view'));

function setToolsOpen(open){
  toolsPanel.classList.toggle('open', open);
  toolsPanel.setAttribute('aria-hidden', String(!open));
  toolsToggle.setAttribute('aria-expanded', String(open));
  localStorage.setItem('toolsOpen', open ? '1' : '0');
}
function activateTool(name){
  tabs.forEach(t=>t.classList.toggle('active', t.dataset.tool===name));
  views.forEach(v=>v.classList.toggle('active', v.dataset.tool===name));
  localStorage.setItem('toolsActive', name);
}

// 처음 로드 시 복원
setToolsOpen(localStorage.getItem('toolsOpen')==='1');
const last = localStorage.getItem('toolsActive');
if (last) activateTool(last);

// 탭 클릭 핸들러에 추가
tabs.forEach(t=>{
  t.addEventListener('click', ()=>{
    activateTool(t.dataset.tool);
  });
});

// 예시 아이디어: 목록 가상화(필요부만 렌더)
function renderBackups(list, limit = 30) {
  const wrap = document.querySelector('#backupList');
  wrap.innerHTML = '';
  const frag = document.createDocumentFragment();
  list.slice(0, limit).forEach(item => frag.appendChild(makeRow(item)));
  wrap.appendChild(frag);

  if (list.length > limit) {
    const more = document.createElement('button');
    more.textContent = `더보기 (${list.length - limit})`;
    more.onclick = () => {
      const frag2 = document.createDocumentFragment();
      list.slice(limit).forEach(item => frag2.appendChild(makeRow(item)));
      wrap.appendChild(frag2);
      more.remove();
    };
    wrap.appendChild(more);
  }
}

// 공용 붙여넣기 유틸
function pasteToFocusedInput(text){
  const el = document.activeElement;
  if (!el) return false;
  const tag = (el.tagName || '').toLowerCase();
  if (tag==='input' || tag==='textarea') {
    const start = el.selectionStart ?? el.value.length;
    const end   = el.selectionEnd   ?? el.value.length;
    const v = el.value || '';
    el.value = v.slice(0,start) + text + v.slice(end);
    el.dispatchEvent(new Event('change', {bubbles:true}));
    el.dispatchEvent(new Event('blur', {bubbles:true})); // 금액 칸 포맷팅 트리거
    return true;
  }
  return false;
}

// data-paste 버튼 공통 핸들러에 fallback 추가
document.addEventListener('click', (e)=>{
  const btn = e.target.closest('button[data-paste]');
  if (!btn) return;
  const sel = btn.getAttribute('data-paste');
  const out = document.querySelector(sel);
  const text = out ? (out.textContent||'').replace(/^.*?:\s*/,'') : '';
  if (!pasteToFocusedInput(text) && out) {
    // 포커스 대상이 없으면 기존 방식으로
    const target = document.querySelector(sel);
    if (target) pasteToFocusedInput(target.textContent||'');
  }
});

// ────────────────────────────────
// 첫 접속 시 환영 플로팅 알림 (24시간 TTL)
// ────────────────────────────────
document.addEventListener("DOMContentLoaded", function () {
  try {
    // 한국어 주석: '언제 보았는지' 시각(ms) 저장
    const KEY_TS = "welcomeShownAt";     // 새 키: 마지막 노출 시각(ms)
    const LEGACY = "welcomeShown";       // 기존 부울 키(호환용)
    const DAY_MS = 24 * 60 * 60 * 1000;  // 24시간
    const now = Date.now();

    // 과거에 부울만 저장돼 있던 경우 → 오늘 본 것으로 간주(중복 노출 방지)
    if (!localStorage.getItem(KEY_TS) && localStorage.getItem(LEGACY)) {
      localStorage.setItem(KEY_TS, String(now));
    }

    const last = Number(localStorage.getItem(KEY_TS) || "0");
    const expired = !last || (now - last) >= DAY_MS;

    if (expired) {
      // 24시간 경과 또는 기록 없음 → 다시 노출
      showFloatingWelcome("환영합니다! 현재 환경이 자동 설정되었습니다 🎉");
      localStorage.setItem(KEY_TS, String(now));
      localStorage.setItem(LEGACY, "true"); // 레거시 키도 계속 유지(호환)
    }
  } catch (e) {
    // 로컬스토리지 미지원/오류 대비(조용히 로그만 남김)
    console.warn("[welcome] localStorage 접근 실패:", e);
  }
});

// 플로팅 알림 함수
function showFloatingWelcome(message) {
  const div = document.createElement("div");
  div.className = "floating-welcome";
  div.textContent = message;
  document.body.appendChild(div);

  setTimeout(() => {
    div.classList.add("show");
  }, 100); // 애니메이션 자연스럽게

  setTimeout(() => {
    div.classList.remove("show");
    setTimeout(() => div.remove(), 1000);
  }, 4000);
}

/* ================================
 * [UX 업그레이드 패치 AIO] (append-only)
 * - 모바일 금액 입력 키보드 토글
 * - 날짜 입력 실시간 보정 + 달력 버튼(flatpickr)
 * - 섹션 카드 드래그 재정렬 + 저장
 * ================================ */
(function UXUpgrades(){
  // 한국어 주석: 모바일 디바이스 판별(간단)
  const isMobile = () => /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);

  // ─────────────────────────────────────────
  // 1) 모바일 금액 입력: 기본 키보드 억제 + '키보드 열기' 버튼
  // ─────────────────────────────────────────
  function enhanceAmountInputs(){
    // 한국어 주석: 금액 칼럼은 항상 3번째 열(은행/항목, 날짜, 금액)
    const inputs = cardsContainer.querySelectorAll('td:nth-child(3) input[type="text"][placeholder="0"]');
    inputs.forEach(input => {
      if (input.dataset.kbEnhanced === '1') return;
      input.dataset.kbEnhanced = '1';

      if (isMobile()) {
        // 모바일에선 기본 키보드 팝업 억제(읽기전용) + 버튼으로만 열기
        input.readOnly  = true;
        input.inputMode = 'numeric'; // 숫자 키패드 힌트
        input.addEventListener('blur', () => { input.readOnly = true; });

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'kb-open-btn';
        btn.textContent = '키보드 열기';
        btn.addEventListener('click', (e) => {
          e.preventDefault();
          input.readOnly = false;               // 잠시 해제
          input.focus({ preventScroll: false }); // 포커스 → 키보드 팝업
          const len = input.value.length;        // 커서 맨뒤
          try { input.setSelectionRange(len, len); } catch(e){}
        });

        if (!input.nextElementSibling || !input.nextElementSibling.classList.contains('kb-open-btn')) {
          input.insertAdjacentElement('afterend', btn);
        }
      }
    });
  }

  // ─────────────────────────────────────────
  // 2) 날짜 입력: 실시간 유효성 + 토스트 + 달력 버튼(flatpickr)
  // ─────────────────────────────────────────
  let FP_READY = false, FP, FP_INPUT;

  // 한국어 주석: flatpickr 동적 로드(HTML 수정 없이 사용)
  function ensureFlatpickr(){
    return new Promise((resolve) => {
      if (window.flatpickr) { FP_READY = true; resolve(); return; }
      if (!document.getElementById('flatpickr-css')) {
        const link = document.createElement('link');
        link.id = 'flatpickr-css';
        link.rel = 'stylesheet';
        link.href = 'https://cdn.jsdelivr.net/npm/flatpickr/dist/flatpickr.min.css';
        document.head.appendChild(link);
      }
      if (!document.getElementById('flatpickr-js')) {
        const s = document.createElement('script');
        s.id = 'flatpickr-js';
        s.src = 'https://cdn.jsdelivr.net/npm/flatpickr';
        s.onload = () => { FP_READY = true; resolve(); };
        document.head.appendChild(s);
      } else {
        document.getElementById('flatpickr-js')
          .addEventListener('load', () => { FP_READY = true; resolve(); }, { once:true });
      }
    });
  }

  // 한국어 주석: 전역 1개짜리 유령 input에 flatpickr 부착 → 원하는 대상에 값만 반영
  function getOrCreateFP(){
    if (!FP_INPUT) {
      FP_INPUT = document.createElement('input');
      FP_INPUT.type = 'text';
      FP_INPUT.className = 'fp-ghost';
      FP_INPUT.style.position = 'fixed';
      FP_INPUT.style.left = '-9999px';
      FP_INPUT.style.top  = '0';
      document.body.appendChild(FP_INPUT);

      FP = flatpickr(FP_INPUT, {
        dateFormat: 'Y-m-d',
        clickOpens: true,
        allowInput: false,
      });
    }
    return FP;
  }

  // 한국어 주석: 특정 날짜 input 옆 '📅' 버튼 클릭 시 달력 열기
  function openCalendarFor(dateInput){
    ensureFlatpickr().then(() => {
      if (!FP_READY) return;
      const { year, month } = (typeof getActiveYearMonth === 'function')
        ? getActiveYearMonth()
        : (()=>{ const n=new Date(); return {year:n.getFullYear(), month:n.getMonth()+1}; })();
      const day = parseInt(dateInput.value, 10) || 1;

      const fp = getOrCreateFP();
      const base = new Date(year, month - 1, Math.min(day, getDaysInMonth(year, month)));
      fp.setDate(base, false);
      fp.config.onChange = [
        (sel) => {
          if (!sel || !sel[0]) return;
          const d = sel[0].getDate();
          // 기존 유효성 보정(clamp) 재활용
          dateInput.value = String(clampDateValue(d));
          // 기존 change 핸들러가 동작하도록 이벤트 전파
          dateInput.dispatchEvent(new Event('change', { bubbles: true }));
        }
      ];
      fp.open();
    });
  }

  function enhanceDateInputs(){
    const inputs = cardsContainer.querySelectorAll('input[type="number"][data-field="date"]');
    const { year, month } = (typeof getActiveYearMonth === 'function')
      ? getActiveYearMonth()
      : (()=>{ const n=new Date(); return {year:n.getFullYear(), month:n.getMonth()+1}; })();
    const last = getDaysInMonth(year, month);

    inputs.forEach(inp => {
      if (inp.dataset.dateEnhanced === '1') return;
      inp.dataset.dateEnhanced = '1';

      // 실시간 유효성(시각표시 + 토스트 한 번)
      inp.addEventListener('input', () => {
        const v = parseInt(inp.value, 10);
        const invalid = Number.isNaN(v) || v < 1 || v > last;
        inp.classList.toggle('input-invalid', invalid);
        if (invalid && inp.value !== '') {
          showToast(`이 달은 1~${last}일까지만 가능합니다.`);
        }
      });

      // 달력 버튼(📅) 추가
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'date-cal-btn';
      btn.setAttribute('aria-label', '달력 열기');
      btn.textContent = '📅';
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        openCalendarFor(inp);
      });
      if (!inp.nextElementSibling || !inp.nextElementSibling.classList.contains('date-cal-btn')) {
        inp.insertAdjacentElement('afterend', btn);
      }
    });
  }

  // ─────────────────────────────────────────
  // 3) 섹션(카테고리) 카드 드래그 재정렬 + 저장(Masonry 호환)
  // ─────────────────────────────────────────
  const ORDER_KEY = 'sectionOrder.v1';
  const loadOrder = () => { try { return JSON.parse(localStorage.getItem(ORDER_KEY) || '[]'); } catch { return []; } };
  const saveOrder = (arr) => { try { localStorage.setItem(ORDER_KEY, JSON.stringify(arr)); } catch {} };

  const getCardCategory = (card) => {
    const tb = card.querySelector('tbody[data-category]');
    return tb ? tb.dataset.category : null;
  };

  function applyOrderToDOM() {
    const order = loadOrder();
    if (!order.length) return;

    const cards = Array.from(cardsContainer.querySelectorAll('.card'));
    const byCat = new Map(cards.map(c => [getCardCategory(c), c]));
    const frag = document.createDocumentFragment();

    // 저장된 순서대로 먼저 붙이고
    order.forEach(cat => {
      const el = byCat.get(cat);
      if (el && el.parentNode === cardsContainer) frag.appendChild(el);
    });
    // 나머지(새 카테고리)는 뒤에
    cards.forEach(c => { if (!order.includes(getCardCategory(c))) frag.appendChild(c); });

    cardsContainer.appendChild(frag);

    setTimeout(() => { if (window.msnry) { msnry.reloadItems(); msnry.layout(); } }, 60);
  }

  function initCardDragReorder() {
    if (isEditing) return;                   // 편집 모드에선 비활성(충돌 방지)
    const cards = Array.from(cardsContainer.querySelectorAll('.card'));
    if (!cards.length) return;

    cards.forEach(card => {
      if (card.dataset.dragBound === '1') return;
      card.dataset.dragBound = '1';

      const handle = card.querySelector('h2') || card;
      handle.style.cursor = 'grab';
      handle.addEventListener('mousedown', () => handle.style.cursor = 'grabbing');
      handle.addEventListener('mouseup',   () => handle.style.cursor = 'grab');

      card.setAttribute('draggable', 'true');
      card.addEventListener('dragstart', (e) => {
        card.classList.add('card-dragging');
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', getCardCategory(card) || '');
      });
      card.addEventListener('dragend', () => {
        card.classList.remove('card-dragging');
        cardsContainer.querySelectorAll('.card.drop-indicator').forEach(el => el.classList.remove('drop-indicator'));
        // 현재 순서 저장
        const now = Array.from(cardsContainer.querySelectorAll('.card')).map(getCardCategory).filter(Boolean);
        saveOrder(now);
        if (window.msnry) { setTimeout(()=>{ msnry.reloadItems(); msnry.layout(); }, 20); }
      });
      card.addEventListener('dragover', (e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; });
      card.addEventListener('dragenter', () => card.classList.add('drop-indicator'));
      card.addEventListener('dragleave', () => card.classList.remove('drop-indicator'));
      card.addEventListener('drop', (e) => {
        e.preventDefault();
        card.classList.remove('drop-indicator');
        const draggingCat = e.dataTransfer.getData('text/plain');
        if (!draggingCat) return;
        const draggingEl = Array.from(cardsContainer.querySelectorAll('.card')).find(c => getCardCategory(c) === draggingCat);
        if (!draggingEl || draggingEl === card) return;
        // 대상 카드 '앞'으로 끼워 넣기
        cardsContainer.insertBefore(draggingEl, card);
      });
    });

    // 초기 렌더 시 저장된 순서 반영
    applyOrderToDOM();
  }

  // ─────────────────────────────────────────
  // 렌더 후 후처리(모듈 한 번에 실행)
  // ─────────────────────────────────────────
  function afterRender() {
    try { enhanceAmountInputs(); } catch(e) { console.warn(e); }
    try { enhanceDateInputs();   } catch(e) { console.warn(e); }
    try { initCardDragReorder(); } catch(e) { console.warn(e); }
  }

  // 기존 렌더 흐름에 안전하게 훅 연결(중복 방지 플래그)
  if (!window.__uxHooked) {
    window.__uxHooked = true;

    if (typeof window.renderCards === 'function') {
      const _orig = window.renderCards;
      window.renderCards = function() {
        const r = _orig.apply(this, arguments);
        setTimeout(afterRender, 0);  // DOM 반영 직후 한 틱 뒤
        return r;
      };
    }
    if (typeof window.updateAll === 'function') {
      const _origU = window.updateAll;
      window.updateAll = function() {
        const r = _origU.apply(this, arguments);
        setTimeout(afterRender, 0);
        return r;
      };
    }

    // 초기 진입 1회
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => setTimeout(afterRender, 200));
    } else {
      setTimeout(afterRender, 200);
    }
  }
})();

