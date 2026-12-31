const paths = {
  grid: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  history: "M3 5v5h5M3.5 10a9 9 0 1 1 .7 6M12 7v5l3 2",
  bell: "M18 9a6 6 0 1 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21a3 3 0 0 0 4 0",
  github:
    "M9 22v-4c-4 1-4-2-6-2m12 6v-4c0-1-.3-1.7-1-2 3.3-.4 7-1.6 7-7 0-1.6-.6-2.8-1.6-3.8.1-.5.5-2-.2-3.2-1.3-.3-3 .7-4 1.4a15 15 0 0 0-6.4 0C7.8 2.7 6.1 1.7 4.8 2c-.7 1.2-.3 2.7-.2 3.2C3.6 6.2 3 7.4 3 9c0 5.4 3.7 6.6 7 7-.7.3-1 1-1 2",
  sun: "M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0",
  moon: "M20.8 14A9 9 0 0 1 10 3.2 9 9 0 1 0 20.8 14Z",
  settings:
    "M3 6h4m4 0h10M3 18h10m4 0h4M11 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0M17 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0",
  refresh: "M20 4v6h-6M4 20v-6h6m10-4a8 8 0 0 0-15-2M4 14a8 8 0 0 0 15 2",
  plus: "M5 12h14M12 5v14",
  close: "m6 6 12 12M18 6 6 18",
  clock: "M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 1 1 19 0M12 6v6l4 2",
  arrow: "M5 19 19 5M7 5h12v12",
  go: "M5 12h14m-6-6 6 6-6 6",
  right: "m9 5 7 7-7 7",
  check: "m5 12 4.5 4.5L19 7",
  ok: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M7 12l3 3 7-7",
  warn: "M12 8v5m0 3v.25M10 4 2 18a2 2 0 0 0 2 3h16a2 2 0 0 0 2-3L14 4a2 2 0 0 0-4 0",
  db: "M4 6c0-5 16-5 16 0s-16 5-16 0v12c0 5 16 5 16 0V6M4 12c0 5 16 5 16 0",
  pulse: "M2 12h5l3-9 4 18 3-9h5",
  bolt: "M14 2 4 14h7l-1 8 10-13h-7z",
  bars: "M5 20v-7m7 7V4m7 16V9",
  shield: "M12 2 4 5v7c0 6 8 10 8 10s8-4 8-10V5ZM8 12l3 3 5-6",
  lock: "M6 10h12a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2Zm2 0V7a4 4 0 1 1 8 0v3m-4 5v2",
  play: "M6 4v16l14-8Z",
  calendar: "M4 5h16v16H4ZM8 3v4m8-4v4M4 10h16",
  download: "M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5",
};
export const icon = (name) =>
  '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><path d="' +
  paths[name] +
  '"/></svg>';
