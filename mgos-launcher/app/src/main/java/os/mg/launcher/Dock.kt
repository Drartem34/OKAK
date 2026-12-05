package os.mg.launcher

import android.content.Context
import android.graphics.Canvas
import android.graphics.RectF
import android.view.HapticFeedbackConstants
import android.view.MotionEvent
import android.view.VelocityTracker
import android.view.View
import android.view.ViewConfiguration
import kotlin.math.abs
import kotlin.math.max

/**
 * Док mgOS: плашка з іконками (крапка — є сповіщення, як «запущено» на ПК), роздільник,
 * номер поточного «воркспейсу» і системний монітор (RAM / пам'ять) в акцентному кольорі.
 */
class Dock(ctx: Context, private val host: Host) : View(ctx) {
    val items = ArrayList<String>()
    var page = 1
        set(v) { if (field != v) { field = v; invalidate() } }
    var dropIndex = -1                    // куди впаде перетягувана іконка
        set(v) { if (field != v) { field = v; invalidate() } }
    var hidden: String? = null
    var onStats: () -> Unit = {}
    var onWorkspace: () -> Unit = {}

    private val pill = RectF()
    private val iconRects = ArrayList<RectF>()
    private val wsR = RectF()
    private val statsR = RectF()
    private var icon = Mg.dp(46f)
    private val gap get() = Mg.dp(10f)
    private val pad get() = Mg.dp(10f)
    val maxItems = 5

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        setMeasuredDimension(MeasureSpec.getSize(widthMeasureSpec), Mg.dp(84f).toInt())
    }

    private fun layoutDock() {
        val w = width.toFloat()
        val stats = Prefs.dockStats
        val extra = if (stats) Mg.dp(1f) * 2 + gap * 4 + Mg.dp(36f) + Mg.dp(54f) else 0f
        val n = items.size + if (dropIndex >= 0 && hidden !in items) 1 else 0
        icon = Mg.dp(46f)
        fun total() = pad * 2 + n * icon + max(0, n - 1) * gap + extra
        while (total() > w - Mg.dp(16f) && icon > Mg.dp(34f)) icon -= Mg.dp(1f)
        val pw = max(total(), Mg.dp(120f))
        val h = icon + Mg.dp(20f)
        val top = (height - h) / 2f - Mg.dp(2f)
        pill.set((w - pw) / 2, top, (w + pw) / 2, top + h)
        iconRects.clear()
        var x = pill.left + pad
        var slot = 0
        for (i in 0..items.size) {
            if (slot == dropIndex && hidden !in items) { x += icon + gap; slot++ }
            if (i == items.size) break
            iconRects += RectF(x, top + Mg.dp(8f), x + icon, top + Mg.dp(8f) + icon)
            x += icon + gap
            slot++
        }
        if (stats) {
            val sx = pill.right - pad - Mg.dp(54f)
            statsR.set(sx, pill.top, pill.right - pad, pill.bottom)
            wsR.set(sx - gap * 2 - Mg.dp(1f) - Mg.dp(36f), pill.top, sx - gap * 2 - Mg.dp(1f), pill.bottom)
        }
    }

    override fun onDraw(c: Canvas) {
        layoutDock()
        val border = if (Prefs.dockBorder == "accent") Mg.accentA(0.55f) else Mg.pillBorder()
        Px.round(c, pill, Mg.dp(22f), Mg.dockBg(), border)
        val dots = NotifListener.pkgs
        for (i in items.indices) {
            val app = Apps[items[i]] ?: continue
            if (items[i] == hidden) continue
            val r = iconRects[i]
            val sc = if (items[i] == pressedKey) 0.9f else 1f
            Icons.draw(c, this, app, r.centerX(), r.top, icon, false, false, sc)
            if (app.pkg in dots) {   // «запущено» → є сповіщення
                Px.p.color = Mg.fg(0.75f)
                c.drawCircle(r.centerX(), r.bottom + Mg.dp(6f), Mg.dp(2f), Px.p)
            }
        }
        if (Prefs.dockStats) {
            val sepX1 = wsR.left - gap
            Px.rect(c, sepX1, pill.centerY() - Mg.dp(16f), Mg.dp(1f), Mg.dp(32f), Mg.ink(0.2f))
            val sepX2 = statsR.left - gap
            Px.rect(c, sepX2, pill.centerY() - Mg.dp(16f), Mg.dp(1f), Mg.dp(32f), Mg.ink(0.2f))
            // «воркспейс»
            Px.icon(c, "screen", wsR.left + Mg.dp(9f), pill.centerY(), Mg.dp(1.4f), Mg.accentPx(0.5, 0.64))
            Px.label(c, page.toString(), wsR.right - Mg.dp(4f), pill.centerY() + Mg.sp(4.5f), 12.5f, Mg.fg(0.92f), 1, 0f, Mg.monoBold)
            // монітор
            Px.icon(c, "ram", statsR.left + Mg.dp(8f), pill.centerY() - Mg.dp(10f), Mg.dp(1.4f), Mg.accentPx(0.5, 0.64))
            Px.label(c, "${Sys.ram}%", statsR.right, pill.centerY() - Mg.dp(10f) + Mg.sp(4.2f), 11.5f, Mg.accentPx(0.6, 0.7), 1, 0f, Mg.monoBold)
            Px.icon(c, "disk", statsR.left + Mg.dp(8f), pill.centerY() + Mg.dp(10f), Mg.dp(1.4f), Mg.accentPx(0.5, 0.64))
            Px.label(c, "${Sys.storage}%", statsR.right, pill.centerY() + Mg.dp(10f) + Mg.sp(4.2f), 11.5f, Mg.accentPx(0.6, 0.7), 1, 0f, Mg.monoBold)
        }
        if (items.isEmpty() && dropIndex < 0) {
            Px.label(c, "ПЕРЕТЯГНИ СЮДИ", pill.left + pad, pill.centerY() + Mg.sp(3.5f), 9f, Mg.fg(0.4f), 0, 0.12f)
        }
    }

    // ---------------- дотики ----------------
    private var downX = 0f
    private var downY = 0f
    private var downIdx = -1
    private var mode = 0
    private var pressedKey: String? = null
    private var longFired = false
    private var vt: VelocityTracker? = null
    private val slop = ViewConfiguration.get(ctx).scaledTouchSlop.toFloat()

    private fun indexAt(x: Float, y: Float): Int {
        for (i in iconRects.indices) {
            val r = RectF(iconRects[i]); r.inset(-gap / 2, -Mg.dp(10f))
            if (r.contains(x, y)) return i
        }
        return -1
    }

    private val longPress = Runnable {
        if (mode != 0 || downIdx < 0) return@Runnable
        val app = Apps[items[downIdx]] ?: return@Runnable
        longFired = true
        pressedKey = null
        mode = 3
        performHapticFeedback(HapticFeedbackConstants.LONG_PRESS)
        host.appMenu(app, this, RectF(iconRects[downIdx]), "dock")
        invalidate()
    }

    override fun onTouchEvent(e: MotionEvent): Boolean {
        if (vt == null) vt = VelocityTracker.obtain()
        vt!!.addMovement(e)
        when (e.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                downX = e.x; downY = e.y
                downIdx = indexAt(e.x, e.y)
                mode = 0
                longFired = false
                pressedKey = if (downIdx >= 0) items[downIdx] else null
                postDelayed(longPress, ViewConfiguration.getLongPressTimeout().toLong())
                invalidate()
            }
            MotionEvent.ACTION_MOVE -> {
                val dx = e.x - downX
                val dy = e.y - downY
                when (mode) {
                    0 -> if (abs(dx) > slop || abs(dy) > slop) {
                        removeCallbacks(longPress)
                        pressedKey = null
                        mode = if (abs(dy) > abs(dx)) 2 else 1
                        invalidate()
                    }
                    3 -> if (abs(dx) > slop * 1.5f || abs(dy) > slop * 1.5f) {
                        host.dismissMenu()
                        val app = Apps[items[downIdx]]
                        if (app != null) {
                            mode = 4
                            host.drag.start(app, "dock", e.rawX, e.rawY, icon)
                        }
                    }
                    4 -> host.drag.move(e.rawX, e.rawY)
                }
                if (mode == 2) host.vDrag(dy, downX)
            }
            MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                removeCallbacks(longPress)
                vt!!.computeCurrentVelocity(1000)
                val vy = vt!!.yVelocity
                vt!!.recycle(); vt = null
                val cancel = e.actionMasked == MotionEvent.ACTION_CANCEL
                when (mode) {
                    0 -> if (!cancel && !longFired) {
                        if (downIdx >= 0) Apps[items[downIdx]]?.let { host.launch(it, this, RectF(iconRects[downIdx])) }
                        else if (Prefs.dockStats && statsR.contains(e.x, e.y)) { performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK); onStats() }
                        else if (Prefs.dockStats && wsR.contains(e.x, e.y)) { performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK); onWorkspace() }
                    }
                    2 -> host.vEnd(vy, downX)
                    4 -> host.drag.end(e.rawX, e.rawY)
                }
                pressedKey = null
                mode = 0
                invalidate()
            }
        }
        return true
    }

    /** Куди вставити іконку, якщо її кинути в точку x (локальні координати) */
    fun slotAt(x: Float): Int {
        val list = items.filter { it != hidden }
        if (list.isEmpty()) return 0
        val step = icon + gap
        val start = pill.left + pad
        return ((x - start + step / 2) / step).toInt().coerceIn(0, list.size)
    }

    fun pillOnScreen(out: RectF) {
        val loc = IntArray(2)
        getLocationOnScreen(loc)
        out.set(pill)
        out.inset(-Mg.dp(8f), -Mg.dp(14f))
        out.offset(loc[0].toFloat(), loc[1].toFloat())
    }

    fun slotRectOnScreen(i: Int, out: RectF) {
        layoutDock()
        val loc = IntArray(2)
        getLocationOnScreen(loc)
        val x = pill.left + pad + i * (icon + gap)
        out.set(x, pill.top + Mg.dp(8f), x + icon, pill.top + Mg.dp(8f) + icon)
        out.offset(loc[0].toFloat(), loc[1].toFloat())
    }

    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        Sys.onChange(inv); NotifListener.onChange(inv); Mg.onLook(inv)
    }

    override fun onDetachedFromWindow() {
        super.onDetachedFromWindow()
        Sys.offChange(inv); NotifListener.offChange(inv); Mg.offLook(inv)
    }

    private val inv: () -> Unit = { invalidate() }
}
