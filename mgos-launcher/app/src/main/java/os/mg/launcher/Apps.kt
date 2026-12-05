package os.mg.launcher

import android.app.ActivityOptions
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.LauncherActivityInfo
import android.content.pm.LauncherApps
import android.content.pm.ShortcutInfo
import android.graphics.Bitmap
import android.graphics.BitmapShader
import android.graphics.Canvas
import android.graphics.ColorMatrix
import android.graphics.ColorMatrixColorFilter
import android.graphics.Paint
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.Shader
import android.graphics.drawable.AdaptiveIconDrawable
import android.graphics.drawable.Drawable
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.Process
import android.os.UserHandle
import android.os.UserManager
import android.util.LruCache
import android.view.View
import android.widget.Toast
import java.text.Collator
import java.util.Locale
import kotlin.concurrent.thread
import kotlin.math.roundToInt

class App(val key: String, val label: String, val component: ComponentName, val user: UserHandle, val info: LauncherActivityInfo) {
    val pkg: String get() = component.packageName
    val work: Boolean get() = user != Process.myUserHandle()
}

/** Список застосунків (LauncherApps), кеш іконок і дії з ними */
object Apps {
    private val ui = Handler(Looper.getMainLooper())
    @Volatile var list: List<App> = emptyList()
        private set
    private var byKey: Map<String, App> = emptyMap()
    private val listeners = LinkedHashSet<() -> Unit>()
    private var registered = false
    private lateinit var la: LauncherApps
    private lateinit var um: UserManager

    fun onChange(cb: () -> Unit) { listeners += cb }
    fun offChange(cb: () -> Unit) { listeners -= cb }
    operator fun get(key: String): App? = byKey[key]

    fun keyOf(c: ComponentName, user: UserHandle): String {
        val serial = if (::um.isInitialized) um.getSerialNumberForUser(user) else 0L
        return c.flattenToShortString() + "#" + serial
    }

    fun init(ctx: Context) {
        val app = ctx.applicationContext
        la = app.getSystemService(LauncherApps::class.java)
        um = app.getSystemService(UserManager::class.java)
        if (!registered) {
            registered = true
            la.registerCallback(object : LauncherApps.Callback() {
                override fun onPackageRemoved(packageName: String?, user: UserHandle?) = reload(app)
                override fun onPackageAdded(packageName: String?, user: UserHandle?) = reload(app)
                override fun onPackageChanged(packageName: String?, user: UserHandle?) { icons.evictAll(); reload(app) }
                override fun onPackagesAvailable(packageNames: Array<out String>?, user: UserHandle?, replacing: Boolean) = reload(app)
                override fun onPackagesUnavailable(packageNames: Array<out String>?, user: UserHandle?, replacing: Boolean) = reload(app)
            }, ui)
        }
        reload(app)
    }

    fun reload(ctx: Context) {
        thread(name = "mg-apps") {
            val col = Collator.getInstance(Locale("uk", "UA")).apply { strength = Collator.PRIMARY }
            val out = ArrayList<App>()
            for (user in la.profiles) {
                val acts = try { la.getActivityList(null, user) } catch (_: Exception) { emptyList() }
                for (a in acts) {
                    if (a.componentName.className == LauncherActivity::class.java.name) continue   // Mg Share лишається
                    out += App(keyOf(a.componentName, user), a.label?.toString()?.trim() ?: a.componentName.packageName, a.componentName, user, a)
                }
            }
            out.sortWith { x, y -> col.compare(x.label, y.label) }
            ui.post {
                list = out
                byKey = out.associateBy { it.key }
                listeners.toList().forEach { it() }
            }
        }
    }

    // ---------------- іконки ----------------
    // на слабкому телефоні купа застосунку мала — кеш іконок не більше її шостої частини
    private val icons = object : LruCache<String, Bitmap>(Perf.iconCache) {
        override fun sizeOf(key: String, value: Bitmap) = value.byteCount
    }
    private val loading = HashSet<String>()

    /** Зростає, коли змінюється набір готових іконок — за ним сторінки головного екрана знають, що треба перемалюватись */
    var iconGen = 0
        private set

    fun clearIcons() { icons.evictAll(); iconGen++ }

    // іконки готуємо у двох фонових потоках (а не по потоку на кожну — при відкритті списку їх були б сотні)
    private val loader = java.util.concurrent.Executors.newFixedThreadPool(2) { r ->
        Thread({ android.os.Process.setThreadPriority(android.os.Process.THREAD_PRIORITY_BACKGROUND); r.run() }, "mg-icon").apply { isDaemon = true }
    }

    /** Іконка потрібного розміру; якщо ще не готова — null, а коли буде — onReady() */
    fun icon(app: App, size: Int, onReady: () -> Unit): Bitmap? {
        val k = app.key + "|" + size + "|" + Prefs.iconStyle + "|" + Mg.light + "|" + (if (Prefs.iconStyle == "themed") Mg.accent else 0)
        icons.get(k)?.let { return it }
        synchronized(loading) { if (!loading.add(k)) return null }
        val style = Prefs.iconStyle
        loader.execute {
            val bmp = try { render(app.info.getIcon(0), size, style) } catch (_: Exception) { null }
            ui.post {
                synchronized(loading) { loading.remove(k) }
                if (bmp != null) { icons.put(k, bmp); iconGen++; onReady() }
            }
        }
        return null
    }

