package os.mg.launcher

import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Canvas
import android.graphics.RectF
import android.graphics.drawable.Drawable
import android.view.HapticFeedbackConstants
import android.view.MotionEvent
import android.view.View
import android.view.animation.DecelerateInterpolator
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/** Контекстне меню в стилі mgOS: темна картка, піксельні іконки, ярлики застосунку зверху */
class MgMenu(ctx: Context) : View(ctx) {
    class Item(val icon: String, val label: String, val danger: Boolean = false, val drawable: Drawable? = null, val action: () -> Unit)

    private var title = ""
    private var items: List<Item> = emptyList()
    private var shortcuts = 0
    private val card = RectF()
    private val anchor = RectF()
    private var prog = 0f
    private var anim: ValueAnimator? = null
    private var pressed = -1
    private var below = true
    val showing get() = visibility == VISIBLE && prog > 0f

    // INVISIBLE, а не GONE: так вигляд уже має розмір, коли меню відкривають уперше
    init { visibility = INVISIBLE }

    private val rowH get() = Mg.dp(46f)
    private val headH get() = if (title.isEmpty()) 0f else Mg.dp(38f)

    /** anchorOnScreen — прямокутник іконки в координатах екрана */
    fun show(title: String, anchorOnScreen: RectF, items: List<Item>, shortcuts: Int = 0) {
        if (width == 0) { post { if (width > 0) show(title, anchorOnScreen, items, shortcuts) }; return }
        this.title = title
        this.items = items
        this.shortcuts = shortcuts
        val loc = IntArray(2)
        getLocationOnScreen(loc)
        anchor.set(anchorOnScreen)
        anchor.offset(-loc[0].toFloat(), -loc[1].toFloat())
        val w = min(Mg.dp(250f), width - Mg.dp(24f))
        val h = headH + items.size * rowH + (if (shortcuts in 1 until items.size) Mg.dp(9f) else 0f) + Mg.dp(12f)
        var left = anchor.centerX() - w / 2
        left = left.coerceIn(Mg.dp(12f), width - Mg.dp(12f) - w)
        below = anchor.bottom + Mg.dp(10f) + h < height - Mg.dp(24f)
        val top = if (below) anchor.bottom + Mg.dp(10f) else max(Mg.dp(24f), anchor.top - Mg.dp(10f) - h)
        card.set(left, top, left + w, top + h)
        pressed = -1
        visibility = VISIBLE
        anim?.cancel()
        anim = ValueAnimator.ofFloat(prog, 1f).apply {
            duration = 220
            interpolator = DecelerateInterpolator(1.8f)
            addUpdateListener { prog = it.animatedValue as Float; invalidate() }
            start()
        }
    }

    fun dismiss() {
        if (visibility != VISIBLE) return
        anim?.cancel()
        anim = ValueAnimator.ofFloat(prog, 0f).apply {
            duration = 140
            addUpdateListener { prog = it.animatedValue as Float; invalidate() }
            addListener(object : android.animation.AnimatorListenerAdapter() {
                override fun onAnimationEnd(animation: android.animation.Animator) { if (prog == 0f) visibility = INVISIBLE }
            })
            start()
        }
    }

    private fun rowTop(i: Int): Float =
        card.top + Mg.dp(6f) + headH + i * rowH + if (shortcuts in 1 until items.size && i >= shortcuts) Mg.dp(9f) else 0f

    private val rowR = RectF()

    override fun onDraw(c: Canvas) {
        if (prog <= 0f) return
        c.drawColor(Mg.argb(0.18f * prog, 0, 0, 0))
        val sc = 0.9f + 0.1f * prog
        c.save()
        c.scale(sc, sc, card.centerX(), if (below) card.top else card.bottom)
        if (prog < 0.99f) c.saveLayerAlpha(card.left - 4, card.top - 4, card.right + 4, card.bottom + 4, (prog * 255).roundToInt())
        Px.p.color = Mg.argb(0.25f, 0, 0, 0)
        c.drawRoundRect(card.left, card.top + Mg.dp(6f), card.right, card.bottom + Mg.dp(8f), Mg.dp(20f), Mg.dp(20f), Px.p)
        Px.round(c, card, Mg.dp(18f), Mg.cardBg(0.98f), Mg.cardBorder())
        if (title.isNotEmpty()) {
            Px.label(c, title.uppercase(), card.left + Mg.dp(16f), card.top + Mg.dp(30f), 10f, Mg.fg(0.55f), 0, 0.12f, Mg.mono, card.width() - Mg.dp(32f))
        }
        for (i in items.indices) {
            val it = items[i]
            val t = rowTop(i)
            val r = rowR.apply { set(card.left + Mg.dp(6f), t, card.right - Mg.dp(6f), t + rowH) }
            if (pressed == i) Px.round(c, r, Mg.dp(12f), Mg.ink(0.08f))
            val col = if (it.danger) Mg.hsl(2.0, 0.7, if (Mg.light) 0.45 else 0.66) else Mg.fg(0.92f)
            val d = it.drawable
            if (d != null) {
                val s = Mg.dp(22f).roundToInt()
                val x = (r.left + Mg.dp(22f) - s / 2).roundToInt()
                val y = (r.centerY() - s / 2).roundToInt()
                d.setBounds(x, y, x + s, y + s)
                d.draw(c)
            } else {
                Px.icon(c, it.icon, r.left + Mg.dp(22f), r.centerY(), Mg.dp(1.7f), if (it.danger) col else Mg.accentPx(0.5, 0.64))
            }
            Px.label(c, it.label, r.left + Mg.dp(44f), r.centerY() + Mg.sp(5f), 14f, col, 0, 0f, Mg.sansMedium, r.width() - Mg.dp(54f))
        }
        if (shortcuts in 1 until items.size) {
            val y = rowTop(shortcuts) - Mg.dp(5f)
            Px.rect(c, card.left + Mg.dp(16f), y, card.width() - Mg.dp(32f), Mg.dp(1f), Mg.ink(0.1f))
        }
        if (prog < 0.99f) c.restore()
        c.restore()
    }

    private fun indexAt(x: Float, y: Float): Int {
        if (!card.contains(x, y)) return -1
        for (i in items.indices) { val t = rowTop(i); if (y >= t && y < t + rowH) return i }
        return -1
    }

    override fun onTouchEvent(e: MotionEvent): Boolean {
        if (!showing) return false
        when (e.actionMasked) {
            MotionEvent.ACTION_DOWN -> { pressed = indexAt(e.x, e.y); invalidate() }
            MotionEvent.ACTION_MOVE -> { val p = indexAt(e.x, e.y); if (p != pressed) { pressed = p; invalidate() } }
            MotionEvent.ACTION_UP -> {
                val i = indexAt(e.x, e.y)
                pressed = -1
                if (i >= 0) {
                    performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK)
                    val act = items[i].action
                    dismiss()
                    act()
                } else if (!card.contains(e.x, e.y)) dismiss()
                invalidate()
            }
            MotionEvent.ACTION_CANCEL -> { pressed = -1; invalidate() }
        }
        return true
    }
}
