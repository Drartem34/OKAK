package os.mg.launcher

import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.text.TextPaint
import android.text.TextUtils
import kotlin.math.ceil
import kotlin.math.exp
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.roundToInt

/**
 * Піксельна графіка mgOS: шрифт 5×7 (цифри інсталятора), Байєр-дизер, піксельні іконки й кнопки.
 * Усе — прямокутники на Canvas, без бітмапів.
 */
object Px {
    val BAYER = arrayOf(intArrayOf(0, 8, 2, 10), intArrayOf(12, 4, 14, 6), intArrayOf(3, 11, 1, 9), intArrayOf(15, 7, 13, 5))
    fun bay(x: Int, y: Int) = BAYER[y and 3][x and 3] / 16.0

    val p = Paint(Paint.ANTI_ALIAS_FLAG)
    private val rp = Paint()                 // прямокутники пікселів — без згладжування
    val tp = TextPaint(Paint.ANTI_ALIAS_FLAG or Paint.SUBPIXEL_TEXT_FLAG)
    private val path = Path()
    private val rf = RectF()

    fun rect(c: Canvas, x: Float, y: Float, w: Float, h: Float, color: Int) {
        rp.color = color
        c.drawRect(x, y, x + w, y + h, rp)
    }

    // ---------------- шрифт 5×7 ----------------
    private class Glyph(val w: Int, val b: String)
    private val G = HashMap<Char, Glyph>().apply {
        put('0', Glyph(5, "01110100011001110101110011000101110"))
        put('1', Glyph(5, "00100011000010000100001000010001110"))
        put('2', Glyph(5, "01110100010000100010001000100011111"))
        put('3', Glyph(5, "11110000010000101110000010000111110"))
        put('4', Glyph(5, "00010001100101010010111110001000010"))
        put('5', Glyph(5, "11111100001111000001000011000101110"))
        put('6', Glyph(5, "00110010001000011110100011000101110"))
        put('7', Glyph(5, "11111000010001000100010000100001000"))
        put('8', Glyph(5, "01110100011000101110100011000101110"))
        put('9', Glyph(5, "01110100011000101111000010001001100"))
        put('%', Glyph(5, "11001110100001000100010000101110011"))
        put('-', Glyph(5, "00000000000000011111000000000000000"))
        put(':', Glyph(2, "00111100111100"))
        put(' ', Glyph(2, "00000000000000"))
        put('.', Glyph(2, "00000000000011"))
    }
    private val BLANK = Glyph(5, "0".repeat(35))
    private fun glyph(ch: Char) = G[ch] ?: BLANK

    fun textWidth(s: String, cell: Float, bold: Boolean): Float {
        var cols = 0
        for (i in s.indices) cols += glyph(s[i]).w + (if (bold) 1 else 0) + (if (i + 1 < s.length) 1 else 0)
        return cols * cell
    }

    /** Піксельний текст. align: 0 — ліво, 1 — право, 2 — центр. y — верх. Повертає ширину. */
    fun text(c: Canvas, s: String, x: Float, y: Float, cell: Float, align: Int, bold: Boolean, color: Int,
             alpha: Float = 1f, shadow: Boolean = true): Float {
        val tw = textWidth(s, cell, bold)
        val ox = when (align) { 1 -> x - tw; 2 -> x - tw / 2f; else -> x }
        val gap = if (cell >= Mg.dp(2.5f)) max(1f, (cell / 4f).roundToInt().toFloat()) else 0f
        for (pass in (if (shadow) 0 else 1)..1) {
            var gx0 = 0
            for (ch in s) {
                val g = glyph(ch)
                val dw = g.w + if (bold) 1 else 0
                for (r in 0 until 7) for (col in 0 until dw) {
                    val on = (col < g.w && g.b[r * g.w + col] == '1') || (bold && col >= 1 && col - 1 < g.w && g.b[r * g.w + col - 1] == '1')
                    if (!on) continue
                    val px = ox + (gx0 + col) * cell
                    val py = y + r * cell
                    if (pass == 0) rect(c, px + cell * 0.4f, py + cell * 0.4f, cell - gap, cell - gap, Mg.argb(0.45f * alpha, 0, 0, 0))
                    else rect(c, px, py, cell - gap, cell - gap, Mg.withAlpha(color, alpha))
                }
                gx0 += dw + 1
            }
        }
        return tw
    }

