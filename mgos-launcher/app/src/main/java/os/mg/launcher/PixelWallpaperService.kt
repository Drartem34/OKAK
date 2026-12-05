package os.mg.launcher

import android.app.WallpaperColors
import android.content.SharedPreferences
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Shader
import android.os.PowerManager
import android.os.SystemClock
import android.service.wallpaper.WallpaperService
import android.view.Choreographer
import android.view.SurfaceHolder
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/** Живі шпалери mgOS Pixel — як pixel_wallpaper: піксельні хвилі на весь екран у кольорі акценту */
class PixelWallpaperService : WallpaperService() {
    override fun onCreateEngine(): Engine = PxEngine()

    inner class PxEngine : Engine(), SharedPreferences.OnSharedPreferenceChangeListener, Choreographer.FrameCallback {
        private val waves = PixelWaves()
        private var visible = false
        private var w = 0
        private var hh = 0
        private var shownAt = 0L
        private var xOff = 0.5f
        private var xOffAt = 0L
        private val shade = Paint()
        private val t0 = SystemClock.uptimeMillis()
        private var posted = false
        private var lastDraw = 0.0
        private var saver = false
        private var saverAt = 0L

        override fun onCreate(surfaceHolder: SurfaceHolder?) {
            super.onCreate(surfaceHolder)
            Mg.init(applicationContext)
            Prefs.register(this)
            waves.fadeFrom = 2.0
        }

        override fun onDestroy() {
            super.onDestroy()
            Prefs.unregister(this)
            stop()
        }

        override fun onSharedPreferenceChanged(sp: SharedPreferences?, key: String?) {
            Accent.loadStored()
            Mg.light = Prefs.theme == "light"
            notifyColorsChanged()
            redraw()
        }

        override fun onVisibilityChanged(v: Boolean) {
            visible = v
            if (v) { if (shownAt == 0L) shownAt = SystemClock.uptimeMillis(); redraw() } else stop()
        }

        override fun onSurfaceChanged(holder: SurfaceHolder?, format: Int, width: Int, height: Int) {
            super.onSurfaceChanged(holder, format, width, height)
            w = width; hh = height
            shade.shader = LinearGradient(0f, height * 0.55f, 0f, height.toFloat(), 0, Color.argb(110, 0, 0, 0), Shader.TileMode.CLAMP)
            redraw()
        }

        override fun onSurfaceDestroyed(holder: SurfaceHolder?) {
            super.onSurfaceDestroyed(holder)
            visible = false
            stop()
        }

        override fun onOffsetsChanged(xOffset: Float, yOffset: Float, xStep: Float, yStep: Float, xPx: Int, yPx: Int) {
            if (xOffset != xOff) { xOff = xOffset; xOffAt = SystemClock.uptimeMillis() }
        }

        override fun onComputeColors(): WallpaperColors {
            val a = Color.valueOf(Mg.hsl(Mg.accH, Mg.accS, 0.5))
            val b = Color.valueOf(Mg.hsl(Mg.accH + Mg.hueHi, Mg.accS, 0.35))
            return WallpaperColors(a, b, Color.valueOf(Mg.hsl(Mg.accH, 0.3, 0.12)))
        }

        // ---------- кадри: рівно по vsync, як Ticker ----------
        private fun redraw() { lastDraw = 0.0; schedule(0.0) }

        private fun schedule(delayMs: Double) {
            if (posted || !visible) return
            posted = true
            if (delayMs > 4) Choreographer.getInstance().postFrameCallbackDelayed(this, delayMs.toLong())
            else Choreographer.getInstance().postFrameCallback(this)
        }

        private fun stop() {
            if (posted) { Choreographer.getInstance().removeFrameCallback(this); posted = false }
        }

        override fun doFrame(frameTimeNanos: Long) {
            posted = false
            if (!visible || w == 0) return
            val now = frameTimeNanos / 1_000_000.0
            // енергозбереження перевіряємо раз на 5 с (це запит до системи), а не кожен кадр
            val up = SystemClock.uptimeMillis()
            if (up - saverAt > 5000) { saverAt = up; saver = getSystemService(PowerManager::class.java).isPowerSaveMode }
            // шпалери на весь екран — показуємо рідше за анімації лаунчера, але змішуємо кадри, тож рух плавний
            val (want, compute) = when {
                saver || Prefs.effects == 0 -> 8 to 4
                Prefs.effects == 1 -> if (Perf.weak) 30 to 10 else 30 to 15
                else -> if (Perf.weak) 30 to 15 else 60 to 30
            }
            val vs = Ticker.vsyncMs
            val div = max(1, (1000.0 / vs / want + 0.01).toInt())
            val period = vs * div
            if (now - lastDraw >= period - min(period * 0.25, 6.0)) {
                lastDraw = now
                // під час гортання сторінок хвилі «зсуваються» — тоді рахуємо кожен кадр без змішування
                val swiping = up - xOffAt < 400
                render((now - t0) / 1000.0, if (swiping || compute >= 1000.0 / period) 0.0 else 1.0 / compute)
            }
            schedule(lastDraw + period - now - vs * 1.5)
        }

        private fun render(t: Double, step: Double) {
            val c = try { surfaceHolder.lockHardwareCanvas() } catch (_: Exception) { null } ?: return
            try {
                waves.syncAccent()
                waves.style = Prefs.wpStyle
                waves.cellPx = Mg.dp(Prefs.wpCell.toFloat()).roundToInt().toFloat().coerceAtLeast(3f)
                waves.t = t + xOff * 6.0   // гортання сторінок трохи «зсуває» хвилі
                waves.step = step
                waves.reveal = ((SystemClock.uptimeMillis() - shownAt) / 1400.0).coerceIn(0.0, 1.0)
                c.drawColor(if (Mg.light) Color.rgb(240, 240, 244) else Color.rgb(12, 12, 16))
                waves.draw(c, w, hh)
                if (!Mg.light) c.drawRect(0f, hh * 0.55f, w.toFloat(), hh.toFloat(), shade)
            } finally {
                surfaceHolder.unlockCanvasAndPost(c)
            }
        }
    }
}
