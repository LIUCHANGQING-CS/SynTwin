import { ref, watch } from 'vue'
export type Language = 'zh-CN' | 'en'
export type Theme = 'light' | 'dark'
const LANGUAGE_KEY='synora.language',THEME_KEY='synora.theme'
function stored(key:string){try{return localStorage.getItem(key)}catch{return null}}
export const language=ref<Language>(stored(LANGUAGE_KEY)==='en'?'en':'zh-CN')
export const theme=ref<Theme>(stored(THEME_KEY)==='dark'?'dark':'light')
function apply(){const root=document.documentElement;root.lang=language.value;root.dataset.theme=theme.value;root.style.colorScheme=theme.value;root.style.setProperty('--page-background',theme.value==='dark'?'#202124':'#ffffff')}
export function toggleTheme(){theme.value=theme.value==='dark'?'light':'dark'}
export function toggleLanguage(){language.value=language.value==='en'?'zh-CN':'en'}
watch([theme,language],()=>{apply();try{localStorage.setItem(THEME_KEY,theme.value);localStorage.setItem(LANGUAGE_KEY,language.value)}catch{}},{flush:'sync'})
window.addEventListener('storage',event=>{if(event.key===THEME_KEY)theme.value=event.newValue==='dark'?'dark':'light';if(event.key===LANGUAGE_KEY)language.value=event.newValue==='en'?'en':'zh-CN'})
apply()
