// Deterministic landscape. The status text and chart never depend on the artwork.
export function sky() {
  let seed = 19;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const between = (a, b) => a + rand() * (b - a);
  const series = (n, draw) =>
    Array.from({ length: n }, (_, i) => draw(i)).join("");
  const ridge = (ys, color, trees = 0) => {
    const pts = [],
      step = 920 / (ys.length - 1);
    for (let i = 0; i < ys.length - 1; i++) {
      const a = ys[i],
        b = ys[i + 1];
      for (let j = 0; j < 16; j++)
        pts.push([
          Math.round((i + j / 16) * step),
          Math.round(a + ((b - a) * j) / 16 + between(-3, 3)),
        ]);
    }
    let path =
      '<path fill="' +
      color +
      '" d="M0 265L' +
      pts.map((p) => p.join(" ")).join(" ") +
      "L920 " +
      ys.at(-1) +
      'V265Z"/>';
    if (trees)
      path += pts
        .map(([x, y]) => {
          const h = between(0.15, 1) * trees;
          return (
            '<use href="#fir" x="' +
            x +
            '" y="' +
            (y - h) +
            '" width="' +
            h * 0.52 +
            '" height="' +
            (h + 5) +
            '" color="' +
            color +
            '"/>'
          );
        })
        .join("");
    return path;
  };
  return `<svg class="sky" viewBox="0 0 920 260" aria-hidden="true" preserveAspectRatio="xMaxYMax slice">
 <defs>
 <radialGradient id="glow" cx=".65" cy=".68" r=".72"><stop stop-color="#c2f7d6"/><stop offset=".22" stop-color="#57a8b4"/><stop offset=".44" stop-color="#425f8d"/><stop offset=".74" stop-color="#273252"/><stop offset="1" stop-color="#141d30"/></radialGradient>
 <linearGradient id="sun" x2="0" y2="1"><stop stop-color="#fff9d5"/><stop offset="1" stop-color="#b2f9cd"/></linearGradient>
 <linearGradient id="fade"><stop stop-color="#121e2c"/><stop offset=".18" stop-color="#121e2c" stop-opacity=".94"/><stop offset=".52" stop-color="#121e2c" stop-opacity="0"/></linearGradient>
 <symbol id="fir" viewBox="0 0 26 54" preserveAspectRatio="none"><path fill="currentColor" d="M13 0 8 17l3-2-6 12 4-1-6 10 5-1-8 14 12-3v8h3v-8l11 3-8-14 5 1-7-11 4 2-6-12 4 2Z"/></symbol>
 </defs>
 <rect width="920" height="260" fill="url(#glow)"/>
 ${series(90, () => '<circle cx="' + between(20, 920) + '" cy="' + between(1, 125) + '" r="' + between(0.4, 1.35) + '" fill="white" opacity="' + between(0.25, 0.9) + '"/>')}
 <g stroke="#c1faed" stroke-width="1.4" opacity=".75"><path d="M390 65l48-23m-155 73 21-10M765 62l35-16M672 30l15-7"/></g>
 <circle cx="600" cy="149" r="97" fill="#dbfff0" opacity=".08"/><circle cx="600" cy="149" r="75" fill="#dbfff0" opacity=".12"/>
 <circle cx="600" cy="149" r="56" fill="url(#sun)"/>
 <g fill="#effff8" opacity=".48"><path d="M445 131h144l-67-3ZM602 117h166l-102-4ZM458 144h228l-90-4Z"/></g>
 ${ridge([174, 172, 158, 151, 123, 107, 129, 104, 127, 142, 161, 125, 116, 98, 118, 97, 114], "#608da0")}
 ${ridge([193, 178, 156, 115, 128, 101, 94, 133, 157, 140, 172, 160, 137, 118, 133, 115, 82], "#3d697f")}
 ${ridge([236, 197, 154, 174, 180, 158, 138, 151, 177, 192, 176, 183, 160, 157, 133, 115, 127], "#254e64", 8)}
 ${ridge([220, 192, 186, 177, 190, 201, 183, 188, 179, 201, 212, 209, 192, 158, 142, 140, 102], "#193449", 16)}
 ${ridge([180, 176, 184, 165, 152, 179, 201, 209, 215, 219, 238, 224, 210, 191, 174, 153, 150], "#102739", 29)}
 ${ridge([200, 194, 171, 183, 210, 230, 223, 233, 240, 254, 261, 254, 243, 223, 194, 186, 163], "#0a1929", 48)}
 <g fill="#081624">${[244, 283, 338, 763, 806, 839, 878, 901].map((x, i) => '<use href="#fir" x="' + x + '" y="' + [133, 174, 161, 159, 103, 128, 63, 30][i] + '" width="' + [53, 34, 54, 32, 55, 44, 68, 74][i] + '" height="' + [106, 75, 99, 92, 134, 108, 151, 195][i] + '" color="#081624"/>').join("")}</g>
 <rect width="920" height="260" fill="url(#fade)"/>
 </svg>`;
}
