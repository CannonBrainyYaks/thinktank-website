const ORIGIN='https://cmthinktank.netlify.app';
const cors={'Access-Control-Allow-Origin':ORIGIN,'Access-Control-Allow-Headers':'apikey,content-type,x-client-info','Access-Control-Allow-Methods':'POST,OPTIONS','Vary':'Origin'};
const reply=(obj,status=200)=>new Response(JSON.stringify(obj),{status,headers:{...cors,'Content-Type':'application/json','Cache-Control':'no-store'}});
const wiki='https://en.wikipedia.org/w/api.php';
const wd='https://www.wikidata.org/w/api.php';
const query=(base,params)=>base+'?'+new URLSearchParams(params);
async function json(url,headers={}) {const r=await fetch(url,{headers:{'Accept':'application/json','User-Agent':'NorthrupWatchlist/1.0 (family film catalog; https://cmthinktank.netlify.app/)',...headers},signal:AbortSignal.timeout(10000)});if(!r.ok)throw new Error('Lookup provider returned '+r.status);return await r.json();}
const norm=s=>String(s||'').toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu,'').replace(/[^a-z0-9]/g,'');
const baseTitle=s=>String(s||'').replace(/\s*\([^)]*\)\s*$/,'').trim();
const yearFrom=p=>p.title.match(/\((\d{4})(?: [^)]*)?\)/)?.[1]||p.extract?.match(/\b(19\d{2}|20\d{2}|18\d{2})\b.{0,80}\bfilm\b/i)?.[1]||'';
const isFilm=p=>/\bfilm\b/i.test(p.description||'')||/\b(?:is|was)\s+(?:an?\s+)?(?:[^.]{0,85}?)\bfilm\b/i.test(p.extract||'')||/\bfilm\)/i.test(p.title||'');
const clean=(s,n=500)=>String(s||'').trim().slice(0,n);
function short(s){const str=String(s||'').replace(/\s+/g,' ').trim();const sentences=str.match(/[^.!?]+[.!?]+(?:\s|$)|[^.!?]+$/g)||[str];let out='';for(const v of sentences){if((out+v).trim().split(/\s+/).length>70)break;out+=v;if(out.trim().split(/\s+/).length>35)break;}if(out.trim())return out.trim();return str.split(/\s+/).slice(0,55).join(' ')+'…';}
const wpParams={action:'query',format:'json',formatversion:'2',prop:'extracts|pageprops|pageimages|info',exintro:'1',explaintext:'1',exsentences:'4',exlimit:'max',piprop:'thumbnail|name',pithumbsize:'400',pilicense:'any',inprop:'url'};
async function search(term){
 const y=term.match(/\s*\((18\d{2}|19\d{2}|20\d{2})\)\s*$/)?.[1]||'', name=y?term.replace(/\s*\(\d{4}\)\s*$/,'').trim():term;
 const [w,a]=await Promise.allSettled([json(query(wiki,{...wpParams,generator:'search',gsrsearch:name+(y?' '+y:'')+' film',gsrlimit:'10',gsrnamespace:'0'})),json(query('https://itunes.apple.com/search',{term:name,media:'movie',entity:'movie',country:'US',limit:'12'}))]);
 let wikiPages=w.status==='fulfilled'?(w.value.query?.pages||[]).sort((a,b)=>(a.index||0)-(b.index||0)):[];
 const apple=a.status==='fulfilled'?(a.value.results||[]).filter(x=>x.kind==='feature-movie'||x.wrapperType==='track'):[];
 wikiPages=wikiPages.filter(isFilm).map(p=>({...p,year:yearFrom(p),name:baseTitle(p.title)}));
 let matches=wikiPages.filter(p=>norm(p.name)===norm(name)||norm(p.title)===norm(name));
 if(y)matches=matches.filter(p=>!p.year||p.year===y);
 if(!matches.length)matches=wikiPages.filter(p=>!y||!p.year||p.year===y).slice(0,5);
 const records=matches.map(p=>{const match=apple.find(x=>norm(x.trackName)===norm(p.name)&&(!p.year||String(x.releaseDate||'').slice(0,4)===p.year));return {id:'wiki:'+p.pageid,title:p.name,year:p.year||String(match?.releaseDate||'').slice(0,4),appleId:match?.trackId||null,label:p.title,poster:match?.artworkUrl100||p.thumbnail?.source||'',source:p.fullurl||'https://en.wikipedia.org/?curid='+p.pageid};});
 for(const x of apple){const year=String(x.releaseDate||'').slice(0,4);if(y&&year!==y)continue;if(norm(x.trackName)!==norm(name)&&records.length)continue;if(records.some(r=>norm(r.title)===norm(x.trackName)&&(!r.year||r.year===year)))continue;records.push({id:'apple:'+x.trackId,title:x.trackName,year,label:x.trackName,appleId:x.trackId,poster:x.artworkUrl100||'',source:x.trackViewUrl||''});}
 return records.slice(0,6);
}
const claim=(e,k)=>((e?.claims?.[k]||[]).filter(x=>x.rank!=='deprecated').map(x=>x.mainsnak?.datavalue?.value).filter(Boolean));
const entIds=(e,k)=>claim(e,k).map(x=>x.id).filter(x=>/^Q\d+$/.test(x||''));
async function posterLookup(title,year){
 // Most modern theatrical posters are non-free lead images; use the actual
 // film article's artwork link rather than filtering them out.
 try{
 const w=await json(query(wiki,{...wpParams,generator:'search',gsrsearch:title+(year?' '+year:'')+' film',gsrlimit:'8',gsrnamespace:'0'}));
 const exact=(w.query?.pages||[]).filter(p=>isFilm(p)&&norm(baseTitle(p.title))===norm(title)&&p.thumbnail?.source&&(!year||yearFrom(p)===year));
 const match=exact.length===1?exact[0]:null;if(match)return {poster:match.thumbnail.source,posterSource:match.fullurl||'https://en.wikipedia.org/?curid='+match.pageid,storeUrl:''};
 }catch{}
 try{const data=await json(query('https://itunes.apple.com/search',{term:title,media:'movie',entity:'movie',country:'US',limit:'20'}));
 const exact=(data.results||[]).filter(x=>norm(x.trackName)===norm(title)&&x.artworkUrl100&&x.trackViewUrl);
 const filtered=year?exact.filter(x=>String(x.releaseDate||'').slice(0,4)===year):exact;
 const match=filtered[0];if(match&&(year||new Set(filtered.map(x=>String(x.releaseDate||'').slice(0,4))).size===1))return {poster:match.artworkUrl100,storeUrl:match.trackViewUrl,posterSource:match.trackViewUrl};
 }catch{}
 return {poster:'',storeUrl:'',posterSource:''};
}
async function detail(id,appleId,title,year){
 let p=null,apple=null;
 if(id.startsWith('wiki:')){const data=await json(query(wiki,{...wpParams,pageids:id.slice(5)}));p=data.query?.pages?.[0];if(!p||!isFilm(p))throw new Error('This result is not a verified film.');}
 if(id.startsWith('apple:'))appleId=id.slice(6);
 if(appleId&&/^\d+$/.test(String(appleId))){try{const a=await json(query('https://itunes.apple.com/lookup',{id:String(appleId),country:'US',entity:'movie'}));apple=(a.results||[]).find(x=>String(x.trackId)===String(appleId));if(p&&(norm(apple?.trackName)!==norm(baseTitle(p.title))||(year&&String(apple?.releaseDate).slice(0,4)!==year)))apple=null;}catch{}}
 if(!p&&!apple)throw new Error('No film details were returned.');
 let e=null, labels={};const qid=p?.pageprops?.wikibase_item;
 if(/^Q\d+$/.test(qid||'')){try{const data=await json(query(wd,{action:'wbgetentities',format:'json',ids:qid,props:'claims'}));e=data.entities?.[qid];const ids=[...new Set([...entIds(e,'P161').slice(0,8),...entIds(e,'P136').slice(0,5)])];if(ids.length){const data2=await json(query(wd,{action:'wbgetentities',format:'json',ids:ids.join('|'),props:'labels',languages:'en',languagefallback:'1'}));labels=data2.entities||{};}}catch{}}
 const names=key=>entIds(e,key).slice(0,key==='P161'?6:3).map(q=>labels[q]?.labels?.en?.value).filter(Boolean).join(', ');
 const releases=(e?.claims?.P577||[]).filter(c=>c.rank!=='deprecated'&&c.mainsnak?.datavalue?.value?.precision>=11);
 const us=releases.filter(c=>(c.qualifiers?.P291||[]).some(q=>q.datavalue?.value?.id==='Q30'));
 const date=(us.length?us:releases).map(c=>c.mainsnak.datavalue.value.time.match(/\d{4}-\d{2}-\d{2}/)?.[0]).filter(Boolean).sort()[0]||'';
 const rtScore=method=>{const scores=(e?.claims?.P444||[]).filter(c=>c.rank!=='deprecated'&&(c.qualifiers?.P447||[]).some(q=>q.datavalue?.value?.id==='Q105584')&&(c.qualifiers?.P459||[]).some(q=>q.datavalue?.value?.id===method)&&/^\d{1,3}%$/.test(c.mainsnak?.datavalue?.value||'')).sort((a,b)=>String(b.qualifiers?.P585?.[0]?.datavalue?.value?.time||'').localeCompare(String(a.qualifiers?.P585?.[0]?.datavalue?.value?.time||'')));const val=parseInt(scores[0]?.mainsnak?.datavalue?.value||'',10);return Number.isInteger(val)&&val<=100?val:'';};
 const rt=rtScore('Q108403393'),aud=rtScore('Q131100566');
 const rtId=claim(e,'P1258')[0];
 let synopsis=short(apple?.shortDescription||apple?.longDescription||p?.extract||'');
 const commonsPoster=claim(e,'P3383')[0];const freePoster=typeof commonsPoster==='string'?'https://commons.wikimedia.org/wiki/Special:FilePath/'+encodeURIComponent(commonsPoster)+'?width=350':'';
 const facts={title:p?baseTitle(p.title):apple.trackName,release:date||String(apple?.releaseDate||'').slice(0,10),runtime:Math.round(Number(apple?.trackTimeMillis||0)/60000)||Number(claim(e,'P2047')[0]?.amount)||'',mpa:apple?.contentAdvisoryRating||'',genre:names('P136')||apple?.primaryGenreName||'',cast:names('P161'),synopsis,poster:apple?.artworkUrl100||p?.thumbnail?.source||freePoster||'',posterSource:apple?.trackViewUrl||p?.fullurl||'',critics:rt,audience:aud,rtSource:typeof rtId==='string'&&/^[a-zA-Z0-9_/-]+$/.test(rtId)?'https://www.rottentomatoes.com/'+rtId:'',stream:apple?.trackViewUrl?'Apple TV listing (availability may vary)':'',source:p?.fullurl||apple?.trackViewUrl||'',storeUrl:apple?.trackViewUrl||'',synopsisSource:apple?.shortDescription||apple?.longDescription?'Apple TV':'Wikipedia',aiSynopsis:false,lookupId:id,lookupYear:yearFrom(p||{title:'',extract:''})||String(apple?.releaseDate||'').slice(0,4)};
 if(!p&&facts.cast===''){try{const ws=await search(facts.title+(facts.lookupYear?' ('+facts.lookupYear+')':''));const match=ws.find(r=>r.id.startsWith('wiki:')&&norm(r.title)===norm(facts.title)&&(!r.year||r.year===facts.lookupYear));if(match)return await detail(match.id,apple?.trackId,facts.title,facts.lookupYear);}catch{}}
 return facts;
}
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
 if(req.method!=='POST')return reply({error:'POST required'},405);
 if(req.headers.get('origin')&&req.headers.get('origin')!==ORIGIN)return reply({error:'Origin not allowed'},403);
 try{
 const body=await req.json();const key=req.headers.get('x-client-info')||'';
 if(!/^[a-f0-9-]{36}$/.test(body.libraryId||'')||!/^[a-f0-9]{64}$/.test(key))return reply({error:'Open your private family library first.'},401);
 const apiKey=Deno.env.get('SUPABASE_ANON_KEY')||req.headers.get('apikey')||'';
 const auth=await fetch(Deno.env.get('SUPABASE_URL')+'/rest/v1/northrup_movie_libraries?select=id&id=eq.'+body.libraryId,{headers:{apikey:apiKey,'x-client-info':key},signal:AbortSignal.timeout(5000)});
 if(!auth.ok||(await auth.json()).length!==1)return reply({error:'Private library access is invalid.'},403);
 const term=clean(body.title,180);
 if(body.action==='poster'){if(term.length<2)return reply({poster:'',storeUrl:''});return reply(await posterLookup(term,clean(body.year,4)));}
 if(body.action==='search'){if(term.length<2)return reply({results:[]});return reply({results:await search(term)});}
 if(body.action==='detail'&&/^(wiki|apple):\d{1,12}$/.test(body.id||''))return reply({movie:await detail(body.id,body.appleId,term,clean(body.year,4))});
 return reply({error:'Unknown lookup request.'},400);
 }catch(e){return reply({error:'Movie lookup could not finish. Try again or add a release year.'},502);}
});