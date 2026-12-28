console.log('t,sin,cos');
for (let i = 0; i < 4000; i++) {
  const t = i / 100;
  console.log(`${t},${Math.sin(t)},${Math.cos(t)}`);
}
