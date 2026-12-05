package os.mg.launcher

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.widget.Toast
import kotlin.math.abs
import kotlin.math.pow
import kotlin.math.roundToLong

/** Калькулятор у пошуку (як у runner mgOS): + − × ÷ ^ %, дужки, кома як роздільник */
object Calc {
    fun eval(src: String): String? {
        val s = src.replace(',', '.').replace('×', '*').replace('÷', '/').replace('−', '-').replace(" ", "")
        if (s.isEmpty() || s.none { it in "+-*/^%(" } || s.any { !(it.isDigit() || it in "+-*/^%().") }) return null
        if (!s.any { it.isDigit() }) return null
        return try {
            val p = Parser(s)
            val v = p.expr()
            if (p.i != s.length || v.isNaN() || v.isInfinite()) null else fmt(v)
        } catch (_: Exception) { null }
    }

    private fun fmt(v: Double): String {
        if (abs(v - v.roundToLong()) < 1e-9 && abs(v) < 1e15) return v.roundToLong().toString()
        return "%.10g".format(java.util.Locale.ROOT, v).trimEnd('0').trimEnd('.')
    }

    private class Parser(val s: String) {
        var i = 0
        fun expr(): Double {
            var v = term()
            while (i < s.length && (s[i] == '+' || s[i] == '-')) { val op = s[i++]; val r = term(); v = if (op == '+') v + r else v - r }
            return v
        }
        fun term(): Double {
            var v = factor()
            while (i < s.length && (s[i] == '*' || s[i] == '/')) { val op = s[i++]; val r = factor(); v = if (op == '*') v * r else v / r }
            return v
        }
        fun factor(): Double {
            var v = unary()
            if (i < s.length && s[i] == '^') { i++; v = v.pow(factor()) }
            return v
        }
        fun unary(): Double {
            if (i < s.length && s[i] == '-') { i++; return -unary() }
            if (i < s.length && s[i] == '+') { i++; return unary() }
            var v = atom()
            while (i < s.length && s[i] == '%') { i++; v /= 100 }
            return v
        }
        fun atom(): Double {
            if (i < s.length && s[i] == '(') {
                i++
                val v = expr()
                if (i < s.length && s[i] == ')') i++
                return v
            }
            val st = i
            while (i < s.length && (s[i].isDigit() || s[i] == '.')) i++
            if (st == i) throw IllegalArgumentException()
            return s.substring(st, i).toDouble()
        }
    }

    fun copy(ctx: Context, text: String) {
        ctx.getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText("mgOS", text))
        Toast.makeText(ctx, "Скопійовано: $text", Toast.LENGTH_SHORT).show()
    }
}
