package os.mg.launcher

import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Canvas
import android.graphics.RectF
import android.view.HapticFeedbackConstants
import android.view.View
import android.view.animation.DecelerateInterpolator
import android.widget.Toast

/** Шар над усім: іконка, що «пливе» під пальцем */
class DragLayer(ctx: Context) : View(ctx) {
    var app: App? = null
    var fx = 0f
    var fy = 0f
    var size = 0f
    var scale = 1f
    var over = false        // над доком
    private val loc = IntArray(2)

    override fun onDraw(c: Canvas) {
        val a = app ?: return
        getLocationOnScreen(loc)
        val cx = fx - loc[0]
        val cy = fy - loc[1]
        val s = size * scale
        Px.p.color = Mg.argb(0.28f, 0, 0, 0)
        c.drawRoundRect(cx - s / 2 + Mg.dp(2f), cy - s / 2 + Mg.dp(6f), cx + s / 2 + Mg.dp(2f), cy + s / 2 + Mg.dp(6f), s * 0.28f, s * 0.28f, Px.p)
        Icons.draw(c, this, a, cx, cy - s / 2, s, false, false)
        if (over) {
            Px.p.color = Mg.accentA(0.9f)
            c.drawCircle(cx + s / 2 - Mg.dp(2f), cy - s / 2 + Mg.dp(2f), Mg.dp(7f), Px.p)
            Px.icon(c, "plus", cx + s / 2 - Mg.dp(2f), cy - s / 2 + Mg.dp(2f), Mg.dp(1.6f), Mg.argb(1f, 255, 255, 255))
        }
    }
}

/**
 * Перетягування іконок: з головного екрана, доку або списку застосунків —
 * на будь-яку сторінку (утримання біля краю гортає) чи в док.
 */
class DragController(private val ctx: Context, private val grid: () -> HomeGrid, private val dock: () -> Dock,
                     private val layer: () -> DragLayer, private val onStart: (String) -> Unit, private val save: () -> Unit) {
    var active = false
        private set
    private var app: App? = null
    private var source = ""
    private var inDockOrig = -1
    private var overDock = false
    private val dockR = RectF()
    private val gridLoc = IntArray(2)

    fun start(a: App, src: String, rx: Float, ry: Float, size: Float) {
        active = true
        app = a
        source = src
        overDock = false
        val l = layer()
        l.app = a; l.fx = rx; l.fy = ry; l.size = size; l.scale = 1f; l.over = false
        l.visibility = View.VISIBLE
        ValueAnimator.ofFloat(1f, 1.12f).apply {
            duration = 160
            addUpdateListener { l.scale = it.animatedValue as Float; l.invalidate() }
            start()
        }
        l.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS)
        val g = grid()
        val d = dock()
        inDockOrig = d.items.indexOf(a.key)
        if (src == "dock") d.hidden = a.key
        g.extraPage = true
        if (a.key in g.items) g.hidden = a.key
        onStart(src)
        move(rx, ry)
    }

    fun move(rx: Float, ry: Float) {
        if (!active) return
        val a = app ?: return
        val l = layer()
        l.fx = rx; l.fy = ry
        val d = dock()
        val g = grid()
        d.pillOnScreen(dockR)
        val nowOver = dockR.contains(rx, ry)
        if (nowOver != overDock) {
            overDock = nowOver
            l.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK)
        }
        l.over = overDock && a.key !in d.items
        if (overDock) {
            if (source != "home") g.dragLeave(a.key, false) else g.dragLeave(a.key, true)
            val loc = IntArray(2)
            d.getLocationOnScreen(loc)
            d.dropIndex = d.slotAt(rx - loc[0])
        } else {
            d.dropIndex = -1
            g.getLocationOnScreen(gridLoc)
            val lx = rx - gridLoc[0]
            val ly = ry - gridLoc[1]
            if (ly >= 0 && ly <= g.height) {
                g.hidden = a.key
                g.dragOver(a.key, lx, ly)
            }
        }
        l.invalidate()
    }

    fun end(rx: Float, ry: Float) {
        if (!active) return
        move(rx, ry)
        val a = app!!
        val d = dock()
        val g = grid()
        if (overDock) {
            val idx = d.dropIndex
            d.items.remove(a.key)
            if (d.items.size >= d.maxItems) {
                Toast.makeText(ctx, "Док заповнений (максимум ${d.maxItems})", Toast.LENGTH_SHORT).show()
                if (source == "dock" && inDockOrig >= 0) d.items.add(inDockOrig.coerceAtMost(d.items.size), a.key)
                else if (source == "home" && a.key !in g.items) g.items.add(a.key)
            } else {
                d.items.add(idx.coerceIn(0, d.items.size), a.key)
                g.items.remove(a.key)
            }
        } else {
            if (a.key in g.items) d.items.remove(a.key)
            else if (source == "dock" && inDockOrig >= 0 && a.key !in d.items) d.items.add(inDockOrig.coerceAtMost(d.items.size), a.key)
        }
        finish()
    }

    private fun finish() {
        val d = dock()
        val g = grid()
        d.dropIndex = -1
        d.hidden = null
        g.hidden = null
        g.extraPage = false
        g.setItems(g.items.toList())
        save()
        val l = layer()
        ValueAnimator.ofFloat(l.scale, 0.6f).apply {
            duration = 140
            interpolator = DecelerateInterpolator()
            addUpdateListener { l.scale = it.animatedValue as Float; l.alpha = 1f - it.animatedFraction; l.invalidate() }
            addListener(object : android.animation.AnimatorListenerAdapter() {
                override fun onAnimationEnd(animation: android.animation.Animator) {
                    l.app = null; l.visibility = View.GONE; l.alpha = 1f
                }
            })
            start()
        }
        d.invalidate()
        active = false
        app = null
    }
}
