<?php
header('Content-Type: application/json; charset=utf-8');

// 데이터 폴더 위치
$baseDir = '../data';

if (!is_dir($baseDir)) {
    echo json_encode(['success' => true, 'files' => []]);
    exit;
}

$files = [];
$years = scandir($baseDir);

foreach ($years as $year) {
    // 1. 연도 폴더인지 확인 (예: "2025", "2026")
    // "." 이나 ".." 은 건너뛰고, 숫자 4자리 폴더만 탐색
    if ($year === '.' || $year === '..') continue;
    
    $yearPath = $baseDir . '/' . $year;

    if (is_dir($yearPath) && preg_match('/^\d{4}$/', $year)) {
        
        // 2. 해당 연도 폴더 안의 월별 파일 탐색 (예: "01.json", "12.json")
        $months = scandir($yearPath);
        
        foreach ($months as $monthFile) {
            // "숫자2자리.json" 형식인지 확인
            if (preg_match('/^(\d{2})\.json$/', $monthFile, $matches)) {
                $month = $matches[1]; // "01", "12" 등
                $filePath = $yearPath . '/' . $monthFile;
                
                $files[] = [
                    'name' => $monthFile,      // 파일명
                    'year' => $year,           // 폴더명(연도)
                    'month' => $month,         // 파일명 앞자리(월)
                    'size' => round(filesize($filePath) / 1024, 2) . ' KB',
                    'time' => date('Y-m-d H:i:s', filemtime($filePath))
                ];
            }
        }
    }
}

// 최신순 정렬 (연도 내림차순 -> 월 내림차순)
usort($files, function($a, $b) {
    if ($a['year'] == $b['year']) {
        return strcmp($b['month'], $a['month']);
    }
    return strcmp($b['year'], $a['year']);
});

echo json_encode(['success' => true, 'files' => $files]);
?>