    // ---------------- звичайний текст ----------------
    /** Моноширинний «піксельний» підпис (JetBrains Mono ExtraBold), y — базова лінія */
    fun label(c: Canvas, s: String, x: Float, y: Float, sizeSp: Float, color: Int, align: Int = 0,
              spacing: Float = 0.1f, font: android.graphics.Typeface = Mg.mono, maxW: Float = 0f): Float {
        tp.typeface = font
        tp.textSize = Mg.sp(sizeSp)
        tp.letterSpacing = spacing
        tp.color = color
        var str = s
        if (maxW > 0 && tp.measureText(str) > maxW) str = TextUtils.ellipsize(str, tp, maxW, TextUtils.TruncateAt.END).toString()
        val w = tp.measureText(str)
        val xx = when (align) { 1 -> x - w; 2 -> x - w / 2f; else -> x }
        c.drawText(str, xx, y, tp)
        tp.letterSpacing = 0f
        return w
    }

    fun measure(s: String, sizeSp: Float, font: android.graphics.Typeface = Mg.mono, spacing: Float = 0.1f): Float {
        tp.typeface = font
        tp.textSize = Mg.sp(sizeSp)
        tp.letterSpacing = spacing
        val w = tp.measureText(s)
        tp.letterSpacing = 0f
        return w
    }

