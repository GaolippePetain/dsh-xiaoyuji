// Run manually after the immutable plugin commit and the corresponding
// versioned archive have been prepared. Never writes to a Git remote.
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {id,archiveFiles,releaseInfo} from '../release.mjs'
process.chdir(fileURLToPath(new URL('../',import.meta.url)))
const commit=process.argv[2]
if(!/^[0-9a-f]{40}$/.test(commit||''))throw Error('Supply the exact 40-character plugin commit')
const git=(...args)=>execFileSync(process.env.GIT_EXE||'git',args,{encoding:'utf8'})
const pkg=JSON.parse(git('show',commit+':package.json'))
const version=pkg.version
if(pkg.name!==id||!/^\d+\.\d+\.\d+$/.test(version))throw Error('Check the plugin commit')
const bytes=readFileSync('downloads/'+id+'-'+version+'.tgz')
const sha256=createHash('sha256').update(bytes).digest('hex')
const info=releaseInfo({name:id,commit,version,sha256})
const files=archiveFiles(bytes,info)
const tree=new Map(git('ls-tree','-r',commit).trim().split('\n').map(line=>{
  const [item,name]=line.split('\t')
  return [name,item.split(' ')[2]]
}))
for(const [name,data] of files){
  if(name==='README.md')continue
  const digest=createHash('sha1').update('blob '+data.length+'\0').update(data).digest('hex')
  if(tree.get(name)!==digest)throw Error('Archive differs from pinned source: '+name)
}
for(const name of tree.keys()){
  if(/^(?:assets\/[^/]+|[^/]+\.(?:mjs|js|css)|CREDITS\.md|dialogue\.json|cordis\.patch\.yml)$/.test(name)&&!files.has(name))
    throw Error('Archive does not contain '+name)
}
mkdirSync('updates',{recursive:true})
writeFileSync('updates/stable.json',JSON.stringify(info,null,2)+'\n')
console.log(id,version,sha256,files.size,'files verified')
