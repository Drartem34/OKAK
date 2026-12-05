package os.mg.launcher

import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapShader
import android.graphics.Canvas
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.graphics.Shader
import android.media.AudioManager
import android.view.HapticFeedbackConstants
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.view.animation.LinearInterpolator
import java.util.Calendar
import kotlin.math.abs
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sin

/**
 * Блок годинника з clock_popover.h, адаптований під телефон:
 *   • шапка: піксельні хвилі + великий піксельний годинник, дата, аптайм, тиждень
 *   • музика: будь-який плеєр, «хвилястий» прогрес із квадратиків, Play морфиться (коло ↔ квадрат)
 *   • «Сьогодні»: сегментовані бари дня / тижня / року + фокус-таймер 25/5
 *   • календар (тап по шапці), гортання свайпом
 * Розростається з бульбашки годинника в топбарі (і пружинно згортається назад).
 */
class ClockCard(ctx: Context, private val top: TopBar) : View(ctx) {
    var cardTop = 0f
    var onMorph: (Float) -> Unit = {}
    var onNeedAccess: () -> Unit = {}
    var onOpenCalendarApp: () -> Unit = {}
    /** Режим «спливаючого» блоку: виїжджає з бульбашки поверх іконок, тап поза ним — сховати */
    var popover = false
        set(v) { if (field != v) { field = v; requestLayout(); invalidate() } }

    private val waves = PixelWaves()
    private var v = 0.0                  // 0 — бульбашка, 1 — блок
    var open = false
        private set
    private var anim: ValueAnimator? = null
    private var calMode = false
    private var calA = 0f                // 0 — музика/сьогодні, 1 — календар
    private var calOff = 0

    private val card = RectF()
    private val hdr = RectF()
    private val mus = RectF()
    private val tod = RectF()
    private val cal = RectF()
    private val path = Path()
    private val tmp = RectF()

    private val margin get() = Mg.dp(10f)
    val headerH get() = Mg.dp(104f)
    private val musicH get() = Mg.dp(148f)
    private val todayH get() = Mg.dp(136f)
    val cardH get() = headerH + musicH + Mg.dp(8f) + todayH + Mg.dp(10f)

    init {
        visibility = INVISIBLE
        waves.fadeFrom = 0.5
    }

    // ---------------- геометрія ----------------
    fun cardWidth(): Float = min(width - margin * 2, Mg.dp(520f))

    private fun layoutParts() {
        val w = cardWidth()
        val l = (width - w) / 2f
        card.set(l, cardTop, l + w, cardTop + cardH)
        hdr.set(card.left, card.top, card.right, card.top + headerH)
        mus.set(card.left + Mg.dp(10f), hdr.bottom, card.right - Mg.dp(10f), hdr.bottom + musicH)
        tod.set(mus.left, mus.bottom + Mg.dp(8f), mus.right, mus.bottom + Mg.dp(8f) + todayH)
        cal.set(mus.left, mus.top, mus.right, tod.bottom)
    }

    private val la = IntArray(2)
    private val lb = IntArray(2)

    /** Бульбашка годинника з топбару — у координатах блоку (топбар лежить у колонці з відступом статус-бару) */
    private fun bubbleRect(out: RectF) {
        top.getLocationInWindow(la)
        getLocationInWindow(lb)
        out.set(top.bubble)
        out.offset((la[0] - lb[0]).toFloat(), (la[1] - lb[1]).toFloat())
    }

    private fun morphRect(out: RectF) {
        val from = tmp
        bubbleRect(from)
        val e = v.toFloat()
        val l = Mg.lerp(from.left, card.left, e)
        val r = Mg.lerp(from.right, card.right, e)
        val t = Mg.lerp(from.top, card.top, e)
        val b = Mg.lerp(from.bottom, card.bottom, e)
        val cx = (l + r) / 2
        val cy = (t + b) / 2
        val w = max(Mg.dp(24f), r - l)
        val h = max(Mg.dp(18f), b - t)
        out.set(cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2)
    }

    // ---------------- відкриття / закриття ----------------
    fun setOpenNow(o: Boolean) {
        anim?.cancel()
        open = o
        v = if (o) 1.0 else 0.0
        visibility = if (o) VISIBLE else INVISIBLE
        top.bubbleHidden = o
        onMorph(v.toFloat())
        updateTicker()
        invalidate()
    }

    fun toggle() = if (open) close() else expand()

    fun expand() {
        if (open) return
        open = true
        anim?.cancel()
        visibility = VISIBLE
        top.bubbleHidden = true
        val from = v
        anim = ValueAnimator.ofFloat(0f, 1f).apply {
            duration = 430
            interpolator = LinearInterpolator()
            addUpdateListener {
                val k = it.animatedFraction.toDouble()
                v = from + (1 - from) * Mg.easeOutSoft(k)
                onMorph(v.toFloat().coerceIn(0f, 1f))
                invalidate()
            }
            start()
        }
        updateTicker()
    }

