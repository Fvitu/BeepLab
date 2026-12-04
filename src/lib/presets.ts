export interface ScriptPreset {
  id: string;
  name: string;
  author: string;
  description: string;
  script: string;
}

export const SCRIPT_PRESETS: ScriptPreset[] = [
  {
    id: 'tetris',
    name: 'Tetris (Korobeiniki)',
    author: 'kirrus.co.uk / ShaneMcC',
    description: 'Classic Tetris melody using -f 1 -l 40 micro-rests between notes.',
    script: `#!/bin/sh
# https://www.kirrus.co.uk/2010/09/linux-beep-music/
beep -f 330 -l 150 -n -f 1 -l 40 -n -f 494 -l 159 -n -f 1 -l 40 -n -f 660 -l 150 -n -f 1 -l 40 -n -f 590 -l 150 -n -f 660 -l 150 -n -f 494 -l 100 -n -f 494 -l 100 -n -f 523 -l 150 -n -f 1 -l 40 -n -f 440 -l 150 -n -f 1 -l 40 -n -f 494 -l 150 -n -f 1 -l 40 -n -f 392 -l 100 -n -f 392 -l 100 -n -f 440 -l 150 -n -f 370 -l 150 -n -f 1 -l 40 -n -f 392 -l 150 -n -f 1 -l 40 -n -f 330 -l 100 -n -f 330 -l 100 -n -f 370 -l 150 -n -f 1 -l 40 -n -f 294 -l 150 -n -f 1 -l 40 -n -f 330 -l 150 -n -f 247 -l 100 -n -f 247 -l 100 -n -f 261 -l 150 -n -f 1 -l 40 -n -f 311 -l 150 -n -f 1 -l 40 -n -f 330 -l 150 -n -f 1 -l 40 -n -f 247 -l 100 -n -f 247 -l 100 -n -f 262 -l 150 -n -f 1 -l 40 -n -f 370 -l 150 -n -f 1 -l 40 -n -f 330 -l 150 -n -f 1 -l 40 -n -f 494 -l 159 -n -f 1 -l 40 -n -f 660 -l 150 -n -f 1 -l 40 -n -f 590 -l 150 -n -f 660 -l 150 -n -f 494 -l 100 -n -f 494 -l 100 -n -f 523 -l 150 -n -f 1 -l 40 -n -f 440 -l 150 -n -f 1 -l 40 -n -f 494 -l 150 -n -f 1 -l 40 -n -f 392 -l 100 -n -f 392 -l 100 -n -f 440 -l 150 -n -f 370 -l 150 -n -f 1 -l 40 -n -f 392 -l 150 -n -f 1 -l 40 -n -f 330 -l 100 -n -f 330 -l 100 -n -f 370 -l 150 -n -f 1 -l 40 -n -f 294 -l 150 -n -f 1 -l 40 -n -f 330 -l 150 -n -f 247 -l 100 -n -f 247 -l 100 -n -f 261 -l 150 -n -f 1 -l 40 -n -f 311 -l 150 -n -f 1 -l 40 -n -f 330 -l 150 -n -f 1 -l 40 -n -f 247 -l 100 -n -f 247 -l 100 -n -f 262 -l 150 -n -f 1 -l 40 -n -f 370 -l 150 -n -f 1 -l 40 -n -f 330 -l 150 -n -f 1 -l 40`,
  },
  {
    id: 'happy-birthday',
    name: 'Happy Birthday',
    author: 'ShaneMcC/beeps',
    description: 'High-precision decimal frequencies with compact -f/-l flag syntax.',
    script: `#!/bin/sh
beep -f1059.274 -l300 -n -f1059.274 -l200 -n -f1188.995 -l500 -n -f1059.274 -l500 -n -f1413.961 -l500 -n -f1334.601 -l950 -n -f1059.274 -l300 -n -f1059.274 -l200 -n -f1188.995 -l500 -n -f1059.274 -l500 -n -f1587.117 -l500 -n -f1413.961 -l950 -n -f1059.274 -l300 -n -f1059.274 -l200 -n -f2118.547 -l500 -n -f1781.479 -l500 -n -f1413.961 -l500 -n -f1334.601 -l500 -n -f1188.995 -l500 -n -f1887.411 -l300 -n -f1887.411 -l200 -n -f1781.479 -l500 -n -f1413.961 -l500 -n -f1587.117 -l500 -n -f1413.961 -l900`,
  },
  {
    id: 'alarm',
    name: 'Alarm Sweep',
    author: 'r/linux / ShaneMcC',
    description: 'Nested POSIX sh for-loops dynamically building beep $args.',
    script: `#!/bin/sh
# http://www.reddit.com/r/linux/comments/18h8v5/does_anyone_have_or_know_a_source_for_beep_scripts/

args=""; sep=""
for n in 1 2 3 4 5 6 7 8 9 0; do
      for f in 400 500 600 700 800 900 1000 1100 1200 1300 1400 1500 1600; do
        args="$args$sep -f $f -l 20"; sep=" -n"
      done
done
beep $args`,
  },
  {
    id: 'imperial-march',
    name: 'Imperial March',
    author: 'PC Speaker Classic',
    description: 'Multi-line beep script with line continuations and repetition delays.',
    script: `#!/bin/sh
# Star Wars - Imperial March (PC Speaker)
beep -f 440 -l 500 -n -f 440 -l 500 -n -f 440 -l 500 \\
     -n -f 349 -l 350 -n -f 523 -l 150 -n -f 440 -l 500 \\
     -n -f 349 -l 350 -n -f 523 -l 150 -n -f 440 -l 1000
sleep 0.15
beep -f 659 -l 500 -n -f 659 -l 500 -n -f 659 -l 500 \\
     -n -f 698 -l 350 -n -f 523 -l 150 -n -f 415 -l 500 \\
     -n -f 349 -l 350 -n -f 523 -l 150 -n -f 440 -l 1000`,
  },
];
