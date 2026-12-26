// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
package com.cipher

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.os.Build
import java.util.Locale

// Sprache der Android-Teile (0.55): dieselbe Wahl wie in der App (Einstellungen → Sprache).
// Die App meldet ihre Wahl über Media.setLang; gemerkt wird sie, damit auch das Klingeln bei geschlossener App passt.
// "auto" = Handy-Sprache (Deutsch/Ukrainisch nur, wenn das Handy so eingestellt ist, sonst Englisch – wie in src/lib/i18n.ts).
object Tr {
  private const val PREFS = "cipher.lang"

  fun setPref(ctx: Context, pref: String) {
    ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString("lang", pref).apply()
    createChannels(ctx) // Kanal-Namen in den Android-Einstellungen mitziehen
  }

  // "de" | "en" | "uk" (Ukrainisch seit 0.101)
  fun lang(ctx: Context): String =
    when (val p = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("lang", "auto")) {
      "de", "en", "uk" -> p
      else -> when (Locale.getDefault().language.lowercase()) {
        "de" -> "de"
        "uk" -> "uk"
        else -> "en"
      }
    }

  fun en(ctx: Context): Boolean = lang(ctx) != "de"

  // Ukrainisch: nachschlagen über den deutschen Text, fehlt er → Englisch
  private val UK = mapOf(
    "Nachrichten" to "Повідомлення",
    "Neue Nachrichten und Kontaktanfragen" to "Нові повідомлення та запити на контакт",
    "Anrufe" to "Дзвінки",
    "Eingehende Anrufe" to "Вхідні дзвінки",
    "Eingehender Anruf" to "Вхідний дзвінок",
    "Erinnerungen" to "Нагадування",
    "Leise Erinnerung an ungelesene Nachrichten" to "Тихе нагадування про непрочитані повідомлення",
    "Abbrechen" to "Скасувати",
    "Drehen" to "Перевернути",
    "Foto aufnehmen" to "Зробити фото",
    "QR-Code in den Rahmen halten" to "Тримай QR-код у рамці",
    "Speichern" to "Зберегти",
    "Speichern geht erst ab Android 10" to "Зберігати можна лише з Android 10",
    "In der Galerie gespeichert (Filme/thalixcrypt)." to "Збережено в галереї (Movies/thalixcrypt).",
    "Speichern hat nicht geklappt." to "Не вдалося зберегти.",
    "Aufnahme" to "Запис",
    "Zeigt an, dass gerade eine Sprachnachricht aufgenommen wird" to "Показує, що зараз записується голосове повідомлення",
    "Sprachnachricht wird aufgenommen" to "Записується голосове повідомлення",
  )

  fun t(ctx: Context, de: String, en: String) =
    when (lang(ctx)) {
      "de" -> de
      "uk" -> UK[de] ?: en
      else -> en
    }

  // 0.12: Kanal "Nachrichten" – klingelt, vibriert und zeigt das Zeichen oben in der Leiste.
  // Der Server schickt nur "Neue Nachricht" (ohne Inhalt, ohne Absender) an diesen Kanal.
  // 0.33: Kanal "Anrufe" – mit Klingelton. Erneutes Anlegen ändert nur Name/Beschreibung.
  fun createChannels(ctx: Context) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
      return
    }
    val nm = ctx.getSystemService(NotificationManager::class.java) ?: return
    val channel = NotificationChannel("messages", t(ctx, "Nachrichten", "Messages"), NotificationManager.IMPORTANCE_HIGH).apply {
      description = t(ctx, "Neue Nachrichten und Kontaktanfragen", "New messages and contact requests")
      enableVibration(true)
      setShowBadge(true)
    }
    nm.createNotificationChannel(channel)
    val calls = NotificationChannel("calls", t(ctx, "Anrufe", "Calls"), NotificationManager.IMPORTANCE_HIGH).apply {
      description = t(ctx, "Eingehende Anrufe", "Incoming calls")
      enableVibration(true)
      vibrationPattern = longArrayOf(0, 800, 600, 800, 600, 800)
      setSound(
        android.media.RingtoneManager.getDefaultUri(android.media.RingtoneManager.TYPE_RINGTONE),
        android.media.AudioAttributes.Builder()
          .setUsage(android.media.AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
          .setContentType(android.media.AudioAttributes.CONTENT_TYPE_SONIFICATION)
          .build(),
      )
    }
    nm.createNotificationChannel(calls)
    // 0.133 (21.11., Wunsch eines Android-Nutzers): Server erinnert nach 1 + 4 Std. an Ungelesenes – leise (User-Wahl)
    val remind = NotificationChannel("reminders", t(ctx, "Erinnerungen", "Reminders"), NotificationManager.IMPORTANCE_LOW).apply {
      description = t(ctx, "Leise Erinnerung an ungelesene Nachrichten", "Quiet reminder about unread messages")
      setShowBadge(true)
    }
    nm.createNotificationChannel(remind)
    // 06.12.: Hinweis während der Aufnahme einer Sprachnachricht (Vordergrund-Dienst, siehe media/RecordService) – still
    val rec = NotificationChannel("recording", t(ctx, "Aufnahme", "Recording"), NotificationManager.IMPORTANCE_LOW).apply {
      description = t(ctx, "Zeigt an, dass gerade eine Sprachnachricht aufgenommen wird", "Shows that a voice message is being recorded")
      setShowBadge(false)
    }
    nm.createNotificationChannel(rec)
  }
}
