import translations from '../locales/en.json'
import { language } from './preferences'
const catalog=translations as Record<string,string>
const escape=(value:string)=>value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')
const patterns=Object.entries(catalog).filter(([key])=>/\{\d+\}/.test(key)).map(([key,value])=>({key,value,regex:new RegExp('^'+key.split(/(\{\d+\})/).map(part=>/^\{\d+\}$/.test(part)?'(.+?)':escape(part)).join('')+'$')})).sort((a,b)=>b.key.length-a.key.length)
export function t<T>(input:T):T {
  if(language.value!=='en'||typeof input!=='string')return input
  const source=input.trim(),exact=catalog[source]
  if(exact!==undefined)return exact as T
  for(const pattern of patterns){const match=source.match(pattern.regex);if(!match)continue
    if(pattern.key==='{0} 折'&&Number.isFinite(Number(match[1])))return `${Number(match[1])*10}% of price` as T
    return pattern.value.replace(/\{(\d+)\}/g,(_,index)=>match[Number(index)+1]||'') as T
  }
  return input
}
export function uiLocale(){return language.value==='en'?'en-US':'zh-CN'}
