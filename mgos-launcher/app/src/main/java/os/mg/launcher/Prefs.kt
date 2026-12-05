package os.mg.launcher

import android.content.Context
import android.content.SharedPreferences

/** Налаштування й розкладка домашнього екрана (SharedPreferences, як settings.json у mgOS) */
object Prefs {
    private lateinit var sp: SharedPreferences

    fun init(ctx: Context) {
        if (!::sp.isInitialized) sp = ctx.getSharedPreferences("mgos", Context.MODE_PRIVATE)
    }

    private fun str(k: String, d: String) = sp.getString(k, d) ?: d
    private fun put(k: String, v: String) = sp.edit().putString(k, v).apply()
    private fun putI(k: String, v: Int) = sp.edit().putInt(k, v).apply()
    private fun putB(k: String, v: Boolean) = sp.edit().putBoolean(k, v).apply()

    /** "dark" | "light" */
    var theme: String get() = str("theme", "dark"); set(v) = put("theme", v)
    /** "wall" — зі шпалер, "system" — Material You, "custom" — свій відтінок */
    var accentMode: String get() = str("accent_mode", "wall"); set(v) = put("accent_mode", v)
    var customHue: Int get() = sp.getInt("custom_hue", 280); set(v) = putI("custom_hue", v)
    /** Стиль піксельних шапок: waves | rain | eq | life */
    var headerStyle: String get() = str("header_style", "waves"); set(v) = put("header_style", v)
    /** Ефекти: 0 — Економ, 1 — Баланс, 2 — Макс. На слабкому залізі за замовчуванням — Економ */
    var effects: Int get() = sp.getInt("effects", if (Perf.weak) 0 else 1); set(v) = putI("effects", v)
    /** true — блок годинника закріплений на головному (відсуває іконки), false — виїжджає з бульбашки поверх іконок */
    var cardPinned: Boolean get() = sp.getBoolean("card_pinned", false); set(v) = putB("card_pinned", v)
    /** Лише для закріпленого режиму: чи був блок розгорнутий */
    var cardOpen: Boolean get() = sp.getBoolean("card_open", false); set(v) = putB("card_open", v)
    var cols: Int get() = sp.getInt("cols", 4); set(v) = putI("cols", v)
    var labels: Boolean get() = sp.getBoolean("labels", true); set(v) = putB("labels", v)
    /** Іконки: orig | themed | pixel */
    var iconStyle: String get() = str("icon_style", "orig"); set(v) = put("icon_style", v)
    /** Системний статус-бар над топбаром mgOS (за замовчуванням схований — інакше час і батарея двічі) */
    var statusBar: Boolean get() = sp.getBoolean("status_bar", false); set(v) = putB("status_bar", v)
    /** Рамка доку: accent | subtle */
    var dockBorder: String get() = str("dock_border", "subtle"); set(v) = put("dock_border", v)
    var dockStats: Boolean get() = sp.getBoolean("dock_stats", true); set(v) = putB("dock_stats", v)
    /** Mg Share: ПК бачить телефон і може слати файли, поки відкритий головний екран */
    var shareHome: Boolean get() = sp.getBoolean("share_home", true); set(v) = putB("share_home", v)
    var welcomed: Boolean get() = sp.getBoolean("welcomed", false); set(v) = putB("welcomed", v)
    var seeded: Boolean get() = sp.getBoolean("seeded", false); set(v) = putB("seeded", v)

    // живі шпалери
    var wpStyle: String get() = str("wp_style", "waves"); set(v) = put("wp_style", v)
    var wpCell: Int get() = sp.getInt("wp_cell", 6); set(v) = putI("wp_cell", v)

    // фокус-таймер
    var focusEnd: Long get() = sp.getLong("focus_end", 0); set(v) = sp.edit().putLong("focus_end", v).apply()
    var focusMin: Int get() = sp.getInt("focus_min", 0); set(v) = putI("focus_min", v)

    // збережений акцент (для живих шпалер і швидкого старту)
    var accH: Float get() = sp.getFloat("acc_h", 280f); set(v) = sp.edit().putFloat("acc_h", v).apply()
    var accS: Float get() = sp.getFloat("acc_s", 0.7f); set(v) = sp.edit().putFloat("acc_s", v).apply()
    var accL: Float get() = sp.getFloat("acc_l", 0.55f); set(v) = sp.edit().putFloat("acc_l", v).apply()
    var hueLo: Float get() = sp.getFloat("hue_lo", -15f); set(v) = sp.edit().putFloat("hue_lo", v).apply()
    var hueHi: Float get() = sp.getFloat("hue_hi", 15f); set(v) = sp.edit().putFloat("hue_hi", v).apply()

    // розкладка
    var home: List<String>
        get() = str("home", "").split('\n').filter { it.isNotBlank() }
        set(v) = put("home", v.joinToString("\n"))
    var dock: List<String>
        get() = str("dock", "").split('\n').filter { it.isNotBlank() }
        set(v) = put("dock", v.joinToString("\n"))

    fun register(l: SharedPreferences.OnSharedPreferenceChangeListener) = sp.registerOnSharedPreferenceChangeListener(l)
    fun unregister(l: SharedPreferences.OnSharedPreferenceChangeListener) = sp.unregisterOnSharedPreferenceChangeListener(l)
}
