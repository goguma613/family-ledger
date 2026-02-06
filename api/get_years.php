<?php
// api/get_years.php
header('Content-Type: application/json; charset=utf-8');

// data 폴더 경로 (상황에 맞게 조정)
$DATA_ROOT = realpath(__DIR__ . '/../data');
$years = [];

// 1. 기본적으로 현재 연도는 포함
$currentYear = intval(date('Y'));
$years[] = $currentYear;

// 2. 폴더 스캔
if ($DATA_ROOT && is_dir($DATA_ROOT)) {
    $dirs = scandir($DATA_ROOT);
    foreach ($dirs as $d) {
        // 4자리 숫자 폴더만 인식 (예: 2024, 2025)
        if (preg_match('/^\d{4}$/', $d) && is_dir($DATA_ROOT . '/' . $d)) {
            $y = intval($d);
            if (!in_array($y, $years)) {
                $years[] = $y;
            }
        }
    }
}

// 3. 내림차순 정렬 (최신 연도가 위로)
rsort($years);

// 중복 제거 및 인덱스 재정렬
$years = array_values(array_unique($years));

echo json_encode(['success' => true, 'years' => $years]);
?>