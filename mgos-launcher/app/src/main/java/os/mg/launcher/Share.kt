package os.mg.launcher

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.OpenableColumns
import android.widget.Toast
import java.util.concurrent.CopyOnWriteArrayList
import kotlin.concurrent.thread

/**
 * Вбудований Mg Share: свої ПК, присутність у мережі, надсилання й прийом.
 * Телефон «видно» ПК, лише поки щось тримає присутність: вікно Mg Share або головний екран
 * (якщо в налаштуваннях увімкнено «Приймати на головному»). Ніяких служб і фону.
 */
object Share {
    lateinit var app: Context
        private set
    lateinit var store: ShareStore
        private set
    val devices = CopyOnWriteArrayList<ShareDevice>()
    private lateinit var recv: ShareReceiver
    private val ui = Handler(Looper.getMainLooper())

    /** Поточна передача (↑ на ПК або ↓ з ПК) */
    class Transfer(val up: Boolean, val peer: String, @Volatile var name: String, @Volatile var pct: Int,
                   val index: Int = 1, val count: Int = 1)
    @Volatile var transfer: Transfer? = null
        private set
    @Volatile var sending = false
        private set

    /** Останнє повідомлення («Надіслано на …», «Отримано від …») */
    var message: String? = null
        private set
    var messageOk = true
        private set
    var messageAt = 0L
        private set

    class Got(val from: String, val name: String, val uri: Uri, val mime: String)
    /** Отримані за цей запуск файли (новіші — першими) */
    val got = ArrayList<Got>()

    fun init(ctx: Context) {
        if (::app.isInitialized) return
        app = ctx.applicationContext
        store = ShareStore(app)
        devices.addAll(store.devices())
        recv = ShareReceiver(app, store, { devices }) { e -> ui.post { onRecv(e) } }
    }

    // ---------------- слухачі ----------------
    private val listeners = ArrayList<() -> Unit>()
    fun onChange(cb: () -> Unit) { if (cb !in listeners) listeners += cb }
    fun offChange(cb: () -> Unit) { listeners -= cb }
    private val fireNow = Runnable { for (l in listeners.toList()) l() }
    private fun fire() { ui.removeCallbacks(fireNow); ui.post(fireNow) }

    val anyOnline get() = devices.any { it.online }

    /** Короткий підсумок для центру керування */
    fun summary(): String {
        transfer?.let { t -> return (if (t.up) "↑ " else "↓ ") + t.name + if (t.pct >= 0) " · ${t.pct}%" else "" }
        if (devices.isEmpty()) return "Додай ПК через QR"
        val on = devices.filter { it.online }
        return when {
            on.size == 1 -> "${on[0].name} · на зв'язку"
            on.size > 1 -> "${on.size} пристрої на зв'язку"
            active -> "Шукаю ${devices.first().name}…"
            else -> devices.joinToString(", ") { it.name }
        }
    }

    // ---------------- присутність ----------------
    private var holders = 0
    @Volatile private var active = false
    @Volatile private var gen = 0
    private val kick = Object()
    private val stopLater = Runnable { stopNow() }

    /** Хтось (вікно Mg Share / головний екран) хоче, щоб ПК бачив телефон */
    fun acquire() {
        holders++
        ui.removeCallbacks(stopLater)
        if (!active) startNow() else refreshSoon()
    }

    /** Відпускаємо з затримкою: перехід «головний → вікно Mg Share» не смикає ПК «бувай/привіт» */
    fun release() {
        holders = (holders - 1).coerceAtLeast(0)
        if (holders == 0) { ui.removeCallbacks(stopLater); ui.postDelayed(stopLater, 1500) }
    }

    fun refreshSoon() = synchronized(kick) { kick.notifyAll() }

    private fun startNow() {
        active = true
        if (devices.isNotEmpty()) recv.start()
        val my = ++gen
        thread(name = "mg-presence", isDaemon = true) {
            while (active && gen == my) {
                refresh(my)
                // чекаємо 15 с або поштовх (новий пристрій, відкрили вікно) — без опитування щочверть секунди
                synchronized(kick) { if (active && gen == my) kick.wait(15000) }
            }
        }
    }

