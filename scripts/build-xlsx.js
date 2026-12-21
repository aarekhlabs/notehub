// Copies ExcelJS's offline browser distribution into the app-owned build directory.
const fs = require('fs');
const path = require('path');

const source = require.resolve('exceljs/dist/exceljs.min.js');
const output = path.join(__dirname, '..', 'src', 'renderer', 'build', 'exceljs.js');

fs.mkdirSync(path.dirname(output), { recursive: true });
fs.copyFileSync(source, output);
console.log('ExcelJS browser bundle written to src/renderer/build/exceljs.js');
