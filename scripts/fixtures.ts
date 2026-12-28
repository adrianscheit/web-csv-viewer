import { mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';

export const createManyColumnsCsv = (rows = 400, columns = 12): string => {
  const titles = ['t'];
  for (let column = 0; column < columns; column++) titles.push(`series ${column + 1}`);
  const lines = [titles.join(',')];
  for (let row = 0; row < rows; row++) {
    const t = row / 10;
    const fields = [t.toString()];
    for (let column = 0; column < columns; column++) {
      const value = Math.sin(t * (1 + column * 0.15) + column * 0.35) * (1 + column / 4);
      fields.push(value.toFixed(3));
    }
    lines.push(fields.join(','));
  }
  return `${lines.join('\n')}\n`;
};

/** Small edge-case CSV files for manual UI checks and tests. */
export const fixtures: Record<string, string> = {
  'edge.csv':
    't,const,wave,empty\n0,7,-2,text\n1,7,0,text\n2,7,4,text\n3,7,-1,text\n4,7,,text\n5,7,2,text\n',
  'nonmonotonic.csv': 'x,y\n0,1\n2,3\n1,2\n',
  'flat-domain.csv': 't,value\n5,1\n5,2\n5,3\n',
  'constant-only.csv': 't,onlyConst,otherConst\n0,5,1.5\n1,5,1.5\n2,5,1.5\n',
  'crlf-bom.csv': '\uFEFF"sensor id", "value"\r\n1, 2.5\r\n2, -3.5\r\n3, 4\r\n',
  'invalid-one-column.csv': 'only\n1\n2\n',
  'many-columns.csv': createManyColumnsCsv(),
};

export const writeFixtures = async (outputDir: string): Promise<string[]> => {
  await mkdir(outputDir, { recursive: true });
  const names = Object.keys(fixtures).sort();
  for (const name of names) {
    await Bun.write(join(outputDir, name), fixtures[name]);
  }
  return names;
};

if (import.meta.main) {
  const outputDir = resolve(process.argv[2] ?? 'fixtures');
  const names = await writeFixtures(outputDir);
  console.log(`Wrote ${names.length} fixtures to ${outputDir}:`);
  for (const name of names) console.log(`  ${name}`);
}
