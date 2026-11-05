<?php
// Waitlist signup: appends to a CSV stored OUTSIDE public_html, then redirects back.
declare(strict_types=1);

$lang = (($_POST['lang'] ?? '') === 'ar') ? 'ar' : 'en';
$back = $lang === 'ar' ? '/ar/' : '/';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    header("Location: $back", true, 303);
    exit;
}

// Bots fill the hidden "website" field; pretend success.
if (!empty($_POST['website'])) {
    header("Location: {$back}?joined=1", true, 303);
    exit;
}

$email = strtolower(trim((string)($_POST['email'] ?? '')));
if (!filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($email) > 254) {
    header("Location: {$back}?error=1#email", true, 303);
    exit;
}

$dir = dirname(__DIR__) . '/private';
if (!is_dir($dir)) {
    mkdir($dir, 0700, true);
}
$file = $dir . '/waitlist.csv';

// A real waitlist stays small; past 2 MB (tens of thousands of sign-ups) it's a flood, so stop writing.
if (is_file($file) && filesize($file) > 2 * 1024 * 1024) {
    header("Location: {$back}?error=1#email", true, 303);
    exit;
}
// "=", "+", "-" and "@" at the start of a cell run as formulas in Excel; a leading apostrophe keeps it text.
$cell = fn(string $v) => preg_match('/^[=+\-@]/', $v) ? "'" . $v : $v;

// Skip duplicates.
$existing = is_file($file) ? file($file, FILE_IGNORE_NEW_LINES) : [];
foreach ($existing as $line) {
    if (str_starts_with($line, $cell($email) . ',')) {
        header("Location: {$back}?joined=1", true, 303);
        exit;
    }
}

$fp = fopen($file, 'a');
if ($fp && flock($fp, LOCK_EX)) {
    fputcsv($fp, [$cell($email), $lang, gmdate('c')]);
    flock($fp, LOCK_UN);
    fclose($fp);
    header("Location: {$back}?joined=1", true, 303);
} else {
    header("Location: {$back}?error=1#email", true, 303);
}
