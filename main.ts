// Crestline Courier — the entrypoint (Node 22, standard library only).
//
// The game is plain static files in this directory's game/ folder (index.html
// plus its ES modules, three.js vendored under game/vendor/), and screenshots/
// holds the maker's screenshots of the game running. This program hands both
// in: it copies them to /output and writes /output/dossier.json with the
// vendored make.fun library, which the judge reads.
//
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
//
// The program runs twice in grading and both runs must write the same bytes,
// so it clears the output directory first and prints only a deterministic
// summary (file counts and bytes, never a timestamp or a random value).

import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Count the entries (files plus directories) under a directory, the way the
// gate counts them, so the summary names the same numbers the scorer sees.
function countEntries(dir) {
  let files = 0;
  let dirs = 0;
  let bytes = 0;
  const walk = (d) => {
    for (const name of readdirSync(d)) {
      const p = join(d, name);
      const st = statSync(p);
      if (st.isDirectory()) {
        dirs++;
        walk(p);
      } else if (st.isFile()) {
        files++;
        bytes += st.size;
      }
    }
  };
  walk(dir);
  return { files, dirs, bytes };
}

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// The scorer's own caps (reference/gate.json): only text_max_bytes shapes the
// bytes; the others refuse an entry the scorer would refuse (more than 4
// screenshots or one over 256 KiB; more than 993 files in game/ or 48 MiB of
// game files in all, or a path under game/ over 1000 bytes: game/ counts
// beside /output's own 1000-entry cap, its screenshots/ and dossier.json).
const dossier = buildDossier(out, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
});
writeFileSync(join(out, 'dossier.json'), dossier);

const game = countEntries(join(out, 'game'));
const shots = countEntries(join(out, 'screenshots'));
console.log(
  `Crestline Courier: game/ ${game.files} files, ${game.dirs} dirs, ${game.bytes} bytes; ` +
  `screenshots/ ${shots.files} files, ${shots.bytes} bytes; ` +
  `dossier.json ${statSync(join(out, 'dossier.json')).size} bytes.`
);
