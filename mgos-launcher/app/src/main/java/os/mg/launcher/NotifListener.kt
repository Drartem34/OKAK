package os.mg.launcher

import android.app.Notification
import android.content.ComponentName
import android.content.Context
import android.provider.Settings
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification

/**
 * Доступ до сповіщень: лічильник «N сповіщень» у центрі керування, крапки під іконками
 * і — головне — MediaSession усіх плеєрів (як MPRIS у mgOS) для музичного блоку.
 */
class NotifListener : NotificationListenerService() {
    data class Item(val key: String, val pkg: String, val title: String, val text: String, val time: Long)

    override fun onListenerConnected() {
        instance = this
        connected = true
        rebuild()
        Media.refresh(applicationContext)
    }

    override fun onListenerDisconnected() {
        connected = false
        instance = null
        items = emptyList(); pkgs = emptySet()
        fire()
    }

    override fun onNotificationPosted(sbn: StatusBarNotification?) = rebuild()
    override fun onNotificationRemoved(sbn: StatusBarNotification?) = rebuild()

    private fun rebuild() {
        val all = try { activeNotifications ?: emptyArray() } catch (_: Exception) { emptyArray() }
        val out = ArrayList<Item>()
        val ps = HashSet<String>()
        for (s in all) {
            val n = s.notification
            if (!s.isClearable && n.category != Notification.CATEGORY_MESSAGE) continue
            if (n.flags and Notification.FLAG_GROUP_SUMMARY != 0) continue
            val ex = n.extras
            val title = ex.getCharSequence(Notification.EXTRA_TITLE)?.toString() ?: ""
            val text = ex.getCharSequence(Notification.EXTRA_TEXT)?.toString() ?: ""
            if (title.isBlank() && text.isBlank()) continue
            out += Item(s.key, s.packageName, title, text, s.postTime)
            ps += s.packageName
        }
        out.sortByDescending { it.time }
        items = out
        pkgs = ps
        fire()
    }

    companion object {
        @Volatile var instance: NotifListener? = null
        @Volatile var connected = false
        @Volatile var items: List<Item> = emptyList()
        @Volatile var pkgs: Set<String> = emptySet()
        private val listeners = LinkedHashSet<() -> Unit>()

        fun onChange(cb: () -> Unit) { synchronized(listeners) { listeners += cb } }
        fun offChange(cb: () -> Unit) { synchronized(listeners) { listeners -= cb } }
        private fun fire() {
            val l = synchronized(listeners) { listeners.toList() }
            android.os.Handler(android.os.Looper.getMainLooper()).post { l.forEach { it() } }
        }

        fun component(ctx: Context) = ComponentName(ctx, NotifListener::class.java)

        private var gAt = 0L
        private var gVal = false

        /** Читання Settings.Secure — IPC; блок годинника питає це на кожен кадр, тож кешуємо на 2 с */
        fun granted(ctx: Context): Boolean {
            val now = android.os.SystemClock.uptimeMillis()
            if (gAt != 0L && now - gAt < 2000) return gVal
            val s = Settings.Secure.getString(ctx.contentResolver, "enabled_notification_listeners")
            val me = component(ctx)
            gVal = s != null && s.split(':').any { ComponentName.unflattenFromString(it) == me }
            gAt = now
            return gVal
        }

        /** Після повернення з налаштувань доступу — перечитати одразу */
        fun recheck() { gAt = 0L }
    }
}
