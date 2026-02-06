<?php
// api/list_backups.php
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, no-cache, must-revalidate');

function fail($msg){
  echo json_encode(['success'=>false,'error'=>$msg], JSON_UNESCAPED_UNICODE);
  exit;
}

// ★★ 경로: backup_ledger.php와 동일 톤으로 맞춤 ★★
$DATA_ROOT   = __DIR__ . '/../data';
$BACKUP_ROOT = __DIR__ . '/../backups';

$raw = file_get_contents('php://input');
$in  = json_decode($raw, true);
if (!is_array($in)) $in = $_POST;
if (empty($in)) $in = $_GET; // ← GET도 허용 (브라우저 테스트 편의)

$year  = isset($in['year'])  ? trim($in['year'])  : '';
$month = isset($in['month']) ? trim($in['month']) : '';

if (!preg_match('/^\d{4}$/', $year))  fail('year 형식 오류(YYYY)');
if (!preg_match('/^\d{2}$/', $month)) fail('month 형식 오류(MM)');

$yearDir = rtrim($BACKUP_ROOT, '/\\') . DIRECTORY_SEPARATOR . $year;
if (!is_dir($yearDir)) {
  echo json_encode(['success'=>true,'days'=>[],'by_day'=>[]], JSON_UNESCAPED_UNICODE);
  exit;
}

// 파일 패턴: ledger_YYYY-MM_YYYYMMDD-HHMMSS.json
$pattern = sprintf('%s%sledger_%s-%s_*.json', $yearDir, DIRECTORY_SEPARATOR, $year, $month);
$files = glob($pattern);
if (!$files) {
  echo json_encode(['success'=>true,'days'=>[],'by_day'=>[]], JSON_UNESCAPED_UNICODE);
  exit;
}

$byDay = []; // 'YYYY-MM-DD' => ['name'=>'', 'download_url'=>'/backups/…', 'ts'=>'YYYYMMDD-HHMMSS']
foreach ($files as $fp) {
  $name = basename($fp);
  if (preg_match('/^ledger_\d{4}-\d{2}_(\d{8})-(\d{6})\.json$/', $name, $m)) {
    $ymd = $m[1]; $hms = $m[2];
    $day = substr($ymd,0,4).'-'.substr($ymd,4,2).'-'.substr($ymd,6,2);
    $ts  = $ymd.'-'.$hms;
    if (!isset($byDay[$day]) || strcmp($ts, $byDay[$day]['ts']) > 0) {
      $byDay[$day] = [
        'name' => $name,
        'ts'   => $ts,
        // 다운로드 URL은 사이트 루트 기준. (backup_ledger.php에서 만든 것과 동일 규칙)
        'download_url' => '/backups/'.$year.'/'.$name,
      ];
    }
  }
}

// 날짜 내림차순
$days = array_keys($byDay);
rsort($days);

echo json_encode(['success'=>true,'days'=>$days,'by_day'=>$byDay], JSON_UNESCAPED_UNICODE);
