<?php
/* --------------------------------------------
 * OpenAI 공용 설정 & 유틸
 * - 가능하면 이 파일은 웹루트 바깥에 두고 include로 불러오기
 * - 최소 권한 & 절대 공개 금지 (Git/웹서버)
 * -------------------------------------------- */

// ⚠️ 여기만 너의 실제 키로 교체
const OPENAI_API_KEY = 'sk-여기에_네_API_키';

/* JSON 출력 유틸 */
function json_out($arr, $code = 200) {
    http_response_code($code);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($arr, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

/* CORS 허용 (동일 도메인이면 문제 없지만, 서브도메인/테스트용 대비) */
function allow_cors() {
    if (!headers_sent()) {
        $origin = $_SERVER['HTTP_ORIGIN'] ?? '*';
        header('Access-Control-Allow-Origin: ' . $origin);
        header('Vary: Origin');
        header('Access-Control-Allow-Headers: Content-Type, Authorization');
        header('Access-Control-Allow-Methods: POST, OPTIONS');
    }
}
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { allow_cors(); exit; }

/* OpenAI 호출(cURL) — Chat Completions */
function openai_chat($messages, $model = 'gpt-4o-mini', $opts = []) {
    // 한국어 주석: 안정성과 비용을 위해 소형 모델부터 시작
    $payload = array_merge([
        'model' => $model,
        'messages' => $messages,
        'temperature' => 0.2,
    ], $opts);

    $ch = curl_init('https://api.openai.com/v1/chat/completions');
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_POST => true,
        CURLOPT_HTTPHEADER => [
            'Content-Type: application/json',
            'Authorization: Bearer ' . OPENAI_API_KEY,
        ],
        CURLOPT_POSTFIELDS => json_encode($payload, JSON_UNESCAPED_UNICODE),
        CURLOPT_TIMEOUT => 20,
    ]);

    $res    = curl_exec($ch);
    $errno  = curl_errno($ch);
    $status = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $errstr = $errno ? curl_error($ch) : null;
    curl_close($ch);

    if ($errno) return [null, "cURL error: $errstr"];
    $data = json_decode($res, true);
    if ($status !== 200 || !$data) return [null, "HTTP $status: $res"];

    $content = $data['choices'][0]['message']['content'] ?? '';
    return [$content, null];
}
