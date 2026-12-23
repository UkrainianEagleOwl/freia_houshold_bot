// Server-side texts: error messages and bot messages. Ukrainian is the main language.
export type Lang = "uk" | "en" | "de";
export const LANGS: Lang[] = ["uk", "en", "de"];
export const asLang = (v: unknown): Lang => (LANGS.includes(v as Lang) ? (v as Lang) : "uk");

// Errors are thrown in English and translated just before they are sent.
const ERRORS: Record<string, { uk: string; de: string }> = {
  "Open the app from Telegram": { uk: "Відкрий застосунок через Telegram", de: "Öffne die App über Telegram" },
  "Not signed by Telegram": { uk: "Вхід не підтверджено Telegram", de: "Nicht von Telegram bestätigt" },
  "Bad signature": { uk: "Вхід не підтверджено Telegram", de: "Nicht von Telegram bestätigt" },
  "Bad user data": { uk: "Вхід не підтверджено Telegram", de: "Nicht von Telegram bestätigt" },
  "Login expired, reopen the app": { uk: "Сесія застаріла, відкрий застосунок ще раз", de: "Sitzung abgelaufen, öffne die App neu" },
  "This app is private": { uk: "Це приватний застосунок 🐾", de: "Diese App ist privat 🐾" },
  "Please fill in all fields": { uk: "Заповни всі поля", de: "Bitte alle Felder ausfüllen" },
  "Text is too long": { uk: "Задовгий текст", de: "Text ist zu lang" },
  "Invalid JSON": { uk: "Щось пішло не так", de: "Etwas ist schiefgelaufen" },
  "Date must look like 2026-12-31": { uk: "Неправильна дата", de: "Ungültiges Datum" },
  "Unknown person": { uk: "Невідома людина", de: "Unbekannte Person" },
  "Unknown status": { uk: "Невідомий статус", de: "Unbekannter Status" },
  "Unknown emoji": { uk: "Невідомий емодзі", de: "Unbekanntes Emoji" },
  "Unknown move": { uk: "Такого ходу немає", de: "Diesen Zug gibt es nicht" },
  "Unknown language": { uk: "Невідома мова", de: "Unbekannte Sprache" },
  "Task not found": { uk: "Справу не знайдено", de: "Aufgabe nicht gefunden" },
  "Item not found": { uk: "Покупку не знайдено", de: "Artikel nicht gefunden" },
  "Proposal not found": { uk: "Пропозицію не знайдено", de: "Vorschlag nicht gefunden" },
  "Already answered": { uk: "Уже є відповідь", de: "Schon beantwortet" },
  "Dish not found": { uk: "Страву не знайдено", de: "Gericht nicht gefunden" },
  "Unknown option": { uk: "Невідомий варіант", de: "Unbekannte Option" },
  "List not found": { uk: "Список не знайдено", de: "Liste nicht gefunden" },
  "Keep at least one list": { uk: "Має лишитися хоча б один список", de: "Mindestens eine Liste muss bleiben" },
  "Only JPEG, PNG, WebP or HEIC photos": { uk: "Лише фото JPEG, PNG, WebP або HEIC", de: "Nur Fotos als JPEG, PNG, WebP oder HEIC" },
  "Photo is too big (max 8 MB)": { uk: "Фото завелике (макс. 8 МБ)", de: "Foto ist zu groß (max. 8 MB)" },
  "No photo": { uk: "Фото немає", de: "Kein Foto" },
  "Connect Todoist first": { uk: "Спершу підключи Todoist", de: "Verbinde zuerst Todoist" },
  "Todoist did not accept the token": { uk: "Todoist не прийняв токен", de: "Todoist hat den Token nicht akzeptiert" },
  "Todoist is not responding": { uk: "Todoist не відповідає", de: "Todoist antwortet nicht" },
  "Unknown priority": { uk: "Невідомий пріоритет", de: "Unbekannte Priorität" },
  "Too many labels": { uk: "Забагато міток (макс. 8)", de: "Zu viele Labels (max. 8)" },
  "Too many items": { uk: "Забагато пунктів", de: "Zu viele Einträge" },
  "Unknown repeat": { uk: "Невідоме повторення", de: "Unbekannte Wiederholung" },
  "Bad reminder time": { uk: "Неправильний час нагадування", de: "Ungültige Erinnerungszeit" },
  "Area not found": { uk: "Область не знайдено", de: "Bereich nicht gefunden" },
  "Unknown color": { uk: "Невідомий колір", de: "Unbekannte Farbe" },
  "Calendar is not responding": { uk: "Календар не відповідає", de: "Kalender antwortet nicht" },
  "Calendar link does not work": { uk: "Посилання на календар не працює", de: "Kalender-Link funktioniert nicht" },
  "Calendar is too big": { uk: "Календар завеликий", de: "Kalender ist zu groß" },
  "ALLOWED_USER_IDS must be numeric Telegram IDs": {
    uk: "Налаштування: в ALLOWED_USER_IDS мають бути числові ID Telegram (з @userinfobot), а не @імена",
    de: "Einstellung: ALLOWED_USER_IDS braucht numerische Telegram-IDs (von @userinfobot), keine @Namen",
  },
  "Not found": { uk: "Не знайдено", de: "Nicht gefunden" },
  "Something went wrong": { uk: "Щось пішло не так", de: "Etwas ist schiefgelaufen" },
  "Server not configured": { uk: "Сервер ще не налаштовано", de: "Server ist noch nicht eingerichtet" },
};
export function trError(lang: Lang, msg: string): string {
  if (lang === "en") return msg;
  return ERRORS[msg]?.[lang] ?? msg;
}

