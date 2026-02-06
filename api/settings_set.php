<?php
// api/settings_set.php
// ---------------------------------------------------
// 서버 설정 저장(부분 업데이트 허용) + 마지막 실행일(lastRun) 마킹
// 입력(JSON):
//   { autoBackupDaily?:bool, autoCleanupDaily?:bool,
//     cleanupDays?:int, keepMinMonth?:int, keepMinFull?:int, cleanupAfterBackup?:bool,
//     lastRun?: { autoBackupAll?: "YYYY-MM-DD", cleanup?: "YYYY-MM-DD" } }
// 출력: { success:true, settings:{...} }
// ---------------------------------------------------
header('Content-Type: application/json; charset=utf-8');

$CONF_DIR  = __DIR__ . '/../config';
$CONF_FILE = $CONF_DIR . '/backup_settings.json';

$DEFAULT = [
  'autoBackupDaily'   => false,
  'autoCleanupDaily'  => false,
  'cleanupDays'       => 30,
  'keepMinMonth'      => 1,
  'keepMinFull'       => 3,
  'cleanupAfterBackup'=> false,
  'lastRun' => [
    'autoBackupAll' => '',
    'cleanup'       => ''
  ]
];

if (!is_dir($CONF_DIR)) @mkdir($CONF_DIR, 0755, true);
if (!file_exists($CONF_FILE)) {
  file_put_contents($CONF_FILE, json_encode($DEFAULT, JSON_UNESCAPED_UNICODE|JSON_PRETTY_PRINT));
  @chmod($CONF_FILE, 0644);
}

$raw = file_get_contents('php://input');
$in  = json_decode($raw, true);
if (!is_array($in)) $in = [];

// 파일 읽기
$fp = fopen($CONF_FILE, 'c+');
if (!$fp) {
  echo json_encode(['success'=>false,'error'=>'설정 파일 열기 실패'], JSON_UNESCAPED_UNICODE);
  exit;
}
flock($fp, LOCK_EX);
$txt = stream_get_contents($fp);
$settings = json_decode($txt, true);
if (!is_array($settings)) $settings = $DEFAULT;

// 입력값 정리(유효 범위 보정)
function boolish($v){ return $v ? true : false; }
if (array_key_exists('autoBackupDaily', $in))    $settings['autoBackupDaily']    = boolish($in['autoBackupDaily']);
if (array_key_exists('autoCleanupDaily', $in))   $settings['autoCleanupDaily']   = boolish($in['autoCleanupDaily']);
if (array_key_exists('cleanupAfterBackup', $in)) $settings['cleanupAfterBackup'] = boolish($in['cleanupAfterBackup']);

if (array_key_exists('cleanupDays', $in)) {
  $d = intval($in['cleanupDays']); if ($d<1) $d=1; if ($d>3650) $d=3650;
  $settings['cleanupDays'] = $d;
}
if (array_key_exists('keepMinMonth', $in)) {
  $k = intval($in['keepMinMonth']); if ($k<0) $k=0; if ($k>20) $k=20;
  $settings['keepMinMonth'] = $k;
}
if (array_key_exists('keepMinFull', $in)) {
  $k = intval($in['keepMinFull']); if ($k<0) $k=0; if ($k>20) $k=20;
  $settings['keepMinFull'] = $k;
}

// 마지막 실행일 마킹(YYYY-MM-DD), 일부 키만 넘어와도 병합
if (isset($in['lastRun']) && is_array($in['lastRun'])) {
  foreach (['autoBackupAll','cleanup'] as $k) {
    if (isset($in['lastRun'][$k]) && preg_match('/^\d{4}-\d{2}-\d{2}$/', $in['lastRun'][$k])) {
      $settings['lastRun'][$k] = $in['lastRun'][$k];
    }
  }
}

// 다시 처음부터 파일 포인터 써서 원자적으로 저장
ftruncate($fp, 0);
rewind($fp);
fwrite($fp, json_encode($settings, JSON_UNESCAPED_UNICODE|JSON_PRETTY_PRINT));
fflush($fp);
flock($fp, LOCK_UN);
fclose($fp);
@chmod($CONF_FILE, 0644);

echo json_encode(['success'=>true, 'settings'=>$settings], JSON_UNESCAPED_UNICODE);
