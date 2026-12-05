package os.mg.launcher

import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Canvas
import android.graphics.PointF
import android.graphics.RectF
import android.view.HapticFeedbackConstants
import android.view.MotionEvent
import android.view.VelocityTracker
import android.view.View
import android.view.ViewConfiguration
import android.view.animation.DecelerateInterpolator
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/** Що головний екран просить у LauncherActivity */
interface Host {
    fun launch(app: App, v: View, r: RectF)
    fun appMenu(app: App, v: View, r: RectF, source: String)
    fun dismissMenu()
    fun homeMenu(v: View, x: Float, y: Float)
    fun vDrag(dy: Float, x0: Float)
    fun vEnd(vy: Float, x0: Float)
    fun pageChanged(pageF: Float, pages: Int)
    val drag: DragController
}

/**
 * Сторінки головного екрана — як воркспейси mgOS: горизонтальне гортання, сітка іконок.
 * Свайп угору — список застосунків, униз — шторка (ліва половина) або центр керування (права).
 * Довгий дотик — меню іконки, потягнути — перенести (між сторінками й у док).
 */
class HomeGrid(ctx: Context, private val host: Host) : View(ctx) {
    val items = ArrayList<String>()
    var cols = 4
    var rows = 4
        private set
    private var cellW = 0f
    private var cellH = 0f
    private val padTop get() = Mg.dp(6f)
    val perPage get() = max(1, cols * rows)
    var extraPage = false       // під час перетягування — порожня сторінка в кінці

    val pages: Int get() = max(1, ceil(items.size / perPage.toDouble()).toInt()) + if (extraPage) 1 else 0
    private var scroll = 0f
    var page = 0
        private set
    private var snap: ValueAnimator? = null

    private val pos = HashMap<String, PointF>()       // анімовані позиції іконок
    var hidden: String? = null                         // іконка, яку зараз тягнуть

    private val slop = ViewConfiguration.get(ctx).scaledTouchSlop.toFloat()
    private val longMs = ViewConfiguration.getLongPressTimeout().toLong()

    init {
        isHapticFeedbackEnabled = true
    }

    fun setItems(list: List<String>) {
        items.clear()
        items.addAll(list)
        page = page.coerceIn(0, pages - 1)
        scroll = page * width.toFloat()
        notifyPages()
        invalidate()
    }

    fun iconSize(): Float = min(Mg.dp(56f), cellW * 0.62f)

    override fun onSizeChanged(w: Int, h: Int, ow: Int, oh: Int) {
        super.onSizeChanged(w, h, ow, oh)
        relayout()
    }

    fun relayout() {
        val w = width
        val h = height
        if (w == 0) return
        cellW = (w - Mg.dp(12f)) / cols.toFloat()
        cellH = if (Prefs.labels) Mg.dp(94f) else Mg.dp(78f)
        rows = max(1, ((h - padTop) / cellH).toInt())
        page = page.coerceIn(0, pages - 1)
        scroll = page * w.toFloat()
        notifyPages()
        invalidate()
    }

    private fun notifyPages() = host.pageChanged(if (width > 0) scroll / width else 0f, pages)

    /** Центр верху комірки i (з урахуванням сторінки) */
    private fun target(i: Int, out: PointF) {
        val pg = i / perPage
        val idx = i % perPage
        val col = idx % cols
        val row = idx / cols
        out.set(pg * width + Mg.dp(6f) + col * cellW + cellW / 2f, padTop + row * cellH + Mg.dp(6f))
    }

    private val tp = PointF()

    private var lastDrawT = Double.NaN
    // готові сторінки: під час гортання GPU просто зсуває їх, а не перемальовує десятки іконок із тінню підписів
    private val pageCache = ArrayList<NodeCache>()

    override fun onDraw(c: Canvas) {
        if (width == 0) return
        val now = Ticker.t
        val dt = if (lastDrawT.isNaN()) 1.0 / 60 else (now - lastDrawT).coerceIn(0.0, 0.1)
        lastDrawT = now
        // 1) позиції іконок (плавно їдуть після перестановки)
        var moving = false
        val first = floor(scroll / width).toInt() - 1
        for (i in items.indices) {
            val pg = i / perPage
            if (pg < first || pg > first + 2) continue
            val key = items[i]
            target(i, tp)
            val p = pos.getOrPut(key) { PointF(tp.x, tp.y) }
            if (abs(p.x - tp.x) > 0.5f || abs(p.y - tp.y) > 0.5f) {
                p.x = Ticker.approach(p.x.toDouble(), tp.x.toDouble(), 20.0, dt).toFloat()
                p.y = Ticker.approach(p.y.toDouble(), tp.y.toDouble(), 20.0, dt).toFloat()
                moving = true
            } else p.set(tp)
        }
        // 2) видимі сторінки: одна, або дві під час гортання
        c.save()
        c.translate(-scroll, 0f)
        val p0 = floor(scroll / width).toInt()
        val live = moving || hidden != null
        val dots = NotifListener.pkgs
        for (pg in p0..p0 + 1) {
            if (pg < 0 || pg >= pages) continue
            if (pg == p0 + 1 && scroll <= p0 * width.toFloat()) continue
            if (live) { drawPage(c, pg, dots); continue }
            while (pageCache.size <= pg) pageCache += NodeCache("home-page")
            pageCache[pg].draw(c, pg * width.toFloat(), 0f, (pg + 1) * width.toFloat(), height.toFloat(), pageKey(pg, dots)) { drawPage(it, pg, dots) }
        }
        c.restore()
        if (moving) postInvalidateOnAnimation()
    }

