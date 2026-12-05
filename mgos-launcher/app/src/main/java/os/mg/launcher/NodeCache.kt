package os.mg.launcher

import android.graphics.Canvas
import android.graphics.RenderNode
import android.util.LruCache
import kotlin.math.ceil
import kotlin.math.floor

/**
 * Кеш малювання в RenderNode. Піксельні блоки — це тисячі drawRect із HSL-кольорами;
 * поки ключ (те, від чого залежить картинка) не змінився, GPU просто повторює готовий список команд,
 * а процесор нічого не перераховує. На програмному полотні (знімки, віджети) малює напряму.
 */
class NodeCache(name: String = "mg") {
    private val node = RenderNode(name)
    private var key: Any? = null

    fun draw(c: Canvas, l: Float, t: Float, r: Float, b: Float, key: Any, block: (Canvas) -> Unit) {
        if (!c.isHardwareAccelerated) { block(c); return }
        val il = floor(l).toInt(); val it = floor(t).toInt(); val ir = ceil(r).toInt(); val ib = ceil(b).toInt()
        if (ir <= il || ib <= it) return
        if (key != this.key || !node.hasDisplayList() || node.left != il || node.top != it || node.right != ir || node.bottom != ib) {
            node.setPosition(il, it, ir, ib)
            val rc = node.beginRecording(ir - il, ib - it)
            try {
                rc.translate(-il.toFloat(), -it.toFloat())
                block(rc)
            } finally {
                node.endRecording()
            }
            this.key = key
        }
        c.drawRenderNode(node)
    }

    /**
     * Те саме, але запис — у власних координатах (0,0 — лівий верх), а малюється зі зсувом (x, y):
     * для рядків, що їдуть при прокрутці, — зсув не змушує перезаписувати.
     */
    fun drawAt(c: Canvas, x: Float, y: Float, w: Int, h: Int, key: Any, block: (Canvas) -> Unit) {
        c.save()
        c.translate(x, y)
        if (!c.isHardwareAccelerated || w <= 0 || h <= 0) { block(c); c.restore(); return }
        if (key != this.key || !node.hasDisplayList() || node.left != 0 || node.top != 0 || node.width != w || node.height != h) {
            node.setPosition(0, 0, w, h)
            val rc = node.beginRecording(w, h)
            try { block(rc) } finally { node.endRecording() }
            this.key = key
        }
        c.drawRenderNode(node)
        c.restore()
    }

    fun drop() { key = null; node.discardDisplayList() }

    companion object {
        /** Відбиток теми й акценту: зміниться він — усі кеші перемалюються */
        fun style(): Long {
            var h = java.lang.Double.doubleToLongBits(Mg.accH)
            h = h * 31 + java.lang.Double.doubleToLongBits(Mg.accS)
            h = h * 31 + java.lang.Double.doubleToLongBits(Mg.accL)
            return h * 31 + (if (Mg.light) 1 else 0)
        }
    }
}

/** Готові піксельні кнопки (Px.button): однакових розмірів і стану їх небагато, тож тримаємо до 48 штук */
object ButtonCache {
    private var style = 0L
    private val nodes = object : LruCache<Long, RenderNode>(48) {
        override fun entryRemoved(evicted: Boolean, key: Long, old: RenderNode, new: RenderNode?) { old.discardDisplayList() }
    }

    fun key(kind: Int, pressed: Boolean, round: Int, cols: Int, rows: Int, cell: Int): Long =
        (kind.toLong() and 7) or ((if (pressed) 1L else 0L) shl 3) or ((round.toLong() and 63) shl 4) or
            ((cols.toLong() and 1023) shl 10) or ((rows.toLong() and 1023) shl 20) or ((cell.toLong() and 255) shl 30)

    /** Повертає RenderNode кнопки (записує, якщо треба) або null, якщо полотно не апаратне */
    inline fun get(c: Canvas, key: Long, w: Int, h: Int, record: (Canvas) -> Unit): RenderNode? {
        if (!c.isHardwareAccelerated) return null
        checkStyle()
        // система могла звільнити списки команд (вікно сховалось, брак пам'яті) — тоді записуємо знову
        lookup(key)?.let { if (it.hasDisplayList()) return it }
        val n = RenderNode("btn")
        n.setPosition(0, 0, w, h)
        val rc = n.beginRecording(w, h)
        try { record(rc) } finally { n.endRecording() }
        put(key, n)
        return n
    }

    fun checkStyle() {
        val s = NodeCache.style()
        if (s != style) { style = s; nodes.evictAll() }
    }

    fun lookup(key: Long): RenderNode? = nodes.get(key)
    fun put(key: Long, n: RenderNode) { nodes.put(key, n) }
}
