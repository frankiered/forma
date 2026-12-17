# The reader at home

Zara and Massimo Dutti open for a person's browser and refuse servers. So their lists are read on your own computer, in a normal Chrome window that you can watch. Forma works without it, but then what it knows of these two stores gets older every day, and after two weeks it stops showing it.

## Start it

Double-click `home/start.cmd`, or run `npm run home`. Leave the window open as long as you like and close it to stop.

| Command | What it does |
|---|---|
| `npm run home` | Reads both stores if that was not done today, about 25 minutes. Then it waits for links from either store that someone pastes into Forma, and opens them |
| `npm run home -- --once --quiet` | Reads what is due and ends. For a daily task, when nobody is there |
| `npm run home -- --once --again --store zara --garment jacket` | Reads these again, also if it was done today |

It needs Node 20.8, `npm ci`, Google Chrome, and a screen: on a server, stay signed in.

## What you see

- Chrome opens each section and scrolls to its end, then rests for about 15 seconds. It has a profile of its own, without your accounts, passwords or history.
- Each line says what a section gave: `Zara, man-jackets-l640.html: 450 pieces, 450 new.`
- A piece from Zara's list has a price, colors and stock, but no sizes. Its sizes and measurements come when you open it in Forma, because the reader then opens its page and size guide. Massimo Dutti's lists have all of it at once.

## What it never does

- It never signs in, buys, fills a bag, or agrees to cookies.
- It does not hide that a program drives it, and it does not answer a check for robots. Some of these checks run in the background, and Chrome passes them without anybody noticing. The reader notices, and treats that as a refusal too. If you are there, you have three minutes to answer it yourself. If not, the store is left alone for a day, and so it is after any other refusal. `%LOCALAPPDATA%\forma-home\pauses.json` holds until when.
- It opens only stores whose record in `src/retailers/stores` allows `browser`, and only pages that the store's robots.txt allows. The owner asked for these two stores and no others.

## Its key

It reads the project's address and secret key from `%LOCALAPPDATA%\forma-secrets\supabase.json`, or from the file that `FORMA_HOME_SECRETS` names. That key can do everything in the project, so run the reader only on a computer you trust.

## When something is wrong

| It says | Do this |
|---|---|
| The file with the address and the key was not found | Check the path above |
| The page did not load its list | Nothing. It waits 25 seconds for a list, then goes on. It tries that garment again about three hours later, or the next time it starts. What was known stays. If it goes on for days, the store changed its site, and `src/retailers/stores/<store>/adapter.ts` needs a look |
| … is left alone for a day | Nothing, or open the store in your own browser and see whether it works there |
| The page did not show its prices in dollars | The store sent another country's shop. Its prices were not kept |
