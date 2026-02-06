<?php
// api/list_full_days.php
// ---------------------------------------------------
// 전체 백업(=각 월 스냅샷이 같은 TS로 생성된 날)을 기준으로
//   1) 해당 연도에 존재하는 백업 날짜(YYYY-MM-DD) 목록
//   2) 각 날짜별 '사용 가능한 월 목록'과 다운로드 URL 맵
// 을 반환합니다.
// 입력: { year:"YYYY" } (POST JSON 또는 GET 쿼리)
// 출력: { success:true, days:[...], months_by_day:{ "YYYY-MM-DD":["01","02",...] }, downloads:{ day:{ "MM":"url" } } }
// ---------------------------------------------------
header('Content-Type: application/json; charset=utf-8');

function fail($msg){ echo json_encode(['success'=>false,'error'=>$msg], JSON_UNESCAPED_UNICODE); exit; }

// ★ 경로 환경 (backup_all.php · backup_ledger.php와 동일 톤)
$BACKUP_ROOT = __DIR__ . '/../backups';

$raw = file_get_contents('php://input');
$in  = json_decode($raw, true);
if (!is_array($in)) $in = $_POST;
if (empty($in)) $in = $_GET;

$year = isset($in['year']) ? trim($in['year']) : '';
if (!preg_match('/^\d{4}$/', $year)) fail('year 형식 오류(YYYY)');

$yearDir = rtrim($BACKUP_ROOT, '/\\') . DIRECTORY_SEPARATOR . $year;
if (!is_dir($yearDir)) {
  echo json_encode(['success'=>true, 'days'=>[], 'months_by_day'=>[], 'downloads'=>[]], JSON_UNESCAPED_UNICODE);
  exit;
}

// 패턴: ledger_YYYY-MM_YYYYMMDD-HHMMSS.json
$pattern = sprintf('%s%sledger_%s-*_*.json', $yearDir, DIRECTORY_SEPARATOR, $year);
$files = glob($pattern);
if (!$files) {
  echo json_encode(['success'=>true, 'days'=>[], 'months_by_day'=>[], 'downloads'=>[]], JSON_UNESCAPED_UNICODE);
  exit;
}

$map = [];        // day => [ month => ['name'=>..., 'ts'=>..., 'url'=>...] ]
$days = [];

foreach ($files as $fp) {
  $name = basename($fp);
  // ledger_YYYY-MM_YYYYMMDD-HHMMSS.json
  if (!preg_match('/^ledger_(\d{4})-(\d{2})_(\d{8})-(\d{6})\.json$/', $name, $m)) continue;
  $yy = $m[1]; $mm = $m[2]; $ymd = $m[3]; $hms = $m[4];
  if ($yy !== $year) continue;

  $day = substr($ymd,0,4).'-'.substr($ymd,4,2).'-'.substr($ymd,6,2);
  $ts  = $ymd.'-'.$hms;
  if (!isset($map[$day])) $map[$day] = [];

  // 같은 날짜 안에서 동일 월의 스냅샷이 여러 개 있으면 '최신(ts 최대)'만 유지
  if (!isset($map[$day][$mm]) || strcmp($ts, $map[$day][$mm]['ts']) > 0) {
    $map[$day][$mm] = [
      'name' => $name,
      'ts'   => $ts,
      'url'  => '/backups/'.$year.'/'.$name
    ];
  }
}

// 날짜 내림차순 정렬
$days = array_keys($map);
rsort($days);

// 응답용 구조 정리
$months_by_day = [];
$downloads     = [];
foreach ($days as $d) {
  $months_by_day[$d] = array_keys($map[$d]);         // ["01","02",...]
  sort($months_by_day[$d]);
  foreach ($map[$d] as $mm => $info) {
    $downloads[$d][$mm] = $info['url'];
  }
}

echo json_encode([
  'success'        => true,
  'days'           => $days,
  'months_by_day'  => $months_by_day,
  'downloads'      => $downloads
], JSON_UNESCAPED_UNICODE);
