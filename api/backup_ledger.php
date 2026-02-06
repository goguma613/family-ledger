<?php
// api/backup_ledger.php
// ---------------------------------------------------
// 무료호스팅 환경용: 데이터 파일을 안전하게 복제(백업)
// 입력: JSON { year:"YYYY", month:"MM" }
// 출력: JSON { success:true, backup_file:"/absolute/server/path", web_path:"/backups/..", download_url:"/backups/..", size:int, sha1:string }
// ---------------------------------------------------
header('Content-Type: application/json; charset=utf-8');

// ★★★ 환경에 맞게 경로 한 줄만 맞추면 됩니다 ★★★
$DATA_ROOT   = realpath(__DIR__ . '/../data');     // 원본 데이터 루트
$BACKUP_ROOT = __DIR__ . '/../backups';            // 백업 저장 루트(웹에서 접근 가능 경로 권장)

function fail($msg, $code = 400) {
  http_response_code(200);
  echo json_encode(['success' => false, 'error' => $msg], JSON_UNESCAPED_UNICODE);
  exit;
}

// 입력 파싱(JSON 우선)
$raw = file_get_contents('php://input');
$in  = json_decode($raw, true);
if (!is_array($in)) $in = $_POST;

$year  = isset($in['year'])  ? trim($in['year'])  : '';
$month = isset($in['month']) ? trim($in['month']) : '';

if (!preg_match('/^\d{4}$/', $year))  fail('year 형식이 올바르지 않습니다(YYYY).');
if (!preg_match('/^\d{2}$/', $month)) fail('month 형식이 올바르지 않습니다(MM).');

if (!$DATA_ROOT || !is_dir($DATA_ROOT)) {
  fail('데이터 루트 경로가 올바르지 않습니다.');
}

// 원본 파일 경로: data/YYYY/MM.json
$srcDir  = $DATA_ROOT . DIRECTORY_SEPARATOR . $year;
$srcFile = $srcDir . DIRECTORY_SEPARATOR . $month . '.json';
if (!is_dir($srcDir) || !is_file($srcFile)) {
  fail('원본 데이터 파일을 찾을 수 없습니다.');
}

// 백업 디렉터리 준비: backups/YYYY
$yearBackupDir = rtrim($BACKUP_ROOT, '/\\') . DIRECTORY_SEPARATOR . $year;
if (!is_dir($yearBackupDir)) {
  if (!mkdir($yearBackupDir, 0755, true)) {
    fail('백업 디렉터리를 생성할 수 없습니다.');
  }
}

// 백업 파일명: ledger_YYYY-MM_YYYYMMDD-HHMMSS.json
$ts = date('Ymd-His');
$backupName = "ledger_{$year}-{$month}_{$ts}.json";
$dstFile    = $yearBackupDir . DIRECTORY_SEPARATOR . $backupName;

// 파일 잠금(공유락으로 읽고, 쓰기는 배타락)
$fp = fopen($srcFile, 'r');
if (!$fp) fail('원본 파일을 열 수 없습니다.');
if (!flock($fp, LOCK_SH)) { // 공유락
  fclose($fp);
  fail('원본 파일 잠금에 실패했습니다.');
}
$contents = stream_get_contents($fp);
flock($fp, LOCK_UN);
fclose($fp);

// 백업 파일 쓰기(배타락)
$fw = fopen($dstFile, 'w');
if (!$fw) fail('백업 파일을 생성할 수 없습니다.');
if (!flock($fw, LOCK_EX)) {
  fclose($fw);
  @unlink($dstFile);
  fail('백업 파일 잠금에 실패했습니다.');
}
fwrite($fw, $contents);
fflush($fw);
flock($fw, LOCK_UN);
fclose($fw);

// 퍼미션 정리(무료호스팅 일반 권장)
@chmod($dstFile, 0644);

// 응답 구성
$size = filesize($dstFile);
$sha1 = sha1_file($dstFile);

// 웹 경로 계산: /backups/YYYY/파일명
// (이 스크립트가 /api/ 아래에 있다고 가정)
$webPath = '/backups/' . $year . '/' . $backupName;

// 결과 반환
echo json_encode([
  'success'      => true,
  'backup_file'  => $dstFile,
  'web_path'     => $webPath,
  'download_url' => $webPath, // 브라우저에서 바로 접근 가능
  'size'         => $size,
  'sha1'         => $sha1,
], JSON_UNESCAPED_UNICODE);
