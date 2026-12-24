// Form dialogs are full screen on phones and a dialog from the md breakpoint up. Chakra's
// "full" size sets a full-screen height, no margin and square corners, and a responsive
// size from md up only changes the width; this restores the rest from md up.
// Full screen on an iPhone, the page reaches the screen's edges (viewport-fit=cover): the
// padding keeps the buttons above the home indicator, and the title below a status bar
// that the page goes under.
export const dialogFromMdUp = {
  paddingTop: "env(safe-area-inset-top)",
  paddingBottom: "env(safe-area-inset-bottom)",
  md: {
    minH: "auto",
    borderRadius: "l3",
    "--dialog-margin": "var(--dialog-base-margin)",
    paddingTop: "0",
    paddingBottom: "0",
  },
} as const;
