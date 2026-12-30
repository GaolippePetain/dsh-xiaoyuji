import {readFileSync} from 'node:fs'

const get = file => readFileSync(new URL(file, import.meta.url))
export const gallery=['doll','solid','solid-icon','nod','like','what','catch','limit','yay','xmas','expert','tag','stand','ponder','ponder-pet','ponder-cloud','ponder-face']
export function browserCode(demo=false,{standalone=false,desktopHost=false}={}) {
  const layers = {}
  layers.frost='data:image/jpeg;base64,'+get('assets/frost.jpg').toString('base64')
  layers.snowcap='data:image/png;base64,'+get('assets/snowcap.png').toString('base64')
  for(const name of ['clear','night','cloud','ink'])
    layers[name]='data:image/svg+xml;base64,'+get('assets/'+name+'.svg').toString('base64')
  for (const name of ['back','body1','body2','tail','zip','blush','head1','head2','head3','head4','head5','tide','board','thought-frame','thought-dot','mini-frame'])
    layers[name]='data:image/png;base64,'+get('assets/'+name+'.png').toString('base64')
  for(const name of gallery)layers[name]=demo||standalone
    ? 'data:image/png;base64,'+get('assets/'+name+'.png').toString('base64')
    : '/dsh-xiaoyu/art.png?id='+name
  const recordings=Object.fromEntries(['squeeze','finish'].map(id=>[id,'data:audio/mpeg;base64,'+get('assets/'+id+'.mp3').toString('base64')]))
  return [
    "(()=>{'use strict';",
    'const standalone='+Boolean(standalone)+',desktopHost='+Boolean(desktopHost&&!standalone&&!demo)+';',
    'const buildVersion='+JSON.stringify(JSON.parse(get('package.json')).version)+';',
    'const inlineStyles='+JSON.stringify(get('inline.css').toString())+';',
    'const demo='+Boolean(demo)+', layers='+JSON.stringify(layers)+', styles='+JSON.stringify(['widget.css','phrases.css','balloons.css','sounds.css'].map(f=>get(f).toString()).join('\n'))+';',
    'const scriptLines='+JSON.stringify(JSON.parse(get('dialogue.json').toString())).replaceAll('<','\\u003c')+';',
    'const viewer={},recordings='+JSON.stringify(recordings)+';',
    get('frame-rate.js').toString(),
    get('winter.js').toString(),
    standalone?get('desktop-ui.js').toString():'',
    desktopHost&&!standalone&&!demo?get('desktop-switch.js').toString():'',
    ...['dance-vrma.js','dance-vmd.js','dance-player.js','dance-library.js'].map(f=>get(f).toString()),
    get('fish3d.js').toString().replace('window.XiaoYu3D=createFish3D','viewer.create=createFish3D'),
    ...['rates.js','fish.js','routine.js','reminders.js','sounds.js','task-state.js','companions.js','model.js','typeface.js','phrases.js','wallet.js','mobile.js','update-ui.js','settings-icons.js','widget.js'].map(f=>get(f).toString()),
    '})();'
  ].join('\n')
}
