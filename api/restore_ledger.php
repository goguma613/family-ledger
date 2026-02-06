<?php
// api/restore_ledger.php
header('Content-Type: application/json; charset=utf-8');

// ★★ 경로 맞춤 ★★
$DATA_ROOT   = realpath(__DIR__ . '/../data');
$BACKUP_ROOT = realpath(__DIR__ . '/../backups');

function fail($msg){ echo json_encode(['success'=>false,'error'=>$msg],JSON_UNESCAPED_UNICODE); exit; }

$raw = file_get_contents('php://input');
$in  = json_decode($raw, true);
if (!is_array($in)) $in = $_POST;

$year  = isset($in['year'])  ? trim($in['year'])  : '';
$month = isset($in['month']) ? trim($in['month']) : '';
$day   = isset($in['day'])   ? trim($in['day'])   : ''; // YYYY-MM-DD

if (!preg_match('/^\d{4}$/',$year))  fail('year 형식 오류');
if (!preg_match('/^\d{2}$/',$month)) fail('month 형식 오류');
if (!preg_match('/^\d{4}-\d{2}-\d{2}$/',$day)) fail('day 형식 오류(YYYY-MM-DD)');

if (!$DATA_ROOT || !is_dir($DATA_ROOT)) fail('DATA_ROOT 경로 오류');
if (!$BACKUP_ROOT || !is_dir($BACKUP_ROOT)) fail('BACKUP_ROOT 경로 오류');

$srcDataDir = $DATA_ROOT . DIRECTORY_SEPARATOR . $year;
if (!is_dir($srcDataDir)) @mkdir($srcDataDir, 0755, true);
$dstData = $srcDataDir . DIRECTORY_SEPARATOR . $month . '.json';

// 대상 날짜의 최신 백업 파일 찾기
$yearDir = $BACKUP_ROOT . DIRECTORY_SEPARATOR . $year;
if (!is_dir($yearDir)) fail('해당 연도의 백업 폴더가 없습니다.');

$ymd = str_replace('-','', $day);  // YYYYMMDD
$pattern = sprintf('%s%sledger_%s-%s_%s-*.json', $yearDir, DIRECTORY_SEPARATOR, $year, $month, $ymd);
$files = glob($pattern);
if (!$files || count($files) === 0) fail('해당 날짜의 백업을 찾을 수 없습니다.');

// 최신(가장 큰 ts) 선정
usort($files, function($a,$b){
  return strcmp($a, $b);
});
$backupFile = end($files);

// 안전장치: 복구 전에 현재 파일을 스냅샷으로 보존
if (is_file($dstData)) {
  $preName = sprintf('restore_pre_%s-%s_%s.json', $year, $month, date('Ymd-His'));
  $prePath = $yearDir . DIRECTORY_SEPARATOR . $preName;
  if (@copy($dstData, $prePath)) { @chmod($prePath, 0644); }
}

// 읽기(공유락) → 쓰기(배타락)
$inFp = fopen($backupFile, 'r');
if (!$inFp) fail('백업 파일을 열 수 없습니다.');
if (!flock($inFp, LOCK_SH)) { fclose($inFp); fail('백업 파일 잠금 실패'); }
$contents = stream_get_contents($inFp);
flock($inFp, LOCK_UN);
fclose($inFp);

$outFp = fopen($dstData, 'w');
if (!$outFp) fail('대상 파일을 열 수 없습니다.');
if (!flock($outFp, LOCK_EX)) { fclose($outFp); fail('대상 파일 잠금 실패'); }
fwrite($outFp, $contents);
fflush($outFp);
flock($outFp, LOCK_UN);
fclose($outFp);
@chmod($dstData, 0644);

echo json_encode([
  'success'=>true,
  'restored_from'=> basename($backupFile),
  'target'=> $dstData
], JSON_UNESCAPED_UNICODE);
