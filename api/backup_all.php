<?php
// api/backup_all.php
// ---------------------------------------------------
// 목적: data/ 아래 모든 월 파일을 백업
//  - A) (부가) 전체 ZIP 스냅샷(가능하면) 또는 폴더 복제
//  - B) (핵심) 각 월 파일을 기존 규칙대로 /backups/YYYY/ledger_YYYY-MM_TS.json 로 동시 생성
//     → 기존 '백업 날짜 보기(list_backups.php)' / '복구(restore_ledger.php)' 와 완전 호환
// ---------------------------------------------------
header('Content-Type: application/json; charset=utf-8');
@ini_set('memory_limit', '256M');
@set_time_limit(120);

// ★ 환경 경로 (필요 시 한 줄만 조정)
$DATA_ROOT   = realpath(__DIR__ . '/../data');     // 원본 데이터
$BACKUP_ROOT = __DIR__ . '/../backups';            // 백업 루트 (웹 공개 경로 권장)

function fail($msg){
  echo json_encode(['success'=>false,'error'=>$msg], JSON_UNESCAPED_UNICODE);
  exit;
}

if (!$DATA_ROOT || !is_dir($DATA_ROOT)) fail('DATA_ROOT 경로 오류');
if (!is_dir($BACKUP_ROOT) && !mkdir($BACKUP_ROOT, 0755, true)) fail('BACKUP 경로 생성 실패');

$ts = date('Ymd-His');

// ---------------------------------------------------
// (1) 모든 월 파일을 찾아 "월별 스냅샷" 생성
//     data/YYYY/MM.json → backups/YYYY/ledger_YYYY-MM_TS.json
// ---------------------------------------------------
$monthSnapshots = []; // 응답용: [ ['year'=>YYYY, 'month'=>MM, 'web_path'=>..., 'size'=>..], ... ]
$rii = new RecursiveIteratorIterator(
  new RecursiveDirectoryIterator($DATA_ROOT, FilesystemIterator::SKIP_DOTS),
  RecursiveIteratorIterator::SELF_FIRST
);

// 한국어 주석: 월 파일만 선별 (경로 패턴: /data/2025/07.json)
foreach ($rii as $fi) {
  if ($fi->isDir()) continue;
  $path = $fi->getPathname();
  // 윈도우/리눅스 모두 동작하도록 디렉토리 구분자 정규화
  $rel = str_replace('\\', '/', substr($path, strlen($DATA_ROOT)));
  // 예: /2025/07.json 과 매칭
  if (!preg_match('#^/+(\d{4})/(\d{2})\.json$#', $rel, $m)) continue;

  $year  = $m[1];
  $month = $m[2];

  // 백업 연도 폴더 준비
  $yearDir = rtrim($BACKUP_ROOT, '/\\') . DIRECTORY_SEPARATOR . $year;
  if (!is_dir($yearDir) && !mkdir($yearDir, 0755, true)) {
    // 한 파일 실패해도 전체는 계속
    continue;
  }

  $backupName = "ledger_{$year}-{$month}_{$ts}.json";
  $dstFile    = $yearDir . DIRECTORY_SEPARATOR . $backupName;

  // 한국어 주석: 안전한 읽기(공유락) → 쓰기(배타락)
  $inFp = @fopen($path, 'r');
  if (!$inFp) continue;
  @flock($inFp, LOCK_SH);
  $contents = stream_get_contents($inFp);
  @flock($inFp, LOCK_UN);
  fclose($inFp);

  $outFp = @fopen($dstFile, 'w');
  if (!$outFp) continue;
  if (!@flock($outFp, LOCK_EX)) { fclose($outFp); @unlink($dstFile); continue; }
  fwrite($outFp, $contents);
  fflush($outFp);
  @flock($outFp, LOCK_UN);
  fclose($outFp);
  @chmod($dstFile, 0644);

  $web = "/backups/{$year}/{$backupName}";
  $monthSnapshots[] = [
    'year'     => $year,
    'month'    => $month,
    'web_path' => $web,
    'size'     => @filesize($dstFile),
    'sha1'     => @sha1_file($dstFile),
  ];
}

// ---------------------------------------------------
// (2) (부가) 전체 ZIP 시도 → 실패 시 폴더 복제 폴백
//      - ZIP: /backups/full/all_TS.zip
//      - DIR: /backups/full/all_TS/ ... + manifest.json
// ---------------------------------------------------
$FULL_DIR = rtrim($BACKUP_ROOT, '/\\') . DIRECTORY_SEPARATOR . 'full';
if (!is_dir($FULL_DIR)) @mkdir($FULL_DIR, 0755, true);

$type = null;           // 'zip' | 'dir' | null
$download_url = null;   // zip일 때
$web_path = null;       // dir일 때
$totalEntries = 0;
$totalSize = 0;

