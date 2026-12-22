'use strict';

const { PNG } = require('pngjs');

const MAX_BYTES = 6 * 1024 * 1024;
const WORK_SIZE = 256;

// Crisp 5x7 uppercase bitmap glyphs for poster banners without OS font deps.
const FONT_5X7 = {
    A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
    B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
    C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
    D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
    E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
    I: ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
    J: ['00111', '00010', '00010', '00010', '10010', '10010', '01100'],
    L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
    N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
    O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
    R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
    S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
    T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
    V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
    W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
    ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
    $: ['00100', '01111', '10100', '01110', '00101', '11110', '00100'],
    0: ['01110', '10011', '10101', '10101', '11001', '10001', '01110'],
    1: ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
    ',': ['00000', '00000', '00000', '00000', '00000', '00100', '01000'],
};

function clampByte(n) {
    return n < 0 ? 0 : n > 255 ? 255 : Math.round(n);
}

function createCanvas(width, height, [r, g, b, a = 255] = [0, 0, 0, 255]) {
    const png = new PNG({ width, height });
    for (let i = 0; i < png.data.length; i += 4) {
        png.data[i] = r;
        png.data[i + 1] = g;
        png.data[i + 2] = b;
        png.data[i + 3] = a;
    }
    return png;
}

function setPixel(png, x, y, r, g, b, a = 255) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    if (ix < 0 || iy < 0 || ix >= png.width || iy >= png.height) return;
    const idx = (iy * png.width + ix) * 4;
    if (a >= 255) {
        png.data[idx] = r;
        png.data[idx + 1] = g;
        png.data[idx + 2] = b;
        png.data[idx + 3] = 255;
        return;
    }
    const alpha = a / 255;
    const inv = 1 - alpha;
    png.data[idx] = clampByte(r * alpha + png.data[idx] * inv);
    png.data[idx + 1] = clampByte(g * alpha + png.data[idx + 1] * inv);
    png.data[idx + 2] = clampByte(b * alpha + png.data[idx + 2] * inv);
    png.data[idx + 3] = 255;
}

function fillRect(png, x, y, w, h, color) {
    const [r, g, b, a = 255] = color;
    const x0 = Math.max(0, Math.floor(x));
    const y0 = Math.max(0, Math.floor(y));
    const x1 = Math.min(png.width, Math.floor(x + w));
    const y1 = Math.min(png.height, Math.floor(y + h));
    for (let py = y0; py < y1; py++) {
        for (let px = x0; px < x1; px++) {
            setPixel(png, px, py, r, g, b, a);
        }
    }
}

function drawText(png, text, startX, startY, scale, color) {
    const str = String(text || '').toUpperCase();
    const [r, g, b, a = 255] = color;
    let cursor = startX;
    for (const ch of str) {
        const glyph = FONT_5X7[ch] || FONT_5X7[' '];
        for (let row = 0; row < glyph.length; row++) {
            for (let col = 0; col < glyph[row].length; col++) {
                if (glyph[row][col] === '1') {
                    fillRect(png, cursor + col * scale, startY + row * scale, scale, scale, [r, g, b, a]);
                }
            }
        }
        cursor += 6 * scale;
    }
}

function textWidth(text, scale) {
    const len = String(text || '').length;
    return len > 0 ? (len * 6 - 1) * scale : 0;
}

function resizePng(src, targetW, targetH) {
    const out = new PNG({ width: targetW, height: targetH });
    for (let y = 0; y < targetH; y++) {
        const sy = Math.min(src.height - 1, Math.floor((y * src.height) / targetH));
        for (let x = 0; x < targetW; x++) {
            const sx = Math.min(src.width - 1, Math.floor((x * src.width) / targetW));
            const sIdx = (sy * src.width + sx) * 4;
            const dIdx = (y * targetW + x) * 4;
            out.data[dIdx] = src.data[sIdx];
            out.data[dIdx + 1] = src.data[sIdx + 1];
            out.data[dIdx + 2] = src.data[sIdx + 2];
            out.data[dIdx + 3] = src.data[sIdx + 3];
        }
    }
    return out;
}