    private fun stopNow() {
        if (!active) return
        active = false
        gen++
        synchronized(kick) { kick.notifyAll() }
        recv.stop()
        val on = devices.filter { it.online }
        if (!sending && on.isNotEmpty()) thread(isDaemon = true) { on.forEach { ShareLink.bye(store, it) } }
        devices.forEach { it.online = false }
        fire()
    }

    /** Прийом не працює: порт 47812 зайняв інший застосунок (найчастіше — окремий Mg Share) */
    val portBusy: Boolean get() = active && devices.isNotEmpty() && ::recv.isInitialized && !recv.running

    private fun refresh(my: Int) {
        val list = devices.toList()
        if (list.isEmpty()) return
        // порт міг звільнитись (закрили окремий Mg Share) — пробуємо знову
        if (!recv.running) { recv.start(); if (recv.running) fire() }
        val found = ShareLink.discover(store, list)
        var changed = false
        var moved = false
        for (d in list) {
            if (!active || gen != my) return
            found[d.id]?.let { ip -> if (d.ip != ip) { d.ip = ip; d.port = ShareLink.PC_PORT; moved = true } }
            val was = d.online
            val name = d.name
            d.online = d.ip.isNotEmpty() && ShareLink.hello(store, d)
            if (was != d.online) changed = true
            if (name != d.name) moved = true
        }
        // на диск — лише коли ПК змінив адресу чи назву (а не кожні 15 с)
        if (moved) store.save(list)
        if (changed || moved) fire()
    }

    // ---------------- з'єднання / забути ----------------
    fun pair(url: String, done: (String?) -> Unit) {
        thread(isDaemon = true) {
            try {
                val d = ShareLink.pair(store, url.trim())
                devices.removeAll { it.id == d.id }
                devices += d
                store.save(devices)
                d.online = ShareLink.hello(store, d)
                if (active) recv.start()
                fire()
                ui.post { done(null) }
            } catch (e: Exception) {
                ui.post { done(e.message ?: "Не вдалося з'єднатись") }
            }
        }
    }

    fun forget(d: ShareDevice) {
        devices.removeAll { it.id == d.id }
        store.save(devices)
        if (devices.isEmpty()) recv.stop()
        fire()
    }

    // ---------------- надсилання ----------------
    fun nameOf(u: Uri): Pair<String, Long> {
        var name = u.lastPathSegment ?: "file"
        var size = -1L
        val cr = app.contentResolver
        runCatching {
            cr.query(u, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)?.use { c ->
                if (c.moveToFirst()) {
                    c.getString(0)?.let { name = it }
                    if (!c.isNull(1)) size = c.getLong(1)
                }
            }
        }
        if (size < 0) size = runCatching { cr.openAssetFileDescriptor(u, "r")?.use { it.length } }.getOrNull() ?: -1L
        return name to size
    }

    fun send(d: ShareDevice, uris: List<Uri>, done: (Boolean) -> Unit = {}) {
        if (sending || uris.isEmpty()) return
        sending = true
        transfer = Transfer(true, d.name, "Шукаю ${d.name}…", -1)
        fire()
        thread(name = "mg-send", isDaemon = true) {
            if (!d.online) {
                ShareLink.discover(store, listOf(d))[d.id]?.let { d.ip = it; d.port = ShareLink.PC_PORT }
                d.online = d.ip.isNotEmpty() && ShareLink.hello(store, d)
            }
            if (!d.online) {
                finish("${d.name} не знайдено — ПК у тій самій Wi-Fi і увімкнений?", false, done)
                return@thread
            }
            var ok = 0
            for ((k, u) in uris.withIndex()) {
                val (name, size) = nameOf(u)
                val tr = Transfer(true, d.name, name, 0, k + 1, uris.size)
                transfer = tr
                fire()
                val r = runCatching {
                    val inp = app.contentResolver.openInputStream(u) ?: error("no stream")
                    if (size < 0) { inp.close(); error("size") }
                    ShareLink.upload(store, d, name, size, inp) { p -> tr.pct = p; fire() }
                }.getOrDefault(false)
                if (r) ok++
            }
            val all = ok == uris.size
            finish(if (all) "Надіслано на ${d.name}" + (if (uris.size > 1) " · ${uris.size}" else "") else "Надіслано $ok з ${uris.size}", all, done)
        }
    }

