# Working together

Several agents work in this checkout at once. These rules keep them apart.

1. **Stay inside this folder** (`forma`). Never list, search or read the parent folder: it holds private personal data. Never open `.env*`, `proxies.txt`, or anything under `forma-secrets`.
2. **Edit only your own paths**, as listed in `docs/ARCHITECTURE.md`. If you need a shared file changed, say so in your final report and work around it for now.
3. **Do not commit, push, deploy, install packages or start other agents** unless your task says so. The packages you need are installed. Report any that are missing.
4. **Invented data only.** No real people, addresses or measurements. `seed/example-seed.json` and `tests/fixtures` are invented.
5. **Memory and disk are short** (about 3 GB each). Run only your own tests: `npx vitest run <your path>`. Type-check with `npx tsc --noEmit` and ignore errors in other people's paths. Stop every server and browser you start.
6. **Windows with Git Bash.** Very long commands fail, so create files with the Write tool, not with heredocs.
7. **Test first.** Write the test, see it fail for the right reason, then write the code. Never weaken a test to make it pass.
8. **Plain code.** Match the style around you: small files, few comments that say why, no unused options, no `any`. US spelling on screen, `colour` in code as the contract has it.
9. **Report honestly.** Say what was run and what it showed, what was not run, and what is missing. A stand-in is never called live.
