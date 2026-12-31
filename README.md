<p align="center">
  <a href="https://ademiru.github.io/kickflex/?lang=en">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="docs/images/banner.still.webp">
      <img src="docs/images/banner.webp" width="100%" alt="KickFlex: a streamer's room at night, drawn in pixels. The screen goes from one stream to six, chat speeds up, and the sign turns to LIVE.">
    </picture>
  </a>
</p>

<h1 align="center">KickFlex</h1>

<p align="center"><b>Kick, on your desktop.</b> Streams, chat, clips and past broadcasts in one fast window,<br>with multi-view, recording, podcast mode and a streamer desk. Free, for Windows.</p>

<p align="center">
  <a href="https://github.com/ademiru/kickflex/releases/latest/download/RustyKick-Setup.exe"><img src="docs/images/get-setup.png" height="52" alt="Download setup"></a>
  &nbsp;
  <a href="https://github.com/ademiru/kickflex/releases/latest/download/RustyKick.exe"><img src="docs/images/get-portable.png" height="52" alt="Download the portable version"></a>
</p>

<p align="center"><a href="https://ademiru.github.io/kickflex/?lang=en">Website</a> · <a href="docs/GUIDE.md">User guide</a> · <a href="https://github.com/ademiru/kickflex/releases">Releases</a> · <a href="README.tr.md">Türkçe</a></p>

![A live channel in KickFlex: the stream with its glass controls, channel actions and chat](docs/images/watch.webp)

You can watch and read chat without an account. KickFlex is an independent project, not an official [Kick](https://kick.com) app.

## A look inside

<table>
  <tr>
    <td width="50%" valign="top"><img src="docs/images/multiview.webp" alt="Four streams playing together in multi-view"><br><b>Six streams, one screen</b><br>Click a picture and the sound and chat move to it.</td>
    <td width="50%" valign="top"><img src="docs/images/streamer.webp" alt="Streamer mode with chat in large cards, the stream and chat stats"><br><b>A desk for your own stream</b><br>Chat, song requests, rewards, moderation and stats. Carry the panels where you want them.</td>
  </tr>
  <tr>
    <td valign="top"><img src="docs/images/theater.webp" alt="Theater mode: the stream and chat fill the window"><br><b>Theater</b><br>Only the picture and the chat. <code>T</code> to enter, <code>Esc</code> to leave.</td>
    <td valign="top"><img src="docs/images/podcast.webp" alt="Podcast mode: a small card plays the sound over the channel page"><br><b>Podcast mode</b><br>The streamer's own full-quality sound, no picture. The card can float over your desktop.</td>
  </tr>
</table>

## New in 0.3.6

- **Edit your channel in the app:** profile picture, banner, offline screen, bio, socials and About panels.
- **Recordings are normal MP4 files.** Pick the quality and when to stop, and keep the 20 seconds before you pressed record.
- **Channel pages** play the stream in the cover and gather broadcasts, categories and clips.
- **New Year decorations** stay up through January 10. In 0.3.7, leave KickFlex running for silent desktop fireworks at local midnight, even when minimized. Turn them off in Appearance.

[Full release notes](https://github.com/ademiru/kickflex/releases/latest)

## What you can do

| | |
| --- | --- |
| **Watch** | Start a live stream **from the start**, seek, then return to live. Keep it in a mini player or float it above other programs. Past broadcasts resume where you left off, with the original chat in sync. |
| **Save** | Record live streams, download past broadcasts and clips in their original quality, save a frame as a PNG. |
| **Find** | `Ctrl+K` jumps to a channel, category or command. Filter by language, viewers, time on air or title. Smaller channels get their own shelf. |
| **Chat** | Name color and badges per channel, replies, `@name` and `:emote` completion, highlights and hidden words. Optional voice typing in Turkish and English runs on your computer. |
| **Moderate** | Delete, time out or ban in one click, with **Undo**. Pin messages for a set time. The usual slash commands work. |
| **Stream** | Change your title and category without opening Kick. Song and reward requests, shared links, follows, subs and raids share one desk. |
| **Rewards** | Kick level, XP, watch streak, chests, drops and channel points. Kick alone decides what watch time it credits; KickFlex only reports what actually played. |

Every feature and setting is explained in the **[user guide](docs/GUIDE.md)**.

## Install

- **[Setup](https://github.com/ademiru/kickflex/releases/latest/download/RustyKick-Setup.exe)** is the one to take. It installs for your Windows account only and adds desktop and Start menu shortcuts.
- **[Portable](https://github.com/ademiru/kickflex/releases/latest/download/RustyKick.exe)** is a single file. Keep it in a folder you can write to, so it can update itself.

You need 64-bit Windows and the [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/), which Windows 11 already has.

> [!NOTE]
> The files don't have a Windows code-signing certificate, so SmartScreen may warn you the first time. If you downloaded them from this page, choose **More info → Run anyway**.

The files are still named RustyKick, the project's earlier name. `Kicik.exe` and `update.json` on the releases page are for the updater; you don't need them.

## Main shortcuts

| Key | Action |
| --- | --- |
| `Ctrl+K` | Search and commands |
| `Space` | Play or pause |
| `←` `→` | Seek 10 seconds |
| `T` / `F` | Theater mode / full screen |
| `P` | Float the picture above other programs |
| `C` | Show or hide chat |
| `M` | Mute |
| `S` | Save the current frame |

[All shortcuts](docs/GUIDE.md#keyboard-shortcuts)

## Privacy

- Your Kick session is stored in Windows Credential Manager. Sign-in cookies stay on your computer in a profile separate from your browser. **Sign out** clears both.
- History, searches and settings stay on your computer.
- Voice typing downloads the [Whisper base model](https://huggingface.co/ggerganov/whisper.cpp) from Hugging Face once (60 MB). Audio is processed locally, not saved or uploaded.
- KickFlex talks to Kick, and to GitHub for updates. In streamer mode it also asks YouTube, Spotify or SoundCloud for the names of requested songs. The optional secure DNS setting uses Cloudflare and Google.

## Updates

New versions download in the background. Click **Update** in the top bar to restart into one now, or just close the app and it installs on exit. Every update is checked against an Ed25519 signature before it is installed.

## Development

A [React and TypeScript interface](src/) runs in WebView2; a [Tauri 2 app](src-tauri/) connects it to the [Rust client library](crates/kick-core/) that talks to Kick.

You need Windows x64, Node.js 24, the stable Rust MSVC toolchain, Visual Studio C++ Build Tools, the Windows SDK, CMake and libclang. Set `LIBCLANG_PATH` to your LLVM bin directory or run `pip install --target .clang.local libclang==18.1.1` from the project root.

```powershell
npm ci
npm run tauri dev
```

Tests and a portable build (`target/release/rustykick.exe`):

```powershell
node --test "tests/*.test.ts"
cargo test --workspace
npm run tauri build -- --no-bundle
```

See the [command and event contract](docs/CONTRACT.md), the [design rules](docs/DESIGN.md) and [how to publish a release](docs/RELEASING.md).
