package os.mg.launcher

import android.content.Context
import android.graphics.Canvas
import android.graphics.RectF
import android.view.HapticFeedbackConstants
import android.view.MotionEvent
import android.view.View
import java.util.Calendar
import kotlin.math.abs
import kotlin.math.max

/**
 * Топбар mgOS: ліворуч — «воркспейси» (сторінки домашнього екрана) крапками, по центру — бульбашка
 * годинника (з неї розростається блок), праворуч — плашки музики, мережі, гучності й батареї.
 */
class TopBar(ctx: Context) : View(ctx) {
    var pages = 1
        set(v) { field = v; invalidate() }
    var pageF = 0f
        set(v) { field = v; invalidate() }
    /** Бульбашку ховаємо, поки показано блок годинника (він сам її малює під час морфу) */
    var bubbleHidden = false
        set(v) { field = v; invalidate() }

    var onPage: (Int) -> Unit = {}
    var onClock: () -> Unit = {}
    var onRight: () -> Unit = {}
    var onRightLong: () -> Unit = {}
    var onShare: () -> Unit = {}

    val bubble = RectF()
    private val dotsR = RectF()
    private val rightR = RectF()
    private val pills = ArrayList<Pair<String, RectF>>()
    private var pressed: String? = null

    private val pillH get() = Mg.dp(28f)
    private val rad get() = Mg.dp(10f)
    val textSize = 13f

