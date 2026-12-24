import { Dialog } from "./Dialog";

const ART = String.raw`
      .--------------------.
     /  ================   /|
    /____________________ / |
   |  o  o   PL70e-BT    |  |
   |  ._______________.  |  |
   |__|_______________|__| /
      |  .:-=+*#%@    |  |/
      |  @%#*+=-:.    |
      |  .:-=+*#%@    |
      '-._.-._.-._.-._'
`;

const SHORTCUTS = [
  ["1 to 5", "Switch tools"],
  ["V", "Color, split, or print view"],
  ["Hold B", "See the photo before glitches"],
  ["D", "Zoom in to the printer dots"],
  ["G", "Show or hide the label grid"],
  ["Cmd or Ctrl + Z", "Undo (add Shift to redo)"],
] as const;

export function NfoDialog({ onClose }: { onClose: () => void }) {
  return (
    <Dialog title="rstrgltch.nfo" onClose={onClose}>
      <pre className="nfo-art" aria-hidden="true">
        {ART}
      </pre>
      <p>
        Wreck a photo, then print it big across a grid of thermal labels. Made for the
        Nelko PL70e-BT.
      </p>
      <h3>Privacy</h3>
      <p>
        Your photo never leaves this device. There is no upload, account, or tracking.
      </p>
      <h3>Where printing works</h3>
      <p>
        Use Chrome or Edge on a Mac, Windows PC, or Android device. On iPhone and iPad,
        use the Bluefy browser, or save the labels as a PDF from any browser.
      </p>
      <h3>Putting it together</h3>
      <p>
        Labels print left to right, then top to bottom, in the order of the numbers on the
        preview. The numbers don't print.
      </p>
      <h3>Keyboard</h3>
      <dl className="shortcuts">
        {SHORTCUTS.map(([keys, action]) => (
          <div key={keys}>
            <dt>{keys}</dt>
            <dd>{action}</dd>
          </div>
        ))}
      </dl>
    </Dialog>
  );
}
