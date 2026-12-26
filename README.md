# copresent

HTML slides you can draw on, with a presenter view and live co-presenters. Two files, no build step, works from a double click.

![Presenter view: the current slide large, the next slide small, notes and a timer](docs/notes.png)

## Start

1. Download or clone this repository.
2. Open `index.html` in a browser. That is the demo.
3. Copy `starter.html`, write your slides, keep the `deck` folder next to it.

## What it does

- **Presenter view (N).** The current slide large, the next slide small, your notes, a timer and a clock. Drawings show up here too.
- **Audience window (S).** Slides and drawings without buttons. Share this window in Zoom or Meet.
- **Drawing (D).** Pen, highlighter, laser pointer, eraser, five colours, undo. Every slide keeps its own drawings until you reload the page.
- **Live co-presenters.** Start a session, send a 6-character code, and decide who can switch slides and who can draw.
- **PDF.** The PDF button opens the print dialog with one slide per page. Drawings are not included.
- **Extras.** Fullscreen, image zoom, numbers that count up, reveal animations, an optional terminal intro.

![Drawing on a slide](docs/draw.png)

## Write a slide

```html
<section class="slide" data-title="Plan">
  <h2>The plan</h2>
  <p class="lead">Ship it on Friday.</p>
  <aside class="notes">
    <p>Only the presenter sees this.</p>
  </aside>
</section>

<script src="deck/deck.js" data-name="My talk" data-brand="My name"></script>
```

A slide is always 1920 × 1080 and scales to the window, so use pixels freely.

| In your HTML | Result |
|---|---|
| `class="rv" style="--d:.2s"` | the element fades in, with a delay |
| `<b data-count="1200">1200</b>` | the number counts up; `data-from` and `data-dec` set the start and the decimals |
| `<img src="a.jpg" data-zoom>` | click to enlarge; `data-zoom="big.jpg"` opens another file |
| `<span class="shimmer">` | animated gradient text |
| `<div class="opener" data-title="talk.sh"><p>line</p></div>` | terminal intro before slide 1; put it before the slides |

Options on the script tag: `data-name` (window titles), `data-brand` (footer text), `data-background="off"` (no moving background), `data-peerjs` (your own copy of PeerJS). Colours and fonts are CSS variables at the top of `deck/deck.css`.

## Keys

| Key | Action |
|---|---|
| `→` `↓` `Space` `Enter` `PageDown` | next slide |
| `←` `↑` `Backspace` `PageUp` | previous slide |
| `Home` / `End` | first / last slide |
| `N` / `S` / `F` | notes / audience window / fullscreen |
| `D` | start or stop drawing |
| `P` `H` `L` `E` | pen, highlighter, laser, eraser |
| `1`–`5` | colour |
| `Z` / `C` | undo / clear this slide |
| `Esc` | close the image, stop drawing |
| `+` / `-` in the notes window | text size |

`index.html#5` opens slide 5.

## Live sessions

1. The host clicks **Live**, enters a name and gets a code.
2. Everyone opens the same deck, clicks **Live**, enters the code and joins.
3. The host turns **Slides** and **Draw** on or off for each person.

Slide changes and drawings travel between browsers over WebRTC with [PeerJS](https://peerjs.com), which is loaded from unpkg only when a session starts. The public PeerJS server helps the browsers find each other. Some strict company networks block WebRTC. Anyone with the code can join and watch, but only the host can grant rights. The slide content itself is never sent: each person needs a copy of the deck.

## Good to know

- Notes are part of the HTML file. Anyone you send the file to can read them.
- The browser must allow pop-ups for the notes and audience windows.
- Tested in Chrome.

## License

[MIT](LICENSE)