function blit(dest, src, dx, dy) {
    for (let y = 0; y < src.height; y++) {
        for (let x = 0; x < src.width; x++) {
            const idx = (y * src.width + x) * 4;
            setPixel(dest, dx + x, dy + y, src.data[idx], src.data[idx + 1], src.data[idx + 2], src.data[idx + 3]);
        }
    }
}

function applyGreyscale(png) {
    for (let i = 0; i < png.data.length; i += 4) {
        const luma = clampByte(0.299 * png.data[i] + 0.587 * png.data[i + 1] + 0.114 * png.data[i + 2]);
        png.data[i] = luma;
        png.data[i + 1] = luma;
        png.data[i + 2] = luma;
    }
    return png;
}

function applyInvert(png) {
    for (let i = 0; i < png.data.length; i += 4) {
        png.data[i] = 255 - png.data[i];
        png.data[i + 1] = 255 - png.data[i + 1];
        png.data[i + 2] = 255 - png.data[i + 2];
    }
    return png;
}

function applySepia(png) {
    for (let i = 0; i < png.data.length; i += 4) {
        const r = png.data[i];
        const g = png.data[i + 1];
        const b = png.data[i + 2];
        png.data[i] = clampByte(0.393 * r + 0.769 * g + 0.189 * b);
        png.data[i + 1] = clampByte(0.349 * r + 0.686 * g + 0.168 * b);
        png.data[i + 2] = clampByte(0.272 * r + 0.534 * g + 0.131 * b);
    }
    return png;
}

function applyPixelate(png, block = 12) {
    const out = resizePng(png, png.width, png.height);
    for (let y = 0; y < png.height; y += block) {
        for (let x = 0; x < png.width; x += block) {
            const sx = Math.min(png.width - 1, x + Math.floor(block / 2));
            const sy = Math.min(png.height - 1, y + Math.floor(block / 2));
            const idx = (sy * png.width + sx) * 4;
            fillRect(out, x, y, block, block, [png.data[idx], png.data[idx + 1], png.data[idx + 2], png.data[idx + 3]]);
        }
    }
    return out;
}

function applyBlur(png, radius = 4) {
    const out = new PNG({ width: png.width, height: png.height });
    const w = png.width;
    const h = png.height;
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            let r = 0;
            let g = 0;
            let b = 0;
            let a = 0;
            let count = 0;
            for (let ky = -radius; ky <= radius; ky += 2) {
                const py = Math.min(h - 1, Math.max(0, y + ky));
                for (let kx = -radius; kx <= radius; kx += 2) {
                    const px = Math.min(w - 1, Math.max(0, x + kx));
                    const idx = (py * w + px) * 4;
                    r += png.data[idx];
                    g += png.data[idx + 1];
                    b += png.data[idx + 2];
                    a += png.data[idx + 3];
                    count++;
                }
            }
            const oIdx = (y * w + x) * 4;
            out.data[oIdx] = clampByte(r / count);
            out.data[oIdx + 1] = clampByte(g / count);
            out.data[oIdx + 2] = clampByte(b / count);
            out.data[oIdx + 3] = clampByte(a / count);
        }
    }
    return out;
}

function applyJail(src) {
    const png = applyGreyscale(resizePng(src, WORK_SIZE, WORK_SIZE));
    fillRect(png, 0, 0, WORK_SIZE, WORK_SIZE, [20, 25, 35, 40]);

    // Top and bottom steel crossbars
    fillRect(png, 0, 14, WORK_SIZE, 10, [32, 36, 42, 245]);
    fillRect(png, 0, WORK_SIZE - 24, WORK_SIZE, 10, [32, 36, 42, 245]);

    // Vertical steel bars with highlight edge
    const bars = 6;
    const spacing = WORK_SIZE / bars;
    for (let i = 0; i < bars; i++) {
        const bx = Math.round(i * spacing + spacing / 2 - 5);
        fillRect(png, bx, 0, 10, WORK_SIZE, [28, 32, 38, 245]);
        fillRect(png, bx + 2, 0, 2, WORK_SIZE, [120, 130, 145, 190]);
    }

    // Center dark badge
    fillRect(png, 38, WORK_SIZE - 56, WORK_SIZE - 76, 28, [18, 18, 22, 230]);
    const w = textWidth('JAILED', 3);
    drawText(png, 'JAILED', Math.round((WORK_SIZE - w) / 2), WORK_SIZE - 52, 3, [235, 75, 75, 255]);
    return png;
}