    /** Від чого залежить картинка сторінки: набір іконок, крапки, натиснута, розміри, тема, готовність іконок */
    private fun pageKey(pg: Int, dots: Set<String>): Long {
        var h = pg.toLong()
        h = h * 31 + width; h = h * 31 + height
        h = h * 31 + java.lang.Float.floatToIntBits(cellW); h = h * 31 + java.lang.Float.floatToIntBits(cellH)
        h = h * 31 + (if (Prefs.labels) 1 else 0)
        h = h * 31 + Apps.iconGen
        h = h * 31 + System.identityHashCode(Apps.list)
        h = h * 31 + NodeCache.style()
        val end = min(items.size, (pg + 1) * perPage)
        for (i in pg * perPage until end) {
            val key = items[i]
            h = h * 31 + key.hashCode()
            val a = Apps[key]
            h = h * 31 + (if (a != null && a.pkg in dots) 1 else 0) + (if (key == pressedKey) 2 else 0)
        }
        return h
    }

    private fun drawPage(c: Canvas, pg: Int, dots: Set<String>) {
        val size = iconSize()
        val end = min(items.size, (pg + 1) * perPage)
        for (i in pg * perPage until end) {
            val key = items[i]
            if (key == hidden) continue
            val app = Apps[key] ?: continue
            val p = pos[key] ?: continue
            val sc = if (key == pressedKey) 0.9f else 1f
            Icons.draw(c, this, app, p.x, p.y + (cellH - size - (if (Prefs.labels) Mg.dp(22f) else 0f)) / 2f - Mg.dp(4f), size,
                Prefs.labels, app.pkg in dots, sc, 1f, cellW - Mg.dp(6f))
        }
    }

    private fun iconRect(i: Int, out: RectF) {
        val size = iconSize()
        target(i, tp)
        val top = tp.y + (cellH - size - (if (Prefs.labels) Mg.dp(22f) else 0f)) / 2f - Mg.dp(4f)
        out.set(tp.x - size / 2 - scroll, top, tp.x + size / 2 - scroll, top + size)
    }

    /** Індекс іконки під точкою (у координатах в'юшки) або -1 */
    private fun indexAt(x: Float, y: Float): Int {
        val r = RectF()
        for (i in items.indices) {
            if (i / perPage != page) continue
            iconRect(i, r)
            r.inset(-Mg.dp(10f), -Mg.dp(8f))
            r.bottom += if (Prefs.labels) Mg.dp(18f) else 0f
            if (r.contains(x, y)) return i
        }
        return -1
    }

    // ---------------- гортання ----------------
    fun goTo(p: Int, animate: Boolean = true) {
        val target = p.coerceIn(0, pages - 1)
        page = target
        snap?.cancel()
        val to = target * width.toFloat()
        if (!animate || width == 0) { scroll = to; notifyPages(); invalidate(); return }
        snap = ValueAnimator.ofFloat(scroll, to).apply {
            duration = 320
            interpolator = DecelerateInterpolator(2f)
            addUpdateListener { scroll = it.animatedValue as Float; notifyPages(); invalidate() }
            start()
        }
    }

    // ---------------- дотики ----------------
    private var downX = 0f
    private var downY = 0f
    private var lastX = 0f
    private var mode = 0           // 0 — ще не ясно, 1 — гортання, 2 — вертикальний свайп, 3 — меню (довгий дотик), 4 — тягнемо
    private var downIdx = -1
    private var pressedKey: String? = null
    private var vt: VelocityTracker? = null
    private var scroll0 = 0f
    private var longFired = false

    private val longPress = Runnable {
        if (mode != 0) return@Runnable
        longFired = true
        performHapticFeedback(HapticFeedbackConstants.LONG_PRESS)
        pressedKey = null
        if (downIdx >= 0) {
            val app = Apps[items[downIdx]] ?: return@Runnable
            val r = RectF()
            iconRect(downIdx, r)
            mode = 3
            host.appMenu(app, this, r, "home")
        } else {
            mode = 3
            host.homeMenu(this, downX, downY)
        }
        invalidate()
    }

