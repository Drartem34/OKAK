package os.mg.launcher

import android.content.Context
import android.content.Intent
import android.graphics.Canvas
import android.graphics.RectF
import android.net.Uri
import android.text.Editable
import android.text.InputType
import android.text.TextWatcher
import android.view.Gravity
import android.view.HapticFeedbackConstants
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.VelocityTracker
import android.view.View
import android.view.ViewConfiguration
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.OverScroller
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * Список застосунків (як runner_osd mgOS): піксельна шапка, пошук з калькулятором і пошуком в інтернеті,
 * сітка за алфавітом. Свайп униз зверху списку — закрити.
 */
class Drawer(ctx: Context, private val host: Host) : FrameLayout(ctx) {
    var insetTop = 0
    var insetBottom = 0
    var onPull: (Float) -> Unit = {}          // тягнемо вниз, щоб закрити
    var onPullEnd: (Float) -> Unit = {}
    var onClose: () -> Unit = {}

    private val waves = PixelWaves()
    val search = EditText(ctx)
    val grid = DrawerGrid(ctx)
    private var query = ""

    init {
        setWillNotDraw(false)
        search.apply {
            background = null
            hint = "Пошук застосунків, обчислення, інтернет"
            setHintTextColor(Mg.fg(0.4f))
            setTextColor(Mg.fg(0.95f))
            textSize = 15f
            typeface = Mg.sans
            isSingleLine = true
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS
            imeOptions = EditorInfo.IME_ACTION_GO
            gravity = Gravity.CENTER_VERTICAL
            setPadding(Mg.dp(40).toInt(), 0, Mg.dp(14).toInt(), 0)
            addTextChangedListener(object : TextWatcher {
                override fun beforeTextChanged(s: CharSequence?, a: Int, b: Int, c: Int) {}
                override fun onTextChanged(s: CharSequence?, a: Int, b: Int, c: Int) {}
                override fun afterTextChanged(s: Editable?) { query = s?.toString() ?: ""; grid.filter(query) }
            })
            setOnEditorActionListener { _, id, ev ->
                if (id == EditorInfo.IME_ACTION_GO || ev?.keyCode == KeyEvent.KEYCODE_ENTER) { grid.activateFirst(); true } else false
            }
        }
        addView(search)
        addView(grid)
    }

    fun refreshColors() {
        search.setHintTextColor(Mg.fg(0.4f))
        search.setTextColor(Mg.fg(0.95f))
        grid.filter(query)
        invalidate()
    }

    private val headerH get() = Mg.dp(62f)
    private val searchR = RectF()

