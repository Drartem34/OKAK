package os.mg.launcher

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import kotlin.math.asin
import kotlin.math.ceil
import kotlin.math.cos
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin
import kotlin.math.sqrt

/**
 * Піксельні хвилі (pixel_waves.h з mgOS), перенесені на Android: маленький бітмап cols×rows,
 * який малюється збільшеним без згладжування. Стилі: waves, rain, eq, life.
 */
class PixelWaves {
    var style = "waves"
    var t = 0.0
    var reveal = 1.0
    var cellPx = 15f
    var fadeFrom = 0.5          // з якої висоти шапка «розсипається» у фон (>1 — без згасання)
    var light = false

    var hue0 = 280.0
    var sat0 = 0.7
    var hueLo = -15.0
    var hueHi = 15.0

    private var bmp: Bitmap? = null
    private var buf = IntArray(0)
    private var cols = 0
    private var rows = 0
    private val paint = Paint().apply { isFilterBitmap = false; isAntiAlias = false; isDither = false }

    fun syncAccent() {
        hue0 = Mg.accH; sat0 = Mg.accS; hueLo = Mg.hueLo; hueHi = Mg.hueHi; light = Mg.light
    }

    fun hueAt(tt: Double): Double {
        val c = (hueLo + hueHi) / 2
        val a = max(1.0, (hueHi - hueLo) / 2)
        val ph = asin((-c / a).coerceIn(-1.0, 1.0))
        val x = tt * 0.21 + 0.6 * sin(tt * 0.13)
        return hue0 + c + a * sin(x + ph)
    }

    private fun grad(fx: Double) = (hueHi - hueLo) * 0.5 * (fx - 0.5)
    private fun sat() = sat0.coerceIn(0.4, 0.92)
    private fun lt(l: Double) = if (light) 0.96 - l * 0.7 else l

    // ---- «Життя»: сітка клітинок, крок 7 разів на секунду ----
    private var cells = ByteArray(0)
    private var cells2 = ByteArray(0)
    private var stepDone = -1L
    private var rng = 0x9E3779B9.toInt()
    private fun rnd(): Int { rng = rng xor (rng shl 13); rng = rng xor (rng ushr 17); rng = rng xor (rng shl 5); return rng }
    private fun rndf() = (rnd() and 0xFFFFFF) / 16777216.0

    private fun lifeSeed(density: Double) {
        for (i in cells.indices) if (rndf() < density) cells[i] = 0x80.toByte()
    }

    private fun lifeStep() {
        var alive = 0
        for (y in 0 until rows) for (x in 0 until cols) {
            var n = 0
            for (dy in -1..1) for (dx in -1..1) {
                if (dx == 0 && dy == 0) continue
                val nx = (x + dx + cols) % cols
                val ny = (y + dy + rows) % rows
                if (cells[ny * cols + nx].toInt() and 0x80 != 0) n++
            }
            val c = cells[y * cols + x].toInt() and 0xFF
            val was = c and 0x80 != 0
            val now = if (was) n == 2 || n == 3 else n == 3
            cells2[y * cols + x] = when {
                now && was -> (0x80 or min(0x7F, (c and 0x7F) + 1)).toByte()
                now -> 0x80.toByte()
                was -> 5                                  // слід, що згасає
                c > 0 -> (c - 1).toByte()
                else -> 0
            }
            if (now) alive++
        }
        val tmp = cells; cells = cells2; cells2 = tmp
        if (alive < cols * rows / 30) lifeSeed(0.12)
        else if (rnd() and 31 == 0) {                     // зрідка — новий «глайдер», щоб не застоювалось
            val gx = (rnd() ushr 1) % max(1, cols - 3)
            val gy = (rnd() ushr 1) % max(1, rows - 3)
            for ((dx, dy) in listOf(1 to 0, 2 to 1, 0 to 2, 1 to 2, 2 to 2)) cells[(gy + dy) * cols + gx + dx] = 0x80.toByte()
        }
    }

