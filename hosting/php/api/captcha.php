<?php
// GET /api/captcha — Google reCAPTCHA site key, or a signed arithmetic challenge.
require __DIR__ . '/_lib.php';

if (recaptcha_on($CFG)) {
    json_out(['provider' => 'recaptcha', 'siteKey' => $CFG['recaptcha_site_key']], 200, ['Cache-Control' => 'public, max-age=300']);
}
$a = random_int(2, 10);
$b = random_int(1, 9);
$plus = random_int(1, 10) <= 7 || $a <= $b;
$answer = $plus ? $a + $b : $a - $b;
$payload = (string)((int)(microtime(true) * 1000) + 15 * 60 * 1000) . '.' . b64url(random_bytes(8));
json_out([
    'provider' => 'math',
    'question' => "What is $a " . ($plus ? '+' : '−') . " $b?",
    'token' => $payload . '.' . cap_sign($CFG, "$answer.$payload"),
], 200, ['Cache-Control' => 'no-store']);