// 2-A) ZipArchive 가능할 때
if (class_exists('ZipArchive')) {
  $zipPath = $FULL_DIR . DIRECTORY_SEPARATOR . "all_{$ts}.zip";
  $webZip  = "/backups/full/all_{$ts}.zip";

  $zip = new ZipArchive();
  if ($zip->open($zipPath, ZipArchive::CREATE) === TRUE) {
    $manifest = [];

    $it = new RecursiveIteratorIterator(
      new RecursiveDirectoryIterator($DATA_ROOT, FilesystemIterator::SKIP_DOTS),
      RecursiveIteratorIterator::SELF_FIRST
    );
    foreach ($it as $fileInfo) {
      $abs = $fileInfo->getPathname();
      $rel = 'data/' . substr($abs, strlen($DATA_ROOT) + 1);
      $rel = str_replace('\\', '/', $rel);

      if ($fileInfo->isDir()) {
        $zip->addEmptyDir($rel);
      } else {
        $fp = @fopen($abs, 'r');
        if ($fp) {
          @flock($fp, LOCK_SH);
          $data = stream_get_contents($fp);
          @flock($fp, LOCK_UN);
          fclose($fp);
        } else {
          $data = @file_get_contents($abs);
        }
        if ($data === false) continue;

        $zip->addFromString($rel, $data);
        $manifest[] = ['path'=>$rel, 'size'=>strlen($data), 'sha1'=>sha1($data)];
        $totalEntries++;
        $totalSize += strlen($data);
      }
    }
    // 매니페스트 추가
    $zip->addFromString('manifest.json', json_encode([
      'created_at' => $ts,
      'entries'    => $manifest
    ], JSON_UNESCAPED_UNICODE|JSON_PRETTY_PRINT));

    $zip->close();
    @chmod($zipPath, 0644);

    $type         = 'zip';
    $download_url = $webZip;
  }
}

// 2-B) Zip 실패 또는 미지원 → 폴더 복제
if ($type === null) {
  $dst = $FULL_DIR . DIRECTORY_SEPARATOR . "all_{$ts}";
  if (@mkdir($dst, 0755, true)) {
    $manifest = [];

    $it2 = new RecursiveIteratorIterator(
      new RecursiveDirectoryIterator($DATA_ROOT, FilesystemIterator::SKIP_DOTS),
      RecursiveIteratorIterator::SELF_FIRST
    );

    foreach ($it2 as $fi) {
      $rel = substr($fi->getPathname(), strlen($DATA_ROOT) + 1);
      $rel = str_replace('\\', '/', $rel);
      $target = $dst . DIRECTORY_SEPARATOR . $rel;

      if ($fi->isDir()) {
        if (!is_dir($target)) @mkdir($target, 0755, true);
      } else {
        $ok = false;
        $fp = @fopen($fi->getPathname(), 'r');
        if ($fp) {
          @flock($fp, LOCK_SH);
          $data = stream_get_contents($fp);
          @flock($fp, LOCK_UN);
          fclose($fp);
          $ok = (@file_put_contents($target, $data) !== false);
          if ($ok) $totalSize += strlen($data);
        } else {
          $ok = @copy($fi->getPathname(), $target);
          if ($ok) $totalSize += @filesize($target);
        }
        if ($ok) {
          @chmod($target, 0644);
          $manifest[] = ['path'=>"data/{$rel}", 'size'=>@filesize($target), 'sha1'=>@sha1_file($target)];
          $totalEntries++;
        }
      }
    }

    // 매니페스트 쓰기
    @file_put_contents($dst.'/manifest.json', json_encode([
      'created_at' => $ts,
      'entries'    => $manifest
    ], JSON_UNESCAPED_UNICODE|JSON_PRETTY_PRINT));
    @chmod($dst.'/manifest.json', 0644);

    $type    = 'dir';
    $web_path = "/backups/full/all_{$ts}/";
  }
}

// ---------------------------------------------------
// 응답 (기존 JS와의 호환 유지: download_url/web_path 둘 중 하나 제공)
// + 월별 스냅샷 정보도 함께 전달(프런트는 사용 안 해도 무방)
// ---------------------------------------------------
echo json_encode([
  'success'               => true,
  'created_at'            => $ts,
  'type'                  => $type,          // 'zip' | 'dir'
  'download_url'          => $download_url,  // ZIP일 때
  'web_path'              => $web_path,      // DIR일 때
  'total_entries'         => $totalEntries,
  'total_size'            => $totalSize,
  'month_snapshots_count' => count($monthSnapshots),
  'month_snapshots'       => $monthSnapshots
], JSON_UNESCAPED_UNICODE);
