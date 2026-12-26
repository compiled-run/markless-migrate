// The original's index.html head, byte for byte where Markless allows: the same meta, icons, manifest, title, inline
// style and stylesheet (copied from the original's build into public/assets). A small script runs before paint: an
// old `/#/<route>` address (loaded, or set on the page already shown) goes to `/<route>`; the theme the original keeps
// in localStorage (ra-core's RaStoreCRM.theme: light, dark or system) is put on <html> as the original's ThemeProvider
// does; the `atomic_mobile` and `atomic_zone` cookies tell the server which admin to draw (server/client.ts `mobile`)
// and in which time zone to write dates (lib/zone.ts); a list's bare address goes to the one it was left with
// (lib/list-memory.ts). A page drawn for other cookies (the server's guesses on a first visit: middleware/request.ts) is
// asked for again before it shows; one shown while the window crosses 768 px is drawn again in place (lib/layout-root.ts).
import type { Children } from '@markless/core';
import { Html } from '@markless/router';
import { avatars } from './lib/avatars.ts';
import { buildScript } from './lib/build.ts';
import { SONNER_CSS } from './lib/sonner-css.ts';

const BOOT = "(function(){var m=matchMedia('(max-width: 767px)');function sc(){var z='';try{z=encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone||'')}catch(e){}var w=['atomic_mobile='+(m.matches?1:0),'atomic_zone='+z];var has=function(c){return('; '+document.cookie+';').indexOf('; '+c+';')>=0},n=w.filter(function(c){return!has(c)});n.forEach(function(c){document.cookie=c+';path=/;max-age=31536000;samesite=lax'});return n.length>0&&n.every(has)}if(sc()){location.reload();return}m.addEventListener('change',sc);function go(){var h=location.hash;if(h.indexOf('#/')===0){location.replace(h.slice(1)||'/');return true}}addEventListener('hashchange',go);if(go())return;var p=location.pathname;if(!location.search&&/^\\/(contacts|companies|deals|sales)$/.test(p)){try{var l=JSON.parse(localStorage.getItem('RaStoreCRM.'+p.slice(1)+'.listParams'));var d={contacts:'last_seen DESC 25',companies:'name ASC 25',deals:'index DESC 100',sales:'first_name ASC 10'}[p.slice(1)];if(l&&l.filter&&(Object.keys(l.filter).length||l.page!==1||l.sort+' '+l.order+' '+l.perPage!==d)){var q=new URLSearchParams;if(l.displayedFilters&&Object.keys(l.displayedFilters).length)q.set('displayedFilters',JSON.stringify(l.displayedFilters));q.set('filter',JSON.stringify(l.filter));q.set('order',l.order);q.set('page',l.page);q.set('perPage',l.perPage);q.set('sort',l.sort);location.replace(p+'?'+q);return}}catch(e){}}var t='system';try{t=JSON.parse(localStorage.getItem('RaStoreCRM.theme'))||'system'}catch(e){}if(t==='system')t=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';document.documentElement.classList.add(t)})()";
const AVATARS = `(${avatars.toString()})()`;
const SAY_BUILD = buildScript();
// A popup stands where its component is, not at the end of the body as the original's: it takes no place there.
const PORTALS = '[data-base-ui-portal]:not([style]){display:contents}';
const STYLE = "body{margin:0;padding:0;font-family:sans-serif}button,input,select,textarea,a{touch-action:manipulation}.loader-container{background-color:#fafafa;flex-direction:column;justify-content:center;align-items:center;display:flex;position:absolute;inset:0}.loader,.loader:before,.loader:after{border-radius:50%}.loader{color:#283593;text-indent:-99999em;width:10em;height:10em;margin:55px auto;font-size:11px;position:relative;transform:translateZ(0);box-shadow:inset 0 0 0 1em}.loader:before,.loader:after{content:\"\";position:absolute}.loader:before{transform-origin:5.2em 5.1em;background:#fafafa;border-radius:10.2em 0 0 10.2em;width:5.2em;height:10.2em;animation:2s 1.5s infinite load2;top:-.1em;left:-.1em}.loader:after{transform-origin:0 5.1em;background:#fafafa;border-radius:0 10.2em 10.2em 0;width:5.2em;height:10.2em;animation:2s infinite load2;top:-.1em;left:5.1em}@keyframes load2{0%{transform:rotate(0)}to{transform:rotate(360deg)}}";

export default function Document({ children }: { readonly children?: Children }) @{
	<Html lang="en" translate="no" class="notranslate">
		<head>
			<meta charset="utf-8" />
			<meta name="viewport" content="minimum-scale=1,initial-scale=1,width=device-width" />
			<meta name="theme-color" content="#000000" />
			<meta name="google" content="notranslate" />
			<meta name="mobile-web-app-capable" content="yes" />
			<meta name="apple-mobile-web-app-capable" content="yes" />
			<meta name="apple-mobile-web-app-status-bar-style" content="default" />
			<link rel="manifest" href="/manifest.json" />
			<link rel="icon shortcut" href="/favicon.ico" />
			<link rel="apple-touch-icon" sizes="40x40" href="/appIcon/40.png" />
			<link rel="apple-touch-icon" sizes="58x58" href="/appIcon/58.png" />
			<link rel="apple-touch-icon" sizes="60x60" href="/appIcon/60.png" />
			<link rel="apple-touch-icon" sizes="76x76" href="/appIcon/76.png" />
			<link rel="apple-touch-icon" sizes="80x80" href="/appIcon/80.png" />
			<link rel="apple-touch-icon" sizes="87x87" href="/appIcon/87.png" />
			<link rel="apple-touch-icon" sizes="114x114" href="/appIcon/114.png" />
			<link rel="apple-touch-icon" sizes="120x120" href="/appIcon/120.png" />
			<link rel="apple-touch-icon" sizes="128x128" href="/appIcon/128.png" />
			<link rel="apple-touch-icon" sizes="136x136" href="/appIcon/136.png" />
			<link rel="apple-touch-icon" sizes="152x152" href="/appIcon/152.png" />
			<link rel="apple-touch-icon" sizes="167x167" href="/appIcon/167.png" />
			<link rel="apple-touch-icon" sizes="180x180" href="/appIcon/180.png" />
			<link rel="apple-touch-icon" sizes="192x192" href="/appIcon/192.png" />
			<link rel="apple-touch-icon" sizes="1024x1024" href="/appIcon/1024.png" />
			<title>Atomic CRM</title>
			{/* The styles stand above the scripts: Markless puts its preloads after the style sheets that come before the first script, and
			    above them seventeen files shared a slow line with the one the first paint waits for. */}
			<style>{STYLE}</style>
			<style>{PORTALS}</style>
			{/* Named only in the style sheet, it came after the text had been drawn without it, and moved the page. */}
			<link rel="preload" as="font" type="font/woff2" crossorigin="" href="/assets/inter-latin-wght-normal-Dx4kXJAl.woff2" />
			<link rel="stylesheet" crossorigin="" href="/assets/index-5kuxKb3g.css" />
			<style type="text/css">{SONNER_CSS}</style>
			<script>{BOOT}</script>
			<script>{AVATARS}</script>
			<script>{SAY_BUILD}</script>
		</head>
		<body>{children}<noscript>You need to enable JavaScript to run this app.</noscript></body>
	</Html>
}