    private fun value(x: Int, y: Int, fy: Double, bay: Double, cx: Double, cy: Double): Double {
        when (style) {
            "eq" -> {
                val band = x / 3
                if (x % 3 == 2) return 0.05 + 0.06 * bay
                val ph = hashf(band * 7 + 1) * 6.28
                val sp = 1.4 + 2.2 * hashf(band * 13 + 5)
                val lv = (0.5 + 0.28 * sin(t * sp + ph) + 0.16 * sin(t * sp * 2.3 + ph * 1.7) + 0.1 * sin(t * 0.7 + band * 0.35)).coerceIn(0.08, 1.0)
                val top = 1.0 - lv
                if (fy < top - 0.5 / rows) return 0.07 + 0.05 * bay
                if (fy < top + 1.0 / rows) return 0.97
                return 0.55 + 0.35 * (1 - (fy - top))
            }
            "rain" -> {
                val h = hash(x * -1640531535 + 17)
                if (x % 2 == 1 && (h and 3) != 0) return 0.06 + 0.06 * bay
                val sp = 7.0 + (h ushr 1) % 9
                val len = 5.0 + (h ushr 8) % 9
                val span = rows + len + 6 + (h ushr 16) % 12
                val head = Mg.floorMod(t * sp + hashf(x * 31 + 3) * span, span)
                val d = head - y
                if (d >= 0 && d < 1) return 0.97
                if (d > 0 && d < len) return 0.75 * (1 - d / len) + 0.12
                return 0.06 + 0.06 * bay
            }
            "life" -> {
                if (cells.size != cols * rows) return 0.1
                val c = cells[y * cols + x].toInt() and 0xFF
                if (c and 0x80 != 0) return if ((c and 0x7F) < 2) 0.97 else 0.8 - min(0.25, (c and 0x7F) * 0.02)
                return if (c != 0) 0.1 + c * 0.06 else 0.07 + 0.04 * bay
            }
        }
        val dx = x - cx
        val dy = (y - cy) * 1.6
        val v = 1.25 * sin(x * 0.085 + y * 0.17 - t * 1.3) +
            0.75 * sin(x * 0.16 - y * 0.08 + t * 0.9) +
            0.45 * sin(x * 0.045 + y * 0.31 + t * 1.75) +
            0.4 * sin(sqrt(dx * dx + dy * dy) * 0.38 - t * 2.4)
        return (v / 2.85 + 1) * 0.5 - (fy - 0.5) * 0.12
    }

    private val L = 6
    private val HB = 12
    private val pal = Array(HB) { IntArray(L + 1) }

    /**
     * Крок між порахованими кадрами, с. NaN — як у [Ticker.waveStep]; 0 — рахувати кожен кадр.
     * Між двома порахованими кадрами показуємо їхню суміш: клітинки плавно перетікають між рівнями
     * яскравості, а не стрибають — хвилі виглядають плавними навіть при 15–30 «справжніх» кадрах.
     */
    var step = Double.NaN
    private var fa = IntArray(0)
    private var fb = IntArray(0)
    private var ta = Double.NaN
    private var sig = 0L

    private fun signature(): Long {
        var h = style.hashCode().toLong()
        h = h * 31 + cols; h = h * 31 + rows
        h = h * 31 + java.lang.Double.doubleToLongBits(hue0)
        h = h * 31 + java.lang.Double.doubleToLongBits(sat0)
        h = h * 31 + java.lang.Double.doubleToLongBits(hueLo)
        h = h * 31 + java.lang.Double.doubleToLongBits(hueHi)
        h = h * 31 + java.lang.Double.doubleToLongBits(fadeFrom)
        return h * 31 + (if (light) 1 else 0)
    }

    fun render(w: Int, h: Int) {
        val nc = max(1, ceil(w / cellPx).toInt())
        val nr = max(1, ceil(h / cellPx).toInt())
        if (bmp == null || nc != cols || nr != rows) {
            bmp?.recycle()
            cols = nc; rows = nr
            bmp = Bitmap.createBitmap(cols, rows, Bitmap.Config.ARGB_8888)
            buf = IntArray(cols * rows)
            fa = IntArray(cols * rows); fb = IntArray(cols * rows); ta = Double.NaN
            cells = ByteArray(cols * rows); cells2 = ByteArray(cols * rows); stepDone = -1
        }
        val st = if (step.isNaN()) Ticker.waveStep else step
        val now = t
        if (st <= 0.0 || reveal < 1.0) {
            // поява (reveal) або повна частота — рахуємо кадр напряму
            frame(now, reveal, buf)
            ta = Double.NaN
        } else {
            val tA = floor(now / st) * st
            val key = signature()
            if (key != sig || ta.isNaN() || tA < ta - 1e-9 || tA > ta + st * 1.5) {
                frame(tA, 1.0, fa); frame(tA + st, 1.0, fb)       // старт або стрибок часу
                ta = tA; sig = key
            } else if (tA > ta + st * 0.5) {
                val x = fa; fa = fb; fb = x                         // наступний крок: B стає A
                frame(tA + st, 1.0, fb)
                ta = tA
            }
            blend(fa, fb, ((now - ta) / st).coerceIn(0.0, 1.0), buf)
        }
        bmp!!.setPixels(buf, 0, cols, 0, 0, cols, rows)
    }

