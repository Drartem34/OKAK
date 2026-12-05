package os.mg.launcher

import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapShader
import android.graphics.Canvas
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Shader
import android.view.HapticFeedbackConstants
import android.view.MotionEvent
import android.view.VelocityTracker
import android.view.View
import android.view.animation.DecelerateInterpolator
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * Центр керування mgOS (cc_osd) для телефона: сповіщення, Wi-Fi / Bluetooth / мережа, тема,
 * «Не турбувати», профіль ефектів, гучність і яскравість, усі плеєри, швидкі кнопки.
 */
class ControlCenter(ctx: Context) : View(ctx) {
    var insetTop = 0
    var insetBottom = 0
    var onAction: (String) -> Unit = {}
    var onClosed: () -> Unit = {}

    var progress = 0f
        private set
    var isOpen = false
        private set
    private var anim: ValueAnimator? = null

    private val panel = RectF()
    private val hits = LinkedHashMap<String, RectF>()
    private var sy = 0f
    private var contentH = 0f

    init { visibility = GONE }

    // ---------------- показ ----------------
    fun setDrag(p: Float) {
        anim?.cancel()
        visibility = VISIBLE
        progress = p.coerceIn(0f, 1f)
        invalidate()
    }

    fun open() {
        isOpen = true
        visibility = VISIBLE
        Sys.poll()
        animateTo(1f, 280)
    }

    fun close() {
        if (!isOpen && progress == 0f) return
        isOpen = false
        animateTo(0f, 200)
    }

