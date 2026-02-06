<?php
header('Content-Type: application/json; charset=utf-8');

$input = json_decode(file_get_contents('php://input'), true);
$filename = $input['filename'] ?? '';

if (!$filename) {
    echo json_encode(['success' => false, 'error' => '파일명이 없습니다.']);
    exit;
}

$filename = basename($filename); // 경로 조작 방지

// 백업 최상위 폴더
$baseBackupDir = '../backups'; // 스크린샷 기준

$targetYear = '';

// 정규식으로 파일명 뒤쪽의 "생성 연도" 추출
// 예: ledger_2025-12_20260104-003627.json -> "2026" 추출
if (preg_match('/_(\d{4})\d{4}-\d{6}\.json$/', $filename, $matches)) {
    $targetYear = $matches[1];
}

$filepath = '';

// 1. 추출한 생성 연도(2026) 폴더 우선 탐색
if ($targetYear) {
    $path = $baseBackupDir . '/' . $targetYear . '/' . $filename;
    if (file_exists($path)) {
        $filepath = $path;
    }
}

// 2. 못 찾았다면, 데이터 연도(2025)로도 한번 찾아봄 (혹시 몰라서)
if (!$filepath && preg_match('/^ledger_(\d{4})/', $filename, $matches)) {
    $dataYear = $matches[1];
    $path = $baseBackupDir . '/' . $dataYear . '/' . $filename;
    if (file_exists($path)) $filepath = $path;
}

// 3. 그래도 없으면 backups 바로 아래 탐색
if (!$filepath) {
    $path = $baseBackupDir . '/' . $filename;
    if (file_exists($path)) $filepath = $path;
}

if ($filepath && file_exists($filepath)) {
    $content = file_get_contents($filepath);
    $json = json_decode($content, true);
    
    if ($json) {
        echo json_encode(['success' => true, 'data' => $json]);
    } else {
        echo json_encode(['success' => false, 'error' => 'JSON 파일이 손상되었습니다.']);
    }
} else {
    echo json_encode([
        'success' => false, 
        'error' => "서버에서 파일을 찾을 수 없습니다.",
        'debug_filename' => $filename,
        'debug_year_detected' => $targetYear
    ]);
}
?>