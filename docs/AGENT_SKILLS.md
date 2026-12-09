# Agent Skills

Project skills live in `.claude/skills/` so everyone who clones the repo gets them. In Claude Code, type `/<skill-name>` or just describe the task; skills that aren't `disable-model-invocation` also trigger automatically.

| Skill | Use it to | Source / licence |
|---|---|---|
| `playtest-harbor-heat` | Play the game headlessly, run scenario tests, look at models/UI/scenes, analyse sounds. See `docs/AGENT_PLAYTEST.md`. | This repo |
| `grill-me` | Get interviewed relentlessly to sharpen a plan or design. Manual only. | [mattpocock/skills](https://github.com/mattpocock/skills) |
| `grill-with-docs` | Same interview, but records decisions as ADRs (`docs/DESIGN_DECISIONS.md`) and terms in `GLOSSARY.md` as you go. Manual only. | mattpocock/skills |
| `grilling` | The interview engine that both grill skills use (rounds of numbered questions with a recommended answer). | mattpocock/skills |
| `domain-modeling` | Write or edit `GLOSSARY.md` and ADRs. Triggers when you discuss codebase terminology. | mattpocock/skills |
| `gauntlet-loop` | Turn a goal into one paste-ready prompt that makes an agent build against a real quality bar, with a separate harsh critic, looping until it wins. | [robonuggets/gauntlet-loop](https://github.com/robonuggets/gauntlet-loop), CC BY 4.0 (technique by Matt Shumer) |
| `earshot` | Make sound effects from words and listen to audio an agent can't hear. Needs the `earshot` CLI (below). | [Leonxlnx/earshot](https://github.com/Leonxlnx/earshot), MIT |
| `real-sound` | Source and mix real licensed recordings into soundtracks for code-made videos (trailers, launch films). Not needed for in-game SFX. | bundled with earshot, MIT |

`graphify` and `caveman` are installed per user (`~/.claude/skills`), not in this repo.

## How to use them

### `/grill-me` and `/grill-with-docs`
```
/grill-me <plan or idea>
/grill-with-docs <topic, e.g. "how bay ownership works for 8 players">
```
You get numbered questions with a recommended answer each; answer "yes" to accept. Use `grill-with-docs` when decisions should land in `docs/DESIGN_DECISIONS.md` (numbering rules in `AGENTS.md` section 5) and `GLOSSARY.md`. Repo rules in `AGENTS.md` section 5 override the skills' default ADR layout: one ADR file, no `docs/adr/`.

### `/gauntlet-loop`
```
/gauntlet-loop a HUD redesign for the hideout terminal
```
It offers 2-3 bars to beat (a named, fetchable reference), you pick one, and it returns a prompt for a fresh session, or say "run it here". The generated prompt ends with "Fan out subagents and ultracode", which can use many tokens: watch usage on long runs. For Harbor Heat art and UI, critics can capture our output with `npm run look` and compare it blind against the reference.

### `earshot` (and `real-sound`)
Install the tool once per machine (Python 3.10+, CPU only, ffmpeg on PATH for ogg/mp3):
```bash
uv tool install --python 3.12 --torch-backend cpu "earshot[listen,mcp] @ git+https://github.com/Leonxlnx/earshot"
earshot doctor --fetch      # downloads the listening models once (about 1.1 GB, 2.2 GB on disk)
```
Install from GitHub: the `earshot` name on PyPI is a different project. Skip `listen` for a small install that only makes sounds.

```bash
earshot make "a soft cash register chime" -o cash_in.wav     # make a sound from words
earshot make "three variations of a footstep on gravel" -o step.ogg
earshot describe cash_in.wav                                  # what does it sound like?
earshot match siren.wav "a police siren"                      # does it fit the description? (strong/weak)
earshot compare a.wav b.wav                                   # which is better for a purpose
earshot build "a harbour foghorn" -o horn.wav --part "..."    # build from recorded parts when the catalogue lacks it
```
Typical Harbor Heat loop for a new sound:
1. `earshot make "<what it should be>" -o /tmp/x.wav`
2. `earshot match x.wav "<what it should be>"` (must read strong) and `npm run look -- sound x.wav` (levels, clipping, spectrogram).
3. Ship the WAV, or reimplement it in `src/game/audio/sfxBank.ts` so it renders in code.
4. A human gives the final listen: the tools can't judge taste.

Generated sounds are yours to use. Realistic designs are rebuilt from public-domain recordings; see `CREDITS.md` in the earshot repo before shipping. `real-sound` sources third-party recordings and checks licences itself: keep its credits file with anything you ship.

## Adding or updating a skill
Put it in `.claude/skills/<name>/SKILL.md` (frontmatter `name` + `description`), keep the upstream LICENSE next to third-party skills, and add a row to the table above. Never commit keys, tokens or local machine paths.
