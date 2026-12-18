const fs = require('node:fs');
const path = require('node:path');
const { deflateSync } = require('node:zlib');

const ROOT = path.resolve(__dirname, '..');
const BUILD_DIR = path.join(ROOT, 'build');
const SIZE = 512;
const SAMPLES = 3;
const R_POINTS = [
    [148, 389],
    [148, 124],
    [278, 124],
    [315, 131],
    [345, 151],
    [364, 178],
    [371, 207],
    [366, 235],
    [350, 258],
    [323, 274],
    [286, 281],
    [148, 281],
];
const R_SEGMENTS = R_POINTS.slice(1).map((point, index) => [R_POINTS[index], point]);
R_SEGMENTS.push([
    [272, 281],
    [380, 389],
]);

function parseHex(color) {
    return [0, 2, 4].map((offset) => Number.parseInt(color.slice(offset + 1, offset + 3), 16));
}

function blend(left, right, amount) {
    return left.map((channel, index) => Math.round(channel + (right[index] - channel) * amount));
}

function roundedRectangleDistance(x, y, halfSize, radius) {
    const qx = Math.abs(x) - halfSize + radius;
    const qy = Math.abs(y) - halfSize + radius;
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - radius;
}

function segmentDistance(x, y, start, end) {
    const dx = end[0] - start[0];
    const dy = end[1] - start[1];
    const lengthSquared = dx * dx + dy * dy;
    const amount = Math.max(0, Math.min(1, ((x - start[0]) * dx + (y - start[1]) * dy) / lengthSquared));
    return Math.hypot(x - (start[0] + amount * dx), y - (start[1] + amount * dy));
}

function logoColor(x) {
    const amount = Math.max(0, Math.min(1, (x - 130) / 260));
    return amount < 0.55
        ? blend(parseHex('#52e0cc'), parseHex('#5e9dff'), amount / 0.55)
        : blend(parseHex('#5e9dff'), parseHex('#a18aff'), (amount - 0.55) / 0.45);
}

function renderPixel(x, y, monochrome) {
    const insideBackground = roundedRectangleDistance(x - 256, y - 256, 232, 76) <= 0;
    let distance = Number.POSITIVE_INFINITY;
    for (const [start, end] of R_SEGMENTS) {
        distance = Math.min(distance, segmentDistance(x, y, start, end));
    }
    const onLetter = distance <= 18;
    const onAccent = Math.hypot(x - 335, y - 178) <= 15;

    if (monochrome) {
        return onLetter || onAccent ? [0, 0, 0, 255] : [0, 0, 0, 0];
    }

    if (!insideBackground) return [0, 0, 0, 0];
    if (onAccent) return [255, 197, 104, 255];
    if (onLetter) return [...logoColor(x), 255];

    const vertical = Math.max(0, Math.min(1, (y - 24) / 464));
    return [...blend(parseHex('#1a2940'), parseHex('#111927'), vertical), 255];
}

function renderPng(size, monochrome = false) {
    const pixels = Buffer.alloc((size * 4 + 1) * size);
    const scale = SIZE / size;
    let outputOffset = 0;

    for (let y = 0; y < size; y += 1) {
        pixels[outputOffset++] = 0;
        for (let x = 0; x < size; x += 1) {
            const color = [0, 0, 0, 0];
            for (let sy = 0; sy < SAMPLES; sy += 1) {
                for (let sx = 0; sx < SAMPLES; sx += 1) {
                    const sample = renderPixel(
                        (x + (sx + 0.5) / SAMPLES) * scale,
                        (y + (sy + 0.5) / SAMPLES) * scale,
                        monochrome
                    );
                    for (let channel = 0; channel < 4; channel += 1) color[channel] += sample[channel];
                }
            }
            for (let channel = 0; channel < 4; channel += 1) {
                pixels[outputOffset++] = Math.round(color[channel] / (SAMPLES * SAMPLES));
            }
        }
    }

    return encodePng(size, size, pixels);
}

const CRC_TABLE = new Uint32Array(256);
for (let index = 0; index < CRC_TABLE.length; index += 1) {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    CRC_TABLE[index] = value >>> 0;
}

function crc32(data) {
    let crc = 0xffffffff;
    for (const byte of data) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
    const name = Buffer.from(type, 'ascii');
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const checksum = Buffer.alloc(4);
    checksum.writeUInt32BE(crc32(Buffer.concat([name, data])));
    return Buffer.concat([length, name, data, checksum]);
}

function encodePng(width, height, imageData) {
    const header = Buffer.alloc(13);
    header.writeUInt32BE(width, 0);
    header.writeUInt32BE(height, 4);
    header[8] = 8;
    header[9] = 6;
    header[10] = 0;
    header[11] = 0;
    header[12] = 0;
    return Buffer.concat([
        Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
        pngChunk('IHDR', header),
        pngChunk('IDAT', deflateSync(imageData, { level: 9 })),
        pngChunk('IEND', Buffer.alloc(0)),
    ]);
}

function encodeIco(png) {
    const header = Buffer.alloc(22);
    header.writeUInt16LE(0, 0);
    header.writeUInt16LE(1, 2);
    header.writeUInt16LE(1, 4);
    header[6] = 0;
    header[7] = 0;
    header[8] = 0;
    header[9] = 0;
    header.writeUInt16LE(1, 10);
    header.writeUInt16LE(32, 12);
    header.writeUInt32LE(png.length, 14);
    header.writeUInt32LE(22, 18);
    return Buffer.concat([header, png]);
}

fs.mkdirSync(BUILD_DIR, { recursive: true });
const appIcon = renderPng(SIZE);
const windowsIcon = renderPng(256);
const trayIcon = renderPng(16, true);
const trayIconRetina = renderPng(32, true);
fs.writeFileSync(path.join(BUILD_DIR, 'icon.png'), appIcon);
fs.writeFileSync(path.join(BUILD_DIR, 'icon.ico'), encodeIco(windowsIcon));
fs.writeFileSync(path.join(BUILD_DIR, 'icon-mac-trayTemplate.png'), trayIcon);
fs.writeFileSync(path.join(BUILD_DIR, 'icon-mac-trayTemplate@2x.png'), trayIconRetina);
fs.writeFileSync(path.join(ROOT, 'public', 'icon.png'), appIcon);
fs.writeFileSync(path.join(ROOT, 'src', 'renderer', 'assets', 'icon.png'), appIcon);
fs.writeFileSync(path.join(ROOT, 'docs', 'assets', 'ruang-icon.png'), appIcon);

console.log('Generated original Ruang app, tray, and renderer icons.');
