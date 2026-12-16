<?php
// POST /api/enquiry — validate short lead forms and six-field business quote forms
// and email it to the business. No captcha: the origin check, honeypot and rate limit hold off spam.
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

$fields = ['name', 'phone', 'city', 'company', 'email', 'staffRequired', 'service', 'message', 'source', 'page', 'formType'];
$required = ['name', 'phone', 'city'];
$d = [];
foreach ($fields as $f) $d[$f] = $clean($body[$f] ?? '', $f === 'message' ? 2000 : 200);
foreach ($required as $f) if ($d[$f] === '') json_out(['error' => 'Please fill in all required fields.'], 400);
if ($d['formType'] === 'business-quote') {
    foreach (['company', 'email', 'staffRequired'] as $f) if ($d[$f] === '') json_out(['error' => 'Please fill in all required fields.'], 400);
}
if (!preg_match('/^[0-9+\-\s()]{8,16}$/', $d['phone'])) json_out(['error' => 'Please enter a valid phone number.'], 400);
if ($d['email'] !== '' && !preg_match('/^[^\s@]+@[^\s@]+\.[^\s@]+$/', $d['email'])) json_out(['error' => 'Please enter a valid work email.'], 400);
if ($d['staffRequired'] !== '' && !in_array($d['staffRequired'], ['1-5', '6-10', '11-25', '26-50', '51+'], true)) json_out(['error' => 'Please select the number of staff required.'], 400);

// One request per person a day: a repeat from the same phone number or email is not sent again.
// (This host has no enquiry inbox, so the Node server's longer, status-aware check is not available.)
// Phone numbers compare by digits without the India country code or trunk prefix, as in lib/enquiry-contact.ts.
$digits = (string)preg_replace('/\D+/', '', $d['phone']);
if (substr($digits, 0, 2) === '00') $digits = (string)substr($digits, 2);
if (preg_match('/^91\d{10}$/', $digits)) $digits = (string)substr($digits, 2);
elseif (preg_match('/^0\d{10}$/', $digits)) $digits = (string)substr($digits, 1);
$contacts = [];
if (strlen($digits) >= 8) $contacts[] = 'phone:' . $digits;
if ($d['email'] !== '') $contacts[] = 'email:' . strtolower($d['email']);
$sentFile = fn(string $key) => sys_get_temp_dir() . '/jis_lead_' . hash('sha256', $key);
foreach ($contacts as $key) {
    if (is_file($sentFile($key)) && (int)@file_get_contents($sentFile($key)) > time() - 86400) {
        json_out(['error' => 'We have already received your request from these contact details, and our team will get back to you shortly. For anything new or urgent, call ' . $CFG['site']['phone'] . '.', 'duplicate' => true], 409);
    }
}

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
$labels = ['company' => 'Company name', 'name' => 'Name', 'phone' => 'Phone', 'email' => 'Work email', 'city' => 'City / Location', 'staffRequired' => 'Staff required', 'service' => 'Service', 'message' => 'Message', 'source' => 'Form source', 'page' => 'Submitted from'];
$rows = [];
foreach ($labels as $k => $l) if ($d[$k] !== '') $rows[$l] = $d[$k];

$send = function (string $to, string $subject, string $html) use ($CFG) {
    $hdr = "MIME-Version: 1.0\r\nContent-Type: text/html; charset=UTF-8\r\n"
        . 'From: ' . $CFG['mail_from'] . "\r\n";
    return mail($to, '=?UTF-8?B?' . base64_encode($subject) . '?=', $html, $hdr, '-f' . $CFG['mail_from_address']);
};

date_default_timezone_set('Asia/Kolkata');
$ownerHtml = $layout('New business enquiry', '<p style="margin:0 0 16px;font-size:14px">Received ' . date('d/m/Y, g:i a') . ' IST via the website.</p>' . $table($rows));
$subject = 'New enquiry' . ($d['service'] !== '' ? ": {$d['service']}" : '') . " — {$d['name']} ({$d['city']})";
$delivered = $send($CFG['enquiry_to'], $subject, $ownerHtml);
if (!$delivered) json_out(['error' => "We couldn't send your enquiry. Please call {$site['phone']}."], 502);

foreach ($contacts as $key) @file_put_contents($sentFile($key), (string)time());
json_out(['ok' => true]);
