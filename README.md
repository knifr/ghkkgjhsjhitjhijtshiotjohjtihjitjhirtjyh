# Cloup
Сайт + Telegram-бот + админка (/admin.html).

## Запуск на Render
1. Залей папку в GitHub.
2. Render → New → Web Service → выбери репозиторий (подхватит render.yaml).
3. Environment: ANTHROPIC_API_KEY, TELEGRAM_TOKEN (от @BotFather), ADMIN_PASSWORD.
4. Deploy. Webhook Telegram ставится сам.

Локально: `npm install && ANTHROPIC_API_KEY=... ADMIN_PASSWORD=... npm start`
Команды в боте: /code, /notes, /solve + текст.