const BOT = {
  test: { uk: "🔔 Перевірка: сповіщення працюють! 🐾", en: "🔔 Test: notifications work! 🐾", de: "🔔 Test: Benachrichtigungen funktionieren! 🐾" },
  proposal: { uk: "💌 {name}: «{text}»", en: "💌 {name}: “{text}”", de: "💌 {name}: „{text}“" },
  ans_yes: { uk: "😍 Так!", en: "😍 Yes!", de: "😍 Ja!" },
  ans_no: { uk: "🙅 Ні", en: "🙅 No", de: "🙅 Nein" },
  ans_home: { uk: "🏡 Вирішимо вдома", en: "🏡 Let's decide at home", de: "🏡 Entscheiden wir zu Hause" },
  proposalAnswered: { uk: "💌 «{text}»\n{name}: {answer}", en: "💌 “{text}”\n{name}: {answer}", de: "💌 „{text}“\n{name}: {answer}" },
  yourAnswer: { uk: "Твоя відповідь: {answer}", en: "Your answer: {answer}", de: "Deine Antwort: {answer}" },
  alreadyAnswered: { uk: "Уже є відповідь 🐾", en: "Already answered 🐾", de: "Schon beantwortet 🐾" },
  open: { uk: "🏡 Відкрити наш дім", en: "🏡 Open our home", de: "🏡 Unser Zuhause öffnen" },
  openTask: { uk: "🐾 Відкрити справу", en: "🐾 Open the task", de: "🐾 Aufgabe öffnen" },
  due: { uk: "📅 Термін: {date}", en: "📅 Due: {date}", de: "📅 Fällig: {date}" },
  today: { uk: "сьогодні", en: "today", de: "heute" },
  tomorrow: { uk: "завтра", en: "tomorrow", de: "morgen" },
  start: {
    uk: "Привіт! 🐾 Фрея, панда і пугач уже чекають. Я напишу, коли для тебе буде щось нове.",
    en: "Hi! 🐾 Freia, the panda and the eagle-owl are waiting. I'll ping you when there's something new for you.",
    de: "Hallo! 🐾 Freia, der Panda und der Uhu warten schon. Ich melde mich, wenn es etwas Neues für dich gibt.",
  },
  private: {
    uk: "Вибач, це приватний сімейний застосунок 🐾",
    en: "Sorry, this is a private family app 🐾",
    de: "Sorry, das ist eine private Familien-App 🐾",
  },
  newTask: { uk: "🐾 {name} доручає тобі справу:", en: "🐾 {name} has a task for you:", de: "🐾 {name} hat eine Aufgabe für dich:" },
  done: { uk: "🎉 {name} виконує твою справу ✅", en: "🎉 {name} finished your task ✅", de: "🎉 {name} hat deine Aufgabe erledigt ✅" },
  comment: { uk: "💬 {name} коментує справу:", en: "💬 {name} commented on a task:", de: "💬 {name} hat eine Aufgabe kommentiert:" },
  rpsChallenge: {
    uk: "✊✌️✋ {name} кидає тобі виклик: камінь-ножиці-папір! Хто програє, той і робить 😼",
    en: "✊✌️✋ {name} challenges you to rock-paper-scissors! Loser does the task 😼",
    de: "✊✌️✋ {name} fordert dich zu Schere-Stein-Papier heraus! Wer verliert, macht's 😼",
  },
  rpsYouLose: {
    uk: "😿 Камінь-ножиці-папір: перемога за {name}. Справа твоя!",
    en: "😿 Rock-paper-scissors: {name} won. The task is yours!",
    de: "😿 Schere-Stein-Papier: {name} hat gewonnen. Die Aufgabe ist deine!",
  },
  rpsYouWin: {
    uk: "🎉 Камінь-ножиці-папір: перемога твоя! Справу робить {name}.",
    en: "🎉 Rock-paper-scissors: you won! {name} does the task.",
    de: "🎉 Schere-Stein-Papier: du hast gewonnen! {name} macht die Aufgabe.",
  },
  reminder: {
    uk: "🦉 Угу! Пугач нагадує про справу:",
    en: "🦉 Hoo! The eagle-owl reminds you about a task:",
    de: "🦉 Uhu! Der Uhu erinnert dich an eine Aufgabe:",
  },
  rpsTie: {
    uk: "🤝 Камінь-ножиці-папір: нічия! Ще раз?",
    en: "🤝 Rock-paper-scissors: it's a tie! Again?",
    de: "🤝 Schere-Stein-Papier: unentschieden! Nochmal?",
  },
};
export type BotKey = keyof typeof BOT;
export function bot(lang: Lang, key: BotKey, vars: Record<string, string> = {}): string {
  return BOT[key][lang].replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? "");
}
