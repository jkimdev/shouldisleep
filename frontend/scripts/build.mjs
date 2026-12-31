import { cpSync, mkdirSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import './math.mjs'
const require = createRequire(import.meta.url)
const binary = process.env.ESBUILD_BINARY_PATH || require.resolve('esbuild/bin/esbuild')
mkdirSync('dist',{recursive:true})
const out=spawnSync(binary,['src/entry.ts','--bundle','--target=es2020','--minify','--outfile=dist/app.js'],{stdio:'inherit'})
if(out.error) throw out.error
if(out.status!==0) process.exit(out.status??1)
cpSync('index.html','dist/index.html')
cpSync('src/style.css','dist/style.css')
cpSync('public','dist',{recursive:true})
