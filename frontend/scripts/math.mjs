import { readFileSync,writeFileSync,copyFileSync,mkdirSync } from 'node:fs'
import { dirname,join } from 'node:path'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const katex = require('katex')
const root=dirname(require.resolve('katex/dist/katex.min.css'))
mkdirSync('public/math/fonts',{recursive:true})
const css=readFileSync(join(root,'katex.min.css'),'utf8').replace(/,url\(fonts\/[^)]*\.woff\) format\("woff"\),url\(fonts\/[^)]*\.ttf\) format\("truetype"\)/g,'')
for(const [,name] of css.matchAll(/url\(fonts\/([^)]+)\)/g)) copyFileSync(join(root,'fonts',name),join('public/math/fonts',name))
writeFileSync('public/math/katex.css',css)
copyFileSync(join(root,'../LICENSE'),'public/math/LICENSE')
const formulas=JSON.parse(readFileSync('src/formulas.json','utf8'))
const rendered=Object.fromEntries(Object.entries(formulas).map(([key,tex])=>[key,katex.renderToString(tex,{throwOnError:true,displayMode:true,output:'htmlAndMathml'})]))
writeFileSync('src/math.json',JSON.stringify(rendered))
