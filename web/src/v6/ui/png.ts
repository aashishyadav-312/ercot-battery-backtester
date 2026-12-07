// Chart to PNG. The charts use echarts' SVG renderer, whose getDataURL gives SVG, so the picture is drawn onto a canvas.
import type { ECharts } from 'echarts/core';

const SCALE = 2;

function load(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('The chart picture could not be drawn.'));
    img.src = url;
  });
}

/** PNG bytes of a live chart on the page's own background colour. */
export async function chartToPng(chart: ECharts, background: string): Promise<Blob> {
  const url = chart.getDataURL({ type: 'png', pixelRatio: SCALE, backgroundColor: background });
  const img = await load(url);
  const canvas = document.createElement('canvas');
  const w = chart.getWidth();
  const h = chart.getHeight();
  canvas.width = w * SCALE;
  canvas.height = h * SCALE;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No canvas');
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('No picture'))), 'image/png'));
}

export function downloadBlob(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
