import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { buildWorkbook, columnLetter, crc32, escapeXml, excelDate, unzip, zip } from '../src/utils/xlsx.js';

// The dependency-free Excel writer: its building blocks, then a whole workbook.

describe('xlsx building blocks', () => {
  test('column letters', () => {
    assert.deepEqual([0, 1, 25, 26, 27, 701, 702].map(columnLetter), ['A', 'B', 'Z', 'AA', 'AB', 'ZZ', 'AAA']);
  });

  test('dates become Excel day numbers', () => {
    assert.equal(excelDate('1900-03-01'), 61);
    assert.equal(excelDate('2026-12-25'), 46381);
  });

  test('text is escaped, and characters XML cannot hold are dropped', () => {
    assert.equal(escapeXml('Tom & "Jerry" <3'), 'Tom &amp; &quot;Jerry&quot; &lt;3');
    assert.equal(escapeXml('a\u0001b'), 'ab');
    assert.equal(escapeXml('Peñaranda'), 'Peñaranda');
  });

  test('CRC-32 matches the standard check value', () => {
    assert.equal(crc32(Buffer.from('123456789')), 0xcbf43926);
  });

  test('zip and unzip round-trip, including UTF-8 names and text', () => {
    const files = unzip(zip({ 'a.txt': 'hello', 'folder/ñ.xml': '<x>Peñaranda</x>', 'empty.txt': '' }));
    assert.equal(files['a.txt'].toString(), 'hello');
    assert.equal(files['folder/ñ.xml'].toString(), '<x>Peñaranda</x>');
    assert.equal(files['empty.txt'].length, 0);
  });
});

describe('buildWorkbook', () => {
  const book = () =>
    unzip(
      buildWorkbook({
        styles: { head: { font: { bold: true, color: 'FFFFFFFF' }, fill: 'FF1F3864' }, peso: { numFmt: '"₱"#,##0' } },
        conditionalStyles: { hot: { fill: 'FFF4CCCC' } },
        sheets: [
          {
            name: 'Sheet & one',
            columns: [10, 12],
            freezeRows: 1,
            autoFilter: 'A1:B3',
            merges: ['A5:B5'],
            rows: [
              [
                { value: 'Name', style: 'head' },
                { value: 'Amount', style: 'head' },
              ],
              ['Ana', { value: 1500, style: 'peso' }],
              ['Ben', { value: 250, style: 'peso' }],
              ['Total', { formula: 'SUM(B2:B3)', value: 1750, style: 'peso' }],
            ],
            conditional: [{ ref: 'B2:B3', rules: [{ type: 'cellIs', operator: 'greaterThan', formula: '1000', style: 'hot' }] }],
            validations: [{ ref: 'A2:A3', list: ['Ana', 'Ben'] }],
          },
        ],
      }),
    );

  test('has the parts Excel needs', () => {
    const files = book();
    assert.deepEqual(Object.keys(files).sort(), [
      '[Content_Types].xml',
      '_rels/.rels',
      'docProps/core.xml',
      'xl/_rels/workbook.xml.rels',
      'xl/styles.xml',
      'xl/workbook.xml',
      'xl/worksheets/sheet1.xml',
    ]);
  });

  test('cells, formulas with their result, and escaped sheet names', () => {
    const files = book();
    const sheet = files['xl/worksheets/sheet1.xml'].toString();
    assert.match(sheet, /<c r="A2" t="inlineStr"><is><t xml:space="preserve">Ana<\/t><\/is><\/c>/);
    assert.match(sheet, /<c r="B4" s="\d+"><f>SUM\(B2:B3\)<\/f><v>1750<\/v><\/c>/);
    assert.match(files['xl/workbook.xml'].toString(), /name="Sheet &amp; one"/);
    assert.match(files['xl/workbook.xml'].toString(), /'Sheet &amp; one'!\$A\$1:\$B\$3/); // the filter's hidden name
  });

  test('worksheet parts come in the order the format requires', () => {
    const sheet = book()['xl/worksheets/sheet1.xml'].toString();
    const order = [
      '<sheetViews>',
      '<cols>',
      '<sheetData>',
      '<autoFilter',
      '<mergeCells',
      '<conditionalFormatting',
      '<dataValidations',
      '<pageMargins',
    ];
    const positions = order.map((tag) => sheet.indexOf(tag));
    assert.ok(positions.every((at) => at >= 0));
    assert.deepEqual(
      [...positions].sort((a, b) => a - b),
      positions,
    );
  });

  test('styles: custom number format, fills and the conditional-format style', () => {
    const styles = book()['xl/styles.xml'].toString();
    assert.match(styles, /<numFmt numFmtId="164" formatCode="&quot;₱&quot;#,##0"\/>/);
    assert.match(styles, /<fgColor rgb="FF1F3864"\/>/);
    assert.match(styles, /<dxfs count="1"><dxf><fill><patternFill patternType="solid"><bgColor rgb="FFF4CCCC"\/>/);
  });
});
