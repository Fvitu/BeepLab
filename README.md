# BeepLab

BeepLab is a browser-based debugger and synthesizer for Linux PC-speaker `beep` scripts. Edit a script and see its events visualized as a piano roll and oscilloscope, inspect or modify individual tones, then play the result or export it as a WAV file.

## Features

- Parse `beep` commands, `sleep` delays, and a useful subset of shell-style scripts, including variables, arithmetic expansion, and `for` loops.
- Inspect parser diagnostics, playback statistics, individual events, and their source lines.
- Edit, duplicate, delete, and audition events; changes stay synchronized with the script.
- Visualize timing and pitch in the piano roll and the active signal in the oscilloscope.
- Play, pause, stop, step through, seek, and loop scripts.
- Choose square, sawtooth, triangle, or sine waveforms, adjust playback speed and volume, and optionally simulate PC-speaker filtering.
- Export the rendered result as a 16-bit WAV file.
- Start from built-in Tetris, Happy Birthday, Alarm Sweep, and Imperial March presets.

BeepLab parses scripts in the browser; it does not execute shell commands or require Linux audio hardware. It supports a practical subset of shell syntax, not a complete shell interpreter. Browser audio may require a user gesture before playback.

## Quick Start

### Requirements

- Node.js 22 or later
- pnpm 12.11.2 (the version specified by `package.json`)

Enable Corepack if pnpm is not already available, then install dependencies and start the development server:

```bash
corepack enable
pnpm install
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000).

## Example Script

Paste or adapt this script in the editor:

```sh
#!/bin/sh
beep -f 440 -l 300 -n -f 523.25 -l 300 -n -f 659.25 -l 600
sleep 0.2
beep -f 659.25 -l 300 -n -f 523.25 -l 300 -n -f 440 -l 600
```

The parser understands common short and long `beep` options, including frequency and tone length, along with `-n`/`--new` for sequencing. It also handles rests, comments, line continuations, selected variable and arithmetic expansions, `$(seq ...)`, and `for` loops. Unsupported shell constructs are not executed.

## Controls

- `Space`: play or pause
- `Cmd+Enter` / `Ctrl+Enter`: play or pause
- `Left Arrow` / `Right Arrow`: step between events
- `Escape`: stop playback

You can also select events in the piano roll or event inspector to navigate the script.

## Scripts

```bash
pnpm dev       # Start the development server
pnpm lint      # Run ESLint
pnpm build     # Create the production static export in out/
```

## Docker

The Docker image builds the static export and serves it with nginx:

```bash
docker build -t beeplab .
docker run --rm -p 3000:80 beeplab
```

Then open [http://localhost:3000](http://localhost:3000).

## Project Structure

```text
src/
	app/          Next.js application entry point and global styles
	components/   Workbench, script editor, visualizers, and event inspector
	lib/          Script parser, audio engine, presets, and script editing helpers
```

The production build uses Next.js static export (`out/`), with nginx configuration in `nginx.conf` and a multi-stage image defined in `Dockerfile`.
