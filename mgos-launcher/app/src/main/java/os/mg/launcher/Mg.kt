package os.mg.launcher

import android.content.Context
import android.graphics.Color
import android.graphics.Typeface
import android.os.SystemClock
import android.view.Choreographer
import android.view.View
import android.view.animation.AnimationUtils
import kotlin.math.abs
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * Спільний стан вигляду mgOS: тема, акцент (як --color5 з pywal), шрифти, кольори плашок.
 * Акцент береться зі шпалер (WallpaperColors), з Material You або задається вручну — див. [Accent].
 */
object Mg {
    lateinit var app: Context
        private set
    var density = 3f
        private set
    var scaled = 3f
        private set
    lateinit var mono: Typeface          // JetBrains Mono ExtraBold — піксельні підписи, як у SYSui
        private set
    lateinit var monoBold: Typeface
        private set
    val sans: Typeface = Typeface.create("sans-serif", Typeface.NORMAL)
    val sansBold: Typeface = Typeface.create("sans-serif", Typeface.BOLD)
    val sansMedium: Typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)

    fun init(ctx: Context) {
        if (::app.isInitialized) return
        app = ctx.applicationContext
        val dm = app.resources.displayMetrics
        density = dm.density
        scaled = dm.density * app.resources.configuration.fontScale.coerceIn(0.85f, 1.15f)
        mono = app.resources.getFont(R.font.jbm_extrabold)
        monoBold = app.resources.getFont(R.font.jbm_bold)
        Prefs.init(app)
        Perf.init(app)
        light = Prefs.theme == "light"
        Accent.loadStored()
    }

    fun dp(v: Float) = v * density
    fun dp(v: Int) = v * density
    fun sp(v: Float) = v * scaled

    // ---------- тема ----------
    var light = false

    /** Основний текст: #F5F5F7 у темній темі, #121212 у світлій */
    fun fg(a: Float = 1f): Int = if (light) argb(a, 18, 18, 18) else argb(a, 245, 245, 247)
    /** Фон картки-блоку (як блок годинника: 0.078, 0.078, 0.094 @ 0.965) */
    fun cardBg(a: Float = 0.965f): Int = if (light) argb(a, 246, 246, 248) else argb(a, 20, 20, 24)
    /** Плашки топбару (бульбашка годинника: 0.118, 0.118, 0.18 @ 0.8) */
    fun pillBg(): Int = if (light) argb(0.9f, 245, 245, 245) else argb(0.8f, 30, 30, 46)
    fun pillBorder(): Int = if (light) argb(0.1f, 0, 0, 0) else argb(0.1f, 255, 255, 255)
    fun cardBorder(): Int = if (light) argb(0.12f, 0, 0, 0) else argb(0.09f, 255, 255, 255)
    /** Під-блоки всередині картки */
    fun blockBg(): Int = if (light) argb(0.05f, 0, 0, 0) else argb(0.045f, 255, 255, 255)
    fun blockBorder(): Int = if (light) argb(0.06f, 0, 0, 0) else argb(0.06f, 255, 255, 255)
    /** Док (#1e1e1e @ 0.8) */
    fun dockBg(): Int = if (light) argb(0.82f, 255, 255, 255) else argb(0.8f, 30, 30, 30)
    /** Нейтральні «пікселі» (кнопки, порожні бари) — білий з малою прозорістю */
    fun ink(a: Float): Int = if (light) argb(a * 1.3f, 0, 0, 0) else argb(a, 255, 255, 255)

    // ---------- акцент ----------
    var accH = 280.0
    var accS = 0.7
    var accL = 0.55
    var hueLo = -15.0
    var hueHi = 15.0

    val accent: Int get() = hsl(accH, accS.coerceIn(0.35, 0.95), accL.coerceIn(0.45, 0.68))
    fun accentA(a: Float): Int = withAlpha(accent, a)

    /** Як accent_px у clock_popover.h: рівно акцент, лише з легким градієнтом яскравості по ширині */
    fun accentPx(x01: Double, light: Double): Int {
        val l = (light + (accL - 0.56) * 0.6 + (x01 - 0.5) * 0.04).coerceIn(0.0, 0.95)
        val ll = if (this.light) (l * 0.82).coerceAtMost(0.62) else l
        return hsl(accH + (x01 - 0.5) * 6, accS.coerceIn(0.35, 0.95), ll)
    }

    private val listeners = LinkedHashSet<() -> Unit>()
    fun onLook(cb: () -> Unit) { listeners += cb }
    fun offLook(cb: () -> Unit) { listeners -= cb }
    fun lookChanged() { listeners.toList().forEach { it() } }

    // ---------- кольори ----------
    fun argb(a: Float, r: Int, g: Int, b: Int) = Color.argb((a.coerceIn(0f, 1f) * 255).roundToInt(), r, g, b)
    fun withAlpha(c: Int, a: Float) = (c and 0x00FFFFFF) or ((a.coerceIn(0f, 1f) * Color.alpha(c)).roundToInt() shl 24)

    fun hsl(h: Double, s: Double, l: Double): Int {
        val hh = (((h % 360) + 360) % 360) / 360.0
        if (s <= 0) { val v = (l * 255).roundToInt().coerceIn(0, 255); return Color.rgb(v, v, v) }
        val q = if (l < 0.5) l * (1 + s) else l + s - l * s
        val p = 2 * l - q
        fun ch(t0: Double): Int {
            var t = t0
            if (t < 0) t += 1.0
            if (t > 1) t -= 1.0
            val v = when {
                t < 1.0 / 6 -> p + (q - p) * 6 * t
                t < 0.5 -> q
                t < 2.0 / 3 -> p + (q - p) * (2.0 / 3 - t) * 6
                else -> p
            }
            return (v.coerceIn(0.0, 1.0) * 255).roundToInt()
        }
        return Color.rgb(ch(hh + 1.0 / 3), ch(hh), ch(hh - 1.0 / 3))
    }

    /** RGB → (h, s, l) */
    fun toHsl(c: Int): DoubleArray {
        val r = Color.red(c) / 255.0
        val g = Color.green(c) / 255.0
        val b = Color.blue(c) / 255.0
        val mx = max(r, max(g, b))
        val mn = min(r, min(g, b))
        val l = (mx + mn) / 2
        if (mx == mn) return doubleArrayOf(0.0, 0.0, l)
        val d = mx - mn
        val s = if (l > 0.5) d / (2 - mx - mn) else d / (mx + mn)
        var h = when (mx) {
            r -> (g - b) / d + (if (g < b) 6 else 0)
            g -> (b - r) / d + 2
            else -> (r - g) / d + 4
        }
        h *= 60
        return doubleArrayOf(h, s, l)
    }

    fun mix(a: Int, b: Int, t: Float): Int {
        val k = t.coerceIn(0f, 1f)
        fun m(x: Int, y: Int) = (x + (y - x) * k).roundToInt()
        return Color.argb(m(Color.alpha(a), Color.alpha(b)), m(Color.red(a), Color.red(b)),
            m(Color.green(a), Color.green(b)), m(Color.blue(a), Color.blue(b)))
    }

    fun hueDiff(a: Double, b: Double): Double {
        var d = (b - a) % 360
        if (d > 180) d -= 360
        if (d < -180) d += 360
        return d
    }

    // ---------- плавності (з clock_popover.h) ----------
    fun easeOutSoft(k: Double): Double { val x = 1 - k.coerceIn(0.0, 1.0); return 1 - x * x * x }
    fun easeInOut(k: Double): Double = if (k < 0.5) 4 * k * k * k else 1 - Math.pow(-2 * k + 2, 3.0) / 2
    /** Згасаюча пружина: з 1 до 0, трохи «пролітає» нуль і осідає */
    fun springClose(k: Double): Double {
        val a = 6.0
        val b = 7.0
        return Math.exp(-a * k) * (Math.cos(b * k) + a / b * Math.sin(b * k))
    }
    fun smooth(x: Double): Double { val k = x.coerceIn(0.0, 1.0); return k * k * (3 - 2 * k) }
    fun lerp(a: Float, b: Float, t: Float) = a + (b - a) * t
    fun near(a: Float, b: Float) = abs(a - b) < 0.5f
    fun floorMod(a: Double, b: Double) = a - b * floor(a / b)
}

