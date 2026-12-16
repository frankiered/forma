# Backup and restore

The free database has no automatic backups. Once a week, do the first one. Before a change to the database, do both.

## 1. Your own export

In Forma: Profile, Your data, "Download the file". It holds all your records, and photos until the file reaches about 4 MB. The file itself says how many photos did not fit (`photosLeftOut`). Keep it somewhere private.

Restore on the same page. Forma first shows what would change, and changes nothing until you confirm. "Add what is missing" keeps what you have. "Replace everything I have" swaps it for the file.

## 2. The whole database

Needs `pg_dump` 17. The password comes from the environment, so it is not in the command or its history.

```
read -rs PGPASSWORD && export PGPASSWORD
pg_dump "host=<pooler host> port=5432 user=postgres.<ref> dbname=postgres sslmode=verify-full sslrootcert=<certificate file>" \
  --data-only --schema=app --schema=auth --file="forma-$(date +%F).sql"
unset PGPASSWORD
```

Port 5432, not 6543: a dump needs a steady connection. The certificate is Supabase's public "Supabase Root 2021 CA", valid until 26 April 2031. The file holds body measurements and email addresses, so keep it encrypted and outside this folder.

Photos are not in it. They are in Storage, bucket by bucket in the Supabase dashboard.

Restore, into a new project: apply the migrations, then

```
psql "<connection of the new project>" --single-transaction --variable ON_ERROR_STOP=1 \
  --command 'SET session_replication_role = replica' --file forma-<date>.sql
```

**Not tried yet:** neither the dump nor this restore has been run against a real project. Try both once with an invented account before you count on them. The export is the one that tests cover.
