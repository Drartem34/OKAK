package os.mg.launcher

import android.content.Context
import android.graphics.Canvas
import android.graphics.RectF
import android.view.HapticFeedbackConstants
import android.view.MotionEvent
import android.view.View
import kotlin.math.min
import kotlin.math.roundToInt

/** Вікно «Все готово до роботи» (як welcome у mgOS) — один раз після встановлення */
class Welcome(ctx: Context) : View(ctx) {
    var onDefault: () -> Unit = {}
    var onAccess: () -> Unit = {}
    var onDone: () -> Unit = {}

    private val waves = PixelWaves()
    private val card = RectF()
    private val b1 = RectF()
    private val b2 = RectF()
    private val b3 = RectF()
    private var pressed = 0

    override fun onAttachedToWindow() { super.onAttachedToWindow(); Ticker.add(this) }
    override fun onDetachedFromWindow() { super.onDetachedFromWindow(); Ticker.remove(this) }

    override fun onDraw(c: Canvas) {
        c.drawColor(Mg.argb(0.45f, 0, 0, 0))
        val w = min(width - Mg.dp(32f), Mg.dp(420f))
        val h = Mg.dp(392f)
        card.set((width - w) / 2, (height - h) / 2, (width + w) / 2, (height + h) / 2)
        Px.round(c, card, Mg.dp(26f), Mg.cardBg(0.98f), Mg.cardBorder())
        c.save()
        c.clipPath(Px.roundPath(card, Mg.dp(26f)))
        c.translate(card.left, card.top)
        waves.syncAccent(); waves.t = Ticker.t; waves.cellPx = Mg.dp(5f).roundToInt().toFloat(); waves.fadeFrom = 0.55
        waves.draw(c, w.roundToInt(), Mg.dp(134f).roundToInt())
        c.restore()
        val white = Mg.fg(1f)
        Px.text(c, "6.5", card.right - Mg.dp(22f), card.top + Mg.dp(24f), Mg.dp(2f), 1, true, white, 0.9f)
        Px.label(c, "MEGUMIN OS", card.left + Mg.dp(22f), card.top + Mg.dp(36f), 10f, Mg.fg(0.7f), 0, 0.2f)
        Px.label(c, "Все готово", card.left + Mg.dp(22f), card.top + Mg.dp(80f), 26f, white, 0, -0.01f, Mg.sansBold)
        Px.label(c, "до роботи", card.left + Mg.dp(22f), card.top + Mg.dp(110f), 26f, white, 0, -0.01f, Mg.sansBold)
        Px.label(c, "Лаунчер у стилі mgOS: блок годинника, док, центр", card.left + Mg.dp(22f), card.top + Mg.dp(150f), 12.5f, Mg.fg(0.65f), 0, 0f, Mg.sans, w - Mg.dp(44f))
        Px.label(c, "керування й піксельні хвилі в кольорі шпалер.", card.left + Mg.dp(22f), card.top + Mg.dp(168f), 12.5f, Mg.fg(0.65f), 0, 0f, Mg.sans, w - Mg.dp(44f))

        val bx = card.left + Mg.dp(20f)
        val bw = w - Mg.dp(40f)
        b1.set(bx, card.top + Mg.dp(196f), bx + bw, card.top + Mg.dp(242f))
        b2.set(bx, b1.bottom + Mg.dp(10f), bx + bw, b1.bottom + Mg.dp(56f))
        b3.set(bx, b2.bottom + Mg.dp(10f), bx + bw, b2.bottom + Mg.dp(56f))
        val t = Ticker.t
        val isDef = (context as? LauncherActivity)?.isDefaultHome() == true
        val hasAccess = NotifListener.granted(context)
        Px.button(c, b1, if (isDef) Px.NEUTRAL else Px.PRIMARY, pressed == 1, 1.0, t)
        Px.button(c, b2, if (hasAccess || !isDef) Px.NEUTRAL else Px.PRIMARY, pressed == 2, 1.0, t)
        Px.button(c, b3, if (isDef && hasAccess) Px.PRIMARY else Px.NEUTRAL, pressed == 3, 1.0, t)
        fun lbl(r: RectF, icon: String, s: String, primary: Boolean) {
            val col = if (primary) Mg.argb(1f, 255, 255, 255) else Mg.fg(0.92f)
            Px.icon(c, icon, r.left + Mg.dp(22f), r.centerY(), Mg.dp(1.7f), col)
            Px.label(c, s, r.left + Mg.dp(42f), r.centerY() + Mg.sp(4f), 11f, col, 0, 0.08f, Mg.mono, r.width() - Mg.dp(52f))
        }
        lbl(b1, if (isDef) "check" else "home", if (isDef) "ЛАУНЧЕР ЗА ЗАМОВЧУВАННЯМ" else "ЗРОБИТИ ГОЛОВНИМ ЕКРАНОМ", !isDef)
        lbl(b2, if (hasAccess) "check" else "note", if (hasAccess) "МУЗИКА Й СПОВІЩЕННЯ — Є" else "ДОСТУП ДО МУЗИКИ Й СПОВІЩЕНЬ", !hasAccess && isDef)
        lbl(b3, "play", "ПОЧАТИ", isDef && hasAccess)
    }

    override fun onTouchEvent(e: MotionEvent): Boolean {
        val hit = when { b1.contains(e.x, e.y) -> 1; b2.contains(e.x, e.y) -> 2; b3.contains(e.x, e.y) -> 3; else -> 0 }
        when (e.actionMasked) {
            MotionEvent.ACTION_DOWN, MotionEvent.ACTION_MOVE -> pressed = hit
            MotionEvent.ACTION_UP -> {
                pressed = 0
                if (hit != 0) performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK)
                when (hit) { 1 -> onDefault(); 2 -> onAccess(); 3 -> onDone() }
            }
            MotionEvent.ACTION_CANCEL -> pressed = 0
        }
        invalidate()
        return true
    }
}