    private fun animateTo(to: Float, ms: Long) {
        anim?.cancel()
        anim = ValueAnimator.ofFloat(progress, to).apply {
            duration = ms
            interpolator = DecelerateInterpolator(1.6f)
            addUpdateListener { progress = it.animatedValue as Float; invalidate() }
            addListener(object : android.animation.AnimatorListenerAdapter() {
                override fun onAnimationEnd(animation: android.animation.Animator) {
                    if (to == 0f) { visibility = GONE; sy = 0f; onClosed() }
                }
            })
            start()
        }
    }

    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        Sys.onChange(inv); Media.onChange(inv); NotifListener.onChange(inv); Mg.onLook(inv); Share.onChange(inv)
    }

    override fun onDetachedFromWindow() {
        super.onDetachedFromWindow()
        Sys.offChange(inv); Media.offChange(inv); NotifListener.offChange(inv); Mg.offLook(inv); Share.offChange(inv)
    }

    private val inv: () -> Unit = { if (visibility == VISIBLE) invalidate() }

    // ---------------- малювання ----------------
    private val pad get() = Mg.dp(12f)
    private val gap get() = Mg.dp(8f)
    private val artPaint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)

    private fun players() = if (NotifListener.granted(context)) Media.players.filter { it.hasContent }.take(2) else emptyList()

    private val decel = DecelerateInterpolator(1.4f)

    override fun onDraw(c: Canvas) {
        val p = progress
        if (p <= 0f) return
        hits.clear()
        // затемнення
        c.drawColor(Mg.argb(0.32f * p, 0, 0, 0))
        val w = min(width - Mg.dp(16f), Mg.dp(430f))
        val left = width - Mg.dp(8f) - w
        val top = insetTop + Mg.dp(44f)
        val pl = players()
        contentH = pad + Mg.dp(64f) + gap + Mg.dp(168f) + gap + Mg.dp(58f) + gap + Mg.dp(104f) + gap +
            pl.size * (Mg.dp(78f) + gap) + Mg.dp(64f) + gap + Mg.dp(88f) + pad
        val avail = height - top - insetBottom - Mg.dp(8f)
        val ph = min(contentH, avail)
        sy = sy.coerceIn(0f, max(0f, contentH - ph))
        panel.set(left, top, left + w, top + ph)

        val e = decel.getInterpolation(p)
        c.save()
        val sc = 0.92f + 0.08f * e
        c.scale(sc, sc, panel.right - Mg.dp(30f), panel.top - Mg.dp(20f))
        c.translate(0f, -Mg.dp(14f) * (1 - e))
        val layer = p < 0.99f
        if (layer) c.saveLayerAlpha(panel.left - 2, panel.top - 2, panel.right + 2, panel.bottom + 2, (min(1f, p * 1.4f) * 255).roundToInt())
        Px.round(c, panel, Mg.dp(24f), Mg.cardBg(0.97f), Mg.cardBorder())
        c.save()
        c.clipPath(Px.roundPath(panel, Mg.dp(24f)))
        c.translate(0f, -sy)
        drawContent(c, pl)
        c.restore()
        if (layer) c.restore()
        c.restore()
    }

    private fun hit(name: String, r: RectF) { hits[name] = RectF(r.left, r.top - sy, r.right, r.bottom - sy) }

    private fun block(c: Canvas, r: RectF) = Px.round(c, r, Mg.dp(16f), Mg.blockBg(), Mg.blockBorder())

    private fun circleIcon(c: Canvas, cx: Float, cy: Float, icon: String, on: Boolean, rad: Float = Mg.dp(17f)) {
        Px.p.style = Paint.Style.FILL
        Px.p.color = if (on) Mg.accent else Mg.ink(0.1f)
        c.drawCircle(cx, cy, rad, Px.p)
        Px.icon(c, icon, cx, cy, Mg.dp(1.6f), if (on) Mg.argb(1f, 255, 255, 255) else Mg.fg(0.85f))
    }

    private fun drawContent(c: Canvas, pl: List<Media.Player>) {
        val l = panel.left + pad
        val r = panel.right - pad
        var y = panel.top + pad
        val t = Ticker.t
        // ---- сповіщення ----
        val nb = RectF(l, y, r, y + Mg.dp(64f))
        block(c, nb); hit("notif", nb)
        circleIcon(c, nb.left + Mg.dp(30f), nb.centerY(), "bell", NotifListener.items.isNotEmpty())
        val granted = NotifListener.granted(context)
        val n = NotifListener.items.size
        val title = when {
            !granted -> "Сповіщення"
            n == 0 -> "Немає сповіщень"
            else -> "$n " + plural(n, "сповіщення", "сповіщення", "сповіщень")
        }
        val sub = when {
            !granted -> "Дай доступ, щоб бачити їх тут і музику"
            n == 0 -> "Усе прочитано"
            else -> NotifListener.items.first().let { (if (it.title.isNotBlank()) it.title + " — " else "") + it.text }
        }
        Px.label(c, title, nb.left + Mg.dp(58f), nb.top + Mg.dp(28f), 14f, Mg.fg(0.95f), 0, 0f, Mg.sansBold, nb.width() - Mg.dp(90f))
        Px.label(c, sub, nb.left + Mg.dp(58f), nb.top + Mg.dp(46f), 11.5f, Mg.fg(0.6f), 0, 0f, Mg.sans, nb.width() - Mg.dp(90f))
        Px.icon(c, "chev", nb.right - Mg.dp(18f), nb.centerY(), Mg.dp(1.6f), Mg.fg(0.6f))
        y = nb.bottom + gap

        // ---- мережі + плитки ----
        val lw = (r - l) * 0.58f
        val cb = RectF(l, y, l + lw, y + Mg.dp(168f))
        block(c, cb)
        val wifiOn = Sys.wifiOn || Sys.net == "wifi"
        val rows = arrayOf(
            Triple("wifi", "Wi-Fi", if (Sys.net == "wifi") "Підключено" else if (wifiOn) "Увімкнено" else "Вимкнено"),
            Triple("bt", "Bluetooth", if (Sys.bluetoothOn(context)) "Увімкнено" else "Вимкнено"),
            Triple("net", "Мережа", when (Sys.net) { "cell" -> "Мобільний інтернет"; "wifi" -> "Через Wi-Fi"; "eth" -> "Ethernet"; else -> "Не підключено" }))
        for (i in rows.indices) {
            val rr = RectF(cb.left, cb.top + Mg.dp(6f) + i * Mg.dp(52f), cb.right, cb.top + Mg.dp(6f) + (i + 1) * Mg.dp(52f))
            hit(rows[i].first, rr)
            val on = when (rows[i].first) { "wifi" -> wifiOn; "bt" -> Sys.bluetoothOn(context); else -> Sys.net == "cell" }
            circleIcon(c, rr.left + Mg.dp(28f), rr.centerY(), when (rows[i].first) { "wifi" -> "wifi"; "bt" -> "bt"; else -> "cell" }, on)
            Px.label(c, rows[i].second, rr.left + Mg.dp(54f), rr.centerY() - Mg.dp(1f), 13.5f, Mg.fg(0.95f), 0, 0f, Mg.sansBold, rr.width() - Mg.dp(60f))
            Px.label(c, rows[i].third, rr.left + Mg.dp(54f), rr.centerY() + Mg.dp(15f), 11f, Mg.fg(0.58f), 0, 0f, Mg.sans, rr.width() - Mg.dp(60f))
        }
        val tx = cb.right + gap
        val th = (cb.height() - gap) / 2
        val theme = RectF(tx, y, r, y + th)
        val dnd = RectF(tx, y + th + gap, r, cb.bottom)
        block(c, theme); hit("theme", theme)
        block(c, dnd); hit("dnd", dnd)
        circleIcon(c, theme.left + Mg.dp(26f), theme.top + Mg.dp(26f), if (Mg.light) "sun" else "moon", true, Mg.dp(15f))
        Px.label(c, "Тема", theme.left + Mg.dp(14f), theme.bottom - Mg.dp(24f), 13.5f, Mg.fg(0.95f), 0, 0f, Mg.sansBold)
        Px.label(c, if (Mg.light) "Світла" else "Темна", theme.left + Mg.dp(14f), theme.bottom - Mg.dp(9f), 11f, Mg.fg(0.58f), 0, 0f, Mg.sans)
        val dndOn = Sys.dndOn(context)
        circleIcon(c, dnd.left + Mg.dp(26f), dnd.top + Mg.dp(26f), "dnd", dndOn, Mg.dp(15f))
        Px.label(c, "Не турбувати", dnd.left + Mg.dp(14f), dnd.bottom - Mg.dp(24f), 13.5f, Mg.fg(0.95f), 0, 0f, Mg.sansBold, dnd.width() - Mg.dp(18f))
        Px.label(c, if (dndOn) "Увімкнено" else "Вимкнено", dnd.left + Mg.dp(14f), dnd.bottom - Mg.dp(9f), 11f, Mg.fg(0.58f), 0, 0f, Mg.sans)
        y = cb.bottom + gap

        // ---- ефекти (Економ / Баланс / Макс) ----
        val eb = RectF(l, y, r, y + Mg.dp(58f))
        block(c, eb)
        Px.icon(c, "bolt", eb.left + Mg.dp(20f), eb.centerY(), Mg.dp(1.8f), Mg.accentPx(0.5, 0.64))
        Px.label(c, "Ефекти", eb.left + Mg.dp(36f), eb.centerY() + Mg.sp(4.5f), 13.5f, Mg.fg(0.95f), 0, 0f, Mg.sansBold)
        val seg = RectF(eb.right - Mg.dp(10f) - min(Mg.dp(220f), eb.width() * 0.62f), eb.top + Mg.dp(10f), eb.right - Mg.dp(10f), eb.bottom - Mg.dp(10f))
        Px.round(c, seg, seg.height() / 2, Mg.ink(0.08f))
        val names = arrayOf("Економ", "Баланс", "Макс")
        val sw = seg.width() / 3
        for (i in 0 until 3) {
            val sr = RectF(seg.left + i * sw + Mg.dp(3f), seg.top + Mg.dp(3f), seg.left + (i + 1) * sw - Mg.dp(3f), seg.bottom - Mg.dp(3f))
            hit("eff$i", sr)
            val sel = Prefs.effects == i
            if (sel) Px.round(c, sr, sr.height() / 2, Mg.fg(0.95f))
            Px.label(c, names[i], sr.centerX(), sr.centerY() + Mg.sp(4f), 11.5f, if (sel) Mg.cardBg(1f) else Mg.fg(0.75f), 2, 0f, Mg.sansBold)
        }
        y = eb.bottom + gap

        // ---- звук і яскравість ----
        val sb = RectF(l, y, r, y + Mg.dp(104f))
        block(c, sb)
        Px.label(c, "Звук і яскравість", sb.left + Mg.dp(14f), sb.top + Mg.dp(24f), 13.5f, Mg.fg(0.95f), 0, 0f, Mg.sansBold)
        val vr = RectF(sb.left + Mg.dp(40f), sb.top + Mg.dp(40f), sb.right - Mg.dp(52f), sb.top + Mg.dp(62f))
        Px.icon(c, if (Sys.muted) "mute" else "vol", sb.left + Mg.dp(22f), vr.centerY(), Mg.dp(1.6f), Mg.fg(0.85f))
        slider(c, vr, Sys.volume / 100f, t); hit("vol", vr)
        Px.label(c, "${Sys.volume}%", sb.right - Mg.dp(14f), vr.centerY() + Mg.sp(4f), 11f, Mg.fg(0.8f), 1, 0f, Mg.monoBold)
        val br = RectF(vr.left, sb.top + Mg.dp(72f), vr.right, sb.top + Mg.dp(94f))
        val canBri = Sys.canWriteSettings(context)
        val bri = if (dragSlider == "bri") dragVal else Sys.brightness(context) / 100f
        Px.icon(c, "sun_s", sb.left + Mg.dp(22f), br.centerY(), Mg.dp(1.8f), Mg.fg(0.85f))
        slider(c, br, bri, t, canBri); hit("bri", br)
        Px.label(c, if (canBri) "${(bri * 100).roundToInt()}%" else "ДОЗВІЛ", sb.right - Mg.dp(14f), br.centerY() + Mg.sp(4f), if (canBri) 11f else 8.5f,
            if (canBri) Mg.fg(0.8f) else Mg.accentPx(0.5, 0.66), 1, 0f, Mg.monoBold)
        y = sb.bottom + gap

        // ---- плеєри ----
        for ((i, pl0) in pl.withIndex()) {
            val mb = RectF(l, y, r, y + Mg.dp(78f))
            block(c, mb); hit("media:$i:open", mb)
            val art = RectF(mb.left + Mg.dp(12f), mb.top + Mg.dp(12f), mb.left + Mg.dp(62f), mb.top + Mg.dp(62f))
            drawArt(c, art, pl0.art)
            val bx = mb.right - Mg.dp(12f)
            val bNext = RectF(bx - Mg.dp(30f), mb.top + Mg.dp(22f), bx, mb.top + Mg.dp(50f))
            val bPlay = RectF(bNext.left - Mg.dp(40f), mb.top + Mg.dp(20f), bNext.left - Mg.dp(4f), mb.top + Mg.dp(52f))
            val bPrev = RectF(bPlay.left - Mg.dp(34f), bNext.top, bPlay.left - Mg.dp(4f), bNext.bottom)
            hit("media:$i:prev", bPrev); hit("media:$i:play", bPlay); hit("media:$i:next", bNext)
            Px.button(c, bPlay, Px.PLAY, false, if (pl0.playing) 1.0 else 3.0, t, 2f)
            Px.icon(c, "prev", bPrev.centerX(), bPrev.centerY(), Mg.dp(1.4f), Mg.fg(0.85f))
            Px.icon(c, "next", bNext.centerX(), bNext.centerY(), Mg.dp(1.4f), Mg.fg(0.85f))
            Px.icon(c, if (pl0.playing) "pause" else "play", bPlay.centerX(), bPlay.centerY(), Mg.dp(1.7f), Mg.argb(1f, 255, 255, 255))
            val tx0 = art.right + Mg.dp(12f)
            val maxW = bPrev.left - Mg.dp(8f) - tx0
            Px.label(c, pl0.title, tx0, mb.top + Mg.dp(32f), 13.5f, Mg.fg(0.95f), 0, 0f, Mg.sansBold, maxW)
            Px.label(c, pl0.artist.ifBlank { pl0.source }, tx0, mb.top + Mg.dp(50f), 11f, Mg.fg(0.6f), 0, 0f, Mg.sans, maxW)
            val len = pl0.length
            if (len > 0) {
                val f = (pl0.position.toFloat() / len).coerceIn(0f, 1f)
                val pr = RectF(tx0, mb.bottom - Mg.dp(14f), mb.right - Mg.dp(14f), mb.bottom - Mg.dp(11f))
                Px.round(c, pr, Mg.dp(1.5f), Mg.ink(0.12f))
                Px.round(c, RectF(pr.left, pr.top, pr.left + pr.width() * f, pr.bottom), Mg.dp(1.5f), Mg.accent)
                if (pl0.playing) postInvalidateDelayed(500)
            }
            y = mb.bottom + gap
        }

        // ---- Mg Share ----
        val shb = RectF(l, y, r, y + Mg.dp(64f))
        block(c, shb); hit("share", shb)
        val tr = Share.transfer
        circleIcon(c, shb.left + Mg.dp(30f), shb.centerY(), if (tr == null) "share" else if (tr.up) "up" else "down", Share.anyOnline || tr != null)
        Px.label(c, "Mg Share", shb.left + Mg.dp(58f), shb.top + Mg.dp(28f), 14f, Mg.fg(0.95f), 0, 0f, Mg.sansBold, shb.width() - Mg.dp(90f))
        Px.label(c, Share.summary(), shb.left + Mg.dp(58f), shb.top + Mg.dp(46f), 11.5f, Mg.fg(0.6f), 0, 0f, Mg.sans, shb.width() - Mg.dp(90f))
        Px.icon(c, "chev", shb.right - Mg.dp(18f), shb.centerY(), Mg.dp(1.6f), Mg.fg(0.6f))
        y = shb.bottom + gap

        // ---- швидкі кнопки ----
        val q = arrayOf(
            arrayOf("torch", "torch", "Ліхтарик"), arrayOf("wall", "image", "Шпалери"),
            arrayOf("mgos", "brush", "mgOS"), arrayOf("system", "gear", "Система"))
        val qw = (r - l - gap * 3) / 4
        for (i in q.indices) {
            val sq = RectF(l + i * (qw + gap), y, l + i * (qw + gap) + qw, y + Mg.dp(60f))
            hit(q[i][0], sq)
            val on = q[i][0] == "torch" && Sys.torch
            Px.round(c, sq, Mg.dp(18f), if (on) Mg.accent else Mg.blockBg(), if (on) 0 else Mg.blockBorder())
            Px.icon(c, q[i][1], sq.centerX(), sq.centerY(), Mg.dp(2f), if (on) Mg.argb(1f, 255, 255, 255) else Mg.fg(0.88f))
            Px.label(c, q[i][2], sq.centerX(), sq.bottom + Mg.dp(18f), 10.5f, Mg.fg(0.7f), 2, 0f, Mg.sansMedium)
        }
    }

    private fun drawArt(c: Canvas, r: RectF, b: Bitmap?) {
        if (b == null || b.isRecycled) {
            Px.round(c, r, Mg.dp(10f), Mg.ink(0.08f))
            Px.icon(c, "note", r.centerX(), r.centerY(), Mg.dp(2.5f), Mg.accentPx(0.5, 0.62))
            return
        }
        val sh = BitmapShader(b, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP)
        val m = Matrix()
        val s = max(r.width() / b.width, r.height() / b.height)
        m.setScale(s, s)
        m.postTranslate(r.centerX() - b.width * s / 2, r.centerY() - b.height * s / 2)
        sh.setLocalMatrix(m)
        artPaint.shader = sh
        c.drawRoundRect(r, Mg.dp(10f), Mg.dp(10f), artPaint)
        artPaint.shader = null
    }

    /** Піксельний повзунок: доріжка з Байєр-дизером, заповнення акцентом */
    private fun slider(c: Canvas, r: RectF, f: Float, t: Double, enabled: Boolean = true) {
        val cell = max(2f, Mg.dp(2.4f).roundToInt().toFloat())
        val gp = max(1f, (cell / 3f).roundToInt().toFloat())
        val cols = (r.width() / cell).toInt()
        val rows = 4
        val oy = r.centerY() - rows * cell / 2
        val fillCols = (f.coerceIn(0f, 1f) * cols).roundToInt()
        for (x in 0 until cols) for (yy in 0 until rows) {
            val bay = Px.bay(x, yy)
            val col = if (x < fillCols && enabled) {
                val l = 0.56 + (bay - 0.5) * 0.06 + (if (yy == 0) 0.08 else 0.0) + (if (x >= fillCols - 2) 0.16 else 0.0)
                Mg.accentPx(x.toDouble() / cols, l)
            } else Mg.ink((0.08 + (bay - 0.5) * 0.02).toFloat())
            Px.rect(c, r.left + x * cell, oy + yy * cell, cell - gp, cell - gp, col)
        }
        if (enabled) {   // «повзунок»
            val kx = r.left + fillCols * cell
            Px.rect(c, kx - cell, oy - cell * 2, cell * 2 - gp, cell * (rows + 4) - gp, Mg.fg(0.95f))
        }
    }

    private fun plural(n: Int, one: String, few: String, many: String): String {
        val m10 = n % 10
        val m100 = n % 100
        return when {
            m10 == 1 && m100 != 11 -> one
            m10 in 2..4 && m100 !in 12..14 -> few
            else -> many
        }
    }

    // ---------------- дотики ----------------
    private var downX = 0f
    private var downY = 0f
    private var downHit: String? = null
    private var dragSlider: String? = null
    private var dragVal = 0f
    private var scrolling = false
    private var closingDrag = false
    private var lastY = 0f
    private var vt: VelocityTracker? = null

    override fun onTouchEvent(e: MotionEvent): Boolean {
        if (progress <= 0f) return false
        if (vt == null) vt = VelocityTracker.obtain()
        vt!!.addMovement(e)
        when (e.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                downX = e.x; downY = e.y; lastY = e.y
                scrolling = false; closingDrag = false
                downHit = hits.entries.firstOrNull { it.value.contains(e.x, e.y) && panel.contains(e.x, e.y) }?.key
                dragSlider = null
                if (downHit == "vol" || (downHit == "bri" && Sys.canWriteSettings(context))) {
                    dragSlider = downHit
                    parent.requestDisallowInterceptTouchEvent(true)
                    sliderTo(e.x)
                }
            }
            MotionEvent.ACTION_MOVE -> {
                if (dragSlider != null) { sliderTo(e.x); return true }
                val dy = e.y - downY
                if (!scrolling && abs(dy) > Mg.dp(10f)) {
                    scrolling = true
                    downHit = null
                    // свайп угору, коли прокручувати нікуди — закрити
                    closingDrag = dy < 0 && sy >= contentH - panel.height() - 1
                }
                if (scrolling) {
                    if (closingDrag) { progress = (1f + (e.y - downY) / Mg.dp(320f)).coerceIn(0f, 1f); invalidate() }
                    else { sy -= e.y - lastY; invalidate() }
                }
                lastY = e.y
            }
            MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                vt!!.computeCurrentVelocity(1000)
                val vy = vt!!.yVelocity
                vt!!.recycle(); vt = null
                if (dragSlider != null) {
                    if (dragSlider == "bri") Sys.setBrightness(context, (dragVal * 100).roundToInt())
                    dragSlider = null
                    invalidate()
                    return true
                }
                if (closingDrag) {
                    if (progress < 0.75f || vy < -800) close() else open()
                    return true
                }
                if (scrolling) return true
                if (e.actionMasked == MotionEvent.ACTION_CANCEL) return true
                if (!panel.contains(e.x, e.y)) { close(); return true }
                val h = downHit ?: return true
                if (hits[h]?.contains(e.x, e.y) == true) {
                    performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK)
                    onAction(h)
                    invalidate()
                }
            }
        }
        return true
    }

    private fun sliderTo(x: Float) {
        val r = hits[dragSlider ?: return] ?: return
        val f = ((x - r.left) / r.width()).coerceIn(0f, 1f)
        if (dragSlider == "vol") {
            val before = Sys.volume
            Sys.setVolume((f * 100).roundToInt())
            if (before != Sys.volume) performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK)
        } else {
            dragVal = f
            Sys.setBrightness(context, (f * 100).roundToInt())
        }
        invalidate()
    }
}
