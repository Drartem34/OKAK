package os.mg.launcher

import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.RectF
import android.view.View
import kotlin.math.roundToInt

/** Малювання іконки застосунку (з кешу Apps) + підпис + крапка сповіщень */
object Icons {
    private val bp = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
    private val sh = Paint(Paint.ANTI_ALIAS_FLAG)

    /** cx — центр, top — верх іконки, size — сторона в px */
    fun draw(c: Canvas, v: View, app: App, cx: Float, top: Float, size: Float, label: Boolean, dot: Boolean,
             scale: Float = 1f, alpha: Float = 1f, labelMax: Float = 0f) {
        val s = size.roundToInt()
        val b = Apps.icon(app, s) { v.invalidate() }
        c.save()
        c.scale(scale, scale, cx, top + size / 2)
        val l = cx - size / 2
        if (b != null) {
            bp.alpha = (alpha * 255).roundToInt()
            c.drawBitmap(b, l, top, bp)
        } else {
            Px.round(c, RectF(l, top, l + size, top + size), size * 0.26f, Mg.ink(0.08f * alpha))
        }
        if (app.work) {   // робочий профіль — маленький «портфель»-квадратик
            val r = RectF(l + size - Mg.dp(12f), top + size - Mg.dp(12f), l + size, top + size)
            Px.round(c, r, Mg.dp(3f), Mg.argb(alpha, 255, 255, 255))
            Px.icon(c, "lock", r.centerX(), r.centerY(), Mg.dp(1.2f), Mg.argb(alpha, 30, 30, 30))
        }
        c.restore()
        if (dot) {
            val dx = cx + size / 2 - Mg.dp(3f)
            val dy = top + Mg.dp(3f)
            sh.color = Mg.argb(0.35f * alpha, 0, 0, 0)
            c.drawCircle(dx, dy + Mg.dp(0.8f), Mg.dp(5f), sh)
            sh.color = Mg.withAlpha(Mg.accentPx(0.5, 0.62), alpha)
            c.drawCircle(dx, dy, Mg.dp(4.5f), sh)
        }
        if (label) {
            val tp = Px.tp
            tp.typeface = Mg.sansMedium
            tp.textSize = Mg.sp(11.5f)
            tp.letterSpacing = 0f
            val maxW = if (labelMax > 0) labelMax else size * 1.5f
            val txt = android.text.TextUtils.ellipsize(app.label, tp, maxW, android.text.TextUtils.TruncateAt.END).toString()
            val w = tp.measureText(txt)
            val y = top + size + Mg.dp(16f)
            if (Mg.light) {
                tp.color = Mg.argb(alpha, 18, 18, 18)
                tp.setShadowLayer(Mg.dp(3f), 0f, 0f, Mg.argb(0.6f * alpha, 255, 255, 255))
            } else {
                tp.color = Mg.argb(alpha, 255, 255, 255)
                tp.setShadowLayer(Mg.dp(3f), 0f, Mg.dp(1f), Mg.argb(0.85f * alpha, 0, 0, 0))
            }
            c.drawText(txt, cx - w / 2, y, tp)
            tp.clearShadowLayer()
        }
    }
}
