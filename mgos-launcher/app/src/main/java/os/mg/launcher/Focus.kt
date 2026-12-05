package os.mg.launcher

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator

/** Фокус-таймер 25/5 хв із блоку годинника. Відлік видно в бульбашці, в кінці — сповіщення. */
object Focus {
    val active: Boolean get() = Prefs.focusEnd > System.currentTimeMillis()
    val left: Long get() = (Prefs.focusEnd - System.currentTimeMillis()).coerceAtLeast(0)
    val minutes: Int get() = Prefs.focusMin

    fun start(ctx: Context, min: Int) {
        val end = System.currentTimeMillis() + min * 60_000L
        Prefs.focusEnd = end
        Prefs.focusMin = min
        val am = ctx.getSystemService(AlarmManager::class.java)
        val pi = pending(ctx)
        val exact = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || am.canScheduleExactAlarms()
        if (exact) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, end, pi)
        else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, end, pi)
    }

    fun stop(ctx: Context) {
        Prefs.focusEnd = 0
        ctx.getSystemService(AlarmManager::class.java).cancel(pending(ctx))
    }

    private fun pending(ctx: Context) = PendingIntent.getBroadcast(ctx, 7, Intent(ctx, FocusReceiver::class.java),
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)

    fun fmt(ms: Long): String {
        val s = (ms + 999) / 1000
        return "%d:%02d".format(s / 60, s % 60)
    }
}

class FocusReceiver : BroadcastReceiver() {
    override fun onReceive(ctx: Context, intent: Intent?) {
        Prefs.init(ctx)
        val min = Prefs.focusMin
        Prefs.focusEnd = 0
        val nm = ctx.getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(NotificationChannel("focus", "Фокус-таймер", NotificationManager.IMPORTANCE_HIGH))
        val open = PendingIntent.getActivity(ctx, 0, Intent(ctx, LauncherActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
        val brk = min <= 5
        val n = Notification.Builder(ctx, "focus")
            .setSmallIcon(R.drawable.ic_launcher_fg)
            .setContentTitle(if (brk) "Перерва завершена" else "Фокус $min хв завершено")
            .setContentText(if (brk) "Час повертатися до роботи" else "Можна відпочити 5 хвилин")
            .setContentIntent(open)
            .setAutoCancel(true)
            .build()
        try { nm.notify(25, n) } catch (_: SecurityException) {}
        try {
            ctx.getSystemService(Vibrator::class.java)?.vibrate(VibrationEffect.createWaveform(longArrayOf(0, 120, 80, 120, 80, 220), -1))
        } catch (_: Exception) {}
    }
}
