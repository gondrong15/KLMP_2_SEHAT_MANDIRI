<?php $basePath = $basePath ?? ''; ?>
<!-- Core Database & Helper -->
<script src="<?= $basePath ?>assets/js/db.js"></script>
<script src="<?= $basePath ?>assets/js/utils.js"></script>

<!-- 4 Entitas Utama (Model/API + View) -->
<script src="<?= $basePath ?>assets/js/entities/pasien.js"></script>
<script src="<?= $basePath ?>assets/js/entities/dokter.js"></script>
<script src="<?= $basePath ?>assets/js/entities/rekam_medis.js"></script>
<script src="<?= $basePath ?>assets/js/entities/pembayaran.js"></script>

<!-- App Router & Entrypoint -->
<script src="<?= $basePath ?>assets/js/app.js"></script>
</body>
</html>
