<?php
// POST /api/enquiry — validate, verify captcha, email the enquiry to the business and a confirmation to the customer.
require __DIR__ . '/_lib.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') json_out(['error' => 'Method not allowed.'], 405);

// Only accept submissions made from this website; reject oversized payloads.
$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
if ($origin !== '') {
    $host = (string)parse_url($origin, PHP_URL_HOST) . (parse_url($origin, PHP_URL_PORT) ? ':' . parse_url($origin, PHP_URL_PORT) : '');
    if (!in_array($host, $CFG['allowed_hosts'], true)) json_out(['error' => 'Forbidden.'], 403);
}
if ((int)($_SERVER['CONTENT_LENGTH'] ?? 0) > 20000) json_out(['error' => 'Request too large.'], 413);

$body = json_decode((string)file_get_contents('php://input'), true);
if (!is_array($body)) json_out(['error' => 'Invalid request.'], 400);

$clean = fn($v, int $max = 200) => is_string($v) ? mb_substr(trim($v), 0, $max) : '';

// Honeypot — silently accept bot submissions without delivering them.
if ($clean($body['website'] ?? '') !== '') json_out(['ok' => true]);

// Simple per-IP rate limit (8 submissions / 10 minutes) stored in the system temp folder.
$ip = $_SERVER['HTTP_CF_CONNECTING_IP'] ?? ($_SERVER['REMOTE_ADDR'] ?? 'unknown');
$rl = sys_get_temp_dir() . '/jis_rl_' . md5($ip);
$hits = array_filter(is_file($rl) ? (array)json_decode((string)file_get_contents($rl), true) : [], fn($t) => $t > time() - 600);
$hits[] = time();
@file_put_contents($rl, json_encode(array_values($hits)));
if (count($hits) > 8) json_out(['error' => 'Too many requests. Please call us directly.'], 429);

// Captcha
$ok = false;
$token = $body['captchaToken'] ?? '';
if (recaptcha_on($CFG)) {
    if (is_string($token) && $token !== '' && strlen($token) < 4000) {
        $ctx = stream_context_create(['http' => [
            'method' => 'POST',
            'header' => "Content-Type: application/x-www-form-urlencoded\r\n",
            'content' => http_build_query(['secret' => $CFG['recaptcha_secret_key'], 'response' => $token, 'remoteip' => $ip]),
            'timeout' => 10,
        ]]);
        $res = json_decode((string)@file_get_contents('https://www.google.com/recaptcha/api/siteverify', false, $ctx), true);
        $ok = !empty($res['success']);
    }
} else {
    $parts = is_string($token) ? explode('.', $token) : [];
    $given = trim((string)($body['captchaAnswer'] ?? ''));
    if (count($parts) === 3 && (int)$parts[0] > (int)(microtime(true) * 1000) && preg_match('/^-?\d{1,3}$/', $given)) {
        $ok = hash_equals(cap_sign($CFG, ((int)$given) . ".{$parts[0]}.{$parts[1]}"), $parts[2]);
    }
}
if (!$ok) json_out(['error' => recaptcha_on($CFG) ? "Please tick “I'm not a robot” and try again." : 'Security check answer is incorrect or expired. Please try the new question.'], 400);

$fields = ['company', 'name', 'email', 'phone', 'city', 'service', 'quantity', 'designation', 'message', 'source', 'page'];
$required = ['company', 'name', 'email', 'phone', 'city', 'service', 'quantity'];
$d = [];
foreach ($fields as $f) $d[$f] = $clean($body[$f] ?? '', $f === 'message' ? 2000 : 200);
foreach ($required as $f) if ($d[$f] === '') json_out(['error' => 'Please fill in all required fields.'], 400);
if (!filter_var($d['email'], FILTER_VALIDATE_EMAIL)) json_out(['error' => 'Please enter a valid email address.'], 400);
if (!preg_match('/^[0-9+\-\s()]{8,16}$/', $d['phone'])) json_out(['error' => 'Please enter a valid phone number.'], 400);

