// Renders public/icon.svg to the PNG sizes PWAs need (uses the preinstalled Playwright/Chromium)
const {chromium}=require("playwright");const fs=require("fs");const path=require("path");
(async()=>{const dir=path.join(__dirname,"../public");const svg=fs.readFileSync(path.join(dir,"icon.svg"),"utf8");
 const b=await chromium.launch();const p=await b.newPage();
 for(const [name,size,pad] of [["icon-192.png",192,0],["icon-512.png",512,0],["apple-touch-icon.png",180,0],["icon-maskable-512.png",512,0.1]]){
  await p.setViewportSize({width:size,height:size});
  const inner=Math.round(size*(1-pad*2));
  await p.setContent(`<html><body style="margin:0;background:#0B7A3E;display:grid;place-items:center;width:${size}px;height:${size}px">${svg.replace("<svg ",`<svg width="${inner}" height="${inner}" `)}</body></html>`);
  await p.screenshot({path:path.join(dir,name),omitBackground:false});console.log("wrote",name);
 }await b.close()})();
