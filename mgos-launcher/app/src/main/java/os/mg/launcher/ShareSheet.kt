package os.mg.launcher

import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Canvas
import android.graphics.RectF
import android.view.HapticFeedbackConstants
import android.view.MotionEvent
import android.view.View
import android.view.animation.LinearInterpolator
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * Вікно Mg Share в стилі mgOS: картка знизу з піксельною шапкою, список своїх ПК,
 * передача з піксельним прогресом, отримані файли й «Додати пристрій» (QR).
 */
class ShareSheet(ctx: Context, private val host: Host) : View(ctx) {
    interface Host {
        fun pickFiles(d: ShareDevice)
        fun sendPending(d: ShareDevice)
        fun scanQr()
        fun forget(d: ShareDevice)
        fun closed()
    }

    var insetTop = 0
    var insetBottom = 0
    /** Що надсилаємо з «Поділитися» (підпис для банера) */
    var pendingLabel: String? = null
        set(v) { field = v; invalidate() }

    private val waves = PixelWaves()
    private var p = 0f
    private var anim: ValueAnimator? = null
    private var closing = false
    private val card = RectF()
    private val hits = LinkedHashMap<String, RectF>()
    private var pressed: String? = null

    init { waves.fadeFrom = 0.4 }

    // ---------------- показ ----------------
    fun open() {
        closing = false
        animateTo(1f, 320)
    }

    fun close() {
        if (closing) return
        closing = true
        animateTo(0f, 200)
    }

    private fun animateTo(to: Float, ms: Long) {
        anim?.cancel()
        val from = p
        anim = ValueAnimator.ofFloat(0f, 1f).apply {
            duration = ms
            interpolator = LinearInterpolator()
            addUpdateListener {
                val k = it.animatedFraction.toDouble()
                p = (from + (to - from) * Mg.easeOutSoft(k)).toFloat()
                invalidate()
            }
            addListener(object : android.animation.AnimatorListenerAdapter() {
                override fun onAnimationEnd(animation: android.animation.Animator) { if (to == 0f && closing) host.closed() }
            })
            start()
        }
    }

