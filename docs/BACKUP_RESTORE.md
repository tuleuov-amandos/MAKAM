# Резервное копирование и восстановление

## Neon (Vercel-окружения)

- Neon хранит историю изменений (point-in-time restore) в пределах окна, зависящего от тарифа.
  Восстановление делается созданием ветки Neon на нужный момент времени — исходная база
  не перезаписывается.
- Перед рискованными миграциями дополнительно сделать логический дамп (ниже), используя
  **direct** URL.

## Логический дамп (любой PostgreSQL)

Создать копию (сжатый custom-формат):

```bash
pg_dump "$DIRECT_URL" --format=custom --no-owner --file=makam-$(date +%Y%m%d-%H%M).dump
```

Восстановить **в новую пустую базу** (не поверх рабочей):

```bash
createdb -h <host> -U <user> makam_restore
```

```bash
pg_restore --no-owner --dbname="postgresql://<user>:<password>@<host>:5432/makam_restore" makam-YYYYMMDD-HHMM.dump
```

Проверить данные в `makam_restore`, и только потом, по согласованию, переключить приложение
на восстановленную базу.

## Docker / VPS

Дамп из контейнера `db` на хост:

```bash
docker compose exec -T db pg_dump -U makam -d makam --format=custom --no-owner > makam-$(date +%Y%m%d-%H%M).dump
```

Восстановление в новую базу внутри контейнера:

```bash
docker compose exec -T db psql -U makam -d postgres -c "CREATE DATABASE makam_restore OWNER makam;"
```

```bash
docker compose exec -T db pg_restore -U makam -d makam_restore --no-owner < makam-YYYYMMDD-HHMM.dump
```

Эта процедура проверена на Этапе 0: тестовая запись проекта была выгружена и восстановлена
в отдельную базу.

## Рекомендации для VPS

- Ежедневный дамп по cron, хранение минимум 14 дней.
- Копии хранить вне сервера (S3-совместимое хранилище), желательно в зашифрованном виде.
- Раз в месяц проверять восстановление дампа в отдельную базу.
- Не удалять volume `pgdata` (`docker compose down -v`) на рабочем сервере.