    // ---------------- піксельні іконки ----------------
    private val ICONS = HashMap<String, Array<String>>().apply {
        put("wifi", arrayOf(".#######.", "#.......#", "..#####..", ".#.....#.", "...###...", ".........", "....#...."))
        put("wifi_off", arrayOf(".#######.", "#.......#", "..#####..", ".#.....#.", "...###...", ".........", "....#....")) // малюється тьмяно
        put("cell", arrayOf("......##", "......##", "...##.##", "...##.##", "##.##.##", "##.##.##"))
        put("vol", arrayOf("...#.....", "..##...#.", "####.#..#", "####.#..#", "####.#..#", "..##...#.", "...#....."))
        put("mute", arrayOf("...#.....", "..##.....", "####.#.#.", "####..#..", "####.#.#.", "..##.....", "...#....."))
        put("bt", arrayOf("..#..", "..##.", "#.#.#", ".###.", "..#..", ".###.", "#.#.#", "..##.", "..#.."))
        put("moon", arrayOf("..###..", ".##....", "##.....", "##.....", "##.....", ".##....", "..###.."))
        put("sun", arrayOf("#..#..#", ".......", "..###..", "#.###.#", "..###..", ".......", "#..#..#"))
        put("dnd", arrayOf("..###..", ".#...#.", "#.....#", "#.###.#", "#.....#", ".#...#.", "..###.."))
        put("torch", arrayOf("#######", ".#####.", "..###..", "..#.#..", "..###..", "..###..", "..###.."))
        put("gear", arrayOf("..#.#..", ".#####.", "##...##", ".#...#.", "##...##", ".#####.", "..#.#.."))
        put("search", arrayOf(".###...", "#...#..", "#...#..", "#...#..", ".####..", "....##.", ".....##"))
        put("play", arrayOf("#....", "##...", "###..", "####.", "###..", "##...", "#...."))
        put("pause", arrayOf("##.##", "##.##", "##.##", "##.##", "##.##", "##.##", "##.##"))
        put("prev", arrayOf("#....#", "#...##", "#..###", "#.####", "#..###", "#...##", "#....#"))
        put("next", arrayOf("#....#", "##...#", "###..#", "####.#", "###..#", "##...#", "#....#"))
        put("apps", arrayOf("##.##.##", "##.##.##", "........", "##.##.##", "##.##.##", "........", "##.##.##", "##.##.##"))
        put("screen", arrayOf("#########", "#.......#", "#.......#", "#.......#", "#########", "...###...", "..#####.."))
        put("ram", arrayOf(".#.#.#.#.", "#########", "#.......#", "#.##.##.#", "#.......#", "#########", ".#.#.#.#."))
        put("disk", arrayOf(".#######.", "#.......#", "#.......#", "#########", "#.....#.#", "#########"))
        put("bell", arrayOf("...#...", "..###..", ".#####.", ".#####.", ".#####.", "#######", ".......", "...#..."))
        put("note", arrayOf("...####", "...#..#", "...#..#", "...#..#", ".###.##", "####.##", ".##...."))
        put("clock", arrayOf(".#####.", "#..#..#", "#..#..#", "#..###.", "#.....#", "#.....#", ".#####."))
        put("timer", arrayOf("..###..", "...#...", ".#####.", "#..#..#", "#..##.#", "#.....#", ".#####."))
        put("coffee", arrayOf(".#.#...", "#.#....", ".......", "######.", "#####.#", "######.", ".###..."))
        put("power", arrayOf("...#...", ".#.#.#.", "#..#..#", "#.....#", "#.....#", ".#...#.", "..###.."))
        put("image", arrayOf("#######", "#....##", "#.....#", "#..#..#", "#.###.#", "#######"))
        put("left", arrayOf("..#", ".#.", "#..", ".#.", "..#"))
        put("right", arrayOf("#..", ".#.", "..#", ".#.", "#.."))
        put("close", arrayOf("#...#", ".#.#.", "..#..", ".#.#.", "#...#"))
        put("plus", arrayOf("..#..", "..#..", "#####", "..#..", "..#.."))
        put("minus", arrayOf(".....", ".....", "#####", ".....", "....."))
        put("info", arrayOf("..#..", ".....", ".##..", "..#..", "..#..", "..#..", ".###."))
        put("trash", arrayOf(".###.", "#####", ".....", "#.#.#", "#.#.#", "#.#.#", ".###."))
        put("pin", arrayOf(".###.", "#####", "#####", ".###.", "..#..", "..#..", "..#.."))
        put("dock", arrayOf(".......", ".......", ".......", "#######", "#.#.#.#", "#######"))
        put("home", arrayOf("...#...", "..###..", ".#####.", "#######", ".#...#.", ".#.#.#.", ".#.#.#."))
        put("check", arrayOf("......#", ".....#.", "#...#..", ".#.#...", "..#...."))
        put("chev", arrayOf("#...", ".#..", "..#.", ".#..", "#..."))
        put("sun_s", arrayOf("#.#.#", ".###.", "#####", ".###.", "#.#.#"))
        put("brush", arrayOf("....##", "...###", "..###.", ".###..", "##....", "#....."))
        put("star", arrayOf("...#...", "..###..", "#######", ".#####.", "..###..", ".##.##.", "##...##"))
        put("lock", arrayOf(".###.", "#...#", "#...#", "#####", "##.##", "##.##", "#####"))
        put("mic", arrayOf(".###.", ".###.", ".###.", "#.#.#", "#...#", ".###.", "..#.."))
        put("bolt", arrayOf("..##", ".##.", "####", ".##.", "##..", "#..."))
        put("globe", arrayOf(".###.", "#.#.#", "#####", "#.#.#", ".###."))
        put("calc", arrayOf("#####", "#...#", "#####", "#.#.#", "#####", "#.#.#", "#####"))
        put("shortcut", arrayOf("..###", "...##", "..#.#", ".#...", "#...."))
        put("laptop", arrayOf(".#######.", ".#.....#.", ".#.....#.", ".#.....#.", ".#######.", "#########"))
        put("share", arrayOf(".#...#.", "###..#.", ".#...#.", ".#...#.", ".#...#.", ".#..###", ".#...#."))
        put("qr", arrayOf("###.###", "#.#.#.#", "###.###", ".......", "###.#.#", "#.#..#.", "###.#.#"))
        put("up", arrayOf("..#..", ".###.", "#.#.#", "..#..", "..#..", "..#.."))
        put("down", arrayOf("..#..", "..#..", "..#..", "#.#.#", ".###.", "..#.."))
    }