// ---- Emails ----
$e = fn($s) => htmlspecialchars((string)$s, ENT_QUOTES, 'UTF-8');
$site = $CFG['site'];
$layout = function (string $title, string $inner) use ($e, $site) {
    return '<!doctype html><html><body style="margin:0;background:#f6f6f7;font-family:Arial,Helvetica,sans-serif;color:#33333a">'
        . '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6f6f7;padding:24px 12px"><tr><td align="center">'
        . '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#fff;border-radius:12px;overflow:hidden">'
        . '<tr><td style="background:#16161a;padding:20px 28px"><img src="' . $e($site['url']) . '/images/logo.png" width="44" height="44" alt="JIS" style="vertical-align:middle;border-radius:8px;background:#fff">'
        . '<span style="color:#fff;font-size:20px;font-weight:bold;vertical-align:middle;margin-left:10px">' . $e($site['name']) . '</span></td></tr>'
        . '<tr><td style="height:4px;background:#d91414"></td></tr><tr><td style="padding:28px"><h1 style="margin:0 0 16px;font-size:22px;color:#16161a">' . $e($title) . '</h1>' . $inner . '</td></tr>'
        . '<tr><td style="background:#f6f6f7;padding:18px 28px;font-size:12px;color:#6b6b74;line-height:1.6"><strong style="color:#33333a">' . $e($site['legal_name']) . '</strong><br>' . $e($site['address'])
        . '<br>Call / WhatsApp: ' . $e($site['phone']) . ' · Head Office: ' . $e($site['office_phone']) . ' · ' . $e(preg_replace('#^https?://#', '', $site['url'])) . '</td></tr></table></td></tr></table></body></html>';
};
$table = function (array $rows) use ($e) {
    $h = '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-size:14px">';
    foreach ($rows as $k => $v) $h .= '<tr><td style="padding:9px 12px;border:1px solid #ececee;background:#fafafa;width:38%;font-weight:bold;vertical-align:top">' . $e($k) . '</td><td style="padding:9px 12px;border:1px solid #ececee;white-space:pre-wrap">' . $e($v) . '</td></tr>';
    return $h . '</table>';
};
$labels = ['company' => 'Company', 'name' => 'Contact person', 'designation' => 'Designation', 'email' => 'Email', 'phone' => 'Phone', 'city' => 'City / Location', 'service' => 'Service', 'quantity' => 'Manpower quantity', 'message' => 'Message', 'page' => 'Submitted from'];
$rows = [];
foreach ($labels as $k => $l) if ($d[$k] !== '') $rows[$l] = $d[$k];

$send = function (string $to, string $subject, string $html, string $replyTo) use ($CFG) {
    $hdr = "MIME-Version: 1.0\r\nContent-Type: text/html; charset=UTF-8\r\n"
        . 'From: ' . $CFG['mail_from'] . "\r\nReply-To: $replyTo\r\n";
    return mail($to, '=?UTF-8?B?' . base64_encode($subject) . '?=', $html, $hdr, '-f' . $CFG['mail_from_address']);
};

date_default_timezone_set('Asia/Kolkata');
$ownerHtml = $layout('New business enquiry', '<p style="margin:0 0 16px;font-size:14px">Received ' . date('d/m/Y, g:i a') . ' IST via the website.</p>' . $table($rows));
$delivered = $send($CFG['enquiry_to'], "New enquiry: {$d['service']} × {$d['quantity']} — {$d['company']} ({$d['city']})", $ownerHtml, $d['email']);
if (!$delivered) json_out(['error' => "We couldn't send your enquiry. Please call {$site['phone']}."], 502);

$first = explode(' ', $d['name'])[0] ?: 'there';
$custHtml = $layout("We've received your enquiry",
    '<p style="margin:0 0 14px;font-size:15px;line-height:1.6">Dear ' . $e($first) . ',</p>'
    . '<p style="margin:0 0 18px;font-size:15px;line-height:1.6">Thank you for contacting ' . $e($site['name']) . '. We have received your requirement and our business team will contact you <strong>within 24 hours</strong> with a tailored proposal.</p>'
    . $table(['Service' => $d['service'], 'Manpower quantity' => $d['quantity'], 'City / Location' => $d['city'], 'Company' => $d['company']])
    . '<p style="margin:20px 0 0;font-size:15px;line-height:1.6">Need to speak to us sooner? Call or WhatsApp <strong>' . $e($site['phone']) . '</strong>, or simply reply to this email.</p>'
    . '<p style="margin:18px 0 0;font-size:15px;line-height:1.6">Warm regards,<br><strong>Team ' . $e($site['name']) . '</strong></p>');
@$send($d['email'], 'Thank you for your enquiry — ' . $site['name'], $custHtml, $CFG['enquiry_to']);

json_out(['ok' => true]);
