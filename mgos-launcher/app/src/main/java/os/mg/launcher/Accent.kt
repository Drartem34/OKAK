package os.mg.launcher

import android.app.WallpaperColors
import android.app.WallpaperManager
import android.content.Context
import android.os.Build
import android.os.Handler
import android.os.Looper
import kotlin.concurrent.thread
import kotlin.math.abs

/**
 * Акцент як у mgOS: pywal бере --color5 зі шпалер, тут — найнасиченіший із WallpaperColors.
 * Межі відтінку для хвиль — розкид інших кольорів шпалер навколо акценту (як set_palette_css).
 */
object Accent {
    private val ui = Handler(Looper.getMainLooper())
    private var listening = false

    fun loadStored() {
        Mg.accH = Prefs.accH.toDouble()
        Mg.accS = Prefs.accS.toDouble()
        Mg.accL = Prefs.accL.toDouble()
        Mg.hueLo = Prefs.hueLo.toDouble()
        Mg.hueHi = Prefs.hueHi.toDouble()
    }

    private fun apply(h: Double, s: Double, l: Double, lo: Double, hi: Double) {
        val changed = abs(Mg.hueDiff(Mg.accH, h)) > 0.5 || abs(Mg.accS - s) > 0.01 || abs(Mg.accL - l) > 0.01 ||
            abs(Mg.hueLo - lo) > 0.5 || abs(Mg.hueHi - hi) > 0.5
        Mg.accH = h; Mg.accS = s; Mg.accL = l; Mg.hueLo = lo; Mg.hueHi = hi
        Prefs.accH = h.toFloat(); Prefs.accS = s.toFloat(); Prefs.accL = l.toFloat()
        Prefs.hueLo = lo.toFloat(); Prefs.hueHi = hi.toFloat()
        if (changed) Mg.lookChanged()
    }

    fun refresh(ctx: Context) {
        val app = ctx.applicationContext
        when (Prefs.accentMode) {
            "custom" -> apply(Prefs.customHue.toDouble(), 0.7, 0.56, -15.0, 15.0)
            "system" -> fromSystem(app) ?: fromWallpaperAsync(app)
            else -> fromWallpaperAsync(app)
        }
        if (!listening) {
            listening = true
            try {
                WallpaperManager.getInstance(app).addOnColorsChangedListener({ _, which ->
                    if (which and WallpaperManager.FLAG_SYSTEM != 0 && Prefs.accentMode == "wall") fromWallpaperAsync(app)
                }, ui)
            } catch (_: Exception) {}
        }
    }

    private fun fromSystem(ctx: Context): Unit? {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return null
        val c = ctx.getColor(android.R.color.system_accent1_400)
        val c2 = ctx.getColor(android.R.color.system_accent2_400)
        val c3 = ctx.getColor(android.R.color.system_accent3_400)
        val hsl = Mg.toHsl(c)
        val (lo, hi) = range(hsl[0], listOf(c2, c3))
        apply(hsl[0], hsl[1].coerceIn(0.45, 0.9), hsl[2].coerceIn(0.5, 0.64), lo, hi)
        return Unit
    }

    private fun fromWallpaperAsync(ctx: Context) {
        thread(name = "mg-accent") {
            val wm = WallpaperManager.getInstance(ctx)
            // Наші живі шпалери малюють рівно збережений акцент — не перераховуємо (інакше колір «пливе» по колу)
            val ours = try { wm.wallpaperInfo?.packageName == ctx.packageName } catch (_: Exception) { false }
            if (ours) return@thread
            val wc: WallpaperColors? = try { wm.getWallpaperColors(WallpaperManager.FLAG_SYSTEM) } catch (_: Exception) { null }
            val cols = listOfNotNull(wc?.primaryColor?.toArgb(), wc?.secondaryColor?.toArgb(), wc?.tertiaryColor?.toArgb())
            ui.post {
                val best = pick(cols)
                if (best == null) {
                    if (fromSystem(ctx) == null) apply(280.0, 0.7, 0.55, -15.0, 15.0)
                    return@post
                }
                val (lo, hi) = range(best[0], cols)
                // pywal-акцент на темному фоні світлий і насичений
                apply(best[0], best[1].coerceIn(0.45, 0.92), best[2].coerceIn(0.5, 0.64), lo, hi)
            }
        }
    }

    /** Вибір «color5»: найнасиченіший колір без надто темних/світлих */
    private fun pick(cols: List<Int>): DoubleArray? {
        var best: DoubleArray? = null
        var score = -1.0
        for (c in cols) {
            val h = Mg.toHsl(c)
            if (h[1] < 0.15 || h[2] < 0.1 || h[2] > 0.92) continue
            val sc = h[1] * (1.0 - abs(h[2] - 0.55) * 1.1)
            if (sc > score) { score = sc; best = h }
        }
        return best
    }

    private fun range(hue: Double, cols: List<Int>): Pair<Double, Double> {
        var lo = 0.0
        var hi = 0.0
        for (c in cols) {
            val h = Mg.toHsl(c)
            if (h[1] < 0.15 || h[2] < 0.12 || h[2] > 0.9) continue
            val d = Mg.hueDiff(hue, h[0])
            if (abs(d) > 40) continue
            lo = minOf(lo, d); hi = maxOf(hi, d)
        }
        lo = maxOf(lo, -30.0); hi = minOf(hi, 30.0)
        if (hi - lo < 16) { val c = (lo + hi) / 2; lo = c - 8; hi = c + 8 }
        return lo to hi
    }
}