function applyWanted(src) {
    const poster = createCanvas(320, 400, [224, 196, 146, 255]);
    // Aged paper border & inner frame
    fillRect(poster, 8, 8, 304, 384, [198, 164, 110, 255]);
    fillRect(poster, 14, 14, 292, 372, [232, 206, 158, 255]);
    fillRect(poster, 22, 22, 276, 356, [72, 46, 26, 255]);
    fillRect(poster, 26, 26, 268, 348, [236, 212, 166, 255]);

    const wTitle = textWidth('WANTED', 5);
    drawText(poster, 'WANTED', Math.round((320 - wTitle) / 2), 40, 5, [72, 42, 22, 255]);

    const sub = 'DEAD OR ALIVE';
    const wSub = textWidth(sub, 2);
    drawText(poster, sub, Math.round((320 - wSub) / 2), 84, 2, [96, 56, 30, 255]);

    const avatar = applySepia(resizePng(src, 210, 210));
    fillRect(poster, 51, 108, 218, 218, [72, 46, 26, 255]);
    blit(poster, avatar, 55, 112);

    const reward = '$1,000,000';
    const wReward = textWidth(reward, 3);
    drawText(poster, reward, Math.round((320 - wReward) / 2), 342, 3, [72, 42, 22, 255]);
    return poster;
}

function applyWasted(src) {
    const png = applyGreyscale(resizePng(src, WORK_SIZE, WORK_SIZE));
    fillRect(png, 0, 0, WORK_SIZE, WORK_SIZE, [150, 20, 25, 45]);
    fillRect(png, 0, 96, WORK_SIZE, 64, [15, 15, 18, 215]);
    const w = textWidth('WASTED', 4);
    drawText(png, 'WASTED', Math.round((WORK_SIZE - w) / 2), 114, 4, [235, 58, 66, 255]);
    return png;
}

const EFFECTS = {
    jail: applyJail,
    jailed: applyJail,
    wanted: applyWanted,
    wasted: applyWasted,
    blur: (png) => applyBlur(resizePng(png, WORK_SIZE, WORK_SIZE), 5),
    pixelate: (png) => applyPixelate(resizePng(png, WORK_SIZE, WORK_SIZE), 12),
    invert: (png) => applyInvert(resizePng(png, WORK_SIZE, WORK_SIZE)),
    greyscale: (png) => applyGreyscale(resizePng(png, WORK_SIZE, WORK_SIZE)),
    sepia: (png) => applySepia(resizePng(png, WORK_SIZE, WORK_SIZE)),
};

async function fetchImagePng(url, fetchImpl = fetch) {
    const parsed = new URL(url);
    if (!['http:', 'https:'].includes(parsed.protocol)) {
        throw new Error('Only http/https image URLs are allowed');
    }
    const res = await fetchImpl(url, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`HTTP ${res.status} downloading image`);
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > MAX_BYTES) throw new Error('Image exceeds 6 MB size limit');
    return PNG.sync.read(buf);
}

function renderEffectFromPng(png, effectName) {
    const fn = EFFECTS[String(effectName || '').toLowerCase()];
    if (!fn) throw new Error(`Unknown image effect: ${effectName}`);
    const out = fn(png);
    return PNG.sync.write(out);
}

async function generateEffect(url, effectName, fetchImpl = fetch) {
    // Ask Discord CDN for PNG directly when URL is Discord avatar/banner
    let targetUrl = url;
    if (url.includes('cdn.discordapp.com') && !url.includes('.png')) {
        targetUrl = url.replace(/\.(webp|jpg|jpeg)(\?.*)?$/i, '.png$2');
    }
    const src = await fetchImagePng(targetUrl, fetchImpl);
    return renderEffectFromPng(src, effectName);
}

module.exports = {
    EFFECTS,
    createCanvas,
    fetchImagePng,
    renderEffectFromPng,
    generateEffect,
};
