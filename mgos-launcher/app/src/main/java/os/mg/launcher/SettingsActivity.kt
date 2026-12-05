package os.mg.launcher

import android.app.Activity
import android.app.NotificationManager
import android.app.WallpaperManager
import android.app.role.RoleManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Canvas
import android.graphics.RectF
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.view.HapticFeedbackConstants
import android.view.MotionEvent
import android.view.View
import android.view.WindowInsets
import android.widget.LinearLayout
import android.widget.ScrollView
import kotlin.math.roundToInt

/** Налаштування mgOS (як «Налаштування» в Ignis): вигляд, головний екран, ефекти, шпалери, доступи */
class SettingsActivity : Activity() {
    private lateinit var list: LinearLayout
    private val rows = ArrayList<View>()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        Mg.init(this)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) window.setDecorFitsSystemWindows(false)
        window.decorView.setBackgroundColor(Mg.cardBg(1f))
        val scroll = ScrollView(this).apply { isVerticalScrollBarEnabled = false; overScrollMode = View.OVER_SCROLL_NEVER }
        list = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        scroll.addView(list)
        setContentView(scroll)
        scroll.setOnApplyWindowInsetsListener { _, ins ->
            val (t, b) = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                ins.getInsets(WindowInsets.Type.systemBars()).let { it.top to it.bottom }
            } else {
                @Suppress("DEPRECATION")
                ins.systemWindowInsetTop to ins.systemWindowInsetBottom
            }
            list.setPadding(0, 0, 0, b + Mg.dp(24).toInt())
            header.insetTop = t
            header.requestLayout()
            ins
        }
        build()
    }

    private lateinit var header: Header

    private fun build() {
        list.removeAllViews()
        rows.clear()
        header = Header(this)
        list.addView(header)

        section("ВИГЛЯД")
        row("Тема", "Колір карток, плашок і доку", { if (Mg.light) "СВІТЛА" else "ТЕМНА" }) {
            Prefs.theme = if (Mg.light) "dark" else "light"
            Mg.light = Prefs.theme == "light"
            window.decorView.setBackgroundColor(Mg.cardBg(1f))
            Mg.lookChanged()
        }
        row("Акцент", "Як --color5 у pywal: колір, з якого все світиться", {
            when (Prefs.accentMode) { "system" -> "MATERIAL YOU"; "custom" -> "СВІЙ"; else -> "ЗІ ШПАЛЕР" }
        }) {
            val modes = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) listOf("wall", "system", "custom") else listOf("wall", "custom")
            Prefs.accentMode = modes[(modes.indexOf(Prefs.accentMode) + 1) % modes.size]
            Accent.refresh(this)
            build()
        }
        if (Prefs.accentMode == "custom") hueRow()
        row("Піксельні шапки", "Анімація в шапці блоку годинника і списку застосунків", { styleName(Prefs.headerStyle) }) {
            Prefs.headerStyle = next(STYLES, Prefs.headerStyle)
        }
        row("Іконки", "Оригінальні, тематичні (монохромні в акценті) або піксельні", {
            when (Prefs.iconStyle) { "themed" -> "ТЕМАТИЧНІ"; "pixel" -> "ПІКСЕЛЬНІ"; else -> "ОРИГІНАЛЬНІ" }
        }) { Prefs.iconStyle = next(listOf("orig", "themed", "pixel"), Prefs.iconStyle); Apps.clearIcons() }

        section("ГОЛОВНИЙ ЕКРАН")
        row("Блок годинника", "Спливаючий — виїжджає з бульбашки годинника поверх іконок; закріплений — відсуває іконки", {
            if (Prefs.cardPinned) "ЗАКРІПЛЕНИЙ" else "СПЛИВАЮЧИЙ"
        }) { Prefs.cardPinned = !Prefs.cardPinned }
        row("Колонки", "Іконок у рядку на головному і в списку", { Prefs.cols.toString() }) { Prefs.cols = if (Prefs.cols == 4) 5 else 4 }
        row("Підписи іконок", "Назви під іконками на головному", { if (Prefs.labels) "ТАК" else "НІ" }) { Prefs.labels = !Prefs.labels }
        row("Системний статус-бар", "Сховати — лишиться лише топбар mgOS", { if (Prefs.statusBar) "ПОКАЗУВАТИ" else "СХОВАНО" }) { Prefs.statusBar = !Prefs.statusBar }
        row("Рамка доку", "Тонка біла або в кольорі акценту", { if (Prefs.dockBorder == "accent") "АКЦЕНТ" else "ТОНКА" }) {
            Prefs.dockBorder = if (Prefs.dockBorder == "accent") "subtle" else "accent"
        }
        row("Монітор у доку", "Номер сторінки, RAM і зайнята пам'ять", { if (Prefs.dockStats) "ТАК" else "НІ" }) { Prefs.dockStats = !Prefs.dockStats }

        section("ЕФЕКТИ")
        row("Анімації", if (Perf.weak) "Слабкий телефон: Економ — 10 кадрів/с, Баланс — 30 без блюру, Макс — 60"
            else "Економ — 10 кадрів/с без блюру, Баланс — 60, Макс — як екран (до 120). Енергозбереження — Економ", {
            when (Prefs.effects) { 0 -> "ЕКОНОМ"; 1 -> "БАЛАНС"; else -> "МАКС" }
        }) { Prefs.effects = (Prefs.effects + 1) % 3 }

        section("MG SHARE")
        row("Пристрої", "Свої ПК: надіслати файл, з'єднати новий через QR", {
            Share.init(this); if (Share.devices.isEmpty()) "ДОДАТИ" else Share.devices.size.toString()
        }) { startActivity(Intent(this, ShareActivity::class.java)) }
        row("Приймати на головному", "Поки відкритий головний екран, ПК бачить телефон і може слати файли й посилання", {
            if (Prefs.shareHome) "ТАК" else "НІ"
        }) { Prefs.shareHome = !Prefs.shareHome }

        section("ЖИВІ ШПАЛЕРИ")
        row("Встановити mgOS Pixel", "Піксельні хвилі на весь екран у кольорі акценту", { "→" }) {
            val i = Intent(WallpaperManager.ACTION_CHANGE_LIVE_WALLPAPER)
                .putExtra(WallpaperManager.EXTRA_LIVE_WALLPAPER_COMPONENT, ComponentName(this, PixelWallpaperService::class.java))
            try { startActivity(i) } catch (_: Exception) {}
        }
        row("Стиль шпалер", "Що малюють живі шпалери", { styleName(Prefs.wpStyle) }) { Prefs.wpStyle = next(STYLES, Prefs.wpStyle) }
        row("Розмір пікселя", "Більший — грубіше і економніше", { "${Prefs.wpCell} DP" }) {
            Prefs.wpCell = next(listOf(4, 6, 8, 10), Prefs.wpCell)
        }

        section("ДОСТУПИ")
        row("Лаунчер за замовчуванням", "Щоб кнопка «Додому» відкривала mgOS", { if (isHome()) "✓" else "НАЛАШТУВАТИ" }) {
            val rm = getSystemService(RoleManager::class.java)
            if (rm != null && rm.isRoleAvailable(RoleManager.ROLE_HOME) && !rm.isRoleHeld(RoleManager.ROLE_HOME)) {
                @Suppress("DEPRECATION")
                startActivityForResult(rm.createRequestRoleIntent(RoleManager.ROLE_HOME), 1)
            } else go(Intent(Settings.ACTION_HOME_SETTINGS))
        }
        row("Музика та сповіщення", "Плеєри в блоці годинника, лічильник і крапки", { if (NotifListener.granted(this)) "✓" else "ДОЗВОЛИТИ" }) {
            val i = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R)
                Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS)
                    .putExtra(Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME, NotifListener.component(this).flattenToString())
            else Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)
            go(i, Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
        }
        row("Яскравість", "Повзунок яскравості в центрі керування", { if (Settings.System.canWrite(this)) "✓" else "ДОЗВОЛИТИ" }) {
            go(Intent(Settings.ACTION_MANAGE_WRITE_SETTINGS, Uri.parse("package:$packageName")))
        }
        row("«Не турбувати»", "Перемикач у центрі керування", {
            if (getSystemService(NotificationManager::class.java).isNotificationPolicyAccessGranted) "✓" else "ДОЗВОЛИТИ"
        }) { go(Intent(Settings.ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS)) }

        section("ПРО")
        row("mgOS Launcher 1.0", "За мотивами Megumin OS 6.5 (Hyprland + SYSui)", { "" }) {}
    }

    private val STYLES = listOf("waves", "rain", "eq", "life")
    private fun styleName(s: String) = when (s) { "rain" -> "ДОЩ"; "eq" -> "ЕКВАЛАЙЗЕР"; "life" -> "ЖИТТЯ"; else -> "ХВИЛІ" }
    private fun <T> next(l: List<T>, cur: T): T = l[(l.indexOf(cur) + 1) % l.size]

    private fun isHome(): Boolean {
        val rm = getSystemService(RoleManager::class.java)
        return rm != null && rm.isRoleAvailable(RoleManager.ROLE_HOME) && rm.isRoleHeld(RoleManager.ROLE_HOME)
    }

    private fun go(i: Intent, fallback: Intent? = null) {
        try { startActivity(i) } catch (_: Exception) { fallback?.let { try { startActivity(it) } catch (_: Exception) {} } }
    }

    override fun onResume() {
        super.onResume()
        Ticker.paused = false
        NotifListener.recheck()
        for (r in rows) r.invalidate()
    }

    private fun section(t: String) {
        list.addView(SectionView(this, t), LinearLayout.LayoutParams(-1, Mg.dp(44).toInt()))
    }

    private fun row(title: String, sub: String, value: () -> String, click: () -> Unit) {
        val v = RowView(this, title, sub, value) { click(); for (r in rows) r.invalidate(); header.invalidate() }
        rows += v
        list.addView(v, LinearLayout.LayoutParams(-1, Mg.dp(72).toInt()))
    }

    private fun hueRow() {
        val v = HueView(this)
        rows += v
        list.addView(v, LinearLayout.LayoutParams(-1, Mg.dp(64).toInt()))
    }

    // ---------------- в'юшки ----------------
    class Header(ctx: Context) : View(ctx) {
        var insetTop = 0
        private val waves = PixelWaves()
        override fun onMeasure(w: Int, h: Int) = setMeasuredDimension(MeasureSpec.getSize(w), insetTop + Mg.dp(132).toInt())
        override fun onAttachedToWindow() { super.onAttachedToWindow(); Ticker.add(this) }
        override fun onDetachedFromWindow() { super.onDetachedFromWindow(); Ticker.remove(this) }
        override fun onDraw(c: Canvas) {
            waves.syncAccent()
            waves.style = Prefs.headerStyle
            waves.t = Ticker.t
            waves.cellPx = Mg.dp(5f).roundToInt().toFloat()
            waves.fadeFrom = 0.45
            waves.draw(c, width, height)
            Px.label(c, "MGOS", Mg.dp(22f), insetTop + Mg.dp(58f), 10f, Mg.fg(0.7f), 0, 0.2f)
            Px.label(c, "Налаштування", Mg.dp(22f), insetTop + Mg.dp(92f), 28f, Mg.fg(1f), 0, -0.01f, Mg.sansBold)
        }
    }

    class SectionView(ctx: Context, private val t: String) : View(ctx) {
        override fun onDraw(c: Canvas) {
            Px.label(c, t, Mg.dp(24f), height - Mg.dp(12f), 9.5f, Mg.accentPx(0.5, 0.64), 0, 0.16f)
        }
    }

    class RowView(ctx: Context, private val title: String, private val sub: String, private val value: () -> String, private val click: () -> Unit) : View(ctx) {
        private var down = false
        override fun onDraw(c: Canvas) {
            val r = RectF(Mg.dp(14f), Mg.dp(4f), width - Mg.dp(14f), height - Mg.dp(4f))
            Px.round(c, r, Mg.dp(16f), if (down) Mg.ink(0.08f) else Mg.blockBg(), Mg.blockBorder())
            val v = value()
            val vw = if (v.isNotEmpty()) Px.measure(v, 9.5f) + Mg.dp(20f) else 0f
            val maxW = r.width() - Mg.dp(32f) - vw
            Px.label(c, title, r.left + Mg.dp(16f), r.top + Mg.dp(27f), 15f, Mg.fg(0.95f), 0, 0f, Mg.sansBold, maxW)
            Px.label(c, sub, r.left + Mg.dp(16f), r.top + Mg.dp(46f), 11.5f, Mg.fg(0.55f), 0, 0f, Mg.sans, maxW)
            if (v.isNotEmpty()) {
                val ok = v == "✓"
                val chip = RectF(r.right - Mg.dp(12f) - vw, r.centerY() - Mg.dp(13f), r.right - Mg.dp(12f), r.centerY() + Mg.dp(13f))
                Px.round(c, chip, Mg.dp(9f), if (ok) Mg.accentA(0.9f) else Mg.ink(0.08f))
                if (ok) Px.icon(c, "check", chip.centerX(), chip.centerY(), Mg.dp(1.8f), Mg.argb(1f, 255, 255, 255))
                else Px.label(c, v, chip.centerX(), chip.centerY() + Mg.sp(3.4f), 9.5f, Mg.fg(0.9f), 2, 0.1f)
            }
        }

        override fun onTouchEvent(e: MotionEvent): Boolean {
            when (e.actionMasked) {
                MotionEvent.ACTION_DOWN -> { down = true; invalidate() }
                MotionEvent.ACTION_UP -> {
                    if (down) { performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK); click() }
                    down = false; invalidate()
                }
                MotionEvent.ACTION_MOVE -> if (e.y < 0 || e.y > height) { down = false; invalidate() }
                MotionEvent.ACTION_CANCEL -> { down = false; invalidate() }
            }
            return true
        }
    }

    /** Свій відтінок акценту: піксельна веселка */
    class HueView(ctx: Context) : View(ctx) {
        override fun onDraw(c: Canvas) {
            val r = RectF(Mg.dp(14f), Mg.dp(4f), width - Mg.dp(14f), height - Mg.dp(4f))
            Px.round(c, r, Mg.dp(16f), Mg.blockBg(), Mg.blockBorder())
            val cell = Mg.dp(3f).roundToInt().toFloat()
            val track = RectF(r.left + Mg.dp(16f), r.centerY() - cell * 2, r.right - Mg.dp(16f), r.centerY() + cell * 2)
            val cols = (track.width() / cell).toInt()
            for (x in 0 until cols) for (y in 0 until 4) {
                val l = 0.56 + (Px.bay(x, y) - 0.5) * 0.08 + (if (y == 0) 0.08 else 0.0)
                Px.rect(c, track.left + x * cell, track.top + y * cell, cell - 1, cell - 1, Mg.hsl(x * 360.0 / cols, 0.7, l))
            }
            val kx = track.left + Prefs.customHue / 360f * track.width()
            Px.rect(c, kx - cell, track.top - cell * 2, cell * 2, cell * 8, Mg.fg(0.95f))
        }

        override fun onTouchEvent(e: MotionEvent): Boolean {
            parent.requestDisallowInterceptTouchEvent(true)
            val l = Mg.dp(30f)
            val f = ((e.x - l) / (width - l * 2)).coerceIn(0f, 1f)
            Prefs.customHue = (f * 360).roundToInt()
            if (e.actionMasked == MotionEvent.ACTION_UP) Accent.refresh(context)
            invalidate()
            return true
        }
    }
}