/**
 * Спільний «годинник анімацій» (як g_t у SYSui). Перемальовує зареєстровані в'юшки з частотою, кратною
 * частоті екрана (60 Гц → 60/30/10 кадрів, 120 Гц → 120/60/30…), щоб кадри йшли рівно, без ривків «3-2-3».
 * Час [t] під час кадру — момент vsync цього кадру, однаковий для всіх в'юшок, тож рух рівномірний.
 * Піксельні хвилі рахуються рідше ([stepFps]), а між порахованими кадрами плавно змішуються (див. PixelWaves).
 */
object Ticker : Choreographer.FrameCallback {
    private val t0 = SystemClock.uptimeMillis()
    /** Секунди від старту. Усередині кадру — час vsync (AnimationUtils «заморожує» його на кадр) */
    val t: Double get() = (AnimationUtils.currentAnimationTimeMillis() - t0) / 1000.0
    private val views = LinkedHashSet<View>()
    private var posted = false
    private var lastFrame = 0.0
    var paused = false
        set(v) { field = v; kick() }

    /** Період оновлення екрана, мс (оновлюється з Display, коли телефон перемикає 60/90/120 Гц) */
    var vsyncMs = 1000.0 / 60
        private set
    fun setRefresh(hz: Float) { if (hz in 20f..250f) vsyncMs = 1000.0 / hz }

