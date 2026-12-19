import zlib from 'node:zlib';

// A small Excel (.xlsx) writer with no dependencies.
//
// An .xlsx file is a zip archive of XML files (the Office Open XML
// format). We write exactly the parts Excel needs: the workbook, one XML
// file per sheet, a styles file, and the "content types" and
// "relationships" files that tie them together. Node already has
// compression (zlib) and checksums (zlib.crc32), so the zip container is
// a few dozen lines.
//
// Why not a library: the popular one (exceljs) pulls in packages with
// known security advisories and no fix, and we only need to *write* one
// kind of report. What this supports is what that report uses:
//   - text, numbers, dates and formulas (with their computed result, so
//     previews that don't recalculate still show numbers)
//   - named cell styles: font, fill, number format, alignment, border
//   - merged cells, column widths, a frozen header, filter buttons
//   - conditional formatting (formula rules and data bars)
//   - drop-down lists (data validation)

// ---------- Zip container ----------

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

/** CRC-32 of a buffer: zlib's when the Node version has it, otherwise the table above. */
export function crc32(buffer) {
  if (typeof zlib.crc32 === 'function') return zlib.crc32(buffer);
  let c = 0xffffffff;
  for (const byte of buffer) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function dosDateTime(date) {
  const time = (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2);
  const day = ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  return { time, day };
}

/** Pack { 'path/in/zip': string|Buffer } into one zip file (deflate-compressed). */
export function zip(files, modified = new Date()) {
  const { time, day } = dosDateTime(modified);
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const nameBytes = Buffer.from(name, 'utf8');
    const raw = Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8');
    const packed = zlib.deflateRawSync(raw);
    const crc = crc32(raw);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); // local file header signature
    local.writeUInt16LE(20, 4); // version needed: 2.0 (deflate)
    local.writeUInt16LE(0x0800, 6); // file names are UTF-8
    local.writeUInt16LE(8, 8); // method: deflate
    local.writeUInt16LE(time, 10);
    local.writeUInt16LE(day, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(packed.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    locals.push(local, nameBytes, packed);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); // central directory signature
    central.writeUInt16LE(20, 4); // made by
    central.writeUInt16LE(20, 6); // needed
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt16LE(time, 12);
    central.writeUInt16LE(day, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(packed.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt32LE(offset, 42); // where this file's local header starts
    centrals.push(central, nameBytes);

    offset += local.length + nameBytes.length + packed.length;
  }
  const directory = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); // end of central directory
  const count = Object.keys(files).length;
  end.writeUInt16LE(count, 8);
  end.writeUInt16LE(count, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}

/** Read a zip written by zip() (or any deflate/stored zip) back into { name: Buffer }. Used by the tests. */
export function unzip(buffer) {
  const endAt = buffer.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (endAt < 0) throw new Error('Not a zip file.');
  const count = buffer.readUInt16LE(endAt + 10);
  let at = buffer.readUInt32LE(endAt + 16);
  const files = {};
  for (let i = 0; i < count; i += 1) {
    const method = buffer.readUInt16LE(at + 10);
    const size = buffer.readUInt32LE(at + 20);
    const nameLength = buffer.readUInt16LE(at + 28);
    const extraLength = buffer.readUInt16LE(at + 30);
    const commentLength = buffer.readUInt16LE(at + 32);
    const localAt = buffer.readUInt32LE(at + 42);
    const name = buffer.toString('utf8', at + 46, at + 46 + nameLength);
    const dataAt = localAt + 30 + buffer.readUInt16LE(localAt + 26) + buffer.readUInt16LE(localAt + 28);
    const data = buffer.subarray(dataAt, dataAt + size);
    files[name] = method === 8 ? zlib.inflateRawSync(data) : Buffer.from(data);
    at += 46 + nameLength + extraLength + commentLength;
  }
  return files;
}

// ---------- Cells and addresses ----------

export const escapeXml = (text) =>
  String(text)
    .replace(/[^\u0009\u000a\u000d -퟿-�]/gu, '') // characters XML can't hold
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

/** 0 → "A", 25 → "Z", 26 → "AA". */
export function columnLetter(index) {
  let n = index + 1;
  let letters = '';
  while (n > 0) {
    const rest = (n - 1) % 26;
    letters = String.fromCharCode(65 + rest) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters;
}

/** "2026-12-25" → 46381, the number Excel stores for that date (days since 1899-12-30). */
export function excelDate(iso) {
  const [year, month, day] = iso.split('-').map(Number);
  return Date.UTC(year, month - 1, day) / 86400000 + 25569;
}

// ---------- Styles ----------

/**
 * Turn named styles into styles.xml. A style is
 *   { font: { bold, italic, size, color }, fill: 'FFRRGGBB', numFmt: '"₱"#,##0',
 *     align: { horizontal, vertical, wrap }, border: true }
 * and the result maps each name to its index in cellXfs.
 * Conditional-format styles (dxf) are { font: { color, bold }, fill }.
 */
function buildStyles(cellStyles, dxfStyles) {
  const fonts = ['<font><sz val="11"/><name val="Calibri"/><family val="2"/></font>'];
  const fills = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>'];
  const borders = ['<border><left/><right/><top/><bottom/><diagonal/></border>'];
  const numFmts = [];
  const xfs = ['<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'];
  const index = { default: 0 };
  const thin =
    '<border><left style="thin"><color rgb="FFD0D7DE"/></left><right style="thin"><color rgb="FFD0D7DE"/></right><top style="thin"><color rgb="FFD0D7DE"/></top><bottom style="thin"><color rgb="FFD0D7DE"/></bottom><diagonal/></border>';

  const fontXml = (font = {}) =>
    `<font>${font.bold ? '<b/>' : ''}${font.italic ? '<i/>' : ''}<sz val="${font.size ?? 11}"/>${font.color ? `<color rgb="${font.color}"/>` : ''}<name val="Calibri"/><family val="2"/></font>`;
  const add = (list, xml) => {
    const found = list.indexOf(xml);
    if (found >= 0) return found;
    list.push(xml);
    return list.length - 1;
  };

  for (const [name, style] of Object.entries(cellStyles)) {
    const fontId = add(fonts, fontXml(style.font));
    const fillId = style.fill
      ? add(fills, `<fill><patternFill patternType="solid"><fgColor rgb="${style.fill}"/><bgColor indexed="64"/></patternFill></fill>`)
      : 0;
    const borderId = style.border ? add(borders, thin) : 0;
    let numFmtId = 0;
    if (style.numFmt) {
      const existing = numFmts.findIndex((code) => code === style.numFmt);
      numFmtId = 164 + (existing >= 0 ? existing : numFmts.push(style.numFmt) - 1); // 164+ are custom formats
    }
    const align = style.align
      ? `<alignment${style.align.horizontal ? ` horizontal="${style.align.horizontal}"` : ''}${style.align.vertical ? ` vertical="${style.align.vertical}"` : ''}${style.align.wrap ? ' wrapText="1"' : ''}/>`
      : '';
    const flags = `${numFmtId ? ' applyNumberFormat="1"' : ''}${fontId ? ' applyFont="1"' : ''}${fillId ? ' applyFill="1"' : ''}${borderId ? ' applyBorder="1"' : ''}${align ? ' applyAlignment="1"' : ''}`;
    index[name] =
      xfs.push(`<xf numFmtId="${numFmtId}" fontId="${fontId}" fillId="${fillId}" borderId="${borderId}" xfId="0"${flags}>${align}</xf>`) - 1;
  }

  const dxfIndex = {};
  const dxfs = Object.entries(dxfStyles).map(([name, style], i) => {
    dxfIndex[name] = i;
    const font = style.font ? `<font>${style.font.bold ? '<b/>' : ''}${style.font.color ? `<color rgb="${style.font.color}"/>` : ''}</font>` : '';
    // In a conditional format the fill colour is the *background* colour.
    const fill = style.fill ? `<fill><patternFill patternType="solid"><bgColor rgb="${style.fill}"/></patternFill></fill>` : '';
    return `<dxf>${font}${fill}</dxf>`;
  });

  const xml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    (numFmts.length
      ? `<numFmts count="${numFmts.length}">${numFmts.map((code, i) => `<numFmt numFmtId="${164 + i}" formatCode="${escapeXml(code)}"/>`).join('')}</numFmts>`
      : '') +
    `<fonts count="${fonts.length}">${fonts.join('')}</fonts>` +
    `<fills count="${fills.length}">${fills.join('')}</fills>` +
    `<borders count="${borders.length}">${borders.join('')}</borders>` +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    `<cellXfs count="${xfs.length}">${xfs.join('')}</cellXfs>` +
    '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
    `<dxfs count="${dxfs.length}">${dxfs.join('')}</dxfs>` +
    '</styleSheet>';
  return { xml, index, dxfIndex };
}

// ---------- Sheets ----------

/**
 * A cell is null (empty), a string or number, or
 *   { value, formula, style, date: true }
 * `formula` is written without the leading "=". `value` is then the
 * cached result shown until Excel recalculates (which it does on open).
 */
function cellXml(ref, cell, styleIndex) {
  if (cell === null || cell === undefined) return '';
  const spec = typeof cell === 'object' ? cell : { value: cell };
  const s = spec.style ? ` s="${styleIndex[spec.style] ?? 0}"` : '';
  let value = spec.value;
  if (spec.date && typeof value === 'string') value = excelDate(value);
  if (spec.formula) {
    const isText = typeof value === 'string';
    const cached = value === undefined || value === null ? '' : `<v>${escapeXml(value)}</v>`;
    return `<c r="${ref}"${s}${isText ? ' t="str"' : ''}><f>${escapeXml(spec.formula)}</f>${cached}</c>`;
  }
  if (value === null || value === undefined || value === '') return spec.style ? `<c r="${ref}"${s}/>` : '';
  if (typeof value === 'number') return `<c r="${ref}"${s}><v>${value}</v></c>`;
  return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`;
}

function sheetXml(sheet, styles) {
  const views = sheet.freezeRows
    ? `<sheetViews><sheetView workbookViewId="0"${sheet.tabSelected ? ' tabSelected="1"' : ''}><pane ySplit="${sheet.freezeRows}" topLeftCell="A${sheet.freezeRows + 1}" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A${sheet.freezeRows + 1}" sqref="A${sheet.freezeRows + 1}"/></sheetView></sheetViews>`
    : `<sheetViews><sheetView workbookViewId="0"${sheet.tabSelected ? ' tabSelected="1"' : ''}/></sheetViews>`;
  const cols = sheet.columns?.length
    ? `<cols>${sheet.columns.map((width, i) => `<col min="${i + 1}" max="${i + 1}" width="${width}" customWidth="1"/>`).join('')}</cols>`
    : '';
  const rows = sheet.rows
    .map((row, r) => {
      if (!row) return '';
      const cells = Array.isArray(row) ? row : row.cells;
      const height = !Array.isArray(row) && row.height ? ` ht="${row.height}" customHeight="1"` : '';
      const inner = cells.map((cell, c) => cellXml(`${columnLetter(c)}${r + 1}`, cell, styles.index)).join('');
      return inner || height ? `<row r="${r + 1}"${height}>${inner}</row>` : '';
    })
    .join('');
  const filter = sheet.autoFilter ? `<autoFilter ref="${sheet.autoFilter}"/>` : '';
  const merges = sheet.merges?.length
    ? `<mergeCells count="${sheet.merges.length}">${sheet.merges.map((ref) => `<mergeCell ref="${ref}"/>`).join('')}</mergeCells>`
    : '';
  let priority = 0;
  const conditional = (sheet.conditional ?? [])
    .map(({ ref, rules }) => {
      const inner = rules
        .map((rule) => {
          priority += 1;
          if (rule.type === 'dataBar') {
            return `<cfRule type="dataBar" priority="${priority}"><dataBar><cfvo type="num" val="0"/><cfvo type="max"/><color rgb="${rule.color}"/></dataBar></cfRule>`;
          }
          const dxf = styles.dxfIndex[rule.style];
          if (rule.type === 'cellIs') {
            return `<cfRule type="cellIs" dxfId="${dxf}" priority="${priority}" operator="${rule.operator}"><formula>${escapeXml(rule.formula)}</formula></cfRule>`;
          }
          return `<cfRule type="expression" dxfId="${dxf}" priority="${priority}"${rule.stop ? ' stopIfTrue="1"' : ''}><formula>${escapeXml(rule.formula)}</formula></cfRule>`;
        })
        .join('');
      return `<conditionalFormatting sqref="${ref}">${inner}</conditionalFormatting>`;
    })
    .join('');
  const validations = sheet.validations?.length
    ? `<dataValidations count="${sheet.validations.length}">${sheet.validations
        .map(
          ({ ref, list, prompt }) =>
            `<dataValidation type="list" allowBlank="1" showInputMessage="1" showErrorMessage="1"${prompt ? ` promptTitle="${escapeXml(prompt.title)}" prompt="${escapeXml(prompt.text)}"` : ''} sqref="${ref}"><formula1>"${escapeXml(list.join(','))}"</formula1></dataValidation>`,
        )
        .join('')}</dataValidations>`
    : '';
  // The children of <worksheet> must come in this order, or Excel calls the file damaged.
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    views +
    '<sheetFormatPr defaultRowHeight="15"/>' +
    cols +
    `<sheetData>${rows}</sheetData>` +
    filter +
    merges +
    conditional +
    validations +
    '<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/>' +
    '</worksheet>'
  );
}

/**
 * Build a workbook.
 * @param {{ sheets: object[], styles: object, conditionalStyles?: object, title?: string, author?: string }} book
 * @returns {Buffer} the .xlsx file
 */
export function buildWorkbook({ sheets, styles: cellStyles, conditionalStyles = {}, title = '', author = '' }) {
  const styles = buildStyles(cellStyles, conditionalStyles);
  const files = {};
  const sheetEntries = sheets.map((sheet, i) => {
    files[`xl/worksheets/sheet${i + 1}.xml`] = sheetXml({ ...sheet, tabSelected: i === 0 }, styles);
    return `<sheet name="${escapeXml(sheet.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`;
  });
  // Filter buttons need a hidden name telling Excel which range they cover.
  const names = sheets
    .map((sheet, i) =>
      sheet.autoFilter
        ? `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${escapeXml(sheet.name)}'!${sheet.autoFilter.replace(/([A-Z]+)(\d+)/g, '$$$1$$$2')}</definedName>`
        : '',
    )
    .join('');

  files['[Content_Types].xml'] =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
    sheets
      .map(
        (_, i) =>
          `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
      )
      .join('') +
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
    '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>' +
    '</Types>';
  files['_rels/.rels'] =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
    '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>' +
    '</Relationships>';
  files['docProps/core.xml'] =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
    `<dc:title>${escapeXml(title)}</dc:title><dc:creator>${escapeXml(author)}</dc:creator>` +
    `<dcterms:created xsi:type="dcterms:W3CDTF">${new Date().toISOString().slice(0, 19)}Z</dcterms:created>` +
    '</cp:coreProperties>';
  files['xl/workbook.xml'] =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    '<bookViews><workbookView activeTab="0"/></bookViews>' +
    `<sheets>${sheetEntries.join('')}</sheets>` +
    (names ? `<definedNames>${names}</definedNames>` : '') +
    // Recalculate every formula when the file is opened, so totals are always current.
    '<calcPr calcId="191029" fullCalcOnLoad="1"/>' +
    '</workbook>';
  files['xl/_rels/workbook.xml.rels'] =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    sheets
      .map(
        (_, i) =>
          `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
      )
      .join('') +
    `<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
    '</Relationships>';
  files['xl/styles.xml'] = styles.xml;
  return zip(files);
}
