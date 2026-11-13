<?php
// Circle invite link: exploredearborn.com/i/<code>
// Says who sent it (username only) and opens the app's Join screen; without the app, offers the App Store.
declare(strict_types=1);

$cfg = require __DIR__ . '/config.php';
$code = strtoupper((string)($_GET['code'] ?? ''));
if (!preg_match('/^[A-HJ-NP-Z2-9]{8}$/', $code)) {
    http_response_code(404);
    readfile(__DIR__ . '/404.html');
    exit;
}

$info = null;
if ($cfg['supabaseUrl'] && $cfg['supabaseAnonKey']) {
    $ch = curl_init(rtrim($cfg['supabaseUrl'], '/') . '/rest/v1/rpc/circle_invite_info');
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => 4,
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => json_encode(['p_code' => $code]),
        CURLOPT_HTTPHEADER => ['apikey: ' . $cfg['supabaseAnonKey'], 'Authorization: Bearer ' . $cfg['supabaseAnonKey'], 'Content-Type: application/json'],
    ]);
    $res = curl_exec($ch);
    curl_close($ch);
    $info = $res ? json_decode($res, true) : null;
}

$h = fn($s) => htmlspecialchars((string)$s, ENT_QUOTES, 'UTF-8');
$valid = is_array($info) && !empty($info['valid']);
$who = $valid ? '@' . ($info['person']['username'] ?? '') : '';
$title = $valid ? $who . ' invited you to their circle' : 'This invite has expired';
$desc = $valid ? 'Join to see each other’s plans, vote on where to go, and share tips on Explore Dearborn.' : 'Ask for a new link. Invite links last 7 days.';
$appLink = $cfg['appScheme'] . '://i/' . $code;
?><!doctype html>
<html lang="en" data-theme="light">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title><?= $h($title) ?> | <?= $h($cfg['name']) ?></title>
<meta name="description" content="<?= $h($desc) ?>">
<meta name="robots" content="noindex">
<meta property="og:type" content="website">
<meta property="og:site_name" content="<?= $h($cfg['name']) ?>">
<meta property="og:title" content="<?= $h($title) ?>">
<meta property="og:description" content="<?= $h($desc) ?>">
<meta property="og:image" content="<?= $h($cfg['url'] . '/og-image-1200x630.png') ?>">
<meta name="theme-color" content="#0e4a5c">
<link rel="icon" href="/favicon.ico" sizes="any">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Outfit:wght@400;500;600&family=IBM+Plex+Sans+Arabic:wght@400;500;600&display=swap">
<link rel="stylesheet" href="/assets/tokens.css?v=<?= $h($cfg['buildId']) ?>">
<link rel="stylesheet" href="/assets/styles.css?v=<?= $h($cfg['buildId']) ?>">
</head>
<body>
<header class="site-header"><div class="wrap"><a class="logo" href="/"><img src="/assets/brand/explore-dearborn-horizontal.svg" alt="<?= $h($cfg['name']) ?>" width="250" height="40"></a></div></header>
<main class="event">
  <div class="art"><?php if ($valid && !empty($info['person']['avatar_url'])): ?><img src="<?= $h($info['person']['avatar_url']) ?>" alt=""><?php else: ?><img class="mark" src="/assets/brand/explore-dearborn-mark.svg" alt=""><?php endif; ?></div>
  <h1><?= $h($title) ?></h1>
  <p><?= $h($desc) ?></p>
  <?php if ($valid): ?>
  <div class="actions">
    <a class="btn" href="<?= $h($appLink) ?>">Join in <?= $h($cfg['name']) ?></a>
    <?php if ($cfg['appStoreUrl']): ?><a class="btn ghost" href="<?= $h($cfg['appStoreUrl']) ?>">Get the app</a><?php endif; ?>
  </div>
  <p class="faint">Already have the app? Tap Join. New here? Get the app, then open this link again.</p>
  <script>if (/iPhone|iPad|iPod/.test(navigator.userAgent)) setTimeout(function () { location.href = <?= json_encode($appLink) ?>; }, 300);</script>
  <?php endif; ?>
</main>
<footer class="site-footer"><div class="wrap"><span>Explore Dearborn is independent and not affiliated with the City of Dearborn.</span></div></footer>
</body>
</html>
