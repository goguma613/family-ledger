<?php
// cleanup_backups.php — 응답 포맷 보강 + 3일 버킷 보존 예시
// - success/status/deleted/freedMB를 명시적으로 내려 사용자 메시지 분기 가능
header('Content-Type: application/json; charset=utf-8');

// (필요 시) POST JSON 파라미터 수신: 보관일수/최신 보존 개수 등
$input = json_decode(file_get_contents('php://input'), true) ?: [];
$days          = isset($input['days']) ? intval($input['days']) : 3; // 사용안해도 무방
$keepMinMonth  = isset($input['keep_min_month']) ? intval($input['keep_min_month']) : 0;
$keepMinFull   = isset($input['keep_min_full'])  ? intval($input['keep_min_full'])  : 0;

// -------- 환경에 맞게 경로 조정 --------
$BACKUP_DIR = __DIR__ . '/../backups';   // /api 기준 상위의 /backups
$LOCK_FILE  = __DIR__ . '/cleanup.lock';
$LAST_FILE  = __DIR__ . '/cleanup.last';

// -------- 동시/빈번 실행 방지 --------
$lock = fopen($LOCK_FILE, 'c');
if (!$lock || !flock($lock, LOCK_EX | LOCK_NB)) {
  // 동시 실행 방지(다른 작업이 잠금 보유)
  echo json_encode(['success'=>true,'status'=>'skip','reason'=>'locked']);
  exit;
}
$minInterval = 6 * 3600; // 최소 6시간 간격
if (file_exists($LAST_FILE) && (time() - filemtime($LAST_FILE)) < $minInterval) {
  // 너무 자주 실행될 때 건너뜀
  echo json_encode(['success'=>true,'status'=>'skip','reason'=>'cooldown']);
  @flock($lock, LOCK_UN);
  @fclose($lock);
  exit;
}

// -------- 정리 정책(예시): 3일 버킷 보존 + 최신 3일 보호 --------
// - 실제 운영 정책에 맞게 변경하세요.
// - days/keepMinMonth/keepMinFull 파라미터를 활용해도 됩니다.
$bucketDays   = 3; // 3일 간격으로 버킷 묶기
$protectDays  = 3; // 생성/수정 후 3일 이내는 삭제 금지
$now          = time();
$bucketSecs   = $bucketDays * 86400;
$protectSecs  = $protectDays * 86400;

// 백업 루프
$it = new RecursiveIteratorIterator(
  new RecursiveDirectoryIterator($BACKUP_DIR, FilesystemIterator::SKIP_DOTS)
);

$files = [];
foreach ($it as $f) {
  if (!$f->isFile()) continue;
  $ext = strtolower(pathinfo($f->getFilename(), PATHINFO_EXTENSION));
  // 정리 대상 확장자만
  if (!in_array($ext, ['json','csv','txt'])) continue;

  $path  = $f->getPathname();
  $mtime = $f->getMTime();
  $age   = $now - $mtime;

  // 너무 최신(보호 기간)이면 보존
  if ($age < $protectSecs) continue;

  // 3일 버킷 키
  $bucket = intdiv($mtime, $bucketSecs);
  $files[$bucket][] = ['path'=>$path, 'mtime'=>$mtime, 'size'=>$f->getSize()];
}

// 버킷별 최신 1개만 보존, 나머지 삭제
$deleted = 0;
$freed   = 0.0;
foreach ($files as $bucket => $arr) {
  usort($arr, fn($a,$b) => $b['mtime'] <=> $a['mtime']); // 최신 우선
  for ($i=1; $i<count($arr); $i++) {
    $p  = $arr[$i]['path'];
    $rp = realpath($p);
    // 안전장치: 백업 루트 밖 경로 방지
    if ($rp && str_starts_with($rp, realpath($BACKUP_DIR))) {
      $freed += $arr[$i]['size'];
      @unlink($p);
      $deleted++;
    }
  }
}

// 실행 흔적(쿨다운용) 갱신
@touch($LAST_FILE);
@flock($lock, LOCK_UN);
@fclose($lock);

// 최종 응답(프론트가 success/status/deleted/freedMB로 분기)
echo json_encode([
  'success' => true,
  'status'  => 'ok',
  'deleted' => $deleted,
  'freedMB' => round($freed / (1024*1024), 2),
  // 디버깅/로그 참고용
  'bucketDays'    => $bucketDays,
  'protectedDays' => $protectDays
]);
