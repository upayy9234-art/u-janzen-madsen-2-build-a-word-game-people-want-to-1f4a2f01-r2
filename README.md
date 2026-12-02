# Chainlight

![make.fun bounty](https://make.fun/badge/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01.svg)
![rank](https://make.fun/badge/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01/upayy9234-art/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01-r2/rank.svg)
![reward](https://make.fun/badge/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01/upayy9234-art/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01-r2/reward.svg)

Entry for the make.fun bounty [Build a Word Game People Want to Play](https://make.fun/bounty/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01?utm_source=github&utm_medium=readme&utm_campaign=u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01).

Chainlight is a ten-word chain game: every word must start with the last letter of the word before it. Reach 150 points in 10 turns to light the lantern.

## Rules

- The first word can start with any letter (3+ letters, from the built-in dictionary).
- Each next word must start with the previous word's last letter. Rejected words say why: wrong start, not in the dictionary, too short, or already used.
- Points: word length, +1 per rare letter (J Q X Z K V F W Y, max +4), +5 for meeting the turn's Charm, streak bonuses for back-to-back Charms (+2 each, max +6), and +4 for a Brave start (a letter with fewer than 40 dictionary words).
- The last letter of your word chooses the next start — the game shows how many dictionary words begin with it, so ending on a risky letter is a visible strategic choice.
- A live preview shows the start check, dictionary check, Charm status, the full points breakdown, and the next starting letter before you commit.
- Type with the keyboard, Enter plays the word, Backspace deletes. The Hint button suggests a word twice per game at −3 points.

## Run it

```sh
python3 -m http.server 8080 --directory game
```

Then open http://localhost:8080 in a desktop browser.

## Tests

```sh
node tests/chainlight.test.mjs
```

The suite covers chain validation, Charm detection, scoring (preview always equals the awarded points), H/N keyboard typing, the Brave bonus, hints, and a balance simulation (strong play lands around 155–185 points; weak play stays under 120).

## License

MIT — see [LICENSE](LICENSE).
