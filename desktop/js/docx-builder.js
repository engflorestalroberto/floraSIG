/**
 * FloraSIG Desktop — Gerador Nativo de Relatório Word (.docx OOXML)
 * Gera documento Word A4 profissional sem dependências externas:
 * - Cabeçalho e Rodapé com numeração automática de páginas
 * - Capa / Quadro de Identificação do Projeto e Perímetro KML
 * - Seção 1: Resumo Quantitativo e Dendrométrico
 * - Seção 2: Mapa de Localização (PNG HD embutido)
 * - Seção 3: Composição Florística (Tabela por Espécie com nomes científicos em itálico)
 * - Seção 4: Distribuição Fitossanitária
 * - Seção 5: Relação Completa dos Indivíduos Arbóreos (CAP/Fustes, DAP eq., UTM, Dentro/Fora, Obs.)
 * - Seção 6: Anexo Fotográfico em grade de 2 colunas com legendas automáticas
 */
(function (global) {
  'use strict';

  const EMU_PER_CM = 360000;
  const COLOR_PRIMARY = '1B5E20';
  const COLOR_DARK = '0F3D14';
  const COLOR_LIGHT_BG = 'EEF6F0';
  const COLOR_ZEBRA = 'F8FAF9';
  const COLOR_BORDER = 'C8D6CC';
  const COLOR_INSIDE = '166534';
  const COLOR_OUTSIDE = 'B91C1C';

  function xmlEsc(str) {
    return String(str == null ? '' : str)
      .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  function fmtNum(n, dec) {
    if (n == null || isNaN(n)) return '-';
    return Number(n).toFixed(dec != null ? dec : 2).replace('.', ',');
  }

  function formatDateBR(date) {
    const d = date || new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
  }

  function runXml(text, opts) {
    const o = opts || {};
    const sz = Math.round((o.sizePt || 10) * 2);
    let rPr = `<w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/><w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/>`;
    if (o.bold) rPr += '<w:b/>';
    if (o.italic) rPr += '<w:i/>';
    if (o.color) rPr += `<w:color w:val="${o.color}"/>`;
    const lines = String(text == null ? '' : text).split('\n');
    const content = lines.map((line, i) =>
      (i > 0 ? '<w:br/>' : '') + `<w:t xml:space="preserve">${xmlEsc(line)}</w:t>`
    ).join('');
    return `<w:r><w:rPr>${rPr}</w:rPr>${content}</w:r>`;
  }

  function paraXml(runsOrText, opts) {
    const o = opts || {};
    let pPr = '';
    if (o.align) pPr += `<w:jc w:val="${o.align}"/>`;
    if (o.spaceBefore != null || o.spaceAfter != null || o.line != null) {
      pPr += `<w:spacing${o.spaceBefore != null ? ` w:before="${o.spaceBefore}"` : ''}${o.spaceAfter != null ? ` w:after="${o.spaceAfter}"` : ''}${o.line != null ? ` w:line="${o.line}" w:lineRule="auto"` : ''}/>`;
    }
    if (o.keepNext) pPr += '<w:keepNext/>';
    if (o.pageBreakBefore) pPr += '<w:pageBreakBefore/>';
    if (o.shading) pPr += `<w:shd w:val="clear" w:color="auto" w:fill="${o.shading}"/>`;
    if (o.borderBottom) {
      pPr += `<w:pBdr><w:bottom w:val="single" w:sz="12" w:space="4" w:color="${o.borderBottom}"/></w:pBdr>`;
    }

    const inner = Array.isArray(runsOrText)
      ? runsOrText.join('')
      : (typeof runsOrText === 'string' && runsOrText.startsWith('<w:r') ? runsOrText : runXml(runsOrText, o));

    return `<w:p>${pPr ? '<w:pPr>' + pPr + '</w:pPr>' : ''}${inner}</w:p>`;
  }

  function headingXml(text, pageBreak) {
    return paraXml(
      runXml(text, { bold: true, sizePt: 12, color: COLOR_DARK }),
      {
        spaceBefore: 240,
        spaceAfter: 100,
        keepNext: true,
        pageBreakBefore: !!pageBreak,
        borderBottom: COLOR_PRIMARY
      }
    );
  }

  function cellXml(contentXml, widthTwips, opts) {
    const o = opts || {};
    let tcPr = `<w:tcW w:w="${widthTwips}" w:type="dxa"/>`;
    if (o.colSpan && o.colSpan > 1) tcPr += `<w:gridSpan w:val="${o.colSpan}"/>`;
    if (o.shading) tcPr += `<w:shd w:val="clear" w:color="auto" w:fill="${o.shading}"/>`;
    if (o.vAlign) tcPr += `<w:vAlign w:val="${o.vAlign}"/>`;
    const mar = o.margin || { top: 75, bottom: 75, left: 100, right: 100 };
    tcPr += `<w:tcMar><w:top w:w="${mar.top}" w:type="dxa"/><w:bottom w:w="${mar.bottom}" w:type="dxa"/><w:left w:w="${mar.left}" w:type="dxa"/><w:right w:w="${mar.right}" w:type="dxa"/></w:tcMar>`;
    if (o.borders === 'none') {
      tcPr += '<w:tcBorders><w:top w:val="none"/><w:left w:val="none"/><w:bottom w:val="none"/><w:right w:val="none"/></w:tcBorders>';
    }
    return `<w:tc><w:tcPr>${tcPr}</w:tcPr>${contentXml}</w:tc>`;
  }

  function tableXml(colWidths, rowsXml, opts) {
    const o = opts || {};
    const totalW = colWidths.reduce((a, b) => a + b, 0);
    const borderColor = o.borderColor || COLOR_BORDER;
    const borderVal = o.noBorders ? 'none' : 'single';
    const tblPr = `
      <w:tblPr>
        <w:tblW w:w="${totalW}" w:type="dxa"/>
        <w:jc w:val="center"/>
        <w:tblBorders>
          <w:top w:val="${borderVal}" w:sz="4" w:space="0" w:color="${borderColor}"/>
          <w:left w:val="${borderVal}" w:sz="4" w:space="0" w:color="${borderColor}"/>
          <w:bottom w:val="${borderVal}" w:sz="4" w:space="0" w:color="${borderColor}"/>
          <w:right w:val="${borderVal}" w:sz="4" w:space="0" w:color="${borderColor}"/>
          <w:insideH w:val="${borderVal}" w:sz="4" w:space="0" w:color="${borderColor}"/>
          <w:insideV w:val="${borderVal}" w:sz="4" w:space="0" w:color="${borderColor}"/>
        </w:tblBorders>
        <w:tblLayout w:type="fixed"/>
      </w:tblPr>`;
    const tblGrid = '<w:tblGrid>' + colWidths.map((w) => `<w:gridCol w:w="${w}"/>`).join('') + '</w:tblGrid>';
    return `<w:tbl>${tblPr}${tblGrid}${rowsXml.join('')}</w:tbl>`;
  }

  function rowXml(cells, opts) {
    const o = opts || {};
    let trPr = '<w:cantSplit/>';
    if (o.header) trPr += '<w:tblHeader/>';
    return `<w:tr><w:trPr>${trPr}</w:trPr>${cells.join('')}</w:tr>`;
  }

  function imageParagraphXml(rId, docPrId, widthCm, heightCm, altName) {
    const cx = Math.round(widthCm * EMU_PER_CM);
    const cy = Math.round(heightCm * EMU_PER_CM);
    const safeName = xmlEsc(altName || ('Img_' + docPrId));
    const drawing = `
      <w:r>
        <w:drawing>
          <wp:inline distT="0" distB="0" distL="0" distR="0"
            xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing">
            <wp:extent cx="${cx}" cy="${cy}"/>
            <wp:effectExtent l="0" t="0" r="0" b="0"/>
            <wp:docPr id="${docPrId}" name="${safeName}"/>
            <wp:cNvGraphicFramePr>
              <a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/>
            </wp:cNvGraphicFramePr>
            <a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
              <a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">
                <pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
                  <pic:nvPicPr>
                    <pic:cNvPr id="${docPrId}" name="${safeName}"/>
                    <pic:cNvPicPr/>
                  </pic:nvPicPr>
                  <pic:blipFill>
                    <a:blip r:embed="${rId}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"/>
                    <a:stretch><a:fillRect/></a:stretch>
                  </pic:blipFill>
                  <pic:spPr>
                    <a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm>
                    <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
                  </pic:spPr>
                </pic:pic>
              </a:graphicData>
            </a:graphic>
          </wp:inline>
        </w:drawing>
      </w:r>`;
    return `<w:p><w:pPr><w:jc w:val="center"/><w:spacing w:before="60" w:after="60"/></w:pPr>${drawing}</w:p>`;
  }

  /**
   * Constrói o arquivo .docx completo e retorna um Blob.
   */
  async function buildReportDocx(params) {
    const { meta, project, trees, summary, mapPngBytes, photos } = params;
    const mediaEntries = [];
    const rels = [
      { id: 'rId1', type: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles', target: 'styles.xml' },
      { id: 'rId2', type: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/header', target: 'header1.xml' },
      { id: 'rId3', type: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer', target: 'footer1.xml' }
    ];

    let nextRelNum = 4;
    let nextDocPrId = 1;

    function registerImage(bytes, ext) {
      const rId = 'rId' + (nextRelNum++);
      const fileName = `image${nextRelNum}.${ext}`;
      mediaEntries.push({ name: 'word/media/' + fileName, data: bytes, compress: false });
      rels.push({
        id: rId,
        type: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/image',
        target: 'media/' + fileName
      });
      return rId;
    }

    const bodyParts = [];
    const todayStr = formatDateBR(new Date());

    // ==================== CABEÇALHO / IDENTIFICAÇÃO ====================
    // Largura útil A4 com margens de 2 cm = 9638 twips
    const W_FULL = 9638;

    bodyParts.push(tableXml([W_FULL], [
      rowXml([
        cellXml(
          paraXml(runXml(meta.title || 'RELATÓRIO TÉCNICO DE LEVANTAMENTO FLORÍSTICO', { bold: true, sizePt: 15, color: 'FFFFFF' }), { align: 'center', spaceBefore: 100, spaceAfter: 60 }) +
          paraXml(runXml(meta.projectName || project.name || '', { bold: false, sizePt: 11, color: 'DCFCE7' }), { align: 'center', spaceBefore: 0, spaceAfter: 100 }),
          W_FULL,
          { shading: COLOR_PRIMARY }
        )
      ])
    ], { borderColor: COLOR_PRIMARY }));

    bodyParts.push(paraXml('', { spaceBefore: 80, spaceAfter: 80 }));

    // Quadro de metadados do projeto
    const perInfo = project.perimeter
      ? `${project.perimeter.name} — Área: ${fmtNum(project.perimeter.areaHa, 4)} ha (${fmtNum(project.perimeter.areaM2, 1)} m²) | Perímetro: ${fmtNum(project.perimeter.perimeterM, 1)} m`
      : 'Não informado';

    const metaRows = [
      ['Projeto / Processo:', meta.projectName || project.name || '-'],
      ['Local / Município:', meta.location || '-'],
      ['Contratante / Órgão:', meta.client || '-'],
      ['Responsável Técnico:', meta.technician || '-'],
      ['Sistema de Referência:', project.datum || 'SIRGAS 2000 / WGS84 (UTM)'],
      ['Perímetro KML:', perInfo],
      ['Escopo do Relatório:', meta.scopeLabel || 'Todos os indivíduos coletados'],
      ['Data de Emissão:', todayStr]
    ];

    bodyParts.push(tableXml([2600, 7038], metaRows.map(([k, v], i) =>
      rowXml([
        cellXml(paraXml(runXml(k, { bold: true, sizePt: 9.5, color: COLOR_DARK }), { spaceBefore: 20, spaceAfter: 20 }), 2600, { shading: COLOR_LIGHT_BG }),
        cellXml(paraXml(runXml(v, { sizePt: 9.5 }), { spaceBefore: 20, spaceAfter: 20 }), 7038, { shading: i % 2 === 1 ? COLOR_ZEBRA : undefined })
      ])
    )));

    // ==================== SEÇÃO 1: RESUMO EXECUTIVO ====================
    bodyParts.push(headingXml('1. RESUMO QUANTITATIVO E DENDROMÉTRICO'));

    const totalTrees = trees.length;
    const insideCount = trees.filter((t) => t.perimeterStatus === 'inside').length;
    const outsideCount = trees.filter((t) => t.perimeterStatus === 'outside').length;
    const totalStems = trees.reduce((acc, t) => acc + (t.dendrometry ? t.dendrometry.stemCount : 1), 0);
    const totalBasal = trees.reduce((acc, t) => acc + (t.dendrometry ? t.dendrometry.totalBasalAreaM2 : 0), 0);
    const avgDap = totalTrees ? trees.reduce((acc, t) => acc + (t.dendrometry ? t.dendrometry.dapEqCm : 0), 0) / totalTrees : 0;
    const heights = trees.filter((t) => t.heightM != null && !isNaN(t.heightM)).map((t) => t.heightM);
    const avgHeight = heights.length ? heights.reduce((a, b) => a + b, 0) / heights.length : null;
    const speciesCount = summary.speciesRows.length;

    bodyParts.push(paraXml(
      runXml(
        `O presente levantamento florístico registrou um total de ${totalTrees} indivíduo(s) arbóreo(s), distribuídos em ${speciesCount} espécie(s) distinta(s) e ${totalStems} fuste(s) mensurado(s). ` +
        (project.perimeter
          ? `Em relação ao perímetro delimitado em KML (${project.perimeter.name}), ${insideCount} indivíduo(s) localizam-se DENTRO da poligonal do projeto e ${outsideCount} indivíduo(s) encontram-se FORA do limite.`
          : 'Não houve poligonal KML associada para classificação espacial.'),
        { sizePt: 10 }
      ),
      { align: 'both', spaceBefore: 40, spaceAfter: 120, line: 276 }
    ));

    const kpiCols = [2410, 2410, 2409, 2409];
    bodyParts.push(tableXml(kpiCols, [
      rowXml([
        cellXml(paraXml(runXml('Total de Indivíduos', { bold: true, sizePt: 8.5, color: 'FFFFFF' }), { align: 'center' }), kpiCols[0], { shading: COLOR_PRIMARY }),
        cellXml(paraXml(runXml('Dentro do Perímetro', { bold: true, sizePt: 8.5, color: 'FFFFFF' }), { align: 'center' }), kpiCols[1], { shading: COLOR_PRIMARY }),
        cellXml(paraXml(runXml('Fora do Perímetro', { bold: true, sizePt: 8.5, color: 'FFFFFF' }), { align: 'center' }), kpiCols[2], { shading: COLOR_PRIMARY }),
        cellXml(paraXml(runXml('Riqueza (Espécies)', { bold: true, sizePt: 8.5, color: 'FFFFFF' }), { align: 'center' }), kpiCols[3], { shading: COLOR_PRIMARY })
      ], { header: true }),
      rowXml([
        cellXml(paraXml(runXml(String(totalTrees), { bold: true, sizePt: 12, color: COLOR_DARK }), { align: 'center' }), kpiCols[0]),
        cellXml(paraXml(runXml(String(insideCount), { bold: true, sizePt: 12, color: COLOR_INSIDE }), { align: 'center' }), kpiCols[1]),
        cellXml(paraXml(runXml(String(outsideCount), { bold: true, sizePt: 12, color: outsideCount > 0 ? COLOR_OUTSIDE : COLOR_DARK }), { align: 'center' }), kpiCols[2]),
        cellXml(paraXml(runXml(String(speciesCount), { bold: true, sizePt: 12, color: COLOR_DARK }), { align: 'center' }), kpiCols[3])
      ]),
      rowXml([
        cellXml(paraXml(runXml('Total de Fustes', { bold: true, sizePt: 8.5, color: COLOR_DARK }), { align: 'center' }), kpiCols[0], { shading: COLOR_LIGHT_BG }),
        cellXml(paraXml(runXml('DAP Médio Eq. (cm)', { bold: true, sizePt: 8.5, color: COLOR_DARK }), { align: 'center' }), kpiCols[1], { shading: COLOR_LIGHT_BG }),
        cellXml(paraXml(runXml('Altura Média (m)', { bold: true, sizePt: 8.5, color: COLOR_DARK }), { align: 'center' }), kpiCols[2], { shading: COLOR_LIGHT_BG }),
        cellXml(paraXml(runXml('Área Basal Total (m²)', { bold: true, sizePt: 8.5, color: COLOR_DARK }), { align: 'center' }), kpiCols[3], { shading: COLOR_LIGHT_BG })
      ]),
      rowXml([
        cellXml(paraXml(runXml(String(totalStems), { bold: true, sizePt: 11 }), { align: 'center' }), kpiCols[0]),
        cellXml(paraXml(runXml(fmtNum(avgDap, 1), { bold: true, sizePt: 11 }), { align: 'center' }), kpiCols[1]),
        cellXml(paraXml(runXml(avgHeight != null ? fmtNum(avgHeight, 1) : '-', { bold: true, sizePt: 11 }), { align: 'center' }), kpiCols[2]),
        cellXml(paraXml(runXml(fmtNum(totalBasal, 4), { bold: true, sizePt: 11 }), { align: 'center' }), kpiCols[3])
      ])
    ]));

    // ==================== SEÇÃO 2: MAPA DE LOCALIZAÇÃO ====================
    let sectionNum = 2;
    if (mapPngBytes && mapPngBytes.length > 0) {
      bodyParts.push(headingXml(`${sectionNum++}. MAPA DE LOCALIZAÇÃO E PERÍMETRO DO PROJETO`));
      const mapRId = registerImage(mapPngBytes, 'png');
      const mapWidthCm = 16.5;
      const mapHeightCm = mapWidthCm * (880 / 1400);
      bodyParts.push(imageParagraphXml(mapRId, nextDocPrId++, mapWidthCm, mapHeightCm, 'Mapa_Localizacao_Perimetro'));
      bodyParts.push(paraXml(
        runXml('Figura 1 — Distribuição espacial dos indivíduos arbóreos georreferenciados em relação ao perímetro KML do projeto.', { italic: true, sizePt: 8.5, color: '4B5563' }),
        { align: 'center', spaceBefore: 20, spaceAfter: 120 }
      ));
    }

    // ==================== SEÇÃO 3: COMPOSIÇÃO FLORÍSTICA ====================
    bodyParts.push(headingXml(`${sectionNum++}. COMPOSIÇÃO FLORÍSTICA (RESUMO POR ESPÉCIE)`));

    const spCols = [460, 1780, 2240, 1380, 620, 760, 820, 720, 858]; // soma = 9638
    const spHeaders = ['#', 'Nome Popular', 'Nome Científico', 'Família', 'N', 'Freq. (%)', 'DAP Méd.', 'Alt. Méd.', 'Á. Basal'];
    const spRowsXml = [
      rowXml(spHeaders.map((h, i) =>
        cellXml(paraXml(runXml(h, { bold: true, sizePt: 8.5, color: 'FFFFFF' }), { align: i >= 4 || i === 0 ? 'center' : 'left' }), spCols[i], { shading: COLOR_PRIMARY })
      ), { header: true })
    ];

    summary.speciesRows.forEach((s, idx) => {
      const sh = idx % 2 === 1 ? COLOR_ZEBRA : undefined;
      spRowsXml.push(rowXml([
        cellXml(paraXml(runXml(String(idx + 1), { sizePt: 8.5 }), { align: 'center' }), spCols[0], { shading: sh }),
        cellXml(paraXml(runXml(s.commonName, { bold: true, sizePt: 8.5 }), {}), spCols[1], { shading: sh }),
        cellXml(paraXml(runXml(s.scientificName || '-', { italic: true, sizePt: 8.5 }), {}), spCols[2], { shading: sh }),
        cellXml(paraXml(runXml(s.family || '-', { sizePt: 8.5 }), {}), spCols[3], { shading: sh }),
        cellXml(paraXml(runXml(String(s.count), { bold: true, sizePt: 8.5 }), { align: 'center' }), spCols[4], { shading: sh }),
        cellXml(paraXml(runXml(fmtNum(s.freqPct, 1) + '%', { sizePt: 8.5 }), { align: 'center' }), spCols[5], { shading: sh }),
        cellXml(paraXml(runXml(fmtNum(s.avgDapCm, 1), { sizePt: 8.5 }), { align: 'center' }), spCols[6], { shading: sh }),
        cellXml(paraXml(runXml(s.avgHeightM != null ? fmtNum(s.avgHeightM, 1) : '-', { sizePt: 8.5 }), { align: 'center' }), spCols[7], { shading: sh }),
        cellXml(paraXml(runXml(fmtNum(s.totalBasalAreaM2, 4), { sizePt: 8.5 }), { align: 'center' }), spCols[8], { shading: sh })
      ]));
    });

    // Linha Total
    spRowsXml.push(rowXml([
      cellXml(paraXml(runXml('TOTAL GERAL', { bold: true, sizePt: 8.5, color: COLOR_DARK }), { align: 'right' }), spCols[0] + spCols[1] + spCols[2] + spCols[3], { colSpan: 4, shading: COLOR_LIGHT_BG }),
      cellXml(paraXml(runXml(String(totalTrees), { bold: true, sizePt: 8.5, color: COLOR_DARK }), { align: 'center' }), spCols[4], { shading: COLOR_LIGHT_BG }),
      cellXml(paraXml(runXml('100,0%', { bold: true, sizePt: 8.5, color: COLOR_DARK }), { align: 'center' }), spCols[5], { shading: COLOR_LIGHT_BG }),
      cellXml(paraXml(runXml(fmtNum(avgDap, 1), { bold: true, sizePt: 8.5, color: COLOR_DARK }), { align: 'center' }), spCols[6], { shading: COLOR_LIGHT_BG }),
      cellXml(paraXml(runXml(avgHeight != null ? fmtNum(avgHeight, 1) : '-', { bold: true, sizePt: 8.5, color: COLOR_DARK }), { align: 'center' }), spCols[7], { shading: COLOR_LIGHT_BG }),
      cellXml(paraXml(runXml(fmtNum(totalBasal, 4), { bold: true, sizePt: 8.5, color: COLOR_DARK }), { align: 'center' }), spCols[8], { shading: COLOR_LIGHT_BG })
    ]));

    bodyParts.push(tableXml(spCols, spRowsXml));

    // ==================== SEÇÃO 4: FITOSSANIDADE ====================
    bodyParts.push(headingXml(`${sectionNum++}. DISTRIBUIÇÃO POR ESTADO FITOSSANITÁRIO`));
    const hCols = [6038, 1800, 1800];
    const hRowsXml = [
      rowXml([
        cellXml(paraXml(runXml('Condição Fitossanitária', { bold: true, sizePt: 9, color: 'FFFFFF' }), {}), hCols[0], { shading: COLOR_PRIMARY }),
        cellXml(paraXml(runXml('Indivíduos', { bold: true, sizePt: 9, color: 'FFFFFF' }), { align: 'center' }), hCols[1], { shading: COLOR_PRIMARY }),
        cellXml(paraXml(runXml('Percentual (%)', { bold: true, sizePt: 9, color: 'FFFFFF' }), { align: 'center' }), hCols[2], { shading: COLOR_PRIMARY })
      ], { header: true })
    ];
    summary.healthRows.forEach((hr, idx) => {
      const sh = idx % 2 === 1 ? COLOR_ZEBRA : undefined;
      hRowsXml.push(rowXml([
        cellXml(paraXml(runXml(hr.label, { sizePt: 9 }), {}), hCols[0], { shading: sh }),
        cellXml(paraXml(runXml(String(hr.count), { bold: true, sizePt: 9 }), { align: 'center' }), hCols[1], { shading: sh }),
        cellXml(paraXml(runXml(fmtNum(hr.pct, 1) + '%', { sizePt: 9 }), { align: 'center' }), hCols[2], { shading: sh })
      ]));
    });
    bodyParts.push(tableXml(hCols, hRowsXml));

    // ==================== SEÇÃO 5: RELAÇÃO COMPLETA DOS INDIVÍDUOS ====================
    bodyParts.push(headingXml(`${sectionNum++}. RELAÇÃO COMPLETA DOS INDIVÍDUOS ARBÓREOS`, true));

    // 8 colunas somando 9638 twips
    const tCols = [740, 1680, 1080, 820, 620, 1100, 1520, 740, 1338]; // soma = 9638
    const tHeaders = ['Cód.', 'Espécie (Popular / Científica)', 'CAP Fustes (cm)', 'DAP Eq. (cm)', 'Alt. (m)', 'Fitossanidade', 'Coordenadas UTM', 'Perím.', 'Observações'];
    const tRowsXml = [
      rowXml(tHeaders.map((h, i) =>
        cellXml(paraXml(runXml(h, { bold: true, sizePt: 8, color: 'FFFFFF' }), { align: i === 0 || i === 3 || i === 4 || i === 7 ? 'center' : 'left' }), tCols[i], { shading: COLOR_PRIMARY, margin: { top: 60, bottom: 60, left: 60, right: 60 } })
      ), { header: true })
    ];

    trees.forEach((t, idx) => {
      const sh = idx % 2 === 1 ? COLOR_ZEBRA : undefined;
      const mar = { top: 55, bottom: 55, left: 60, right: 60 };
      const d = t.dendrometry || FloraGeo.calcDendrometry(t.capsCm);
      const utm = t.utm || FloraGeo.latLonToUTM(t.lat, t.lon);
      const utmStr = utm ? `${utm.zoneShort}\nE ${utm.easting.toFixed(1)}\nN ${utm.northing.toFixed(1)}` : '-';
      const stTxt = t.perimeterStatus === 'inside' ? 'DENTRO' : (t.perimeterStatus === 'outside' ? 'FORA' : '-');
      const stColor = t.perimeterStatus === 'inside' ? COLOR_INSIDE : (t.perimeterStatus === 'outside' ? COLOR_OUTSIDE : '374151');

      const speciesCell = paraXml([
        runXml(t.commonName || '-', { bold: true, sizePt: 8 }),
        t.scientificName ? runXml('\n' + t.scientificName, { italic: true, sizePt: 7.5, color: '4B5563' }) : ''
      ]);

      tRowsXml.push(rowXml([
        cellXml(paraXml(runXml(t.code || '-', { bold: true, sizePt: 8 }), { align: 'center' }), tCols[0], { shading: sh, margin: mar }),
        cellXml(speciesCell, tCols[1], { shading: sh, margin: mar }),
        cellXml(paraXml(runXml((t.capsCm || []).join(' / '), { sizePt: 8 }), { align: 'center' }), tCols[2], { shading: sh, margin: mar }),
        cellXml(paraXml(runXml(fmtNum(d.dapEqCm, 1), { bold: true, sizePt: 8 }), { align: 'center' }), tCols[3], { shading: sh, margin: mar }),
        cellXml(paraXml(runXml(t.heightM != null ? fmtNum(t.heightM, 1) : '-', { sizePt: 8 }), { align: 'center' }), tCols[4], { shading: sh, margin: mar }),
        cellXml(paraXml(runXml(t.health || '-', { sizePt: 7.5 }), {}), tCols[5], { shading: sh, margin: mar }),
        cellXml(paraXml(runXml(utmStr, { sizePt: 7.5 }), {}), tCols[6], { shading: sh, margin: mar }),
        cellXml(paraXml(runXml(stTxt, { bold: true, sizePt: 7.5, color: stColor }), { align: 'center' }), tCols[7], { shading: sh, margin: mar }),
        cellXml(paraXml(runXml(t.notes || '-', { sizePt: 7.5 }), {}), tCols[8], { shading: sh, margin: mar })
      ]));
    });

    bodyParts.push(tableXml(tCols, tRowsXml));

    // ==================== SEÇÃO 6: ANEXO FOTOGRÁFICO (GRADE 2 COLUNAS) ====================
    if (photos && photos.length > 0) {
      bodyParts.push(headingXml(`${sectionNum++}. REGISTRO FOTOGRÁFICO GEORREFERENCIADO`, true));
      const pCols = [4819, 4819]; // 2 colunas = 9638 twips
      const pRows = [];

      for (let i = 0; i < photos.length; i += 2) {
        const pair = [photos[i], photos[i + 1] || null];
        const cells = pair.map((item, offset) => {
          if (!item) {
            return cellXml(paraXml(''), pCols[offset], { borders: 'none' });
          }
          const ext = item.mime && item.mime.includes('png') ? 'png' : 'jpeg';
          const rId = registerImage(item.bytes, ext);
          const ratio = (item.height && item.width) ? (item.height / item.width) : 0.72;
          const imgW = 7.8;
          const imgH = Math.min(7.2, Math.max(4.2, imgW * ratio));
          const t = item.tree;
          const utm = t.utm || FloraGeo.latLonToUTM(t.lat, t.lon);
          const stTxt = t.perimeterStatus === 'inside' ? 'DENTRO' : (t.perimeterStatus === 'outside' ? 'FORA' : 'SEM KML');
          const num = i + offset + 1;

          const caption = paraXml([
            runXml(`Foto ${num} — ${t.code}: ${t.commonName || 'Espécie n/i'}`, { bold: true, sizePt: 8.5, color: COLOR_DARK }),
            t.scientificName ? runXml(` (${t.scientificName})`, { italic: true, sizePt: 8, color: '374151' }) : '',
            runXml(`\nCAP: ${(t.capsCm || []).join('/')} cm | Alt: ${t.heightM != null ? t.heightM + ' m' : '-'} | ${stTxt}`, { sizePt: 7.5, color: '4B5563' }),
            utm ? runXml(`\nUTM ${utm.zoneShort}: E ${utm.easting.toFixed(1)} / N ${utm.northing.toFixed(1)}`, { sizePt: 7.5, color: '4B5563' }) : ''
          ], { align: 'center', spaceBefore: 30, spaceAfter: 60 });

          return cellXml(
            imageParagraphXml(rId, nextDocPrId++, imgW, imgH, `${t.code}_Foto_${item.photoIndex}`) + caption,
            pCols[offset],
            { margin: { top: 80, bottom: 80, left: 80, right: 80 } }
          );
        });
        pRows.push(rowXml(cells));
      }

      bodyParts.push(tableXml(pCols, pRows, { borderColor: 'D1D5DB' }));
    }

    // ==================== ASSINATURA TÉCNICA ====================
    bodyParts.push(paraXml('', { spaceBefore: 360, spaceAfter: 120 }));
    bodyParts.push(paraXml(runXml(`${meta.location || 'Local'}, ${todayStr}.`, { sizePt: 10 }), { align: 'center', spaceAfter: 420 }));
    bodyParts.push(paraXml(runXml('____________________________________________________', { sizePt: 10, color: '374151' }), { align: 'center', spaceAfter: 40 }));
    bodyParts.push(paraXml(runXml(meta.technician || 'Responsável Técnico pelo Levantamento Florístico', { bold: true, sizePt: 10, color: COLOR_DARK }), { align: 'center', spaceAfter: 20 }));
    bodyParts.push(paraXml(runXml('Responsável Técnico', { sizePt: 9, color: '4B5563' }), { align: 'center' }));

    // ==================== MONTAGEM DOS XMLs OOXML ====================
    const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
  xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
  xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"
  xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
  xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
  <w:body>
    ${bodyParts.join('\n    ')}
    <w:sectPr>
      <w:headerReference w:type="default" r:id="rId2"/>
      <w:footerReference w:type="default" r:id="rId3"/>
      <w:pgSz w:w="11906" w:h="16838"/>
      <w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>`;

    const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:docDefaults>
    <w:rPrDefault>
      <w:rPr>
        <w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/>
        <w:sz w:val="20"/><w:szCs w:val="20"/>
        <w:lang w:val="pt-BR"/>
      </w:rPr>
    </w:rPrDefault>
  </w:docDefaults>
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal">
    <w:name w:val="Normal"/>
    <w:qFormat/>
  </w:style>
</w:styles>`;

    const headerXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:p>
    <w:pPr><w:jc w:val="right"/><w:pBdr><w:bottom w:val="single" w:sz="4" w:space="2" w:color="C8D6CC"/></w:pBdr></w:pPr>
    ${runXml(`${meta.projectName || 'Levantamento Florístico'}  |  FloraSIG`, { sizePt: 8, color: '6B7280' })}
  </w:p>
</w:hdr>`;

    const footerXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:p>
    <w:pPr><w:jc w:val="center"/><w:pBdr><w:top w:val="single" w:sz="4" w:space="2" w:color="C8D6CC"/></w:pBdr></w:pPr>
    ${runXml(`Relatório emitido em ${todayStr}   •   Página `, { sizePt: 8, color: '6B7280' })}
    <w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:sz w:val="16"/><w:color w:val="6B7280"/></w:rPr><w:fldChar w:fldCharType="begin"/></w:r>
    <w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:sz w:val="16"/><w:color w:val="6B7280"/></w:rPr><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r>
    <w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:sz w:val="16"/><w:color w:val="6B7280"/></w:rPr><w:fldChar w:fldCharType="end"/></w:r>
    ${runXml(' de ', { sizePt: 8, color: '6B7280' })}
    <w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:sz w:val="16"/><w:color w:val="6B7280"/></w:rPr><w:fldChar w:fldCharType="begin"/></w:r>
    <w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:sz w:val="16"/><w:color w:val="6B7280"/></w:rPr><w:instrText xml:space="preserve"> NUMPAGES </w:instrText></w:r>
    <w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:sz w:val="16"/><w:color w:val="6B7280"/></w:rPr><w:fldChar w:fldCharType="end"/></w:r>
  </w:p>
</w:ftr>`;

    const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Default Extension="png" ContentType="image/png"/>
  <Default Extension="jpeg" ContentType="image/jpeg"/>
  <Default Extension="jpg" ContentType="image/jpeg"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
  <Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>
  <Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>
</Types>`;

    const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

    const docRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${rels.map((r) => `<Relationship Id="${r.id}" Type="${r.type}" Target="${r.target}"/>`).join('\n  ')}
</Relationships>`;

    const zipEntries = [
      { name: '[Content_Types].xml', data: contentTypesXml },
      { name: '_rels/.rels', data: rootRelsXml },
      { name: 'word/document.xml', data: documentXml },
      { name: 'word/styles.xml', data: stylesXml },
      { name: 'word/header1.xml', data: headerXml },
      { name: 'word/footer1.xml', data: footerXml },
      { name: 'word/_rels/document.xml.rels', data: docRelsXml }
    ].concat(mediaEntries);

    return FloraZip.createZipBlob(
      zipEntries,
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    );
  }

  global.FloraDocxBuilder = { buildReportDocx };
})(window);
