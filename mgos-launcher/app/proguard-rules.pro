# Сервіси/ресивери/активності з маніфесту AGP зберігає сам.
-keepattributes SourceFile,LineNumberTable
# zxing-android-embedded: ScanContract посилається на androidx.activity (compileOnly) — ми його не використовуємо
-dontwarn androidx.**
