"use client";

// Intentionally accepts only the sender's display name and artwork selection.
export async function storyImage(name: string, night: boolean): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1920;
  const c = canvas.getContext("2d");
  if (!c) throw Error("Canvas unavailable");
  async function art(file: string) {
    const img = new Image();
    img.src = file.startsWith("/") ? file : "/christmas/" + file;
    await img.decode();
    return img;
  }
  const [picture, holly, logo] = await Promise.all([
    art(night ? "johansen.webp" : "christmas-eve-1878.jpg"),
    art("holly-1901.png"),
    art("/xplor-logo.png"),
    document.fonts.load('400 140px "Great Vibes"'),
    document.fonts.ready,
  ]);
  const gold = "#ffe1a0";
  const script = '"Great Vibes",cursive';
  function text(
    value: string,
    y: number,
    size: number,
    face: string,
    color = gold,
    width = 915,
  ) {
    if (!c) return;
    c.fillStyle = color;
    c.textAlign = "center";
    do {
      c.font = size + "px " + face;
      size -= 2;
    } while (c.measureText(value).width > width && size > 32);
    c.fillText(value, 540, y, width);
  }
  const h = night ? 1570 : 1190,
    w = (h * picture.width) / picture.height;
  c.fillStyle = night ? "#061f20" : "#491024";
  c.fillRect(0, 0, 1080, 1920);
  c.filter = night ? "brightness(145%) saturate(140%)" : "none";
  c.drawImage(
    picture,
    540 - w * (night ? 0.598 : 0.6),
    night ? 260 : 380,
    w,
    h,
  );
  c.filter = "none";
  const veil = c.createLinearGradient(0, 0, 0, 1920);
  const base = night ? "#062426" : "#480b1c";
  for (const [stop, alpha] of [
    [0, "ff"],
    [0.2, "ff"],
    [0.39, "22"],
    [0.59, "00"],
    [0.73, "ab"],
    [0.81, "ff"],
    [1, "ff"],
  ] as const)
    veil.addColorStop(stop, base + alpha);
  c.fillStyle = veil;
  c.fillRect(0, 0, 1080, 1920);
  for (let i = 1; i < 155; i++) {
    const x = 70 + ((i * 347) % 940),
      y = 67 + ((i * 113) % 1750);
    if ((y < 470 && x > 160 && x < 920) || (y > 1290 && x > 130 && x < 950))
      continue;
    c.fillStyle = i % 4 ? "#fff8dfbb" : gold;
    c.shadowBlur = 16;
    c.shadowColor = "#ffb130";
    if (i % 11 === 0) {
      c.font = "38px Georgia";
      c.fillText("✦", x, y);
    } else {
      c.beginPath();
      c.arc(x, y, 1 + (i % 4), 0, 7);
      c.fill();
    }
  }
  c.shadowBlur = 0;
  for (const inset of [32, 45, 53]) {
    c.strokeStyle = gold;
    c.lineWidth = inset === 45 ? 4 : 1.5;
    c.strokeRect(inset, inset, 1080 - inset * 2, 1920 - inset * 2);
  }
  text("X P L O R    X R", 166, 34, "Georgia");
  c.shadowBlur = 19;
  c.shadowColor = "#360816";
  text("Secret Santa", 391, 192, script);
  text("✦", 484, 57, "Georgia");
  c.shadowBlur = 0;
  c.save();
  c.translate(540, 1370);
  c.fillStyle = "#fff3d6";
  c.beginPath();
  c.arc(0, 0, 158, 0, 2 * Math.PI);
  c.fill();
  c.clip();
  c.globalCompositeOperation = "multiply";
  c.drawImage(holly, -156, -156, 312, 312);
  c.globalCompositeOperation = "source-over";
  const enamel = c.createRadialGradient(-33, -52, 6, 0, 0, 115);
  enamel.addColorStop(0, "#aa2132");
  enamel.addColorStop(0.8, "#550516");
  enamel.addColorStop(1, "#290309");
  c.fillStyle = enamel;
  c.strokeStyle = "#d59a43";
  c.lineWidth = 5;
  c.beginPath();
  c.arc(0, 0, 113, 0, 2 * Math.PI);
  c.fill();
  c.stroke();
  c.clip();
  // The source mark sits on black. Screen the original detail onto enamel.
  c.globalCompositeOperation = "screen";
  c.filter = "grayscale(1) sepia(1) saturate(2.8) brightness(1.85)";
  c.drawImage(logo, 98, 172, 532, 325, -101, -62, 202, 124);
  c.restore();
  text("A   L E T T E R   F R O M", 1574, 28, "Georgia");
  text(name, 1695, 103, script, "#fff5d8", 860);
  text("M E R R Y    C H R I S T M A S", 1800, 31, "Georgia");
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(Error("Export failed"))),
      "image/png",
    ),
  );
}