    fun iconSize(name: String): Pair<Int, Int> { val a = ICONS[name] ?: return 0 to 0; return a[0].length to a.size }

    /** Піксельна іконка з центром у (cx, cy). Кожен «піксель» — cell×cell. */
    fun icon(c: Canvas, name: String, cx: Float, cy: Float, cell: Float, color: Int, alpha: Float = 1f) {
        val a = ICONS[name] ?: return
        val w = a[0].length
        val h = a.size
        val ox = (cx - w * cell / 2f).roundToInt().toFloat()
        val oy = (cy - h * cell / 2f).roundToInt().toFloat()
        val col = Mg.withAlpha(color, alpha)
        for (y in 0 until h) for (x in 0 until w) if (a[y][x] == '#') rect(c, ox + x * cell, oy + y * cell, cell, cell, col)
    }

    /** Wi-Fi з рівнями: недосяжні дуги тьмяні */
    fun wifi(c: Canvas, cx: Float, cy: Float, cell: Float, color: Int, level: Int) {
        val a = ICONS["wifi"]!!
        val ox = (cx - a[0].length * cell / 2f).roundToInt().toFloat()
        val oy = (cy - a.size * cell / 2f).roundToInt().toFloat()
        for (y in a.indices) for (x in a[y].indices) {
            if (a[y][x] != '#') continue
            val need = when (y) { 0, 1 -> 3; 2, 3 -> 2; 4 -> 1; else -> 0 }
            val al = if (level >= need) 1f else 0.28f
            rect(c, ox + x * cell, oy + y * cell, cell, cell, Mg.withAlpha(color, al))
        }
    }

    /** Батарейка 9×5 пікселів з рівнем заряду і «блискавкою» при заряджанні */
    fun battery(c: Canvas, cx: Float, cy: Float, cell: Float, color: Int, level: Int, charging: Boolean) {
        val w = 9
        val h = 6
        val ox = (cx - (w + 1) * cell / 2f).roundToInt().toFloat()
        val oy = (cy - h * cell / 2f).roundToInt().toFloat()
        val fill = ((level / 100f) * (w - 2)).roundToInt().coerceIn(if (level > 3) 1 else 0, w - 2)
        val low = level <= 15 && !charging
        val fc = if (charging) Mg.hsl(130.0, 0.55, 0.58) else if (low) Mg.hsl(2.0, 0.7, 0.6) else color
        for (y in 0 until h) for (x in 0 until w) {
            val edge = x == 0 || y == 0 || x == w - 1 || y == h - 1
            if (edge) rect(c, ox + x * cell, oy + y * cell, cell, cell, Mg.withAlpha(color, 0.9f))
            else if (x - 1 < fill) rect(c, ox + x * cell, oy + y * cell, cell, cell, fc)
        }
        rect(c, ox + w * cell, oy + 2 * cell, cell, cell * 2, Mg.withAlpha(color, 0.9f))
    }

    // ---------------- піксельні кнопки (draw_pxbtn) ----------------
    const val NEUTRAL = 0
    const val PRIMARY = 1
    const val PLAY = 2

