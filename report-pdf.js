'use strict';

function makeReportPdf(report) {
  const width = 595, height = 842, left = 44, bottom = 58;
  const pages = [];
  const ink = '0.13 0.10 0.22', purple = '0.32 0.20 0.53';
  const winAnsi = new Map([['€',128],['’',146],['“',147],['”',148],['•',149],['–',150],['—',151],['Œ',140],['œ',156],['Ÿ',159]]);
  function hex(value) {
    return Array.from(String(value).normalize('NFC'), char => {
      const n = char.codePointAt(0);
      return (winAnsi.get(char) ?? (n >= 32 && n <= 255 ? n : 63)).toString(16).padStart(2,'0');
    }).join('');
  }
  function wrap(value, limit) {
    const parts = String(value).trim().split(/\s+/).flatMap(word => {
      const chars = Array.from(word);
      return Array.from({length:Math.ceil(chars.length/limit)}, (_,i) => chars.slice(i*limit,(i+1)*limit).join(''));
    });
    const lines = [];
    let line = '';
    for (const part of parts) {
      if (line && line.length + part.length + 1 > limit) {
        lines.push(line);
        line = '';
      }
      line += (line ? ' ' : '') + part;
    }
    if (line) lines.push(line);
    return lines;
  }
  let commands, y;
  function text(value,x,at,size = 10,bold = false,colour = ink) {
    commands.push('BT /' + (bold ? 'F2' : 'F1') + ' ' + size + ' Tf ' + colour + ' rg 1 0 0 1 ' + x + ' ' + at + ' Tm <' + hex(value) + '> Tj ET');
  }
  function rect(x,at,w,h,colour) {
    commands.push(colour + ' rg ' + [x,at,w,h].join(' ') + ' re f');
  }
  function page() {
    commands = [];
    pages.push(commands);
    text('TaktBlitz',left,793,13,true,purple);
    text(report.period + ' · ' + report.title,left,760,21,true);
    if (report.alias) wrap(report.alias,65).forEach((line,i) => text(line,left,740-i*12,10));
    rect(left,707,width-left*2,1,'0.87 0.84 0.91');
    y = 685;
  }
  function ensure(points, continuation) {
    if (y-points >= bottom) return;
    page();
    if (continuation) {
      text(continuation + ' (Fortsetzung)',left,y,13,true,purple);
      y -= 22;
    }
  }
  function section(title) {
    y -= 12;
    ensure(64);
    text(title,left,y,14,true,purple);
    y -= 22;
  }
  function row(title, subtitle, duration, sectionTitle) {
    const lines = wrap(title,52);
    const sub = subtitle ? wrap(subtitle,64) : [];
    ensure(12*lines.length+12*sub.length+13,sectionTitle);
    lines.forEach((line,i) => text(line,left,y-i*12,10,true));
    text(duration,465,y,10,true);
    y -= 12*lines.length;
    for (const line of sub) {
      text(line,left,y,9);
      y -= 12;
    }
    rect(left,y+2,width-left*2,0.6,'0.88 0.85 0.91');
    y -= 10;
  }
  page();
  text('Gesamtzeit',left,y,12,true,purple);
  y -= 29;
  text(report.total,left,y,26,true);
  y -= 23;
  if (report.chart.length) {
    const heading = 'Arbeitszeit im Verlauf';
    section(heading);
    const max = Math.max(1,...report.chart.map(row => row.ms));
    for (const item of report.chart) {
      ensure(21,heading);
      text(item.label,left,y,9);
      rect(110,y-2,330,8,'0.92 0.89 0.95');
      if (item.ms > 0) rect(110,y-2,Math.max(0.6,330*item.ms/max).toFixed(2),8,purple);
      text(item.duration,465,y,9,true);
      y -= 16;
    }
  }
  if (report.areas.length) {
    section('Nach Bereich');
    for (const [name,duration] of report.areas) row(name,'',duration,'Nach Bereich');
  }
  section('Stempelzeiten');
  if (!report.entries.length) text('Für diesen Zeitraum gibt es keine Stempelzeiten.',left,y);
  for (const [name,interval,duration] of report.entries) row(name,interval,duration,'Stempelzeiten');

  const objects = ['', '', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'];
  const kids = [];
  pages.forEach((items,i) => {
    commands = items;
    text('Seite ' + (i+1) + ' / ' + pages.length,left,32,9);
    const stream = items.join('\n')+'\n';
    const pageId = objects.length+1;
    kids.push(pageId+' 0 R');
    objects.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+width+' '+height+'] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents '+(pageId+1)+' 0 R >>');
    objects.push('<< /Length '+stream.length+' >>\nstream\n'+stream+'endstream');
  });
  objects[0] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[1] = '<< /Type /Pages /Count '+kids.length+' /Kids ['+kids.join(' ')+'] >>';
  let pdf = '%PDF-1.4\n';
  const offsets = objects.map((object,i) => {
    const offset = pdf.length;
    pdf += (i+1)+' 0 obj\n'+object+'\nendobj\n';
    return offset;
  });
  const xref = pdf.length;
  pdf += 'xref\n0 '+(objects.length+1)+'\n0000000000 65535 f \n';
  pdf += offsets.map(offset => String(offset).padStart(10,'0')+' 00000 n \n').join('');
  pdf += 'trailer\n<< /Size '+(objects.length+1)+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n';
  return new Blob([pdf],{type:'application/pdf'});
}
