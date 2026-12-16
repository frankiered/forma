# The optional worker

Forma works without it. The worker reads pages that need a real browser, on a computer of yours. It opens only stores whose record allows `browser`. Today no store's record does, so there is no reason to run it yet.

```
cd worker
pip install -r requirements.txt
python -m playwright install firefox
python -m forma_worker doctor
```

| Command | What it does |
|---|---|
| `get <address>` | One ordinary request |
| `browser <address> [--steps FILE]` | One page in Firefox |
| `read <address> [--steps FILE]` | An ordinary request first, then Firefox if the page was empty and the store's record allows it |
| `serve` | Takes pages from Forma's queue until you stop it with Ctrl+C |
| `healthy` | Ends with 0 while `serve` is running |

`serve` needs Node and `npm ci` too, because pages are read by the same TypeScript code as everywhere else. It also needs two settings in its environment:

- `FORMA_SUPABASE_URL`: `https://<ref>.supabase.co`
- `FORMA_WORKER_KEY`: a secret key made only for the worker. Such a key can do everything in the project, so keep it on a computer you trust. A narrower one needs a change in the database that does not exist yet.

One page is read at a time, with a pause between visits to a shop. A refusal is final: the worker never tries another way in. `worker/.queue/requests.jsonl` lists every request, without secrets.

## In Docker

```
docker build -t forma-worker .
docker run --init --stop-timeout 45 --env-file <file outside this folder> forma-worker
```

**Not tried yet:** there was no Docker on the computer where this was written, so the image has never been built.

## Proxies

Off unless you ask for them with `--use-proxies` or `FORMA_USE_PROXIES=1`. `FORMA_PROXIES_FILE` names the file. Keep it outside this folder. One proxy on each line:

```
# Blank lines and lines like this one are skipped. All of these are invented.
proxy.example.com:8080
proxy.example.com:8080:someone:a-password
http://someone:a%40password@proxy.example.com:8080
https://proxy.example.com:8443
```

In an address, special letters in the name or password are written in the `%40` way. A line that cannot be read stops everything before a request is sent, and only its line number is shown. Without a file the worker connects directly. One job keeps one proxy, and moves to the next only when the proxy itself cannot be reached, never because a shop refused. Proxy addresses and passwords are never printed or logged.