    /**
     * Кнопка з «пікселів»: нейтральна (білий з малою прозорістю) або акцентна з Байєр-дизером.
     * round — «радіус» піксельних кутів (1 — квадрат, 4 — майже коло, як морф кнопки Play).
     * cache=false — для інших вікон (Mg Share): коли вікно закривається, система звільняє й ті RenderNode,
     * що в ньому малювались, а спільні з головним екраном кнопки там би зникли до наступного перемальовування.
     */
    fun button(c: Canvas, r: RectF, kind: Int, pressed: Boolean, round: Double = 1.0, t: Double = Ticker.t,
               cellDp: Float = 2.5f, glow: Boolean = pressed, cache: Boolean = true) {
        val cell = max(2f, Mg.dp(cellDp).roundToInt().toFloat())
        val cols = (r.width() / cell).toInt()
        val rows = (r.height() / cell).toInt()
        if (cols < 4 || rows < 3) return
        val ox = r.left + (r.width() - cols * cell) / 2f
        val oy = r.top + (r.height() - rows * cell) / 2f
        if (!glow && cache) {
            // без «відблиску» кнопка статична — малюємо раз і далі повторюємо готовий RenderNode
            val ri = ceil(round).toInt()     // клітинка зрізається, якщо cx+cy < round: для цілих це те саме, що < ceil(round)
            val n = ButtonCache.get(c, ButtonCache.key(kind, pressed, ri, cols, rows, cell.toInt()), (cols * cell).toInt(), (rows * cell).toInt()) {
                buttonCells(it, 0f, 0f, kind, pressed, ri.toDouble(), 0.0, cell, cols, rows, false)
            }
            if (n != null) {
                c.save(); c.translate(ox, oy); c.drawRenderNode(n); c.restore()
                return
            }
        }
        buttonCells(c, ox, oy, kind, pressed, round, t, cell, cols, rows, glow)
    }

    private fun buttonCells(c: Canvas, ox: Float, oy: Float, kind: Int, pressed: Boolean, round: Double, t: Double,
                            cell: Float, cols: Int, rows: Int, glow: Boolean) {
        val gap = max(1f, (cell / 3f).roundToInt().toFloat())
        val sweep = Mg.floorMod(t * 28.0, cols + 24.0) - 12
        // на світлій картці білі щілини між пікселями «вимивають» кнопку — під кожен піксель кладемо темніший акцент
        val under = kind != NEUTRAL && Mg.light
        for (y in 0 until rows) for (x in 0 until cols) {
            val cx = min(x, cols - 1 - x)
            val cy = min(y, rows - 1 - y)
            if (cx + cy < round) continue
            val edge = cx == 0 || cy == 0
            val bay = bay(x, y)
            var lift = if (glow) 0.16 * exp(-((x - y * 0.6 - sweep) / 3.0).pow(2)) else 0.0
            if (pressed) lift -= 0.04
            val col: Int = if (kind == NEUTRAL) {
                val a = (if (pressed) 0.14 else 0.075) + (if (edge) 0.05 else 0.0) + lift * 0.6 + (bay - 0.5) * 0.02
                Mg.ink(a.toFloat().coerceIn(0f, 1f))
            } else {
                var l = 0.56 + (bay - 0.5) * 0.05 + lift
                if (y == 0 || (cy == 0 && y < rows / 2)) l += 0.1
                if (y == rows - 1) l -= 0.12
                Mg.accentPx(x.toDouble() / cols, l.coerceIn(0.0, 0.92))
            }
            if (under) rect(c, ox + x * cell, oy + y * cell, cell, cell, Mg.accentPx(x.toDouble() / cols, 0.4))
            rect(c, ox + x * cell, oy + y * cell, cell - gap, cell - gap, col)
        }
    }

    /** Звичайна скруглена плашка (для блоків карток) */
    fun round(c: Canvas, r: RectF, rad: Float, fill: Int, stroke: Int = 0, sw: Float = Mg.dp(1f)) {
        p.style = Paint.Style.FILL
        p.color = fill
        p.shader = null
        c.drawRoundRect(r, rad, rad, p)
        if (stroke != 0) {
            p.style = Paint.Style.STROKE
            p.strokeWidth = sw
            p.color = stroke
            rf.set(r.left + sw / 2, r.top + sw / 2, r.right - sw / 2, r.bottom - sw / 2)
            c.drawRoundRect(rf, rad, rad, p)
            p.style = Paint.Style.FILL
        }
    }

    fun roundPath(r: RectF, rad: Float): Path {
        path.reset()
        path.addRoundRect(r, rad, rad, Path.Direction.CW)
        return path
    }
}
