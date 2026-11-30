<?php
// Shared helpers for the PHP form endpoints (cPanel / any PHP 7.4+ host).
declare(strict_types=1);

$cfgFile = __DIR__ . '/config.php';
if (!is_file($cfgFile)) {
    http_response_code(500);
    header('Content-Type: application/json');
    echo json_encode(['error' => 'Server not configured: copy api/config.sample.php to api/config.php.']);
    exit;
}
$CFG = require $cfgFile;

function json_out($data, int $status = 200, array $headers = []): void {
    http_response_code($status);
    header('Content-Type: application/json');
    foreach ($headers as $k => $v) header("$k: $v");
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function recaptcha_on(array $c): bool {
    return !empty($c['recaptcha_site_key']) && !empty($c['recaptcha_secret_key']);
}

function b64url(string $s): string { return rtrim(strtr(base64_encode($s), '+/', '-_'), '='); }

function cap_sign(array $c, string $s): string {
    return b64url(hash_hmac('sha256', $s, $c['captcha_secret'] ?: 'jis-group-captcha-fallback-secret', true));
}
