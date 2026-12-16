# Moving a FrankieFit database

Needs Node 22.13 or newer, for its built-in SQLite. Close FrankieFit first.

```
node scripts/migrate-local/index.mjs <path>/frankiefit.sqlite
node scripts/migrate-local/index.mjs <path>/frankiefit.sqlite --to https://<site> --email <yours>
node scripts/migrate-local/index.mjs <path>/frankiefit.sqlite --to https://<site> --email <yours> --apply
```

1. The first one only counts. It sends nothing.
2. The second signs in with a code from your email and asks Forma what it would add. Nothing changes.
3. The third adds it. Make [an export](backup.md) before, if the account already has records.

Only counts are printed, never what is in the records. The original file is copied and not opened. Photos are taken from the folder `photos` beside it. Running it again adds nothing twice, also after it broke off halfway.

## Taking it out again

```
node scripts/migrate-local/index.mjs --undo <run id> --to https://<site> --email <yours>
```

The run id is printed at the start of each `--apply`. Undo removes the tees, products, saved items, results and body records that this run added, and leaves everything that was there before. Saved predictions, fit settings and preferences stay, because Forma has no way to delete them one by one. After an undo you can make the move again. The list of ids is in `data/migrations`, which is never committed.
