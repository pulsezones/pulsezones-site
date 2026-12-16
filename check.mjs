import {readFile,access} from 'node:fs/promises';
import {resolve,dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('.',import.meta.url));
const out=resolve(root,process.env.OUTPUT_DIR||'dist');
const languages=JSON.parse(await readFile(join(root,'languages.json'),'utf8')).filter(l=>l.enabled);
const errors=[];
const reference=JSON.parse(await readFile(join(root,'locales/ru.json'),'utf8'));
for(const lang of languages){
  const translation=JSON.parse(await readFile(join(root,'locales',lang.code+'.json'),'utf8'));
  if(!lang.condensed&&Object.keys(translation).sort().join()!==Object.keys(reference).sort().join())errors.push(`${lang.code}: translation keys differ`);
  for(const key of Object.keys(lang.condensed?translation:reference))if(typeof translation[key]!=='string'||!translation[key].trim())errors.push(`${lang.code}: missing translation ${key}`);
  const path=join(out,lang.code,'index.html');
  const html=await readFile(path,'utf8');
  if(html.includes('{{t'))errors.push(`${lang.code}: untranslated token`);
  const themeCard=html.match(/<article class="theme-card"[\s\S]*?<\/article>/)?.[0];
  if(!themeCard||!themeCard.includes('<span class="index">00</span>')||(themeCard.match(/class="theme-slide"/g)||[]).length!==4||(themeCard.match(/data-theme-index=/g)||[]).length!==4)errors.push(`${lang.code}: incomplete theme comparison card`);
  if(html.indexOf('<article class="theme-card"')>html.indexOf('<article class="story-card card-chart"'))errors.push(`${lang.code}: theme card must precede card 01`);
  const mobileMenu=html.match(/<details class="mobile-navigation">([\s\S]*?)<\/details>/)?.[1];
  if(!mobileMenu||!mobileMenu.includes(`<summary aria-label="${translation.t287}">`))errors.push(`${lang.code}: accessible mobile menu missing`);
  const languageMenu=html.match(/<details class="language-switch">([\s\S]*?)<\/details>/)?.[1];
  const languageCode=lang.code.split('-')[0].toUpperCase();
  if(!languageMenu?.includes(`<span>${languageCode}</span>`)||!languageMenu.includes('language-globe'))errors.push(`${lang.code}: compact language label or globe missing`);
  for(const other of languages){
    if(!languageMenu?.includes(`>${other.name}</a>`))errors.push(`${lang.code}: full language name missing ${other.code}`);
  }
  for(const anchor of ['features','sensors','zones','faq']){
    if(!mobileMenu?.includes(`href="#${anchor}"`))errors.push(`${lang.code}: mobile menu missing ${anchor}`);
  }
  if((html.match(/<h1\b/g)||[]).length!==1)errors.push(`${lang.code}: H1 count`);
  if(!html.includes(`<html lang="${lang.hreflang||lang.code}"`))errors.push(`${lang.code}: HTML language`);
  if(!html.includes(`content="${lang.locale}"`))errors.push(`${lang.code}: Open Graph locale`);
  if((html.match(/<meta property="og:image"/g)||[]).length!==Number(Boolean(process.env.SITE_URL)))errors.push(`${lang.code}: duplicate or unexpected Open Graph image`);
  if(!html.includes(`<title>${translation.t001}</title>`))errors.push(`${lang.code}: localized title`);
  const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
  if(new Set(ids).size!==ids.length)errors.push(`${lang.code}: duplicate IDs`);
  for(const m of html.matchAll(/(?:href|src)="([^"]+)"/g)){
    const value=m[1];
    if(value.startsWith('#')){if(!ids.includes(value.slice(1)))errors.push(`${lang.code}: broken anchor ${value}`);continue;}
    if(/^(https?:|mailto:|data:)/.test(value))continue;
    if(value.startsWith('/')){errors.push(`${lang.code}: root-relative path ${value}`);continue;}
    try{await access(resolve(dirname(path),value.split('#')[0]));}catch{errors.push(`${lang.code}: missing ${value}`);}
  }
  for(const m of html.matchAll(/srcset="([^"]+)"/g))for(const candidate of m[1].split(',')){
    try{await access(resolve(dirname(path),candidate.trim().split(/\s+/)[0]));}catch{errors.push(`${lang.code}: missing srcset image`);}
  }
  for(const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g))JSON.parse(m[1]);
  if(lang.code==='en'){
    const visible=html.replace(/<script[\s\S]*?<\/script>/g,'').replace(/<details class="language-switch">[\s\S]*?<\/details>/g,'').replace(/<[^>]+>/g,'');
    if(/[А-Яа-яЁё]/.test(visible))errors.push('en: Russian text remaining');
  }
  for(const other of languages)if(!html.includes(`data-language="${other.code}"`))errors.push(`${lang.code}: missing switch ${other.code}`);
  if(!html.includes('href="privacy.html"')||!html.includes('data-privacy-notice'))errors.push(`${lang.code}: privacy notice or footer link missing`);
  const privacyPath=join(out,lang.code,'privacy.html');
  const privacyHtml=await readFile(privacyPath,'utf8');
  if(privacyHtml.includes('{{')||!privacyHtml.includes(`<html lang="${lang.hreflang||lang.code}"`))errors.push(`${lang.code}: incomplete privacy page`);
  if((privacyHtml.match(/<h1\b/g)||[]).length!==1)errors.push(`${lang.code}: privacy H1 count`);
  if(privacyHtml.includes('data-auto-language="true"'))errors.push(`${lang.code}: privacy page must not auto-redirect`);
  for(const m of privacyHtml.matchAll(/(?:href|src)="([^"]+)"/g)){
    if(/^(https?:|mailto:)/.test(m[1]))continue;
    try{await access(resolve(dirname(privacyPath),m[1]));}catch{errors.push(`${lang.code}: missing privacy link ${m[1]}`);}
  }
  if(process.env.SITE_URL){
    const base=process.env.SITE_URL.replace(/\/?$/,'/');
    if(!html.includes(`rel="canonical" href="${base}${lang.code}/"`))errors.push(`${lang.code}: canonical`);
    for(const other of languages)if(!html.includes(`hreflang="${other.hreflang||other.code}" href="${base}${other.code}/"`))errors.push(`${lang.code}: hreflang ${other.code}`);
    if(!html.includes(`hreflang="x-default" href="${base}en/"`))errors.push(`${lang.code}: x-default`);
    if(!html.includes(`property="og:image" content="${base}assets/og-image.png"`))errors.push(`${lang.code}: Open Graph image URL`);
    if(!privacyHtml.includes(`rel="canonical" href="${base}${lang.code}/privacy.html"`))errors.push(`${lang.code}: privacy canonical`);
    for(const other of languages)if(!privacyHtml.includes(`hreflang="${other.hreflang||other.code}" href="${base}${other.code}/privacy.html"`))errors.push(`${lang.code}: privacy hreflang ${other.code}`);
  }
}
if(process.env.SITE_URL){
  const base=process.env.SITE_URL.replace(/\/?$/,'/');
  const rootPage=await readFile(join(out,'index.html'),'utf8');
  if(!rootPage.includes(`http-equiv="refresh" content="0; url=${base}en/"`))errors.push('project root: missing English redirect');
  const sitemap=await readFile(join(out,'sitemap.xml'),'utf8');
  const textSitemap=(await readFile(join(out,'sitemap.txt'),'utf8')).trim().split(/\r?\n/);
  if(sitemap.includes(`<loc>${base}</loc>`)||textSitemap.includes(base))errors.push('sitemap includes redirecting project root');
  for(const lang of languages){
    if(!sitemap.includes(`/${lang.code}/</loc>`))errors.push(`sitemap missing ${lang.code}`);
    if(!sitemap.includes(`/${lang.code}/privacy.html</loc>`))errors.push(`sitemap missing privacy ${lang.code}`);
  }
}
if(errors.length)throw Error(errors.join('\n'));
console.log('PASS: translations, language links, local assets, anchors, JSON-LD'+(process.env.SITE_URL?', canonical, hreflang and sitemap':''));
