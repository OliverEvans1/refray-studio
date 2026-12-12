import {build} from 'vite';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';

const original=process.argv[2]==='original';
const base=process.env.VITE_BASE_PATH || '/';
const stage=readFileSync(new URL('./stage.ts',import.meta.url),'utf8').replaceAll('../src/','./');
async function bundle(input,folder,stageOnly=false){
  await build({
    configFile:false,base,publicDir:false,
    plugins:[{
      name:'isolated-experiment',
      enforce:'pre',
      transform(code,id){
        if(stageOnly && id.endsWith('/src/refray-hero.ts')) return stage;
      },
      transformIndexHtml:{order:'pre',handler:html=>html.replace('</head>',
        '<meta name="robots" content="noindex">'+(stageOnly?'<style>html{scrollbar-width:none!important}::-webkit-scrollbar{display:none}</style>':'')+'</head>')},
    },{
      name:'separate-html',
      enforce:'post',
      generateBundle(_,assets){
        const html=assets[input];
        if(!html)throw Error('Missing '+input);
        delete assets[input];
        html.fileName=folder+'/index.html';
        assets[html.fileName]=html;
      },
    }],
    build:{outDir:resolve('dist'),emptyOutDir:false,target:'esnext',chunkSizeWarningLimit:900,
      rollupOptions:{input,output:{assetFileNames:folder+'/assets/[name]-[hash][extname]',
        entryFileNames:folder+'/assets/[name]-[hash].js',chunkFileNames:folder+'/assets/[name]-[hash].js'}}},
  });
}
if(original) await bundle('refray-hero.html','procedural/compare/original',true);
else {
  await bundle('refray-hero.html','procedural');
  await bundle('refray-hero.html','procedural/compare/b',true);
  await bundle('comparison/index.html','procedural/compare');
}