    fun close() {
        if (!open) return
        open = false
        anim?.cancel()
        val from = v
        anim = ValueAnimator.ofFloat(0f, 1f).apply {
            duration = 540
            interpolator = LinearInterpolator()
            addUpdateListener {
                val k = it.animatedFraction.toDouble()
                v = from * Mg.springClose(k)
                onMorph(v.toFloat().coerceIn(0f, 1f))
                invalidate()
            }
            addListener(object : android.animation.AnimatorListenerAdapter() {
                override fun onAnimationEnd(animation: android.animation.Animator) {
                    if (!open) {
                        v = 0.0
                        visibility = INVISIBLE
                        top.bubbleHidden = false
                        calMode = false; calA = 0f; calOff = 0
                        onMorph(0f)
                        updateTicker()
                    }
                }
            })
            start()
        }
    }

    private fun updateTicker() {
        if (open && isAttachedToWindow) Ticker.add(this) else Ticker.remove(this)
    }

    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        updateTicker()
        Media.onChange(inv); Mg.onLook(inv)
    }

    override fun onDetachedFromWindow() {
        super.onDetachedFromWindow()
        Ticker.remove(this)
        Media.offChange(inv); Mg.offLook(inv)
    }

    private val inv: () -> Unit = { invalidate() }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        // спливаючий займає весь екран: так ловимо тап поза блоком і малюємо легке затемнення
        val h = if (popover) MeasureSpec.getSize(heightMeasureSpec) else (cardTop + cardH + Mg.dp(4f)).roundToInt()
        setMeasuredDimension(MeasureSpec.getSize(widthMeasureSpec), h)
    }

    fun requestCardLayout() { requestLayout(); invalidate() }

    // ---------------- малювання ----------------
    private val drawMr = RectF()
    private var lastDrawT = Double.NaN
    private var frameDt = 0.0
    private val drawBr = RectF()

    override fun onDraw(c: Canvas) {
        layoutParts()
        val t = Ticker.t
        // крок часу від попереднього кадру — щоб плавні переходи не залежали від частоти кадрів
        frameDt = if (lastDrawT.isNaN()) 0.0 else (t - lastDrawT).coerceIn(0.0, 0.25)
        lastDrawT = t
        val vv = v.toFloat()
        val ve = vv.coerceIn(0f, 1f)
        val mr = drawMr
        morphRect(mr)
        val rad = Mg.lerp(Mg.dp(10f), Mg.dp(24f), ve).coerceAtMost(min(mr.width(), mr.height()) / 2)
        if (popover && ve > 0f) c.drawColor(Mg.argb(0.3f * ve, 0, 0, 0))
        // фон
        Px.p.style = Paint.Style.FILL
        Px.p.color = Mg.mix(Mg.pillBg(), Mg.cardBg(), ve)
        path.reset()
        path.addRoundRect(mr, rad, rad, Path.Direction.CW)
        c.drawPath(path, Px.p)

        c.save()
        c.clipPath(path)
        // хвилі шапки «проявляються» разом із розростанням
        waves.syncAccent()
        waves.style = Prefs.headerStyle
        waves.cellPx = Mg.dp(5f).roundToInt().toFloat()
        waves.t = t
        waves.reveal = ((v - 0.2) / 0.8).coerceIn(0.0, 1.0)
        if (waves.reveal > 0) {
            c.save()
            c.translate(card.left, card.top)
            waves.draw(c, card.width().roundToInt(), min(headerH + Mg.dp(24f), card.height()).roundToInt())
            c.restore()
        }
        // текст бульбашки «їде» до заголовка блоку й гасне
        val ba = (1f - (vv - 0.3f) / 0.4f).coerceIn(0f, 1f)
        if (ba > 0.01f) {
            val br = drawBr
            bubbleRect(br)
            val p = Mg.smooth(ve.toDouble()).toFloat()
            val sc = 1f + p * 0.9f
            c.save()
            c.translate(Mg.lerp(br.left, card.left + Mg.dp(8f), p), Mg.lerp(br.top, card.top + Mg.dp(22f), p))
            c.scale(sc, sc)
            val cy0 = br.height() / 2f
            val fg = Mg.fg(0.92f * ba)
            Px.icon(c, "clock", Mg.dp(15.25f), cy0, Mg.dp(1.5f), fg)
            Px.label(c, top.bubbleText(), Mg.dp(27f), cy0 + Mg.sp(4.6f), top.textSize, fg, 0, 0.02f, Mg.monoBold)
            c.restore()
        }
        // вміст
        val ca = ((vv - 0.5f) / 0.5f).coerceIn(0f, 1f)
        if (ca > 0.01f) {
            val layer = ca < 0.99f
            if (layer) c.saveLayerAlpha(card.left, card.top - Mg.dp(4f), card.right, card.bottom + Mg.dp(4f), (ca * 255).roundToInt())
            c.save()
            c.translate(0f, -(1f - ca) * Mg.dp(18f))
            drawHeader(c)
            // перехід музика/сьогодні ↔ календар
            calA = Ticker.approach(calA.toDouble(), if (calMode) 1.0 else 0.0, 17.0, frameDt).toFloat()
            if (abs(calA - (if (calMode) 1f else 0f)) > 0.01f) postInvalidateOnAnimation() else calA = if (calMode) 1f else 0f
            if (calA < 0.99f) {
                c.save()
                c.translate(-calA * Mg.dp(24f), 0f)
                alphaLayer(c, 1f - calA) {
                    drawMusic(c, t)
                    drawToday(c, t)
                }
                c.restore()
            }
            if (calA > 0.01f) {
                c.save()
                c.translate((1f - calA) * Mg.dp(24f), 0f)
                alphaLayer(c, calA) { drawCal(c, t) }
                c.restore()
            }
            c.restore()
            if (layer) c.restore()
        }
        c.restore()
        // рамка
        Px.p.style = Paint.Style.STROKE
        Px.p.strokeWidth = Mg.dp(1f)
        Px.p.color = Mg.mix(Mg.pillBorder(), Mg.cardBorder(), ve)
        tmp.set(mr.left + 0.5f, mr.top + 0.5f, mr.right - 0.5f, mr.bottom - 0.5f)
        c.drawRoundRect(tmp, rad, rad, Px.p)
        Px.p.style = Paint.Style.FILL
    }

    private inline fun alphaLayer(c: Canvas, a: Float, block: () -> Unit) {
        if (a >= 0.99f) { block(); return }
        c.saveLayerAlpha(card.left - Mg.dp(30f), card.top, card.right + Mg.dp(30f), card.bottom, (a * 255).roundToInt())
        block()
        c.restore()
    }

    // ---------------- шапка ----------------
    private val WD = arrayOf("НЕДІЛЯ", "ПОНЕДІЛОК", "ВІВТОРОК", "СЕРЕДА", "ЧЕТВЕР", "ПʼЯТНИЦЯ", "СУБОТА")
    private val MON = arrayOf("СІЧЕНЬ", "ЛЮТИЙ", "БЕРЕЗЕНЬ", "КВІТЕНЬ", "ТРАВЕНЬ", "ЧЕРВЕНЬ", "ЛИПЕНЬ", "СЕРПЕНЬ", "ВЕРЕСЕНЬ", "ЖОВТЕНЬ", "ЛИСТОПАД", "ГРУДЕНЬ")
    private val MON_GEN = arrayOf("СІЧНЯ", "ЛЮТОГО", "БЕРЕЗНЯ", "КВІТНЯ", "ТРАВНЯ", "ЧЕРВНЯ", "ЛИПНЯ", "СЕРПНЯ", "ВЕРЕСНЯ", "ЖОВТНЯ", "ЛИСТОПАДА", "ГРУДНЯ")
    private val WDS = arrayOf("ПН", "ВТ", "СР", "ЧТ", "ПТ", "СБ", "НД")

    // Кеші малювання: шапка, блоки музики/«сьогодні» й календар — тисячі піксельних клітинок.
    // Їх перезаписуємо лише коли щось змінилось (секунда, трек, тема), а живі частини (хвиля, кнопки,
    // «голова» барів, сьогоднішній день) малюємо поверх щокадру.
    private val hdrCache = NodeCache("clock-hdr")
    private val musCache = NodeCache("clock-music")
    private val todCache = NodeCache("clock-today")
    private val calCache = NodeCache("clock-cal")

    private fun drawHeader(c: Canvas) {
        val key = listOf(System.currentTimeMillis() / 1000, hdr.left, hdr.top, hdr.right, NodeCache.style())
        hdrCache.draw(c, hdr.left, hdr.top, hdr.right, hdr.bottom, key) { drawHeaderNow(it) }
    }

    private fun drawHeaderNow(c: Canvas) {
        val m = Calendar.getInstance()
        val hm = "%02d:%02d".format(m.get(Calendar.HOUR_OF_DAY), m.get(Calendar.MINUTE))
        val ss = "%02d".format(m.get(Calendar.SECOND))
        val cell = if (card.width() < Mg.dp(340f)) Mg.dp(5f) else Mg.dp(6f)
        val x0 = hdr.left + Mg.dp(18f)
        val y0 = hdr.top + Mg.dp(16f)
        val white = if (Mg.light) Mg.fg(1f) else Mg.argb(1f, 245, 245, 247)
        val cw = Px.text(c, hm, x0, y0, cell, 0, true, white)
        val sc = cell * 0.43f
        Px.text(c, ss, x0 + cw + Mg.dp(9f), y0 + 7 * cell - 7 * sc, sc, 0, false, white, 0.55f)

        // праворуч: аптайм і номер тижня
        val up = Sys.uptimeSec()
        val upt = if (up >= 86400) "${up / 86400} Д ${up / 3600 % 24} ГОД" else "${up / 3600} ГОД ${up / 60 % 60} ХВ"
        val wk = Calendar.getInstance().apply { firstDayOfWeek = Calendar.MONDAY; minimalDaysInFirstWeek = 4 }.get(Calendar.WEEK_OF_YEAR)
        val rx = hdr.right - Mg.dp(18f)
        Px.label(c, "АПТАЙМ", rx, hdr.top + Mg.dp(26f), 8.5f, Mg.fg(0.55f), 1, 0.14f)
        val uw = Px.label(c, upt, rx, hdr.top + Mg.dp(41f), 10.5f, Mg.fg(0.92f), 1, 0.08f)
        Px.label(c, "ТИЖДЕНЬ", rx, hdr.top + Mg.dp(60f), 8.5f, Mg.fg(0.55f), 1, 0.14f)
        Px.text(c, wk.toString(), rx, hdr.top + Mg.dp(66f), Mg.dp(2f), 1, true, white, 0.92f, false)

        val date = WD[m.get(Calendar.DAY_OF_WEEK) - 1] + " · " + m.get(Calendar.DAY_OF_MONTH) + " " + MON_GEN[m.get(Calendar.MONTH)] + " " + m.get(Calendar.YEAR)
        val maxW = hdr.width() - Mg.dp(36f) - max(uw, Mg.dp(64f)) - Mg.dp(10f)
        var size = 10.5f
        while (size > 8f && Px.measure(date, size, Mg.mono, 0.12f) > maxW) size -= 0.5f
        Px.label(c, date, x0 + Mg.dp(1f), hdr.top + Mg.dp(90f), size, Mg.fg(0.9f), 0, 0.12f, Mg.mono, maxW)
    }

    // ---------------- музика ----------------
    private var playRound = 4.0
    private var amp = 0.0
    private val bPrev = RectF()
    private val bPlay = RectF()
    private val bNext = RectF()
    private val waveR = RectF()
    private val artR = RectF()
    private val artM = Matrix()
    private val artPaint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
    private var artBmp: Bitmap? = null
    private var artShader: BitmapShader? = null

    private fun drawMusic(c: Canvas, t: Double) {
        val r = mus
        val access = NotifListener.granted(context)
        val p = if (access) Media.current else null
        val playing = p?.playing == true
        val len = p?.length ?: 0L
        val pos = if (p != null && len > 0) p.position else 0L

        // кнопки (потрібні й для дотиків) і плавні величини — щокадру
        val by = r.top + Mg.dp(108f)
        val cx = r.centerX()
        bPlay.set(cx - Mg.dp(26f), by, cx + Mg.dp(26f), by + Mg.dp(32f))
        bPrev.set(bPlay.left - Mg.dp(48f), by + Mg.dp(2f), bPlay.left - Mg.dp(10f), by + Mg.dp(30f))
        bNext.set(bPlay.right + Mg.dp(10f), by + Mg.dp(2f), bPlay.right + Mg.dp(48f), by + Mg.dp(30f))
        playRound = Ticker.approach(playRound, if (playing) 1.0 else 4.0, 13.0, frameDt)
        if (abs(playRound - (if (playing) 1.0 else 4.0)) > 0.05) postInvalidateOnAnimation()
        amp = Ticker.approach(amp, if (playing) 2.2 else 0.0, 4.0, frameDt)

        // нерухоме: фон, обкладинка, підписи, час (раз на секунду, поки грає)
        val key = listOf(access, p?.title, p?.artist, p?.source, p?.art, len, pos / 1000, r.left, r.top, r.right, NodeCache.style())
        musCache.draw(c, r.left, r.top, r.right, r.bottom, key) { musicStatic(it, r, access, p, len, pos) }

        drawWave(c, r, p, playing, len, pos, t)

        Px.button(c, bPrev, Px.NEUTRAL, pressedPart == "prev", 1.0, t)
        Px.button(c, bNext, Px.NEUTRAL, pressedPart == "next", 1.0, t)
        Px.button(c, bPlay, Px.PLAY, pressedPart == "play", playRound, t)
        val ic = Mg.fg(if (p != null) 0.9f else 0.45f)
        Px.icon(c, "prev", bPrev.centerX(), bPrev.centerY(), Mg.dp(1.5f), ic)
        Px.icon(c, "next", bNext.centerX(), bNext.centerY(), Mg.dp(1.5f), ic)
        Px.icon(c, if (playing) "pause" else "play", bPlay.centerX() + if (playing) 0f else Mg.dp(1f), bPlay.centerY(), Mg.dp(2f), Mg.argb(1f, 255, 255, 255))
    }

    private fun musicStatic(c: Canvas, r: RectF, access: Boolean, p: Media.Player?, len: Long, pos: Long) {
        Px.round(c, r, Mg.dp(16f), Mg.blockBg(), Mg.blockBorder())

        // обкладинка
        val art = artR
        art.set(r.left + Mg.dp(12f), r.top + Mg.dp(12f), r.left + Mg.dp(64f), r.top + Mg.dp(64f))
        val bmp = p?.art
        if (bmp != null && !bmp.isRecycled) {
            if (bmp !== artBmp) { artBmp = bmp; artShader = BitmapShader(bmp, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP) }
            val sh = artShader!!
            val s = max(art.width() / bmp.width, art.height() / bmp.height)
            artM.setScale(s, s)
            artM.postTranslate(art.centerX() - bmp.width * s / 2, art.centerY() - bmp.height * s / 2)
            sh.setLocalMatrix(artM)
            artPaint.shader = sh
            c.drawRoundRect(art, Mg.dp(10f), Mg.dp(10f), artPaint)
        } else {
            Px.round(c, art, Mg.dp(10f), Mg.ink(0.07f))
            Px.icon(c, "note", art.centerX(), art.centerY(), Mg.dp(3f), Mg.accentPx(0.5, 0.62), if (p != null) 1f else 0.7f)
        }

        // підписи
        val tx = art.right + Mg.dp(12f)
        val maxW = r.right - Mg.dp(12f) - tx
        val src = when {
            !access -> "ДОСТУП"
            p == null -> "МУЗИКА"
            else -> p.source.uppercase()
        }
        Px.icon(c, "note", tx + Mg.dp(3f), r.top + Mg.dp(18.5f), Mg.dp(1f), Mg.fg(0.55f))
        Px.label(c, src, tx + Mg.dp(10f), r.top + Mg.dp(22f), 8.5f, Mg.fg(0.55f), 0, 0.14f, Mg.mono, maxW - Mg.dp(10f))
        val title = when {
            !access -> "Музика з будь-якого плеєра"
            p == null -> "Нічого не грає"
            else -> p.title
        }
        val artist = when {
            !access -> "Дай доступ до сповіщень →"
            p == null -> "Увімкни трек у будь-якому застосунку"
            else -> p.artist
        }
        Px.label(c, title, tx, r.top + Mg.dp(42f), 14.5f, Mg.fg(0.96f), 0, 0f, Mg.sansBold, maxW)
        Px.label(c, artist, tx, r.top + Mg.dp(60f), 12f, if (!access) Mg.accentPx(0.5, 0.66) else Mg.fg(0.6f), 0, 0f, Mg.sans, maxW)

        // час
        val tc = Mg.fg(1f)
        val tcell = Mg.dp(1.6f)
        val ty = r.top + Mg.dp(108f) + Mg.dp(16f) - 3.5f * tcell
        if (p != null && len > 0) {
            Px.text(c, Media.mmss(pos), r.left + Mg.dp(14f), ty, tcell, 0, false, tc, 0.65f, false)
            Px.text(c, Media.mmss(len), r.right - Mg.dp(14f), ty, tcell, 1, false, tc, 0.65f, false)
        } else {
            Px.text(c, "-:--", r.left + Mg.dp(14f), ty, tcell, 0, false, tc, 0.35f, false)
        }
    }

    /** Хвиля прогресу (M3 «wavy» з квадратиків) — жива */
    private fun drawWave(c: Canvas, r: RectF, p: Media.Player?, playing: Boolean, len: Long, pos: Long, t: Double) {
        waveR.set(r.left + Mg.dp(12f), r.top + Mg.dp(74f), r.right - Mg.dp(12f), r.top + Mg.dp(100f))
        val cell = max(2f, Mg.dp(2f).roundToInt().toFloat())
        val cols = (waveR.width() / cell).toInt()
        val mid = 5
        val f = if (p != null && len > 0) pos.toDouble() / len else 0.0
        val head = (f * (cols - 1)).roundToInt()
        if (p != null && len <= 0) {
            val run = Mg.floorMod(t * 0.45, 1.4) - 0.2
            for (x in 0 until cols) {
                val fx = x.toDouble() / cols
                val y = mid + amp * sin(x * 0.42 - t * 5.5)
                val glow = Math.exp(-Math.pow((fx - run) / 0.12, 2.0))
                val col = Mg.accentPx(fx, 0.45 + 0.4 * glow)
                Px.rect(c, waveR.left + x * cell, waveR.top + y.roundToInt() * cell, cell, cell * 2,
                    Mg.withAlpha(col, if (playing) (0.55 + 0.45 * glow).toFloat() else 0.35f))
            }
        } else {
            for (x in 0 until cols) {
                if (x < head - 2) {
                    val yy = mid + amp * sin(x * 0.42 - t * 5.5)
                    val col = Mg.accentPx(x.toDouble() / cols, 0.62 + 0.06 * sin(x * 0.2 - t * 3))
                    Px.rect(c, waveR.left + x * cell, waveR.top + yy.roundToInt() * cell, cell, cell * 2, col)
                } else if (x >= head && x <= head + 1 && p != null) {
                    Px.rect(c, waveR.left + x * cell, waveR.top + (mid - 3) * cell, cell, cell * 8, Mg.accentPx(f, 0.86))
                } else if (x > head + 4 || p == null) {
                    val stop = x >= cols - 2
                    if (!stop && (x and 1) == 1) continue
                    Px.rect(c, waveR.left + x * cell, waveR.top + mid * cell, cell, cell * 2, Mg.ink(if (stop) 0.55f else 0.2f))
                }
            }
        }
    }

    // ---------------- сьогодні ----------------
    private val bFocus = RectF()
    private val bBreak = RectF()
    private var todSec = 0L

    private fun drawToday(c: Canvas, t: Double) {
        val r = tod
        val by = r.bottom - Mg.dp(44f)
        val w = r.width() - Mg.dp(28f)
        bFocus.set(r.left + Mg.dp(14f), by, r.left + Mg.dp(14f) + w * 0.56f, by + Mg.dp(32f))
        bBreak.set(bFocus.right + Mg.dp(8f), by, r.right - Mg.dp(14f), by + Mg.dp(32f))
        // і запис, і живі «голови» барів рахуємо від однієї секунди — щоб не розійшлись
        todSec = System.currentTimeMillis() / 1000
        val key = listOf(todSec, Focus.active, r.left, r.top, r.right, NodeCache.style())
        todCache.draw(c, r.left, r.top, r.right, r.bottom, key) { cc ->
            Px.round(cc, r, Mg.dp(16f), Mg.blockBg(), Mg.blockBorder())
            Px.label(cc, "СЬОГОДНІ", r.left + Mg.dp(14f), r.top + Mg.dp(22f), 11f, Mg.fg(0.92f), 0, 0.1f)
            if (Focus.active) {
                Px.label(cc, (if (Focus.minutes <= 5) "ПЕРЕРВА · " else "ФОКУС · ") + Focus.fmt(Focus.left),
                    r.right - Mg.dp(14f), r.top + Mg.dp(22f), 9.5f, Mg.accentPx(0.5, 0.66), 1, 0.1f)
            }
            todayBars(cc, r, 0.0, false)
        }
        todayBars(c, r, t, true)
        // кнопки фокус-таймера
        val fa = Focus.active
        Px.button(c, bFocus, Px.PRIMARY, pressedPart == "focus", 1.0, t)
        Px.button(c, bBreak, Px.NEUTRAL, pressedPart == "break", 1.0, t)
        val white = Mg.argb(1f, 255, 255, 255)
        val ft = if (fa) "СТОП · " + Focus.fmt(Focus.left) else "ФОКУС 25"
        btnLabel(c, bFocus, if (fa) "close" else "timer", ft, white)
        btnLabel(c, bBreak, "coffee", "ПЕРЕРВА 5", Mg.fg(0.92f))
    }

    /** Бари день/тиждень/рік. head=false — усе, крім пульсуючої «голови»; head=true — лише вона */
    // частки дня/тижня/року — рахуються раз на секунду (Calendar дорогий), а «голови» барів малюються щокадру
    private val todCal = Calendar.getInstance()
    private val todFrac = DoubleArray(3)
    private var todFracSec = -1L

    private fun todayFractions() {
        if (todFracSec == todSec) return
        todFracSec = todSec
        val m = todCal
        m.timeInMillis = todSec * 1000
        val sod = m.get(Calendar.HOUR_OF_DAY) * 3600.0 + m.get(Calendar.MINUTE) * 60 + m.get(Calendar.SECOND)
        val wd = (m.get(Calendar.DAY_OF_WEEK) + 5) % 7
        val ydays = m.getActualMaximum(Calendar.DAY_OF_YEAR)
        todFrac[0] = sod / 86400.0
        todFrac[1] = (wd * 86400.0 + sod) / (7 * 86400.0)
        todFrac[2] = ((m.get(Calendar.DAY_OF_YEAR) - 1) * 86400.0 + sod) / (ydays * 86400.0)
    }

    private val TOD_NAMES = arrayOf("ДЕНЬ", "ТИЖДЕНЬ", "РІК")
    private val TOD_SEGS = intArrayOf(24, 7, 12)

    private fun todayBars(c: Canvas, r: RectF, t: Double, head: Boolean) {
        todayFractions()
        val cell = max(2f, Mg.dp(2.4f).roundToInt().toFloat())
        val gap = max(1f, (cell / 3f).roundToInt().toFloat())
        val brow = 3
        val labW = Mg.dp(74f)
        val pctW = Mg.dp(44f)
        for (i in 0 until 3) {
            val name = TOD_NAMES[i]
            val frac = todFrac[i]
            val n = TOD_SEGS[i]
            val cy = r.top + Mg.dp(44f) + i * Mg.dp(20f)
            if (!head) {
                Px.label(c, name, r.left + Mg.dp(14f), cy + Mg.sp(3.2f), 8.5f, Mg.fg(0.6f), 0, 0.14f)
                val pct = floor(frac * 100).toInt()
                Px.text(c, "$pct%", r.right - Mg.dp(14f), cy - 3.5f * Mg.dp(1.7f), Mg.dp(1.7f), 1, false, Mg.fg(1f), 0.9f, false)
            }
            val cols = ((r.width() - Mg.dp(14f) * 2 - labW - pctW) / cell).toInt()
            val avail = cols - (n - 1)
            if (avail < n) continue
            val bx = r.left + Mg.dp(14f) + labW
            val byy = cy - brow * cell / 2f
            val fill = frac * n
            var x = 0
            for (s in 0 until n) {
                val sw = (avail.toDouble() * (s + 1) / n).roundToInt() - (avail.toDouble() * s / n).roundToInt()
                for (cx in 0 until sw) {
                    val pos = s + (cx + 0.5) / sw
                    val on = pos <= fill
                    val headCol = on && pos > fill - 1.0 / sw
                    if (headCol != head) continue
                    for (ry in 0 until brow) {
                        val bay = Px.bay(x + cx, ry)
                        val col = if (on) {
                            val l = 0.56 + (bay - 0.5) * 0.06 + (if (ry == 0) 0.08 else 0.0) + (if (headCol) 0.18 + 0.1 * sin(t * 6) else 0.0)
                            Mg.accentPx((x + cx).toDouble() / cols, l.coerceIn(0.0, 0.92))
                        } else Mg.ink((0.07 + (bay - 0.5) * 0.02).toFloat())
                        Px.rect(c, bx + (x + cx) * cell, byy + ry * cell, cell - gap, cell - gap, col)
                    }
                }
                x += sw + 1
            }
        }
    }

    private fun btnLabel(c: Canvas, r: RectF, icon: String, s: String, col: Int) {
        val tw = Px.measure(s, 10f)
        val icw = Px.iconSize(icon).first * Mg.dp(1.4f)
        val iw = icw + Mg.dp(7f)
        val x = r.centerX() - (tw + iw) / 2
        Px.icon(c, icon, x + icw / 2, r.centerY(), Mg.dp(1.4f), col)
        Px.label(c, s, x + iw, r.centerY() + Mg.sp(3.6f), 10f, col)
    }

    // ---------------- календар ----------------
    // стан календаря перераховується лише при зміні дня чи місяця (Calendar на кожен кадр — зайве сміття)
    private val calNow = Calendar.getInstance()
    private val calF = Calendar.getInstance()
    private var calDay = -1
    private var calStateOff = Int.MIN_VALUE
    private var calTitleS = ""
    private var calTitleW = 0f
    private var calFirst = 0
    private var calDim = 30
    private var calPDim = 30

    private fun calState() {
        calNow.timeInMillis = System.currentTimeMillis()
        val day = calNow.get(Calendar.YEAR) * 1000 + calNow.get(Calendar.DAY_OF_YEAR)
        if (day == calDay && calOff == calStateOff) return
        calDay = day; calStateOff = calOff
        calF.timeInMillis = calNow.timeInMillis
        calF.set(Calendar.DAY_OF_MONTH, 1)
        calF.add(Calendar.MONTH, calOff - 1)
        calPDim = calF.getActualMaximum(Calendar.DAY_OF_MONTH)
        calF.add(Calendar.MONTH, 1)
        calDim = calF.getActualMaximum(Calendar.DAY_OF_MONTH)
        calFirst = (calF.get(Calendar.DAY_OF_WEEK) + 5) % 7
        calTitleS = MON[calF.get(Calendar.MONTH)] + " " + calF.get(Calendar.YEAR)
        calTitleW = Px.measure(calTitleS, 12f, Mg.mono, 0.1f)
    }

    private val bCalL = RectF()
    private val bCalR = RectF()
    private val calTitle = RectF()

    private fun drawCal(c: Canvas, t: Double) {
        val r = cal
        calState()
        val f = calF
        val now = calNow
        val title = calTitleS
        val tw = calTitleW
        calTitle.set(r.left, r.top, r.left + Mg.dp(16f) + tw + Mg.dp(10f), r.top + Mg.dp(44f))
        bCalR.set(r.right - Mg.dp(14f) - Mg.dp(30f), r.top + Mg.dp(12f), r.right - Mg.dp(14f), r.top + Mg.dp(36f))
        bCalL.set(bCalR.left - Mg.dp(36f), bCalR.top, bCalR.left - Mg.dp(6f), bCalR.bottom)
        val key = listOf(calOff, calDay, r.left, r.top, r.right, r.bottom, NodeCache.style())
        calCache.draw(c, r.left, r.top, r.right, r.bottom, key) { cc ->
            Px.round(cc, r, Mg.dp(16f), Mg.blockBg(), Mg.blockBorder())
            Px.label(cc, title, r.left + Mg.dp(16f), r.top + Mg.dp(28f), 12f, Mg.fg(0.95f), 0, 0.1f)
            if (calOff != 0) Px.label(cc, "← СЬОГОДНІ", calTitle.right, r.top + Mg.dp(28f), 8.5f, Mg.accentPx(0.5, 0.66), 0, 0.1f)
            calGrid(cc, r, f, now, 0.0, false)
        }
        Px.button(c, bCalL, Px.NEUTRAL, pressedPart == "calL", 1.0, t)
        Px.button(c, bCalR, Px.NEUTRAL, pressedPart == "calR", 1.0, t)
        Px.icon(c, "left", bCalL.centerX(), bCalL.centerY(), Mg.dp(1.6f), Mg.fg(0.9f))
        Px.icon(c, "right", bCalR.centerX(), bCalR.centerY(), Mg.dp(1.6f), Mg.fg(0.9f))
        if (calOff == 0) calGrid(c, r, f, now, t, true)
    }

    /** Сітка днів. today=false — усе, крім сьогоднішнього дня; today=true — лише він (з живим переливом) */
    private fun calGrid(c: Canvas, r: RectF, f: Calendar, now: Calendar, t: Double, today: Boolean) {
        val first = calFirst
        val dim = calDim
        val pdim = calPDim
        val gx = r.left + Mg.dp(8f)
        val gw = r.width() - Mg.dp(16f)
        val cw = gw / 7f
        val topY = r.top + Mg.dp(52f)
        if (!today) for (i in 0 until 7) {
            Px.label(c, WDS[i], gx + cw * i + cw / 2, topY + Mg.sp(4f), 8.5f, Mg.fg(if (i >= 5) 0.35f else 0.55f), 2, 0.1f)
        }
        val gridTop = topY + Mg.dp(12f)
        val rh = (r.bottom - Mg.dp(8f) - gridTop) / 6f
        val dc = Mg.dp(2f)
        val ink = Mg.argb(1f, 20, 20, 24)
        for (i in 0 until 42) {
            val row = i / 7
            val col = i % 7
            val day = i - first + 1
            val inside = day in 1..dim
            val isToday = inside && calOff == 0 && day == now.get(Calendar.DAY_OF_MONTH)
            if (isToday != today) continue
            val shown = if (inside) day else if (day < 1) pdim + day else day - dim
            val cx = gx + cw * col + cw / 2
            val cy = gridTop + rh * row + rh / 2
            val s = shown.toString()
            if (isToday) {
                val pc = Mg.dp(3.2f).roundToInt().toFloat()
                val bw = 11
                val bh = 8
                val bx = cx - bw * pc / 2
                val byy = cy - bh * pc / 2
                for (y in 0 until bh) for (x in 0 until bw) {
                    val ex = min(x, bw - 1 - x)
                    val ey = min(y, bh - 1 - y)
                    if (ex + ey < 1) continue
                    val l = 0.6 + 0.08 * sin(x * 0.7 - t * 4) + (Px.bay(x, y) - 0.5) * 0.05
                    Px.rect(c, bx + x * pc, byy + y * pc, pc - 1, pc - 1, Mg.accentPx(x.toDouble() / bw, l))
                }
                Px.text(c, s, cx, cy - 3.5f * dc, dc, 2, true, ink, 1f, false)
            } else {
                val a = if (!inside) 0.18f else if (col >= 5) 0.55f else 0.92f
                Px.text(c, s, cx, cy - 3.5f * dc, dc, 2, false, Mg.fg(1f), a, false)
            }
        }
    }

    // ---------------- дотики ----------------
    private var pressedPart: String? = null
    private var downX = 0f
    private var downY = 0f
    private var tracking = false

    override fun onTouchEvent(e: MotionEvent): Boolean {
        when (e.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                if (!open) return false
                val mr = RectF()
                morphRect(mr)
                if (!mr.contains(e.x, e.y)) {
                    if (popover) { close(); return true }
                    return false
                }
                if (v < 0.9) return popover
                downX = e.x; downY = e.y
                tracking = true
                pressedPart = partAt(e.x, e.y)
                invalidate()
                return true
            }
            MotionEvent.ACTION_MOVE -> {
                if (!tracking) return false
                if (abs(e.x - downX) > Mg.dp(12f) || abs(e.y - downY) > Mg.dp(12f)) {
                    if (pressedPart != null && pressedPart != "wave") { pressedPart = null; invalidate() }
                }
            }
            MotionEvent.ACTION_UP -> {
                if (!tracking) return false
                tracking = false
                val dx = e.x - downX
                val dy = e.y - downY
                val part = pressedPart
                pressedPart = null
                invalidate()
                // свайп угору по блоку — згорнути в бульбашку
                if (dy < -Mg.dp(56f) && abs(dy) > abs(dx) * 1.3f) { close(); Prefs.cardOpen = false; return true }
                if (calA > 0.5f && abs(dx) > Mg.dp(48f) && abs(dx) > abs(dy)) {
                    calOff += if (dx < 0) 1 else -1
                    haptic(); invalidate(); return true
                }
                if (abs(dx) > Mg.dp(14f) || abs(dy) > Mg.dp(14f)) return true
                click(partAt(e.x, e.y) ?: return true, e.x)
            }
            MotionEvent.ACTION_CANCEL -> { tracking = false; pressedPart = null; invalidate() }
        }
        return true
    }

    private fun partAt(x: Float, y: Float): String? {
        val s = Mg.dp(6f)
        fun RectF.h() = x >= left - s && x <= right + s && y >= top - s && y <= bottom + s
        if (hdr.contains(x, y)) return "header"
        if (calA > 0.5f) {
            if (bCalL.h()) return "calL"
            if (bCalR.h()) return "calR"
            if (calTitle.contains(x, y)) return "calTitle"
            return if (cal.contains(x, y)) "cal" else null
        }
        if (bPrev.h()) return "prev"
        if (bPlay.h()) return "play"
        if (bNext.h()) return "next"
        if (y >= waveR.top - s && y <= waveR.bottom + s && x >= waveR.left && x <= waveR.right) return "wave"
        if (mus.contains(x, y)) return "music"
        if (bFocus.h()) return "focus"
        if (bBreak.h()) return "break"
        return null
    }

    private fun haptic() = performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK)

    private fun click(part: String, x: Float) {
        val access = NotifListener.granted(context)
        val p = if (access) Media.current else null
        haptic()
        when (part) {
            "header" -> { calMode = !calMode; calOff = 0 }
            "calL" -> calOff--
            "calR" -> calOff++
            "calTitle" -> if (calOff != 0) calOff = 0 else onOpenCalendarApp()
            "prev" -> if (p != null) p.prev() else mediaKey(KeyEvent.KEYCODE_MEDIA_PREVIOUS)
            "next" -> if (p != null) p.next() else mediaKey(KeyEvent.KEYCODE_MEDIA_NEXT)
            "play" -> if (p != null) p.toggle() else mediaKey(KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE)
            "wave" -> if (p != null && p.length > 0) {
                val f = ((x - waveR.left) / waveR.width()).coerceIn(0f, 1f)
                p.seek((p.length * f).toLong())
            } else if (!access) onNeedAccess()
            "music" -> if (!access) onNeedAccess() else if (p != null) {
                // тап по назві треку — відкрити сам плеєр
                context.packageManager.getLaunchIntentForPackage(p.pkg)?.let {
                    runCatching { context.startActivity(it.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK)) }
                }
            }
            "focus" -> if (Focus.active) Focus.stop(context) else { Focus.start(context, 25); onFocusStarted() }
            "break" -> { Focus.start(context, 5); onFocusStarted() }
        }
        invalidate()
    }

    var onFocusStarted: () -> Unit = {}

    private fun mediaKey(code: Int) {
        val am = context.getSystemService(AudioManager::class.java)
        am.dispatchMediaKeyEvent(KeyEvent(KeyEvent.ACTION_DOWN, code))
        am.dispatchMediaKeyEvent(KeyEvent(KeyEvent.ACTION_UP, code))
    }
}
