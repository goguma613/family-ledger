<?php
header('Content-Type: application/json; charset=utf-8');

$input = json_decode(file_get_contents('php://input'), true);
$year = $input['year'] ?? '';
$month = $input['month'] ?? '';

if (!$year || !$month) {
    echo json_encode(['success' => false, 'error' => '날짜 정보 누락']);
    exit;
}

// 월을 항상 2자리 문자열로 변환 (1 -> "01")
$month = str_pad($month, 2, '0', STR_PAD_LEFT);

// 경로 구성: ../data/2025/01.json
$filepath = "../data/{$year}/{$month}.json";

if (file_exists($filepath)) {
    if (unlink($filepath)) {
        
        // (선택사항) 파일을 지웠는데 연도 폴더가 비었으면 폴더도 삭제할지?
        // 일단 파일만 삭제하는 것으로 유지합니다.
        echo json_encode(['success' => true]);
        
    } else {
        echo json_encode(['success' => false, 'error' => '삭제 권한 없음']);
    }
} else {
    echo json_encode(['success' => false, 'error' => '파일을 찾을 수 없음: ' . $filepath]);
}
?>