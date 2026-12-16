import { describe, expect, it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { buildPicturePptx, buildPptx } from '@/lib/exports/pptx';
import { buildPdf } from '@/lib/exports/pdf';
import { teamSheet } from '@/lib/exports/standingsSheet';
import { computeTeamStandings } from '@/lib/formats/teamSwiss';

const players = ['a', 'b'].flatMap((t) =>
  [1, 2].map((n) => ({ id: `${t}${n}`, name: `${t}${n}`, rating: 1500, seed: n, status: 'active' as const, teamId: t }))
);
const teams = [
  { id: 'a', name: 'Alpha & <Co>', seed: 1, status: 'active' as const },
  { id: 'b', name: 'দাবা ♞', seed: 2, status: 'active' as const },
];
const games = [1, 2].map((n) => ({ id: `g${n}`, roundNumber: 1, board: n, whiteId: `a${n}`, blackId: `b${n}`, result: 'white_win' as const }));
const standings = computeTeamStandings({
  players,
  teams,
  games,
  settings: { tieBreaks: ['sonneborn_berger', 'buchholz', 'games_with_black', 'aroc'] } as any,
});
const sheet = teamSheet('Cup', 'Team standings after round 1', standings);

describe('standings downloads', () => {
  it('gives teams every selected tie-break, without repeating Buchholz', () => {
    expect(sheet.columns).toEqual(['#', 'Team', 'W', 'D', 'L', 'Match pts', 'Board pts', 'Buchholz', 'S-B', 'Black', 'AROC']);
    expect(sheet.rows[0]).toEqual(['1', 'Alpha & <Co>', '1', '0', '0', '2', '2', '0', '0.00', '0', '1500']);
  });

  it('builds a PowerPoint file, a slide per dozen rows', () => {
    const many = { ...sheet, rows: Array.from({ length: 13 }, () => sheet.rows[0]).concat(sheet.rows) };
    const bytes = buildPptx(many);
    const text = new TextDecoder().decode(bytes);
    expect(text.startsWith('PK')).toBe(true);
    expect(text).toContain('ppt/slides/slide2.xml');
    expect(text).not.toContain('ppt/slides/slide3.xml');
    expect(text).toContain('Alpha &amp; &lt;Co&gt;');
    if (process.env.EXPORT_DIR) writeFileSync(`${process.env.EXPORT_DIR}/sample.pptx`, bytes);
  });

  it('builds a PDF whose index points at its objects', () => {
    const bytes = buildPdf([{ jpeg: new Uint8Array([255, 216, 255, 217]), width: 10, height: 10 }]);
    const text = new TextDecoder('latin1').decode(bytes);
    const xref = Number(text.match(/startxref\n(\d+)/)![1]);
    expect(text.slice(xref, xref + 4)).toBe('xref');
    const first = Number(text.slice(xref).match(/(\d{10}) 00000 n/)![1]);
    expect(text.slice(first, first + 7)).toBe('1 0 obj');
  });
});

describe('picture slides', () => {
  it('puts one picture on each slide', () => {
    const jpeg = new Uint8Array([255, 216, 255, 217]);
    const text = new TextDecoder().decode(buildPicturePptx([{ jpeg, width: 16, height: 9 }, { jpeg, width: 16, height: 9 }]));
    expect(text).toContain('ppt/media/image2.jpeg');
    expect(text).toContain('r:embed="rId2"');
    expect(text).not.toContain('ppt/slides/slide3.xml');
  });
});
