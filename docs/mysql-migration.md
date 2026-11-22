# Relational MySQL setup

The trial uses a separate MySQL 8.4 database and file directory. The main app’s repository is selected by the root `.env` file.

## Start the main app after a reboot

The main app uses `ebidcar_main` on `127.0.0.1:13309`. Its photos and inspection evidence run from `data/mysql-relational/main/files/`. Use the root `.env` connection settings to view this database in MySQL Workbench.

If port `13309` is free, start the database from the Ebidcar folder and keep that terminal open.

```powershell
& .cache/mysql-test/mysql-8.4.13-winx64/bin/mysqld.exe --defaults-file="$PWD/data/mysql-relational/main/my.ini" --console
```

In a separate terminal, start the app with `npm.cmd run dev` and open `http://localhost:8443`. Use your existing account credentials to sign in again after migration.

The pre-switch JSON and files are saved in `data/mysql-relational/backups/local-2026-11-22_16-56-54`. To review that state independently, run a JSON instance with `LOCAL_DATA_DIRECTORY` pointing to a copy of the backup. Preserve any activity recorded in MySQL since the switch before reverting the main app to an earlier snapshot.

## Preview and import

From the project directory, first check the source without connecting to MySQL.

```powershell
node scripts/import-marketplace.js --source data/local
```

The preview reads `marketplace.json`, checks uploaded photos and inspection evidence, and reports counts and a source fingerprint. Schema-1 snapshots are upgraded in memory. The original file and any previous backup stay in place.

1. Create a dedicated empty database and apply [mysql-relational-schema.sql](../server/repositories/mysql-relational-schema.sql). Grant the runtime database user `SELECT`, `INSERT`, `UPDATE`, and `DELETE` on the trial database.
2. Use a separate environment file based on [.env.example](../.env.example). Set `MARKETPLACE_STORAGE=mysql-relational`, the trial `MYSQL_*` connection settings, and `LOCAL_DATA_DIRECTORY` to a new directory whose parent already exists. Choose an unused API port and use a separate local host address to isolate browser cookies.
3. Run the import while the trial API is stopped. The importer refuses a populated database or existing file destination. It reads back the rows and verifies the copied bytes before committing.

```powershell
node --env-file=data/mysql-relational-trial/.env scripts/import-marketplace.js --source data/local --apply
```

An import preserves account IDs and password hashes, listings, ownership, gallery order, auction and bid records, and current and archived orders. It copies photos, inspection evidence, and the dated price reference override when present. The trial starts with fresh sign-in sessions. The report lists how many source sessions were left behind. If the database connection fails during commit, check whether the trial manifest was saved before retrying. Keep the copied files until you know the result.

## Open the trial site

On this Windows workspace, the prepared trial uses MySQL at `127.0.0.1:13307`, database `ebidcar_relational_trial`, and the site at `http://127.0.0.3:13002`. The temporary admin login is saved in `data/mysql-relational-trial/admin-login.txt`. The instance listens on loopback because the copy contains account and transaction records.

Run these commands if the trial is stopped, using a separate terminal for each server. Skip the MySQL command if its port is already listening.

```powershell
& .cache/mysql-test/mysql-8.4.13-winx64/bin/mysqld.exe --defaults-file="$PWD/data/mysql-relational-trial/my.ini" --console
```

```powershell
npm.cmd run build
node --env-file=data/mysql-relational-trial/.env server/index.js
```

Use separate browser profiles for seller, buyer, and admin. Submit a listing, approve it, and check that the buyer's bid appears on the seller's screen. Complete the demo deposit, inspection, and both handover confirmations. On another listing, cancel after paying the demo deposit, then relist and check the refund history.

## What the trial stores

Accounts, listings, photos, gallery links, auctions, bids, and orders have individual rows. Foreign keys tie gallery entries, auctions, bids, and current orders to their parent rows. Legacy seller and bidder IDs and archived order references can outlive the original account or listing. Entity JSON fields retain features and history that are still evolving. Sessions, chat, notifications, and some other optional collections remain in the manifest metadata.

The application loads those rows into the current business rules and writes changed rows in one transaction. A lock on the manifest row serializes writes, so two requests cannot both commit the same bid or reservation. Socket.IO still broadcasts from one API instance for this trial. [InnoDB locking reads](https://dev.mysql.com/doc/refman/8.4/en/innodb-locking-reads.html)

The database and copied files belong together. Keep them together for any backup or subsequent migration.
