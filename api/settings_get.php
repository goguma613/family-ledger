<?php
// api/settings_get.php
// ---------------------------------------------------
// 서버에 저장된 자동 옵션(자동백업/자동정리/보관정책/마지막 실행일) 조회
// - 저장 위치: /config/backup_settings.json (없으면 기본값 생성)
// - 응답: { success, settings:{...} }
// ---------------------------------------------------
header('Content-Type: application/json; charset=utf-8');
@ini_set('memory_limit','128M');

$CONF_DIR  = __DIR__ . '/../config';
$CONF_FILE = $CONF_DIR . '/backup_settings.json';

$DEFAULT = [
  'autoBackupDaily'   => false,   // 자동백업(전체) 실행 여부
  'autoCleanupDaily'  => false,   // 자동정리 실행 여부
  'cleanupDays'       => 30,      // 보관일수
  'keepMinMonth'      => 1,       // 월별 최신 보존 N
  'keepMinFull'       => 3,       // 전체 스냅샷 최신 보존 N
  'cleanupAfterBackup'=> false,   // 백업 직후 즉시 정리
  'lastRun' => [                  // 각 작업의 마지막 실행일(YYYY-MM-DD)
    'autoBackupAll' => '',
    'cleanup'       => ''
  ]
];

if (!is_dir($CONF_DIR)) @mkdir($CONF_DIR, 0755, true);

// 파일이 없으면 기본값으로 만들어둠(첫 호출 시)
if (!file_exists($CONF_FILE)) {
  file_put_contents($CONF_FILE, json_encode($DEFAULT, JSON_UNESCAPED_UNICODE|JSON_PRETTY_PRINT));
  @chmod($CONF_FILE, 0644);
}

$fp = fopen($CONF_FILE, 'c+');
if (!$fp) {
  echo json_encode(['success'=>false,'error'=>'설정 파일 열기 실패'], JSON_UNESCAPED_UNICODE);
  exit;
}
flock($fp, LOCK_SH);
$txt = stream_get_contents($fp);
flock($fp, LOCK_UN);
fclose($fp);

$settings = json_decode($txt, true);
if (!is_array($settings)) $settings = $DEFAULT;

// 누락 키는 기본값으로 메움(전방 호환)
$merged = array_replace_recursive($DEFAULT, $settings);

echo json_encode(['success'=>true, 'settings'=>$merged], JSON_UNESCAPED_UNICODE);
