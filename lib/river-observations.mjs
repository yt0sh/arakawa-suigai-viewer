const shortDate=/^\d{1,2}\/\d{1,2}$/;
const clock=/^(?:[01]?\d|2[0-4]):[0-5]\d$/;
const number=/^[+-]?\d+(?:\.\d+)?$/;

export function parseObservationTables({tables,heading}) {
  const anchor=/最新観測値\s*(\d{4})\/(\d{1,2})\/(\d{1,2})\s+(\d{1,2}:[0-5]\d)/.exec(heading);
  if(!anchor) throw Error('観測年月日を確認できません');
  const [,year,month,day]=anchor;
  const date=(s,weekly=false)=>{
    if(!shortDate.test(s)) return null;
    const [m,d]=s.split('/').map(Number);
    return `${Number(year)-(m>Number(month)||(weekly&&m===Number(month)&&d>Number(day))?1:0)}/${m}/${d}`;
  };
  const short=tables.find(rows=>rows[0]?.includes('水位[m]')&&rows[0]?.includes('時刻'));
  if(!short) throw Error('観測値一覧を確認できません');
  const [di,ti,vi]=['日付','時刻','水位[m]'].map(h=>short[0].indexOf(h));
  const history=[];let current;
  for(const row of short.slice(1)){
    if(row[di]) current=date(row[di]);
    const time=row[ti],value=row[vi]?.split(/\s+/)[0];
    if(current&&clock.test(time)&&number.test(value))history.push({date:current,time,value});
  }
  const weekly=tables.find(rows=>rows[0]?.[0]==='日付'&&rows[0].slice(1).some(x=>shortDate.test(x)));
  const hourly=[];
  if(weekly){
    for(const [time,...values] of weekly.slice(2)){
      if(!clock.test(time)||!time.endsWith(':00')) continue;
      values.forEach((v,i)=>{const d=date(weekly[0][i+1]??'',true),value=v.split(/\s+/)[0];if(d&&number.test(value))hourly.push({date:d,time,value});});
    }
  }
  return {history,hourly,latestLabel:{date:`${year}/${month}/${day}`,time:anchor[4]}};
}

export async function readRiverPage(station) {
  const [{default:chromium},{default:puppeteer}]=await Promise.all([import('@sparticuz/chromium'),import('puppeteer-core')]);
  const browser=await puppeteer.launch({args:chromium.args,executablePath:await chromium.executablePath(),headless:'shell',timeout:10000,protocolTimeout:18000});
  try{
    const page=await browser.newPage();
    await page.emulateTimezone('Asia/Tokyo');
    const res=await page.goto(station.riverUrl,{waitUntil:'domcontentloaded',timeout:12000});
    if(!res?.ok())throw Error(`観測所ページ HTTP ${res?.status()??'不明'}`);
    await page.waitForFunction((name)=>document.body.innerText.includes(name)&&[...document.querySelectorAll('table')].some(t=>t.rows.length>1&&t.rows[0].innerText.includes('水位[m]')),{timeout:10000},station.name);
    const getTables=()=>page.evaluate(()=>[...document.querySelectorAll('table')].filter(t=>t.getClientRects().length).map(t=>[...t.rows].map(r=>[...r.cells].map(c=>c.innerText.trim()))));
    const heading=await page.evaluate(()=>document.body.innerText.split('水位状況')[0]);
    const tables=await getTables();
    const opened=await page.evaluate(()=>{const b=[...document.querySelectorAll('button,[role="button"]')].find(x=>x.innerText.trim()==='過去一週間');if(!b)return false;b.click();return true});
    if(opened){
      try{
        await page.waitForFunction(()=>[...document.querySelectorAll('table')].some(t=>t.getClientRects().length&&t.rows.length>2&&[...t.rows[0].cells].slice(1).some(c=>/^\d{1,2}\/\d{1,2}$/.test(c.innerText.trim()))),{timeout:3500});
        tables.push(...await getTables());
      }catch(e){if(e.name!=='TimeoutError')throw e;}
    }
    const result=parseObservationTables({tables,heading});
    if(!result.hourly.length)console.warn('river hourly table not found',JSON.stringify({station:station.key,opened,headers:tables.map(t=>t.slice(0,3))}));
    return result;
  }finally{await browser.close();}
}
