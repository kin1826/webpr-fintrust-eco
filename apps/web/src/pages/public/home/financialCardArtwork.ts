import { CanvasTexture, SRGBColorSpace } from 'three';

export type CardFace = 'front' | 'back' | 'analytics';

const WIDTH = 900;
const HEIGHT = 568;
const FONT = '"Be Vietnam Pro", system-ui, sans-serif';

function drawBrand(ctx: CanvasRenderingContext2D) {
  ctx.fillStyle = '#f4fffb';
  ctx.beginPath();
  ctx.roundRect(64, 55, 80, 80, 18);
  ctx.fill();
  ctx.fillStyle = '#047857';
  ctx.font = `700 51px ${FONT}`;
  ctx.fillText('F', 87, 114);
  ctx.fillStyle = '#f4fffb';
  ctx.font = `700 49px ${FONT}`;
  ctx.fillText('FinTrust', 165, 113);
}

function drawBars(
  ctx: CanvasRenderingContext2D,
  x: number,
  bottom: number,
  heights: number[],
  colors: string[],
  size: number,
) {
  heights.forEach((height, index) => {
    ctx.fillStyle = colors[index];
    ctx.beginPath();
    ctx.roundRect(x + index * size * 1.4, bottom - height, size, height, 7);
    ctx.fill();
  });
}

function drawAnalytics(ctx: CanvasRenderingContext2D) {
  const glass = ctx.createLinearGradient(0, 0, WIDTH, HEIGHT);
  glass.addColorStop(0, '#ffffff');
  glass.addColorStop(1, '#e0f6ed');
  ctx.fillStyle = glass;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.fillStyle = '#9bcebe';
  for (const [width, y] of [[214, 81], [155, 132]]) {
    ctx.beginPath();
    ctx.roundRect(76, y, width, 20, 10);
    ctx.fill();
  }

  ctx.strokeStyle = '#b8dfd1';
  ctx.lineWidth = 2;
  for (const y of [226, 303, 380, 457]) {
    ctx.beginPath();
    ctx.moveTo(75, y);
    ctx.lineTo(817, y);
    ctx.stroke();
  }

  drawBars(ctx, 391, 457, [107, 164, 226, 298], ['#a5ddce', '#77cdb5', '#52bd9e', '#2ca583'], 80);
}

function traceWave(ctx: CanvasRenderingContext2D) {
  ctx.beginPath();
  ctx.moveTo(0, 440);
  ctx.bezierCurveTo(270, 570, 441, 435, 574, 310);
  ctx.bezierCurveTo(692, 199, 780, 143, 900, 189);
}

function drawFinancialFace(ctx: CanvasRenderingContext2D, face: Exclude<CardFace, 'analytics'>) {
  const satin = ctx.createLinearGradient(0, 0, 750, 535);
  satin.addColorStop(0, '#2b6163');
  satin.addColorStop(.48, '#153447');
  satin.addColorStop(1, '#0f172a');
  ctx.fillStyle = satin;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  traceWave(ctx);
  ctx.lineTo(WIDTH, HEIGHT);
  ctx.lineTo(0, HEIGHT);
  ctx.closePath();
  const emerald = ctx.createLinearGradient(560, 515, 805, 170);
  emerald.addColorStop(0, '#112f38');
  emerald.addColorStop(.52, '#065f46');
  emerald.addColorStop(1, '#11946c');
  ctx.fillStyle = emerald;
  ctx.fill();

  traceWave(ctx);
  const edge = ctx.createLinearGradient(270, 0, WIDTH, 0);
  edge.addColorStop(0, '#34d39900');
  edge.addColorStop(1, '#34d399');
  ctx.strokeStyle = edge;
  ctx.lineWidth = 7;
  ctx.stroke();

  drawBrand(ctx);
  ctx.fillStyle = '#e5f3f2';

  if (face === 'back') {
    ctx.font = `600 37px ${FONT}`;
    ctx.fillText('Financial Health Identity', 64, 310);
    return;
  }

  ctx.font = `600 35px ${FONT}`;
  ctx.fillText('Financial Health Score', 64, 296);
  ctx.fillStyle = '#fff';
  ctx.font = `700 124px ${FONT}`;
  ctx.fillText('87', 61, 426);
  const scoreEnd = 61 + ctx.measureText('87').width;
  ctx.fillStyle = '#c1d6df';
  ctx.font = `500 55px ${FONT}`;
  ctx.fillText('/ 100', scoreEnd + 17, 424);

  drawBars(ctx, 709, 437, [46, 72, 105], ['#65cdad', '#a4e7d3', '#f4fffb'], 34);
}

export function makeCardTexture(face: CardFace) {
  const canvas = document.createElement('canvas');
  const scale = face === 'front' ? 1.7 : 1;
  canvas.width = Math.round(WIDTH * scale);
  canvas.height = Math.round(HEIGHT * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Card artwork requires a 2D canvas.');

  ctx.scale(scale, scale);
  ctx.beginPath();
  ctx.roundRect(0, 0, WIDTH, HEIGHT, 29);
  ctx.clip();
  if (face === 'analytics') drawAnalytics(ctx);
  else drawFinancialFace(ctx, face);

  ctx.strokeStyle = face === 'analytics' ? '#afd7c9' : '#c5fff780';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(2, 2, WIDTH - 4, HEIGHT - 4, 28);
  ctx.stroke();

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}
