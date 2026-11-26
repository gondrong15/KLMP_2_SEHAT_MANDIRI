<?php $basePath = $basePath ?? ''; ?>
<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title><?= htmlspecialchars($pageTitle ?? 'Klinik Sehat Mandiri — Sistem Informasi Klinik') ?></title>
<meta name="theme-color" content="#0B6E63">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%230B6E63'/%3E%3Cpath d='M16 8v16M8 16h16' stroke='white' stroke-width='4' stroke-linecap='round'/%3E%3C/svg%3E">
<link rel="stylesheet" href="<?= $basePath ?>assets/css/style.css">
</head>
<body>
<div id="root"></div>
<div class="phone" id="app" hidden></div>
<div id="modal" hidden></div>
<div id="toast" aria-live="polite"></div>