    private val inv: () -> Unit = { invalidate() }

    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        Share.onChange(inv); Mg.onLook(inv)
        Ticker.add(this)
    }

    override fun onDetachedFromWindow() {
        super.onDetachedFromWindow()
        Share.offChange(inv); Mg.offLook(inv)
        Ticker.remove(this)
    }

    // ---------------- розмітка ----------------
    private val headerH get() = Mg.dp(96f)
    private val pad get() = Mg.dp(14f)
    private val gap get() = Mg.dp(8f)
    private val devH get() = Mg.dp(68f)
    private val gotH get() = Mg.dp(44f)

    private fun showMessage() = Share.transfer == null && Share.message != null &&
        System.currentTimeMillis() - Share.messageAt < 8000

    private fun contentH(): Float {
        var h = headerH + Mg.dp(30f)
        if (pendingLabel != null) h += Mg.dp(44f) + gap
        h += if (Share.devices.isEmpty()) Mg.dp(70f) + gap else Share.devices.size * (devH + gap)
        if (Share.transfer != null || showMessage()) h += Mg.dp(58f) + gap
        h += min(3, Share.got.size) * (gotH + Mg.dp(6f))
        h += Mg.dp(48f) + Mg.dp(34f) + pad
        return h
    }

    // ---------------- малювання ----------------
    override fun onDraw(c: Canvas) {
        if (p <= 0f) return
        hits.clear()
        val t = Ticker.t
        c.drawColor(Mg.argb(0.45f * p, 0, 0, 0))
        val cw = min(width - Mg.dp(16f), Mg.dp(520f))
        val ch = min(contentH(), height - insetTop - insetBottom - Mg.dp(24f))
        val left = (width - cw) / 2f
        val bottom = height - insetBottom - Mg.dp(8f)
        val top = bottom - ch + (1f - p) * (ch + Mg.dp(40f))
        card.set(left, top, left + cw, top + ch)
        Px.round(c, card, Mg.dp(26f), Mg.cardBg(0.985f), Mg.cardBorder())

        c.save()
        c.clipPath(Px.roundPath(card, Mg.dp(26f)))
        // шапка
        waves.syncAccent()
        waves.style = Prefs.headerStyle
        waves.cellPx = Mg.dp(5f).roundToInt().toFloat()
        waves.t = t
        c.save()
        c.translate(card.left, card.top)
        waves.draw(c, cw.roundToInt(), (headerH + Mg.dp(4f)).roundToInt())   // хвилі гаснуть до підказки, не під нею
        c.restore()
        val white = Mg.argb(1f, 245, 245, 247)
        val tr = Share.transfer
        Px.label(c, "MG SHARE", card.left + Mg.dp(20f), card.top + Mg.dp(30f), 10f, Mg.withAlpha(white, 0.8f), 0, 0.2f)
        val title = when {
            tr != null && tr.up -> "Надсилаю…"
            tr != null -> "Отримую…"
            Share.devices.isEmpty() -> "Додай свій ПК"
            Share.anyOnline -> "На зв'язку"
            else -> "Шукаю ПК…"
        }
        Px.label(c, title, card.left + Mg.dp(20f), card.top + Mg.dp(66f), 24f, white, 0, -0.01f, Mg.sansBold, cw - Mg.dp(90f))
        Px.icon(c, "share", card.right - Mg.dp(34f), card.top + Mg.dp(48f), Mg.dp(3f), white)

        val l = card.left + pad
        val r = card.right - pad
        var y = card.top + headerH + Mg.dp(4f)
        val hint = if (Share.portBusy) "Прийом зайнятий іншим застосунком (окремий Mg Share?) — закрий його"
            else if (Prefs.shareHome) "Поки відкритий головний екран або це вікно — ПК бачить телефон"
            else "Поки це вікно відкрите — ПК бачить телефон"
        Px.label(c, hint, l + Mg.dp(4f), y + Mg.dp(12f), 11f, if (Share.portBusy) Mg.accentPx(0.5, 0.66) else Mg.fg(0.55f), 0, 0f, Mg.sans, r - l - Mg.dp(8f))
        y += Mg.dp(26f)

        // банер «Надіслати: …»
        pendingLabel?.let { pl ->
            val b = RectF(l, y, r, y + Mg.dp(44f))
            Px.round(c, b, Mg.dp(14f), Mg.accentA(0.16f), Mg.accentA(0.3f))
            Px.icon(c, "up", b.left + Mg.dp(18f), b.centerY(), Mg.dp(1.8f), Mg.accentPx(0.5, if (Mg.light) 0.45 else 0.68))
            Px.label(c, pl, b.left + Mg.dp(34f), b.centerY() + Mg.sp(4.5f), 13.5f, Mg.fg(0.95f), 0, 0f, Mg.sansMedium, b.width() - Mg.dp(46f))
            y = b.bottom + gap
        }

        // пристрої
        if (Share.devices.isEmpty()) {
            val b = RectF(l, y, r, y + Mg.dp(70f))
            Px.round(c, b, Mg.dp(16f), Mg.blockBg(), Mg.blockBorder())
            Px.label(c, "1. На ПК: топбар → годинник → «Додати»", b.left + Mg.dp(16f), b.top + Mg.dp(28f), 12.5f, Mg.fg(0.85f), 0, 0f, Mg.sans, b.width() - Mg.dp(28f))
            Px.label(c, "2. Тут: «Додати пристрій» і скануй QR", b.left + Mg.dp(16f), b.top + Mg.dp(50f), 12.5f, Mg.fg(0.85f), 0, 0f, Mg.sans, b.width() - Mg.dp(28f))
            y = b.bottom + gap
        }
        for ((i, d) in Share.devices.withIndex()) {
            val b = RectF(l, y, r, y + devH)
            Px.round(c, b, Mg.dp(18f), if (pressed == "dev:$i") Mg.ink(0.1f) else Mg.blockBg(), Mg.blockBorder())
            hits["dev:$i"] = b
            Px.p.color = if (d.online) Mg.accent else Mg.ink(0.1f)
            c.drawCircle(b.left + Mg.dp(32f), b.centerY(), Mg.dp(19f), Px.p)
            Px.icon(c, "laptop", b.left + Mg.dp(32f), b.centerY(), Mg.dp(2f), if (d.online) Mg.argb(1f, 255, 255, 255) else Mg.fg(0.75f))
            val bw = Mg.dp(108f)
            val btn = RectF(b.right - Mg.dp(12f) - bw, b.centerY() - Mg.dp(18f), b.right - Mg.dp(12f), b.centerY() + Mg.dp(18f))
            val tx = b.left + Mg.dp(62f)
            val tw = btn.left - Mg.dp(8f) - tx
            Px.label(c, d.name, tx, b.top + Mg.dp(30f), 15f, Mg.fg(0.95f), 0, 0f, Mg.sansBold, tw)
            val up = tr?.takeIf { it.up && it.peer == d.name }
            val (st, col) = when {
                up != null && up.pct >= 0 -> "↑ ${up.pct}%" to Mg.accentPx(0.5, if (Mg.light) 0.42 else 0.66)
                d.online -> "● на зв'язку" to Mg.hsl(130.0, 0.55, if (Mg.light) 0.35 else 0.62)
                else -> "не видно" to Mg.fg(0.5f)
            }
            Px.label(c, st, tx, b.top + Mg.dp(50f), 11.5f, col, 0, 0f, Mg.sans, tw)
            val busy = Share.sending
            Px.button(c, btn, if (busy) Px.NEUTRAL else Px.PRIMARY, pressed == "send:$i", 1.0, t, cache = false)
            hits["send:$i"] = btn
            val bl = when { busy -> "…"; pendingLabel != null -> "НАДІСЛАТИ"; else -> "ФАЙЛ…" }
            Px.label(c, bl, btn.centerX(), btn.centerY() + Mg.sp(3.8f), 10.5f,
                if (busy) Mg.fg(0.6f) else Mg.argb(1f, 255, 255, 255), 2, 0.08f)
            y = b.bottom + gap
        }

        // передача / останнє повідомлення
        if (tr != null) {
            val b = RectF(l, y, r, y + Mg.dp(58f))
            Px.round(c, b, Mg.dp(16f), Mg.blockBg(), Mg.blockBorder())
            val what = (if (tr.up) "→ ${tr.peer}: " else "← ${tr.peer}: ") +
                (if (tr.count > 1) "${tr.index}/${tr.count} · " else "") + tr.name
            Px.label(c, what, b.left + Mg.dp(14f), b.top + Mg.dp(22f), 12.5f, Mg.fg(0.9f), 0, 0f, Mg.sansMedium, b.width() - Mg.dp(70f))
            if (tr.pct >= 0) Px.label(c, "${tr.pct}%", b.right - Mg.dp(14f), b.top + Mg.dp(22f), 11f, Mg.fg(0.8f), 1, 0f, Mg.monoBold)
            bar(c, RectF(b.left + Mg.dp(14f), b.top + Mg.dp(34f), b.right - Mg.dp(14f), b.top + Mg.dp(46f)), tr.pct, t)
            y = b.bottom + gap
        } else if (showMessage()) {
            val b = RectF(l, y, r, y + Mg.dp(58f))
            Px.round(c, b, Mg.dp(16f), Mg.blockBg(), Mg.blockBorder())
            val ok = Share.messageOk
            Px.icon(c, if (ok) "check" else "close", b.left + Mg.dp(22f), b.centerY(), Mg.dp(2f),
                if (ok) Mg.hsl(130.0, 0.55, if (Mg.light) 0.35 else 0.62) else Mg.hsl(0.0, 0.7, 0.62))
            Px.label(c, Share.message ?: "", b.left + Mg.dp(40f), b.centerY() + Mg.sp(4.5f), 13f, Mg.fg(0.92f), 0, 0f, Mg.sansMedium, b.width() - Mg.dp(54f))
            y = b.bottom + gap
        }

        // отримані
        for ((i, g) in Share.got.take(3).withIndex()) {
            val b = RectF(l, y, r, y + gotH)
            Px.round(c, b, Mg.dp(14f), if (pressed == "got:$i") Mg.ink(0.1f) else Mg.blockBg(), Mg.blockBorder())
            hits["got:$i"] = b
            Px.icon(c, "down", b.left + Mg.dp(18f), b.centerY(), Mg.dp(1.8f), Mg.accentPx(0.5, if (Mg.light) 0.45 else 0.66))
            Px.label(c, g.name, b.left + Mg.dp(34f), b.centerY() + Mg.sp(4.5f), 13f, Mg.fg(0.92f), 0, 0f, Mg.sansMedium, b.width() - Mg.dp(130f))
            Px.label(c, "ВІДКРИТИ", b.right - Mg.dp(14f), b.centerY() + Mg.sp(3.5f), 9f, Mg.accentPx(0.5, if (Mg.light) 0.42 else 0.66), 1, 0.12f)
            y = b.bottom + Mg.dp(6f)
        }

        // + Додати пристрій
        val add = RectF(l, y + Mg.dp(2f), r, y + Mg.dp(48f))
        Px.button(c, add, Px.NEUTRAL, pressed == "add", 1.0, t, cache = false)
        hits["add"] = add
        val aw = Px.measure("ДОДАТИ ПРИСТРІЙ", 11f) + Mg.dp(24f)
        Px.icon(c, "qr", add.centerX() - aw / 2 + Mg.dp(7f), add.centerY(), Mg.dp(1.7f), Mg.fg(0.9f))
        Px.label(c, "ДОДАТИ ПРИСТРІЙ", add.centerX() - aw / 2 + Mg.dp(24f), add.centerY() + Mg.sp(4f), 11f, Mg.fg(0.92f), 0, 0.08f)
        Px.label(c, "ФАЙЛИ З ПК → ЗАВАНТАЖЕННЯ / MG SHARE", card.centerX(), add.bottom + Mg.dp(22f), 8.5f, Mg.fg(0.4f), 2, 0.12f)
        c.restore()
    }

    /** Піксельний прогрес; pct < 0 — «шукаю» (біжучий блок) */
    private fun bar(c: Canvas, r: RectF, pct: Int, t: Double) {
        val cell = max(2f, Mg.dp(2.4f).roundToInt().toFloat())
        val gp = max(1f, (cell / 3f).roundToInt().toFloat())
        val cols = (r.width() / cell).toInt()
        val rows = 3
        val fill = (pct.coerceIn(0, 100) / 100f * cols).roundToInt()
        val run = Mg.floorMod(t * 40.0, cols + 12.0).toInt() - 12
        for (x in 0 until cols) for (yy in 0 until rows) {
            val on = if (pct < 0) x in run until run + 12 else x < fill
            val col = if (on) Mg.accentPx(x.toDouble() / cols, 0.56 + (Px.bay(x, yy) - 0.5) * 0.06 + if (yy == 0) 0.08 else 0.0)
                else Mg.ink((0.08 + (Px.bay(x, yy) - 0.5) * 0.02).toFloat())
            Px.rect(c, r.left + x * cell, r.top + yy * cell, cell - gp, cell - gp, col)
        }
    }

    // ---------------- дотики ----------------
    private var downX = 0f
    private var downY = 0f
    private var dragging = false
    private var longFired = false
    private val longPress = Runnable {
        val h = pressed ?: return@Runnable
        if (h.startsWith("dev:")) {
            longFired = true
            performHapticFeedback(HapticFeedbackConstants.LONG_PRESS)
            Share.devices.getOrNull(h.substringAfter(':').toInt())?.let { host.forget(it) }
            pressed = null
            invalidate()
        }
    }

    private fun hitAt(x: Float, y: Float): String? {
        // кнопки перевіряємо раніше за рядок, у якому вони лежать
        hits.entries.firstOrNull { it.key.startsWith("send:") && it.value.contains(x, y) }?.let { return it.key }
        return hits.entries.firstOrNull { it.value.contains(x, y) }?.key
    }

    override fun onTouchEvent(e: MotionEvent): Boolean {
        if (p < 0.5f || closing) return true
        when (e.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                downX = e.x; downY = e.y; dragging = false; longFired = false
                pressed = if (card.contains(e.x, e.y)) hitAt(e.x, e.y) else null
                if (pressed?.startsWith("dev:") == true) postDelayed(longPress, 500)
                invalidate()
            }
            MotionEvent.ACTION_MOVE -> {
                val dy = e.y - downY
                if (!dragging && (abs(dy) > Mg.dp(12f) || abs(e.x - downX) > Mg.dp(12f))) {
                    dragging = true
                    removeCallbacks(longPress)
                    pressed = null
                    invalidate()
                }
            }
            MotionEvent.ACTION_UP -> {
                removeCallbacks(longPress)
                val h = pressed
                pressed = null
                invalidate()
                if (longFired) return true
                // свайп униз по картці або тап повз неї — закрити (поки йде надсилання, не закриваємо)
                if (dragging) { if (e.y - downY > Mg.dp(80f) && !Share.sending) close(); return true }
                if (!card.contains(e.x, e.y)) { if (!Share.sending) close(); return true }
                if (h == null || hits[h]?.contains(e.x, e.y) != true) return true
                performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK)
                when {
                    h == "add" -> host.scanQr()
                    h.startsWith("send:") || h.startsWith("dev:") -> {
                        val d = Share.devices.getOrNull(h.substringAfter(':').toInt()) ?: return true
                        if (Share.sending) return true
                        if (pendingLabel != null) host.sendPending(d) else host.pickFiles(d)
                    }
                    h.startsWith("got:") -> Share.got.getOrNull(h.substringAfter(':').toInt())?.let { Share.open(it) }
                }
            }
            MotionEvent.ACTION_CANCEL -> { removeCallbacks(longPress); pressed = null; invalidate() }
        }
        return true
    }
}
