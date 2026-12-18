<div align="center">

<img src="src/app/icon.svg" alt="" width="48" height="48" />

# My Lovely Home · 我的家

An interactive 3D home tour in the browser, paired with real-world notes on spatial planning, smart home setup, and wired Mesh networking.

[Live tour](https://home.laifuyou.com) · [3D walkthrough](https://home.laifuyou.com/home-3d/) · [Planning notes](https://home.laifuyou.com/#planning) · [中文 README](README.md)

[![Verify](https://github.com/JS-banana/my-lovely-home/actions/workflows/verify.yml/badge.svg?branch=main)](https://github.com/JS-banana/my-lovely-home/actions/workflows/verify.yml) [![Code MIT](https://img.shields.io/badge/Code-MIT-blue.svg)](LICENSE)

</div>

![Isometric miniature AI mood illustration of the apartment showing the living room, dining area, kitchen, bedrooms, study, and balcony](public/artwork/home-miniature-2026-10-19.webp)

## One-minute film

https://github.com/user-attachments/assets/ed71df69-59d8-4668-8d42-7dbef15df35f

*The Way Home* starts from a dark-blue utility blueprint, adds the floor, walls, and furniture one by one, and ends in the lit living room. AI-generated mood film; details differ from the actual furnishings.

## Highlights

- **Explore the 3D home** from either side or from above, select a room to focus on it, then step inside. Drag to look around and click the floor or use `WASD`, the arrow keys, or the on-screen controls to move. Hide the controls and press `Esc` to bring them back without changing your view.
- **Concealed pipes & wiring view**: Switch the 3D tour to pipe mode to inspect sanitized routes and functional points filtered by network cabling, lighting switches, power outlets, and plumbing.
- **Three illustrated planning notes (in Chinese)**: [Home Office & Study](https://home.laifuyou.com/design/), [Smart Home](https://home.laifuyou.com/design/smart-home/), and [Home Network](https://home.laifuyou.com/design/network/) each pair custom SVG diagrams with key takeaways and staged equipment lists.
- **Static export with light & dark themes**: Built with Next.js static export and Three.js, requiring no backend server.

## Run locally

Use Node.js 22.23.1 and pnpm 11.17.0. From the repository root, install dependencies and start the local preview:

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open [http://localhost:5181](http://localhost:5181) to browse locally. Run `pnpm verify` to execute all checks and export the static site to `out/`.

## Project layout

| Directory | Responsibility |
| :--- | :--- |
| [src/app](src/app/) | Homepage, 3D tour page, three planning topic pages, and SVG diagrams |
| [src/components](src/components/) | Three.js scene renderer, 3D tour controls, and shared UI primitives |
| [content](content/) | Allowlist-projected 3D floorplan/pipe data and three public topic articles |
| [scripts](scripts/) | Public boundary verification and post-deploy HTTP smoke checks |

## Feedback and license

Questions or ideas on layout, smart home, networking, or the Three.js setup? [Open an issue on GitHub](https://github.com/JS-banana/my-lovely-home/issues). This repository is a one-way export from a private home archive; to adapt it for your own home, fork it and replace `content/` and `public/artwork/`.

Source code is licensed under [MIT](LICENSE). The home model, articles in `content/`, and illustrations in `public/artwork/` are excluded from MIT and governed by [CONTENT-LICENSE.md](CONTENT-LICENSE.md). The 3D model and pipe paths are approximate illustrations, and the artwork is AI-generated; neither serves as a construction or measurement reference.
