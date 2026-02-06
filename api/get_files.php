<?php
header('Content-Type: application/json; charset=utf-8');
$base = realpath(__DIR__ . '/../data');
$files = [];

if ($base && is_dir($base)) {
    foreach (scandir($base) as $y) {
        if ($y == '.' || $y == '..' || !is_dir("$base/$y")) continue;
        foreach (scandir("$base/$y") as $m) {
            if (strpos($m, '.json') === false) continue;
            $files[] = [
                'year' => $y,
                'month' => str_replace('.json','', $m),
                'size' => filesize("$base/$y/$m")
            ];
        }
    }
}
// 최신순 정렬
usort($files, fn($a, $b) => ($b['year'].$b['month']) <=> ($a['year'].$a['month']));
echo json_encode(['success'=>true, 'files'=>$files]);
?>