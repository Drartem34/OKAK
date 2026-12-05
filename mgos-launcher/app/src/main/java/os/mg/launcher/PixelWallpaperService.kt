package os.mg.launcher

import android.app.WallpaperColors
import android.content.SharedPreferences
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Shader
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import android.service.wallpaper.WallpaperService
import android.view.SurfaceHolder
import kotlin.math.roundToInt

/** Живі шпалери mgOS Pixel — як pixel_wallpaper: піксельні хвилі на весь екран у кольорі акценту */
class PixelWallpaperService : WallpaperService() {
    override fun onCreateEngine(): Engine = PxEngine()

    inner class PxEngine : Engine(), SharedPreferences.OnSharedPreferenceChangeListener {
        private val h = Handler(Looper.getMainLooper())
        private val waves = PixelWaves()
        private var visible = false
        private var w = 0
        private var hh = 0
        private var shownAt = 0L
        private var xOff = 0.5f
        private val shade = Paint()
        private val t0 = SystemClock.uptimeMillis()
        private val frame = Runnable { draw() }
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
            h.removeCallbacks(frame)
        }

        override fun onSharedPreferenceChanged(sp: SharedPreferences?, key: String?) {
            Accent.loadStored()
            Mg.light = Prefs.theme == "light"
            notifyColorsChanged()
            if (visible) { h.removeCallbacks(frame); h.post(frame) }
        }

        override fun onVisibilityChanged(v: Boolean) {
            visible = v
            if (v) { if (shownAt == 0L) shownAt = SystemClock.uptimeMillis(); h.post(frame) } else h.removeCallbacks(frame)
        }

        override fun onSurfaceChanged(holder: SurfaceHolder?, format: Int, width: Int, height: Int) {
            super.onSurfaceChanged(holder, format, width, height)
            w = width; hh = height
            shade.shader = LinearGradient(0f, height * 0.55f, 0f, height.toFloat(), 0, Color.argb(110, 0, 0, 0), Shader.TileMode.CLAMP)
            if (visible) { h.removeCallbacks(frame); h.post(frame) }
        }

        override fun onSurfaceDestroyed(holder: SurfaceHolder?) {
            super.onSurfaceDestroyed(holder)
            visible = false
            h.removeCallbacks(frame)
        }

        override fun onOffsetsChanged(xOffset: Float, yOffset: Float, xStep: Float, yStep: Float, xPx: Int, yPx: Int) {
            xOff = xOffset
        }

        override fun onComputeColors(): WallpaperColors {
            val a = Color.valueOf(Mg.hsl(Mg.accH, Mg.accS, 0.5))
            val b = Color.valueOf(Mg.hsl(Mg.accH + Mg.hueHi, Mg.accS, 0.35))
            return WallpaperColors(a, b, Color.valueOf(Mg.hsl(Mg.accH, 0.3, 0.12)))
        }

        private fun draw() {
            if (!visible || w == 0) return
            val c = try { surfaceHolder.lockHardwareCanvas() } catch (_: Exception) { null } ?: return
            try {
                waves.syncAccent()
                waves.style = Prefs.wpStyle
                waves.cellPx = Mg.dp(Prefs.wpCell.toFloat()).roundToInt().toFloat().coerceAtLeast(3f)
                waves.t = (SystemClock.uptimeMillis() - t0) / 1000.0 + xOff * 6.0   // гортання сторінок трохи «зсуває» хвилі
                waves.reveal = ((SystemClock.uptimeMillis() - shownAt) / 1400.0).coerceIn(0.0, 1.0)
                c.drawColor(if (Mg.light) Color.rgb(240, 240, 244) else Color.rgb(12, 12, 16))
                waves.draw(c, w, hh)
                if (!Mg.light) c.drawRect(0f, hh * 0.55f, w.toFloat(), hh.toFloat(), shade)
            } finally {
                surfaceHolder.unlockCanvasAndPost(c)
            }
            // енергозбереження перевіряємо раз на 5 с (це запит до системи), а не кожен кадр
            val now = SystemClock.uptimeMillis()
            if (now - saverAt > 5000) { saverAt = now; saver = getSystemService(PowerManager::class.java).isPowerSaveMode }
            val fps = when {
                saver || Prefs.effects == 0 -> 4
                Prefs.effects == 1 -> if (Perf.weak) 12 else 20
                else -> if (Perf.weak) 24 else 40
            }
            h.postDelayed(frame, 1000L / fps)
        }
    }
}
