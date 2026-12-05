package os.mg.launcher

import android.app.ActivityManager
import android.content.Context

/**
 * Слабке залізо: мало RAM або ядер. Тоді за замовчуванням «Економ» (4 кадри/с, без блюру),
 * нижча частота анімацій на «Баланс»/«Макс», менший кеш іконок.
 */
object Perf {
    var weak = false
        private set
    /** Скільки пам'яті даємо кешу іконок (байти) */
    var iconCache = 24 * 1024 * 1024
        private set
    private var inited = false

    fun init(ctx: Context) {
        if (inited) return
        inited = true
        val am = ctx.getSystemService(ActivityManager::class.java)
        val mi = ActivityManager.MemoryInfo()
        runCatching { am.getMemoryInfo(mi) }
        val cores = Runtime.getRuntime().availableProcessors()
        weak = am.isLowRamDevice || (mi.totalMem in 1 until 3_500_000_000L) || cores <= 4
        // кеш іконок — не більше шостої частини купи застосунку
        iconCache = minOf(24L * 1024 * 1024, Runtime.getRuntime().maxMemory() / 6).toInt()
    }

    /** Чи можна блюр під списком застосунків (RenderEffect дорогий для слабких GPU) */
    val blur: Boolean get() = Prefs.effects == 2 || (Prefs.effects == 1 && !weak)
}