    override fun onTouchEvent(e: MotionEvent): Boolean {
        if (vt == null) vt = VelocityTracker.obtain()
        vt!!.addMovement(e)
        when (e.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                snap?.cancel()
                downX = e.x; downY = e.y; lastX = e.x
                scroll0 = scroll
                mode = 0
                longFired = false
                downIdx = indexAt(e.x, e.y)
                pressedKey = if (downIdx >= 0) items[downIdx] else null
                postDelayed(longPress, longMs)
                invalidate()
            }
            MotionEvent.ACTION_MOVE -> {
                val dx = e.x - downX
                val dy = e.y - downY
                when (mode) {
                    0 -> if (abs(dx) > slop || abs(dy) > slop) {
                        removeCallbacks(longPress)
                        pressedKey = null
                        mode = if (abs(dx) > abs(dy)) 1 else 2
                        invalidate()
                    }
                    3 -> if (downIdx >= 0 && (abs(dx) > slop * 1.5f || abs(dy) > slop * 1.5f)) {
                        // з меню — у перетягування
                        host.dismissMenu()
                        val app = Apps[items[downIdx]]
                        if (app != null) {
                            mode = 4
                            host.drag.start(app, "home", e.rawX, e.rawY, iconSize())
                        }
                    }
                    4 -> host.drag.move(e.rawX, e.rawY)
                }
                if (mode == 1) {
                    var s = scroll0 - dx
                    val maxS = (pages - 1) * width.toFloat()
                    if (s < 0) s *= 0.35f
                    if (s > maxS) s = maxS + (s - maxS) * 0.35f
                    scroll = s
                    notifyPages()
                    invalidate()
                } else if (mode == 2) host.vDrag(dy, downX)
            }
            MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                removeCallbacks(longPress)
                val cancel = e.actionMasked == MotionEvent.ACTION_CANCEL
                vt!!.computeCurrentVelocity(1000)
                val vx = vt!!.xVelocity
                val vy = vt!!.yVelocity
                vt!!.recycle(); vt = null
                when (mode) {
                    0 -> if (!cancel && !longFired && downIdx >= 0) {
                        val app = Apps[items[downIdx]]
                        if (app != null) {
                            val r = RectF()
                            iconRect(downIdx, r)
                            host.launch(app, this, r)
                        }
                    }
                    1 -> {
                        val cur = scroll / width
                        var p = cur.roundToInt()
                        if (vx < -600) p = ceil(cur.toDouble()).toInt()
                        else if (vx > 600) p = cur.toInt()
                        goTo(p)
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

    // ---------------- приймання перетягування ----------------
    private var edgeSince = 0L
    private var edgeDir = 0

    /** Тягнемо над сіткою: локальні координати. Повертає індекс вставки. */
    fun dragOver(key: String, x: Float, y: Float): Int {
        // край екрана — перегорнути сторінку
        val dir = if (x < Mg.dp(22f)) -1 else if (x > width - Mg.dp(22f)) 1 else 0
        val now = System.currentTimeMillis()
        if (dir != edgeDir) { edgeDir = dir; edgeSince = now }
        else if (dir != 0 && now - edgeSince > 550) {
            edgeSince = now
            val np = (page + dir).coerceIn(0, pages - 1)
            if (np != page) { goTo(np); performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK) }
        }
        val col = ((x - Mg.dp(6f)) / cellW).toInt().coerceIn(0, cols - 1)
        val row = ((y - padTop) / cellH).toInt().coerceIn(0, rows - 1)
        var idx = page * perPage + row * cols + col
        val cur = items.indexOf(key)
        val maxIdx = if (cur >= 0) items.size - 1 else items.size
        idx = idx.coerceIn(0, maxIdx)
        if (cur != idx) {
            if (cur >= 0) items.removeAt(cur)
            items.add(idx.coerceAtMost(items.size), key)
            if (cur < 0) {   // нова іконка з'являється одразу під пальцем
                target(items.indexOf(key), tp)
                pos[key] = PointF(tp.x, tp.y)
            }
            notifyPages()
            invalidate()
        }
        return idx
    }

    fun dragLeave(key: String, keep: Boolean) {
        edgeDir = 0
        if (!keep) { items.remove(key); notifyPages(); invalidate() }
    }

    fun slotRectOnScreen(key: String, out: RectF): Boolean {
        val i = items.indexOf(key)
        if (i < 0) return false
        iconRect(i, out)
        val loc = IntArray(2)
        getLocationOnScreen(loc)
        out.offset(loc[0].toFloat(), loc[1].toFloat())
        return true
    }

    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        NotifListener.onChange(inv)
    }

    override fun onDetachedFromWindow() {
        super.onDetachedFromWindow()
        NotifListener.offChange(inv)
    }

    private val inv: () -> Unit = { invalidate() }
}
