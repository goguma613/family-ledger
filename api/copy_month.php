<?php
header('Content-Type: application/json; charset=utf-8');
$in = json_decode(file_get_contents('php://input'), true);
$year = $in['year']; $month = $in['month'];

if (!$year || !$month) exit(json_encode(['success'=>false, 'error'=>'날짜 오류']));

$base = __DIR__ . '/../data';
$src = "$base/$year/" . sprintf('%02d', $month) . ".json";

// 다음 달 계산
$nextY = $year; $nextM = $month + 1;
if ($nextM > 12) { $nextY++; $nextM = 1; }

$dstDir = "$base/$nextY";
if (!is_dir($dstDir)) mkdir($dstDir, 0755, true);
$dst = "$dstDir/" . sprintf('%02d', $nextM) . ".json";

if (!file_exists($src)) exit(json_encode(['success'=>false, 'error'=>'이번 달 데이터가 없습니다.']));

// 데이터 읽기
$srcData = json_decode(file_get_contents($src), true);
$sections = $srcData['sections'] ?? []; // 섹션 정보 복사
$newItems = [];

// 항목 복사 (완료 체크는 해제)
foreach (($srcData['data']??[]) as $item) {
    $item['done'] = false; // 체크 해제
    $newItems[] = $item;
}

// 기존 다음 달 파일이 있다면 병합 (선택사항: 덮어쓰기 대신 병합)
if (file_exists($dst)) {
    $existData = json_decode(file_get_contents($dst), true);
    $newItems = array_merge($existData['data']??[], $newItems);
    $sections = array_merge($existData['sections']??[], $sections);
}

// 저장
file_put_contents($dst, json_encode(['data'=>$newItems, 'sections'=>$sections], JSON_UNESCAPED_UNICODE|JSON_PRETTY_PRINT));
echo json_encode(['success'=>true, 'target'=>"$nextY-$nextM"]);
?>