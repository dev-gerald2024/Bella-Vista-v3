/* Responsive images. Every photo in assets/images has WebP copies in assets/images/webp (widths listed below).
   A path that is not listed (for example one added from the dashboard) is used exactly as given. */
const BVIMG=(()=>{
 const W={"Bella-Vista-Oasis-Spa-Serenity":[480,960,1536],"Serene-Plumeria-Spa-Massage":[480,960,1672],"antonio-araujo-T4fuKGw1ijM-unsplash":[480,960,1600],"body-massage":[480,960,1333],"body-scrub":[480,960,1333],"christin-hume-0MoF-Fe0w0A-unsplash":[480,960,1600],"couple-lounge":[480,960,1333],"engin-akyurt-ZbzYDboN7fg-unsplash":[480,960,1600],"foot-massage":[480,960,1333],"hair-scalp":[480,960,1333],"kaimiano-massage-1929064":[480,960,1600],"kimia-kazemi-RbIcMsh0NSk-unsplash":[480,960,1333],"mariolh-woman-567021_1920":[480,960,1600],"others":[480,960,1335],"piro4d-feng-shui-1960783_1920":[480,960,1600],"premier-lounge":[480,960,1600],"relax_2":[480,960,1536],"single-spa":[480,960,1333],"stevepb-massage-therapy-1612308":[480,960,1600],"tremaestro-massage-therapy-1584711":[480,960,1325]};
 const widths=p=>{const m=/^assets\/images\/([^/]+)\.jpg$/.exec(p||"");return m&&Object.prototype.hasOwnProperty.call(W,m[1])?{n:m[1],w:W[m[1]]}:null};
 const file=(n,w)=>"assets/images/webp/"+n+"-"+w+".webp";
 /* one URL for a CSS background: the smallest copy at least as wide as the area on this screen */
 const url=(p,css)=>{const v=widths(p);if(!v)return p;const need=(css||innerWidth)*Math.min(devicePixelRatio||1,2);return file(v.n,v.w.find(w=>w>=need)||v.w[v.w.length-1])};
 /* src (+ srcset, sizes) for an <img>; values are plain paths, the caller escapes them */
 const attrs=(p,sizes)=>{const v=widths(p);return v?{src:file(v.n,v.w[Math.min(1,v.w.length-1)]),srcset:v.w.map(w=>file(v.n,w)+" "+w+"w").join(", "),sizes:sizes||"100vw"}:{src:p}};
 return{url,attrs};
})();