    /** Посилання або текст на ПК */
    fun sendText(d: ShareDevice, text: String, done: (Boolean) -> Unit = {}) {
        if (sending || text.isBlank()) return
        sending = true
        transfer = Transfer(true, d.name, "Шукаю ${d.name}…", -1)
        fire()
        thread(name = "mg-send", isDaemon = true) {
            if (!d.online) {
                ShareLink.discover(store, listOf(d))[d.id]?.let { d.ip = it; d.port = ShareLink.PC_PORT }
                d.online = d.ip.isNotEmpty() && ShareLink.hello(store, d)
            }
            val ok = d.online && ShareLink.link(store, d, text)
            finish(if (ok) "Надіслано на ${d.name}" else if (!d.online) "${d.name} не знайдено — ПК у тій самій Wi-Fi і увімкнений?" else "${d.name} не прийняв", ok, done)
        }
    }

    private fun finish(msg: String, ok: Boolean, done: (Boolean) -> Unit) {
        ui.post {
            sending = false
            transfer = null
            say(msg, ok)
            done(ok)
        }
    }

    private fun say(msg: String, ok: Boolean, toast: Boolean = true) {
        message = msg; messageOk = ok; messageAt = System.currentTimeMillis()
        if (toast) Toast.makeText(app, msg, Toast.LENGTH_SHORT).show()
        fire()
    }

    // ---------------- прийом ----------------
    private fun onRecv(e: ShareReceiver.Event) {
        when (e) {
            is ShareReceiver.Event.Start -> { transfer = Transfer(false, e.from, e.name, 0); fire() }
            is ShareReceiver.Event.Progress -> { transfer?.pct = e.pct; fire() }
            is ShareReceiver.Event.Failed -> { transfer = null; say("Обірвалось: ${e.name}", false) }
            is ShareReceiver.Event.Done -> {
                transfer = null
                got.add(0, Got(e.from, e.name, e.uri, e.mime))
                while (got.size > 5) got.removeAt(got.size - 1)
                say("Отримано від ${e.from}: ${e.name}", true)
                notify(e.name.hashCode(), "Отримано від ${e.from}", e.name, viewIntent(e.uri, e.mime))
            }
            is ShareReceiver.Event.Link -> {
                if (e.url.isNotEmpty()) {
                    // телефон зараз на головному або у вікні Mg Share — одразу відкриваємо, як «надіслати на телефон»
                    val i = Intent(Intent.ACTION_VIEW, Uri.parse(e.url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    runCatching { app.startActivity(i) }.onFailure {
                        notify(e.url.hashCode(), "Посилання від ${e.from}", e.url, i)
                    }
                    say("Посилання від ${e.from}", true, toast = false)
                } else {
                    app.getSystemService(ClipboardManager::class.java)?.setPrimaryClip(ClipData.newPlainText("Mg Share", e.text))
                    say("Текст від ${e.from} — скопійовано", true)
                    notify(e.text.hashCode(), "Текст від ${e.from} — скопійовано", e.text.take(300), null)
                }
            }
        }
    }

    fun viewIntent(uri: Uri, mime: String): Intent =
        Intent(Intent.ACTION_VIEW).setDataAndType(uri, mime)
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)

    fun open(g: Got) {
        runCatching { app.startActivity(viewIntent(g.uri, g.mime)) }
            .onFailure { Toast.makeText(app, "Немає програми, щоб відкрити — файл у Завантаженнях/Mg Share", Toast.LENGTH_SHORT).show() }
    }

    private fun notify(id: Int, title: String, text: String, tap: Intent?) {
        if (Build.VERSION.SDK_INT >= 33 &&
            app.checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return
        val nm = app.getSystemService(NotificationManager::class.java) ?: return
        if (nm.getNotificationChannel("share") == null)
            nm.createNotificationChannel(NotificationChannel("share", "Mg Share", NotificationManager.IMPORTANCE_DEFAULT))
        val b = Notification.Builder(app, "share")
            .setSmallIcon(R.drawable.ic_share_tile)
            .setContentTitle(title)
            .setContentText(text)
            .setStyle(Notification.BigTextStyle().bigText(text))
            .setAutoCancel(true)
        if (tap != null) b.setContentIntent(PendingIntent.getActivity(app, id, tap, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
        runCatching { nm.notify("share", id, b.build()) }
    }
}
