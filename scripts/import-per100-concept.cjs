// Preserve the supplied concept verbatim as the design reference, with reproducible extraction.
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const crypto = require('crypto');
const root = path.resolve(__dirname, '..');
const source = process.argv[2];
if (!source) throw Error('Pass the supplied concept HTML path');
const html = fs.readFileSync(source, 'utf8');
fs.mkdirSync(path.join(root, 'docs/per100'), {recursive:true});
fs.mkdirSync(path.join(root, 'src/lib/per100'), {recursive:true});
fs.writeFileSync(path.join(root, 'docs/per100/original-concept.html'), html);
fs.writeFileSync(path.join(root, 'docs/per100/concept.sha256'), crypto.createHash('sha256').update(html).digest('hex')+'\n');
fs.writeFileSync(path.join(root, 'src/app/per100-concept.css'), html.match(/<style>([\s\S]*?)<\/style>/)[1]);
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1].split("document.getElementById('language').addEventListener")[0];
const data = vm.runInNewContext(script + `\nstate.lang='ru';const ru=home();state.lang='en';const en=home();JSON.stringify({copy:I,home:{ru,en}});`);
const parsed = JSON.parse(data);
for (const lang of ['ru','en']) parsed.home[lang] = parsed.home[lang].replace(/onclick="go\('([^']+)'\)"/g, 'data-go="$1"');
fs.writeFileSync(path.join(root, 'src/lib/per100/concept.json'), JSON.stringify(parsed,null,2));