    /** Бажані кадри/с: Економ — 10, Баланс — 60 (слабкий телефон — 30), Макс — скільки тягне екран */
    private val want: Int get() = if (Sys.saver) 10 else when (Prefs.effects) {
        0 -> 10
        1 -> if (Perf.weak) 30 else 60
        else -> if (Perf.weak) 60 else 120
    }
    /** Ціла кількість vsync на кадр анімації */
    private val div: Int get() = max(1, (1000.0 / vsyncMs / want + 0.01).toInt())   // 90 Гц і 60 → 90, а не 45
    /** Реальні кадри/с анімацій на цьому екрані */
    val fps: Int get() = (1000.0 / vsyncMs / div).roundToInt()

    /** Скільки разів на секунду рахувати нові кадри піксельних хвиль */
    val stepFps: Int get() = if (Sys.saver) 5 else when (Prefs.effects) {
        0 -> 5
        1 -> if (Perf.weak) 15 else 30
        else -> if (Perf.weak) 30 else 60
    }
    /** Крок між порахованими кадрами хвиль, с (0 — рахувати кожен кадр) */
    val waveStep: Double get() = if (stepFps >= fps) 0.0 else 1.0 / stepFps

    /** Вид, повністю закритий іншим (напр. блок годинника під шухлядою) — його анімації стоять */
    var covered: View? = null

    fun add(v: View) { if (views.add(v)) kick() }
    fun remove(v: View) { views.remove(v) }

    private fun kick(delayMs: Double = 0.0) {
        if (!posted && !paused && views.isNotEmpty()) {
            posted = true
            // при малій частоті не прокидаємось на кожен vsync, а спимо майже до потрібного
            if (delayMs > 4) Choreographer.getInstance().postFrameCallbackDelayed(this, delayMs.toLong())
            else Choreographer.getInstance().postFrameCallback(this)
        }
    }

    override fun doFrame(frameTimeNanos: Long) {
        posted = false
        if (paused || views.isEmpty()) return
        val now = frameTimeNanos / 1_000_000.0
        val period = vsyncMs * div
        // запас у чверть періоду: навіть якщо частоту екрана визначено не так, кадри лягають рівно на vsync
        if (now - lastFrame >= period - min(period * 0.25, 6.0)) {
            lastFrame = now
            // невидимі (сховані, прозорі, під шухлядою застосунків) не перемальовуємо
            for (v in views.toList()) if (v.isShown && v.alpha > 0.01f && v !== covered) v.invalidate()
        }
        kick(lastFrame + period - now - vsyncMs * 1.5)
    }

    /** Плавне наближення, що не залежить від частоти кадрів: rate — «швидкість» за секунду */
    fun approach(cur: Double, target: Double, rate: Double, dt: Double): Double =
        target + (cur - target) * kotlin.math.exp(-rate * dt.coerceIn(0.0, 0.25))
}
