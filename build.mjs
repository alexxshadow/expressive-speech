import {build} from 'esbuild'
import {readFile, writeFile, readdir} from 'node:fs/promises'
for (const format of ['esm','cjs']) {
  await build({entryPoints:['src/index.ts','src/browser.ts','src/elevenlabs.ts'], bundle:true, platform:'neutral', target:'es2020',
    loader:{'.txt':'text'}, minify:true, format, outdir:'dist', outExtension:{'.js':format==='esm'?'.js':'.cjs'}})
}
for (const file of await readdir('dist')) {
  if (!file.endsWith('.d.ts')) continue
  const source=await readFile('dist/'+file,'utf8')
  await writeFile('dist/'+file.replace('.d.ts','.d.cts'),source.replaceAll('.js"', '.cjs"').replaceAll(".js'",".cjs'"))
}