    /** Суміш двох кадрів. Прозорі клітинки (згасання шапки) з'являються/зникають через прозорість */
    private fun blend(a: IntArray, b: IntArray, k: Double, out: IntArray) {
        val kb = (k * 256).toInt().coerceIn(0, 256)
        val ka = 256 - kb
        for (i in out.indices) {
            val x = a[i]
            val y = b[i]
            out[i] = when {
                x == y -> x
                x == 0 -> ((kb * 255 shr 8) shl 24) or (y and 0xFFFFFF)
                y == 0 -> ((ka * 255 shr 8) shl 24) or (x and 0xFFFFFF)
                else -> {
                    val r = (((x shr 16) and 0xFF) * ka + ((y shr 16) and 0xFF) * kb) shr 8
                    val g = (((x shr 8) and 0xFF) * ka + ((y shr 8) and 0xFF) * kb) shr 8
                    val bl = ((x and 0xFF) * ka + (y and 0xFF) * kb) shr 8
                    (0xFF shl 24) or (r shl 16) or (g shl 8) or bl
                }
            }
        }
    }

    /** Один кадр хвиль на момент tt у масив out */
    private fun frame(tt: Double, rev: Double, out: IntArray) {
        val saveT = t
        t = tt
        val hue = hueAt(t)
        val s = sat()
        val cx = cols * (0.5 + 0.35 * sin(t * 0.23))
        val cy = rows * (0.45 + 0.3 * cos(t * 0.31))
        val rv = Mg.easeOutSoft(rev) * 1.12
        val dim = 0.35 + 0.65 * Mg.smooth(rev)
        for (b in 0 until HB) {
            val hh = hue + grad(b.toDouble() / (HB - 1))
            for (q in 0 until L) pal[b][q] = Mg.hsl(hh, s, lt((0.13 + q * 0.085) * dim))
            pal[b][L] = if (light) Mg.hsl(hh, max(s, 0.7), 0.4) else Mg.hsl(hh, 0.55, 0.86)
        }
        if (style == "life") {
            if (stepDone < 0) { lifeSeed(0.22); stepDone = (t * 7).toLong() }
            val want = (t * 7).toLong()
            var n = 0
            while (stepDone < want && n < 3) { lifeStep(); stepDone++; n++ }
            stepDone = max(stepDone, want - 1)
        }
        for (y in 0 until rows) {
            val fy = y.toDouble() / rows
            val fade = if (fadeFrom < 1) (fy - fadeFrom) / (1 - fadeFrom) else 0.0
            val row = y * cols
            for (x in 0 until cols) {
                val bay = (Px.BAYER[y and 3][x and 3] + 0.5) / 16.0
                if (fade > 0 && bay < fade) { out[row + x] = 0; continue }
                val thr = 0.6 * fy + 0.4 * bay
                if (thr > rv) { out[row + x] = 0; continue }
                val b = min(HB - 1, x * HB / cols)
                if (rv < 1.1 && thr > rv - 0.07) { out[row + x] = pal[b][L]; continue }   // гребінь фронту появи
                val vq = value(x, y, fy, bay, cx, cy) + (bay - 0.5) / L
                if (style == "eq") {
                    val k = (1 - fy)
                    val base = if (vq > 0.93) pal[b][L] else pal[b][(vq * L).toInt().coerceIn(0, L - 1)]
                    out[row + x] = if (light) base else Mg.mix(base, pal[b][L], (k * 0.25).toFloat())
                    continue
                }
                out[row + x] = if (vq > 0.93) pal[b][L] else pal[b][(vq * L).toInt().coerceIn(0, L - 1)]
            }
        }
        t = saveT
    }

    fun draw(c: Canvas, w: Int, h: Int) {
        if (w <= 0 || h <= 0) return
        render(w, h)
        val b = bmp ?: return
        c.save()
        c.scale(cellPx, cellPx)
        c.drawBitmap(b, 0f, 0f, paint)
        c.restore()
    }

    /** Колір «живого» акценту для елементів, що пливуть разом із хвилями */
    fun accentNow(): Int = Mg.hsl(hueAt(t), sat(), 0.58)

    companion object {
        fun hash(x0: Int): Int {
            var x = x0
            x = x xor (x ushr 16); x *= 0x7feb352d
            x = x xor (x ushr 15); x *= 0x846ca68bL.toInt()
            x = x xor (x ushr 16)
            return x
        }
        fun hashf(x: Int) = (hash(x) and 0xFFFF) / 65536.0
    }
}
