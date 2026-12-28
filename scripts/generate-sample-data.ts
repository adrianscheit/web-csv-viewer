/** Builds the small sin/cos sample CSV shipped as `pages/sample.csv`. */
export const generateSampleCsv = (rows = 4000): string => {
  const lines = ['t,sin,cos'];
  for (let i = 0; i < rows; i++) {
    const t = i / 100;
    lines.push(`${t},${Math.sin(t)},${Math.cos(t)}`);
  }
  return `${lines.join('\n')}\n`;
};

if (import.meta.main) {
  process.stdout.write(generateSampleCsv());
}
