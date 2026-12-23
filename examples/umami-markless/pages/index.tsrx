/** `/` opens the team someone was last in, or their own sites; only the browser knows which. */
export default function Home() @{
	<main><script>{`location.replace((function(){try{var t=JSON.parse(localStorage.getItem('umami.last-team'));return t?'/teams/'+t+'/websites':'/websites'}catch(e){return '/websites'}})())`}</script></main>
}