    fun bubbleText(): String {
        val c = Calendar.getInstance()
        var s = "%02d:%02d".format(c.get(Calendar.HOUR_OF_DAY), c.get(Calendar.MINUTE))
        if (Focus.active) s += " · " + Focus.fmt(Focus.left)
        return s
    }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        setMeasuredDimension(MeasureSpec.getSize(widthMeasureSpec), Mg.dp(38f).toInt())
    }

    private fun layoutPills(w: Int) {
        val h = height.toFloat()
        val top = (h - pillH) / 2
        val pad = Mg.dp(10f)
        // ліворуч — крапки
        val dotsW = Mg.dp(12f) * 2 + dotsWidth()
        dotsR.set(pad, top, pad + dotsW, top + pillH)
        // по центру — годинник
        val bw = Mg.dp(10f) * 2 + Mg.dp(11f) + Mg.dp(6f) + Px.measure(bubbleText(), textSize, Mg.monoBold, 0.02f)
        bubble.set(w / 2f - bw / 2, top, w / 2f + bw / 2, top + pillH)
        // праворуч — справа наліво
        pills.clear()
        val items = ArrayList<Pair<String, Float>>()
        items += "bat" to (Mg.dp(9f) * 2 + Mg.dp(15f) + Mg.dp(5f) + Px.measure("${Sys.battery}%", 11.5f))
        items += "vol" to (Mg.dp(9f) * 2 + Mg.dp(13.5f) + Mg.dp(5f) + Px.measure("${Sys.volume}%", 11.5f))
        items += "net" to (Mg.dp(9f) * 2 + Mg.dp(13.5f))
        if (Media.current?.playing == true) items += "music" to (Mg.dp(9f) * 2 + Mg.dp(11f))
        // Mg Share: іде передача — плашка зі стрілкою й відсотками справа (важливіша за решту, поки триває)
        Share.transfer?.let { tr ->
            val s = if (tr.pct >= 0) "${tr.pct}%" else "…"
            items.add(0, "share" to (Mg.dp(9f) * 2 + Mg.dp(7.5f) + Mg.dp(5f) + Px.measure(s, 11.5f)))
        }
        val limit = bubble.right + Mg.dp(6f)
        // вузький екран: Wi-Fi переїжджає в плашку гучності, щоб не зникати зовсім
        val vi = items.indexOfFirst { it.first == "vol" }
        if (w - pad - items.take(vi + 2).sumOf { (it.second + Mg.dp(6f)).toDouble() } + Mg.dp(6f) < limit) {
            val vol = items[vi]
            items[vi] = "netvol" to (vol.second + Mg.dp(13.5f) + Mg.dp(6f))
            items.removeAt(vi + 1)
        }
        var x = w - pad
        for ((name, pw) in items) {
            if (x - pw < limit) continue
            pills += name to RectF(x - pw, top, x, top + pillH)
            x -= pw + Mg.dp(6f)
        }
        rightR.set(x, top, w - pad, top + pillH)
    }

    private fun dotW(i: Int): Float {
        val k = max(0f, 1f - abs(i - pageF))
        return Mg.dp(6f) + Mg.dp(16f) * k
    }

    private fun dotsWidth(): Float {
        var s = 0f
        for (i in 0 until pages) s += dotW(i) + if (i > 0) Mg.dp(5f) else 0f
        return s
    }

    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        Sys.onChange(inv); Media.onChange(inv); Mg.onLook(inv); Share.onChange(inv)
    }

    override fun onDetachedFromWindow() {
        super.onDetachedFromWindow()
        Sys.offChange(inv); Media.offChange(inv); Mg.offLook(inv); Share.offChange(inv)
    }

    private val inv: () -> Unit = { invalidate() }

    override fun onDraw(c: Canvas) {
        layoutPills(width)
        val fg = Mg.fg(0.92f)
        // ---- крапки сторінок ----
        pill(c, dotsR, pressed == "dots")
        var x = dotsR.left + Mg.dp(12f)
        val cy = dotsR.centerY()
        for (i in 0 until pages) {
            val w = dotW(i)
            val k = max(0f, 1f - abs(i - pageF))
            val h = Mg.dp(6f) + Mg.dp(1.5f) * k
            val col = Mg.mix(Mg.fg(0.5f), Mg.accent, k)
            if (k > 0.3f) {   // світіння активної, як box-shadow у топбарі
                Px.p.color = Mg.accentA(0.35f * k)
                c.drawRoundRect(x - Mg.dp(2f), cy - h / 2 - Mg.dp(2f), x + w + Mg.dp(2f), cy + h / 2 + Mg.dp(2f), h, h, Px.p)
            }
            Px.p.color = col
            c.drawRoundRect(x, cy - h / 2, x + w, cy + h / 2, h / 2, h / 2, Px.p)
            x += w + Mg.dp(5f)
        }
        // ---- годинник ----
        if (!bubbleHidden) drawBubble(c, bubble, 1f, pressed == "clock")
        // ---- праві плашки ----
        for ((name, r) in pills) {
            pill(c, r, pressed == name)
            val icx = r.left + Mg.dp(9f)
            when (name) {
                "bat" -> {
                    Px.battery(c, icx + Mg.dp(7.5f), r.centerY(), Mg.dp(1.5f), fg, Sys.battery, Sys.charging)
                    val col = if (Sys.charging) Mg.hsl(130.0, 0.55, if (Mg.light) 0.35 else 0.62) else fg
                    Px.label(c, "${Sys.battery}%", icx + Mg.dp(20f), r.centerY() + Mg.sp(4f), 11.5f, col)
                }
                "vol", "netvol" -> {
                    var ix = icx
                    if (name == "netvol") { netIcon(c, ix + Mg.dp(6.75f), r.centerY(), fg); ix += Mg.dp(13.5f) + Mg.dp(6f) }
                    Px.icon(c, if (Sys.muted) "mute" else "vol", ix + Mg.dp(6.75f), r.centerY(), Mg.dp(1.5f), fg)
                    Px.label(c, "${Sys.volume}%", ix + Mg.dp(18.5f), r.centerY() + Mg.sp(4f), 11.5f, fg)
                }
                "net" -> netIcon(c, r.centerX(), r.centerY(), fg)
                "music" -> Px.icon(c, "note", r.centerX(), r.centerY(), Mg.dp(1.5f), Mg.accentPx(0.5, 0.62))
                "share" -> Share.transfer?.let { tr ->
                    val ac = Mg.accentPx(0.5, if (Mg.light) 0.42 else 0.66)
                    Px.icon(c, if (tr.up) "up" else "down", icx + Mg.dp(3.75f), r.centerY(), Mg.dp(1.5f), ac)
                    Px.label(c, if (tr.pct >= 0) "${tr.pct}%" else "…", icx + Mg.dp(12.5f), r.centerY() + Mg.sp(4f), 11.5f, ac)
                }
            }
        }
    }

    private fun netIcon(c: Canvas, cx: Float, cy: Float, fg: Int) = when (Sys.net) {
        "wifi" -> Px.wifi(c, cx, cy, Mg.dp(1.5f), fg, Sys.wifiLevel)
        "cell" -> Px.icon(c, "cell", cx, cy, Mg.dp(1.5f), fg)
        "eth" -> Px.icon(c, "screen", cx, cy, Mg.dp(1.5f), fg)
        else -> Px.wifi(c, cx, cy, Mg.dp(1.5f), fg, -1)
    }

    private fun pill(c: Canvas, r: RectF, down: Boolean) {
        val bg = if (down) Mg.mix(Mg.pillBg(), Mg.fg(1f), 0.12f) else Mg.pillBg()
        Px.round(c, r, rad, bg, Mg.pillBorder())
    }

    /** Бульбашка годинника; scale/alpha потрібні блоку годинника для морфу */
    fun drawBubble(c: Canvas, r: RectF, alpha: Float, down: Boolean = false) {
        pill(c, r, down)
        val fg = Mg.fg(0.92f * alpha)
        Px.icon(c, "clock", r.left + Mg.dp(10f) + Mg.dp(5.25f), r.centerY(), Mg.dp(1.5f), fg)
        Px.label(c, bubbleText(), r.left + Mg.dp(10f) + Mg.dp(17f), r.centerY() + Mg.sp(4.6f), textSize, fg, 0, 0.02f, Mg.monoBold)
    }

    override fun onTouchEvent(e: MotionEvent): Boolean {
        val hit = hitTest(e.x, e.y)
        when (e.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                pressed = hit
                invalidate()
                if (hit == null) return false
                if (hit != "dots" && hit != "clock") postDelayed(longPress, 450)
                return true
            }
            MotionEvent.ACTION_UP -> {
                removeCallbacks(longPress)
                val p = pressed
                pressed = null
                invalidate()
                if (p != null && p == hit) {
                    performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK)
                    when (p) {
                        "dots" -> {
                            var best = 0
                            var bx = Float.MAX_VALUE
                            var x = dotsR.left + Mg.dp(12f)
                            for (i in 0 until pages) {
                                val w = dotW(i)
                                val d = abs(e.x - (x + w / 2))
                                if (d < bx) { bx = d; best = i }
                                x += w + Mg.dp(5f)
                            }
                            onPage(best)
                        }
                        "clock" -> onClock()
                        "share" -> onShare()
                        else -> onRight()
                    }
                }
            }
            MotionEvent.ACTION_CANCEL -> { removeCallbacks(longPress); pressed = null; invalidate() }
        }
        return true
    }

    private val longPress = Runnable {
        if (pressed != null) {
            performHapticFeedback(HapticFeedbackConstants.LONG_PRESS)
            pressed = null
            invalidate()
            onRightLong()
        }
    }

    private fun hitTest(x: Float, y: Float): String? {
        val slop = Mg.dp(6f)
        fun RectF.hit() = x >= left - slop && x <= right + slop && y >= top - slop * 2 && y <= bottom + slop * 2
        if (dotsR.hit()) return "dots"
        if (!bubbleHidden && bubble.hit()) return "clock"
        for ((n, r) in pills) if (r.hit()) return n
        return null
    }
}
