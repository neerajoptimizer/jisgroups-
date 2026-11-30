<?php
// Copy this file to config.php (same folder) and fill in the values. config.php is blocked from web access by .htaccess.
return [
    // Google reCAPTCHA v2 keys (google.com/recaptcha/admin). Leave empty to use the built-in arithmetic check.
    'recaptcha_site_key' => '',
    'recaptcha_secret_key' => '',
    // Any long random string; signs the arithmetic captcha.
    'captcha_secret' => 'change-me-to-a-long-random-string',
    // Where enquiries are delivered.
    'enquiry_to' => 'jagdeeps5572@gmail.com',
    // Sender for outgoing emails — use an address on the hosting domain so mail is not marked as spam.
    'mail_from' => 'JIS Group <noreply@jisgroup.in>',
    'mail_from_address' => 'noreply@jisgroup.in',
    // Hosts allowed to submit the form.
    'allowed_hosts' => ['www.jisgroup.in', 'jisgroup.in', 'localhost:8080', '127.0.0.1:8080'],
    'site' => [
        'name' => 'JIS Group',
        'legal_name' => 'JIS Business Solutions Pvt. Ltd.',
        'url' => 'https://www.jisgroup.in',
        'address' => 'C-266, 1st Floor, Sector-63, Noida (U.P.) – 201307',
        'phone' => '+91 72101 06050',
        'office_phone' => '0120-4216290',
    ],
];
