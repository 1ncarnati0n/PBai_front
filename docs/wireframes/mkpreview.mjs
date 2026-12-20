// Strip DC runtime bits so artboards render as plain HTML for a visual check
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
for (const f of readdirSync('project').filter((f) => f.endsWith('.dc.html'))) {
  let s = readFileSync('project/' + f, 'utf8');
  s = s.replace(/<script[\s\S]*?<\/script>/g, '').replace(/href="([A-Za-z]+)\.dc\.html"/g, 'href="$1.html"');
  writeFileSync('preview/' + f.replace('.dc.html', '.html'), s);
}