    private val ip = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)

    /** Скруглений «squircle»-квадрат як у доку mgOS (адаптивні іконки — під нашою маскою) */
    fun render(d: Drawable, size: Int, style: String): Bitmap {
        val raw = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
        val rc = Canvas(raw)
        var adaptive = false
        if (d is AdaptiveIconDrawable) {
            adaptive = true
            val inset = (size * 0.25f).roundToInt()
            val mono = if (style == "themed" && Build.VERSION.SDK_INT >= 33) d.monochrome else null
            if (mono != null) {
                rc.drawColor(if (Mg.light) Mg.argb(1f, 236, 236, 240) else Mg.argb(1f, 32, 32, 38))
                mono.setBounds(-inset, -inset, size + inset, size + inset)
                mono.setTint(if (Mg.light) Mg.accentPx(0.5, 0.42) else Mg.accentPx(0.5, 0.7))
                mono.draw(rc)
            } else {
                d.background?.let { it.setBounds(-inset, -inset, size + inset, size + inset); it.draw(rc) }
                d.foreground?.let { it.setBounds(-inset, -inset, size + inset, size + inset); it.draw(rc) }
                if (style == "themed") tintDuo(raw)
            }
        } else {
            d.setBounds(0, 0, size, size)
            d.draw(rc)
            if (style == "themed") tintDuo(raw)
        }
        var src = raw
        if (style == "pixel") {
            // «піксельні» іконки: 18×18 і назад без згладжування — у стилі піксельних шапок
            val n = 18
            val small = Bitmap.createScaledBitmap(raw, n, n, true)
            src = Bitmap.createScaledBitmap(small, size, size, false)
            small.recycle()
        }
        if (!adaptive && style != "pixel") return src
        val out = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
        val c = Canvas(out)
        ip.shader = BitmapShader(src, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP)
        val r = size * if (style == "pixel") 0.18f else 0.26f
        c.drawRoundRect(RectF(0f, 0f, size.toFloat(), size.toFloat()), r, r, ip)
        ip.shader = null
        if (src !== raw) src.recycle()
        raw.recycle()
        return out
    }

    /** Без монохромного шару: знебарвлюємо й підфарбовуємо в акцент */
    private fun tintDuo(b: Bitmap) {
        val tmp = b.copy(Bitmap.Config.ARGB_8888, false)
        val c = Canvas(b)
        b.eraseColor(0)
        val acc = Mg.accent
        val r = android.graphics.Color.red(acc) / 255f
        val g = android.graphics.Color.green(acc) / 255f
        val bl = android.graphics.Color.blue(acc) / 255f
        val cm = ColorMatrix(floatArrayOf(
            0.33f * r, 0.59f * r, 0.11f * r, 0f, 40f * r,
            0.33f * g, 0.59f * g, 0.11f * g, 0f, 40f * g,
            0.33f * bl, 0.59f * bl, 0.11f * bl, 0f, 40f * bl,
            0f, 0f, 0f, 1f, 0f))
        val p = Paint(Paint.FILTER_BITMAP_FLAG).apply { colorFilter = ColorMatrixColorFilter(cm) }
        c.drawBitmap(tmp, 0f, 0f, p)
        tmp.recycle()
    }

    // ---------------- дії ----------------
    fun launchViewRect(ctx: Context, app: App, v: View, r: RectF) {
        val loc = IntArray(2)
        v.getLocationOnScreen(loc)
        val b = Rect((loc[0] + r.left).roundToInt(), (loc[1] + r.top).roundToInt(), (loc[0] + r.right).roundToInt(), (loc[1] + r.bottom).roundToInt())
        val opts = ActivityOptions.makeClipRevealAnimation(v, r.left.roundToInt(), r.top.roundToInt(), r.width().roundToInt(), r.height().roundToInt()).toBundle()
        try {
            la.startMainActivity(app.component, app.user, b, opts)
        } catch (_: Exception) {
            Toast.makeText(ctx, "Не вдалося відкрити ${app.label}", Toast.LENGTH_SHORT).show()
        }
    }

    fun info(ctx: Context, app: App) {
        try { la.startAppDetailsActivity(app.component, app.user, null, null) } catch (_: Exception) {}
    }

    fun uninstall(ctx: Context, app: App) {
        val i = Intent(Intent.ACTION_DELETE, Uri.fromParts("package", app.pkg, null))
            .putExtra(Intent.EXTRA_USER, app.user)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        try { ctx.startActivity(i) } catch (_: Exception) {}
    }

    fun isSystem(app: App): Boolean =
        (app.info.applicationInfo.flags and android.content.pm.ApplicationInfo.FLAG_SYSTEM) != 0

    fun shortcuts(app: App): List<ShortcutInfo> {
        if (!la.hasShortcutHostPermission()) return emptyList()
        return try {
            val q = LauncherApps.ShortcutQuery()
                .setPackage(app.pkg)
                .setActivity(app.component)
                .setQueryFlags(LauncherApps.ShortcutQuery.FLAG_MATCH_DYNAMIC or LauncherApps.ShortcutQuery.FLAG_MATCH_MANIFEST or LauncherApps.ShortcutQuery.FLAG_MATCH_PINNED)
            (la.getShortcuts(q, app.user) ?: emptyList()).filter { it.isEnabled }.sortedBy { it.rank }.take(4)
        } catch (_: Exception) { emptyList() }
    }

    fun startShortcut(s: ShortcutInfo) {
        try { la.startShortcut(s, null, null) } catch (_: Exception) {}
    }

    /** Застосунок, що відкриває інтент (для доку за замовчуванням) */
    fun resolve(ctx: Context, i: Intent): App? {
        val ri = ctx.packageManager.resolveActivity(i, 0) ?: return null
        val pkg = ri.activityInfo?.packageName ?: return null
        return list.firstOrNull { it.pkg == pkg && !it.work }
    }
}