    override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) {
        val w = r - l
        val h = b - t
        val top = insetTop + headerH.toInt()
        val sx = Mg.dp(16).toInt()
        search.layout(sx, top, w - sx, top + Mg.dp(46).toInt())
        searchR.set(sx.toFloat(), top.toFloat(), (w - sx).toFloat(), top + Mg.dp(46f))
        val gt = top + Mg.dp(56).toInt()
        grid.layout(0, gt, w, h)
        grid.bottomPad = insetBottom
    }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        super.onMeasure(widthMeasureSpec, heightMeasureSpec)
        val w = MeasureSpec.getSize(widthMeasureSpec)
        val h = MeasureSpec.getSize(heightMeasureSpec)
        search.measure(MeasureSpec.makeMeasureSpec(w - Mg.dp(32).toInt(), MeasureSpec.EXACTLY), MeasureSpec.makeMeasureSpec(Mg.dp(46).toInt(), MeasureSpec.EXACTLY))
        grid.measure(MeasureSpec.makeMeasureSpec(w, MeasureSpec.EXACTLY), MeasureSpec.makeMeasureSpec(max(0, h - insetTop - Mg.dp(118).toInt()), MeasureSpec.EXACTLY))
    }

    // шапка анімується щокадру — прямокутники заготовлені, щоб не смітити в пам'ять
    private val bgR = RectF()
    private val hdrR = RectF()
    private val handleR = RectF()

    override fun onDraw(c: Canvas) {
        val w = width.toFloat()
        val r = bgR
        r.set(0f, 0f, w, height + Mg.dp(40f))
        Px.round(c, r, Mg.dp(28f), Mg.cardBg(if (android.os.Build.VERSION.SDK_INT >= 31) 0.94f else 0.985f), Mg.cardBorder())
        // піксельна шапка
        waves.syncAccent()
        waves.style = Prefs.headerStyle
        waves.cellPx = Mg.dp(5f).roundToInt().toFloat()
        waves.t = Ticker.t
        waves.fadeFrom = 0.35
        c.save()
        hdrR.set(0f, 0f, w, insetTop + headerH + Mg.dp(30f))
        c.clipPath(Px.roundPath(hdrR, Mg.dp(28f)))
        waves.draw(c, w.roundToInt(), (insetTop + headerH + Mg.dp(30f)).roundToInt())
        c.restore()
        val ty = insetTop + Mg.dp(38f)
        Px.label(c, "ЗАСТОСУНКИ", Mg.dp(20f), ty, 13f, Mg.fg(0.97f), 0, 0.14f)
        val n = Apps.list.size.toString()
        Px.text(c, n, w - Mg.dp(20f), ty - Mg.dp(14f), Mg.dp(2f), 1, true, Mg.fg(1f), 0.92f)
        // плашка пошуку
        Px.round(c, searchR, Mg.dp(14f), Mg.cardBg(0.88f))   // щоб пікселі шапки не лізли під текст
        Px.round(c, searchR, Mg.dp(14f), Mg.ink(0.07f), Mg.ink(0.08f))
        Px.icon(c, "search", searchR.left + Mg.dp(20f), searchR.centerY(), Mg.dp(1.7f), Mg.accentPx(0.5, 0.64))
        // «ручка» зверху
        handleR.set(w / 2 - Mg.dp(18f), Mg.dp(8f), w / 2 + Mg.dp(18f), Mg.dp(12f))
        Px.round(c, handleR, Mg.dp(2f), Mg.ink(0.25f))
    }

    override fun onAttachedToWindow() { super.onAttachedToWindow(); Ticker.add(this) }
    override fun onDetachedFromWindow() { super.onDetachedFromWindow(); Ticker.remove(this) }

    fun reset() {
        search.setText("")
        search.clearFocus()
        hideKeyboard()
        grid.scrollToTop()
    }

    fun hideKeyboard() {
        context.getSystemService(InputMethodManager::class.java).hideSoftInputFromWindow(windowToken, 0)
    }

    /** Сітка застосунків + рядки «обчислити» / «шукати в інтернеті» */
    inner class DrawerGrid(ctx: Context) : View(ctx) {
        var bottomPad = 0
        private var shown: List<App> = emptyList()
        private var calc: String? = null
        private var web: String? = null
        private val scroller = OverScroller(ctx)
        private var sy = 0f
        private val rowH get() = Mg.dp(96f)
        private val actH get() = Mg.dp(46f)
        private val cols get() = Prefs.cols
        private var cellW = 0f
        private val slop = ViewConfiguration.get(ctx).scaledTouchSlop.toFloat()

        fun filter(q: String) {
            val s = q.trim().lowercase()
            shown = if (s.isEmpty()) Apps.list else {
                val all = Apps.list.filter { it.label.lowercase().contains(s) || it.pkg.lowercase().contains(s) }
                all.sortedBy { if (it.label.lowercase().startsWith(s)) 0 else 1 }
            }
            calc = Calc.eval(q)
            web = if (s.isNotEmpty()) q.trim() else null
            sy = 0f
            invalidate()
        }

        private fun actions(): Int = (if (calc != null) 1 else 0) + (if (web != null) 1 else 0)
        private fun contentH(): Float = actions() * (actH + Mg.dp(8f)) + ceil(shown.size / cols.toDouble()).toFloat() * rowH + Mg.dp(12f) + bottomPad
        private fun maxScroll() = max(0f, contentH() - height)

        fun scrollToTop() { scroller.forceFinished(true); sy = 0f; invalidate() }

        fun activateFirst() {
            val a = shown.firstOrNull()
            if (a != null) host.launch(a, this, RectF(0f, 0f, 1f, 1f))
            else web?.let { openWeb(it) }
        }

        private fun openWeb(q: String) {
            val i = Intent(Intent.ACTION_WEB_SEARCH).putExtra("query", q).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            try { context.startActivity(i) } catch (_: Exception) {
                try { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://www.google.com/search?q=" + Uri.encode(q))).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) } catch (_: Exception) {}
            }
            onClose()
        }

        private fun actRect(i: Int, out: RectF) {
            val y = Mg.dp(4f) + i * (actH + Mg.dp(8f)) - sy
            out.set(Mg.dp(16f), y, width - Mg.dp(16f), y + actH)
        }

        private fun iconTop(i: Int): Float = actions() * (actH + Mg.dp(8f)) + (i / cols) * rowH + Mg.dp(10f) - sy
        private fun iconCx(i: Int): Float = Mg.dp(6f) + (i % cols) * cellW + cellW / 2
        private fun iconSize() = min(Mg.dp(54f), cellW * 0.6f)

        private val tmpR = RectF()
        private val rowCache = object : LinkedHashMap<Int, NodeCache>(32, 0.75f, true) {
            override fun removeEldestEntry(e: MutableMap.MutableEntry<Int, NodeCache>): Boolean =
                (size > 24).also { if (it) e.value.drop() }
        }

        override fun onDraw(c: Canvas) {
            if (scroller.computeScrollOffset()) { sy = scroller.currY.toFloat(); postInvalidateOnAnimation() }
            cellW = (width - Mg.dp(12f)) / cols.toFloat()
            val size = iconSize()
            val r = tmpR
            var ai = 0
            // сітка не залазить на шапку й поле пошуку
            c.clipRect(0f, 0f, width.toFloat(), height.toFloat())
            calc?.let {
                actRect(ai++, r)
                Px.button(c, r, Px.PRIMARY, pressed == -2, 1.0)
                Px.icon(c, "calc", r.left + Mg.dp(20f), r.centerY(), Mg.dp(1.7f), Mg.argb(1f, 255, 255, 255))
                Px.label(c, "= $it", r.left + Mg.dp(38f), r.centerY() + Mg.sp(4.5f), 14f, Mg.argb(1f, 255, 255, 255), 0, 0.02f, Mg.monoBold, r.width() - Mg.dp(110f))
                Px.label(c, "КОПІЮВАТИ", r.right - Mg.dp(16f), r.centerY() + Mg.sp(3.5f), 9f, Mg.argb(0.8f, 255, 255, 255), 1, 0.12f)
            }
            web?.let {
                actRect(ai++, r)
                Px.button(c, r, Px.NEUTRAL, pressed == -3, 1.0)
                Px.icon(c, "globe", r.left + Mg.dp(20f), r.centerY(), Mg.dp(1.8f), Mg.accentPx(0.5, 0.64))
                Px.label(c, "Шукати «$it»", r.left + Mg.dp(38f), r.centerY() + Mg.sp(4.5f), 13.5f, Mg.fg(0.92f), 0, 0f, Mg.sansMedium, r.width() - Mg.dp(60f))
            }
            val dots = NotifListener.pkgs
            val firstRow = max(0, ((sy - actions() * (actH + Mg.dp(8f))) / rowH).toInt() - 1)
            val lastRow = firstRow + (height / rowH).toInt() + 3
            val pad = Mg.dp(10f)
            for (row in firstRow..lastRow) {
                val i0 = row * cols
                if (i0 >= shown.size) break
                val i1 = min(shown.size, i0 + cols)
                val top = iconTop(i0)
                if (top > height || top + rowH < 0) continue
                // іконки, що доїжджають до верхнього краю, плавно гаснуть, а не обрізаються «ножем»
                val fade = ((top + size) / (size + pad)).coerceIn(0f, 1f)
                if (fade <= 0f) continue
                if (fade < 1f) {
                    for (i in i0 until i1) {
                        val a = shown[i]
                        Icons.draw(c, this, a, iconCx(i), top, size, true, a.pkg in dots, if (pressed == i) 0.9f else 1f, fade, cellW - Mg.dp(6f))
                    }
                    continue
                }
                // повний рядок — з кешу: прокрутка лише зсуває готовий запис
                var key = (row.toLong() * 31 + width) * 31 + java.lang.Float.floatToIntBits(size)
                key = key * 31 + Apps.iconGen
                key = key * 31 + NodeCache.style()
                for (i in i0 until i1) {
                    val a = shown[i]
                    key = key * 31 + a.key.hashCode()
                    key = key * 31 + (if (a.pkg in dots) 1 else 0) + (if (pressed == i) 2 else 0)
                }
                rowCache.getOrPut(row) { NodeCache("drawer-row") }.drawAt(c, 0f, top - pad, width, (rowH + 1).toInt(), key) { rc ->
                    for (i in i0 until i1) {
                        val a = shown[i]
                        Icons.draw(rc, this, a, iconCx(i), pad, size, true, a.pkg in dots, if (pressed == i) 0.9f else 1f, 1f, cellW - Mg.dp(6f))
                    }
                }
            }
            if (shown.isEmpty() && calc == null) {
                Px.label(c, "НІЧОГО НЕ ЗНАЙДЕНО", width / 2f, Mg.dp(120f), 10f, Mg.fg(0.45f), 2, 0.12f)
            }
        }

        private fun hit(x: Float, y: Float): Int {
            val r = RectF()
            var ai = 0
            if (calc != null) { actRect(ai++, r); if (r.contains(x, y)) return -2 }
            if (web != null) { actRect(ai++, r); if (r.contains(x, y)) return -3 }
            if (y < actions() * (actH + Mg.dp(8f)) - sy) return -1
            val size = iconSize()
            for (i in shown.indices) {
                val top = iconTop(i)
                if (top > height) break
                val cx = iconCx(i)
                if (x >= cx - cellW / 2 && x <= cx + cellW / 2 && y >= top - Mg.dp(6f) && y <= top + size + Mg.dp(22f)) return i
            }
            return -1
        }

        private fun iconRect(i: Int): RectF {
            val s = iconSize()
            val cx = iconCx(i)
            val t = iconTop(i)
            return RectF(cx - s / 2, t, cx + s / 2, t + s)
        }

        // ---- дотики ----
        private var pressed = -1
        private var downX = 0f
        private var downY = 0f
        private var lastY = 0f
        private var mode = 0     // 1 — прокрутка, 2 — тягнемо панель униз, 3 — меню, 4 — перетягування
        private var vt: VelocityTracker? = null
        private var longFired = false

        private val longPress = Runnable {
            if (mode != 0 || pressed < 0) return@Runnable
            val a = shown.getOrNull(pressed) ?: return@Runnable
            longFired = true
            mode = 3
            performHapticFeedback(HapticFeedbackConstants.LONG_PRESS)
            host.appMenu(a, this, iconRect(pressed), "drawer")
            pressed = -1
            invalidate()
        }

        override fun onTouchEvent(e: MotionEvent): Boolean {
            if (vt == null) vt = VelocityTracker.obtain()
            vt!!.addMovement(e)
            when (e.actionMasked) {
                MotionEvent.ACTION_DOWN -> {
                    scroller.forceFinished(true)
                    downX = e.x; downY = e.y; lastY = e.y
                    mode = 0
                    longFired = false
                    pressed = hit(e.x, e.y)
                    if (pressed >= 0) postDelayed(longPress, ViewConfiguration.getLongPressTimeout().toLong())
                    invalidate()
                }
                MotionEvent.ACTION_MOVE -> {
                    val dx = e.x - downX
                    val dy = e.y - downY
                    if (mode == 0 && (abs(dx) > slop || abs(dy) > slop)) {
                        removeCallbacks(longPress)
                        mode = if (dy > 0 && sy <= 0f && abs(dy) > abs(dx)) 2 else 1
                        pressed = -1
                        invalidate()
                    } else if (mode == 3 && (abs(dx) > slop * 1.5f || abs(dy) > slop * 1.5f)) {
                        host.dismissMenu()
                        val idx = hitIndexAtDown()
                        val a = shown.getOrNull(idx)
                        if (a != null) { mode = 4; host.drag.start(a, "drawer", e.rawX, e.rawY, iconSize()) }
                    }
                    when (mode) {
                        1 -> { sy = (sy - (e.y - lastY)).coerceIn(0f, maxScroll()); invalidate() }
                        2 -> onPull(max(0f, dy))
                        4 -> host.drag.move(e.rawX, e.rawY)
                    }
                    lastY = e.y
                }
                MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                    removeCallbacks(longPress)
                    vt!!.computeCurrentVelocity(1000)
                    val vy = vt!!.yVelocity
                    vt!!.recycle(); vt = null
                    val cancel = e.actionMasked == MotionEvent.ACTION_CANCEL
                    when (mode) {
                        0 -> if (!cancel && !longFired) when (val p = pressed) {
                            -2 -> { Calc.copy(context, calc ?: ""); performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK) }
                            -3 -> web?.let { openWeb(it) }
                            else -> if (p >= 0) shown.getOrNull(p)?.let { host.launch(it, this, iconRect(p)) }
                        }
                        1 -> { scroller.fling(0, sy.roundToInt(), 0, -vy.roundToInt(), 0, 0, 0, maxScroll().roundToInt()); postInvalidateOnAnimation() }
                        2 -> onPullEnd(vy)
                        4 -> host.drag.end(e.rawX, e.rawY)
                    }
                    pressed = -1
                    mode = 0
                    invalidate()
                }
            }
            return true
        }

        private var downIdx = -1
        private fun hitIndexAtDown(): Int { if (downIdx < 0) downIdx = hit(downX, downY); val r = downIdx; downIdx = -1; return r }
    }
}
